import { NextResponse } from "next/server"

const CONFLUENCE_BASE_URL = process.env.CONFLUENCE_BASE_URL
const CONFLUENCE_EMAIL = process.env.CONFLUENCE_EMAIL
const CONFLUENCE_API_TOKEN = process.env.CONFLUENCE_API_TOKEN

function looksLikeSpaceKey(query: string) {
  // Heuristic: 2-20 alphanum/underscore, all caps or mixed
  return /^[A-Za-z0-9_\-]{2,20}$/.test(query)
}

export async function GET(request: Request) {
  try {
    if (!CONFLUENCE_BASE_URL || !CONFLUENCE_EMAIL || !CONFLUENCE_API_TOKEN) {
      throw new Error("Confluence configuration missing")
    }

    const { searchParams } = new URL(request.url)
    const search = (searchParams.get('search') || '').trim()
    const limit = parseInt(searchParams.get('limit') || '20')
    const fetchLimit = 200 // How many spaces to fetch for filtering

    const auth = Buffer.from(`${CONFLUENCE_EMAIL}:${CONFLUENCE_API_TOKEN}`).toString("base64")

    let filteredSpaces: any[] = []
    let seenKeys = new Set<string>()

    if (search) {
      // 1. Fetch first 200 spaces and filter by name/key
      const url = `${CONFLUENCE_BASE_URL}/rest/api/space?limit=${fetchLimit}`
      const res = await fetch(url, {
        headers: {
          Authorization: `Basic ${auth}`,
          Accept: "application/json",
        },
      })
      if (!res.ok) {
        throw new Error(`Failed to fetch Confluence spaces: ${res.status} ${res.statusText}`)
      }
      const data = await res.json()
      const allSpaces = data.results || []
      const query = search.toLowerCase()
      filteredSpaces = allSpaces.filter((space: any) =>
        (space.name && space.name.toLowerCase().includes(query)) ||
        (space.key && space.key.toLowerCase().includes(query))
      )
      filteredSpaces.forEach(s => seenKeys.add(s.key))

      // 2. If query looks like a key, try direct lookup
      if (looksLikeSpaceKey(search)) {
        const keyUrl = `${CONFLUENCE_BASE_URL}/rest/api/space/${encodeURIComponent(search)}`
        const keyRes = await fetch(keyUrl, {
          headers: {
            Authorization: `Basic ${auth}`,
            Accept: "application/json",
          },
        })
        if (keyRes.ok) {
          const keyData = await keyRes.json()
          if (keyData && keyData.key && !seenKeys.has(keyData.key)) {
            filteredSpaces.unshift(keyData)
            seenKeys.add(keyData.key)
          }
        }
      }
      // 3. Limit results
      filteredSpaces = filteredSpaces.slice(0, limit)
      return NextResponse.json({
        success: true,
        spaces: filteredSpaces.map((space: any) => ({
          key: space.key,
          name: space.name,
          id: space.id,
          type: space.type,
        })),
        total: filteredSpaces.length,
      })
    }

    // If no search, return empty
    return NextResponse.json({
      success: true,
      spaces: [],
      total: 0,
    })
  } catch (error) {
    console.error("Error fetching Confluence spaces:", error)
    return NextResponse.json({
      success: false,
      error: "Failed to fetch Confluence spaces",
      details: error instanceof Error ? error.message : "Unknown error",
      spaces: [],
    })
  }
} 