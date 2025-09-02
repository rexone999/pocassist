const express = require("express");
const router = express.Router();
const fs = require("fs");
const path = require("path");
const axios = require("axios");
require("dotenv").config();

const VECTOR_DB_PATH = process.env.VECTOR_DB_PATH || "vector_db.pkl";
const AZURE_OPENAI_ENDPOINT = process.env.AZURE_OPENAI_ENDPOINT;
const AZURE_OPENAI_API_KEY = process.env.AZURE_OPENAI_API_KEY;
const AZURE_OPENAI_DEPLOYMENT_NAME = process.env.AZURE_OPENAI_DEPLOYMENT_NAME;
const AZURE_OPENAI_API_VERSION = process.env.AZURE_OPENAI_API_VERSION;
const AZURE_OPENAI_EMBEDDING_ENDPOINT = process.env.AZURE_OPENAI_EMBEDDING_ENDPOINT;

// Helper: get embedding from Azure OpenAI
async function getAzureEmbedding(text) {
  const response = await axios.post(
    AZURE_OPENAI_EMBEDDING_ENDPOINT,
    { input: text },
    {
      headers: {
        "Content-Type": "application/json",
        "api-key": AZURE_OPENAI_API_KEY,
      },
    }
  );
  return response.data.data[0].embedding;
}

// Helper: cosine similarity
function cosineSimilarity(a, b) {
  const dot = a.reduce((sum, ai, i) => sum + ai * b[i], 0);
  const normA = Math.sqrt(a.reduce((sum, ai) => sum + ai * ai, 0));
  const normB = Math.sqrt(b.reduce((sum, bi) => sum + bi * bi, 0));
  return dot / (normA * normB);
}

// Helper: load vector DB
function loadVectorDB() {
  if (!fs.existsSync(VECTOR_DB_PATH)) return [];
  const data = fs.readFileSync(VECTOR_DB_PATH);
  try {
    return require("picklejs").load(data); // Use a pickle loader for Node.js, or switch to JSON for new data
  } catch (e) {
    console.error("Failed to load pickle vector DB. Consider converting to JSON for Node.js compatibility.");
    return [];
  }
}

// Helper: semantic search
async function semanticSearch(prompt, sources) {
  const SIM_THRESHOLD = 0.4;
  const db = loadVectorDB();
  if (!db.length) return [];
  const promptVec = await getAzureEmbedding(prompt);
  const results = [];
  for (const entry of db) {
    if (!sources.includes(entry.source)) continue;
    const sim = cosineSimilarity(promptVec, entry.vector);
    if (sim >= SIM_THRESHOLD) {
      results.push({ sim, entry });
    }
  }
  results.sort((a, b) => b.sim - a.sim);
  return results;
}

// Helper: call Azure OpenAI LLM
async function callLLM(prompt, context) {
  const messages = [
    { role: "system", content: "You are a helpful assistant." },
    { role: "user", content: context ? `${context}\n\n${prompt}` : prompt },
  ];
  const response = await axios.post(
    AZURE_OPENAI_ENDPOINT,
    {
      messages,
      max_tokens: 512,
      temperature: 0.7,
    },
    {
      headers: {
        "Content-Type": "application/json",
        "api-key": AZURE_OPENAI_API_KEY,
      },
    }
  );
  return response.data.choices[0].message.content;
}

router.post("/", async (req, res) => {
  const { prompt } = req.body;
  console.log("Prompt:", prompt);

  // Always check both Jira and Confluence for context
  const sources = ["jira", "confluence"];
  let context = "";
  let found = await semanticSearch(prompt, sources);

  if (found.length) {
    context = found.map((r) => r.entry.text).join("\n---\n");
    console.log(
      `Found ${found.length} relevant entries in: ${sources.join(", ")}`
    );
    console.log("RAG: Context sent to LLM:", context.slice(0, 500), context.length > 500 ? "...(truncated)" : "");
  } else {
    console.log("No relevant context found in vector DB.");
  }

  // Print steps in terminal
  console.log("Steps:");
  console.log("1. Always running semantic search for context.");
  if (found.length) {
    console.log("2. Context found, sending prompt + context to LLM.");
  } else {
    console.log("2. No context found, sending prompt only to LLM.");
  }

  const llmResponse = await callLLM(prompt, context);
  res.json({ response: llmResponse });
});

module.exports = router;
    } else {
      console.log("2. No context found, sending prompt only to LLM.");
    }
  } else {
    console.log("1. No context selected, sending prompt to LLM.");
  }

  const llmResponse = await callLLM(prompt, context);
  res.json({ response: llmResponse });
});

module.exports = router;
