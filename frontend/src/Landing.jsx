export default function Landing({ onSearch }) {
  const handleSubmit = (event) => {
    event.preventDefault();
    const query = event.target.elements[0].value.trim();
    if (query) {
      onSearch(query);
    }
  };

  return (
    <div className="landing">
      <header className="landing-hero">
        <div className="logo-section">
          <h1>DLook AI</h1>
          <p className="tagline">Decentralized Web3 Search Engine</p>
        </div>
      </header>

      <form className="landing-search" onSubmit={handleSubmit}>
        <input
          type="text"
          placeholder="Search the Web3..."
          aria-label="Search query"
          autoFocus
        />
        <button type="submit">Search</button>
      </form>

      <div className="landing-features">
        <div className="feature">
          <h3>Live Results</h3>
          <p>Real-time Web3 content powered by Web3Compass</p>
        </div>
        <div className="feature">
          <h3>AI Ranking</h3>
          <p>Semantic ranking coming soon</p>
        </div>
        <div className="feature">
          <h3>Decentralized</h3>
          <p>Search the distributed web</p>
        </div>
      </div>
    </div>
  );
}
