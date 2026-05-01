function tokenize(text) {
  return text
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, " ")
    .split(/\s+/)
    .filter(Boolean);
}

function lexicalScore(queryTokens, candidateTokens) {
  const tokenSet = new Set(candidateTokens);
  let matches = 0;

  for (const token of queryTokens) {
    if (tokenSet.has(token)) matches += 1;
  }

  if (!queryTokens.length) return 0;
  return matches / queryTokens.length;
}

function semanticBoost(queryTokens, item) {
  const joined = `${item.name || ""} ${item.title || ""} ${item.snippet || ""} ${item.content || ""} ${(item.tags || []).join(" ")}`.toLowerCase();

  const conceptMap = {
    privacy: ["zk", "security", "private", "proof"],
    blockchain: ["web3", "smart", "contract", "on-chain"],
    search: ["query", "ranking", "semantic", "retrieval"],
    ai: ["semantic", "nlp", "model", "intent"]
  };

  let boost = 0;
  for (const token of queryTokens) {
    for (const [concept, aliases] of Object.entries(conceptMap)) {
      if (token === concept || aliases.includes(token)) {
        if (joined.includes(concept) || aliases.some((alias) => joined.includes(alias))) {
          boost += 0.08;
        }
      }
    }
  }

  return Math.min(boost, 0.24);
}

function rankResults(query, items) {
  const queryTokens = tokenize(query);
  const q = query.toLowerCase();

  // STEP 1: HARD FILTER - Only documents containing the query
  const filtered = items.filter((item) => {
    const title = (item.title || "").toLowerCase();
    const domain = (item.domain || "").toLowerCase();
    const content = (item.content || "").toLowerCase();
    const snippet = (item.snippet || "").toLowerCase();

    return (
      title.includes(q) ||
      domain.includes(q) ||
      content.includes(q) ||
      snippet.includes(q)
    );
  });

  // STEP 2: SCORE filtered results with improved weighting
  const scored = filtered.map((item) => {
    const title = (item.title || "").toLowerCase();
    const domain = (item.domain || "").toLowerCase();
    const content = (item.content || "").toLowerCase();

    let score = 0;

    // Exact match in title = highest weight
    if (title === q) score += 10;
    else if (title.includes(q)) score += 5;

    // Domain match
    if (domain.includes(q)) score += 4;

    // Content match
    if (content.includes(q)) score += 2;

    // Semantic boost for related concepts
    const candidateTokens = tokenize(`${item.name || ""} ${item.title || ""} ${item.snippet || ""} ${item.content || ""} ${(item.tags || []).join(" ")}`);
    const lexical = lexicalScore(queryTokens, candidateTokens);
    const boost = semanticBoost(queryTokens, item);
    
    score += Number((lexical * 0.5 + boost).toFixed(3));

    return {
      ...item,
      score: Math.min(0.99, Math.max(0, Number(score.toFixed(3))))
    };
  });

  // STEP 3: REMOVE zero-score results and sort
  return scored
    .filter((item) => item.score > 0)
    .sort((a, b) => b.score - a.score);
}


module.exports = {
  tokenize,
  lexicalScore,
  semanticBoost,
  rankResults
};
