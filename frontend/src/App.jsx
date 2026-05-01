import { useState } from "react";
import Landing from "./Landing";

const API_BASE_URL = import.meta.env.VITE_API_URL || "";

function buildSearchUrl(searchQuery) {
  const path = `/api/web3compass/search?term=${encodeURIComponent(searchQuery)}&limit=10`;

  if (!API_BASE_URL) {
    return path;
  }

  return `${API_BASE_URL.replace(/\/$/, "")}${path}`;
}

export default function App() {
  const [hasSearched, setHasSearched] = useState(false);
  const [query, setQuery] = useState("");
  const [loading, setLoading] = useState(false);
  const [results, setResults] = useState([]);
  const [meta, setMeta] = useState(null);
  const [error, setError] = useState("");

  async function handleSearch(event) {
    event.preventDefault();
    if (!query.trim()) return;

    setHasSearched(true);
    setLoading(true);
    setError("");

    try {
      const response = await fetch(buildSearchUrl(query));
      if (!response.ok) throw new Error("Web3Compass search unavailable");

      const data = await response.json();
      const apiResults = Array.isArray(data.results) ? data.results : [];

      setResults(apiResults);
      setError(apiResults.length ? "" : `No live Web3Compass results found for "${query}".`);

      setMeta({
        ...(data.meta || {}),
        activeQuery: query
      });
    } catch {
      setResults([]);
      setMeta({
        mode: "frontend-error",
        activeQuery: query
      });
      setError("Running in demo mode. Start the backend to enable live Web3Compass search.");
    } finally {
      setLoading(false);
    }
  }

  function handleLandingSearch(searchQuery) {
    setQuery(searchQuery);
    setHasSearched(true);
    performSearch(searchQuery);
  }

  async function performSearch(searchQuery) {
    setLoading(true);
    setError("");

    try {
      const response = await fetch(buildSearchUrl(searchQuery));
      if (!response.ok) throw new Error("Web3Compass search unavailable");

      const data = await response.json();
      const apiResults = Array.isArray(data.results) ? data.results : [];

      setResults(apiResults);
      setError(apiResults.length ? "" : `No live Web3Compass results found for "${searchQuery}".`);

      setMeta({
        ...(data.meta || {}),
        activeQuery: searchQuery
      });
    } catch {
      setResults([]);
      setMeta({
        mode: "frontend-error",
        activeQuery: searchQuery
      });
      setError("Running in demo mode. Start the backend to enable live Web3Compass search.");
    } finally {
      setLoading(false);
    }
  }

  if (!hasSearched) {
    return <Landing onSearch={handleLandingSearch} />;
  }

  return (
    <div className="app-shell">
      <header className="hero">
        <p className="badge">DLook AI</p>
        <h1>AI + Web3 Search Engine</h1>
        <p>
          Live Web3Compass results today. AI ranking comes next.
        </p>
      </header>

      <form className="search-box" onSubmit={handleSearch}>
        <input
          value={query}
          onChange={(event) => setQuery(event.target.value)}
          placeholder="Try: vitalik"
          aria-label="Search query"
        />
        <button type="submit" disabled={loading}>
          {loading ? "Searching..." : "Search"}
        </button>
      </form>

      {error && <p className="hint error">{error}</p>}

      {meta && (
        <div className="meta-card">
          <span>Mode: {meta.mode}</span>
          {meta.engine && <span>Engine: {meta.engine}</span>}
          {meta.title && <span>Title: {meta.title}</span>}
          {meta.searchUrl && <span>Source: {meta.searchUrl}</span>}
          {meta.returned !== undefined && <span>Returned: {meta.returned}</span>}
          <span>Query: {meta.activeQuery}</span>
        </div>
      )}

      <main className="results">
        {!loading && results.length === 0 && (
          <article className="result-card">
            <h3>No results yet</h3>
            <p>Submit a search to display ranked documents.</p>
          </article>
        )}

        {results.map((result) => (
          <article key={result.id || result.url || result.title} className="result-card">
            <div className="result-header">
              {result.domain && <p className="result-name">{result.domain}</p>}
              {result.score !== undefined && (
                <p className="relevance-score">
                  Relevance: <strong>{Math.round(result.score * 100)}%</strong>
                </p>
              )}
            </div>
            <h3>{result.title}</h3>
            {result.url ? (
              <a href={result.url} target="_blank" rel="noreferrer">
                {result.url}
              </a>
            ) : null}
            <p>{result.snippet}</p>
            {Array.isArray(result.alternateUrls) && result.alternateUrls.length > 0 && (
              <small>Also available via {result.alternateUrls.length} alternate source(s)</small>
            )}
          </article>
        ))}
      </main>
    </div>
  );
}
