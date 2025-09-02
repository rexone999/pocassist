import { type NextRequest, NextResponse } from "next/server"
import OpenAI from "openai"
import type { ChatCompletionMessageParam } from "openai/resources/chat/completions"

// Validate required environment variables
const requiredVars = [
  'AZURE_OPENAI_API_KEY',
  'AZURE_OPENAI_ENDPOINT',
  'AZURE_OPENAI_DEPLOYMENT_NAME',
  'AZURE_OPENAI_API_VERSION',
];
for (const v of requiredVars) {
  if (!process.env[v]) {
    throw new Error(`Missing required env var: ${v}`);
  }
}

const openai = new OpenAI({
  apiKey: process.env.AZURE_OPENAI_API_KEY!,
  baseURL: `${process.env.AZURE_OPENAI_ENDPOINT}openai/deployments/${process.env.AZURE_OPENAI_DEPLOYMENT_NAME}`,
  defaultQuery: { "api-version": process.env.AZURE_OPENAI_API_VERSION },
  defaultHeaders: { "api-key": process.env.AZURE_OPENAI_API_KEY },
})

// Helper function to chunk text into manageable pieces
function chunkText(text: string, maxChunkSize = 8000): string[] {
  const words = text.split(' ');
  const chunks: string[] = [];
  let currentChunk = '';
  
  for (const word of words) {
    const testChunk = currentChunk + (currentChunk ? ' ' : '') + word;
    if (testChunk.length > maxChunkSize) {
      if (currentChunk) {
        chunks.push(currentChunk.trim());
        currentChunk = word;
      } else {
        // Single word is too long, split it
        chunks.push(word);
      }
    } else {
      currentChunk = testChunk;
    }
  }
  
  if (currentChunk) {
    chunks.push(currentChunk.trim());
  }
  
  return chunks;
}

// Helper function to summarize a chunk
async function summarizeChunk(chunk: string, chunkNumber: number, totalChunks: number): Promise<string> {
  const contentParts: ChatCompletionMessageParam[] = [
    {
      role: "system",
      content: `You are an expert at summarizing meeting transcript segments. Create a concise but comprehensive summary of this transcript chunk, focusing on:
- Key discussion points
- Requirements mentioned
- Decisions made
- Action items
- Important quotes or statements

Keep the summary factual and well-structured.`
    },
    {
      role: "user",
      content: `Summarize this transcript chunk (${chunkNumber} of ${totalChunks}):

${chunk}`
    }
  ];

  const response = await openai.chat.completions.create({
    model: process.env.AZURE_OPENAI_DEPLOYMENT_NAME!,
    messages: contentParts,
    max_tokens: 2000,
    temperature: 0.3,
  });

  return response.choices[0].message?.content || "";
}

export async function POST(request: NextRequest) {
  try {
    const { transcript, fileName } = await request.json()
    
    console.log(`Processing transcript: ${fileName}, Length: ${transcript.length} characters`);

    // Check if transcript is large and needs chunking
    if (transcript.length > 10000) {
      console.log(`Large transcript detected (${transcript.length} chars), using chunking strategy`);
      
      // Step 1: Chunk the transcript
      const chunks = chunkText(transcript);
      console.log(`Split into ${chunks.length} chunks`);
      
      // Step 2: Summarize each chunk
      const chunkSummaries: string[] = [];
      for (let i = 0; i < chunks.length; i++) {
        console.log(`Processing chunk ${i + 1} of ${chunks.length}`);
        const summary = await summarizeChunk(chunks[i], i + 1, chunks.length);
        chunkSummaries.push(summary);
      }
      
      // Step 3: Create final comprehensive document from summaries
      const combinedSummaries = chunkSummaries.join('\n\n---\n\n');
      console.log(`Creating final document from ${chunkSummaries.length} summaries`);
      
      const contentParts: ChatCompletionMessageParam[] = [
        { 
          role: "system", 
          content: `You are an expert Product Owner and Business Analyst. Your task is to analyze meeting transcript summaries and transform them into a comprehensive, well-structured requirement document that can be used for product development.

**Your output should be a professional requirement document with the following structure:**

# Meeting Summary & Requirements Document

## Executive Summary
[Brief overview of the meeting purpose and key outcomes]

## Meeting Details
- **Date:** [Extract or indicate if not available]
- **Participants:** [List speakers/attendees]
- **Duration:** [If mentioned]
- **Meeting Type:** [e.g., Requirements Gathering, Sprint Planning, Stakeholder Review]

## Key Discussion Points
[Summarize main topics discussed in organized sections]

## Requirements Identified

### Functional Requirements
[List specific functional requirements mentioned]

### Non-Functional Requirements
[Performance, security, usability requirements etc.]

### Business Requirements
[High-level business needs and objectives]

## User Stories & Use Cases
[Extract and format any user stories or use cases discussed]

## Technical Considerations
[Any technical constraints, architecture decisions, or implementation notes]

## Action Items & Next Steps
[Clear list of who does what by when]

## Risks & Concerns
[Any risks, blockers, or concerns raised]

## Decisions Made
[Key decisions and their rationale]

## Open Questions
[Items that need further clarification]

---

**Instructions:**
- Write in clear, professional language suitable for product documentation
- Extract concrete requirements from the provided summaries
- Organize information logically
- Use bullet points and numbered lists for clarity
- Include relevant quotes when they clarify requirements
- Make it actionable for development teams
- Combine information from all summaries into a coherent document` 
        },
        { 
          role: "user", 
          content: `Please analyze the following meeting transcript summaries and create a comprehensive requirements document:

**Source:** ${fileName}
**Number of chunks processed:** ${chunkSummaries.length}

**Combined Summaries:**
${combinedSummaries}` 
        },
      ];

      const chatResponse = await openai.chat.completions.create({
        model: process.env.AZURE_OPENAI_DEPLOYMENT_NAME!,
        messages: contentParts,
        max_tokens: 15000,
        temperature: 0.3,
      });

      const content = chatResponse.choices[0].message?.content || "";
      console.log(`Final document created successfully`);
      
      return NextResponse.json({ content });
      
    } else {
      // For smaller transcripts, use the original approach
      console.log(`Small transcript detected (${transcript.length} chars), using direct processing`);
      
      const contentParts: ChatCompletionMessageParam[] = [
        { 
          role: "system", 
          content: `You are an expert Product Owner and Business Analyst. Your task is to analyze meeting transcripts and transform them into comprehensive, well-structured requirement documents that can be used for product development.

**Your output should be a professional requirement document with the following structure:**

# Meeting Summary & Requirements Document

## Executive Summary
[Brief overview of the meeting purpose and key outcomes]

## Meeting Details
- **Date:** [Extract or indicate if not available]
- **Participants:** [List speakers/attendees]
- **Duration:** [If mentioned]
- **Meeting Type:** [e.g., Requirements Gathering, Sprint Planning, Stakeholder Review]

## Key Discussion Points
[Summarize main topics discussed in organized sections]

## Requirements Identified

### Functional Requirements
[List specific functional requirements mentioned]

### Non-Functional Requirements
[Performance, security, usability requirements etc.]

### Business Requirements
[High-level business needs and objectives]

## User Stories & Use Cases
[Extract and format any user stories or use cases discussed]

## Technical Considerations
[Any technical constraints, architecture decisions, or implementation notes]

## Action Items & Next Steps
[Clear list of who does what by when]

## Risks & Concerns
[Any risks, blockers, or concerns raised]

## Decisions Made
[Key decisions and their rationale]

## Open Questions
[Items that need further clarification]

---

**Instructions:**
- Write in clear, professional language suitable for product documentation
- Extract concrete requirements from discussions
- Organize information logically
- Use bullet points and numbered lists for clarity
- Include relevant quotes when they clarify requirements
- Make it actionable for development teams
- If transcript quality is poor, note what information might be missing` 
        },
        { 
          role: "user", 
          content: `Please analyze the following meeting transcript and create a comprehensive requirements document:

**Source:** ${fileName}

**Transcript:**
${transcript}` 
        },
      ];

      const chatResponse = await openai.chat.completions.create({
        model: process.env.AZURE_OPENAI_DEPLOYMENT_NAME!,
        messages: contentParts,
        max_tokens: 15000,
        temperature: 0.3,
      });

      const content = chatResponse.choices[0].message?.content || "";
      return NextResponse.json({ content });
    }
    
  } catch (error) {
    console.error("Error processing transcript:", error)
    return NextResponse.json({ error: "Failed to process transcript." }, { status: 500 })
  }
}

export const config = {
  api: {
    bodyParser: {
      sizeLimit: '10mb',
    },
  },
};
