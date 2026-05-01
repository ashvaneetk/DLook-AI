import { useState } from "react";
import Landing from "./Landing";

const API_BASE_URL = import.meta.env.VITE_API_URL || "";

function buildSearchUrl(searchQuery, searchPage = 1) {
  const path = `/api/web3compass/search?term=${encodeURIComponent(searchQuery)}&limit=10&page=${Math.max(1, Math.floor(Number(searchPage) || 1))}`;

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
  const [page, setPage] = useState(1);

  async function fetchSearch(searchQuery, searchPage = 1) {
    setHasSearched(true);
    setLoading(true);
    setError("");

    try {
      const url = buildSearchUrl(searchQuery, searchPage);
      console.debug("fetchSearch ->", { url, searchQuery, searchPage });
      const response = await fetch(url, { cache: "no-store" });
      if (!response.ok) throw new Error("Web3Compass search unavailable");

      const data = await response.json();
      console.debug("fetchSearch response meta ->", data.meta);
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

  async function handleSearch(event) {
    event.preventDefault();
    if (!query.trim()) return;

    setPage(1);
    await fetchSearch(query, 1);
  }

  function handleLandingSearch(searchQuery) {
    setQuery(searchQuery);
    setHasSearched(true);
    setPage(1);
    fetchSearch(searchQuery, 1);
  }

  function handlePreviousPage() {
    if (loading || page <= 1) return;

    const nextPage = page - 1;
    setPage(nextPage);
    fetchSearch(query, nextPage);
  }

  function handleNextPage() {
    if (loading) return;

    const nextPage = page + 1;
    setPage(nextPage);
    fetchSearch(query, nextPage);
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
                  Relevance: <strong>{Math.min(100, Math.round(result.score * 100))}%</strong>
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

      <div className="results-footer">
        <div className="page-info">
          {meta?.pageCount !== undefined ? (
            <strong>Page {page} of {meta.pageCount}</strong>
          ) : (
            <strong>Page {page}</strong>
          )}
          {meta?.returned !== undefined && (
            <span className="total-results"> — {meta.returned.toLocaleString()} results</span>
          )}
        </div>

        <div className="pagination-bar bottom">
          <button type="button" onClick={handlePreviousPage} disabled={loading || page <= 1}>
            Previous
          </button>
          <button
            type="button"
            onClick={handleNextPage}
            disabled={loading || (meta?.pageCount !== undefined && page >= meta.pageCount)}
          >
            Next
          </button>
        </div>
      </div>
    </div>
  );
}
