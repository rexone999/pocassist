import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

// Load vectors.json
const vectorsPath = path.join(__dirname, 'vectors.json');
const vectorsData = JSON.parse(fs.readFileSync(vectorsPath, 'utf8'));

console.log(`Total vectors in database: ${vectorsData.length}`);

// Generic RAG search test function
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
    console.log(`Decision: Use context and send to LLM`);
  } else {
    console.log(`❌ No relevant context found`);
    console.log(`Decision: Send query directly to LLM`);
  }
  
  return topK;
}

// Function to get user input
function getUserInput() {
  const args = process.argv.slice(2);
  if (args.length > 0) {
    return args.join(' ');
  }
  
  // Default test queries if no input provided
  return [
    "generate high level epics for purchase hub",
    "generate high level epics for building e commerce website", 
    "generate high level epics for user authentication",
    "generate high level epics for mobile app development"
  ];
}

// Main test function
function runTests() {
  const queries = getUserInput();
  
  if (Array.isArray(queries)) {
    // Test multiple queries
    queries.forEach((query, index) => {
      console.log(`\n${'='.repeat(60)}`);
      console.log(`TEST ${index + 1}: "${query}"`);
      console.log(`${'='.repeat(60)}`);
      
      const mockEmbedding = new Array(1536).fill(0.1);
      testRagSearch(query, mockEmbedding, undefined, "");
    });
  } else {
    // Test single query
    console.log(`\n${'='.repeat(60)}`);
    console.log(`TESTING: "${queries}"`);
    console.log(`${'='.repeat(60)}`);
    
    const mockEmbedding = new Array(1536).fill(0.1);
    testRagSearch(queries, mockEmbedding, undefined, "");
  }
  
  console.log(`\n${'='.repeat(60)}`);
  console.log(`TESTING COMPLETE`);
  console.log(`${'='.repeat(60)}`);
}

// Show database overview
console.log(`\n=== Database Overview ===`);
console.log(`Total vectors: ${vectorsData.length}`);

const typeCounts = {};
vectorsData.forEach(vector => {
  const type = vector.metadata?.type || 'unknown';
  typeCounts[type] = (typeCounts[type] || 0) + 1;
});

console.log(`\nContent types in database:`);
Object.entries(typeCounts).forEach(([type, count]) => {
  console.log(`  ${type}: ${count} vectors`);
});

// Show sample titles
console.log(`\nSample titles in database:`);
vectorsData.slice(0, 10).forEach((vector, index) => {
  console.log(`  ${index + 1}. "${vector.metadata.title || 'No title'}"`);
});

// Run tests
runTests(); 