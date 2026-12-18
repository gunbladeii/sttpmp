'use client'

import { useEffect, useState, useRef } from 'react'
import Link from 'next/link'
import * as XLSX from 'xlsx'
import { supabase } from '@/lib/supabase'
import { useAuth } from '@/hooks/useAuthSimple'
import { useSyorRealtime } from '@/hooks/useSyorRealtime'
import DashboardHeader from '@/components/DashboardHeader'
import RichTextRenderer from '@/components/RichTextRenderer'
import type { Syor } from '@/types'
import { getStatusColor, formatDate, getStatusText, capitalizeWords } from '@/lib/utils'

// Compute overall status requiring ALL entities to be selesai (admin/peneraju view)
function getSyorOverallStatus(statusTracking: any[]): 'belum_selesai' | 'dalam_tindakan' | 'selesai' {
  if (!Array.isArray(statusTracking) || statusTracking.length === 0) return 'belum_selesai'
  const sorted = [...statusTracking].sort(
    (a, b) => new Date(b?.updated_at || 0).getTime() - new Date(a?.updated_at || 0).getTime()
  )
  const seen = new Set<string>()
  const latest: any[] = []
  for (const st of sorted) {
    const key = st.assigned_jpn?.id
      ? `jpn-${st.assigned_jpn.id}`
      : st.assigned_department?.id
      ? `dept-${st.assigned_department.id}`
      : null
    if (key && !seen.has(key)) { seen.add(key); latest.push(st) }
  }
  if (latest.length === 0) return 'belum_selesai'
  if (latest.every(s => s.status === 'selesai')) return 'selesai'
  if (latest.some(s => s.status === 'dalam_tindakan' || s.status === 'selesai')) return 'dalam_tindakan'
  return 'belum_selesai'
}

// Compute status scoped to the current user's role/zone
function getSyorStatusForUser(
  statusTracking: any[], role: string,
  deptId?: string | null, jpnId?: string | null, jpnIds?: string[] | null
): 'belum_selesai' | 'dalam_tindakan' | 'selesai' {
  if (!Array.isArray(statusTracking) || statusTracking.length === 0) return 'belum_selesai'
  if (role === 'admin' || role === 'peneraju_pemeriksaan') return getSyorOverallStatus(statusTracking)
  const entries = statusTracking.filter(st => {
    if (role === 'penyelaras_bahagian' && deptId) return st.assigned_department?.id === deptId
    if ((role === 'penyelaras_jpn' || role === 'penyelaras_jnn') && jpnId) {
      const ids = (jpnIds && jpnIds.length > 0) ? jpnIds : [jpnId]
      return ids.includes(st.assigned_jpn?.id)
    }
    return true
  })
  if (entries.length === 0) return 'belum_selesai'

  // JNN with multiple JPNs in zone: all zone JPNs must be selesai for overall selesai
  // Fixes: WP KL=selesai + WP Putrajaya=belum_selesai must NOT show as selesai
  if (role === 'penyelaras_jnn' && jpnIds && jpnIds.length > 1) {
    const sorted = [...entries].sort((a, b) => new Date(b?.updated_at || 0).getTime() - new Date(a?.updated_at || 0).getTime())
    const seen = new Set<string>()
    const latestPerJpn: any[] = []
    for (const st of sorted) {
      const key = st.assigned_jpn?.id ? `jpn-${st.assigned_jpn.id}` : null
      if (key && !seen.has(key)) { seen.add(key); latestPerJpn.push(st) }
    }
    if (latestPerJpn.length === 0) return 'belum_selesai'
    if (latestPerJpn.every(s => s.status === 'selesai')) return 'selesai'
    if (latestPerJpn.some(s => s.status === 'dalam_tindakan' || s.status === 'selesai')) return 'dalam_tindakan'
    return 'belum_selesai'
  }

  const sorted = [...entries].sort((a, b) => new Date(b?.updated_at || 0).getTime() - new Date(a?.updated_at || 0).getTime())
  return sorted[0]?.status || 'belum_selesai'
}

export default function SyorList() {
  const { user, loading: authLoading } = useAuth()
  const [syor, setSyor] = useState<any[]>([])
  const [userDetails, setUserDetails] = useState<any | null>(null) // Store user with department/JPN details
  const [jnnZoneJpnIds, setJnnZoneJpnIds] = useState<string[]>([]) // All JPN IDs in JNN user's zone
  const jnnZoneJpnIdsRef = useRef<string[]>([]) // Ref version — always up-to-date, avoids render race condition
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [filter, setFilter] = useState<'all' | 'belum_selesai' | 'dalam_tindakan' | 'selesai' | 'hampir_tamat'>('all')
  const [searchTitle, setSearchTitle] = useState('')
  const [searchSektor, setSearchSektor] = useState('')
  const [searchTugasan, setSearchTugasan] = useState('')
  const [currentPage, setCurrentPage] = useState(1)
  const PAGE_SIZE = 10

  // Check authentication only after auth loading is complete
  useEffect(() => {
    if (!authLoading && !user) {
      window.location.href = '/login'
    }
  }, [user, authLoading])

  // Fetch syor data - extracted as separate function for reuse
  const fetchSyor = async () => {
    try {
      setLoading(true)
      setError(null)

      // First, fetch user details with department/JPN information
      if (user?.id) {
        const { data: userWithDetails, error: userError } = await supabase
          .from('users')
          .select(`
            *,
            department:department_id(id, name, code, sector),
            jpn:jpn_id(id, name, state)
          `)
          .eq('id', user.id)
          .single()

        if (userError) {
          console.error('Error fetching user details:', userError)
        } else {
          setUserDetails(userWithDetails)
        }
      }

      // Build query based on user's role
      let query = supabase
        .from('syor')
        .select(`
          *,
          creator:created_by(name, sector),
          department:assigned_to_department(name, code, sector),
          jpn:assigned_to_jpn(name, state),
          status_tracking(
            id,
            status,
            weight,
            comments,
            updated_at,
            assigned_department:department_id(id, name, code),
            assigned_jpn:jpn_id(id, name, state),
            updater:updated_by(name)
          )
        `)

      // Apply role-based filtering
      if (user?.role === 'penyelaras_bahagian' && user?.department_id) {
        // Penyelaras Bahagian: only see syor assigned to their department
        // Filter via status_tracking.department_id
        const { data: syorIds } = await supabase
          .from('status_tracking')
          .select('syor_id')
          .eq('department_id', user.department_id)
        
        if (syorIds && syorIds.length > 0) {
          const ids = syorIds.map(s => s.syor_id)
          query = query.in('id', ids)
        } else {
          // No assignments - return empty array instead of querying
          setSyor([])
          setLoading(false)
          return
        }
      } else if ((user?.role === 'penyelaras_jpn' || user?.role === 'penyelaras_jnn') && user?.jpn_id) {
        // Penyelaras JPN: only see syor assigned to their JPN
        // Penyelaras JNN: see syor for ALL JPNs in their JNN zone
        //   (JNN Sabah → JPN Sabah + JPN W.P Labuan;
        //    JNN W.P KL → JPN W.P Kuala Lumpur + JPN W.P Putrajaya)
        let jpnIdsToFilter = [user.jpn_id]
        if (user?.role === 'penyelaras_jnn') {
          const { data: userJpn } = await supabase.from('jpn').select('jnn_zone').eq('id', user.jpn_id).single()
          if (userJpn?.jnn_zone) {
            const { data: zoneJpns } = await supabase.from('jpn').select('id').eq('jnn_zone', userJpn.jnn_zone)
            jpnIdsToFilter = zoneJpns?.map((j: any) => j.id) || [user.jpn_id]
            jnnZoneJpnIdsRef.current = jpnIdsToFilter // set ref immediately (no batch delay)
            setJnnZoneJpnIds(jpnIdsToFilter)
          }
        }
        // Filter via status_tracking.jpn_id
        const { data: syorIds } = await supabase
          .from('status_tracking')
          .select('syor_id')
          .in('jpn_id', jpnIdsToFilter)
        
        if (syorIds && syorIds.length > 0) {
          const ids = syorIds.map(s => s.syor_id)
          query = query.in('id', ids)
        } else {
          // No assignments - return empty array instead of querying
          setSyor([])
          setLoading(false)
          return
        }
      } else if (user?.role === 'peneraju_pemeriksaan' && user?.sector) {
        // Peneraju Pemeriksaan: see syor created by users in their sector
        // Filter by created_by users who have the same sector
        
        // Get users in their sector (both peneraju and other roles)
        const { data: usersInSector } = await supabase
          .from('users')
          .select('id')
          .eq('sector', user.sector)
        
        if (usersInSector && usersInSector.length > 0) {
          const userIds = usersInSector.map(u => u.id)
          // Show syor created by users in their sector
          query = query.in('created_by', userIds)
        } else {
          // No users in sector - return empty array instead of querying
          setSyor([])
          setLoading(false)
          return
        }
      }
      // Admin and pemantau can see all syor (no filter)

      const { data, error: fetchError } = await query.order('created_at', { ascending: false })

      if (fetchError) throw fetchError

      setSyor(data || [])
    } catch (err) {
      console.error('Error fetching syor:', err)
      setError(err instanceof Error ? err.message : 'Unknown error occurred')
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => {
    if (user) {
      fetchSyor()
    }
  }, [user])

  // 🔴 REALTIME SUBSCRIPTION - Auto update when syor changes
  useSyorRealtime({
    onInsert: (payload) => {
      console.log('🆕 Syor baru dicipta:', payload.new)
      // Refresh syor list to get new syor with all relations
      if (user) {
        // Re-fetch to get complete data with joins
        fetchSyor()
      }
    },
    onUpdate: (payload) => {
      console.log('📝 Syor dikemaskini:', payload.new)
      // Update the specific syor in the list
      setSyor(prev => prev.map(s => 
        s.id === payload.new.id 
          ? { ...s, ...payload.new } // Merge update
          : s
      ))
    },
    onDelete: (payload) => {
      console.log('🗑️ Syor dipadam:', payload.old)
      // Remove from list
      setSyor(prev => prev.filter(s => s.id !== payload.old.id))
    },
    enabled: !!user // Only enable when user is logged in
  })

  // Helper: get assigned entity names for search
  const getAssignedNames = (item: any): string => {
    const depts = (item.status_tracking || [])
      .filter((st: any) => st.assigned_department)
      .map((st: any) => st.assigned_department?.name || '')
    const jpns = (item.status_tracking || [])
      .filter((st: any) => st.assigned_jpn)
      .map((st: any) => st.assigned_jpn?.name || '')
    return [...new Set([...depts, ...jpns])].join(' ')
  }

  // Stage 1: status filter
  const statusFiltered = filter === 'all'
    ? syor
    : filter === 'hampir_tamat'
    ? syor.filter(item => {
        const today = new Date()
        const responseDeadline = item.response_deadline ? new Date(item.response_deadline) : null
        const dueDate = new Date(item.due_date)
        const deadline = responseDeadline || dueDate
        const daysUntilDeadline = Math.ceil((deadline.getTime() - today.getTime()) / (1000 * 60 * 60 * 24))
        const zoneIds = jnnZoneJpnIds.length > 0 ? jnnZoneJpnIds : jnnZoneJpnIdsRef.current.length > 0 ? jnnZoneJpnIdsRef.current : [user.jpn_id]
        const itemStatus = getSyorStatusForUser(item.status_tracking, user?.role || '', user?.department_id, user?.jpn_id, user?.role === 'penyelaras_jnn' ? zoneIds : null)
        return daysUntilDeadline <= 7 && daysUntilDeadline >= 0 && itemStatus !== 'selesai'
      })
    : syor.filter(item => {
        const zoneIds = jnnZoneJpnIds.length > 0 ? jnnZoneJpnIds : jnnZoneJpnIdsRef.current.length > 0 ? jnnZoneJpnIdsRef.current : [user.jpn_id]
        const itemStatus = getSyorStatusForUser(item.status_tracking, user?.role || '', user?.department_id, user?.jpn_id, user?.role === 'penyelaras_jnn' ? zoneIds : null)
        return itemStatus === filter
      })

  // Stage 2: search filter
  const filteredSyor = statusFiltered.filter(item => {
    const tLow = searchTitle.toLowerCase()
    const sLow = searchSektor.toLowerCase()
    const aLow = searchTugasan.toLowerCase()
    const titleOk = !tLow || (item.title || '').toLowerCase().includes(tLow)
    const sektorOk = !sLow || (item.creator?.sector || '').toLowerCase().includes(sLow)
    const tugasanOk = !aLow || getAssignedNames(item).toLowerCase().includes(aLow)
    return titleOk && sektorOk && tugasanOk
  })

  // Total tugasan = latest status_tracking per entity per syor (deduplicated, matches dashboard count)
  const isRestrictedRoleForCount = user?.role === 'penyelaras_bahagian' || user?.role === 'penyelaras_jpn' || user?.role === 'penyelaras_jnn'
  const getLatestPerEntity = (item: any): any[] => {
    const tracking: any[] = item.status_tracking || []
    const sorted = [...tracking].sort((a, b) =>
      new Date(b.updated_at || 0).getTime() - new Date(a.updated_at || 0).getTime()
    )
    const seen = new Set<string>()
    const result: any[] = []
    for (const st of sorted) {
      const key = st.assigned_jpn?.id
        ? `jpn-${st.assigned_jpn.id}`
        : st.assigned_department?.id
        ? `dept-${st.assigned_department.id}`
        : null
      if (!key || seen.has(key)) continue
      seen.add(key)
      result.push(st)
    }
    return result.filter((st: any) => {
      if (!isRestrictedRoleForCount) return true
      if (user?.role === 'penyelaras_bahagian') return st.assigned_department?.id === user.department_id
      if (user?.role === 'penyelaras_jpn' || user?.role === 'penyelaras_jnn') {
        const ids = (user?.role === 'penyelaras_jnn' && jnnZoneJpnIdsRef.current.length > 0) ? jnnZoneJpnIdsRef.current : [user.jpn_id]
        return ids.includes(st.assigned_jpn?.id)
      }
      return true
    })
  }
  const totalTugasan = filteredSyor.reduce((sum, item) => sum + getLatestPerEntity(item).length, 0)

  // Group by title (pemeriksaan) — syors with same title grouped into one card
  const groupedSyor = filteredSyor.reduce<{ title: string; syors: any[] }[]>((acc, item) => {
    const existing = acc.find(g => g.title === item.title)
    if (existing) {
      existing.syors.push(item)
    } else {
      acc.push({ title: item.title, syors: [item] })
    }
    return acc
  }, [])

  // Pagination based on groups
  const totalPages = Math.max(1, Math.ceil(groupedSyor.length / PAGE_SIZE))
  const safePage = Math.min(currentPage, totalPages)
  const paginatedGroups = groupedSyor.slice((safePage - 1) * PAGE_SIZE, safePage * PAGE_SIZE)

  // Helper: strip HTML tags from rich text comments
  const stripHtml = (html: string): string => {
    if (!html) return ''
    const tmp = document.createElement('div')
    tmp.innerHTML = html
    return tmp.textContent || tmp.innerText || ''
  }

  // Excel download — 1 row per tugasan (deduplicated: latest status per entity per syor, matches dashboard count)
  const downloadExcel = () => {
    const rows: Record<string, string | number>[] = []
    let bil = 1

    filteredSyor.forEach((item) => {
      // Use same dedup logic as dashboard & totalTugasan
      const latestPerEntity = getLatestPerEntity(item)

      const today = new Date()
      const responseDeadline = item.response_deadline ? new Date(item.response_deadline) : null
      const dueDate = new Date(item.due_date)
      const deadline = responseDeadline || dueDate
      const daysRemaining = Math.ceil((deadline.getTime() - today.getTime()) / (1000 * 60 * 60 * 24))

      // 1 row per tugasan (per entity, deduplicated)
      latestPerEntity.forEach((st: any) => {
        const entityName = st.assigned_department?.name || st.assigned_jpn?.name || 'Tidak ditetapkan'
        const entityType = st.assigned_department ? 'Bahagian' : st.assigned_jpn ? 'JPN' : '-'
        const statusType = st.status || 'belum_selesai'

        let keadaan = 'Normal'
        if (statusType === 'selesai') keadaan = 'Selesai'
        else if (daysRemaining < 0) keadaan = `Tertunggak (${Math.abs(daysRemaining)} hari)`
        else if (daysRemaining <= 3) keadaan = `Segera (${daysRemaining} hari lagi)`
        else if (daysRemaining <= 7) keadaan = `Menghampiri (${daysRemaining} hari lagi)`

        rows.push({
          'Bil.': bil++,
          'Tajuk Pemeriksaan': item.title || '',
          'Sektor Peneraju': item.creator?.sector || '',
          'Dicipta Oleh': item.creator?.name || '',
          'Jenis Penerima': entityType,
          'Penerima Tugasan (JPN/Bahagian)': entityName,
          'Status Semasa': getStatusText(statusType as 'belum_selesai' | 'dalam_tindakan' | 'selesai'),
          'Tarikh Akhir Maklum Balas': responseDeadline ? responseDeadline.toLocaleDateString('ms-MY') : '-',
          'Jangkaan Tarikh Akhir Tindakan': dueDate.toLocaleDateString('ms-MY'),
          'Hari Berbaki': statusType === 'selesai' ? '-' : String(daysRemaining),
          'Keadaan Tempoh': keadaan,
          'Respon': stripHtml(st.comments || ''),
          'Dikemaskini Oleh': st.updater?.name || '-',
          'Tarikh Kemaskini': st.updated_at
            ? new Date(st.updated_at).toLocaleDateString('ms-MY')
            : '-',
          'Tarikh Dicipta': item.created_at
            ? new Date(item.created_at).toLocaleDateString('ms-MY')
            : '-',
        })
      })
    })

    const ws = XLSX.utils.json_to_sheet(rows)
    ws['!cols'] = [
      { wch: 5 },  // Bil.
      { wch: 50 }, // Tajuk Pemeriksaan
      { wch: 25 }, // Sektor Peneraju
      { wch: 30 }, // Dicipta Oleh
      { wch: 14 }, // Jenis Penerima
      { wch: 40 }, // Penerima Tugasan
      { wch: 25 }, // Status Semasa
      { wch: 28 }, // Tarikh Akhir Maklum Balas
      { wch: 32 }, // Jangkaan Tarikh Akhir Tindakan
      { wch: 13 }, // Hari Berbaki
      { wch: 28 }, // Keadaan Tempoh
      { wch: 70 }, // Respon
      { wch: 28 }, // Dikemaskini Oleh
      { wch: 25 }, // Tarikh Kemaskini
      { wch: 20 }, // Tarikh Dicipta
    ]

    const wb = XLSX.utils.book_new()
    XLSX.utils.book_append_sheet(wb, ws, 'Perakuan Menteri')

    const dateStr = new Date().toISOString().slice(0, 10)
    const filterLabel = filter !== 'all' ? `_${filter}` : ''
    XLSX.writeFile(wb, `Perakuan_Menteri${filterLabel}_${dateStr}.xlsx`)
  }

  // Show loading if either auth is loading or data is loading
  if (authLoading || loading) {
    return (
      <div className="min-h-screen flex items-center justify-center" style={{ background: 'linear-gradient(135deg, #0f1629 0%, #1a2236 50%, #0f1629 100%)' }}>
        <div className="text-center">
          <div className="w-16 h-16 border-4 border-blue-500 border-t-transparent rounded-full animate-spin mx-auto mb-6"></div>
          <p className="text-slate-300 text-lg">
            {authLoading ? 'Mengesahkan pengguna...' : 'Memuat data syor...'}
          </p>
        </div>
      </div>
    )
  }

  if (error) {
    return (
      <div className="min-h-screen flex items-center justify-center" style={{ background: 'linear-gradient(135deg, #0f1629 0%, #1a2236 50%, #0f1629 100%)' }}>
        <div className="max-w-md mx-auto cloudpeak-card p-6 sm:p-8">
          <div className="text-center">
            <div className="w-16 h-16 bg-red-500/20 rounded-full flex items-center justify-center mx-auto mb-6">
              <svg className="w-8 h-8 text-red-400" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" />
              </svg>
            </div>
            <h3 className="text-xl font-bold text-white mb-3">Ralat Memuat Syor</h3>
            <p className="text-slate-300 mb-6">Ralat: {error}</p>
            <Link 
              href="/" 
              className="cloudpeak-button px-6 py-3 rounded-lg transition-all"
            >
              Kembali ke Halaman Utama
            </Link>
          </div>
        </div>
      </div>
    )
  }

  return (
    <div className="min-h-screen" style={{ background: 'linear-gradient(135deg, #0f1629 0%, #1a2236 50%, #0f1629 100%)' }}>
      <DashboardHeader />
      <div className="container mx-auto px-4 py-6 sm:py-8">
        {/* Header */}
        <div className="mb-8">
          <div className="flex justify-between items-center">
            <div>
              <h1 className="text-2xl sm:text-3xl md:text-4xl font-bold cloudpeak-title mb-3">Pengurusan Perakuan Menteri</h1>
              <div className="mt-2 space-y-2">
                <p className="text-slate-300 text-sm sm:text-base md:text-lg">Urus saranan dan maklum balas</p>
                {user?.role === 'penyelaras_bahagian' && userDetails?.department && (
                  <p className="text-sm text-blue-400 font-medium bg-blue-500/10 px-3 py-1 rounded-full inline-block">
                    📋 Melihat Perakuan Menteri untuk Bahagian: <span className="font-bold">{userDetails.department.name}</span>
                  </p>
                )}
                {user?.role === 'penyelaras_jpn' && userDetails?.jpn && (
                  <p className="text-sm text-green-400 font-medium bg-green-500/10 px-3 py-1 rounded-full inline-block">
                    🏢 Melihat Perakuan Menteri untuk JPN: <span className="font-bold">{userDetails.jpn.name}, {userDetails.jpn.state}</span>
                  </p>
                )}
                {user?.role === 'penyelaras_jnn' && userDetails?.jpn && (
                  <p className="text-sm text-teal-400 font-medium bg-teal-500/10 px-3 py-1 rounded-full inline-block">
                    🏢 Melihat Perakuan Menteri untuk JPN: <span className="font-bold">{userDetails.jpn.name}, {userDetails.jpn.state}</span>
                    <span className="ml-2 text-xs">(VIEW ONLY)</span>
                  </p>
                )}
                {user?.role === 'peneraju_pemeriksaan' && userDetails?.sector && (
                  <p className="text-sm text-purple-400 font-medium bg-purple-500/10 px-3 py-1 rounded-full inline-block">
                    🎯 Melihat Perakuan Menteri untuk Sektor: <span className="font-bold">{userDetails.sector}</span>
                  </p>
                )}
                {user?.role === 'admin' && (
                  <p className="text-sm text-red-400 font-medium bg-red-500/10 px-3 py-1 rounded-full inline-block">
                    👑 Akses Admin - Melihat semua Perakuan Menteri
                  </p>
                )}
                {user?.role === 'pemantau' && (
                  <p className="text-sm text-slate-400 font-medium bg-slate-500/10 px-3 py-1 rounded-full inline-block">
                    👁️ Akses Pemantau - Melihat semua syor
                  </p>
                )}
                {user?.role === 'peneraju_pemeriksaan' && (!userDetails?.sector) && (
                  <p className="text-sm text-orange-400 font-medium bg-orange-500/10 px-3 py-1 rounded-full inline-block">
                    ⚠️ Sektor belum ditetapkan - Hubungi admin
                  </p>
                )}
              </div>
            </div>
          <div className="flex flex-col sm:flex-row items-start sm:items-center gap-3">
            {user?.role === 'peneraju_pemeriksaan' && (
              <Link
                href="/create-syor"
                className="cloudpeak-button px-6 py-3 rounded-lg font-medium bg-gradient-to-r from-green-500 to-green-600 hover:from-green-600 hover:to-green-700 transition-all transform hover:scale-105"
              >
                + Syor Baharu
              </Link>
            )}
            {filteredSyor.length > 0 && (
              <button
                onClick={downloadExcel}
                className="flex items-center gap-2 px-5 py-3 rounded-lg font-medium text-sm bg-gradient-to-r from-emerald-600 to-teal-600 hover:from-emerald-700 hover:to-teal-700 text-white transition-all transform hover:scale-105 shadow-lg shadow-emerald-900/30"
              >
                <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 10v6m0 0l-3-3m3 3l3-3M3 17V7a2 2 0 012-2h6l2 2h6a2 2 0 012 2v8a2 2 0 01-2 2H5a2 2 0 01-2-2z" />
                </svg>
                Muat Turun Excel
              </button>
            )}
          </div>
          </div>
        </div>

        {/* Search Bar */}
        <div className="mb-6 grid grid-cols-1 md:grid-cols-3 gap-3">
          <div className="relative">
            <svg className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-400" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M21 21l-6-6m2-5a7 7 0 11-14 0 7 7 0 0114 0z" />
            </svg>
            <input
              type="text"
              placeholder="Cari nama syor..."
              value={searchTitle}
              onChange={e => { setSearchTitle(e.target.value); setCurrentPage(1) }}
              className="w-full pl-9 pr-4 py-2.5 bg-slate-800 border border-slate-600 rounded-lg text-white placeholder-slate-400 focus:outline-none focus:ring-2 focus:ring-blue-500 text-sm"
            />
          </div>
          <div className="relative">
            <svg className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-400" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M19 21V5a2 2 0 00-2-2H7a2 2 0 00-2 2v16m14 0h2m-2 0h-2m-12 0H3m2 0h2" />
            </svg>
            <input
              type="text"
              placeholder="Cari sektor peneraju..."
              value={searchSektor}
              onChange={e => { setSearchSektor(e.target.value); setCurrentPage(1) }}
              className="w-full pl-9 pr-4 py-2.5 bg-slate-800 border border-slate-600 rounded-lg text-white placeholder-slate-400 focus:outline-none focus:ring-2 focus:ring-blue-500 text-sm"
            />
          </div>
          <div className="relative">
            <svg className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-400" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M17 20h5v-2a3 3 0 00-5.356-1.857M17 20H7m10 0v-2c0-.656-.126-1.283-.356-1.857M7 20H2v-2a3 3 0 015.356-1.857M7 20v-2c0-.656.126-1.283.356-1.857m0 0a5.002 5.002 0 019.288 0" />
            </svg>
            <input
              type="text"
              placeholder="Cari penerima tugasan (JPN/Bahagian)..."
              value={searchTugasan}
              onChange={e => { setSearchTugasan(e.target.value); setCurrentPage(1) }}
              className="w-full pl-9 pr-4 py-2.5 bg-slate-800 border border-slate-600 rounded-lg text-white placeholder-slate-400 focus:outline-none focus:ring-2 focus:ring-blue-500 text-sm"
            />
          </div>
        </div>

        {/* Filters */}
        <div className="mb-6">
          <div className="flex flex-wrap gap-3">
            <button
              onClick={() => { setFilter('all'); setCurrentPage(1) }}
              className={`px-6 py-3 rounded-xl text-sm font-medium transition-all transform hover:scale-105 ${
                filter === 'all' 
                  ? 'cloudpeak-button bg-gradient-to-r from-blue-500 to-blue-600' 
                  : 'cloudpeak-card text-slate-300 hover:text-white border border-slate-600 hover:border-blue-500/50'
              }`}
            >
              All ({syor.length})
            </button>
            <button
              onClick={() => { setFilter('belum_selesai'); setCurrentPage(1) }}
              className={`px-6 py-3 rounded-xl text-sm font-medium transition-all transform hover:scale-105 ${
                filter === 'belum_selesai' 
                  ? 'bg-gradient-to-r from-red-500 to-red-600 text-white border border-red-500/30' 
                  : 'cloudpeak-card text-slate-300 hover:text-white border border-slate-600 hover:border-red-500/50'
              }`}
            >
              Belum Selesai
            </button>
            <button
              onClick={() => { setFilter('dalam_tindakan'); setCurrentPage(1) }}
              className={`px-6 py-3 rounded-xl text-sm font-medium transition-all transform hover:scale-105 ${
                filter === 'dalam_tindakan' 
                  ? 'bg-gradient-to-r from-yellow-500 to-yellow-600 text-white border border-yellow-500/30' 
                  : 'cloudpeak-card text-slate-300 hover:text-white border border-slate-600 hover:border-yellow-500/50'
              }`}
            >
              Dalam Tindakan
            </button>
            <button
              onClick={() => { setFilter('selesai'); setCurrentPage(1) }}
              className={`px-6 py-3 rounded-xl text-sm font-medium transition-all transform hover:scale-105 ${
                filter === 'selesai' 
                  ? 'bg-gradient-to-r from-green-500 to-green-600 text-white border border-green-500/30' 
                  : 'cloudpeak-card text-slate-300 hover:text-white border border-slate-600 hover:border-green-500/50'
              }`}
            >
              Selesai
            </button>
            <button
              onClick={() => { setFilter('hampir_tamat'); setCurrentPage(1) }}
              className={`px-6 py-3 rounded-xl text-sm font-medium transition-all transform hover:scale-105 ${
                filter === 'hampir_tamat' 
                  ? 'bg-gradient-to-r from-orange-500 to-orange-600 text-white border border-orange-500/30 animate-pulse' 
                  : 'cloudpeak-card text-slate-300 hover:text-white border border-slate-600 hover:border-orange-500/50'
              }`}
            >
              ⏰ Hampir Tamat Tempoh
            </button>
          </div>
        </div>

        {/* Result count */}
        <div className="mb-3 flex items-center justify-between">
          <p className="text-sm text-slate-400">
            Menunjukkan <span className="text-white font-medium">{groupedSyor.length}</span> pemeriksaan
            {' '}(<span className="text-white font-medium">{filteredSyor.length}</span> syor)
            {(searchTitle || searchSektor || searchTugasan) && ' · ditapis'}
          </p>
          {filteredSyor.length > 0 && (
            <button
              onClick={downloadExcel}
              className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium text-emerald-300 bg-emerald-500/10 border border-emerald-500/30 hover:bg-emerald-500/20 transition-colors"
            >
              <svg className="w-3.5 h-3.5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 10v6m0 0l-3-3m3 3l3-3M3 17V7a2 2 0 012-2h6l2 2h6a2 2 0 012 2v8a2 2 0 01-2 2H5a2 2 0 01-2-2z" />
              </svg>
              Eksport XLSX ({totalTugasan} tugasan)
            </button>
          )}
        </div>

        {/* Syor List */}
        <div className="cloudpeak-card rounded-xl overflow-hidden">
          {groupedSyor.length > 0 ? (
            <div className="divide-y divide-slate-600">
              {paginatedGroups.map((group, groupIdx) => {
                const globalGroupIdx = (safePage - 1) * PAGE_SIZE + groupIdx + 1
                return (
                  <div key={`group-${groupIdx}`} className="p-4 sm:p-6 md:p-8">
                    {/* Group Header — Nama Pemeriksaan */}
                    <div className="flex items-start gap-4 mb-5">
                      <div className="flex-shrink-0 w-8 h-8 bg-slate-700 rounded-full flex items-center justify-center mt-0.5">
                        <span className="text-xs font-bold text-slate-300">{globalGroupIdx}</span>
                      </div>
                      <div className="flex-1">
                        <div className="flex items-center gap-3 flex-wrap">
                          <h3 className="text-lg sm:text-xl font-bold text-white leading-snug">{group.title}</h3>
                          {group.syors.length > 1 && (
                            <span className="text-xs px-2.5 py-1 bg-blue-500/20 text-blue-300 border border-blue-500/30 rounded-full font-medium">
                              {group.syors.length} Syor
                            </span>
                          )}
                        </div>
                      </div>
                    </div>

                    {/* Sub-items: satu kad per syor */}
                    <div className="ml-12 space-y-3">
                      {group.syors.map((item: any, syorIdx: number) => {
                        const isRestrictedRole = user?.role === 'penyelaras_bahagian' || user?.role === 'penyelaras_jpn' || user?.role === 'penyelaras_jnn'
                        // Use state (jnnZoneJpnIds) for rendering — state triggers re-renders, ref is fallback
                        const zoneIds = jnnZoneJpnIds.length > 0
                          ? jnnZoneJpnIds
                          : jnnZoneJpnIdsRef.current.length > 0
                          ? jnnZoneJpnIdsRef.current
                          : [user.jpn_id]
                        const visibleStatusTracking: any[] = (item.status_tracking || []).filter((st: any) => {
                          if (!isRestrictedRole) return true
                          if (user?.role === 'penyelaras_bahagian') return st.assigned_department?.id === user.department_id
                          if (user?.role === 'penyelaras_jpn' || user?.role === 'penyelaras_jnn') {
                            return zoneIds.includes(st.assigned_jpn?.id)
                          }
                          return true
                        })

                        const sortedST = [...visibleStatusTracking].sort((a, b) => new Date(b.updated_at).getTime() - new Date(a.updated_at).getTime())
                        const latestStatus = sortedST[0]
                        const statusType = getSyorStatusForUser(
                          item.status_tracking, user?.role || '',
                          user?.department_id, user?.jpn_id,
                          user?.role === 'penyelaras_jnn' ? zoneIds : null
                        )

                        const assignedDepartments = visibleStatusTracking
                          .filter((st: any) => st.assigned_department)
                          .map((st: any) => st.assigned_department)
                          .filter((dept: any, i: number, self: any[]) => i === self.findIndex((d: any) => d?.id === dept?.id))

                        const assignedJPNs = visibleStatusTracking
                          .filter((st: any) => st.assigned_jpn)
                          .map((st: any) => st.assigned_jpn)
                          .filter((jpn: any, i: number, self: any[]) => i === self.findIndex((j: any) => j?.id === jpn?.id))

                        const today = new Date()
                        const responseDeadline = item.response_deadline ? new Date(item.response_deadline) : null
                        const dueDate = new Date(item.due_date)
                        const daysUntilDeadline = Math.ceil(((responseDeadline || dueDate).getTime() - today.getTime()) / (1000 * 60 * 60 * 24))

                        const isOverdue = daysUntilDeadline < 0 && statusType === 'belum_selesai'
                        const isOverdueInAction = daysUntilDeadline < 0 && statusType === 'dalam_tindakan'
                        const isUrgent = daysUntilDeadline <= 3 && daysUntilDeadline >= 0 && statusType !== 'selesai'
                        const isApproaching = daysUntilDeadline <= 7 && daysUntilDeadline > 3 && statusType !== 'selesai'

                        return (
                          <div
                            key={item.id}
                            className={`rounded-xl border p-4 ${
                              isOverdue
                                ? 'bg-red-500/10 border-red-500/40 border-l-4 border-l-red-500'
                                : isOverdueInAction
                                ? 'bg-yellow-500/10 border-yellow-500/40 border-l-4 border-l-yellow-500'
                                : isUrgent
                                ? 'bg-orange-500/10 border-orange-500/40 border-l-4 border-l-orange-500'
                                : isApproaching
                                ? 'bg-yellow-500/5 border-yellow-500/30 border-l-4 border-l-yellow-500/60'
                                : 'bg-slate-700/30 border-slate-600'
                            }`}
                          >
                            <div className="flex items-start justify-between gap-4">
                              <div className="flex-1 min-w-0">
                                {/* Syor label + urgency badges */}
                                <div className="flex items-center gap-2 flex-wrap mb-3">
                                  {group.syors.length > 1 && (
                                    <span className="text-xs font-bold px-2.5 py-1 bg-slate-600/80 text-slate-200 rounded-lg">
                                      Syor {syorIdx + 1}
                                    </span>
                                  )}
                                  {isOverdue && (
                                    <span className="text-xs px-2 py-1 bg-red-500/30 text-red-200 border-2 border-red-500 rounded-full font-bold animate-pulse">
                                      🔴 TERTUNGGAK ({Math.abs(daysUntilDeadline)} hari lepas)
                                    </span>
                                  )}
                                  {isOverdueInAction && (
                                    <span className="text-xs px-2 py-1 bg-yellow-500/30 text-yellow-200 border-2 border-yellow-500 rounded-full font-bold animate-pulse">
                                      🟡 Masih dalam Tindakan
                                    </span>
                                  )}
                                  {isUrgent && !isOverdue && (
                                    <span className="text-xs px-2 py-1 bg-orange-500/30 text-orange-200 border-2 border-orange-500 rounded-full font-bold animate-pulse">
                                      ⚠️ SEGERA ({daysUntilDeadline} hari lagi)
                                    </span>
                                  )}
                                  {isApproaching && !isUrgent && !isOverdue && (
                                    <span className="text-xs px-2 py-1 bg-yellow-500/20 text-yellow-200 border border-yellow-500/30 rounded-full">
                                      ⏰ {daysUntilDeadline} hari lagi
                                    </span>
                                  )}
                                </div>

                                {/* Ditugaskan kepada */}
                                <div className="flex items-start gap-1.5 text-sm mb-1.5 flex-wrap">
                                  <span className="text-slate-400 shrink-0">Ditugaskan kepada:</span>
                                  {assignedDepartments.length > 0 || assignedJPNs.length > 0 ? (
                                    <div className="flex flex-wrap gap-1">
                                      {assignedDepartments.map((dept: any) => {
                                        const isMatch = searchTugasan && dept.name?.toLowerCase().includes(searchTugasan.toLowerCase())
                                        return (
                                          <span key={dept.id} className={isMatch
                                            ? 'text-yellow-300 font-semibold bg-yellow-500/20 px-1.5 py-0.5 rounded'
                                            : 'text-blue-300 font-medium'
                                          }>{dept.name}</span>
                                        )
                                      })}
                                      {assignedJPNs.map((jpn: any) => {
                                        const isMatch = searchTugasan && jpn.name?.toLowerCase().includes(searchTugasan.toLowerCase())
                                        return (
                                          <span
                                            key={jpn.id}
                                            className={isMatch
                                              ? 'text-yellow-300 font-semibold bg-yellow-500/20 px-1.5 py-0.5 rounded'
                                              : 'text-green-300 font-medium'
                                            }
                                          >
                                            {jpn.name}
                                          </span>
                                        )
                                      })}
                                    </div>
                                  ) : (
                                    <span className="text-slate-500 italic">Tidak ditetapkan</span>
                                  )}
                                </div>

                                {/* Dicipta oleh */}
                                {item.creator && (
                                  <p className="text-sm text-slate-400 mb-1.5">
                                    Dicipta oleh:{' '}
                                    <span className="text-blue-300 font-medium">{item.creator.name}</span>
                                    {item.creator.sector && (
                                      <span className="text-slate-500"> ({item.creator.sector})</span>
                                    )}
                                  </p>
                                )}

                                {/* Tarikh */}
                                <div className="flex flex-wrap gap-x-5 gap-y-1 text-xs mt-1">
                                  {responseDeadline && (
                                    <span className={
                                      isOverdue ? 'text-red-400 font-bold' :
                                      isUrgent ? 'text-orange-400 font-bold' :
                                      isApproaching ? 'text-yellow-400' : 'text-slate-400'
                                    }>
                                      🕐 Tarikh Akhir Maklum Balas: {responseDeadline.toLocaleDateString('ms-MY')}
                                    </span>
                                  )}
                                  <span className="text-slate-400">
                                    Jangkaan Tarikh Akhir Tindakan: {dueDate.toLocaleDateString('ms-MY')}
                                  </span>
                                </div>

                                {/* Respon terkini */}
                                {latestStatus?.comments && (
                                  <div className="mt-2 text-xs bg-slate-800/40 rounded-lg p-2 border border-slate-700">
                                    <span className="text-slate-300 font-medium">Respon terkini: </span>
                                    <RichTextRenderer text={latestStatus.comments} className="text-slate-400" />
                                  </div>
                                )}
                              </div>

                              {/* Kanan: status + link */}
                              <div className="shrink-0 flex flex-col items-end gap-2">
                                <span className={`cloudpeak-badge inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full text-xs font-medium ${getStatusColor(statusType as 'belum_selesai' | 'dalam_tindakan' | 'selesai')}`}>
                                  <div className={`w-1.5 h-1.5 rounded-full ${
                                    statusType === 'selesai' ? 'bg-green-400' :
                                    statusType === 'dalam_tindakan' ? 'bg-yellow-400' :
                                    'bg-red-400'
                                  }`} />
                                  {getStatusText(statusType as 'belum_selesai' | 'dalam_tindakan' | 'selesai')}
                                </span>
                                <Link
                                  href={`/syor/${item.id}`}
                                  className="cloudpeak-button inline-block px-3 py-1.5 rounded-lg text-xs font-medium transition-all hover:scale-105"
                                >
                                  Lihat Perincian →
                                </Link>
                              </div>
                            </div>
                          </div>
                        )
                      })}
                    </div>
                  </div>
                )
              })}
            </div>
          ) : (
            <div className="text-center py-16">
              <div className="w-20 h-20 bg-slate-600/30 rounded-full flex items-center justify-center mx-auto mb-6">
                <svg className="w-10 h-10 text-slate-400" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1} d="M9 12h6m-6 4h6m2 5H7a2 2 0 01-2-2V5a2 2 0 012-2h5.586a1 1 0 01.707.293l5.414 5.414a1 1 0 01.293.707V19a2 2 0 01-2 2z" />
                </svg>
              </div>
              <h3 className="text-xl font-bold text-white mb-3">Tiada Perakuan Menteri dijumpai</h3>
              <p className="text-slate-300 mb-6">
                {user?.role === 'penyelaras_bahagian' && userDetails?.department
                  ? `Tiada Perakuan Menteri yang ditetapkan kepada ${userDetails.department.name} lagi.`
                  : user?.role === 'penyelaras_jpn' && userDetails?.jpn
                  ? `Tiada Perakuan Menteri yang ditetapkan kepada ${userDetails.jpn.name} lagi.`
                  : user?.role === 'peneraju_pemeriksaan' && userDetails?.sector
                  ? `Tiada Perakuan Menteri untuk sektor ${userDetails.sector} lagi.`
                  : 'Tiada Perakuan Menteri yang sepadan dengan penapis semasa.'
                }
              </p>
              {(user?.role === 'penyelaras_bahagian' || user?.role === 'penyelaras_jpn' || user?.role === 'peneraju_pemeriksaan') && (
                <div className="cloudpeak-card p-6 max-w-lg mx-auto">
                  <p className="text-sm text-blue-300">
                    💡 <strong>Nota:</strong> Anda hanya dapat melihat Perakuan Menteri yang ditetapkan kepada {
                      user.role === 'penyelaras_bahagian' && userDetails?.department ? userDetails.department.name :
                      user.role === 'penyelaras_jpn' && userDetails?.jpn ? `${userDetails.jpn.name}, ${userDetails.jpn.state}` :
                      user.role === 'peneraju_pemeriksaan' && userDetails?.sector ? `sektor ${userDetails.sector}` :
                      'unit anda'
                    }. 
                    Hubungi admin jika anda memerlukan akses kepada Perakuan Menteri lain.
                  </p>
                </div>
              )}
            </div>
          )}
        </div>

        {/* Pagination */}
        {totalPages > 1 && (
          <div className="mt-6 flex flex-col sm:flex-row items-center justify-between gap-4">
            <p className="text-sm text-slate-400">
              Halaman <span className="text-white font-medium">{safePage}</span> daripada <span className="text-white font-medium">{totalPages}</span>
              {' '}· <span className="text-white font-medium">{groupedSyor.length}</span> pemeriksaan (<span className="text-white font-medium">{filteredSyor.length}</span> syor)
            </p>
            <div className="flex items-center gap-2">
              <button
                onClick={() => setCurrentPage(1)}
                disabled={safePage === 1}
                className="px-3 py-2 rounded-lg bg-slate-700 text-white text-sm disabled:opacity-40 hover:bg-slate-600 transition-colors"
              >
                «
              </button>
              <button
                onClick={() => setCurrentPage(p => Math.max(1, p - 1))}
                disabled={safePage === 1}
                className="px-4 py-2 rounded-lg bg-slate-700 text-white text-sm disabled:opacity-40 hover:bg-slate-600 transition-colors"
              >
                ‹ Sebelum
              </button>
              {Array.from({ length: totalPages }, (_, i) => i + 1)
                .filter(p => p === 1 || p === totalPages || Math.abs(p - safePage) <= 2)
                .reduce<(number | '...')[]>((acc, p, i, arr) => {
                  if (i > 0 && (p as number) - (arr[i - 1] as number) > 1) acc.push('...')
                  acc.push(p)
                  return acc
                }, [])
                .map((p, i) =>
                  p === '...' ? (
                    <span key={`ellipsis-${i}`} className="text-slate-400 px-1">…</span>
                  ) : (
                    <button
                      key={p}
                      onClick={() => setCurrentPage(p as number)}
                      className={`px-3 py-2 rounded-lg text-sm transition-colors ${
                        safePage === p
                          ? 'bg-blue-600 text-white font-bold'
                          : 'bg-slate-700 text-white hover:bg-slate-600'
                      }`}
                    >
                      {p}
                    </button>
                  )
                )}
              <button
                onClick={() => setCurrentPage(p => Math.min(totalPages, p + 1))}
                disabled={safePage === totalPages}
                className="px-4 py-2 rounded-lg bg-slate-700 text-white text-sm disabled:opacity-40 hover:bg-slate-600 transition-colors"
              >
                Seterus ›
              </button>
              <button
                onClick={() => setCurrentPage(totalPages)}
                disabled={safePage === totalPages}
                className="px-3 py-2 rounded-lg bg-slate-700 text-white text-sm disabled:opacity-40 hover:bg-slate-600 transition-colors"
              >
                »
              </button>
            </div>
          </div>
        )}

      </div>
    </div>
  )
}