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
 * PATCH /api/notifications
 * Mark notifications as read using service role (bypasses RLS).
 * Body: { notificationId: string }  — mark one
 *       { userId: string }          — mark all for user
 */
export async function PATCH(request: NextRequest) {
  try {
    if (!supabaseUrl || !supabaseServiceKey) {
      return NextResponse.json({ error: 'Server configuration error' }, { status: 500 })
    }

    const body = await request.json()
    const { notificationId, userId } = body as { notificationId?: string; userId?: string }

    if (!notificationId && !userId) {
      return NextResponse.json({ error: 'notificationId atau userId diperlukan' }, { status: 400 })
    }

    const supabase = getServiceClient()

    let query = supabase.from('notifications').update({ read: true })

    if (notificationId) {
      query = query.eq('id', notificationId)
    } else if (userId) {
      query = query.eq('user_id', userId).eq('read', false)
    }

    const { error } = await query

    if (error) {
      console.error('❌ notifications PATCH error:', error)
      return NextResponse.json({ error: error.message }, { status: 500 })
    }

    return NextResponse.json({ success: true })
  } catch (err) {
    console.error('❌ /api/notifications PATCH error:', err)
    return NextResponse.json({ error: 'Ralat server' }, { status: 500 })
  }
}

/**
 * DELETE /api/notifications
 * Delete a notification using service role (bypasses RLS).
 * Body: { notificationId: string }
 */
export async function DELETE(request: NextRequest) {
  try {
    if (!supabaseUrl || !supabaseServiceKey) {
      return NextResponse.json({ error: 'Server configuration error' }, { status: 500 })
    }

    const body = await request.json()
    const { notificationId } = body as { notificationId?: string }

    if (!notificationId) {
      return NextResponse.json({ error: 'notificationId diperlukan' }, { status: 400 })
    }

    const supabase = getServiceClient()

    const { error } = await supabase
      .from('notifications')
      .delete()
      .eq('id', notificationId)

    if (error) {
      console.error('❌ notifications DELETE error:', error)
      return NextResponse.json({ error: error.message }, { status: 500 })
    }

    return NextResponse.json({ success: true })
  } catch (err) {
    console.error('❌ /api/notifications DELETE error:', err)
    return NextResponse.json({ error: 'Ralat server' }, { status: 500 })
  }
}

/**
 * POST /api/notifications
 * Insert a notification using service role (bypasses RLS).
 * Body: notification object
 */
export async function POST(request: NextRequest) {
  try {
    if (!supabaseUrl || !supabaseServiceKey) {
      return NextResponse.json({ error: 'Server configuration error' }, { status: 500 })
    }

    const body = await request.json()
    const { notification } = body as { notification?: Record<string, unknown> }

    if (!notification || !notification.user_id) {
      return NextResponse.json({ error: 'notification.user_id diperlukan' }, { status: 400 })
    }

    const supabase = getServiceClient()

    const { data, error } = await supabase
      .from('notifications')
      .insert([notification])
      .select()

    if (error) {
      console.error('❌ notifications POST error:', error)
      return NextResponse.json({ error: error.message }, { status: 500 })
    }

    return NextResponse.json({ success: true, data }, { status: 201 })
  } catch (err) {
    console.error('❌ /api/notifications POST error:', err)
    return NextResponse.json({ error: 'Ralat server' }, { status: 500 })
  }
}
