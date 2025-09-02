import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

// Load vectors.json
const vectorsPath = path.join(__dirname, 'vectors.json');
const vectorsData = JSON.parse(fs.readFileSync(vectorsPath, 'utf8'));

console.log(`Total vectors in database: ${vectorsData.length}`);

// Simple cosine similarity function
function cosineSimilarity(a, b) {
  if (a.length !== b.length) return 0;
  let dotProduct = 0;
  let normA = 0;
  let normB = 0;
  for (let i = 0; i < a.length; i++) {
    dotProduct += a[i] * b[i];
    normA += a[i] * a[i];
    normB += b[i] * b[i];
  }
  return dotProduct / (Math.sqrt(normA) * Math.sqrt(normB));
}

// Test queries
const testQueries = [
  "generate high level epics for purchase hub",
  "generate high level epics for building e commerce website",
  "generate high level epics for user authentication",
  "generate high level epics for mobile app development"
];

testQueries.forEach((query, index) => {
  console.log(`\n=== Test ${index + 1}: "${query}" ===`);
  
  // Simple keyword matching
  const keywordMatches = vectorsData.filter(vector => {
    const text = (vector.metadata.text || '').toLowerCase();
    const title = (vector.metadata.title || '').toLowerCase();
    const queryLower = query.toLowerCase();
    
    return text.includes('purchase hub') || 
           title.includes('purchase hub') ||
           text.includes('e commerce') ||
           title.includes('e commerce') ||
           text.includes('authentication') ||
           title.includes('authentication') ||
           text.includes('mobile') ||
           title.includes('mobile');
  });
  
  console.log(`Keyword matches found: ${keywordMatches.length}`);
  keywordMatches.forEach((vector, idx) => {
    console.log(`  ${idx + 1}. "${vector.metadata.title || 'No title'}" - Type: ${vector.metadata.type}`);
  });
  
  // Show top 5 vectors by title
  console.log(`\nTop 5 vectors by title:`);
  vectorsData.slice(0, 5).forEach((vector, idx) => {
    console.log(`  ${idx + 1}. "${vector.metadata.title || 'No title'}" - Type: ${vector.metadata.type}`);
  });
});

// Test specific search for Purchase Hub
console.log(`\n=== Testing Purchase Hub Search ===`);
const purchaseHubVectors = vectorsData.filter(vector => 
  vector.metadata.title?.toLowerCase().includes('purchase hub') ||
  vector.metadata.text?.toLowerCase().includes('purchase hub')
);

console.log(`Purchase Hub vectors found: ${purchaseHubVectors.length}`);
purchaseHubVectors.forEach((vector, index) => {
  console.log(`\n--- Purchase Hub Vector ${index + 1} ---`);
  console.log(`Title: "${vector.metadata.title}"`);
  console.log(`Type: ${vector.metadata.type}`);
  console.log(`Text preview: ${vector.metadata.text?.substring(0, 200)}...`);
});

// Test similarity calculation (mock embedding)
console.log(`\n=== Testing Similarity Calculation ===`);
const mockQueryEmbedding = new Array(1536).fill(0.1); // Mock embedding

const similarities = vectorsData.map((vector, index) => ({
  index,
  similarity: Math.random() * 0.5 + 0.3, // Mock similarity
  metadata: vector.metadata
}));

similarities.sort((a, b) => b.similarity - a.similarity);

console.log(`Top 5 similarities (mock):`);
similarities.slice(0, 5).forEach((item, index) => {
  console.log(`  ${index + 1}. "${item.metadata.title || 'No title'}" - Similarity: ${item.similarity.toFixed(3)}`);
});

console.log(`\n=== Test Complete ===`); 