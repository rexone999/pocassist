import fs from 'fs';
import path from 'path';

// Simple test to check Purchase Hub search
function simpleTest() {
  console.log('🔍 Simple Purchase Hub Search Test\n');
  
  const vectorsPath = path.join(process.cwd(), 'vectors.json');
  const vectors = JSON.parse(fs.readFileSync(vectorsPath, 'utf-8'));
  
  // Look specifically for Purchase Hub
  const purchaseHubVectors = vectors.filter(v => 
    v.metadata?.title?.toLowerCase().includes('purchase hub') ||
    v.metadata?.text?.toLowerCase().includes('purchase hub')
  );
  
  console.log(`Found ${purchaseHubVectors.length} vectors containing "purchase hub":`);
  
  purchaseHubVectors.forEach((v, i) => {
    console.log(`\n${i + 1}. Title: "${v.metadata.title}"`);
    console.log(`   Type: ${v.metadata.type}`);
    console.log(`   Has "Title:" in text: ${v.metadata.text?.includes('Title:') ? 'YES' : 'NO'}`);
    console.log(`   Title keywords: [${v.metadata.titleKeywords?.join(', ') || 'none'}]`);
    console.log(`   Content preview: "${v.metadata.text?.substring(0, 100)}..."`);
  });
  
  // Test search for "purchase hub problem statement"
  console.log('\n🔎 Testing search for "purchase hub problem statement":');
  const query = 'purchase hub problem statement';
  const queryLower = query.toLowerCase();
  
  const matches = vectors.filter(v => {
    if (!v.metadata) return false;
    
    const title = v.metadata.title?.toLowerCase() || '';
    const text = v.metadata.text?.toLowerCase() || '';
    const titleKeywords = v.metadata.titleKeywords || [];
    
    // Check title match
    const titleMatch = title.includes('purchase hub') || 
                      titleKeywords.some(keyword => keyword.includes('purchase') || keyword.includes('hub'));
    
    // Check content match
    const contentMatch = text.includes('purchase hub') || text.includes('problem statement');
    
    return titleMatch || contentMatch;
  });
  
  console.log(`Found ${matches.length} matches:`);
  matches.slice(0, 5).forEach((v, i) => {
    console.log(`  ${i + 1}. "${v.metadata.title}" (${v.metadata.type})`);
  });
}

simpleTest(); 