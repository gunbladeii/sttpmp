import { NextRequest, NextResponse } from 'next/server'
import { supabaseAdmin } from '@/lib/supabase-admin'

export async function GET(request: NextRequest) {
  try {
    // Get user email from headers (sent by client)
    const userEmail = request.headers.get('x-user-email')
    
    if (!userEmail) {
      return NextResponse.json({ error: 'Unauthorized - No user email' }, { status: 401 })
    }

    // Verify user is admin
    const { data: userData, error: roleError } = await supabaseAdmin
      .from('users')
      .select('role, is_active, is_approved')
      .eq('email', userEmail)
      .single()

    if (roleError || !userData || userData.role !== 'admin' || !userData.is_active || !userData.is_approved) {
      return NextResponse.json({ error: 'Admin access required' }, { status: 403 })
    }

    // Fetch pending registrations using admin client
    const { data: registrations, error: regError } = await supabaseAdmin
      .from('users')
      .select(`
        id, email, name, created_at, requested_role, department_id, jpn_id,
        department:department_id(name, code),
        jpn:jpn_id(name, state)
      `)
      .eq('is_approved', false)
      .order('created_at', { ascending: true })

    if (regError) {
      console.error('Error fetching registrations:', regError)
      return NextResponse.json({ error: 'Gagal memuatkan senarai pendaftaran' }, { status: 500 })
    }

    const formattedRegistrations = (registrations || []).map((reg: any) => ({
      id: reg.id,
      email: reg.email,
      name: reg.name,
      requested_role: reg.requested_role || null,
      department_name: reg.department?.name || null,
      department_id: reg.department_id || null,
      jpn_name: reg.jpn ? `${reg.jpn.name}${reg.jpn.state ? ` (${reg.jpn.state})` : ''}` : null,
      jpn_id: reg.jpn_id || null,
      requested_at: reg.created_at,
      days_waiting: Math.floor((Date.now() - new Date(reg.created_at).getTime()) / (1000 * 60 * 60 * 24))
    }))

    return NextResponse.json(formattedRegistrations)
    
  } catch (error) {
    console.error('API error:', error)
    return NextResponse.json({ error: 'Internal server error' }, { status: 500 })
  }
}