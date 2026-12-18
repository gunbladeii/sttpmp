import { NextResponse } from 'next/server'
import { createServerSupabaseClient } from '@/lib/supabase'
import { createClient } from '@supabase/supabase-js'
import * as XLSX from 'xlsx'

const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL!
const supabaseServiceKey = process.env.SUPABASE_SERVICE_ROLE_KEY!

export async function GET(req: Request) {
  try {
    // Get current user via Bearer token from Authorization header
    const authHeader = req.headers.get('Authorization')
    const jwt = authHeader?.replace('Bearer ', '')

    if (!jwt) {
      return NextResponse.json({ success: false, message: 'Tidak dibenarkan' }, { status: 401 })
    }

    const supabase = createServerSupabaseClient()
    const { data: { user }, error: userError } = await supabase.auth.getUser(jwt)

    if (userError || !user) {
      return NextResponse.json({ success: false, message: 'Tidak dibenarkan' }, { status: 401 })
    }

    // Get user profile and role
    const adminClient = createClient(supabaseUrl, supabaseServiceKey, {
      auth: { autoRefreshToken: false, persistSession: false }
    })

    const { data: profile } = await adminClient
      .from('users')
      .select('id, role, name, department_id, jpn_id, sector')
      .eq('id', user.id)
      .single()

    if (!profile) {
      return NextResponse.json({ success: false, message: 'Profil tidak dijumpai' }, { status: 403 })
    }

    const role = profile.role as string

    // Build syor query based on role
    let syorQuery = adminClient
      .from('syor')
      .select(`
        id,
        title,
        description,
        pemeriksaan_type,
        priority,
        created_at,
        response_deadline,
        due_date,
        creator:created_by(id, name, sector, role),
        status_tracking(
          id,
          status,
          comments,
          updated_at,
          department:department_id(id, name),
          jpn:jpn_id(id, name),
          updater:updated_by(id, name, role)
        ),
        documents:syor_documents(
          id,
          file_name,
          file_type,
          uploaded_at,
          uploader:uploaded_by(name),
          department:department_id(name),
          jpn:jpn_id(name)
        )
      `)
      .order('created_at', { ascending: false })

    // Role-based filters
    if (role === 'penyelaras_bahagian' && profile.department_id) {
      syorQuery = syorQuery.eq('assigned_to_department', profile.department_id)
    } else if ((role === 'penyelaras_jpn' || role === 'penyelaras_jnn') && profile.jpn_id) {
      syorQuery = syorQuery.eq('assigned_to_jpn', profile.jpn_id)
    } else if (role === 'peneraju_pemeriksaan') {
      syorQuery = syorQuery.eq('created_by', user.id)
    }
    // admin & pemantau: no filter — all data

    const { data: syorData, error: syorError } = await syorQuery

    if (syorError) throw syorError

    // Build Excel rows
    const rows: any[] = []

    for (const syor of (syorData || [])) {
      const tracking: any[] = syor.status_tracking || []
      const documents: any[] = syor.documents || []

      // Get receivers (distinct bahagian + jpn names from status_tracking)
      const receivers = [...new Set(
        tracking.map((st: any) => st.department?.name || st.jpn?.name).filter(Boolean)
      )].join('; ')

      // Get latest maklum balas (comments from latest status update)
      const latestTracking = [...tracking].sort(
        (a: any, b: any) => new Date(b.updated_at || 0).getTime() - new Date(a.updated_at || 0).getTime()
      )
      const latestWithComment = latestTracking.find((st: any) => st.comments)
      const maklumBalas = latestWithComment?.comments || '-'

      // Latest status update date
      const latestUpdate = latestTracking[0]?.updated_at
        ? new Date(latestTracking[0].updated_at).toLocaleDateString('ms-MY', { day: '2-digit', month: '2-digit', year: 'numeric' })
        : '-'

      // Evidence filenames
      const evidens = documents.map((d: any) => d.file_name).join('; ') || '-'

      // Creator name
      const pencipta = (syor.creator as any)?.name || '-'

      // Pemeriksaan type — human readable
      const pemeriksaanMap: Record<string, string> = {
        mata_pelajaran: 'Mata Pelajaran',
        keciciran_murid: 'Keciciran Murid',
        infrastruktur: 'Infrastruktur',
        kualiti_guru: 'Kualiti Guru',
        kurikulum: 'Kurikulum'
      }

      // Status Tindakan — latest status from tracking
      const statusMap: Record<string, string> = {
        pending: 'Belum Diambil Tindakan',
        in_progress: 'Dalam Tindakan',
        completed: 'Selesai'
      }
      const latestStatus = latestTracking[0]?.status
      const statusTindakan = statusMap[latestStatus] || latestStatus || '-'

      rows.push({
        'Nama Pemeriksaan': pemeriksaanMap[syor.pemeriksaan_type] || syor.pemeriksaan_type,
        'Pencipta Perakuan Menteri': pencipta,
        'Penerima Perakuan Menteri': receivers || '-',
        'Perakuan Menteri': syor.title,
        'Penerangan Perakuan Menteri': syor.description,
        'Maklum Balas Perakuan Menteri': maklumBalas,
        'Tarikh Respon': latestUpdate,
        'Tarikh Tamat Respon': syor.response_deadline
          ? new Date(syor.response_deadline).toLocaleDateString('ms-MY', { day: '2-digit', month: '2-digit', year: 'numeric' })
          : '-',
        'Evidens': evidens,
        'Status Tindakan': statusTindakan
      })
    }

    // Build XLSX workbook
    const wb = XLSX.utils.book_new()
    const ws = XLSX.utils.json_to_sheet(rows)

    // Set column widths
    ws['!cols'] = [
      { wch: 22 }, // Nama Pemeriksaan
      { wch: 28 }, // Pencipta
      { wch: 35 }, // Penerima
      { wch: 55 }, // Perakuan Menteri
      { wch: 60 }, // Penerangan
      { wch: 45 }, // Maklum Balas
      { wch: 16 }, // Tarikh Respon
      { wch: 18 }, // Tarikh Tamat
      { wch: 40 }, // Evidens
      { wch: 24 }, // Status Tindakan
    ]

    XLSX.utils.book_append_sheet(wb, ws, 'Laporan Syor')

    const buf = XLSX.write(wb, { type: 'buffer', bookType: 'xlsx' })

    const dateStr = new Date().toISOString().slice(0, 10)
    const filename = `Laporan_Syor_${dateStr}.xlsx`

    return new NextResponse(buf, {
      status: 200,
      headers: {
        'Content-Type': 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
        'Content-Disposition': `attachment; filename="${filename}"`,
        'Content-Length': buf.length.toString()
      }
    })

  } catch (error) {
    console.error('Excel export error:', error)
    return NextResponse.json({ success: false, message: 'Ralat menjana Excel' }, { status: 500 })
  }
}
