import { NextResponse } from "next/server"

const CONFLUENCE_BASE_URL = process.env.CONFLUENCE_BASE_URL
const CONFLUENCE_EMAIL = process.env.CONFLUENCE_EMAIL
const CONFLUENCE_API_TOKEN = process.env.CONFLUENCE_API_TOKEN

export async function GET(req: Request) {
  try {
    if (!CONFLUENCE_BASE_URL || !CONFLUENCE_EMAIL || !CONFLUENCE_API_TOKEN) {
      throw new Error("Confluence configuration missing")
    }

    const url = new URL(req.url!)
    const spaceKey = url.searchParams.get("spaceKey")

    if (!spaceKey) {
      return NextResponse.json({ success: false, error: "Missing spaceKey parameter" }, { status: 400 })
    }

    const auth = Buffer.from(`${CONFLUENCE_EMAIL}:${CONFLUENCE_API_TOKEN}`).toString("base64")

    // Fetch all pages from the specified space with pagination
    let allPages: any[] = []
    let start = 0
    const limit = 100 // Maximum allowed by Confluence API
    let hasMore = true

    console.log(`Starting to fetch Confluence pages for space: ${spaceKey} with pagination...`)

    while (hasMore) {
      const url = `${CONFLUENCE_BASE_URL}/rest/api/content?spaceKey=${spaceKey}&type=page&expand=body.storage&start=${start}&limit=${limit}`
      console.log(`Fetching pages from: ${url}`)
      
      const pagesResponse = await fetch(url, {
        headers: {
          Authorization: `Basic ${auth}`,
          Accept: "application/json",
        },
      })

      if (!pagesResponse.ok) {
        throw new Error(`Failed to fetch Confluence pages: ${pagesResponse.status} ${pagesResponse.statusText}`)
      }

      const data = await pagesResponse.json()
      const pages = data.results || []
      
      console.log(`Fetched ${pages.length} pages for space ${spaceKey} (start: ${start}, limit: ${limit})`)
      
      allPages = allPages.concat(pages)
      
      // Check if there are more results
      if (pages.length < limit) {
        hasMore = false
      } else {
        start += limit
      }
    }

    console.log(`Total pages fetched for space ${spaceKey}: ${allPages.length}`)

    return NextResponse.json({
      success: true,
      pages: allPages.map((page: any) => ({
        id: page.id,
        title: page.title,
        spaceKey: page.space?.key,
        status: page.status,
        type: page.type,
        url: page._links?.webui,
      })),
    })
  } catch (error) {
    console.error("Error fetching Confluence pages:", error)
    return NextResponse.json({
      success: false,
      error: "Failed to fetch Confluence pages",
      details: error instanceof Error ? error.message : "Unknown error",
    })
  }
} 