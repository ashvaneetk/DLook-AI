const { ethers } = require("ethers");
const contentHash = require("content-hash");

function getRpcUrl() {
  return process.env.ALCHEMY_URL || null;
}

function createProvider() {
  const rpcUrl = getRpcUrl();
  if (!rpcUrl) {
    return null;
  }

  return new ethers.JsonRpcProvider(rpcUrl);
}

function normalizeDomainName(value) {
  return `${value || ""}`.trim().toLowerCase();
}

function decodeContentHash(rawContentHash) {
  if (!rawContentHash) {
    return null;
  }

  const value = `${rawContentHash}`.trim();
  if (!value) {
    return null;
  }

  if (value.startsWith("ipfs://") || value.startsWith("ipns://") || value.startsWith("ar://")) {
    return value;
  }

  if (!value.startsWith("0x")) {
    return value;
  }

  try {
    const decoded = contentHash.decode(value);
    if (!decoded) {
      return null;
    }

    return decoded.startsWith("ipfs://") || decoded.startsWith("ipns://") || decoded.startsWith("ar://")
      ? decoded
      : decoded;
  } catch (_error) {
    return null;
  }
}

function extractCid(contentHashValue) {
  if (!contentHashValue) {
    return null;
  }

  const value = `${contentHashValue}`.trim();
  if (!value) {
    return null;
  }

  if (value.startsWith("ipfs://")) {
    return value.slice("ipfs://".length);
  }

  if (value.startsWith("ipns://") || value.startsWith("ar://")) {
    return value.split("://")[1] || null;
  }

  return value;
}

function buildIpfsUrl(cid) {
  if (!cid) {
    return null;
  }

  return `https://ipfs.io/ipfs/${cid}`;
}

async function resolveEnsDomain(name) {
  const domain = normalizeDomainName(name);
  if (!domain) {
    throw new Error("ENS name is required");
  }

  const provider = createProvider();
  if (!provider) {
    throw new Error("Missing ALCHEMY_URL for ENS resolution");
  }

  const resolver = await provider.getResolver(domain);
  if (!resolver) {
    return {
      domain,
      hasResolver: false,
      contentHash: null,
      contentHashDecoded: null,
      cid: null,
      ipfsUrl: null,
      resolverAddress: null,
      resolvedAddress: null,
      gatewayUrl: null,
      message: "No resolver found for this ENS name"
    };
  }

  const [rawContentHash, resolvedAddress] = await Promise.all([
    resolver.getContentHash(),
    provider.resolveName(domain)
  ]);

  const contentHashDecoded = decodeContentHash(rawContentHash);
  const cid = extractCid(contentHashDecoded);
  const ipfsUrl = buildIpfsUrl(cid);

  return {
    domain,
    hasResolver: true,
    resolverAddress: resolver.address || null,
    resolvedAddress: resolvedAddress || null,
    contentHash: rawContentHash || null,
    contentHashDecoded,
    cid,
    ipfsUrl,
    gatewayUrl: ipfsUrl,
    message: rawContentHash ? null : "No website linked"
  };
}

async function resolveEnsDomainBatch(names) {
  const list = Array.isArray(names) ? names : [];
  const results = [];

  for (const name of list) {
    try {
      const result = await resolveEnsDomain(name);
      results.push({ ok: true, ...result });
    } catch (error) {
      results.push({
        ok: false,
        domain: normalizeDomainName(name),
        error: error instanceof Error ? error.message : `${error}`,
        contentHash: null,
        contentHashDecoded: null,
        cid: null,
        ipfsUrl: null
      });
    }
  }

  return results;
}

module.exports = {
  buildIpfsUrl,
  decodeContentHash,
  extractCid,
  resolveEnsDomain,
  resolveEnsDomainBatch
};
