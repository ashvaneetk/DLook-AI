const crypto = require("crypto");

const chain = [];

function hashPayload(payload) {
  return crypto.createHash("sha256").update(JSON.stringify(payload)).digest("hex");
}

function addSearchLog({ query, topResultIds, mode = "prototype", llmHash = null }) {
  const previousHash = chain.length ? chain[chain.length - 1].hash : "GENESIS";
  const timestamp = new Date().toISOString();

  const block = {
    index: chain.length + 1,
    timestamp,
    query,
    topResultIds,
    llmHash,
    mode,
    previousHash
  };

  const hash = hashPayload(block);
  const finalized = { ...block, hash };
  chain.push(finalized);

  return finalized;
}

function verifyChainIntegrity() {
  for (let i = 0; i < chain.length; i += 1) {
    const current = chain[i];
    const { hash, ...payload } = current;
    const expectedHash = hashPayload(payload);

    if (hash !== expectedHash) {
      return { valid: false, brokenAt: i + 1 };
    }

    if (i > 0 && current.previousHash !== chain[i - 1].hash) {
      return { valid: false, brokenAt: i + 1 };
    }
  }

  return { valid: true, blocks: chain.length };
}

function getChainSnapshot(limit = 20) {
  const safeLimit = Number.isFinite(limit) ? Math.max(1, Math.floor(limit)) : 20;
  return chain.slice(-safeLimit).reverse();
}

module.exports = {
  addSearchLog,
  verifyChainIntegrity,
  getChainSnapshot
};
