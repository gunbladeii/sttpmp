import { NextResponse } from 'next/server'

const MOE_API_BASE = 'https://enazir.moe.gov.my/APIcall.php'
const TIMEOUT_MS = 10000

async function fetchWithTimeout(url: string, timeoutMs: number): Promise<Response> {
  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(), timeoutMs)
  try {
    const res = await fetch(url, { signal: controller.signal })
    return res
  } finally {
    clearTimeout(timer)
  }
}

export async function GET(request: Request) {
  const { searchParams } = new URL(request.url)
  const endpoint = searchParams.get('endpoint')

  const allowedEndpoints: Record<string, string> = {
    tknamapemeriksaan: `${MOE_API_BASE}/tknamapemeriksaan`,
    tkjenispemeriksaan: `${MOE_API_BASE}/tkjenispemeriksaan`,
  }

  if (!endpoint || !allowedEndpoints[endpoint]) {
    return NextResponse.json({ error: 'Invalid endpoint' }, { status: 400 })
  }

  try {
    const response = await fetchWithTimeout(allowedEndpoints[endpoint], TIMEOUT_MS)

    if (!response.ok) {
      return NextResponse.json(
        { error: `MOE API returned status ${response.status}` },
        { status: 502 }
      )
    }

    const text = await response.text()

    // MOE APIcall.php sometimes prepends PHP warnings (HTML) before the JSON.
    // Find the actual start of JSON by locating the first '[' or '{'.
    const jsonStart = Math.min(
      text.indexOf('[') === -1 ? Infinity : text.indexOf('['),
      text.indexOf('{') === -1 ? Infinity : text.indexOf('{')
    )

    if (jsonStart === Infinity) {
      console.error('MOE API returned no JSON. Response:', text.substring(0, 300))
      return NextResponse.json(
        { error: 'MOE API tidak memulangkan data JSON. API mungkin dalam penyelenggaraan.' },
        { status: 502 }
      )
    }

    const jsonText = text.substring(jsonStart)
    let data: unknown
    try {
      data = JSON.parse(jsonText)
    } catch {
      console.error('MOE API JSON parse failed. Raw text:', text.substring(0, 300))
      return NextResponse.json(
        { error: 'Gagal parse data dari API MOE.' },
        { status: 502 }
      )
    }

    return NextResponse.json(data, {
      headers: {
        'Cache-Control': 'public, s-maxage=300, stale-while-revalidate=600',
      },
    })
  } catch (error: unknown) {
    if (error instanceof Error && error.name === 'AbortError') {
      return NextResponse.json(
        { error: 'MOE API request timed out' },
        { status: 504 }
      )
    }
    console.error('Error proxying MOE API request:', error)
    return NextResponse.json(
      { error: 'Gagal menghubungi API MOE' },
      { status: 502 }
    )
  }
}
