import { NextRequest, NextResponse } from 'next/server'
import { createClient } from '@supabase/supabase-js'
import '@/lib/ssl-fix'

const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL!
const supabaseServiceKey = process.env.SUPABASE_SERVICE_ROLE_KEY!

function getServiceClient() {
  return createClient(supabaseUrl, supabaseServiceKey, {
    auth: { autoRefreshToken: false, persistSession: false },
  })
}

/**
 * POST /api/syor
 * Create a new syor record using service role (bypasses RLS).
 */
export async function POST(request: NextRequest) {
  try {
    if (!supabaseUrl || !supabaseServiceKey) {
      return NextResponse.json({ error: 'Server configuration error' }, { status: 500 })
    }

    const body = await request.json()
    const { syor } = body as { syor?: Record<string, unknown> }

    if (!syor || !syor.title || !syor.created_by) {
      return NextResponse.json({ error: 'syor.title dan syor.created_by diperlukan' }, { status: 400 })
    }

    const supabase = getServiceClient()

    const { data, error } = await supabase
      .from('syor')
      .insert([syor])
      .select()
      .single()

    if (error) {
      console.error('❌ syor POST error:', error)
      return NextResponse.json({ error: error.message }, { status: 500 })
    }

    return NextResponse.json({ success: true, data }, { status: 201 })
  } catch (err) {
    console.error('❌ /api/syor POST error:', err)
    return NextResponse.json({ error: 'Ralat server' }, { status: 500 })
  }
}
