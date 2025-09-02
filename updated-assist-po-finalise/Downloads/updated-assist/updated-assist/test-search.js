import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

// Test the actual search functionality
function testSearch() {
  console.log('🔍 Testing RAG Search Functionality...\n');
  
  const vectorsPath = path.join(process.cwd(), 'vectors.json');
  if (!fs.existsSync(vectorsPath)) {
    console.log('❌ vectors.json not found.');
    return;
  }
  
  const vectors = JSON.parse(fs.readFileSync(vectorsPath, 'utf-8'));
  console.log(`📊 Loaded ${vectors.length} vectors\n`);
  
  // Test queries
  const testQueries = [
    'purchase hub',
    'purchase hub problem statement',
    'generate epics for purchase hub',
    'centralized transaction repository'
  ];
  
  testQueries.forEach(query => {
    console.log(`\n🔎 Testing query: "${query}"`);
    
    const queryLower = query.toLowerCase();
    const expandedQuery = expandQuery(query);
    console.log(`   Expanded query: "${expandedQuery}"`);
    
    // Simulate the hybrid search logic
    const keywordResults = vectors.filter(vector => {
      if (!vector.metadata) return false;
      
      const title = vector.metadata.title?.toLowerCase() || '';
      const text = vector.metadata.text?.toLowerCase() || '';
      const titleKeywords = vector.metadata.titleKeywords || [];
      
      // Check if any query terms match title or content
      const queryTerms = queryLower.split(/\s+/);
      const expandedTerms = expandedQuery.toLowerCase().split(/\s+/);
      
      // Check title match (higher weight)
      const titleMatch = queryTerms.some(term => 
        title.includes(term) || titleKeywords.some((keyword) => keyword.includes(term))
      );
      
      // Check content match
      const contentMatch = queryTerms.some(term => text.includes(term));
      
      // Check expanded terms
      const expandedMatch = expandedTerms.some(term => 
        title.includes(term) || text.includes(term)
      );
      
      return titleMatch || contentMatch || expandedMatch;
    });
    
    console.log(`   Found ${keywordResults.length} matches:`);
    
    if (keywordResults.length > 0) {
      keywordResults.slice(0, 3).forEach((result, index) => {
        const title = result.metadata.title || 'Untitled';
        const type = result.metadata.type || 'unknown';
        const hasTitleInText = result.metadata.text?.includes('Title:') || false;
        
        console.log(`     ${index + 1}. "${title}" (${type})`);
        console.log(`        - Title in text: ${hasTitleInText ? '✅' : '❌'}`);
        console.log(`        - Content preview: "${result.metadata.text?.substring(0, 80)}..."`);
      });
    } else {
      console.log('     ❌ No matches found');
    }
  });
}

// Query expansion function (copied from localRag.ts)
function expandQuery(query) {
  const queryLower = query.toLowerCase();
  const expandedTerms = [query];
  
  // Add common variations and synonyms
  if (queryLower.includes('purchase')) {
    expandedTerms.push('buying', 'procurement', 'acquisition');
  }
  if (queryLower.includes('hub')) {
    expandedTerms.push('center', 'portal', 'platform');
  }
  if (queryLower.includes('problem')) {
    expandedTerms.push('issue', 'challenge', 'difficulty');
  }
  if (queryLower.includes('statement')) {
    expandedTerms.push('description', 'overview', 'summary');
  }
  if (queryLower.includes('centralized')) {
    expandedTerms.push('central', 'unified', 'consolidated');
  }
  if (queryLower.includes('transaction')) {
    expandedTerms.push('purchase', 'order', 'sale');
  }
  
  return expandedTerms.join(' ');
}

// Run the test
testSearch(); 