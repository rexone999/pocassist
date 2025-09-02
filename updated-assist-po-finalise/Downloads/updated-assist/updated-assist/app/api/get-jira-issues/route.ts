import { NextResponse } from "next/server";

const JIRA_BASE_URL = process.env.JIRA_BASE_URL;
const JIRA_EMAIL = process.env.JIRA_EMAIL;
const JIRA_API_TOKEN = process.env.JIRA_API_TOKEN;
export async function GET(req: Request) {
  console.log(JIRA_BASE_URL, JIRA_EMAIL, JIRA_API_TOKEN);
  try {
    if (!JIRA_BASE_URL || !JIRA_EMAIL || !JIRA_API_TOKEN) {
      throw new Error("Jira configuration missing");
    }

    const url = new URL(req.url!);
    const projectKey = url.searchParams.get("projectKey");
    const ticketId = url.searchParams.get("ticketId");
    const auth = Buffer.from(`${JIRA_EMAIL}:${JIRA_API_TOKEN}`).toString(
      "base64"
    );

    const status = url.searchParams.get("status");
    const assignee = url.searchParams.get("assignee");
    const summary = url.searchParams.get("summary");

    if (ticketId) {
      // Fetch a specific ticket by key
      const issueResponse = await fetch(
        `${JIRA_BASE_URL}/rest/api/3/issue/${ticketId}`,
        {
          headers: {
            Authorization: `Basic ${auth}`,
            Accept: "application/json",
          },
        }
      );
      if (!issueResponse.ok) {
        throw new Error("Failed to fetch ticket");
      }
      const issue = await issueResponse.json();
      // Return all fields as-is
      return NextResponse.json({ success: true, ticket: issue });
    }

    if (!projectKey) {
      return NextResponse.json(
        { success: false, error: "Missing projectKey parameter" },
        { status: 400 }
      );
    }

    // Build JQL for advanced queries
    let jql = `project=${projectKey}`;
    if (status) jql += ` AND status=\"${status}\"`;
    if (assignee) jql += ` AND assignee=\"${assignee}\"`;
    if (summary) jql += ` AND summary~\"${summary}\"`;

    // Fetch issues for the given project and filters
    const issuesResponse = await fetch(
      `${JIRA_BASE_URL}/rest/api/3/search?jql=${encodeURIComponent(
        jql
      )}&maxResults=50`,
      {
        headers: {
          Authorization: `Basic ${auth}`,
          Accept: "application/json",
        },
      }
    );

    if (!issuesResponse.ok) {
      throw new Error("Failed to fetch issues");
    }

    const data = await issuesResponse.json();
    // Return all issues as-is (raw Jira issues)
    return NextResponse.json({ success: true, issues: data.issues });
  } catch (error) {
    console.error("Error fetching Jira issues:", error);
    return NextResponse.json({
      success: false,
      error: "Failed to fetch issues",
      details: error instanceof Error ? error.message : "Unknown error",
    });
  }
}
