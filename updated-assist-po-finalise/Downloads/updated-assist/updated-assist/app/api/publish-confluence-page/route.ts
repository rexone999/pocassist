import { NextResponse } from 'next/server';

const CONFLUENCE_BASE_URL = process.env.CONFLUENCE_BASE_URL;
const CONFLUENCE_EMAIL = process.env.CONFLUENCE_EMAIL;
const CONFLUENCE_API_TOKEN = process.env.CONFLUENCE_API_TOKEN;

function getConfluenceAuth() {
  if (!CONFLUENCE_EMAIL || !CONFLUENCE_API_TOKEN) {
    throw new Error('Confluence credentials are not set');
  }
  return 'Basic ' + Buffer.from(`${CONFLUENCE_EMAIL}:${CONFLUENCE_API_TOKEN}`).toString('base64');
}

export async function POST(request: Request) {
  try {
    const { spaceKey, title, content, parentPageId } = await request.json();
    if (!spaceKey || !title || !content) {
      return NextResponse.json({ error: 'spaceKey, title, and content are required' }, { status: 400 });
    }
    // 1. Check if page exists
    const searchUrl = `${CONFLUENCE_BASE_URL}/rest/api/content?spaceKey=${spaceKey}&title=${encodeURIComponent(title)}`;
    const searchRes = await fetch(searchUrl, {
      headers: {
        Authorization: getConfluenceAuth(),
        'Content-Type': 'application/json',
      },
    });
    const searchData = await searchRes.json();
    let pageId = null;
    let version = 1;
    if (searchData.results && searchData.results.length > 0) {
      pageId = searchData.results[0].id;
      version = searchData.results[0].version?.number + 1 || 2;
    }
    // 2. Prepare body
    const body = {
      type: 'page',
      title,
      space: { key: spaceKey },
      body: {
        storage: {
          value: content,
          representation: 'storage',
        },
      },
      ...(parentPageId ? { ancestors: [{ id: parentPageId }] } : {}),
      ...(pageId ? { version: { number: version } } : {}),
    };
    // 3. Create or update
    let url = `${CONFLUENCE_BASE_URL}/rest/api/content`;
    let method = 'POST';
    if (pageId) {
      url = `${url}/${pageId}`;
      method = 'PUT';
    }
    const res = await fetch(url, {
      method,
      headers: {
        Authorization: getConfluenceAuth(),
        'Content-Type': 'application/json',
      },
      body: JSON.stringify(body),
    });
    if (!res.ok) {
      const err = await res.text();
      return NextResponse.json({ error: 'Failed to publish to Confluence', details: err }, { status: 500 });
    }
    const data = await res.json();
    const pageUrl = `${CONFLUENCE_BASE_URL}${data._links.webui}`;
    return NextResponse.json({ success: true, url: pageUrl, id: data.id });
  } catch (error) {
    return NextResponse.json({ error: error instanceof Error ? error.message : String(error) }, { status: 500 });
  }
}

export async function GET(request: Request) {
  try {
    const { searchParams } = new URL(request.url!);
    const spaceKey = searchParams.get('spaceKey');
    if (!spaceKey) {
      return NextResponse.json({ error: 'spaceKey is required' }, { status: 400 });
    }
    const url = `${CONFLUENCE_BASE_URL}/rest/api/content?spaceKey=${spaceKey}&limit=1000`;
    const res = await fetch(url, {
      headers: {
        Authorization: getConfluenceAuth(),
        'Content-Type': 'application/json',
      },
    });
    if (!res.ok) {
      const err = await res.text();
      return NextResponse.json({ error: 'Failed to fetch pages', details: err }, { status: 500 });
    }
    const data = await res.json();
    const pages = (data.results || []).map((p: any) => ({ id: p.id, title: p.title }));
    return NextResponse.json({ success: true, pages });
  } catch (error) {
    return NextResponse.json({ error: error instanceof Error ? error.message : String(error) }, { status: 500 });
  }
} 