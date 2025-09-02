import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

// Load vectors.json
const vectorsPath = path.join(__dirname, 'vectors.json');
const vectorsData = JSON.parse(fs.readFileSync(vectorsPath, 'utf8'));

console.log(`Total vectors: ${vectorsData.length}`);

// Find Purchase Hub content
const purchaseHubVectors = vectorsData.filter(vector => 
  vector.metadata.title?.toLowerCase().includes('purchase hub') ||
  vector.metadata.text?.toLowerCase().includes('purchase hub')
);

console.log(`\nPurchase Hub vectors found: ${purchaseHubVectors.length}`);

purchaseHubVectors.forEach((vector, index) => {
  console.log(`\n--- Purchase Hub Vector ${index + 1} ---`);
  console.log(`Title: "${vector.metadata.title}"`);
  console.log(`Type: ${vector.metadata.type}`);
  console.log(`Key: ${vector.metadata.key}`);
  console.log(`Text preview: ${vector.metadata.text?.substring(0, 200)}...`);
  console.log(`Original text preview: ${vector.metadata.originalText?.substring(0, 200)}...`);
});

// Test simple text search
const query = "generate high level epics for purchase hub";
console.log(`\n--- Testing query: "${query}" ---`);

// Simple keyword matching
const keywordMatches = vectorsData.filter(vector => {
  const text = (vector.metadata.text || '').toLowerCase();
  const title = (vector.metadata.title || '').toLowerCase();
  const queryLower = query.toLowerCase();
  
  return text.includes('purchase hub') || 
         title.includes('purchase hub') ||
         text.includes('centralized transaction') ||
         text.includes('pro-returns') ||
         text.includes('apal stores');
});

console.log(`\nKeyword matches found: ${keywordMatches.length}`);
keywordMatches.forEach((vector, index) => {
  console.log(`${index + 1}. "${vector.metadata.title}" - Type: ${vector.metadata.type}`);
}); 