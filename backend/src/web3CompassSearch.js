const axios = require("axios");
const { rankResults } = require("./tfidfRanker");

const WEB3COMPASS_API_BASE = "https://y9pphu2ync.us-east-1.awsapprunner.com";

function normalizeText(value) {
  return `${value || ""}`.replace(/\s+/g, " ").trim();
}

function buildSearchUrl(term, page = 1, take = 10) {
  const normalizedTerm = normalizeText(term);
  const safePage = Math.max(1, Math.floor(Number(page) || 1));
  const safeTake = Math.max(1, Math.floor(Number(take) || 10));

  return `${WEB3COMPASS_API_BASE}/search?query=${encodeURIComponent(normalizedTerm)}&page=${safePage}&take=${safeTake}`;
}

function stripHtml(value) {
  return normalizeText(`${value || ""}`.replace(/<[^>]*>/g, " "));
}

function normalizeResult(item, index) {
  const url = item?.url || {};
  const meta = url.meta || {};
  const gatewayUrls = Array.isArray(url.gatewayUrls) ? url.gatewayUrls : [];
  const mainUrl = url.ipfsUrl || gatewayUrls[0] || "";

  return {
    id: url.cid || `${url.domain || meta.title || "result"}-${index}`,
    domain: url.domain || null,
    name: url.domain || null,
    title: stripHtml(meta.title || url.domain || "Untitled result"),
    url: mainUrl,
    snippet: stripHtml(meta.description || meta.content || ""),
    alternateUrls: gatewayUrls,
    source: "web3compass",
    score: Number((1 - index * 0.03).toFixed(3))
  };
}

async function searchWeb3Compass(term, limit = 10, page = 1) {
  const normalizedTerm = normalizeText(term);

  if (!normalizedTerm) {
    return {
      query: normalizedTerm,
      searchUrl: null,
      title: "Web3 Compass",
      resultCount: 0,
      results: []
    };
  }

  const searchUrl = buildSearchUrl(normalizedTerm, page, limit);
  const response = await axios.get(searchUrl, {
    timeout: 15000,
    proxy: false,
    headers: {
      "User-Agent":
        "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36",
      Accept: "application/json,text/plain,*/*"
    }
  });

  const payload = response.data || {};
  const sourceResults = Array.isArray(payload.data) ? payload.data : [];
  const normalizedResults = sourceResults.slice(0, limit * 2).map((item, index) => normalizeResult(item, index));
  
  // Apply TF-IDF ranking
  const rankedResults = rankResults(normalizedResults, normalizedTerm).slice(0, limit);
  
  // Update score field to show relevance score (already calculated by rankResults)
  const finalResults = rankedResults.map(result => ({
    ...result,
    score: result.relevanceScore
  }));

  const title = `${normalizedTerm} - Web3 Compass`;

  return {
    query: normalizedTerm,
    searchUrl,
    title,
    resultCount: payload?.meta?.itemCount ?? sourceResults.length,
    results: finalResults,
    meta: {
      ...(payload.meta || {}),
      page: Math.max(1, Math.floor(Number(page) || 1)),
      take: Math.max(1, Math.floor(Number(limit) || 10))
    }
  };
}

module.exports = {
  searchWeb3Compass
};