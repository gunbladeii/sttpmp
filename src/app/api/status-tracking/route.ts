import { NextRequest, NextResponse } from 'next/server'
import { createClient } from '@supabase/supabase-js'
import '@/lib/ssl-fix'

const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL!
const supabaseServiceKey = process.env.SUPABASE_SERVICE_ROLE_KEY!

/**
 * POST /api/status-tracking
 * Insert one or more status_tracking records using service role (bypasses RLS).
 * This is necessary because the app uses custom authentication — auth.uid() is
 * NULL for RLS purposes, so direct client inserts are blocked.
 */
export async function POST(request: NextRequest) {
  try {
    if (!supabaseUrl || !supabaseServiceKey) {
      console.error('❌ Missing Supabase credentials')
      return NextResponse.json({ error: 'Server configuration error' }, { status: 500 })
    }

    const body = await request.json()
    const { records } = body as { records: unknown[] }

    if (!Array.isArray(records) || records.length === 0) {
      return NextResponse.json({ error: 'records array diperlukan' }, { status: 400 })
    }

    // Validate each record has required syor_id
    for (const rec of records) {
      if (!rec || typeof rec !== 'object' || !(rec as Record<string, unknown>).syor_id) {
        return NextResponse.json({ error: 'Setiap rekod mesti ada syor_id' }, { status: 400 })
      }
    }

    // Use service role to bypass RLS
    const supabase = createClient(supabaseUrl, supabaseServiceKey, {
      auth: { autoRefreshToken: false, persistSession: false },
    })

    const { data, error } = await supabase
      .from('status_tracking')
      .insert(records)
      .select()

    if (error) {
      console.error('❌ status_tracking insert error:', error)
      return NextResponse.json({ error: error.message }, { status: 500 })
    }

    return NextResponse.json({ success: true, data }, { status: 201 })
  } catch (err) {
    console.error('❌ /api/status-tracking POST error:', err)
    return NextResponse.json({ error: 'Ralat server' }, { status: 500 })
  }
}
