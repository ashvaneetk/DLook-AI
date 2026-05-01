const { MeiliSearch } = require("meilisearch");

const seedDocuments = require("./data/searchDocuments");
const { rankResults, tokenize, lexicalScore, semanticBoost } = require("./ai/semanticRanker");
const { getStoredContentSnapshot, setSearchIndexHook } = require("./ipfsContent");

const SEARCH_INDEX_UID = process.env.MEILISEARCH_INDEX_NAME || "dlook_content";
const SEARCH_HOST = `${process.env.MEILISEARCH_URL || ""}`.trim();
const SEARCH_API_KEY = `${process.env.MEILISEARCH_API_KEY || ""}`.trim() || null;

const documentStore = new Map();

const state = {
  clientReady: false,
  engine: "fallback",
  indexUid: SEARCH_INDEX_UID,
  documentCount: 0,
  lastError: null,
  lastSyncedAt: null
};

let client = null;

function normalizeText(value) {
  return `${value || ""}`.trim();
}

function buildDocumentId(record) {
  return normalizeText(record.id || record.cid || record.domain || record.name || record.title || "");
}

function buildDocumentUrl(record) {
  return normalizeText(record.url || record.gatewayUrl || (record.domain ? `https://${record.domain}` : ""));
}

function normalizeDocument(document) {
  const id = buildDocumentId(document);
  if (!id) {
    return null;
  }

  const content = normalizeText(document.content || document.description || document.snippet);
  const snippet = normalizeText(document.snippet || content.slice(0, 220));

  return {
    id,
    name: normalizeText(document.name || document.domain),
    domain: normalizeText(document.domain || document.name),
    title: normalizeText(document.title || document.name || document.domain || id),
    url: buildDocumentUrl(document),
    snippet,
    content,
    tags: Array.isArray(document.tags) ? document.tags.filter(Boolean) : [],
    cid: normalizeText(document.cid),
    gatewayUrl: normalizeText(document.gatewayUrl),
    source: normalizeText(document.source || (document.domain ? "ipfs" : "seed")),
    status: normalizeText(document.status || "active"),
    storedAt: document.storedAt || null
  };
}

function setDocument(document) {
  const normalized = normalizeDocument(document);
  if (!normalized) {
    return null;
  }

  documentStore.set(normalized.id, normalized);
  state.documentCount = documentStore.size;
  return normalized;
}

function syncSeedDocuments() {
  for (const document of seedDocuments) {
    setDocument(document);
  }
}

function syncStoredContent() {
  for (const record of getStoredContentSnapshot()) {
    setDocument({
      id: record.cid || record.domain,
      name: record.domain,
      domain: record.domain,
      title: record.title || record.domain,
      url: record.gatewayUrl || (record.domain ? `https://${record.domain}` : ""),
      snippet: record.description || record.title || "",
      content: record.content || "",
      cid: record.cid,
      gatewayUrl: record.gatewayUrl,
      source: "ipfs",
      status: record.status,
      storedAt: record.storedAt
    });
  }
}

function getDocumentSnapshot() {
  return Array.from(documentStore.values());
}

function toSearchResult(document, score, engine = state.engine) {
  return {
    id: document.id,
    name: document.name || document.domain || document.title,
    domain: document.domain || document.name || null,
    title: document.title,
    url: document.url || "",
    snippet: document.snippet || document.content.slice(0, 220),
    content: document.content,
    tags: document.tags || [],
    cid: document.cid || null,
    gatewayUrl: document.gatewayUrl || null,
    source: document.source || null,
    score,
    engine
  };
}

function getMeiliClient() {
  if (!SEARCH_HOST) {
    return null;
  }

  if (!client) {
    client = new MeiliSearch({
      host: SEARCH_HOST,
      apiKey: SEARCH_API_KEY || undefined
    });
  }

  return client;
}

async function ensureMeiliIndex() {
  const meiliClient = getMeiliClient();
  if (!meiliClient) {
    return null;
  }

  try {
    await meiliClient.createIndex(SEARCH_INDEX_UID, { primaryKey: "id" });
  } catch (error) {
    const message = `${error?.message || error}`;
    if (!/already exists/i.test(message)) {
      throw error;
    }
  }

  return meiliClient.index(SEARCH_INDEX_UID);
}

async function pushDocumentsToMeili(documents) {
  const index = await ensureMeiliIndex();
  if (!index) {
    return null;
  }

  await index.updateSearchableAttributes(["name", "title", "content", "snippet", "domain", "tags"]);
  await index.updateDisplayedAttributes([
    "id",
    "name",
    "domain",
    "title",
    "url",
    "snippet",
    "content",
    "tags",
    "cid",
    "gatewayUrl",
    "source",
    "status"
  ]);
  await index.updateFilterableAttributes(["source", "status", "domain", "name"]);
  await index.addDocuments(documents);

  return index;
}

function hydrateStore() {
  documentStore.clear();
  syncSeedDocuments();
  syncStoredContent();
  state.documentCount = documentStore.size;
  state.lastSyncedAt = new Date().toISOString();
}

async function refreshSearchIndex() {
  hydrateStore();

  const documents = getDocumentSnapshot();

  try {
    const index = await pushDocumentsToMeili(documents);
    state.clientReady = Boolean(index);
    state.engine = index ? "meilisearch" : "fallback";
    state.lastError = null;

    return {
      ok: Boolean(index),
      engine: state.engine,
      indexUid: SEARCH_INDEX_UID,
      documentCount: documents.length,
      lastSyncedAt: state.lastSyncedAt
    };
  } catch (error) {
    state.clientReady = false;
    state.engine = "fallback";
    state.lastError = error instanceof Error ? error.message : `${error}`;

    return {
      ok: false,
      engine: state.engine,
      indexUid: SEARCH_INDEX_UID,
      documentCount: documents.length,
      error: state.lastError,
      lastSyncedAt: state.lastSyncedAt
    };
  }
}

async function upsertSearchDocument(record) {
  const normalized = setDocument({
    id: record.cid || record.domain,
    name: record.domain,
    domain: record.domain,
    title: record.title || record.domain,
    url: record.gatewayUrl || (record.domain ? `https://${record.domain}` : ""),
    snippet: record.description || record.title || "",
    content: record.content || "",
    cid: record.cid,
    gatewayUrl: record.gatewayUrl,
    source: "ipfs",
    status: record.status,
    storedAt: record.storedAt
  });

  if (!normalized) {
    return null;
  }

  if (!state.clientReady) {
    state.documentCount = documentStore.size;
    return normalized;
  }

  const index = await ensureMeiliIndex();
  if (!index) {
    return normalized;
  }

  await index.addDocuments([normalized]);
  return normalized;
}

async function searchContent(query, limit = 5) {
  const normalizedQuery = normalizeText(query);
  const safeLimit = Number.isFinite(limit) ? Math.max(1, Math.floor(limit)) : 5;

  if (!normalizedQuery) {
    return {
      engine: state.engine,
      indexUid: SEARCH_INDEX_UID,
      results: []
    };
  }

  const index = state.clientReady ? await ensureMeiliIndex() : null;
  const documents = getDocumentSnapshot();

  if (index) {
    const response = await index.search(normalizedQuery, {
      limit: safeLimit,
      attributesToRetrieve: [
        "id",
        "name",
        "domain",
        "title",
        "url",
        "snippet",
        "content",
        "tags",
        "cid",
        "gatewayUrl",
        "source",
        "status"
      ]
    });

    const hits = Array.isArray(response.hits) ? response.hits : [];
    return {
      engine: "meilisearch",
      indexUid: SEARCH_INDEX_UID,
      results: hits.map((hit, indexNumber) => toSearchResult(hit, hit._rankingScore ?? Number((1 - indexNumber * 0.05).toFixed(3)), "meilisearch"))
    };
  }

  // Fallback: Try exact match first
  let ranked = rankResults(normalizedQuery, documents).slice(0, safeLimit);
  
  // Semantic fallback: If no exact matches, rank all documents semantically
  if (ranked.length === 0) {
    const queryTokens = tokenize(normalizedQuery);
    const semanticScored = documents
      .map((item) => {
        const candidateTokens = tokenize(`${item.name || ""} ${item.title || ""} ${item.snippet || ""} ${item.content || ""} ${(item.tags || []).join(" ")}`);
        const lexical = lexicalScore(queryTokens, candidateTokens);
        const boost = semanticBoost(queryTokens, item);
        const score = Math.min(0.99, Number((lexical * 0.76 + boost).toFixed(3)));

        return {
          ...item,
          score
        };
      })
      .sort((a, b) => b.score - a.score)
      .slice(0, safeLimit);

    ranked = semanticScored;
  }

  return {
    engine: "fallback",
    indexUid: SEARCH_INDEX_UID,
    results: ranked.map((item) => toSearchResult(item, item.score, "fallback"))
  };
}

function getSearchIndexStatus() {
  return {
    engine: state.engine,
    indexUid: SEARCH_INDEX_UID,
    documentCount: state.documentCount,
    clientReady: state.clientReady,
    lastError: state.lastError,
    lastSyncedAt: state.lastSyncedAt,
    hostConfigured: Boolean(SEARCH_HOST)
  };
}

setSearchIndexHook((record) => {
  void upsertSearchDocument(record);
});

module.exports = {
  getSearchIndexStatus,
  refreshSearchIndex,
  searchContent,
  upsertSearchDocument
};
