/**
 * TF-IDF Ranking Module
 * Implements TF-IDF scoring for Web3 search results
 */

function tokenize(text) {
  if (!text) return [];
  return text
    .toLowerCase()
    .replace(/[^\w\s]/g, '')
    .split(/\s+/)
    .filter(t => t.length > 0);
}

function calculateTermFrequency(terms, query) {
  const queryTerms = tokenize(query);
  let score = 0;

  queryTerms.forEach(queryTerm => {
    const count = terms.filter(t => t === queryTerm).length;
    if (count > 0) {
      score += count;
    }
  });

  return score;
}

function calculateRelevanceScore(result, query, allResults) {
  const queryTerms = tokenize(query);
  
  // Combine searchable text
  const searchText = [
    result.domain || '',
    result.name || '',
    result.title || '',
    result.snippet || ''
  ].join(' ');
  
  const resultTerms = tokenize(searchText);

  let tfidfScore = 0;

  queryTerms.forEach(queryTerm => {
    // Term Frequency (TF) - how many times term appears in this result
    const termCount = resultTerms.filter(t => t === queryTerm).length;
    const tf = termCount > 0 ? 1 + Math.log(termCount) : 0;

    // Inverse Document Frequency (IDF) - how rare is this term across all results
    const docsWithTerm = allResults.filter(doc => {
      const docText = [
        doc.domain || '',
        doc.name || '',
        doc.title || '',
        doc.snippet || ''
      ].join(' ').toLowerCase();
      return docText.includes(queryTerm);
    }).length;

    const idf = docsWithTerm > 0 ? Math.log(allResults.length / docsWithTerm) : 0;

    tfidfScore += tf * idf;
  });

  // Bonus for domain matches (TLD relevance)
  if (result.domain) {
    const domainTerms = tokenize(result.domain);
    queryTerms.forEach(queryTerm => {
      if (domainTerms.includes(queryTerm)) {
        tfidfScore += 5; // Heavy boost for domain matches
      }
    });
  }

  // Bonus for title matches
  if (result.title) {
    const titleTerms = tokenize(result.title);
    queryTerms.forEach(queryTerm => {
      if (titleTerms.includes(queryTerm)) {
        tfidfScore += 2;
      }
    });
  }

  return Math.max(0, tfidfScore);
}

function rankResults(results, query) {
  // Calculate scores for all results
  const scoredResults = results.map((result, index) => ({
    ...result,
    relevanceScore: calculateRelevanceScore(result, query, results),
    originalIndex: index
  }));

  // Sort by relevance score (highest first)
  const rankedResults = scoredResults.sort((a, b) => {
    if (b.relevanceScore !== a.relevanceScore) {
      return b.relevanceScore - a.relevanceScore;
    }
    // If scores are equal, maintain original order
    return a.originalIndex - b.originalIndex;
  });

  // Remove temporary fields and return
  return rankedResults.map(r => {
    const { originalIndex, ...result } = r;
    return result;
  });
}

module.exports = {
  rankResults,
  calculateRelevanceScore,
  tokenize
};
