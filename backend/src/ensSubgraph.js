const DEFAULT_SUBGRAPH_URL =
  "https://api.thegraph.com/subgraphs/name/ensdomains/ens";

const LATEST_DOMAINS_QUERY = `
  query LatestDomains($first: Int!) {
    domains(first: $first, orderBy: createdAt, orderDirection: desc) {
      id
      name
      labelName
      createdAt
      owner {
        id
      }
      resolver {
        id
      }
    }
  }
`;

let latestDomainsCache = [];
let latestDomainsUpdatedAt = null;
let latestDomainsError = null;

function getSubgraphUrl() {
  return process.env.ENS_SUBGRAPH_URL || DEFAULT_SUBGRAPH_URL;
}

function normalizeDomainName(value) {
  const domainName = `${value || ""}`.trim().toLowerCase();
  return domainName || null;
}

async function fetchLatestEnsDomains(limit = 10) {
  const safeLimit = Number.isFinite(limit) ? Math.max(1, Math.min(25, Math.floor(limit))) : 10;
  const url = getSubgraphUrl();

  const response = await fetch(url, {
    method: "POST",
    headers: {
      "Content-Type": "application/json"
    },
    body: JSON.stringify({
      query: LATEST_DOMAINS_QUERY,
      variables: {
        first: safeLimit
      }
    })
  });

  if (!response.ok) {
    throw new Error(`ENS subgraph request failed with HTTP ${response.status}`);
  }

  const payload = await response.json();

  if (payload.errors?.length) {
    const message = payload.errors.map((error) => error.message).join("; ");
    throw new Error(`ENS subgraph GraphQL error: ${message}`);
  }

  const domains = Array.isArray(payload?.data?.domains)
    ? payload.data.domains
        .map((domain) => ({
          id: domain.id,
          name: normalizeDomainName(domain.name || domain.labelName),
          labelName: domain.labelName || null,
          createdAt: domain.createdAt ? Number(domain.createdAt) : null,
          owner: domain.owner?.id || null,
          resolver: domain.resolver?.id || null
        }))
        .filter((domain) => domain.name)
    : [];

  latestDomainsCache = domains;
  latestDomainsUpdatedAt = new Date().toISOString();
  latestDomainsError = null;

  return domains;
}

async function refreshLatestEnsDomains(limit = 10) {
  try {
    const domains = await fetchLatestEnsDomains(limit);
    return {
      ok: true,
      domains,
      updatedAt: latestDomainsUpdatedAt
    };
  } catch (error) {
    latestDomainsError = error instanceof Error ? error.message : `${error}`;
    return {
      ok: false,
      domains: latestDomainsCache,
      error: latestDomainsError,
      updatedAt: latestDomainsUpdatedAt
    };
  }
}

function getLatestEnsDomainsSnapshot() {
  return {
    domains: [...latestDomainsCache],
    updatedAt: latestDomainsUpdatedAt,
    error: latestDomainsError,
    source: getSubgraphUrl()
  };
}

function getLatestEnsDomainsSummary(limit = 10) {
  return {
    count: latestDomainsCache.length,
    updatedAt: latestDomainsUpdatedAt,
    error: latestDomainsError,
    source: getSubgraphUrl(),
    domains: latestDomainsCache.slice(0, Math.max(1, Math.floor(limit)))
  };
}

function formatLatestDomainsForLog(domains) {
  if (!domains.length) {
    return ["No ENS domains returned from the subgraph."];
  }

  return domains.map((domain, index) => {
    const createdAt = domain.createdAt ? ` | createdAt=${domain.createdAt}` : "";
    const owner = domain.owner ? ` | owner=${domain.owner}` : "";
    return `${index + 1}. ${domain.name}${createdAt}${owner}`;
  });
}

module.exports = {
  fetchLatestEnsDomains,
  formatLatestDomainsForLog,
  getLatestEnsDomainsSnapshot,
  getLatestEnsDomainsSummary,
  refreshLatestEnsDomains
};
