// import 'server-only';
// import { GoogleGenerativeAI, TaskType } from '@google/generative-ai';
// import { pineconeIndex } from './pinecone';
import OpenAI from "openai"
import fs from 'fs';
import path from 'path';

const JIRA_BASE_URL = process.env.JIRA_BASE_URL;
const JIRA_EMAIL = process.env.JIRA_EMAIL;
const JIRA_API_TOKEN = process.env.JIRA_API_TOKEN;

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

const getJiraAuth = () => {
  return `Basic ${Buffer.from(`${JIRA_EMAIL}:${JIRA_API_TOKEN}`).toString('base64')}`;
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

export async function getAllJiraProjects() {
  const url = `${JIRA_BASE_URL}/rest/api/3/project`;
  const response = await fetchWithRetry(url, {
    headers: {
      Authorization: getJiraAuth(),
      'Content-Type': 'application/json',
    },
  });
  const data = await response.json();
  return data;
}

export async function getJiraIssues(projectKey: string, issueType?: string) {
  let jql = `project = ${projectKey}`;
  if (issueType) {
    jql += ` AND issuetype = "${issueType}"`;
  }
  
  const url = `${JIRA_BASE_URL}/rest/api/3/search?jql=${encodeURIComponent(jql)}&maxResults=100&expand=changelog,comments,attachment`;
  const response = await fetchWithRetry(url, {
    headers: {
      Authorization: getJiraAuth(),
      'Content-Type': 'application/json',
    },
  });
  const data = await response.json();
  return data.issues || [];
}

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
    const response = await fetchWithRetry(lucidchartUrl, {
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

async function fetchAttachmentContent(attachment: any): Promise<string> {
  try {
    const fileName = attachment.filename.toLowerCase();
    
    // For text-based attachments, try to fetch content
    const textExtensions = ['.txt', '.md', '.json', '.xml', '.csv', '.log', '.sql', '.js', '.ts', '.py', '.java', '.html', '.css', '.pdf', '.doc', '.docx', '.ppt', '.pptx'];
    
    if (textExtensions.some(ext => fileName.endsWith(ext))) {
      const response = await fetchWithRetry(attachment.content, {
        headers: {
          Authorization: getJiraAuth(),
        },
      });
      
      if (response.ok) {
        const content = await response.text();
        return `[Attachment: ${attachment.filename}]\n${content}\n`;
      }
    }
    
    // For images, use LLM to summarize
    const imageExtensions = ['.jpg', '.jpeg', '.png', '.gif', '.bmp', '.webp', '.svg'];
    if (imageExtensions.some(ext => fileName.endsWith(ext))) {
      console.log(`Summarizing image attachment: ${attachment.filename}`);
      const imageSummary = await summarizeImageWithLLM(attachment.content);
      return `[Attachment: ${attachment.filename}]\nImage Summary: ${imageSummary}\n`;
    }
    
    // For Lucidchart URLs (if filename contains lucidchart or is a URL)
    if (fileName.includes('lucidchart') || fileName.includes('lucid.app') || 
        attachment.filename.startsWith('http') || attachment.filename.includes('lucidchart.com')) {
      return await fetchLucidchartContent(attachment.content || attachment.filename);
    }
    
    // For other file types, return metadata
    return `[Attachment: ${attachment.filename}] (${attachment.mimeType}) - Size: ${attachment.size} bytes\n`;
  } catch (error) {
    console.warn(`Could not fetch content for attachment ${attachment.filename}:`, error);
    return `[Attachment: ${attachment.filename}] (${attachment.mimeType}) - Unable to fetch content\n`;
  }
}

function chunkTextContent(text: string, chunkSize = 500) {
  const chunks = [];
  for (let i = 0; i < text.length; i += chunkSize) {
    chunks.push(text.substring(i, i + chunkSize));
  }
  return chunks;
}

function formatJiraIssueContent(issue: any) {
  let content = [
    `Issue Key: ${issue.key}`,
    `Type: ${issue.fields.issuetype?.name || 'Unknown'}`,
    `Status: ${issue.fields.status?.name || 'Unknown'}`,
    `Priority: ${issue.fields.priority?.name || 'Unknown'}`,
    `Title: ${issue.fields.summary || 'No title'}`,
    `Description: ${issue.fields.description || 'No description'}`,
    `Acceptance Criteria: ${issue.fields.customfield_10014 || 'No acceptance criteria'}`,
    `Story Points: ${issue.fields.customfield_10016 || 'Not estimated'}`,
    `Epic Link: ${issue.fields.customfield_10014 || 'No epic'}`,
    `Labels: ${(issue.fields.labels || []).join(', ')}`,
    `Components: ${(issue.fields.components || []).map((c: any) => c.name).join(', ')}`,
    `Assignee: ${issue.fields.assignee?.displayName || 'Unassigned'}`,
    `Reporter: ${issue.fields.reporter?.displayName || 'Unknown'}`,
    `Created: ${issue.fields.created}`,
    `Updated: ${issue.fields.updated}`,
  ].join('\n');

  // Add comments if available
  if (issue.fields.comment?.comments) {
    const comments = issue.fields.comment.comments
      .map((comment: any) => `${comment.author.displayName}: ${comment.body}`)
      .join('\n');
    content += `\nComments:\n${comments}`;
  }

  // Add attachments if available
  if (issue.fields.attachment) {
    content += `\nAttachments:\n`;
    for (const attachment of issue.fields.attachment) {
      content += `- ${attachment.filename} (${attachment.mimeType}) - ${attachment.size} bytes\n`;
    }
  }

  return content;
}

export async function processAndEmbedJiraProject(projectKey: string) {
  console.log(`Starting processing for Jira project: ${projectKey}`);
  const allVectors: any[] = [];
  try {
    // Get all issues from the project
    const issues = await getJiraIssues(projectKey);
    console.log(`Found ${issues.length} issues in project ${projectKey}`);

    for (const issue of issues) {
      let issueContent = formatJiraIssueContent(issue);
      
      // Process attachments if available
      if (issue.fields.attachment && issue.fields.attachment.length > 0) {
        console.log(`Processing ${issue.fields.attachment.length} attachments for issue: ${issue.key}`);
        
        for (const attachment of issue.fields.attachment) {
          try {
            const attachmentContent = await fetchAttachmentContent(attachment);
            issueContent += `\n${attachmentContent}`;
          } catch (error) {
            console.warn(`Failed to process attachment ${attachment.filename} for issue ${issue.key}:`, error);
          }
        }
      }
      
      const chunks = chunkTextContent(issueContent);
      const issueUrl = `${JIRA_BASE_URL}/browse/${issue.key}`;

      if (chunks.length === 0) continue;

      // Create enhanced content with title prepended for better retrieval
      const enhancedContent = `Title: ${issue.fields.summary}\n\n${issueContent}`;

      // Generate embeddings for each chunk
      const vectors = [];
      for (let i = 0; i < chunks.length; i++) {
        try {
          // For the first chunk, include the enhanced content with title
          const chunkContent = i === 0 ? enhancedContent : chunks[i];
          
          const embeddingResponse = await openaiEmbedding.embeddings.create({
            model: process.env.AZURE_OPENAI_EMBEDDING_DEPLOYMENT!,
            input: chunkContent,
          });
          const embedding = embeddingResponse.data[0].embedding;

          vectors.push({
            id: `jira-${issue.key}-chunk-${i}`,
            values: embedding,
            metadata: {
              source: 'jira',
              type: 'jira',
              key: projectKey,
              issueKey: issue.key,
              issueType: issue.fields.issuetype?.name,
              title: issue.fields.summary,
              status: issue.fields.status?.name,
              priority: issue.fields.priority?.name,
              projectKey: projectKey,
              url: issueUrl,
              hasAttachments: issue.fields.attachment && issue.fields.attachment.length > 0,
              attachmentCount: issue.fields.attachment ? issue.fields.attachment.length : 0,
              text: chunkContent, // Store enhanced content for first chunk
              originalText: chunks[i], // Keep original content for reference
              titleKeywords: issue.fields.summary.toLowerCase().split(/\s+/), // Extract title keywords for search
              contentLength: issueContent.length,
              processedAt: new Date().toISOString()
            },
          });
        } catch (error) {
          console.warn(`Failed to generate embedding for chunk ${i} of issue ${issue.key}:`, error);
        }
      }

      allVectors.push(...vectors);
      console.log(`Prepared ${vectors.length} vectors for issue: ${issue.key} (with attachments)`);
    }

    // Write or merge to vectors.json (same as other RAG functions)
    const vectorsPath = path.join(process.cwd(), 'vectors.json');
    let existingVectors: any[] = [];
    if (fs.existsSync(vectorsPath)) {
      try {
        const fileData = fs.readFileSync(vectorsPath, 'utf-8');
        existingVectors = JSON.parse(fileData);
      } catch (e) {
        console.warn('Could not read existing vectors.json, starting fresh.');
      }
    }
    // Remove old vectors for this projectKey
    const filteredVectors = existingVectors.filter(v => v.metadata?.projectKey !== projectKey);
    const mergedVectors = [...filteredVectors, ...allVectors];
    fs.writeFileSync(vectorsPath, JSON.stringify(mergedVectors, null, 2));
    console.log(`Wrote ${allVectors.length} new vectors to vectors.json (total: ${mergedVectors.length})`);
    console.log(`Finished processing all issues for project: ${projectKey} (with attachments)`);
  } catch (error) {
    console.error(`Error processing Jira project ${projectKey}:`, error);
    throw error;
  }
} 