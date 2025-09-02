import { NextRequest, NextResponse } from 'next/server';
import OpenAI from "openai"
import fs from 'fs';
import path from 'path';

const CONFLUENCE_BASE_URL = process.env.CONFLUENCE_BASE_URL
const CONFLUENCE_EMAIL = process.env.CONFLUENCE_EMAIL
const CONFLUENCE_API_TOKEN = process.env.CONFLUENCE_API_TOKEN

// Embedding client
const openaiEmbedding = new OpenAI({
  apiKey: process.env.AZURE_OPENAI_API_KEY!,
  baseURL: `${process.env.AZURE_OPENAI_EMBEDDING_ENDPOINT}openai/deployments/${process.env.AZURE_OPENAI_EMBEDDING_DEPLOYMENT}`,
  defaultQuery: { "api-version": process.env.AZURE_OPENAI_API_VERSION },
  defaultHeaders: { "api-key": process.env.AZURE_OPENAI_API_KEY },
});

// Chat client for image summarization
const openaiChat = new OpenAI({
  apiKey: process.env.AZURE_OPENAI_API_KEY!,
  baseURL: `${process.env.AZURE_OPENAI_ENDPOINT}openai/deployments/${process.env.AZURE_OPENAI_DEPLOYMENT}`,
  defaultQuery: { "api-version": process.env.AZURE_OPENAI_API_VERSION },
  defaultHeaders: { "api-key": process.env.AZURE_OPENAI_API_KEY },
});

async function summarizeImageWithLLM(imageUrl: string): Promise<string> {
  try {
    console.log(`[DEBUG] Image LLM: Starting image summarization for: ${imageUrl}`);
    
    const response = await openaiChat.chat.completions.create({
      model: process.env.AZURE_OPENAI_DEPLOYMENT!,
      messages: [
        {
          role: "system",
          content: "You are a helpful assistant that summarizes images. Provide a detailed, factual description of what you see in the image. Focus on any text, diagrams, charts, or important visual elements that could be relevant for business or technical documentation."
        },
        {
          role: "user",
          content: [
            {
              type: "text",
              text: "Please provide a detailed summary of this image, including any text, diagrams, charts, or important visual elements you can see."
            },
            {
              type: "image_url",
              image_url: {
                url: imageUrl
              }
            }
          ]
        }
      ],
      max_tokens: 500
    });

    const summary = response.choices[0]?.message?.content || "Unable to analyze image";
    console.log(`[DEBUG] Image LLM: Successfully generated summary (${summary.length} characters)`);
    console.log(`[DEBUG] Image LLM: Summary preview: "${summary.substring(0, 100)}..."`);
    
    return summary;
  } catch (error) {
    console.warn(`[DEBUG] Image LLM: Failed to summarize image: ${imageUrl}`, error);
    return "Unable to analyze image content";
  }
}

async function fetchLucidchartContent(lucidchartUrl: string): Promise<string> {
  try {
    console.log(`[DEBUG] Lucidchart: Processing URL: ${lucidchartUrl}`);
    
    // Extract document ID from Lucidchart URL
    const urlMatch = lucidchartUrl.match(/\/documents\/view\/([a-zA-Z0-9-]+)/);
    if (!urlMatch) {
      console.log(`[DEBUG] Lucidchart: Invalid URL format: ${lucidchartUrl}`);
      return `[Lucidchart: Invalid URL format]`;
    }
    
    const documentId = urlMatch[1];
    console.log(`[DEBUG] Lucidchart: Extracted document ID: ${documentId}`);
    
    // Try to fetch the Lucidchart page content
    console.log(`[DEBUG] Lucidchart: Fetching HTML content from: ${lucidchartUrl}`);
    const response = await fetch(lucidchartUrl, {
      headers: {
        'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/91.0.4472.124 Safari/537.36'
      }
    });
    
    if (response.ok) {
      const htmlContent = await response.text();
      console.log(`[DEBUG] Lucidchart: Successfully fetched HTML content (${htmlContent.length} characters)`);
      
      // Extract title and description from HTML
      const titleMatch = htmlContent.match(/<title[^>]*>([^<]+)<\/title>/i);
      const title = titleMatch ? titleMatch[1].trim() : 'Untitled Diagram';
      console.log(`[DEBUG] Lucidchart: Extracted title: "${title}"`);
      
      // Look for any text content in the page
      const textContent = htmlContent.replace(/<script[^>]*>[\s\S]*?<\/script>/gi, '')
                                   .replace(/<style[^>]*>[\s\S]*?<\/style>/gi, '')
                                   .replace(/<[^>]*>/g, ' ')
                                   .replace(/\s+/g, ' ')
                                   .trim()
                                   .substring(0, 1000); // Limit to first 1000 chars
      
      console.log(`[DEBUG] Lucidchart: Extracted text content (${textContent.length} characters)`);
      
      const result = `[Lucidchart: ${title}]\nDocument ID: ${documentId}\nURL: ${lucidchartUrl}\nPage Content: ${textContent}\n`;
      console.log(`[DEBUG] Lucidchart: Successfully processed diagram: "${title}"`);
      return result;
    }
    
    console.log(`[DEBUG] Lucidchart: Failed to fetch content. Status: ${response.status}`);
    return `[Lucidchart: Document ${documentId}]\nURL: ${lucidchartUrl}\nUnable to fetch content\n`;
  } catch (error) {
    console.warn(`[DEBUG] Lucidchart: Error processing URL: ${lucidchartUrl}`, error);
    return `[Lucidchart: Error processing URL]\nURL: ${lucidchartUrl}\nError: ${error}\n`;
  }
}

async function fetchAttachmentContent(attachment: any, auth: string): Promise<string> {
  try {
    const fileName = attachment.title.toLowerCase();
    console.log(`[DEBUG] Attachment: Processing "${attachment.title}" (${attachment.mediaType})`);
    
    // For text-based attachments, try to fetch content
    const textExtensions = ['.txt', '.md', '.json', '.xml', '.csv', '.log', '.sql', '.js', '.ts', '.py', '.java', '.html', '.css', '.pdf', '.doc', '.docx', '.ppt', '.pptx'];
    
    if (textExtensions.some(ext => fileName.endsWith(ext))) {
      console.log(`[DEBUG] Attachment: Detected as text file: ${fileName}`);
      const response = await fetch(attachment._links.download, {
        headers: {
          Authorization: `Basic ${auth}`,
        },
      });
      
      if (response.ok) {
        const content = await response.text();
        console.log(`[DEBUG] Attachment: Successfully extracted text content (${content.length} characters)`);
        return `[Attachment: ${attachment.title}]\n${content}\n`;
      } else {
        console.log(`[DEBUG] Attachment: Failed to download text file. Status: ${response.status}`);
      }
    }
    
    // For images, use LLM to summarize
    const imageExtensions = ['.jpg', '.jpeg', '.png', '.gif', '.bmp', '.webp', '.svg'];
    if (imageExtensions.some(ext => fileName.endsWith(ext))) {
      console.log(`[DEBUG] Attachment: Detected as image file: ${fileName}`);
      console.log(`[DEBUG] Attachment: Starting LLM image summarization for: ${attachment.title}`);
      const imageSummary = await summarizeImageWithLLM(attachment._links.download);
      console.log(`[DEBUG] Attachment: LLM image summary generated (${imageSummary.length} characters)`);
      return `[Attachment: ${attachment.title}]\nImage Summary: ${imageSummary}\n`;
    }
    
    // For Lucidchart URLs (if filename contains lucidchart or is a URL)
    if (fileName.includes('lucidchart') || fileName.includes('lucid.app') || 
        attachment.title.startsWith('http') || attachment.title.includes('lucidchart.com')) {
      console.log(`[DEBUG] Attachment: Detected as Lucidchart URL: ${attachment.title}`);
      return await fetchLucidchartContent(attachment._links.download || attachment.title);
    }
    
    // For other file types, return metadata
    console.log(`[DEBUG] Attachment: Returning metadata for: ${attachment.title}`);
    return `[Attachment: ${attachment.title}] (${attachment.mediaType}) - Size: ${attachment.extensions?.fileSize || 'unknown'} bytes\n`;
  } catch (error) {
    console.warn(`[DEBUG] Attachment: Error processing "${attachment.title}":`, error);
    return `[Attachment: ${attachment.title}] (${attachment.mediaType}) - Unable to fetch content\n`;
  }
}

async function fetchPageAttachments(pageId: string, auth: string): Promise<string> {
  try {
    console.log(`[DEBUG] Attachments: Fetching attachments for page ID: ${pageId}`);
    const attachmentsResponse = await fetch(
      `${CONFLUENCE_BASE_URL}/rest/api/content/${pageId}/child/attachment?limit=50`,
      {
        headers: {
          Authorization: `Basic ${auth}`,
          Accept: "application/json",
        },
      }
    );

    if (!attachmentsResponse.ok) {
      console.log(`[DEBUG] Attachments: Failed to fetch attachments. Status: ${attachmentsResponse.status}`);
      return '';
    }

    const attachmentsData = await attachmentsResponse.json();
    const attachments = attachmentsData.results || [];

    console.log(`[DEBUG] Attachments: Found ${attachments.length} attachments for page ${pageId}`);

    if (attachments.length === 0) {
      console.log(`[DEBUG] Attachments: No attachments found for page ${pageId}`);
      return '';
    }

    let attachmentContent = `\nAttachments:\n`;
    for (const attachment of attachments) {
      try {
        console.log(`[DEBUG] Attachments: Processing attachment: "${attachment.title}"`);
        const content = await fetchAttachmentContent(attachment, auth);
        attachmentContent += content;
        console.log(`[DEBUG] Attachments: Successfully processed: "${attachment.title}"`);
      } catch (error) {
        console.warn(`[DEBUG] Attachments: Failed to process "${attachment.title}":`, error);
        attachmentContent += `[Attachment: ${attachment.title}] (${attachment.mediaType}) - Processing failed\n`;
      }
    }

    console.log(`[DEBUG] Attachments: Total attachment content length: ${attachmentContent.length} characters`);
    return attachmentContent;
  } catch (error) {
    console.warn(`[DEBUG] Attachments: Error fetching attachments for page ${pageId}:`, error);
    return '';
  }
}

function extractPageIdFromUrl(url: string): string | null {
  // Handle different Confluence URL formats
  const patterns = [
    /\/pages\/viewpage\.action\?pageId=(\d+)/,
    /\/pages\/viewpage\.action\?pageId=(\d+)/,
    /\/display\/[^\/]+\/[^\/]+\+(\d+)/,
    /\/rest\/api\/content\/(\d+)/,
    /\/pages\/\d+\/(\d+)/,
    /\/wiki\/spaces\/[^\/]+\/pages\/(\d+)/
  ];

  for (const pattern of patterns) {
    const match = url.match(pattern);
    if (match) {
      return match[1];
    }
  }

  return null;
}

export async function POST(request: NextRequest) {
  try {
    const { url } = await request.json();

    if (!url) {
      console.log('[DEBUG] URL ingestion: No URL provided');
      return NextResponse.json(
        { error: 'URL is required' },
        { status: 400 }
      );
    }

    if (!CONFLUENCE_BASE_URL || !CONFLUENCE_EMAIL || !CONFLUENCE_API_TOKEN) {
      console.log('[DEBUG] URL ingestion: Missing Confluence configuration');
      return NextResponse.json(
        { error: 'Confluence configuration missing' },
        { status: 500 }
      );
    }

    console.log(`[DEBUG] URL ingestion started for: ${url}`);

    const auth = Buffer.from(`${CONFLUENCE_EMAIL}:${CONFLUENCE_API_TOKEN}`).toString("base64");

    // Extract page ID from URL
    const pageId = extractPageIdFromUrl(url);
    if (!pageId) {
      console.log(`[DEBUG] URL ingestion: Could not extract page ID from URL: ${url}`);
      return NextResponse.json(
        { error: 'Could not extract page ID from URL. Please provide a valid Confluence page URL.' },
        { status: 400 }
      );
    }

    console.log(`[DEBUG] URL ingestion: Extracted page ID: ${pageId}`);

    // Fetch the specific page
    console.log(`[DEBUG] URL ingestion: Fetching page content for ID: ${pageId}`);
    const pageResponse = await fetch(
      `${CONFLUENCE_BASE_URL}/rest/api/content/${pageId}?expand=body.storage`,
      {
        headers: {
          Authorization: `Basic ${auth}`,
          Accept: "application/json",
        },
      }
    );

    if (!pageResponse.ok) {
      console.log(`[DEBUG] URL ingestion: Failed to fetch page. Status: ${pageResponse.status}`);
      return NextResponse.json(
        { error: 'Failed to fetch Confluence page. Please check the URL and permissions.' },
        { status: 404 }
      );
    }

    const page = await pageResponse.json();
    console.log(`[DEBUG] URL ingestion: Successfully fetched page: "${page.title}" (ID: ${page.id})`);

    // Extract page content
    let content = page.body?.storage?.value || '';
    if (!content.trim()) {
      console.log(`[DEBUG] URL ingestion: Page has no content to ingest`);
      return NextResponse.json(
        { error: 'Page has no content to ingest' },
        { status: 400 }
      );
    }

    console.log(`[DEBUG] URL ingestion: Raw page content length: ${content.length} characters`);

    // Clean HTML tags (basic cleaning)
    const cleanContent = content.replace(/<[^>]*>/g, ' ').replace(/\s+/g, ' ').trim();
    
    if (!cleanContent) {
      console.log(`[DEBUG] URL ingestion: Page has no readable content after cleaning`);
      return NextResponse.json(
        { error: 'Page has no readable content after cleaning' },
        { status: 400 }
      );
    }

    console.log(`[DEBUG] URL ingestion: Cleaned page content length: ${cleanContent.length} characters`);

    // Fetch and add attachment content
    console.log(`[DEBUG] URL ingestion: Fetching attachments for page ID: ${pageId}`);
    const attachmentContent = await fetchPageAttachments(pageId, auth);
    const fullContent = cleanContent + attachmentContent;

    console.log(`[DEBUG] URL ingestion: Total content length (page + attachments): ${fullContent.length} characters`);
    console.log(`[DEBUG] URL ingestion: Attachment content length: ${attachmentContent.length} characters`);

    // Create enhanced content with title prepended for better retrieval
    const enhancedContent = `Title: ${page.title}\n\n${fullContent}`;
    console.log(`[DEBUG] URL ingestion: Enhanced content length (with title): ${enhancedContent.length} characters`);

    // Generate embedding for the enhanced content
    console.log(`[DEBUG] URL ingestion: Generating embedding for enhanced content`);
    const embeddingResponse = await openaiEmbedding.embeddings.create({
      model: process.env.AZURE_OPENAI_EMBEDDING_DEPLOYMENT!,
      input: enhancedContent,
    });
    const embedding = embeddingResponse.data[0].embedding;
    console.log(`[DEBUG] URL ingestion: Generated embedding with ${embedding.length} dimensions`);

    // Store in vectors.json
    const vectorsPath = path.join(process.cwd(), 'vectors.json');
    let db: any[] = [];
    if (fs.existsSync(vectorsPath)) {
      console.log(`[DEBUG] URL ingestion: Loading existing vectors from: ${vectorsPath}`);
      db = JSON.parse(fs.readFileSync(vectorsPath, 'utf-8'));
      console.log(`[DEBUG] URL ingestion: Loaded ${db.length} existing vectors`);
    } else {
      console.log(`[DEBUG] URL ingestion: No existing vectors file found, starting fresh`);
    }

    // Check if this page already exists in the database
    const existingIndex = db.findIndex(v => v.metadata?.id === pageId);
    if (existingIndex !== -1) {
      console.log(`[DEBUG] URL ingestion: Updating existing page in database at index: ${existingIndex}`);
      // Update existing entry with enhanced metadata
      db[existingIndex] = {
        values: embedding,
        metadata: {
          source: 'confluence',
          type: 'confluence',
          key: page.space?.key || 'unknown',
          id: page.id,
          title: page.title,
          spaceKey: page.space?.key || 'unknown',
          url: page._links?.webui || url,
          hasAttachments: attachmentContent.length > 0,
          text: enhancedContent, // Store enhanced content with title
          originalText: fullContent, // Keep original content for reference
          titleKeywords: page.title.toLowerCase().split(/\s+/), // Extract title keywords for search
          contentLength: fullContent.length,
          processedAt: new Date().toISOString()
        }
      };
      console.log(`[DEBUG] URL ingestion: Updated existing page in database: "${page.title}"`);
    } else {
      console.log(`[DEBUG] URL ingestion: Adding new page to database`);
      // Add new entry with enhanced metadata
      db.push({
        values: embedding,
        metadata: {
          source: 'confluence',
          type: 'confluence',
          key: page.space?.key || 'unknown',
          id: page.id,
          title: page.title,
          spaceKey: page.space?.key || 'unknown',
          url: page._links?.webui || url,
          hasAttachments: attachmentContent.length > 0,
          text: enhancedContent, // Store enhanced content with title
          originalText: fullContent, // Keep original content for reference
          titleKeywords: page.title.toLowerCase().split(/\s+/), // Extract title keywords for search
          contentLength: fullContent.length,
          processedAt: new Date().toISOString()
        }
      });
      console.log(`[DEBUG] URL ingestion: Added new page to database: "${page.title}"`);
    }

    // Save updated vectors
    console.log(`[DEBUG] URL ingestion: Saving ${db.length} vectors to: ${vectorsPath}`);
    fs.writeFileSync(vectorsPath, JSON.stringify(db, null, 2), 'utf-8');
    console.log(`[DEBUG] URL ingestion: Successfully saved vectors to database`);
    console.log(`[DEBUG] URL ingestion: Successfully processed page: "${page.title}" (with attachments: ${attachmentContent.length > 0 ? 'yes' : 'no'})`);

    return NextResponse.json({
      success: true,
      message: `Successfully ingested page: ${page.title}`,
      pageTitle: page.title,
      pageId: page.id,
      spaceKey: page.space?.key,
      hasAttachments: attachmentContent.length > 0,
      url: page._links?.webui || url
    });
  } catch (error) {
    console.error('[DEBUG] URL ingestion: Error occurred:', error);
    return NextResponse.json(
      { error: 'Failed to ingest URL content' },
      { status: 500 }
    );
  }
} 