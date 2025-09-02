import { type NextRequest, NextResponse } from "next/server";

// Utility to detect test case information format
// function isTestCaseInfo(text: string) {
//   return (
//     /id\s*-\s*\w+/i.test(text) &&
//     /title\s*-\s*.+/i.test(text) &&
//     /description\s*-\s*.+/i.test(text) &&
//     /input\s*-\s*.+/i.test(text) &&
//     /expected_result\s*-\s*.+/i.test(text) &&
//     /type\s*-\s*.+/i.test(text)
//   );
// }

// Gemini API call utility
async function callGemini(testCaseInfo: string): Promise<string> {
  const apiKey = process.env.GEMINI_OPENAI_API_KEY!;
  const endpoint =
    "https://generativelanguage.googleapis.com/v1beta/models/gemini-2.0-flash:generateContent";
  const prompt = `
Given the following test case information: ${testCaseInfo}
Generate a detailed test steps in the following format:
### Test Case: <Test Case Title>
**Test Case ID**: <id>
**Test Case Title**: <title>
**Preconditions**: <List any required preconditions for the test>
**Test Data**: <List any required test data>
**Expected Result**: <expected_result>
### Test Steps
<number>. <Step Title>:
- <Step details>
<number>. <Step Title>:
- <Step details>
... (continue for all steps)
### Postconditions
- <List any postconditions>

Do not include any explanations or extra text, only the formatted test case as shown above.
`;

  // Fix: Use POST to Gemini endpoint with correct API key and endpoint
  // Also, ensure GEMINI_API_KEY is set in your environment variables
  if (!apiKey) {
    console.error("GEMINI_API_KEY is not set in environment variables.");
    return "";
  }

  try {
    const res = await fetch(`${endpoint}?key=${apiKey}`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        contents: [{ role: "user", parts: [{ text: prompt }] }],
      }),
    });

    if (!res.ok) {
      // Log error details for debugging
      const errorText = await res.text();
      console.error("Gemini API error:", res.status, errorText);
      return "";
    }

    const data = await res.json();

    try {
      const raw = data?.candidates?.[0]?.content?.parts?.[0]?.text || "";
      return raw;
    } catch {
      return "";
    }
  } catch (err) {
    console.error("Error calling Gemini API:", err);
    return "";
  }
}

export async function POST(req: NextRequest) {
  const { testCaseInfo } = await req.json();

  // Validate test case information format
  // if (!testCaseInfo || typeof testCaseInfo !== "string") {
  //   return NextResponse.json({ testSteps: "" });
  // }

  const testCaseDocument = await callGemini(testCaseInfo);

  // Console log the output for debugging
  // console.log("Generated Test Case Document:", testCaseDocument);

  return NextResponse.json({ testSteps: testCaseDocument });
}
