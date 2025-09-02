import fs from 'fs';
import path from 'path';

// Conditional import for FAISS - only import on server side
let IndexFlatL2: any = null;
if (typeof window === 'undefined') {
  try {
    const faissNode = require('faiss-node');
    IndexFlatL2 = faissNode.IndexFlatL2;
  } catch (error) {
    console.warn('FAISS not available, falling back to simple similarity search');
  }
}

function cosineSimilarity(a: number[], b: number[]): number {
  const dot = a.reduce((sum, ai, i) => sum + ai * b[i], 0);
  const normA = Math.sqrt(a.reduce((sum, ai) => sum + ai * ai, 0));
  const normB = Math.sqrt(b.reduce((sum, bi) => sum + bi * bi, 0));
  return dot / (normA * normB);
}

// Cache for FAISS index
let faissIndex: any = null;
let vectorsMetadata: any[] = [];
let vectorsData: { values: number[]; metadata: any }[] = [];

function initializeFaissIndex() {
  if (faissIndex) return; // Already initialized
  
  const jsonPath = path.resolve(process.cwd(), 'vectors.json');
  if (!fs.existsSync(jsonPath)) return;
  
  const vectors: { values: number[]; metadata: any }[] = JSON.parse(fs.readFileSync(jsonPath, 'utf-8'));
  const filteredVectors = vectors.filter(v => v.values && v.values.length > 0);
  
  if (filteredVectors.length === 0) return;
  
  vectorsData = filteredVectors;
  vectorsMetadata = filteredVectors.map(v => v.metadata);
  
  // Use FAISS if available, otherwise use simple similarity search
  if (IndexFlatL2) {
    try {
      // Create FAISS index
      const dimension = filteredVectors[0].values.length;
      faissIndex = new IndexFlatL2(dimension);
      
      // Convert vectors to Float32Array for FAISS
      const vectorsArray = new Float32Array(filteredVectors.length * dimension);
      
      filteredVectors.forEach((vector, idx) => {
        for (let i = 0; i < dimension; i++) {
          vectorsArray[idx * dimension + i] = vector.values[i];
        }
      });
      
      // Add vectors to index
      faissIndex.add(Array.from(vectorsArray));
    } catch (error) {
      console.warn('FAISS initialization failed, falling back to simple similarity search:', error);
      faissIndex = null;
    }
  }
}

// Query expansion function to include related terms
function expandQuery(query: string): string {
  const queryLower = query.toLowerCase();
  const expandedTerms = [query];
  
  // Only expand if the query is very short or contains specific terms that need expansion
  const queryWords = queryLower.split(/\s+/);
  
  // Only expand for very short queries (1-2 words) or specific technical terms
  if (queryWords.length <= 2) {
    // Add minimal, very specific expansions
    if (queryLower.includes('purchase')) {
      expandedTerms.push('buying'); // Only add 'buying', not procurement/acquisition
    }
    if (queryLower.includes('hub')) {
      expandedTerms.push('center'); // Only add 'center', not portal/platform
    }
  }
  
  // For longer queries, don't expand at all to keep it focused
  if (queryWords.length > 2) {
    return query; // Return original query without expansion
  }
  
  return expandedTerms.join(' ');
}

// Hybrid search function that combines semantic and keyword search
function hybridSearch(query: string, vectors: any[], k: number = 5, similarityThreshold: number = 0.7): any[] {
  const queryLower = query.toLowerCase();
  const expandedQuery = expandQuery(query);
  
  console.log(`[DEBUG] Hybrid Search: Query: "${query}"`);
  console.log(`[DEBUG] Hybrid Search: Expanded query: "${expandedQuery}"`);
  console.log(`[DEBUG] Hybrid Search: Searching through ${vectors.length} vectors`);
  console.log(`[DEBUG] Hybrid Search: Similarity threshold: ${similarityThreshold}`);
  
  // Keyword search on titles and content with scoring
  const scoredResults = vectors.map(vector => {
    const title = vector.metadata?.title?.toLowerCase() || '';
    const text = vector.metadata?.text?.toLowerCase() || '';
    const titleKeywords = vector.metadata?.titleKeywords || [];
    
    // Check if any query terms match title or content
    const queryTerms = queryLower.split(/\s+/);
    const expandedTerms = expandedQuery.toLowerCase().split(/\s+/);
    
    // Check title match (higher weight)
    const titleMatch = queryTerms.some(term => 
      title.includes(term) || titleKeywords.some((keyword: string) => keyword.includes(term))
    );
    
    // Check content match
    const contentMatch = queryTerms.some(term => text.includes(term));
    
    // Check expanded terms (lower weight, only for short queries)
    const expandedMatch = queryTerms.length <= 2 && expandedTerms.some(term => 
      title.includes(term) || text.includes(term)
    );
    
    const matches = titleMatch || contentMatch || expandedMatch;
    
    if (matches) {
      // Calculate score: prioritize exact matches
      let score = 0;
      
      // Check for exact title match first (highest priority)
      if (title === queryLower) {
        score += 50; // Very high weight for exact title match
      } else if (title.includes(queryLower)) {
        score += 30; // High weight for title containing the full query
      } else if (titleMatch) {
        score += 15; // Medium weight for partial title match
      }
      
      // Check for exact content match
      if (text.includes(queryLower)) {
        score += 25; // High weight for exact content match
      } else if (contentMatch) {
        score += 8;  // Lower weight for partial content match
      }
      
      // Check expanded terms (much lower weight, only for short queries)
      if (queryTerms.length <= 2 && expandedMatch) {
        score += 2; // Much lower weight for expanded matches
      }
      
      // Bonus for title containing all query terms
      const allTermsInTitle = queryTerms.every(term => 
        title.includes(term) || titleKeywords.some((keyword: string) => keyword.includes(term))
      );
      if (allTermsInTitle) {
        score += 20;
      }
      
      // Convert score to similarity (0-1 scale)
      const maxPossibleScore = 50 + 30 + 15 + 25 + 8 + 2 + 20; // sum of all possible scores
      const similarity = score / maxPossibleScore;
      
              console.log(`[DEBUG] Hybrid Search: Found match in "${vector.metadata?.title || 'Untitled'}" (similarity: ${similarity.toFixed(3)})`);
      console.log(`[DEBUG] Hybrid Search:   - Title match: ${titleMatch}`);
      console.log(`[DEBUG] Hybrid Search:   - Content match: ${contentMatch}`);
      console.log(`[DEBUG] Hybrid Search:   - Expanded match: ${expandedMatch}`);
      
      return { ...vector, score, similarity };
    }
    
    return null;
  }).filter(result => result !== null);
  
  // Filter by similarity threshold
  const thresholdResults = scoredResults.filter(result => result.similarity >= similarityThreshold);
  console.log(`[DEBUG] Hybrid Search: After threshold filter (>=${similarityThreshold}): ${thresholdResults.length} results`);
  
  // Show all results before filtering for debugging
  console.log(`[DEBUG] Hybrid Search: All matches before threshold filtering:`);
  scoredResults.slice(0, 5).forEach((result, index) => {
    console.log(`  ${index + 1}. "${result.metadata.title}" - Similarity: ${result.similarity.toFixed(3)}`);
  });
  
          // Specifically look for Purchase Hub in results
        const purchaseHubResult = scoredResults.find(result =>
          result.metadata.title?.toLowerCase().includes('purchase hub') ||
          result.metadata.text?.toLowerCase().includes('purchase hub')
        );

        if (purchaseHubResult) {
          console.log(`[DEBUG] Hybrid Search: Purchase Hub found!`);
          console.log(`  Title: "${purchaseHubResult.metadata.title}"`);
          console.log(`  Similarity: ${purchaseHubResult.similarity.toFixed(3)}`);
          console.log(`  Rank: ${scoredResults.findIndex(r => r === purchaseHubResult) + 1} of ${scoredResults.length}`);
        } else {
          console.log(`[DEBUG] Hybrid Search: Purchase Hub NOT found in results!`);
        }
  
  // Sort by score (descending) and take top k
  thresholdResults.sort((a, b) => b.score - a.score);
  
  console.log(`[DEBUG] Hybrid Search: Found ${thresholdResults.length} keyword matches above threshold`);
  
  return thresholdResults.slice(0, k);
}

/**
 * Enhanced RAG context retrieval with hybrid search
 * contextType: 'jira' | 'confluence' | 'attachment' | undefined (undefined for all sources)
 * contextKey: projectKey (for jira) or spaceKey (for confluence) or filename (for attachment)
 */
export function getRagContextFromJson(queryEmbedding: number[], contextType: 'jira' | 'confluence' | 'attachment' | undefined, contextKey: string, k = 5, withScores = false, queryText?: string): any {
  // Initialize FAISS index if not already done
  initializeFaissIndex();
  
  if (vectorsData.length === 0) return [];
  
  // Filter by contextType and contextKey if provided
  let filteredVectors = vectorsData;
  console.log(`[DEBUG] RAG Search: Total vectors: ${vectorsData.length}`);
  console.log(`[DEBUG] RAG Search: contextType: ${contextType}, contextKey: "${contextKey}"`);
  
  if (contextType) {
    filteredVectors = filteredVectors.filter(v => v.metadata && v.metadata.type === contextType);
    console.log(`[DEBUG] RAG Search: After contextType filter: ${filteredVectors.length} vectors`);
  }
  if (contextKey && contextKey.trim() !== '') {
    filteredVectors = filteredVectors.filter(v => v.metadata && v.metadata.key === contextKey);
    console.log(`[DEBUG] RAG Search: After contextKey filter: ${filteredVectors.length} vectors`);
  }
  
  console.log(`[DEBUG] RAG Search: Final filtered vectors: ${filteredVectors.length}`);
  
  // Use the provided query text or fallback to a generic search
  const searchQueryText = queryText || "user query";
  
  // Perform hybrid search first
  const hybridResults = hybridSearch(searchQueryText, filteredVectors, Math.min(k * 2, 10));
  
  // If hybrid search found results, use them
  if (hybridResults.length > 0) {
    const results = hybridResults.slice(0, k).map((result, index) => ({
      metadata: result.metadata,
      distance: 1 - (0.9 - index * 0.1), // Assign decreasing scores
      hybridScore: true
    }));
    
    if (withScores) {
      return results;
    } else {
      return results.map((item) => item.metadata);
    }
  }
  
  // Fallback to semantic search if hybrid search didn't find relevant results
  // Use FAISS if available
  if (faissIndex && IndexFlatL2) {
    try {
      // Convert query to array
      const queryArray = Array.from(queryEmbedding);
      
      // Search using FAISS
      const { distances, labels } = faissIndex.search(queryArray, k);
      
      const results = [];
      for (let i = 0; i < labels.length; i++) {
        const idx = labels[i];
        if (idx >= 0 && idx < vectorsMetadata.length) {
          const result = {
            metadata: vectorsMetadata[idx],
            distance: distances[i]
          };
          results.push(result);
        }
      }
      
      if (withScores) {
        return results;
      } else {
        return results.map((item) => item.metadata);
      }
    } catch (error) {
      console.warn('FAISS search failed, falling back to simple similarity search:', error);
    }
  }
  
  // Fallback to simple cosine similarity search
  const similarities = filteredVectors.map((vector, index) => ({
    index,
    similarity: cosineSimilarity(queryEmbedding, vector.values),
    metadata: vector.metadata
  }));
  
  // Filter by similarity threshold
  const thresholdSimilarities = similarities.filter(item => item.similarity >= 0.7);
  console.log(`[DEBUG] Semantic Search: After threshold filter (>=0.7): ${thresholdSimilarities.length} results`);
  
  // Sort by similarity (descending) and take top k
  thresholdSimilarities.sort((a, b) => b.similarity - a.similarity);
  const topK = thresholdSimilarities.slice(0, k);
  
  if (withScores) {
    return topK.map(item => ({
      metadata: item.metadata,
      distance: 1 - item.similarity // Convert similarity to distance
    }));
  } else {
    return topK.map(item => item.metadata);
  }
}

/**
 * Enhanced RAG context retrieval with query text for better hybrid search
 * This function accepts both query text and embedding for optimal search results
 */
export function getRagContextWithQueryText(queryText: string, queryEmbedding: number[], contextType: 'jira' | 'confluence' | 'attachment' | undefined, contextKey: string, k = 5, withScores = false): any {
  // Initialize FAISS index if not already done
  initializeFaissIndex();
  
  if (vectorsData.length === 0) return [];
  
  // Filter by contextType and contextKey if provided
  let filteredVectors = vectorsData;
  console.log(`[DEBUG] Semantic Search: Total vectors: ${vectorsData.length}`);
  console.log(`[DEBUG] Semantic Search: contextType: ${contextType}, contextKey: "${contextKey}"`);
  
  if (contextType) {
    filteredVectors = filteredVectors.filter(v => v.metadata && v.metadata.type === contextType);
    console.log(`[DEBUG] Semantic Search: After contextType filter: ${filteredVectors.length} vectors`);
  }
  if (contextKey && contextKey.trim() !== '') {
    filteredVectors = filteredVectors.filter(v => v.metadata && v.metadata.key === contextKey);
    console.log(`[DEBUG] Semantic Search: After contextKey filter: ${filteredVectors.length} vectors`);
  }
  
  console.log(`[DEBUG] Semantic Search: Final filtered vectors: ${filteredVectors.length}`);
  // Use FAISS if available
  if (faissIndex && IndexFlatL2) {
    try {
      // Convert query to array
      const queryArray = Array.from(queryEmbedding);
      
      // Search using FAISS
      const { distances, labels } = faissIndex.search(queryArray, k);
      
      const results = [];
      for (let i = 0; i < labels.length; i++) {
        const idx = labels[i];
        if (idx >= 0 && idx < vectorsMetadata.length) {
          const result = {
            metadata: vectorsMetadata[idx],
            distance: distances[i]
          };
          results.push(result);
        }
      }
      
      if (withScores) {
        return results;
      } else {
        return results.map((item) => item.metadata);
      }
    } catch (error) {
      console.warn('FAISS search failed, falling back to simple similarity search:', error);
    }
  }
  
  // Simple cosine similarity search
  const similarities = filteredVectors.map((vector, index) => {
    const similarity = cosineSimilarity(queryEmbedding, vector.values);
    
    return {
      index,
      similarity,
      metadata: vector.metadata
    };
  });
  
  // Sort by similarity (descending) and take top k
  similarities.sort((a, b) => b.similarity - a.similarity);
  const topK = similarities.slice(0, k);
  
  if (withScores) {
    return topK.map(item => ({
      metadata: item.metadata,
      distance: 1 - item.similarity // Convert similarity to distance
    }));
  } else {
    return topK.map(item => item.metadata);
  }
} 