import { type NextRequest, NextResponse } from "next/server";

// Helper: Extract JIRA issue key from link
function extractJiraIssueKey(link: string): string | null {
  const match = link.match(/\/browse\/([A-Z][A-Z0-9]+-\d+)/i);
  return match ? match[1] : null;
}

// Fetch JIRA issue details using JIRA REST API
async function fetchJiraIssue(issueKey: string): Promise<any> {
  const jiraBaseUrl = process.env.JIRACS_BASE_URL!;
  const jiraEmail = process.env.JIRACS_EMAIL!;
  const jiraApiToken = process.env.JIRACS_API_TOKEN!;
  const url = `${jiraBaseUrl}/rest/api/3/issue/${issueKey}`;

  const res = await fetch(url, {
    headers: {
      Authorization:
        "Basic " +
        Buffer.from(`${jiraEmail}:${jiraApiToken}`).toString("base64"),
      Accept: "application/json",
    },
  });

  if (!res.ok) return null;
  return await res.json();
}

export async function POST(req: NextRequest) {
  const { jiraLink } = await req.json();

  if (!jiraLink || typeof jiraLink !== "string") {
    return NextResponse.json({ testCases: [] });
  }

  const issueKey = extractJiraIssueKey(jiraLink);
  if (!issueKey) {
    return NextResponse.json({ testCases: [] });
  }

  // Fetch user story from JIRA
  const jiraData = await fetchJiraIssue(issueKey);
  if (!jiraData || !jiraData.fields) {
    return NextResponse.json({ testCases: [] });
  }

  // Extract user story description (customize as per your JIRA fields)
  const userStory =
    jiraData.fields.description?.content
      ?.map((c: any) => c.content?.map((cc: any) => cc.text).join(" "))
      .join("\n") ||
    jiraData.fields.description ||
    jiraData.fields.summary ||
    jiraData.fields.customfield_userStory ||
    "";

  if (!userStory || typeof userStory !== "string") {
    return NextResponse.json({ testCases: [] });
  }

  // Call generate-test-cases API
  const baseUrl = process.env.NEXT_PUBLIC_BASE_URL || "http://localhost:3000";
  const response = await fetch(`${baseUrl}/api/generate-test-cases`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ userStory }),
  });

  if (!response.ok) {
    return NextResponse.json({ testCases: [] });
  }

  const data = await response.json();
  return NextResponse.json({ testCases: data.testCases || [] });
}
