import { NextRequest, NextResponse } from 'next/server';
import { processAndEmbedJiraProject, getAllJiraProjects } from '@/lib/rag/jira';

export async function POST(request: NextRequest) {
  try {
    const { projectKey } = await request.json();

    if (!projectKey) {
      return NextResponse.json(
        { error: 'Project key is required' },
        { status: 400 }
      );
    }

    console.log(`Jira ingestion API called for project: ${projectKey}`);

    // Process and embed the Jira project
    await processAndEmbedJiraProject(projectKey);

    return NextResponse.json({
      success: true,
      message: `Successfully ingested Jira project: ${projectKey}`,
    });
  } catch (error) {
    console.error('Error in Jira ingestion:', error);
    return NextResponse.json(
      { error: 'Failed to ingest Jira project' },
      { status: 500 }
    );
  }
}

export async function GET() {
  try {
    // Get all available Jira projects
    const projects = await getAllJiraProjects();
    
    return NextResponse.json({
      success: true,
      projects: projects.map((project: any) => ({
        key: project.key,
        name: project.name,
        id: project.id,
      })),
    });
  } catch (error) {
    console.error('Error fetching Jira projects:', error);
    return NextResponse.json(
      { error: 'Failed to fetch Jira projects' },
      { status: 500 }
    );
  }
} 