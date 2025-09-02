import { type NextRequest, NextResponse } from "next/server";

// Gemini API call utility
async function callGemini(
  testSteps: string,
  scriptType: string
): Promise<string> {
  const apiKey = process.env.GEMINI_OPENAI_API_KEY!;
  const endpoint =
    "https://generativelanguage.googleapis.com/v1beta/models/gemini-2.0-flash:generateContent";

  const prompt = `
Given the following test steps, generate a complete ${scriptType} automation script that implements these steps. 
Return only the code, no explanations or extra text. 
If possible, include imports and setup code so the script is runnable.

Test Steps:
${testSteps}
`;

  const res = await fetch(`${endpoint}?key=${apiKey}`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      contents: [{ role: "user", parts: [{ text: prompt }] }],
    }),
  });

  if (!res.ok) return "";
  const data = await res.json();
  try {
    const raw = data?.candidates?.[0]?.content?.parts?.[0]?.text || "";
    // Extract code block if present
    const match = raw.match(/```[\w]*([\s\S]*?)```/);
    return match ? match[1].trim() : raw.trim();
  } catch {
    return "";
  }
}

export async function POST(req: NextRequest) {
  const { testSteps, scriptType } = await req.json();

  if (!testSteps || !scriptType) {
    return NextResponse.json({ script: "" });
  }

  const script = await callGemini(testSteps, scriptType);

  return NextResponse.json({ script });
}
