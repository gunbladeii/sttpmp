import { NextRequest, NextResponse } from 'next/server'
import { createClient } from '@supabase/supabase-js'
import { supabaseAdmin } from '@/lib/supabase-admin'

const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL!
const supabaseAnonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!
const supabaseServiceKey = process.env.SUPABASE_SERVICE_ROLE_KEY!

function getServiceClient() {
  return createClient(supabaseUrl, supabaseServiceKey, {
    auth: { autoRefreshToken: false, persistSession: false },
  })
}

async function getAdminUser(req: Request) {
  const authHeader = req.headers.get('Authorization')
  if (!authHeader) return null
  const jwt = authHeader.replace('Bearer ', '')
  const anonClient = createClient(supabaseUrl, supabaseAnonKey)
  const { data, error } = await anonClient.auth.getUser(jwt)
  if (error || !data?.user) return null
  const { data: profile } = await supabaseAdmin
    .from('users')
    .select('id, name, email, role, is_active, is_approved')
    .eq('email', data.user.email!)
    .single()
  if (!profile || !profile.is_active || !profile.is_approved) return null
  if (profile.role !== 'admin') return null
  return profile
}

/**
 * POST /api/admin/broadcast-message
 * Creates a system notification for all users matching the target roles.
 * Body: { title, message, targetRoles: string[] }
 */
export async function POST(req: NextRequest) {
  const admin = await getAdminUser(req)
  if (!admin) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 403 })
  }

  const body = await req.json()
  const { title, message, targetRoles } = body as {
    title: string
    message: string
    targetRoles: string[]
  }

  if (!title?.trim() || !message?.trim()) {
    return NextResponse.json({ error: 'title dan message diperlukan' }, { status: 400 })
  }
  if (!Array.isArray(targetRoles) || targetRoles.length === 0) {
    return NextResponse.json({ error: 'targetRoles diperlukan' }, { status: 400 })
  }

  const supabase = getServiceClient()

  // Fetch all targeted users
  const { data: users, error: usersError } = await supabase
    .from('users')
    .select('id')
    .in('role', targetRoles)
    .eq('is_active', true)
    .eq('is_approved', true)

  if (usersError) {
    return NextResponse.json({ error: usersError.message }, { status: 500 })
  }

  if (!users || users.length === 0) {
    return NextResponse.json({ error: 'Tiada pengguna ditemui untuk peranan yang dipilih' }, { status: 404 })
  }

  const now = new Date().toISOString()
  const notifications = users.map((u) => ({
    user_id: u.id,
    syor_id: null,
    type: 'system',
    title: title.trim(),
    message: message.trim(),
    read: false,
    created_at: now,
  }))

  const { error: insertError } = await supabase.from('notifications').insert(notifications)

  if (insertError) {
    return NextResponse.json({ error: insertError.message }, { status: 500 })
  }

  return NextResponse.json({ success: true, sent: users.length })
}

/**
 * GET /api/admin/broadcast-message
 * Returns history of system notifications sent by admin (distinct by title+message+created_at group).
 */
export async function GET(req: NextRequest) {
  const admin = await getAdminUser(req)
  if (!admin) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 403 })
  }

  const supabase = getServiceClient()

  // Get distinct broadcast messages created by admins (type=system, created_by is not null)
  const { data, error } = await supabase
    .from('notifications')
    .select('id, title, message, created_at')
    .eq('type', 'system')
    .order('created_at', { ascending: false })
    .limit(100)

  if (error) {
    return NextResponse.json({ error: error.message }, { status: 500 })
  }

  // De-duplicate: same title+message+same minute = one broadcast
  const seen = new Set<string>()
  const broadcasts: typeof data = []
  for (const n of data ?? []) {
    const key = `${n.title}||${n.message}||${n.created_at.slice(0, 16)}`
    if (!seen.has(key)) {
      seen.add(key)
      broadcasts.push(n)
    }
  }

  return NextResponse.json(broadcasts)
}

/**
 * DELETE /api/admin/broadcast-message
 * Removes all notifications matching a broadcast (same title + message sent together).
 * Body: { title, message, createdAt }
 */
export async function DELETE(req: NextRequest) {
  const admin = await getAdminUser(req)
  if (!admin) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 403 })
  }

  const body = await req.json()
  const { title, message, createdAt } = body as { title: string; message: string; createdAt: string }

  if (!title || !message || !createdAt) {
    return NextResponse.json({ error: 'title, message, dan createdAt diperlukan' }, { status: 400 })
  }

  const supabase = getServiceClient()

  // Delete all notifications that share same title+message within the same minute
  const minuteStart = createdAt.slice(0, 16) + ':00'
  const minuteEnd = createdAt.slice(0, 16) + ':59'

  const { error } = await supabase
    .from('notifications')
    .delete()
    .eq('type', 'system')
    .eq('title', title)
    .eq('message', message)
    .gte('created_at', minuteStart)
    .lte('created_at', minuteEnd)

  if (error) {
    return NextResponse.json({ error: error.message }, { status: 500 })
  }

  return NextResponse.json({ success: true })
}
