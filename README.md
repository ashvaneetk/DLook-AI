# DLook AI – Web3 AI Search Prototype

DLook AI is a working prototype that demonstrates how AI-assisted search and Web3 trust signals can be combined in a modern application.

## What is implemented now

- **Frontend (working now)**: React + Vite search UI with live API integration and graceful demo fallback
- **Backend (working)**: Node.js + Express API for semantic-style ranking
- **AI module (prototype)**: lightweight NLP-inspired ranking logic (`semanticRanker`)
- **Blockchain module (prototype)**: tamper-evident hash-chained search logging

## Project structure

```
DLook-AI/
├─ frontend/                # React app
│  ├─ src/
│  │  ├─ App.jsx
│  │  ├─ main.jsx
│  │  └─ styles.css
│  └─ vite.config.js
├─ backend/                 # Node API
│  └─ src/
│     ├─ ai/semanticRanker.js
│     ├─ blockchain/ensDiscoveryStore.js
│     ├─ blockchain/ensListener.js
│     ├─ blockchain/searchLogChain.js
│     ├─ data/searchDataset.js
│     ├─ ipfsContent.js
│     ├─ ensResolver.js
│     ├─ ensSubgraph.js
│     └─ server.js
└─ package.json             # root helper scripts
```

## Run the frontend now (required showcase)

1. Install frontend dependencies:
	- `npm install --prefix frontend`
2. Start frontend:
	- `npm run dev:frontend`
3. Open:
	- `http://localhost:5173`

> The UI works even if backend is not running (demo fallback mode).

## Optional: Run full stack

1. Install backend dependencies:
	- `npm install --prefix backend`
2. Start backend:
	- `npm run dev:backend`
3. Frontend will call backend via `/api/search` proxy.

## ENS domain discovery listener

The backend can also watch ENS events directly from Ethereum through Alchemy.

1. Add these values in your local backend `.env`:
	- `ALCHEMY_URL=https://eth-mainnet.g.alchemy.com/v2/YOUR_API_KEY`
	- `ALCHEMY_WS_URL=`
	- `ENS_LISTENER_ENABLED=true`
2. Install backend dependencies:
	- `npm install --prefix backend`
3. Start the backend:
	- `npm run dev:backend`
4. Inspect discovered ENS domains:
	- `GET /api/ens/discovery`

The first pass listens for ENS registration and ownership changes, not resolver or text-record updates.

## ENS to IPFS content extraction

The backend can also resolve ENS domains to contenthash values, fetch the linked IPFS page, extract readable text and metadata, and keep the processed result in memory.

1. Make sure your backend `.env` includes an Alchemy HTTP endpoint:
	- `ALCHEMY_URL=https://eth-mainnet.g.alchemy.com/v2/YOUR_API_KEY`
2. Start the backend:
	- `npm run dev:backend`
3. Resolve a domain and fetch its content:
	- `GET /api/ens/resolve?name=vitalik.eth`
	- `GET /api/ipfs/content?name=vitalik.eth`
4. Inspect stored extracted content:
	- `GET /api/ipfs/store`

If a domain has no resolver or no linked contenthash, the API returns a graceful status instead of failing the request.

## Sample backend endpoints

- `GET /api/health`
- `GET /api/search?q=decentralized+ai+search`
- `GET /api/ens/discovery`
- `GET /api/ens/resolve?name=vitalik.eth`
- `GET /api/ipfs/content?name=vitalik.eth`
- `GET /api/ipfs/store`

## Notes

- The blockchain component currently simulates on-chain trust using a local hash chain.
- AI ranking is a prototype module and can be replaced with embeddings/vector DB later.
