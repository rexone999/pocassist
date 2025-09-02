import { type NextRequest, NextResponse } from "next/server"
import OpenAI from "openai"
import { getRagContextFromJson } from "@/lib/rag/localRag"
import type { ChatCompletionMessageParam } from "openai/resources/chat/completions"
import fs from 'fs';
import path from 'path';
import formidable, { File } from 'formidable';
import crypto from 'crypto';
import { getRagContextWithQueryText } from "@/lib/rag/localRag"

console.log('AZURE_OPENAI_API_KEY:', process.env.AZURE_OPENAI_API_KEY);

// Validate required environment variables
const requiredVars = [
  'AZURE_OPENAI_API_KEY',
  'AZURE_OPENAI_ENDPOINT',
  'AZURE_OPENAI_DEPLOYMENT_NAME',
  'AZURE_OPENAI_EMBEDDING_ENDPOINT',
  'AZURE_OPENAI_EMBEDDING_DEPLOYMENT',
  'AZURE_OPENAI_API_VERSION',
];
for (const v of requiredVars) {
  if (!process.env[v]) {
    throw new Error(`Missing required env var: ${v}`);
  }
}

// Chat client
const openaiChat = new OpenAI({
  apiKey: process.env.AZURE_OPENAI_API_KEY!,
  baseURL: `${process.env.AZURE_OPENAI_ENDPOINT}openai/deployments/${process.env.AZURE_OPENAI_DEPLOYMENT_NAME}`,
  defaultQuery: { "api-version": process.env.AZURE_OPENAI_API_VERSION },
  defaultHeaders: { "api-key": process.env.AZURE_OPENAI_API_KEY },
});

// Embedding client
const openaiEmbedding = new OpenAI({
  apiKey: process.env.AZURE_OPENAI_API_KEY!,
  baseURL: `${process.env.AZURE_OPENAI_EMBEDDING_ENDPOINT}openai/deployments/${process.env.AZURE_OPENAI_EMBEDDING_DEPLOYMENT}`,
  defaultQuery: { "api-version": process.env.AZURE_OPENAI_API_VERSION },
  defaultHeaders: { "api-key": process.env.AZURE_OPENAI_API_KEY },
});

const openaiVision = new OpenAI({
  apiKey: process.env.AZURE_OPENAI_API_KEY!,
  baseURL: `${process.env.AZURE_OPENAI_ENDPOINT}openai/deployments/${process.env.AZURE_OPENAI_DEPLOYMENT_NAME}`,
  defaultQuery: { "api-version": process.env.AZURE_OPENAI_API_VERSION },
  defaultHeaders: { "api-key": process.env.AZURE_OPENAI_API_KEY },
});

export const config = {
  api: {
    bodyParser: false,
  },
};

async function saveFile(file: File, folder: string) {
  if (!fs.existsSync(folder)) {
    fs.mkdirSync(folder, { recursive: true });
  }
  const data = fs.readFileSync(file.filepath);
  const filePath = path.join(process.cwd(), folder, file.originalFilename || file.newFilename);
  fs.writeFileSync(filePath, data);
  return filePath;
}

async function callLLMWithFile(filePath: string): Promise<{ text: string }> {
  // Read the image file and encode as base64
  const imageBuffer = fs.readFileSync(filePath);
  const base64Image = imageBuffer.toString('base64');
  // You may want to detect the mime type based on file extension
  const ext = path.extname(filePath).toLowerCase();
  let imageMimeType = 'image/jpeg';
  if (ext === '.png') imageMimeType = 'image/png';
  if (ext === '.jpg' || ext === '.jpeg') imageMimeType = 'image/jpeg';
  if (ext === '.webp') imageMimeType = 'image/webp';

  // Call Azure OpenAI Vision API
  const response = await openaiVision.chat.completions.create({
    model: process.env.AZURE_OPENAI_DEPLOYMENT_NAME!,
    messages: [
      {
        role: 'user',
        content: [
          { type: 'text', text: 'Describe the content of this image.' },
          { type: 'image_url', image_url: { url: `data:${imageMimeType};base64,${base64Image}` } }
        ]
      }
    ],
    max_tokens: 10000,
    temperature: 0.7,
  });

  const text = response.choices[0].message?.content || '';
  return { text };
}

// Helper: Detect if the user prompt is a story/epic generation request
function isStoryGenerationPrompt(prompt: string) {
  const keywords = [
    'generate user stories', 'create user stories', 'generate stories', 'create stories',
    'generate epics', 'create epics', 'user story', 'epic', 'brd', 'business requirements', 'requirements document'
  ];
  const lowerPrompt = prompt.toLowerCase();
  return keywords.some(keyword => lowerPrompt.includes(keyword));
}

// Helper: Detect if the user prompt is a Jira fetch request
function isJiraFetchPrompt(prompt: string) {
  // More comprehensive pattern matching for various ways to ask for Jira data
  const patterns = [
    /issues? from the project/i,
    /tickets? from the project/i,
    /tickets? present in/i,
    /tickets? in project/i,
    /issues? in project/i,
    /show all tickets/i,
    /get all tickets/i,
    /fetch all tickets/i,
    /display all tickets/i,
    /list all tickets/i,
    /show all issues/i,
    /get all issues/i,
    /fetch all issues/i,
    /display all issues/i,
    /list all issues/i,
    /list all projects/i,
    /show all projects/i,
    /fetch all projects/i,
    /get all projects/i
  ];
  return patterns.some(pattern => pattern.test(prompt));
}

// Helper: Extract project key from prompt
function extractProjectKey(prompt: string): string | null {
  // More flexible patterns to extract project key from various sentence structures
  const patterns = [
    /project\s+([A-Za-z0-9_-]+)/i,
    /tickets?\s+(?:present\s+)?in\s+([A-Za-z0-9_-]+)/i,
    /issues?\s+(?:present\s+)?in\s+([A-Za-z0-9_-]+)/i,
    /tickets?\s+in\s+project\s+([A-Za-z0-9_-]+)/i,
    /issues?\s+in\s+project\s+([A-Za-z0-9_-]+)/i,
    /from\s+project\s+([A-Za-z0-9_-]+)/i,
    /in\s+([A-Za-z0-9_-]+)\s+project/i
  ];
  
  for (const pattern of patterns) {
    const match = prompt.match(pattern);
    if (match) {
      return match[1];
    }
  }
  return null;
}

// Helper: Check if user wants to list all projects
function isListAllProjectsPrompt(prompt: string) {
  return /list all projects|show all projects|fetch all projects|get all projects/i.test(prompt);
}

// Helper to compute hash
function computeContentHash(content: string | Buffer): string {
  return crypto.createHash('sha256').update(content).digest('hex');
}

// Helper to check and store in vectors.json
async function maybeEmbedAndStore(content: string, contentHash: string, meta: any) {
  const vectorsPath = path.join(process.cwd(), 'vectors.json');
  let db: any[] = [];
  if (fs.existsSync(vectorsPath)) {
    db = JSON.parse(fs.readFileSync(vectorsPath, 'utf-8'));
  }
  // Check for existing
  if (db.some(v => v.metadata && v.metadata.hash === contentHash)) {
    console.log(`[RAG] Duplicate detected: Skipping embedding for ${meta.type} '${meta.name}' (hash: ${contentHash})`);
    return; // Already embedded
  }
  // Generate embedding
  const embeddingResponse = await openaiEmbedding.embeddings.create({
    model: process.env.AZURE_OPENAI_EMBEDDING_DEPLOYMENT!,
    input: content,
  });
  const embedding = embeddingResponse.data[0].embedding;
  db.push({
    values: embedding,
    metadata: { ...meta, hash: contentHash, text: content }
  });
  fs.writeFileSync(vectorsPath, JSON.stringify(db, null, 2), 'utf-8');
  console.log(`[RAG] Embedded and stored ${meta.type} '${meta.name}' (hash: ${contentHash}) in vectors.json`);
}

export async function POST(request: NextRequest) {
  // Check if this is a multipart/form-data request
  if (request.headers.get('content-type')?.includes('multipart/form-data')) {
    const form = formidable({ multiples: false });
    const parsed = await new Promise<{ fields: any; files: any }>((resolve, reject) => {
      form.parse(request as any, (err: any, fields: any, files: any) => {
        if (err) reject(err);
        else resolve({ fields, files });
      });
    });
    const file = parsed.files.attachment as File;
    if (file) {
      // Save the file to attachments/
      const savedPath = await saveFile(file, 'attachments');
      // Send to LLM for text extraction (pseudo-code)
      const llmResponse = await callLLMWithFile(savedPath); // Implement this function
      // Save LLM response
      if (!fs.existsSync('attachment_llm_responses')) {
        fs.mkdirSync('attachment_llm_responses', { recursive: true });
      }
      const responsePath = path.join(process.cwd(), 'attachment_llm_responses', (file.originalFilename || file.newFilename) + '.txt');
      fs.writeFileSync(responsePath, llmResponse.text, 'utf-8');
      return NextResponse.json({ response: llmResponse.text });
    }
    return NextResponse.json({ error: 'No attachment found.' }, { status: 400 });
  }

  // Handle JSON body with base64 attachment
  try {
    const body = await request.json();
    let { message, conversationHistory, attachment } = body;
    let attachmentContext = '';

    // If attachment is present and has base64 content
    if (attachment && attachment.content && attachment.name) {
      let contentToHash: string | Buffer;
      if (attachment.type === 'image' || attachment.name.endsWith('.pdf') || attachment.name.endsWith('.docx')) {
        contentToHash = Buffer.from(attachment.content.split(',')[1] || attachment.content, 'base64');
      } else {
        contentToHash = attachment.content;
      }
      const contentHash = computeContentHash(contentToHash);
      const ext = path.extname(attachment.name);
      const uniqueName = `${contentHash}${ext}`;
      const attachmentsDir = path.join(process.cwd(), 'attachments');
      if (!fs.existsSync(attachmentsDir)) {
        fs.mkdirSync(attachmentsDir, { recursive: true });
      }
      const filePath = path.join(attachmentsDir, uniqueName);
      const responsePath = path.join(process.cwd(), 'attachment_llm_responses', uniqueName + '.txt');

      // Check if response already exists
      if (fs.existsSync(responsePath)) {
        const existingResponse = fs.readFileSync(responsePath, 'utf-8');
        return NextResponse.json({ response: existingResponse });
      }

      // Save the file if not already present
      if (!fs.existsSync(filePath)) {
        fs.writeFileSync(filePath, contentToHash);
      }

      if (attachment.type === 'image') {
        // 1. Summarize the image
        const llmResponse = await callLLMWithFile(filePath);
        const imageSummary = llmResponse.text;

        // Embed and store the image summary if not already present
        await maybeEmbedAndStore(
          imageSummary,
          contentHash,
          {
            source: 'image',
            name: attachment.name,
            type: 'image',
          }
        );

        // Only generate epics/user stories if the prompt asks for it
        if (isStoryGenerationPrompt(body.message || '')) {
          const userPrompt = body.message || "Generate epics and user stories based on the attached image.";
          const prompt = `Here is a summary of the attached image:\n\n${imageSummary}\n\n${userPrompt}`;
          const chatResponse = await openaiChat.chat.completions.create({
            model: process.env.AZURE_OPENAI_DEPLOYMENT_NAME!,
            messages: [
              { role: "system", content: "You are a requirements analyst. ONLY use the image summary below to generate epics and user stories. Do NOT invent or assume anything not present in the summary." },
              { role: "user", content: prompt }
            ],
            max_tokens: 10000,
            temperature: 0.7,
          });
          const text = chatResponse.choices[0].message?.content || "";
          fs.writeFileSync(responsePath, text, 'utf-8');
          return NextResponse.json({ response: text });
        } else {
          // Just return the image summary
          fs.writeFileSync(responsePath, imageSummary, 'utf-8');
          return NextResponse.json({ response: imageSummary });
        }
      } else if (attachment.type === 'document' && attachment.content) {
        const ext = path.extname(attachment.name).toLowerCase();
        let docText = '';
        if (ext === '.txt' || ext === '.md') {
          docText = attachment.content;
        } else if (ext === '.pdf' || ext === '.docx') {
          // TODO: Extract text from PDF/DOCX on the backend
          docText = '[Document content extraction for PDF/DOCX not implemented. Base64 or data URL below:]\n' + attachment.content.slice(0, 200) + '...';
        } else {
          docText = '[Unsupported document type]';
        }
        // Embed and store the document text if not already present
        await maybeEmbedAndStore(
          docText,
          contentHash,
          {
            source: 'document',
            name: attachment.name,
            type: 'document',
          }
        );
        if (isStoryGenerationPrompt(body.message || '')) {
          message = `Here is the content of the attached document:\n\n[Document Name: ${attachment.name}]\n\n${docText}\n\n${body.message}`;
        } else {
          message = `Here is the content of the attached document:\n\n[Document Name: ${attachment.name}]\n\n${docText}`;
        }
      } else {
        // Unsupported type, just save the file and return a message
        return NextResponse.json({ response: `Attachment '${attachment.name}' of type '${attachment.type}' saved, but not processed.` });
      }
    }

    // --- Jira fetch intent detection ---
    if (message && isJiraFetchPrompt(message)) {
      // Check if user wants to list all projects
      if (isListAllProjectsPrompt(message)) {
        const baseUrl = process.env.NEXT_PUBLIC_BASE_URL || 'http://localhost:3000';
        const res = await fetch(`${baseUrl}/api/get-jira-projects`);
        if (!res.ok) {
          const err = await res.json();
          return NextResponse.json({ error: `Failed to fetch Jira projects: ${err.error || res.statusText}` }, { status: 500 });
        }
        const data = await res.json();
        if (data.projects && data.projects.length > 0) {
          const formatted = data.projects.map((project: any) => `- ${project.key}: ${project.name}`).join('\n');
          return NextResponse.json({ response: `Here are all available Jira projects:\n${formatted}` });
        } else {
          return NextResponse.json({ response: "No projects found." });
        }
      }
      
      // Fetch issues from specific project
      const projectKey = extractProjectKey(message);
      if (projectKey) {
        // Call the Jira issues API
        const baseUrl = process.env.NEXT_PUBLIC_BASE_URL || 'http://localhost:3000';
        const res = await fetch(`${baseUrl}/api/get-jira-issues?projectKey=${encodeURIComponent(projectKey)}`);
        if (!res.ok) {
          const err = await res.json();
          return NextResponse.json({ error: `Failed to fetch Jira issues: ${err.error || res.statusText}` }, { status: 500 });
        }
        const data = await res.json();
        // Format the issues for display
        if (data.issues && data.issues.length > 0) {
          const formatted = data.issues.map((issue: any) => `- [${issue.key}] ${issue.fields.summary || ''}`).join('\n');
          return NextResponse.json({ response: `Here are the issues from project ${projectKey}:\n${formatted}` });
        } else {
          return NextResponse.json({ response: `No issues found in project ${projectKey}.` });
        }
      } else {
        return NextResponse.json({ response: "Couldn't extract project key from your prompt. Please specify the project key or ask to 'list all projects' to see available projects." });
      }
    }

    // --- Epic/User Story Generation with RAG Context ---
    if (isStoryGenerationPrompt(message)) {
      // If the message already includes a document attachment, skip RAG (document is main context)
      const isDocAttachment = attachment && attachment.type === 'document';
      let ragContext = '';
      if (!isDocAttachment) {
        // Generate embedding for the prompt
        const embeddingResponse = await openaiEmbedding.embeddings.create({
          model: process.env.AZURE_OPENAI_EMBEDDING_DEPLOYMENT!,
          input: message,
        });
        const promptEmbedding = embeddingResponse.data[0].embedding;
        // Search RAG for relevant context using enhanced search with query text
        const ragResults = getRagContextWithQueryText(message, promptEmbedding, 'attachment', '', 3, false);
        ragContext = ragResults.map((ctx: any) => ctx.text || '').join('\n---\n');
      }
      // Prepend RAG context to the prompt
      const promptWithRag = (ragContext ? `Relevant context from knowledge base:\n${ragContext}\n\n` : '') + message;
      const chatResponse = await openaiChat.chat.completions.create({
        model: process.env.AZURE_OPENAI_DEPLOYMENT_NAME!,
        messages: [
          { role: "system", content: "You are a requirements analyst. Use the provided context and user prompt to generate epics and user stories. If the context is insufficient, say so." },
          { role: "user", content: promptWithRag }
        ],
        max_tokens: 10000,
        temperature: 0.7,
      });
      return NextResponse.json({ response: chatResponse.choices[0].message?.content || '' });
    }

    // Real image analysis with GPT-4o vision (fallback)
    if (attachment && attachment.type === 'image' && attachment.content) {
      let base64Data = attachment.content;
      if (base64Data.startsWith("data:")) {
        base64Data = base64Data.split(",")[1];
      }
      const ext = path.extname(attachment.name).toLowerCase();
      let imageMimeType = 'image/jpeg';
      if (ext === '.png') imageMimeType = 'image/png';
      if (ext === '.jpg' || ext === '.jpeg') imageMimeType = 'image/jpeg';
      if (ext === '.webp') imageMimeType = 'image/webp';

      const contentParts: any[] = [
        {
          role: "user",
          content: [
            { type: "text", text: message },
            { type: "image_url", image_url: { url: `data:${imageMimeType};base64,${base64Data}` } }
          ]
        }
      ];
      const response = await openaiVision.chat.completions.create({
        model: process.env.AZURE_OPENAI_DEPLOYMENT_NAME!,
        messages: contentParts,
        max_tokens: 10000,
        temperature: 0.7,
      });
      const text = response.choices[0].message?.content || '';
      return NextResponse.json({ response: text });
    }

    // --- RAG-Enhanced Chat for ALL Questions ---
    console.log('[DEBUG] Chat: Processing general question with RAG context');
    
    // Skip RAG if there's a document attachment (document is the main context)
    const isDocAttachment = attachment && attachment.type === 'document';
    let ragContext = '';
    let ragSources: string[] = [];
    
    if (!isDocAttachment && message && message.trim()) {
      try {
        // Generate embedding for the user's question
        console.log('[DEBUG] Chat: Generating embedding for user question');
        const embeddingResponse = await openaiEmbedding.embeddings.create({
          model: process.env.AZURE_OPENAI_EMBEDDING_DEPLOYMENT!,
          input: message,
        });
        const promptEmbedding = embeddingResponse.data[0].embedding;
        
        // Search RAG for relevant context using enhanced search with query text
        console.log('[DEBUG] Chat: Searching RAG database for relevant context');
        const ragResults = getRagContextWithQueryText(message, promptEmbedding, undefined, '', 5, false);
        
        if (ragResults && ragResults.length > 0) {
          console.log(`[DEBUG] Chat: Found ${ragResults.length} relevant RAG results`);
          ragContext = ragResults.map((ctx: any) => {
            const source = ctx.metadata?.source || 'unknown';
            const title = ctx.metadata?.title || 'Untitled';
            ragSources.push(`${source}: ${title}`);
            return ctx.text || '';
          }).join('\n---\n');
          
          console.log(`[DEBUG] Chat: RAG context length: ${ragContext.length} characters`);
          console.log(`[DEBUG] Chat: RAG sources: ${ragSources.join(', ')}`);
        } else {
          console.log('[DEBUG] Chat: No relevant RAG context found');
        }
      } catch (error) {
        console.warn('[DEBUG] Chat: Error retrieving RAG context:', error);
      }
    }

    // Prepare the enhanced prompt with RAG context
    let enhancedPrompt = message;
    let systemPrompt = "You are a helpful AI assistant. Answer questions based on the provided context and your general knowledge. If the context is relevant, use it to provide accurate and detailed answers. If the context doesn't contain relevant information, rely on your general knowledge but mention that you're not using specific context from the knowledge base.";
    
    if (ragContext) {
      enhancedPrompt = `Relevant context from knowledge base:\n${ragContext}\n\nUser question: ${message}`;
      systemPrompt = "You are a helpful AI assistant with access to a knowledge base. Use the provided context to answer the user's question accurately and comprehensively. If the context contains relevant information, prioritize it in your response. If the context doesn't fully address the question, supplement with your general knowledge but clearly indicate what comes from the context vs. general knowledge.";
    }

    console.log('[DEBUG] Chat: Sending enhanced prompt to LLM');
    const llmResponse = await openaiChat.chat.completions.create({
      model: process.env.AZURE_OPENAI_DEPLOYMENT_NAME!,
      messages: [
        { role: "system", content: systemPrompt },
        { role: "user", content: enhancedPrompt }
      ],
      max_tokens: 10000,
      temperature: 0.7,
    });
    
    const response = llmResponse.choices[0].message?.content || '';
    
    // Add RAG source information to the response if context was used
    let finalResponse = response;
    if (ragContext && ragSources.length > 0) {
      finalResponse += `\n\n*This response was enhanced with information from: ${ragSources.join(', ')}*`;
    }
    
    console.log('[DEBUG] Chat: Successfully generated response with RAG context');
    return NextResponse.json({ response: finalResponse });

  } catch (error) {
    console.error("Error processing request:", error);
    return NextResponse.json({ error: "Internal Server Error" }, { status: 500 });
  }
}