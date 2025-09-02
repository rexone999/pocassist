import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

// Fix the existing vectors.json file by adding missing enhanced metadata
function fixVectorsMetadata() {
  console.log('🔧 Fixing vectors.json metadata...\n');
  
  const vectorsPath = path.join(process.cwd(), 'vectors.json');
  if (!fs.existsSync(vectorsPath)) {
    console.log('❌ vectors.json not found.');
    return;
  }
  
  // Load vectors
  const vectors = JSON.parse(fs.readFileSync(vectorsPath, 'utf-8'));
  console.log(`📊 Found ${vectors.length} vectors to process\n`);
  
  let fixedCount = 0;
  let skippedCount = 0;
  
  vectors.forEach((vector, index) => {
    if (!vector.metadata) {
      console.log(`⚠️  Vector ${index} has no metadata, skipping`);
      skippedCount++;
      return;
    }
    
    const metadata = vector.metadata;
    let needsUpdate = false;
    
    // Check if this vector needs the enhanced metadata
    if (!metadata.titleKeywords) {
      // Extract title from various possible sources
      let title = '';
      
      if (metadata.title) {
        title = metadata.title;
      } else if (metadata.text && metadata.text.includes('Title:')) {
        // Extract title from text content
        const titleMatch = metadata.text.match(/Title:\s*([^\n]+)/);
        if (titleMatch) {
          title = titleMatch[1].trim();
        }
      } else if (metadata.text && metadata.text.includes('Issue Key:')) {
        // Extract title from Jira issue format
        const titleMatch = metadata.text.match(/Title:\s*([^\n]+)/);
        if (titleMatch) {
          title = titleMatch[1].trim();
        }
      }
      
      if (title) {
        metadata.titleKeywords = title.toLowerCase().split(/\s+/);
        needsUpdate = true;
      }
    }
    
    // Add missing type field for consistency
    if (!metadata.type) {
      if (metadata.source === 'confluence') {
        metadata.type = 'confluence';
      } else if (metadata.source === 'jira') {
        metadata.type = 'jira';
      } else if (metadata.source === 'attachment') {
        metadata.type = 'attachment';
      }
      needsUpdate = true;
    }
    
    // Add missing key field for consistency
    if (!metadata.key) {
      if (metadata.spaceKey) {
        metadata.key = metadata.spaceKey;
      } else if (metadata.projectKey) {
        metadata.key = metadata.projectKey;
      }
      needsUpdate = true;
    }
    
    // Add contentLength if missing
    if (!metadata.contentLength && metadata.text) {
      metadata.contentLength = metadata.text.length;
      needsUpdate = true;
    }
    
    // Add processedAt if missing
    if (!metadata.processedAt) {
      metadata.processedAt = new Date().toISOString();
      needsUpdate = true;
    }
    
    // Add originalText if missing and text exists
    if (!metadata.originalText && metadata.text) {
      metadata.originalText = metadata.text;
      needsUpdate = true;
    }
    
    if (needsUpdate) {
      fixedCount++;
      if (fixedCount <= 5) {
        console.log(`✅ Fixed vector ${index}: "${metadata.title || 'Untitled'}"`);
        console.log(`   - Added titleKeywords: [${metadata.titleKeywords?.join(', ') || 'none'}]`);
        console.log(`   - Added type: ${metadata.type || 'unknown'}`);
        console.log(`   - Added key: ${metadata.key || 'unknown'}`);
        console.log('');
      }
    }
  });
  
  // Save the updated vectors
  if (fixedCount > 0) {
    console.log(`💾 Saving updated vectors.json with ${fixedCount} fixed entries...`);
    fs.writeFileSync(vectorsPath, JSON.stringify(vectors, null, 2), 'utf-8');
    console.log(`✅ Successfully updated ${fixedCount} vectors`);
  } else {
    console.log(`✅ All vectors already have enhanced metadata`);
  }
  
  console.log(`\n📊 Summary:`);
  console.log(`   - Total vectors: ${vectors.length}`);
  console.log(`   - Fixed: ${fixedCount}`);
  console.log(`   - Skipped: ${skippedCount}`);
  console.log(`   - Already correct: ${vectors.length - fixedCount - skippedCount}`);
  
  // Test the search functionality
  console.log(`\n🔍 Testing search functionality...`);
  const testQueries = [
    'purchase hub',
    'purchase hub problem statement',
    'generate epics for purchase hub'
  ];
  
  testQueries.forEach(query => {
    const queryLower = query.toLowerCase();
    const matchingVectors = vectors.filter(v => {
      if (!v.metadata) return false;
      
      const title = v.metadata.title?.toLowerCase() || '';
      const text = v.metadata.text?.toLowerCase() || '';
      const titleKeywords = v.metadata.titleKeywords || [];
      
      // Check title match
      const titleMatch = title.includes(queryLower) || 
                        titleKeywords.some(keyword => keyword.includes(queryLower));
      
      // Check content match
      const contentMatch = text.includes(queryLower);
      
      return titleMatch || contentMatch;
    });
    
    console.log(`   Query: "${query}" -> Found ${matchingVectors.length} matches`);
    if (matchingVectors.length > 0) {
      matchingVectors.slice(0, 3).forEach((v, i) => {
        console.log(`     ${i + 1}. "${v.metadata.title || 'Untitled'}" (${v.metadata.type || 'unknown'})`);
      });
    }
  });
  
  console.log(`\n🎉 Vectors metadata fix completed!`);
}

// Run the fix
fixVectorsMetadata(); 