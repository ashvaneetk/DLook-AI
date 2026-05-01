const axios = require("axios");
const cheerio = require("cheerio");

let searchIndexHook = null;

const DEFAULT_GATEWAYS = [
  "https://ipfs.io/ipfs/",
  "https://gateway.pinata.cloud/ipfs/",
  "https://cloudflare-ipfs.com/ipfs/"
];

const DEFAULT_MAX_TEXT_LENGTH = 5000;

const contentStore = new Map();

function getGateways() {
  const configuredGateways = `${process.env.IPFS_GATEWAYS || ""}`
    .split(",")
    .map((gateway) => gateway.trim())
    .filter(Boolean);

  return configuredGateways.length ? configuredGateways : DEFAULT_GATEWAYS;
}

function getMaxTextLength() {
  const parsed = Number(process.env.IPFS_MAX_TEXT_LENGTH);
  if (!Number.isFinite(parsed) || parsed <= 0) {
    return DEFAULT_MAX_TEXT_LENGTH;
  }

  return Math.min(20000, Math.floor(parsed));
}

function normalizeCid(value) {
  const cid = `${value || ""}`.trim();
  return cid || null;
}

function stripIpfsProtocol(value) {
  const input = `${value || ""}`.trim();
  if (!input) {
    return null;
  }

  return input.replace(/^ipfs:\/\//i, "").replace(/^ipns:\/\//i, "").replace(/^ar:\/\//i, "");
}

function buildGatewayUrls(cid) {
  const normalizedCid = normalizeCid(cid);
  if (!normalizedCid) {
    return [];
  }

  return getGateways().map((gateway) => `${gateway}${normalizedCid}`);
}

async function fetchHTML(ipfsUrl) {
  try {
    const response = await axios.get(ipfsUrl, {
      timeout: 5000,
      responseType: "text",
      proxy: false,
      maxRedirects: 5,
      headers: {
        "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36",
        Accept: "text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8"
      }
    });

    return typeof response.data === "string" ? response.data : `${response.data || ""}`;
  } catch (error) {
    return null;
  }
}

async function fetchFromGateways(cid) {
  const urls = buildGatewayUrls(cid);

  for (const url of urls) {
    const html = await fetchHTML(url);
    if (html) {
      return {
        html,
        gatewayUrl: url
      };
    }
  }

  return {
    html: null,
    gatewayUrl: null
  };
}

function isHtmlDocument(html) {
  if (!html) {
    return false;
  }

  return /<html[\s>]/i.test(html) || /<!doctype\s+html>/i.test(html);
}

function extractText(html) {
  const $ = cheerio.load(html);
  $("script, style, noscript").remove();

  const text = $("body").text();
  const normalizedText = text.replace(/\s+/g, " ").trim();
  return normalizedText.slice(0, getMaxTextLength());
}

function extractMetadata(html) {
  const $ = cheerio.load(html);

  return {
    title: ($("title").text() || "").trim(),
    description: ($('meta[name="description"]').attr("content") || "").trim(),
    canonicalUrl: ($('link[rel="canonical"]').attr("href") || "").trim()
  };
}

function storeExtractedContent(record) {
  if (!record || (!record.cid && !record.domain)) {
    return null;
  }

  const key = record.cid || record.domain;
  const existing = contentStore.get(key) || {};
  const merged = {
    ...existing,
    ...record,
    storedAt: new Date().toISOString()
  };

  contentStore.set(key, merged);

  if (searchIndexHook) {
    Promise.resolve(searchIndexHook(merged)).catch(() => undefined);
  }

  return merged;
}

function getStoredContent(key) {
  const normalizedKey = `${key || ""}`.trim();
  if (!normalizedKey) {
    return null;
  }

  if (contentStore.has(normalizedKey)) {
    return contentStore.get(normalizedKey);
  }

  for (const item of contentStore.values()) {
    if (item?.cid === normalizedKey || item?.domain === normalizedKey) {
      return item;
    }
  }

  return null;
}

function getStoredContentSnapshot() {
  return Array.from(contentStore.values());
}

function setSearchIndexHook(hook) {
  searchIndexHook = typeof hook === "function" ? hook : null;
}

async function processCID(cid) {
  const normalizedCid = stripIpfsProtocol(cid);
  if (!normalizedCid) {
    return {
      status: "missing_cid",
      cid: null,
      ipfsUrl: null,
      gatewayUrl: null,
      title: "",
      description: "",
      content: ""
    };
  }

  const { html, gatewayUrl } = await fetchFromGateways(normalizedCid);
  if (!html) {
    return {
      status: "fetch_failed",
      cid: normalizedCid,
      ipfsUrl: `ipfs://${normalizedCid}`,
      gatewayUrl: null,
      title: "",
      description: "",
      content: ""
    };
  }

  if (!isHtmlDocument(html)) {
    const nonHtmlRecord = {
      status: "not_html",
      cid: normalizedCid,
      ipfsUrl: `ipfs://${normalizedCid}`,
      gatewayUrl,
      title: "",
      description: "",
      content: html.slice(0, getMaxTextLength())
    };

    return storeExtractedContent(nonHtmlRecord);
  }

  const metadata = extractMetadata(html);
  const content = extractText(html);

  return storeExtractedContent({
    status: "success",
    cid: normalizedCid,
    ipfsUrl: `ipfs://${normalizedCid}`,
    gatewayUrl,
    title: metadata.title,
    description: metadata.description,
    canonicalUrl: metadata.canonicalUrl,
    content
  });
}

async function processDomainContent({ domain, cid, ipfsUrl }) {
  const normalizedDomain = `${domain || ""}`.trim().toLowerCase();
  const normalizedCid = stripIpfsProtocol(cid || ipfsUrl);

  if (!normalizedCid) {
    return storeExtractedContent({
      domain: normalizedDomain,
      cid: null,
      ipfsUrl: null,
      gatewayUrl: null,
      title: "",
      description: "",
      content: "",
      status: "missing_cid"
    });
  }

  const processed = await processCID(normalizedCid);
  return storeExtractedContent({
    ...processed,
    domain: normalizedDomain,
    cid: processed.cid || normalizedCid,
    ipfsUrl: processed.ipfsUrl || `ipfs://${normalizedCid}`
  });
}

module.exports = {
  buildGatewayUrls,
  extractMetadata,
  extractText,
  fetchFromGateways,
  fetchHTML,
  getStoredContent,
  getStoredContentSnapshot,
  processCID,
  processDomainContent,
  setSearchIndexHook,
  storeExtractedContent
};
