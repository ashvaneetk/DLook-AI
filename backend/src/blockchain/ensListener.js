const { ethers } = require("ethers");

const {
  markEnsListenerError,
  markEnsListenerStarted,
  markEnsListenerStopped,
  recordEnsEvent,
  setEnsListenerStatus
} = require("./ensDiscoveryStore");

const ENS_REGISTRAR_CONTROLLER_ADDRESS = "0x253553366da8546fc250f225fe3d25d0c782303b";
const ENS_BASE_REGISTRAR_ADDRESS = "0x57f1887a8bf19b14fc0df6fd9b2acc9af147ea85";

const ENS_REGISTRAR_CONTROLLER_ABI = [
  "event NameRegistered(string name, bytes32 indexed label, address indexed owner, uint cost, uint expires)",
  "event NameRenewed(string name, bytes32 indexed label, uint cost, uint expires)"
];

const ENS_BASE_REGISTRAR_ABI = [
  "event Transfer(address indexed from, address indexed to, uint256 indexed tokenId)"
];

function normalizeDomainInput(name) {
  const value = `${name || ""}`.trim().toLowerCase();
  if (!value) {
    return null;
  }

  return value.endsWith(".eth") ? value : `${value}.eth`;
}

function formatLabelHash(labelHash) {
  if (labelHash == null) {
    return null;
  }

  return `${labelHash}`.toLowerCase();
}

function createProvider({ rpcUrl, wsUrl }) {
  if (wsUrl) {
    return {
      provider: new ethers.WebSocketProvider(wsUrl),
      transport: "websocket"
    };
  }

  if (rpcUrl) {
    return {
      provider: new ethers.JsonRpcProvider(rpcUrl),
      transport: "rpc-polling"
    };
  }

  return {
    provider: null,
    transport: null
  };
}

function getTokenIdLabelHash(tokenId) {
  try {
    return ethers.toBeHex(tokenId, 32).toLowerCase();
  } catch (_error) {
    return null;
  }
}

async function startEnsDiscoveryListener(options = {}) {
  const enabled = options.enabled !== false;

  if (!enabled) {
    setEnsListenerStatus({
      active: false,
      transport: "disabled",
      lastError: null
    });

    return {
      active: false,
      transport: "disabled",
      stop: async () => undefined
    };
  }

  const { provider, transport } = createProvider({
    rpcUrl: options.rpcUrl,
    wsUrl: options.wsUrl
  });

  if (!provider) {
    throw new Error("Missing ALCHEMY_URL or ALCHEMY_WS_URL for the ENS listener");
  }

  const registrarController = new ethers.Contract(
    ENS_REGISTRAR_CONTROLLER_ADDRESS,
    ENS_REGISTRAR_CONTROLLER_ABI,
    provider
  );

  const baseRegistrar = new ethers.Contract(
    ENS_BASE_REGISTRAR_ADDRESS,
    ENS_BASE_REGISTRAR_ABI,
    provider
  );

  const eventHandlers = [];

  const handleNameRegistered = async (name, label, owner, cost, expires, event) => {
    try {
      const domainName = normalizeDomainInput(name);
      const labelHash = formatLabelHash(label);

      recordEnsEvent({
        eventType: "NameRegistered",
        source: "ens-registrar-controller",
        domainName,
        labelHash,
        owner,
        contractAddress: event.address,
        blockNumber: event.blockNumber,
        transactionHash: event.transactionHash,
        logIndex: event.logIndex,
        expiresAt: Number.isFinite(Number(expires)) ? Number(expires) : null,
        metadata: {
          cost: cost != null ? `${cost}` : null
        }
      });
    } catch (error) {
      markEnsListenerError(error);
    }
  };

  const handleNameRenewed = async (name, label, cost, expires, event) => {
    try {
      const domainName = normalizeDomainInput(name);
      const labelHash = formatLabelHash(label);

      recordEnsEvent({
        eventType: "NameRenewed",
        source: "ens-registrar-controller",
        domainName,
        labelHash,
        contractAddress: event.address,
        blockNumber: event.blockNumber,
        transactionHash: event.transactionHash,
        logIndex: event.logIndex,
        expiresAt: Number.isFinite(Number(expires)) ? Number(expires) : null,
        metadata: {
          cost: cost != null ? `${cost}` : null
        }
      });
    } catch (error) {
      markEnsListenerError(error);
    }
  };

  const handleTransfer = async (from, to, tokenId, event) => {
    try {
      const labelHash = getTokenIdLabelHash(tokenId);

      recordEnsEvent({
        eventType: "Transfer",
        source: "ens-base-registrar",
        labelHash,
        owner: to,
        previousOwner: from,
        contractAddress: event.address,
        blockNumber: event.blockNumber,
        transactionHash: event.transactionHash,
        logIndex: event.logIndex
      });
    } catch (error) {
      markEnsListenerError(error);
    }
  };

  registrarController.on("NameRegistered", handleNameRegistered);
  registrarController.on("NameRenewed", handleNameRenewed);
  baseRegistrar.on("Transfer", handleTransfer);

  eventHandlers.push(() => registrarController.off("NameRegistered", handleNameRegistered));
  eventHandlers.push(() => registrarController.off("NameRenewed", handleNameRenewed));
  eventHandlers.push(() => baseRegistrar.off("Transfer", handleTransfer));

  markEnsListenerStarted({ transport });

  if (typeof provider.on === "function") {
    provider.on("error", (error) => {
      markEnsListenerError(error);
    });
  }

  return {
    active: true,
    transport,
    stop: async () => {
      for (const removeHandler of eventHandlers) {
        try {
          removeHandler();
        } catch (_error) {
          // Listener cleanup should not block shutdown.
        }
      }

      if (typeof provider.destroy === "function") {
        await provider.destroy();
      }

      markEnsListenerStopped();
    }
  };
}

module.exports = {
  startEnsDiscoveryListener
};
