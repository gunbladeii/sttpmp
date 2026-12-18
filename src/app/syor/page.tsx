'use client'

import { useEffect, useState, useRef } from 'react'
import Link from 'next/link'
import * as XLSX from 'xlsx'
import { supabase } from '@/lib/supabase'
import { useAuth } from '@/hooks/useAuthSimple'
import { useSyorRealtime } from '@/hooks/useSyorRealtime'
import DashboardHeader from '@/components/DashboardHeader'
import RichTextRenderer from '@/components/RichTextRenderer'
import type { Syor, StatusType } from '@/types'
import { ArrowRight, Building2, Download, FileText, Plus, Search, Users } from 'lucide-react'
import { Badge, StatusBadge } from '@/components/ui/badge'
import { Button, buttonVariants } from '@/components/ui/button'
import { Alert, Input, Spinner } from '@/components/ui/field'
import { EmptyState, PageContainer, PageHeader, Skeleton } from '@/components/ui/page'
import { EntityChip, Pager, RoleScope, UrgencyBadge, urgencyEdge } from '@/components/syor/syor-ui'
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
      <div className="min-h-screen overflow-x-clip">
        <DashboardHeader />
        <PageContainer>
          <Skeleton className="h-7 w-72" />
          <Skeleton className="mt-2 h-4 w-96 max-w-full" />
          <div className="mt-6 grid gap-2 md:grid-cols-3">
            {[0, 1, 2].map((i) => <Skeleton key={i} className="h-10 rounded-lg" />)}
          </div>
          <div className="mt-5 space-y-3">
            {[0, 1, 2].map((i) => <Skeleton key={i} className="h-40 rounded-xl" />)}
          </div>
          <p className="mt-4 flex items-center gap-2 text-[0.8125rem] text-ink-muted">
            <Spinner /> {authLoading ? 'Mengesahkan pengguna…' : 'Memuat data syor…'}
          </p>
        </PageContainer>
      </div>
    )
  }

  if (error) {
    return (
      <div className="flex min-h-screen items-center justify-center p-4">
        <div className="w-full max-w-md rounded-2xl border border-line bg-panel p-6">
          <Alert tone="bad" title="Ralat memuat syor">{error}</Alert>
          <Link href="/" className={`${buttonVariants({ variant: 'secondary' })} mt-4 w-full`}>
            Kembali ke laman utama
          </Link>
        </div>
      </div>
    )
  }

  const FILTERS: { key: string; label: string; dot?: string }[] = [
    { key: 'all', label: `Semua (${syor.length})` },
    { key: 'belum_selesai', label: 'Belum selesai', dot: 'bg-bad' },
    { key: 'dalam_tindakan', label: 'Dalam tindakan', dot: 'bg-warn' },
    { key: 'selesai', label: 'Selesai', dot: 'bg-ok' },
    { key: 'hampir_tamat', label: 'Hampir tamat tempoh', dot: 'bg-accent' },
  ]
  const isSearching = Boolean(searchTitle || searchSektor || searchTugasan)

  return (
    <div className="min-h-screen overflow-x-clip">
      <DashboardHeader />
      <PageContainer>
        <PageHeader
          title="Perakuan Menteri"
          meta={<RoleScope role={user?.role} details={userDetails} />}
          description="Senarai syor dan maklum balas Bahagian / JPN, dikumpulkan mengikut pemeriksaan."
          actions={
            <>
              {filteredSyor.length > 0 && (
                <Button variant="secondary" onClick={downloadExcel}>
                  <Download aria-hidden="true" /> Eksport Excel
                </Button>
              )}
              {user?.role === 'peneraju_pemeriksaan' && (
                <Link href="/create-syor" className={buttonVariants()}>
                  <Plus aria-hidden="true" /> Syor baharu
                </Link>
              )}
            </>
          }
        />

        {/* Toolbar: search + status filter */}
        <div className="mb-4 rounded-xl border border-line bg-panel p-3">
          <div className="grid grid-cols-1 gap-2 md:grid-cols-3">
            <Input
              aria-label="Cari nama syor"
              icon={<Search />}
              placeholder="Cari nama syor…"
              value={searchTitle}
              onChange={e => { setSearchTitle(e.target.value); setCurrentPage(1) }}
              className="h-10"
            />
            <Input
              aria-label="Cari sektor peneraju"
              icon={<Building2 />}
              placeholder="Cari sektor peneraju…"
              value={searchSektor}
              onChange={e => { setSearchSektor(e.target.value); setCurrentPage(1) }}
              className="h-10"
            />
            <Input
              aria-label="Cari penerima tugasan"
              icon={<Users />}
              placeholder="Cari penerima tugasan (JPN/Bahagian)…"
              value={searchTugasan}
              onChange={e => { setSearchTugasan(e.target.value); setCurrentPage(1) }}
              className="h-10"
            />
          </div>
          <div className="mt-3 flex flex-wrap items-center gap-1.5" role="group" aria-label="Tapis mengikut status">
            {FILTERS.map(f => {
              const active = filter === f.key
              return (
                <button
                  key={f.key}
                  type="button"
                  aria-pressed={active}
                  onClick={() => { setFilter(f.key as typeof filter); setCurrentPage(1) }}
                  className={`inline-flex h-8 items-center gap-2 rounded-full px-3.5 text-[0.8125rem] font-medium transition-colors ${
                    active
                      ? 'bg-brand text-white shadow-[0_4px_16px_-4px_rgba(107,91,240,0.6)]'
                      : 'border border-line text-ink-muted hover:border-line-strong hover:text-ink'
                  }`}
                >
                  {f.dot && <span className={`size-2 rounded-full ${f.dot}`} aria-hidden="true" />}
                  {f.label}
                </button>
              )
            })}
          </div>
        </div>

        {/* Result count */}
        <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
          <p className="text-[0.8125rem] text-ink-muted tabular">
            <span className="font-medium text-ink">{groupedSyor.length}</span> pemeriksaan ·{' '}
            <span className="font-medium text-ink">{filteredSyor.length}</span> syor ·{' '}
            <span className="font-medium text-ink">{totalTugasan}</span> tugasan
            {isSearching && ' · ditapis'}
          </p>
          {totalPages > 1 && (
            <p className="text-xs text-ink-muted tabular">Halaman {safePage} daripada {totalPages}</p>
          )}
        </div>

        {/* Syor List */}
        {groupedSyor.length > 0 ? (
          <div className="space-y-3">
            {paginatedGroups.map((group, groupIdx) => {
              const globalGroupIdx = (safePage - 1) * PAGE_SIZE + groupIdx + 1
              return (
                <section key={`group-${groupIdx}`} className="overflow-hidden rounded-xl border border-line bg-panel">
                  {/* Group Header — Nama Pemeriksaan */}
                  <div className="flex items-start gap-3 border-b border-line bg-sunken/60 px-4 py-3 sm:px-5">
                    <span className="tabular mt-0.5 flex size-7 shrink-0 items-center justify-center rounded-lg bg-brand-soft text-xs font-semibold text-brand-ink">
                      {globalGroupIdx}
                    </span>
                    <h2 className="flex-1 font-semibold leading-snug text-ink">{group.title}</h2>
                    {group.syors.length > 1 && <Badge tone="neutral" className="tabular">{group.syors.length} syor</Badge>}
                  </div>

                  {/* Sub-items: satu baris per syor */}
                  <div className="divide-y divide-line">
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
                      const matches = (name?: string) => Boolean(searchTugasan && name?.toLowerCase().includes(searchTugasan.toLowerCase()))

                      return (
                        <div
                          key={item.id}
                          className={`group/row flex flex-col gap-3 px-4 py-4 transition-colors hover:bg-sunken/50 sm:flex-row sm:items-start sm:justify-between sm:px-5 ${urgencyEdge(isOverdue, isOverdueInAction, isUrgent, isApproaching)}`}
                        >
                          <div className="min-w-0 flex-1">
                            {/* Syor label + urgency badges */}
                            {(group.syors.length > 1 || isOverdue || isOverdueInAction || isUrgent || isApproaching) && (
                              <div className="mb-2 flex flex-wrap items-center gap-1.5">
                                {group.syors.length > 1 && (
                                  <span className="rounded bg-raised px-1.5 py-0.5 text-[0.6875rem] font-semibold text-ink-muted ring-1 ring-line">
                                    Syor {syorIdx + 1}
                                  </span>
                                )}
                                <UrgencyBadge
                                  days={daysUntilDeadline}
                                  isOverdue={isOverdue}
                                  isOverdueInAction={isOverdueInAction}
                                  isUrgent={isUrgent && !isOverdue}
                                  isApproaching={isApproaching && !isUrgent && !isOverdue}
                                />
                              </div>
                            )}

                            {/* Ditugaskan kepada */}
                            <div className="flex flex-wrap items-center gap-1.5 text-[0.8125rem] text-ink-muted">
                              <span className="shrink-0">Ditugaskan kepada:</span>
                              {assignedDepartments.length > 0 || assignedJPNs.length > 0 ? (
                                <>
                                  {assignedDepartments.map((dept: any) => (
                                    <EntityChip key={dept.id} name={dept.name} type="bahagian" highlight={matches(dept.name)} />
                                  ))}
                                  {assignedJPNs.map((jpn: any) => (
                                    <EntityChip key={jpn.id} name={jpn.name} type="jpn" highlight={matches(jpn.name)} />
                                  ))}
                                </>
                              ) : (
                                <span className="italic text-ink-faint">Tidak ditetapkan</span>
                              )}
                            </div>

                            {/* Dicipta oleh */}
                            {item.creator && (
                              <p className="mt-1.5 text-xs text-ink-muted">
                                Dicipta oleh <span className="text-ink">{item.creator.name}</span>
                                {item.creator.sector && <span> · {item.creator.sector}</span>}
                              </p>
                            )}

                            {/* Tarikh */}
                            <div className="mt-1 flex flex-wrap gap-x-4 gap-y-0.5 text-xs text-ink-muted tabular">
                              {responseDeadline && (
                                <span className={isOverdue ? 'font-semibold text-bad-ink' : isUrgent || isApproaching ? 'font-medium text-warn-ink' : ''}>
                                  Tarikh akhir maklum balas: {responseDeadline.toLocaleDateString('ms-MY')}
                                </span>
                              )}
                              <span>Jangkaan tarikh akhir tindakan: {dueDate.toLocaleDateString('ms-MY')}</span>
                            </div>

                            {/* Respon terkini */}
                            {latestStatus?.comments && (
                              <div className="mt-2.5 rounded-lg border border-line bg-sunken px-3 py-2 text-xs">
                                <span className="font-medium text-ink">Respon terkini: </span>
                                <RichTextRenderer text={latestStatus.comments} className="text-ink-muted" />
                              </div>
                            )}
                          </div>

                          {/* Kanan: status + link */}
                          <div className="flex shrink-0 items-center gap-2 sm:flex-col sm:items-end">
                            <StatusBadge status={statusType as StatusType} />
                            <Link
                              href={`/syor/${item.id}`}
                              className={`${buttonVariants({ variant: 'secondary', size: 'sm' })} group-hover/row:border-brand/50 group-hover/row:text-brand-ink`}
                            >
                              Lihat perincian <ArrowRight aria-hidden="true" />
                            </Link>
                          </div>
                        </div>
                      )
                    })}
                  </div>
                </section>
              )
            })}
          </div>
        ) : (
          <EmptyState
            icon={<FileText />}
            title="Tiada Perakuan Menteri dijumpai"
            description={
              <>
                {user?.role === 'penyelaras_bahagian' && userDetails?.department
                  ? `Tiada Perakuan Menteri yang ditetapkan kepada ${userDetails.department.name} lagi.`
                  : user?.role === 'penyelaras_jpn' && userDetails?.jpn
                  ? `Tiada Perakuan Menteri yang ditetapkan kepada ${userDetails.jpn.name} lagi.`
                  : user?.role === 'peneraju_pemeriksaan' && userDetails?.sector
                  ? `Tiada Perakuan Menteri untuk sektor ${userDetails.sector} lagi.`
                  : 'Tiada Perakuan Menteri yang sepadan dengan penapis semasa.'}
                {(user?.role === 'penyelaras_bahagian' || user?.role === 'penyelaras_jpn' || user?.role === 'peneraju_pemeriksaan') && (
                  <span className="mt-2 block">
                    Anda hanya dapat melihat Perakuan Menteri yang ditetapkan kepada {
                      user.role === 'penyelaras_bahagian' && userDetails?.department ? userDetails.department.name :
                      user.role === 'penyelaras_jpn' && userDetails?.jpn ? `${userDetails.jpn.name}, ${userDetails.jpn.state}` :
                      user.role === 'peneraju_pemeriksaan' && userDetails?.sector ? `sektor ${userDetails.sector}` :
                      'unit anda'
                    }. Hubungi admin jika anda memerlukan akses kepada Perakuan Menteri lain.
                  </span>
                )}
              </>
            }
          />
        )}

        {/* Pagination */}
        <div className="mt-5">
          <Pager page={safePage} total={totalPages} onChange={setCurrentPage} spread={2} />
        </div>
      </PageContainer>
    </div>
  )
}