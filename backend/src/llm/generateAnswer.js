const crypto = require("crypto");

const GEMINI_API_KEY = process.env.GEMINI_API_KEY;
const GEMINI_MODEL = process.env.GEMINI_MODEL || "gemini-1.5-flash";

function sha256(value) {
  return crypto.createHash("sha256").update(value).digest("hex");
}

function buildContext(results) {
  // Only use results with relevance score > 0
  const relevantResults = results.filter((r) => r.score > 0);
  
  return relevantResults
    .slice(0, 3)
    .map((item, index) => `${index + 1}. ${item.title} - ${item.snippet}`)
    .join("\n");
}

function buildFallbackAnswer(query, results) {
  // Filter out irrelevant results (score <= 0)
  const relevantResults = results.filter((r) => r.score > 0);

  if (!relevantResults.length) {
    return `No relevant Web3 content found for "${query}". Try searching for Web3 domains, DeFi protocols, or blockchain services.`;
  }

  const top = relevantResults[0];
  const second = relevantResults[1];

  if (!second) {
    return `For "${query}", the top match is "${top.title}": ${top.snippet}`;
  }

  return `For "${query}", top results include "${top.title}" and "${second.title}". Summary: ${top.snippet}`;
}

function extractGeminiText(payload) {
  const parts = payload?.candidates?.[0]?.content?.parts;
  if (!Array.isArray(parts)) return null;

  const text = parts
    .map((part) => part?.text || "")
    .join("\n")
    .trim();

  return text || null;
}

async function callGemini(query, results) {
  if (!GEMINI_API_KEY || typeof fetch !== "function") return null;

  const prompt = [
    "You are an assistant for an AI + Web3 search engine.",
    `User query: ${query}`,
    "Top retrieved web results:",
    buildContext(results),
    "Generate one concise, factual paragraph (max 90 words) summarizing the answer using only the provided results."
  ].join("\n\n");

  const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(GEMINI_MODEL)}:generateContent?key=${encodeURIComponent(GEMINI_API_KEY)}`;

  const response = await fetch(endpoint, {
    method: "POST",
    headers: {
      "Content-Type": "application/json"
    },
    body: JSON.stringify({
      contents: [
        {
          role: "user",
          parts: [{ text: prompt }]
        }
      ],
      generationConfig: {
        temperature: 0.2,
        maxOutputTokens: 180
      }
    })
  });

  if (!response.ok) return null;
  const data = await response.json();
  const text = extractGeminiText(data);
  if (!text) return null;

  return {
    text,
    provider: "gemini",
    model: GEMINI_MODEL
  };
}

async function generateLLMAnswer({ query, results }) {
  let answer = null;

  try {
    answer = await callGemini(query, results);
  } catch {
    answer = null;
  }

  if (!answer) {
    answer = {
      text: buildFallbackAnswer(query, results),
      provider: "local-heuristic-llm",
      model: "prototype-summarizer"
    };
  }

  return {
    ...answer,
    hash: sha256(answer.text)
  };
}

module.exports = {
  generateLLMAnswer
};
