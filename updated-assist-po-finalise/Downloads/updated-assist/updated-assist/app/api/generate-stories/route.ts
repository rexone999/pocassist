import { type NextRequest, NextResponse } from "next/server"
import OpenAI from "openai"
import type { ChatCompletionMessageParam } from "openai/resources/chat/completions"
// import { GoogleGenerativeAI } from "@google/generative-ai"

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

// const genAI = new GoogleGenerativeAI(process.env.GEMINI_API_KEY!)
// const model = genAI.getGenerativeModel({ model: "gemini-1.5-flash" })

export async function POST(request: NextRequest) {
  try {
    const { brdContent, projectName } = await request.json()

    const prompt = `
    You are an expert Product Owner and Business Analyst. Analyze the following Business Requirements Document and generate comprehensive EPICs and User Stories.

    Project Name: ${projectName}

    BRD Content:
    ${brdContent}

    Please generate:
    1. 2-4 EPICs that group related functionality
    2. 8-15 detailed User Stories under these EPICs
    3. Each story should include:
       - CONCISE title (2-6 words maximum, like "User Login", "Product Catalog", "Payment Processing")
       - Detailed description in "As a [user], I want [goal] so that [benefit]" format
       - 3-5 acceptance criteria
       - Priority (High/Medium/Low)
       - Story points estimate (1, 2, 3, 5, 8, 13)

  
    Return the response as a JSON object with this structure:
    {
      "stories": [
        {
          "id": "unique-id",
          "type": "epic" or "story",
          "title": "Short Title",
          "description": "Detailed description",
          "acceptanceCriteria": ["criteria 1", "criteria 2", "criteria 3"],
          "priority": "High" | "Medium" | "Low",
          "storyPoints": number (only for stories, not epics),
          "parentEpic": "epic-id" (only for stories)
        }
      ]
    }

    Make sure the stories are practical, testable, and follow INVEST principles (Independent, Negotiable, Valuable, Estimable, Small, Testable).
    `

    // const result = await model.generateContent(prompt)
    // const response = await result.response
    // const text = response.text()

    // Extract JSON from the response
    // const jsonMatch = text.match(/\{[\s\S]*\}/)
    // if (!jsonMatch) {
    //   throw new Error("No valid JSON found in response")
    // }

    // const parsedResponse = JSON.parse(jsonMatch[0])

    // Add unique IDs if not present
    // parsedResponse.stories = parsedResponse.stories.map((story: any, index: number) => ({
    //   ...story,
    //   id: story.id || `story-${Date.now()}-${index}`,
    // }))

    // Instead, use OpenAI chat completion
    const contentParts: ChatCompletionMessageParam[] = [
      { role: "system", content: "You are an expert Product Owner and Business Analyst. Analyze the following Business Requirements Document and generate comprehensive EPICs and User Stories. Please generate 3-5 EPICs, and for each EPIC, generate 4-6 detailed User Stories. Each story should include a CONCISE title (2-6 words maximum, like 'User Login', 'Product Catalog', 'Payment Processing'), a detailed description in 'As a [user], I want [goal] so that [benefit]' format, 3-5 acceptance criteria, priority (High/Medium/Low), and story points estimate (1, 2, 3, 5, 8, 13). IMPORTANT: Titles should be SHORT and to the point, NOT descriptions. Examples of good titles: 'User Registration', 'Product Search', 'Order Checkout', 'Admin Dashboard'. Bad titles would be full sentences or descriptions. For Epic key features, write them directly as 'Feature Name: Description' without using 'Feature:' and 'Description:' labels. Make sure the stories are practical, testable, and follow INVEST principles (Independent, Negotiable, Valuable, Estimable, Small, Testable)." },
      { role: "user", content: `Project Name: ${projectName}\nBRD Content:\n${brdContent}` },
    ];
    const chatResponse = await openai.chat.completions.create({
      model: process.env.AZURE_OPENAI_DEPLOYMENT_NAME!,
      messages: contentParts,
      max_tokens: 10000,
      temperature: 0.7,
    })
    const text = chatResponse.choices[0].message?.content || ""
    return NextResponse.json({ response: text })
  } catch (error) {
    console.error("Error generating stories:", error)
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
