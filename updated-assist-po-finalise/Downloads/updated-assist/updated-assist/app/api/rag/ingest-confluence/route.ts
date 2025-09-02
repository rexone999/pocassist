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

    return response.choices[0]?.message?.content || "Unable to analyze image";
  } catch (error) {
    console.warn("Failed to summarize image with LLM:", error);
    return "Unable to analyze image content";
  }
}

async function fetchLucidchartContent(lucidchartUrl: string): Promise<string> {
  try {
    console.log(`Processing Lucidchart URL: ${lucidchartUrl}`);
    
    // Extract document ID from Lucidchart URL
    const urlMatch = lucidchartUrl.match(/\/documents\/view\/([a-zA-Z0-9-]+)/);
    if (!urlMatch) {
      return `[Lucidchart: Invalid URL format]`;
    }
    
    const documentId = urlMatch[1];
    
    // Try to fetch the Lucidchart page content
    const response = await fetch(lucidchartUrl, {
      headers: {
        'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/91.0.4472.124 Safari/537.36'
      }
    });
    
    if (response.ok) {
      const htmlContent = await response.text();
      
      // Extract title and description from HTML
      const titleMatch = htmlContent.match(/<title[^>]*>([^<]+)<\/title>/i);
      const title = titleMatch ? titleMatch[1].trim() : 'Untitled Diagram';
      
      // Look for any text content in the page
      const textContent = htmlContent.replace(/<script[^>]*>[\s\S]*?<\/script>/gi, '')
                                   .replace(/<style[^>]*>[\s\S]*?<\/style>/gi, '')
                                   .replace(/<[^>]*>/g, ' ')
                                   .replace(/\s+/g, ' ')
                                   .trim()
                                   .substring(0, 1000); // Limit to first 1000 chars
      
      return `[Lucidchart: ${title}]\nDocument ID: ${documentId}\nURL: ${lucidchartUrl}\nPage Content: ${textContent}\n`;
    }
    
    return `[Lucidchart: Document ${documentId}]\nURL: ${lucidchartUrl}\nUnable to fetch content\n`;
  } catch (error) {
    console.warn(`Failed to process Lucidchart URL: ${lucidchartUrl}`, error);
    return `[Lucidchart: Error processing URL]\nURL: ${lucidchartUrl}\nError: ${error}\n`;
  }
}

async function fetchAttachmentContent(attachment: any, auth: string): Promise<string> {
  try {
    const fileName = attachment.title.toLowerCase();
    
    // For text-based attachments, try to fetch content
    const textExtensions = ['.txt', '.md', '.json', '.xml', '.csv', '.log', '.sql', '.js', '.ts', '.py', '.java', '.html', '.css', '.pdf', '.doc', '.docx', '.ppt', '.pptx'];
    
    if (textExtensions.some(ext => fileName.endsWith(ext))) {
      const response = await fetch(attachment._links.download, {
        headers: {
          Authorization: `Basic ${auth}`,
        },
      });
      
      if (response.ok) {
        const content = await response.text();
        return `[Attachment: ${attachment.title}]\n${content}\n`;
      }
    }
    
    // For images, use LLM to summarize
    const imageExtensions = ['.jpg', '.jpeg', '.png', '.gif', '.bmp', '.webp', '.svg'];
    if (imageExtensions.some(ext => fileName.endsWith(ext))) {
      console.log(`Summarizing image attachment: ${attachment.title}`);
      const imageSummary = await summarizeImageWithLLM(attachment._links.download);
      return `[Attachment: ${attachment.title}]\nImage Summary: ${imageSummary}\n`;
    }
    
    // For Lucidchart URLs (if filename contains lucidchart or is a URL)
    if (fileName.includes('lucidchart') || fileName.includes('lucid.app') || 
        attachment.title.startsWith('http') || attachment.title.includes('lucidchart.com')) {
      return await fetchLucidchartContent(attachment._links.download || attachment.title);
    }
    
    // For other file types, return metadata
    return `[Attachment: ${attachment.title}] (${attachment.mediaType}) - Size: ${attachment.extensions?.fileSize || 'unknown'} bytes\n`;
  } catch (error) {
    console.warn(`Could not fetch content for attachment ${attachment.title}:`, error);
    return `[Attachment: ${attachment.title}] (${attachment.mediaType}) - Unable to fetch content\n`;
  }
}

async function fetchPageAttachments(pageId: string, auth: string): Promise<string> {
  try {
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
      return '';
    }

    const attachmentsData = await attachmentsResponse.json();
    const attachments = attachmentsData.results || [];

    if (attachments.length === 0) {
      return '';
    }

    let attachmentContent = `\nAttachments:\n`;
    for (const attachment of attachments) {
      try {
        const content = await fetchAttachmentContent(attachment, auth);
        attachmentContent += content;
      } catch (error) {
        console.warn(`Failed to process attachment ${attachment.title}:`, error);
        attachmentContent += `[Attachment: ${attachment.title}] (${attachment.mediaType}) - Processing failed\n`;
      }
    }

    return attachmentContent;
  } catch (error) {
    console.warn(`Failed to fetch attachments for page ${pageId}:`, error);
    return '';
  }
}

export async function POST(request: NextRequest) {
  try {
    const { spaceKey, pageIds } = await request.json();

    if (!spaceKey) {
      return NextResponse.json(
        { error: 'Space key is required' },
        { status: 400 }
      );
    }

    if (!CONFLUENCE_BASE_URL || !CONFLUENCE_EMAIL || !CONFLUENCE_API_TOKEN) {
      return NextResponse.json(
        { error: 'Confluence configuration missing' },
        { status: 500 }
      );
    }

    console.log(`Confluence ingestion API called for space: ${spaceKey}${pageIds ? ` with ${pageIds.length} specific pages` : ''}`);

    const auth = Buffer.from(`${CONFLUENCE_EMAIL}:${CONFLUENCE_API_TOKEN}`).toString("base64");

    let pages: any[] = [];

    if (pageIds && pageIds.length > 0) {
      // Fetch specific pages
      for (const pageId of pageIds) {
        try {
          const pageResponse = await fetch(
            `${CONFLUENCE_BASE_URL}/rest/api/content/${pageId}?expand=body.storage`,
            {
              headers: {
                Authorization: `Basic ${auth}`,
                Accept: "application/json",
              },
            }
          );

          if (pageResponse.ok) {
            const page = await pageResponse.json();
            pages.push(page);
          }
        } catch (error) {
          console.warn(`Failed to fetch page ${pageId}:`, error);
        }
      }
    } else {
      // Get all pages from the space
      const pagesResponse = await fetch(
        `${CONFLUENCE_BASE_URL}/rest/api/content?spaceKey=${spaceKey}&type=page&expand=body.storage&limit=100`,
        {
          headers: {
            Authorization: `Basic ${auth}`,
            Accept: "application/json",
          },
        }
      );

      if (!pagesResponse.ok) {
        throw new Error("Failed to fetch Confluence pages");
      }

      const data = await pagesResponse.json();
      pages = data.results || [];
    }

    console.log(`Found ${pages.length} pages in Confluence space ${spaceKey}`);

    // Process and embed each page
    const vectorsPath = path.join(process.cwd(), 'vectors.json');
    let db: any[] = [];
    if (fs.existsSync(vectorsPath)) {
      db = JSON.parse(fs.readFileSync(vectorsPath, 'utf-8'));
    }

    let processedCount = 0;
    for (const page of pages) {
      try {
        // Extract page content
        let content = page.body?.storage?.value || '';
        if (!content.trim()) continue;

        // Clean HTML tags (basic cleaning)
        const cleanContent = content.replace(/<[^>]*>/g, ' ').replace(/\s+/g, ' ').trim();
        
        if (!cleanContent) continue;

        // Fetch and add attachment content
        const attachmentContent = await fetchPageAttachments(page.id, auth);
        const fullContent = cleanContent + attachmentContent;

        // Create enhanced content with title prepended for better retrieval
        const enhancedContent = `Title: ${page.title}\n\n${fullContent}`;

        // Generate embedding for the enhanced content
        const embeddingResponse = await openaiEmbedding.embeddings.create({
          model: process.env.AZURE_OPENAI_EMBEDDING_DEPLOYMENT!,
          input: enhancedContent,
        });
        const embedding = embeddingResponse.data[0].embedding;

        // Store in vectors.json with enhanced metadata
        db.push({
          values: embedding,
          metadata: {
            source: 'confluence',
            type: 'confluence',
            key: spaceKey,
            id: page.id,
            title: page.title,
            spaceKey: spaceKey,
            url: page._links?.webui,
            hasAttachments: attachmentContent.length > 0,
            text: enhancedContent, // Store enhanced content with title
            originalText: fullContent, // Keep original content for reference
            titleKeywords: page.title.toLowerCase().split(/\s+/), // Extract title keywords for search
            contentLength: fullContent.length,
            processedAt: new Date().toISOString()
          }
        });

        processedCount++;
        console.log(`Processed page: ${page.title}${attachmentContent.length > 0 ? ' (with attachments)' : ''}`);
      } catch (error) {
        console.error(`Error processing page ${page.title}:`, error);
      }
    }

    // Save updated vectors
    fs.writeFileSync(vectorsPath, JSON.stringify(db, null, 2), 'utf-8');
    console.log(`Successfully processed ${processedCount} pages from Confluence space ${spaceKey} (with attachments)`);

    return NextResponse.json({
      success: true,
      message: `Successfully ingested ${processedCount} pages from Confluence space: ${spaceKey} (with attachments)`,
      processedCount
    });
  } catch (error) {
    console.error('Error in Confluence ingestion:', error);
    return NextResponse.json(
      { error: 'Failed to ingest Confluence space' },
      { status: 500 }
    );
  }
} 