require("dotenv").config();
const express = require("express");
const cors = require("cors");

const dataset = require("./data/searchDataset");
const { addSearchLog, verifyChainIntegrity, getChainSnapshot } = require("./blockchain/searchLogChain");
const { getEnsDiscoverySnapshot, getEnsListenerStatus } = require("./blockchain/ensDiscoveryStore");
const { startEnsDiscoveryListener } = require("./blockchain/ensListener");
const {
  formatLatestDomainsForLog,
  getLatestEnsDomainsSnapshot,
  refreshLatestEnsDomains
} = require("./ensSubgraph");
const { resolveEnsDomain, resolveEnsDomainBatch } = require("./ensResolver");
const {
  getStoredContent,
  getStoredContentSnapshot,
  processCID,
  processDomainContent
} = require("./ipfsContent");
const { getSearchIndexStatus, refreshSearchIndex, searchContent } = require("./searchIndex");
const { searchWeb3Compass } = require("./web3CompassSearch");
const { generateLLMAnswer } = require("./llm/generateAnswer");

const app = express();
const PORT = Number(process.env.PORT) || 4000;
let ensListenerController = null;

app.use(cors());
app.use(express.json());

function parseLimit(value, fallback = 5) {
  const parsed = Number(value);
  if (!Number.isFinite(parsed)) return fallback;
  return Math.min(20, Math.max(1, Math.floor(parsed)));
}

app.get("/", (_req, res) => {
  res.send("Backend is running 🚀");
});

app.get("/api/health", (_req, res) => {
  res.json({
    status: "ok",
    service: "dlook-ai-backend",
    datasetSize: getSearchIndexStatus().documentCount || dataset.length,
    chain: verifyChainIntegrity(),
    ensListener: getEnsListenerStatus(),
    searchIndex: getSearchIndexStatus()
  });
});

app.get("/api/ens/discovery", (req, res) => {
  const limit = parseLimit(req.query.limit, 25);

  res.json(getEnsDiscoverySnapshot(limit));
});

app.get("/api/ens/latest", (_req, res) => {
  res.json(getLatestEnsDomainsSnapshot());
});

app.get("/api/ens/resolve", async (req, res) => {
  const domainName = `${req.query.name || req.query.domain || ""}`.trim();

  try {
    const result = await resolveEnsDomain(domainName);
    res.json(result);
  } catch (error) {
    res.status(400).json({
      error: error instanceof Error ? error.message : "Failed to resolve ENS domain"
    });
  }
});

app.get("/api/ipfs/content", async (req, res) => {
  const domainName = `${req.query.name || req.query.domain || ""}`.trim();
  const cid = `${req.query.cid || ""}`.trim();

  try {
    let result = null;

    if (domainName) {
      const resolvedDomain = await resolveEnsDomain(domainName);
      if (!resolvedDomain.cid) {
        result = {
          ...resolvedDomain,
          contentStatus: "missing_cid"
        };
      } else {
        result = await processDomainContent({
          domain: resolvedDomain.domain,
          cid: resolvedDomain.cid,
          ipfsUrl: resolvedDomain.ipfsUrl
        });
      }
    } else if (cid) {
      result = await processCID(cid);
    } else {
      return res.status(400).json({
        error: "Provide either name or cid"
      });
    }

    return res.json(result);
  } catch (error) {
    return res.status(400).json({
      error: error instanceof Error ? error.message : "Failed to fetch IPFS content"
    });
  }
});

app.get("/api/ipfs/store", (_req, res) => {
  res.json({
    items: getStoredContentSnapshot(),
    count: getStoredContentSnapshot().length
  });
});

app.get("/api/ipfs/store/item", (req, res) => {
  const key = `${req.query.key || req.query.cid || req.query.domain || ""}`.trim();
  const item = getStoredContent(key);

  if (!item) {
    return res.status(404).json({
      error: "Stored content not found"
    });
  }

  return res.json(item);
});

app.get("/api/search", async (req, res, next) => {
  try {
    const query = `${req.query.q || ""}`.trim();
    const limit = parseLimit(req.query.limit, 5);

    if (!query) {
      return res.status(400).json({
        error: "Query parameter q is required"
      });
    }

    if (query.length < 2) {
      return res.status(400).json({
        error: "Query must be at least 2 characters"
      });
    }

    const searchResults = await searchContent(query, limit);
    const ranked = searchResults.results;
    const llm = await generateLLMAnswer({ query, results: ranked });

    const logBlock = addSearchLog({
      query,
      topResultIds: ranked.map((item) => item.id),
      llmHash: llm.hash,
      mode: "off-chain-ranking+hash-anchor"
    });

    return res.json({
      query,
      llm,
      webResults: ranked,
      results: ranked,
      meta: {
        mode: searchResults.engine === "meilisearch" ? "backend-meilisearch" : "backend-content-index",
        engine: searchResults.engine,
        indexUid: searchResults.indexUid,
        logHash: logBlock.hash,
        llmHash: llm.hash,
        chainIndex: logBlock.index,
        returned: ranked.length
      }
    });
  } catch (error) {
    return next(error);
  }
});

app.get("/api/web3compass/search", async (req, res, next) => {
  try {
    const term = `${req.query.term || req.query.q || req.query.search || ""}`.trim();
    const limit = parseLimit(req.query.limit, 10);
    const page = Math.max(1, Math.floor(Number(req.query.page) || 1));

    if (!term) {
      return res.status(400).json({
        error: "Search term is required"
      });
    }

    const result = await searchWeb3Compass(term, limit, page);

    return res.json({
      query: result.query,
      searchUrl: result.searchUrl,
      results: result.results,
      meta: {
        mode: "web3compass-live",
        engine: "web3compass",
        title: result.title,
        returned: result.resultCount,
        page: result.meta.page,
        take: result.meta.take,
        pageCount: result.meta.pageCount
      }
    });
  } catch (error) {
    return next(error);
  }
});

app.get("/api/chain", (req, res) => {
  const limit = parseLimit(req.query.limit, 10);
  const snapshot = getChainSnapshot(limit);

  return res.json({
    chain: snapshot,
    integrity: verifyChainIntegrity()
  });
});

app.use((err, _req, res, _next) => {
  console.error(err);
  res.status(500).json({
    error: "Internal server error"
  });
});

async function startBackgroundServices() {
  const enabled = `${process.env.ENS_LISTENER_ENABLED || "true"}`.toLowerCase() !== "false";
  const subgraphLimit = parseLimit(process.env.ENS_SUBGRAPH_LIMIT, 10);
  const sampleNames = `${process.env.ENS_RESOLVE_SAMPLE_NAMES || "vitalik.eth,mirror.xyz,random.eth"}`
    .split(",")
    .map((name) => name.trim())
    .filter(Boolean);

  const subgraphResult = await refreshLatestEnsDomains(subgraphLimit);
  const subgraphSnapshot = getLatestEnsDomainsSnapshot();

  console.log(`Latest ENS domains from subgraph (${subgraphSnapshot.source})`);
  console.log(`Returned ${subgraphResult.domains.length} domain(s)`);
  for (const line of formatLatestDomainsForLog(subgraphResult.domains)) {
    console.log(line);
  }

  if (!subgraphResult.ok && subgraphResult.error) {
    console.warn(`ENS subgraph fetch warning: ${subgraphResult.error}`);
  }

  const resolvedSamples = await resolveEnsDomainBatch(sampleNames);
  console.log("ENS domain resolution samples:");
  for (const entry of resolvedSamples) {
    if (entry.ok) {
      const cidPart = entry.cid ? ` | cid=${entry.cid}` : " | no cid";
      const ipfsPart = entry.ipfsUrl ? ` | ipfs=${entry.ipfsUrl}` : "";
      console.log(`- ${entry.domain}${cidPart}${ipfsPart}`);
    } else {
      console.log(`- ${entry.domain || "unknown"} | error=${entry.error}`);
    }
  }

  const sampleContentResults = [];
  for (const entry of resolvedSamples.filter((sample) => sample.ok && sample.cid)) {
    try {
      const contentResult = await processDomainContent({
        domain: entry.domain,
        cid: entry.cid,
        ipfsUrl: entry.ipfsUrl
      });
      sampleContentResults.push(contentResult);
    } catch (error) {
      sampleContentResults.push({
        domain: entry.domain,
        cid: entry.cid,
        status: "fetch_failed",
        error: error instanceof Error ? error.message : `${error}`
      });
    }
  }

  if (sampleContentResults.length) {
    console.log("IPFS content extraction samples:");
    for (const item of sampleContentResults) {
      const titlePart = item.title ? ` | title=${item.title}` : "";
      const statusPart = item.status ? ` | status=${item.status}` : "";
      console.log(`- ${item.domain || item.cid}${statusPart}${titlePart}`);
    }
  }

  const searchIndexResult = await refreshSearchIndex();
  if (searchIndexResult.ok) {
    console.log(`Search index ready via ${searchIndexResult.engine} (${searchIndexResult.documentCount} document(s))`);
  } else {
    console.warn(`Search index fallback active: ${searchIndexResult.error || "unknown error"}`);
  }

  if (!enabled) {
    console.log("ENS listener disabled by ENS_LISTENER_ENABLED=false");
    return;
  }

  try {
    ensListenerController = await startEnsDiscoveryListener({
      enabled,
      rpcUrl: process.env.ALCHEMY_URL,
      wsUrl: process.env.ALCHEMY_WS_URL
    });

    if (ensListenerController?.active) {
      console.log(`ENS listener started using ${ensListenerController.transport}`);
    }
  } catch (error) {
    console.warn(`ENS listener not started: ${error.message}`);
  }
}

const server = app.listen(PORT, () => {
  console.log(`DLook AI backend running on http://localhost:${PORT}`);
  void startBackgroundServices();
});

async function shutdown(signal) {
  console.log(`Received ${signal}, shutting down backend`);

  if (ensListenerController?.stop) {
    try {
      await ensListenerController.stop();
    } catch (error) {
      console.warn(`ENS listener shutdown warning: ${error.message}`);
    }
  }

  server.close(() => {
    process.exit(0);
  });
}

process.once("SIGINT", () => {
  void shutdown("SIGINT");
});

process.once("SIGTERM", () => {
  void shutdown("SIGTERM");
});
