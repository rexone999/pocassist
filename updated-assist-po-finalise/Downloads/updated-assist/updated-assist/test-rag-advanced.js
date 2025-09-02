import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

// Load vectors.json
const vectorsPath = path.join(__dirname, 'vectors.json');
const vectorsData = JSON.parse(fs.readFileSync(vectorsPath, 'utf8'));

console.log(`Total vectors in database: ${vectorsData.length}`);

// Mock the RAG search function
function testRagSearch(queryText, queryEmbedding, contextType, contextKey, k = 5) {
  console.log(`\n=== Testing RAG Search ===`);
  console.log(`Query: "${queryText}"`);
  console.log(`Context Type: ${contextType || 'undefined'}`);
  console.log(`Context Key: "${contextKey || ''}"`);
  
  // Filter by contextType and contextKey if provided
  let filteredVectors = vectorsData;
  console.log(`Initial vectors: ${filteredVectors.length}`);
  
  if (contextType) {
    filteredVectors = filteredVectors.filter(v => v.metadata && v.metadata.type === contextType);
    console.log(`After contextType filter: ${filteredVectors.length} vectors`);
  }
  if (contextKey && contextKey.trim() !== '') {
    filteredVectors = filteredVectors.filter(v => v.metadata && v.metadata.key === contextKey);
    console.log(`After contextKey filter: ${filteredVectors.length} vectors`);
  }
  
  // Simple cosine similarity search (mock)
  const similarities = filteredVectors.map((vector, index) => {
    // Mock similarity calculation
    const similarity = Math.random() * 0.8 + 0.2; // Between 0.2 and 1.0
    
    return {
      index,
      similarity,
      metadata: vector.metadata
    };
  });
  
  // Sort by similarity (descending) and take top k
  similarities.sort((a, b) => b.similarity - a.similarity);
  const topK = similarities.slice(0, k);
  
  console.log(`\nTop ${k} results:`);
  topK.forEach((item, index) => {
    console.log(`  ${index + 1}. "${item.metadata.title || 'No title'}" - Similarity: ${item.similarity.toFixed(3)} - Type: ${item.metadata.type || 'unknown'}`);
  });
  
  // Check if top result meets threshold
  const topResult = topK[0];
  const threshold = 0.7;
  
  console.log(`\nThreshold Check:`);
  console.log(`Top result similarity: ${topResult.similarity.toFixed(3)} (threshold: ${threshold})`);
  
  if (topResult.similarity > threshold) {
    console.log(`✅ Relevant context found!`);
    console.log(`Context preview: ${topResult.metadata.text?.substring(0, 100) || 'No text'}...`);
  } else {
    console.log(`❌ No relevant context found - would send query directly to LLM`);
  }
  
  return topK;
}

// Test different queries
const testCases = [
  {
    query: "generate high level epics for purchase hub",
    contextType: undefined,
    contextKey: ""
  },
  {
    query: "generate high level epics for building e commerce website",
    contextType: undefined,
    contextKey: ""
  },
  {
    query: "generate high level epics for user authentication",
    contextType: undefined,
    contextKey: ""
  },
  {
    query: "generate high level epics for mobile app development",
    contextType: undefined,
    contextKey: ""
  }
];

testCases.forEach((testCase, index) => {
  console.log(`\n${'='.repeat(50)}`);
  console.log(`TEST CASE ${index + 1}`);
  console.log(`${'='.repeat(50)}`);
  
  const mockEmbedding = new Array(1536).fill(0.1);
  testRagSearch(testCase.query, mockEmbedding, testCase.contextType, testCase.contextKey);
});

console.log(`\n${'='.repeat(50)}`);
console.log(`TESTING COMPLETE`);
console.log(`${'='.repeat(50)}`); 