import { NextResponse } from 'next/server';
import { processAndEmbedConfluenceSpace } from '@/lib/rag/confluence';
import { getAllPagesInSpace } from '@/lib/rag/confluence';

export async function POST(request: Request) {
  const { spaceKey } = await request.json();

  if (!spaceKey || typeof spaceKey !== 'string') {
    return NextResponse.json({ error: 'spaceKey is required' }, { status: 400 });
  }

  // Optional: Add authentication here to protect this endpoint
  // For example, check for a secret key in the request headers

  try {
    console.log(`Ingestion API called for space: ${spaceKey}`);
    // This process can be long-running. For production, you would trigger this
    // via a webhook, a cron job, or a background worker, not a direct API call.
    await processAndEmbedConfluenceSpace(spaceKey);

    return NextResponse.json({
      success: true,
      message: `Successfully started ingestion for Confluence space: ${spaceKey}`,
    });
  } catch (error) {
    console.error('Ingestion failed:', error);
    const errorMessage = error instanceof Error ? error.message : 'An unknown error occurred';
    return NextResponse.json({ error: 'Ingestion failed', details: errorMessage }, { status: 500 });
  }
}

export async function GET(request: Request) {
  const { searchParams } = new URL(request.url!);
  const spaceKey = searchParams.get('spaceKey');
  const pageTitle = searchParams.get('pageTitle');
  const keyword = searchParams.get('keyword');
  if (!spaceKey || typeof spaceKey !== 'string') {
    return NextResponse.json({ error: 'spaceKey is required' }, { status: 400 });
  }
  try {
    const pages = await getAllPagesInSpace(spaceKey);
    if (keyword) {
      const lowerKeyword = keyword.toLowerCase();
      const matches = pages.filter((p: any) =>
        p.title.toLowerCase().includes(lowerKeyword) ||
        (p.body?.view?.value && p.body.view.value.toLowerCase().includes(lowerKeyword))
      );
      const result = matches.map((page: any) => ({
        id: page.id,
        title: page.title,
        url: `${process.env.CONFLUENCE_BASE_URL}${page._links.webui}`,
        snippet: page.body?.view?.value
          ? page.body.view.value.replace(/<[^>]+>/g, '').slice(0, 200) + '...'
          : '',
      }));
      return NextResponse.json({ success: true, pages: result });
    }
    if (pageTitle) {
      const page = pages.find((p: any) => p.title.toLowerCase() === pageTitle.toLowerCase());
      if (!page) {
        return NextResponse.json({ error: 'Page not found' }, { status: 404 });
      }
      return NextResponse.json({
        success: true,
        page: {
          id: page.id,
          title: page.title,
          url: `${process.env.CONFLUENCE_BASE_URL}${page._links.webui}`,
          body: page.body?.view?.value || '',
        },
      });
    } else {
      const result = pages.map((page: any) => ({
        id: page.id,
        title: page.title,
        url: `${process.env.CONFLUENCE_BASE_URL}${page._links.webui}`,
      }));
      return NextResponse.json({ success: true, pages: result });
    }
  } catch (error) {
    console.error('Error fetching Confluence pages:', error);
    const errorMessage = error instanceof Error ? error.message : 'An unknown error occurred';
    return NextResponse.json({ error: 'Failed to fetch pages', details: errorMessage }, { status: 500 });
  }
} 