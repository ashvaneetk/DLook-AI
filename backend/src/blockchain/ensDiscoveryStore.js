const state = {
  domains: new Map(),
  events: [],
  eventKeys: new Set(),
  listener: {
    active: false,
    transport: "idle",
    startedAt: null,
    stoppedAt: null,
    lastEventAt: null,
    lastError: null,
    latestBlock: null
  }
};

function normalizeDomainName(name) {
  const rawName = `${name || ""}`.trim().toLowerCase();

  if (!rawName) {
    return null;
  }

  return rawName.endsWith(".eth") ? rawName : `${rawName}.eth`;
}

function normalizeHash(value) {
  if (value == null) {
    return null;
  }

  const stringValue = `${value}`.trim().toLowerCase();
  if (!stringValue) {
    return null;
  }

  return stringValue.startsWith("0x") ? stringValue : `0x${stringValue}`;
}

function normalizeAddress(value) {
  if (value == null) {
    return null;
  }

  const stringValue = `${value}`.trim();
  return stringValue || null;
}

function getDomainKey({ domainName, labelHash }) {
  return labelHash || domainName || null;
}

function upsertDomain(domainKey, patch) {
  const existing = state.domains.get(domainKey) || {
    domainKey,
    domainName: patch.domainName || null,
    labelHash: patch.labelHash || null,
    owner: patch.owner || null,
    previousOwner: patch.previousOwner || null,
    status: patch.status || "unknown",
    firstSeenAt: patch.observedAt,
    lastSeenAt: patch.observedAt,
    latestBlock: patch.blockNumber || null,
    latestTransactionHash: patch.transactionHash || null,
    latestEventType: patch.eventType,
    discoveryCount: 0,
    lastEvent: null
  };

  const updated = {
    ...existing,
    domainName: patch.domainName || existing.domainName,
    labelHash: patch.labelHash || existing.labelHash,
    owner: patch.owner || existing.owner,
    previousOwner: patch.previousOwner || existing.previousOwner,
    status: patch.status || existing.status,
    lastSeenAt: patch.observedAt,
    latestBlock: patch.blockNumber || existing.latestBlock,
    latestTransactionHash: patch.transactionHash || existing.latestTransactionHash,
    latestEventType: patch.eventType,
    discoveryCount: existing.discoveryCount + 1,
    lastEvent: patch
  };

  state.domains.set(domainKey, updated);
  return updated;
}

function recordEnsEvent(event) {
  const normalizedEvent = {
    eventKey: `${event.eventType}:${event.transactionHash || "no-tx"}:${event.logIndex ?? "no-log"}`,
    eventType: event.eventType,
    source: event.source || "ens",
    domainName: normalizeDomainName(event.domainName),
    labelHash: normalizeHash(event.labelHash),
    owner: normalizeAddress(event.owner),
    previousOwner: normalizeAddress(event.previousOwner),
    contractAddress: normalizeAddress(event.contractAddress),
    blockNumber: Number.isFinite(Number(event.blockNumber)) ? Number(event.blockNumber) : null,
    transactionHash: event.transactionHash || null,
    logIndex: Number.isFinite(Number(event.logIndex)) ? Number(event.logIndex) : null,
    expiresAt: event.expiresAt || null,
    observedAt: new Date().toISOString(),
    metadata: event.metadata && typeof event.metadata === "object" ? { ...event.metadata } : {}
  };

  if (state.eventKeys.has(normalizedEvent.eventKey)) {
    return null;
  }

  state.eventKeys.add(normalizedEvent.eventKey);
  state.events.push(normalizedEvent);
  state.listener.lastEventAt = normalizedEvent.observedAt;

  if (normalizedEvent.blockNumber != null) {
    state.listener.latestBlock = state.listener.latestBlock == null
      ? normalizedEvent.blockNumber
      : Math.max(state.listener.latestBlock, normalizedEvent.blockNumber);
  }

  const domainKey = getDomainKey(normalizedEvent);
  if (domainKey) {
    const status = normalizedEvent.eventType === "NameRegistered"
      ? "registered"
      : normalizedEvent.eventType === "Transfer"
        ? "transferred"
        : normalizedEvent.eventType === "NameRenewed"
          ? "renewed"
          : "updated";

    upsertDomain(domainKey, {
      ...normalizedEvent,
      status
    });
  }

  return normalizedEvent;
}

function setEnsListenerStatus(patch) {
  state.listener = {
    ...state.listener,
    ...patch
  };
}

function markEnsListenerStarted({ transport }) {
  setEnsListenerStatus({
    active: true,
    transport,
    startedAt: new Date().toISOString(),
    stoppedAt: null,
    lastError: null
  });
}

function markEnsListenerStopped() {
  setEnsListenerStatus({
    active: false,
    transport: "stopped",
    stoppedAt: new Date().toISOString()
  });
}

function markEnsListenerError(error) {
  setEnsListenerStatus({
    lastError: error instanceof Error ? error.message : `${error}`
  });
}

function getEnsListenerStatus() {
  return {
    ...state.listener
  };
}

function getEnsDiscoverySnapshot(limit = 25) {
  const safeLimit = Number.isFinite(limit) ? Math.max(1, Math.floor(limit)) : 25;
  const domains = Array.from(state.domains.values())
    .sort((left, right) => new Date(right.lastSeenAt).getTime() - new Date(left.lastSeenAt).getTime())
    .slice(0, safeLimit);

  return {
    domains,
    events: state.events.slice(-safeLimit).reverse(),
    summary: {
      domainCount: state.domains.size,
      eventCount: state.events.length,
      latestBlock: state.listener.latestBlock,
      listenerActive: state.listener.active,
      transport: state.listener.transport,
      startedAt: state.listener.startedAt,
      stoppedAt: state.listener.stoppedAt,
      lastEventAt: state.listener.lastEventAt,
      lastError: state.listener.lastError
    }
  };
}

module.exports = {
  getEnsDiscoverySnapshot,
  getEnsListenerStatus,
  markEnsListenerError,
  markEnsListenerStarted,
  markEnsListenerStopped,
  recordEnsEvent,
  setEnsListenerStatus
};
