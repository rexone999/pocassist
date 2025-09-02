// import 'server-only';
// import { GoogleGenerativeAI, TaskType } from '@google/generative-ai';
import * as cheerio from 'cheerio';
import OpenAI from "openai";
// import { pineconeIndex } from './pinecone';

const CONFLUENCE_BASE_URL = process.env.CONFLUENCE_BASE_URL;
const CONFLUENCE_USER_EMAIL = process.env.CONFLUENCE_USER_EMAIL;
const CONFLUENCE_API_TOKEN = process.env.CONFLUENCE_API_TOKEN;

const openaiEmbedding = new OpenAI({
  apiKey: process.env.AZURE_OPENAI_API_KEY!,
  baseURL: `${process.env.AZURE_OPENAI_EMBEDDING_ENDPOINT}openai/deployments/${process.env.AZURE_OPENAI_EMBEDDING_DEPLOYMENT}`,
  defaultQuery: { "api-version": process.env.AZURE_OPENAI_API_VERSION },
  defaultHeaders: { "api-key": process.env.AZURE_OPENAI_API_KEY },
});

// const genAI = new GoogleGenerativeAI(process.env.GEMINI_API_KEY!);
// const embeddingModel = genAI.getGenerativeModel({ model: 'text-embedding-004' });

const getConfluenceAuth = () => {
  if (!CONFLUENCE_USER_EMAIL || !CONFLUENCE_API_TOKEN) {
    throw new Error('Confluence credentials are not set');
  }
  return 'Basic ' + Buffer.from(`${CONFLUENCE_USER_EMAIL}:${CONFLUENCE_API_TOKEN}`).toString('base64');
};

async function fetchWithRetry(url: string, options: RequestInit, retries = 3, delay = 1000) {
  for (let i = 0; i < retries; i++) {
    const response = await fetch(url, options);
    if (response.ok) return response;
    if (response.status === 429 || response.status >= 500) {
      console.warn(`Rate limited or server error. Retrying in ${delay}ms...`);
      await new Promise(res => setTimeout(res, delay * (i + 1)));
    } else {
      throw new Error(`Failed to fetch ${url}: ${response.statusText}`);
    }
  }
  throw new Error(`Failed to fetch ${url} after ${retries} retries.`);
}

export async function getAllPagesInSpace(spaceKey: string) {
  const allPages: any[] = [];
  let start = 0;
  const limit = 50;
  let isLast = false;

  while (!isLast) {
    const url = `${CONFLUENCE_BASE_URL}/rest/api/content?spaceKey=${spaceKey}&start=${start}&limit=${limit}&expand=body.view`;
    const response = await fetchWithRetry(url, {
      headers: {
        Authorization: getConfluenceAuth(),
        'Content-Type': 'application/json',
      },
    });
    const data = await response.json();
    allPages.push(...data.results);
    start += data.results.length;
    isLast = data.results.length < limit;
  }
  return allPages;
}

function chunkHtmlContent(html: string, title: string = '', chunkSize = 1000, overlap = 200) {
  const $ = cheerio.load(html);
  $('pre, code, script, style').remove();
  const text = $('body').text().replace(/\s\s+/g, ' ').trim();

  const chunks = [];
  
  // If we have a title, create a special first chunk that includes the title
  if (title && title.trim()) {
    const titleChunk = `Title: ${title}\n\n${text.substring(0, chunkSize - title.length - 10)}`;
    chunks.push(titleChunk);
    
    // Start the next chunk with some overlap from the previous chunk
    let start = Math.max(0, chunkSize - title.length - 10 - overlap);
    
    while (start < text.length) {
      const end = Math.min(start + chunkSize, text.length);
      const chunk = text.substring(start, end);
      
      if (chunk.trim()) {
        chunks.push(chunk);
      }
      
      start = end - overlap;
    }
  } else {
    // Original chunking logic without title
    for (let i = 0; i < text.length; i += chunkSize - overlap) {
      const chunk = text.substring(i, i + chunkSize);
      if (chunk.trim()) {
        chunks.push(chunk);
      }
    }
  }
  
  return chunks;
}

export async function processAndEmbedConfluenceSpace(spaceKey: string) {
  console.log(`Starting processing for space: ${spaceKey}`);
  const pages = await getAllPagesInSpace(spaceKey);
  console.log(`Found ${pages.length} pages in space.`);

  let allVectors: any[] = [];
  for (const page of pages) {
    const chunks = chunkHtmlContent(page.body.view.value, page.title);
    const pageUrl = `${CONFLUENCE_BASE_URL}${page._links.webui}`;

    // Generate embeddings for each chunk using Azure OpenAI
    const embeddingResponses = await Promise.all(
      chunks.map(chunk =>
        openaiEmbedding.embeddings.create({
          model: process.env.AZURE_OPENAI_EMBEDDING_DEPLOYMENT!,
          input: chunk,
        })
      )
    );
    const vectors = chunks.map((chunk, i) => ({
      id: `${page.id}-chunk-${i}`,
      values: embeddingResponses[i].data[0].embedding,
      metadata: {
        pageId: page.id,
        title: page.title,
        url: pageUrl,
        text: chunk,
        spaceKey: spaceKey,
      },
    }));
    allVectors.push(...vectors);
    console.log(`Prepared ${vectors.length} vectors for page: ${page.title}`);
  }

  // Write or merge to confluence_vectors.json
  const vectorsPath = 'updated-assist-po/confluence_vectors.json';
  let existingVectors: any[] = [];
  const fs = await import('fs');
  if (fs.existsSync(vectorsPath)) {
    try {
      const fileData = fs.readFileSync(vectorsPath, 'utf-8');
      existingVectors = JSON.parse(fileData);
    } catch (e) {
      console.warn('Could not read existing confluence_vectors.json, starting fresh.');
    }
  }
  // Remove old vectors for this spaceKey
  const filteredVectors = existingVectors.filter(v => v.metadata?.spaceKey !== spaceKey);
  const mergedVectors = [...filteredVectors, ...allVectors];
  fs.writeFileSync(vectorsPath, JSON.stringify(mergedVectors, null, 2));
  console.log(`Wrote ${allVectors.length} new vectors to confluence_vectors.json (total: ${mergedVectors.length})`);
  console.log('Finished processing all pages.');
} 