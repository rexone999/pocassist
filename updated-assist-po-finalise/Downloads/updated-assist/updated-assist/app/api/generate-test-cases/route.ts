import { type NextRequest, NextResponse } from "next/server";

// Utility to detect user story format
function isUserStory(text: string) {
  return (
    /^As a\b/i.test(text) ||
    /\bI want to\b/i.test(text) ||
    /\bSo that\b/i.test(text)
  );
}

// Gemini API call utility
async function callGemini(userStory: string): Promise<any[]> {
  const apiKey = process.env.GEMINI_OPENAI_API_KEY;
  const endpoint =
    "https://generativelanguage.googleapis.com/v1beta/models/gemini-2.0-flash:generateContent";
  const prompt = `Given the following user story, generate a comprehensive set of test cases (both positive and negative) that cover the requirements described in the story. Present the test cases as a JSON array of objects. Each object should have the following fields: "id", "title", "description", "input", "expected_result", and "type" (Positive/Negative/Edge). "input" and "expected_result" must also be in text format. Do not include any explanations or extra text, only the JSON array. User Story:${userStory}`;

  const res = await fetch(`${endpoint}?key=${apiKey}`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      contents: [{ role: "user", parts: [{ text: prompt }] }],
    }),
  });

  if (!res.ok) return [];
  const data = await res.json();
  let testCases: any[] = [];
  try {
    // Gemini returns candidates[0].content.parts[0].text
    const raw = data?.candidates?.[0]?.content?.parts?.[0]?.text || "";
    const match = raw.match(/```json([\s\S]*?)```/i);
    const jsonStr = match ? match[1] : raw;
    testCases = JSON.parse(jsonStr.trim());
  } catch {
    testCases = [];
  }
  return testCases;
}

export async function POST(req: NextRequest) {
  const { userStory } = await req.json();

  // Check for valid user story format before calling Gemini
  if (!userStory) {
    return NextResponse.json({ testCases: [] });
  }

  const testCases = await callGemini(userStory);

  // Defensive: If Gemini returns non-array or empty, try to extract array from text
  if (!Array.isArray(testCases) || testCases.length === 0) {
    // Try to extract JSON array from Gemini raw response
    const apiKey = process.env.GEMINI_API_KEY!;
    const endpoint =
      "https://generativelanguage.googleapis.com/v1beta/models/gemini-2.0-flash:generateContent";
    const prompt = `Given the following user story, generate a comprehensive set of test cases (both positive and negative) that cover the requirements described in the story. Present the test cases as a JSON array of objects. Each object should have the following fields: "id", "title", "description", "input", "expected_result", and "type" (Positive/Negative/Edge). Do not include any explanations or extra text, only the JSON array. User Story:${userStory}`;

    const res = await fetch(`${endpoint}?key=${apiKey}`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        contents: [{ role: "user", parts: [{ text: prompt }] }],
      }),
    });

    let fallbackTestCases: any[] = [];
    if (res.ok) {
      const data = await res.json();
      try {
        const raw = data?.candidates?.[0]?.content?.parts?.[0]?.text || "";
        // Try to extract JSON array from any code block or brackets
        let jsonStr = "";
        const match = raw.match(/```json([\s\S]*?)```/i);
        if (match) {
          jsonStr = match[1];
        } else {
          const arrMatch = raw.match(/\[([\s\S]*?)\]/);
          if (arrMatch) {
            jsonStr = "[" + arrMatch[1] + "]";
          } else {
            jsonStr = raw;
          }
        }
        fallbackTestCases = JSON.parse(jsonStr.trim());
      } catch {
        fallbackTestCases = [];
      }
    }
    return NextResponse.json({ testCases: fallbackTestCases });
  }

  return NextResponse.json({ testCases });
}
