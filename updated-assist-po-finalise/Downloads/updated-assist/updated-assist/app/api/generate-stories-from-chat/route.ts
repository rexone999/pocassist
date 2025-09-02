import { NextRequest, NextResponse } from 'next/server';
import OpenAI from "openai"
import { getRagContextWithQueryText } from "@/lib/rag/localRag"
import type { ChatCompletionMessageParam } from "openai/resources/chat/completions"

// import { GoogleGenerativeAI, Part } from "@google/generative-ai"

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

export async function POST(request: any) {
  try {
    const { message, conversationHistory } = await request.json()
    const recentHistory = conversationHistory?.slice(-3) || []
    const fullContext = `${message}\n${recentHistory.map((msg: any) => `${msg.role}: ${msg.content}`).join("\n")}`

    // Use the embedding client for embeddings
    const embeddingResponse = await openaiEmbedding.embeddings.create({
      model: process.env.AZURE_OPENAI_EMBEDDING_DEPLOYMENT!,
      input: fullContext,
    })
    const promptEmbedding = embeddingResponse.data[0].embedding
    console.log('RAG: Query embedding:', promptEmbedding.slice(0, 5), '...')

    // Use local JSON for RAG
    const contextType = request.body.contextType || undefined; // Allow undefined to search all types
    const contextKey = request.body.contextKey || ''; // Use empty string to search all keys

    // Search RAG for relevant context
    const ragContextsWithScores = getRagContextWithQueryText(message, promptEmbedding, contextType, contextKey, 5, true); // get top 5 with scores
    console.log('RAG: Number of contexts returned:', ragContextsWithScores.length)
    console.log('RAG: Top similar contexts:')
    ragContextsWithScores.forEach((ctx: any, idx: number) => {
      // Convert distance to similarity score (1 - distance) for display
      const similarity = ctx.distance !== undefined ? (1 - ctx.distance).toFixed(4) : 'N/A';
      const title = ctx.metadata?.title || 'No title';
      console.log(`  [${idx + 1}] Score: ${similarity} | Title: "${title}" | Type: ${ctx.metadata?.type || 'unknown'}`)
    })
    
    // Simple threshold check - if top result has similarity > 0.7, use it
    let context = '';
    if (ragContextsWithScores.length > 0) {
      const topResult = ragContextsWithScores[0];
      const similarity = topResult.distance !== undefined ? (1 - topResult.distance) : 0;
      
      console.log(`[DEBUG] Top result similarity: ${similarity.toFixed(3)} (threshold: 0.5 + relevance check)`);
      
      // Additional relevance check - ensure content is actually related to the query
      const queryLower = message.toLowerCase();
      const titleLower = topResult.metadata?.title?.toLowerCase() || '';
      const textLower = topResult.metadata?.text?.toLowerCase() || '';
      
      // Check if content is relevant to the query
      let isRelevant = false;
      
      // For Purchase Hub queries
      if (queryLower.includes('purchase hub')) {
        isRelevant = titleLower.includes('purchase hub') || textLower.includes('purchase hub');
        // Lower threshold for Purchase Hub since we know the content exists
        if (similarity > 0.5 && isRelevant) {
          // Use the top result as context
          const topContext = topResult.metadata;
          if (topContext && typeof topContext === 'object') {
            context = topContext.text || topContext.originalText || JSON.stringify(topContext);
          }
          console.log('RAG: ✅ Relevant Purchase Hub context found and sent to LLM!');
          console.log('RAG: Context preview:', context.substring(0, 100) + '...');
        }
      }
      // For payment gateway queries
      else if (queryLower.includes('payment') || queryLower.includes('gateway') || queryLower.includes('upi') || queryLower.includes('debit') || queryLower.includes('credit')) {
        isRelevant = titleLower.includes('payment') || textLower.includes('payment') || 
                    titleLower.includes('gateway') || textLower.includes('gateway') ||
                    titleLower.includes('upi') || textLower.includes('upi');
      }
      // For login/logout queries
      else if (queryLower.includes('login') || queryLower.includes('logout') || queryLower.includes('authentication')) {
        isRelevant = titleLower.includes('login') || textLower.includes('login') ||
                    titleLower.includes('logout') || textLower.includes('logout') ||
                    titleLower.includes('authentication') || textLower.includes('authentication');
      }
      // For other queries, use high similarity threshold
      else {
        isRelevant = similarity > 0.6; // Strict for unknown queries
      }
      
      if (similarity > 0.5 && isRelevant) {
        // Use the top result as context
        const topContext = topResult.metadata;
        if (topContext && typeof topContext === 'object') {
          context = topContext.text || topContext.originalText || JSON.stringify(topContext);
        }
        console.log('RAG: ✅ Relevant context found and sent to LLM!');
        console.log('RAG: Context preview:', context.substring(0, 100) + '...');
      } else {
        console.log('RAG: ❌ No relevant context found - sending query directly to LLM!');
        if (!isRelevant) {
          console.log('RAG: Reason: Content not relevant to query');
        } else {
          console.log('RAG: Reason: Similarity too low');
        }
        context = '';
      }
    }
    
    console.log('RAG: Context length:', context.length)

    // Prepare context for the chat model
    const contentParts: ChatCompletionMessageParam[] = [
      { role: "system", content: `You are an expert Product Owner and Business Analyst.

CRITICAL INSTRUCTION: You MUST use ONLY the provided context to generate epics and user stories. DO NOT generate generic epics or stories. If the context contains a specific problem statement, you MUST base your response entirely on that problem statement.

IMPORTANT: Focus on the specific problems, requirements, and scope mentioned in the context. Do not create generic features that are not directly related to the problems described in the context.

When generating output, use ONLY plain text with clear formatting and line breaks. Use clear section headers as shown below. If only epics or only user stories are requested, only generate those.

Add proper line breaks and spacing for readability:
- Put 2 line breaks before each EPIC or USER STORY section
- Put 1 line break before Description:, Key Features:, Acceptance Criteria:, Priority:, Story Points:
- Keep related content together on the same line where appropriate

For each EPIC:
- Generate at least 4 key features that DIRECTLY address the problems and requirements mentioned in the context
- Use the following format EXACTLY (do NOT use "Feature:" or "Description:" labels):
EPIC
<concise epic title (2-6 words)>
Description:
<detailed description that references the specific problem from the context>
Key Features:
 <Feature Name>: <Detailed feature description that solves the specific problem>
 <Feature Name>: <Detailed feature description that addresses the context requirements>
 <Feature Name>: <Detailed feature description>
 <Feature Name>: <Detailed feature description>

IMPORTANT: In Key Features section, write directly as "Feature Name: Description" - do NOT use "Feature:" and "Description:" labels.

For each USER STORY:
- Generate at least 4 acceptance criteria, each as a clear, testable bullet point.
- Use the following format:
USER STORY
<concise story title (2-6 words)>
Description:
<user story description>
Acceptance Criteria:
- <criteria 1>
- <criteria 2>
- <criteria 3>
- <criteria 4>
Priority: <priority>
Story Points: <points>

If only epics or only user stories are requested, generate only those. Do not include any markdown formatting or symbols in your output. Make sure all content is practical, testable, and follows INVEST principles (Independent, Negotiable, Valuable, Estimable, Small, Testable). Format clearly for parsing.` },
    ];
    if (context.trim()) {
      contentParts.push({ role: "system", content: `CONTEXT PROVIDED: ${String(context)}

MANDATORY: You MUST use the specific problem statement and requirements from the context above. DO NOT generate generic epics or stories. Your response must directly address the problems mentioned in the context.

CRITICAL: The context contains the actual problem statement. Use ONLY the problems, benefits, and scope mentioned in this context. Do not add generic features or problems that are not mentioned in the provided context.

IMPORTANT: Base your epics and user stories on the specific problems, requirements, and scope described in the context above. Reference the actual problems and requirements mentioned in your descriptions and features.` });
    } else {
      contentParts.push({ role: "system", content: `NO CONTEXT PROVIDED: Generate epics and user stories based on the user's query. Focus on the specific requirements and features mentioned in the query. Do not generate generic epics - make them specific to the user's request.` });
    }
    contentParts.push({ role: "user", content: String(message) });

    // Use the chat client for chat completions
    const chatResponse = await openaiChat.chat.completions.create({
      model: process.env.AZURE_OPENAI_DEPLOYMENT_NAME!,
      messages: contentParts,
      max_tokens: 10000,
      temperature: 0.7,
    })
    const text = chatResponse.choices[0].message?.content || ""

    return NextResponse.json({ response: text })
  } catch (error) {
    console.error("Error in chat:", error)
    return NextResponse.json({ error: "Failed to get response from Azure OpenAI." }, { status: 500 })
  }
}

export const config = {
  api: {
    bodyParser: {
      sizeLimit: '10mb',
    },
  },
};
