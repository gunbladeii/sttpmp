'use client'

import { useEffect, useState, useRef, useMemo } from 'react'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { supabase } from '@/lib/supabase'
import { useAuth } from '@/hooks/useAuthSimple'
import DashboardHeader from '@/components/DashboardHeader'
import type { Syor, StatusTracking, DashboardStats } from '@/types'
import type { StatusType } from '@/types'
import { Building2, ChevronLeft, ChevronRight, Eye, FileText, Inbox, Megaphone, Search, ShieldCheck, Target, Users, X } from 'lucide-react'
import { Badge, StatusBadge } from '@/components/ui/badge'
import { Button, buttonVariants } from '@/components/ui/button'
import { Card, CardBody, CardHeader } from '@/components/ui/card'
import { Alert, Input, Spinner } from '@/components/ui/field'
import { EmptyState, PageContainer, PageHeader, Skeleton } from '@/components/ui/page'
import { StatTile } from '@/components/ui/stat-tile'

// Helper: compute the true overall status of a syor based on all entities' latest responses
// Used by admin & peneraju — requires ALL entities to be selesai
function getSyorOverallStatus(statusTracking: any[]): 'belum_selesai' | 'dalam_tindakan' | 'selesai' {
  if (!Array.isArray(statusTracking) || statusTracking.length === 0) return 'belum_selesai'
  const sorted = [...statusTracking].sort(
    (a, b) => new Date(b?.updated_at || 0).getTime() - new Date(a?.updated_at || 0).getTime()
  )
  const seen = new Set<string>()
  const latestPerEntity: any[] = []
  for (const st of sorted) {
    const key = st.assigned_jpn?.id
      ? `jpn-${st.assigned_jpn.id}`
      : st.assigned_department?.id
      ? `dept-${st.assigned_department.id}`
      : null
    if (key && !seen.has(key)) {
      seen.add(key)
      latestPerEntity.push(st)
    }
  }
  if (latestPerEntity.length === 0) return 'belum_selesai'
  if (latestPerEntity.every(s => s.status === 'selesai')) return 'selesai'
  if (latestPerEntity.some(s => s.status === 'dalam_tindakan' || s.status === 'selesai')) return 'dalam_tindakan'
  return 'belum_selesai'
}

// Helper: compute status scoped to the current user's role
// - admin/peneraju: overall (all entities must be selesai)
// - penyelaras_bahagian/jpn: only their single entity's latest entry
// - penyelaras_jnn (multi-JPN zone): overall logic across all zone JPNs (all must be selesai)
// jpnIds: for penyelaras_jnn, may include multiple JPN IDs covering same state (e.g. Sabah + W.P Labuan)
function getSyorStatusForUser(
  statusTracking: any[],
  role: string,
  deptId?: string | null,
  jpnId?: string | null,
  jpnIds?: string[] | null
): 'belum_selesai' | 'dalam_tindakan' | 'selesai' {
  if (!Array.isArray(statusTracking) || statusTracking.length === 0) return 'belum_selesai'
  if (role === 'admin' || role === 'peneraju_pemeriksaan') {
    return getSyorOverallStatus(statusTracking)
  }
  // Filter to own entity only
  const myEntries = statusTracking.filter(st => {
    if (role === 'penyelaras_bahagian' && deptId) return st.assigned_department?.id === deptId
    if ((role === 'penyelaras_jpn' || role === 'penyelaras_jnn') && jpnId) {
      const ids = (jpnIds && jpnIds.length > 0) ? jpnIds : [jpnId]
      return ids.includes(st.assigned_jpn?.id)
    }
    return true
  })
  if (myEntries.length === 0) return 'belum_selesai'

  // JNN with multiple JPNs in zone: apply overall-status logic (all zone JPNs must be selesai)
  // This fixes: WP KL=selesai + WP Putrajaya=belum_selesai should NOT show as selesai
  if (role === 'penyelaras_jnn' && jpnIds && jpnIds.length > 1) {
    const sorted = [...myEntries].sort(
      (a, b) => new Date(b?.updated_at || 0).getTime() - new Date(a?.updated_at || 0).getTime()
    )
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

  // Single JPN / Bahagian: take the latest entry for that entity
  const sorted = [...myEntries].sort(
    (a, b) => new Date(b?.updated_at || 0).getTime() - new Date(a?.updated_at || 0).getTime()
  )
  return sorted[0]?.status || 'belum_selesai'
}

// Helper: get unique assigned entities from status_tracking (handles both single & multi-assign)
function getUniqueAssignedEntities(statusTracking: any[]): { id: string; name: string; type: 'jpn' | 'bahagian' }[] {
  if (!Array.isArray(statusTracking) || statusTracking.length === 0) return []
  const seen = new Set<string>()
  const entities: { id: string; name: string; type: 'jpn' | 'bahagian' }[] = []
  for (const st of statusTracking) {
    if (st.assigned_jpn?.id) {
      const key = `jpn-${st.assigned_jpn.id}`
      if (!seen.has(key)) {
        seen.add(key)
        const label = st.assigned_jpn.state
          ? `${st.assigned_jpn.name} (${st.assigned_jpn.state})`
          : st.assigned_jpn.name
        entities.push({ id: st.assigned_jpn.id, name: label, type: 'jpn' })
      }
    } else if (st.assigned_department?.id) {
      const key = `dept-${st.assigned_department.id}`
      if (!seen.has(key)) {
        seen.add(key)
        const label = st.assigned_department.code
          ? `${st.assigned_department.name} (${st.assigned_department.code})`
          : st.assigned_department.name
        entities.push({ id: st.assigned_department.id, name: label, type: 'bahagian' })
      }
    }
  }
  return entities
}

// Modal component for showing Perakuan Menteri list by status
// ── Presentation helpers (UI only; no data logic) ──
function urgencyEdge(isOverdue: boolean, isOverdueInAction: boolean, isUrgent: boolean, isApproaching: boolean) {
  if (isOverdue) return 'shadow-[inset_3px_0_0_var(--bad)]'
  if (isOverdueInAction || isUrgent) return 'shadow-[inset_3px_0_0_var(--warn)]'
  if (isApproaching) return 'shadow-[inset_3px_0_0_color-mix(in_oklab,var(--warn)_50%,transparent)]'
  return ''
}

function UrgencyBadge({ days, isOverdue, isOverdueInAction, isUrgent, isApproaching }: {
  days: number | null
  isOverdue: boolean
  isOverdueInAction: boolean
  isUrgent: boolean
  isApproaching: boolean
}) {
  if (days === null) return null
  if (isOverdue) return <Badge tone="bad" dot className="tabular">Tertunggak · {Math.abs(days)} hari lepas</Badge>
  if (isOverdueInAction) return <Badge tone="warn" dot>Lewat · masih dalam tindakan</Badge>
  if (isUrgent) return <Badge tone="warn" dot className="tabular">Segera · {days === 0 ? 'hari ini' : `${days} hari lagi`}</Badge>
  if (isApproaching) return <Badge tone="neutral" className="tabular">{days} hari lagi</Badge>
  return null
}

function EntityChip({ name, type, highlight = false }: { name: string; type?: 'jpn' | 'bahagian'; highlight?: boolean }) {
  return (
    <span
      className={`inline-flex items-center gap-1 rounded-md px-1.5 py-0.5 text-xs font-medium ${
        highlight ? 'bg-accent/20 text-accent ring-1 ring-accent/40' : 'bg-sunken text-ink ring-1 ring-line'
      }`}
    >
      {type && <span className="text-[0.625rem] font-semibold uppercase tracking-wide text-ink-faint">{type === 'jpn' ? 'JPN' : 'BHG'}</span>}
      {name}
    </span>
  )
}

function SectionTitle({ title, hint }: { title: string; hint?: string }) {
  return (
    <div className="mb-2.5 flex flex-wrap items-baseline gap-x-3 gap-y-1">
      <h2 className="text-[0.9375rem] font-semibold text-ink">{title}</h2>
      {hint && <span className="text-xs text-ink-muted">{hint}</span>}
    </div>
  )
}

const pct = (n: number, total: number) => (total > 0 ? Math.round((n / total) * 100) : 0)
interface SyorModalProps {
  isOpen: boolean
  onClose: () => void
  title: string
  syorList: any[]
  status: string
  currentUser?: any
}

function SyorModal({ isOpen, onClose, title, syorList, status, currentUser }: SyorModalProps) {
  const router = useRouter() // Add router for navigation

  // Helpers to scope displayed info to current user's entity only
  const isPenyelaras = currentUser?.role === 'penyelaras_jpn' ||
    currentUser?.role === 'penyelaras_jnn' ||
    currentUser?.role === 'penyelaras_bahagian'

  const getMyEntities = (statusTracking: any[]) => {
    if (!isPenyelaras) return getUniqueAssignedEntities(statusTracking)
    if ((currentUser.role === 'penyelaras_jpn' || currentUser.role === 'penyelaras_jnn') && currentUser.jpn_id) {
      const ids = (currentUser.role === 'penyelaras_jnn' && currentUser.sameStateJpnIds?.length > 0)
        ? currentUser.sameStateJpnIds
        : [currentUser.jpn_id]
      return getUniqueAssignedEntities(
        statusTracking.filter(st => ids.includes(st.assigned_jpn?.id))
      )
    }
    if (currentUser.role === 'penyelaras_bahagian' && currentUser.department_id) {
      return getUniqueAssignedEntities(
        statusTracking.filter(st => st.assigned_department?.id === currentUser.department_id)
      )
    }
    return getUniqueAssignedEntities(statusTracking)
  }

  const getMyLatestComment = (statusTracking: any[]) => {
    if (!Array.isArray(statusTracking)) return null
    let entries = statusTracking
    if (isPenyelaras) {
      if ((currentUser.role === 'penyelaras_jpn' || currentUser.role === 'penyelaras_jnn') && currentUser.jpn_id) {
        const ids = (currentUser.role === 'penyelaras_jnn' && currentUser.sameStateJpnIds?.length > 0)
          ? currentUser.sameStateJpnIds
          : [currentUser.jpn_id]
        entries = statusTracking.filter(st => ids.includes(st.assigned_jpn?.id))
      } else if (currentUser.role === 'penyelaras_bahagian' && currentUser.department_id) {
        entries = statusTracking.filter(st => st.assigned_department?.id === currentUser.department_id)
      }
    }
    const sorted = [...entries].sort(
      (a, b) => new Date(b?.updated_at || 0).getTime() - new Date(a?.updated_at || 0).getTime()
    )
    return sorted[0]?.comments || null
  }

  useEffect(() => {
    if (!isOpen) return
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && onClose()
    document.addEventListener('keydown', onKey)
    return () => document.removeEventListener('keydown', onKey)
  }, [isOpen, onClose])

  if (!isOpen) return null

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-4" role="dialog" aria-modal="true" aria-labelledby="syor-modal-title">
      <button type="button" aria-label="Tutup" className="absolute inset-0 bg-black/70 backdrop-blur-sm" onClick={onClose} />
      <div className="relative flex max-h-[88vh] w-full max-w-4xl flex-col overflow-hidden rounded-2xl border border-line bg-raised shadow-2xl">
        <div className="flex items-center justify-between gap-4 border-b border-line px-5 py-4">
          <div className="min-w-0">
            <h2 id="syor-modal-title" className="text-base font-semibold text-ink">{title}</h2>
            <p className="mt-0.5 text-xs text-ink-muted tabular">{syorList.length} Perakuan Menteri</p>
          </div>
          <Button variant="ghost" size="icon" aria-label="Tutup" onClick={onClose}>
            <X aria-hidden="true" />
          </Button>
        </div>
        <div className="overflow-y-auto p-4 sm:p-5">
          {syorList.length === 0 ? (
            <EmptyState icon={<Inbox />} title="Tiada Perakuan Menteri dengan status ini" />
          ) : (
            <div className="space-y-2.5">
              {syorList.map((syor) => {
                const overallStatus = getSyorOverallStatus(syor.status_tracking)

                // Calculate deadline urgency (same logic as Perakuan Menteri page)
                const today = new Date()
                const responseDeadline = syor.response_deadline ? new Date(syor.response_deadline) : null

                const daysUntilDeadline = responseDeadline
                  ? Math.ceil((responseDeadline.getTime() - today.getTime()) / (1000 * 60 * 60 * 24))
                  : null

                const isCompleted = overallStatus === 'selesai'
                const isOverdue = daysUntilDeadline !== null && daysUntilDeadline < 0 && overallStatus === 'belum_selesai'
                const isOverdueInAction = daysUntilDeadline !== null && daysUntilDeadline < 0 && overallStatus === 'dalam_tindakan'
                const isUrgent = daysUntilDeadline !== null && daysUntilDeadline <= 3 && daysUntilDeadline >= 0 && !isCompleted
                const isApproaching = daysUntilDeadline !== null && daysUntilDeadline <= 7 && daysUntilDeadline > 3 && !isCompleted
                const entities = getMyEntities(syor.status_tracking)
                const comment = getMyLatestComment(syor.status_tracking)
                const shownStatus = (status === 'all' ? overallStatus : status) as StatusType

                return (
                  <button
                    type="button"
                    key={syor.id}
                    className={`block w-full rounded-xl border border-line bg-panel p-4 text-left transition-colors hover:border-line-strong hover:bg-sunken ${urgencyEdge(isOverdue, isOverdueInAction, isUrgent, isApproaching)}`}
                    onClick={() => {
                      onClose() // Close modal first
                      router.push(`/syor/${syor.id}`)
                    }}
                  >
                    <div className="flex items-start justify-between gap-3">
                      <div className="min-w-0 flex-1">
                        <div className="flex flex-wrap items-center gap-2">
                          <h3 className="font-semibold text-ink">{syor.title}</h3>
                          <UrgencyBadge
                            days={daysUntilDeadline}
                            isOverdue={isOverdue}
                            isOverdueInAction={isOverdueInAction}
                            isUrgent={isUrgent}
                            isApproaching={isApproaching}
                          />
                        </div>
                        <div className="mt-2 flex flex-wrap items-center gap-1.5 text-[0.8125rem] text-ink-muted">
                          <span>Ditugaskan kepada{entities.length > 1 ? ` (${entities.length} ${entities[0].type === 'jpn' ? 'JPN' : 'Bahagian'})` : ''}:</span>
                          {entities.length === 0 ? (
                            <span className="italic text-ink-faint">Tidak ditetapkan</span>
                          ) : (
                            entities.map((entity) => <EntityChip key={entity.id} name={entity.name} type={entity.type} />)
                          )}
                        </div>
                        {syor.creator && (
                          <p className="mt-1.5 text-[0.8125rem] text-ink-muted">
                            Dicipta oleh <span className="text-ink">{syor.creator.name}</span>
                            {syor.creator.sector && <span> · {syor.creator.sector}</span>}
                          </p>
                        )}
                        <div className="mt-1.5 flex flex-wrap gap-x-4 gap-y-0.5 text-xs text-ink-muted tabular">
                          {responseDeadline && (
                            <span className={isOverdue ? 'font-semibold text-bad-ink' : isUrgent || isApproaching ? 'font-medium text-warn-ink' : ''}>
                              Tarikh akhir maklum balas: {responseDeadline.toLocaleDateString('ms-MY')}
                            </span>
                          )}
                          <span>Jangkaan tarikh akhir tindakan: {new Date(syor.due_date).toLocaleDateString('ms-MY')}</span>
                        </div>
                        {comment && (
                          <p className="mt-2 line-clamp-2 rounded-lg bg-sunken px-3 py-2 text-xs text-ink-muted">
                            <span className="font-medium text-ink">Maklum balas:</span> {comment}
                          </p>
                        )}
                      </div>
                      <StatusBadge status={shownStatus} className="shrink-0" />
                    </div>
                  </button>
                )
              })}
            </div>
          )}
        </div>
      </div>
    </div>
  )
}

export default function Dashboard() {
  const router = useRouter()
  const { user, loading: authLoading } = useAuth()
  const [stats, setStats] = useState<DashboardStats | null>(null)
  const [syorList, setSyorList] = useState<Record<string, unknown>[]>([]) // Temporary fix for types
  const [recentSyor, setRecentSyor] = useState<any[]>([]) // Recent Perakuan Menteri for dashboard
  const [allSyor, setAllSyor] = useState<any[]>([]) // Store all Perakuan Menteri for filtering
  const [userDetails, setUserDetails] = useState<any>(null) // Store user with department/JPN details
  const [sameStateJpnIds, setSameStateJpnIds] = useState<string[]>([]) // For JNN: all JPN IDs in same state
  const sameStateJpnIdsRef = useRef<string[]>([]) // Ref — avoids render race condition
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  
  // Modal states
  const [modalState, setModalState] = useState({
    isOpen: false,
    title: '',
    syorList: [],
    status: ''
  })

  // Dashboard recent syor search & pagination
  const [dashSearchTitle, setDashSearchTitle] = useState('')
  const [dashSearchSektor, setDashSearchSektor] = useState('')
  const [dashSearchTugasan, setDashSearchTugasan] = useState('')
  const [dashPage, setDashPage] = useState(1)
  const DASH_PAGE_SIZE = 5

  // Entity-level assignment stats (admin/peneraju only)
  interface EntityAssignmentStats {
    total: number
    selesai: number
    dalam_tindakan: number
    belum_selesai: number
  }
  const [entityStats, setEntityStats] = useState<EntityAssignmentStats | null>(null)

  // Entity modal state
  interface EntityAssignmentRow {
    syorId: string
    syorTitle: string
    entityName: string
    entityType: 'jpn' | 'bahagian'
    status: string
    updatedAt: string | null
  }
  const [entityModalState, setEntityModalState] = useState<{
    isOpen: boolean
    title: string
    rows: EntityAssignmentRow[]
    status: string
  }>({ isOpen: false, title: '', rows: [], status: '' })

  // All entity assignment rows — derived when allSyor changes
  const [allEntityRows, setAllEntityRows] = useState<EntityAssignmentRow[]>([])

  // Pesan Pentadbir — system notifications for penyelaras
  const [pesanPentadbir, setPesanPentadbir] = useState<any[]>([])
  const [pesanLoading, setPesanLoading] = useState(false)

  const isPenyelarasRole = user?.role === 'penyelaras_bahagian' || user?.role === 'penyelaras_jpn' || user?.role === 'penyelaras_jnn'

  useEffect(() => {
    if (!user || !isPenyelarasRole) return
    setPesanLoading(true)
    supabase
      .from('notifications')
      .select('id, title, message, read, created_at')
      .eq('user_id', user.id)
      .eq('type', 'system')
      .order('created_at', { ascending: false })
      .limit(10)
      .then(({ data }) => {
        setPesanPentadbir(data ?? [])
        setPesanLoading(false)
      })
  }, [user?.id, isPenyelarasRole])

  const markPesanRead = async (id: string) => {
    setPesanPentadbir(prev => prev.map(n => n.id === id ? { ...n, read: true } : n))
    await fetch('/api/notifications', {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ notificationId: id }),
    }).catch(() => {})
  }

  // Function to handle score card clicks
  const handleScoreCardClick = (status: string, title: string) => {
    // Use dashFiltered so modal contents match the searched/filtered cards
    const source = dashFiltered
    let filteredSyor: any[];

    // JNN: show syor where at least one zone JPN assignment (filtered by search if active) matches the requested status.
    if (user?.role === 'penyelaras_jnn') {
      const zoneIds = sameStateJpnIds.length > 0 ? sameStateJpnIds : null
      if (status === 'all') {
        filteredSyor = source
      } else {
        filteredSyor = source.filter(s => {
          const trackings: any[] = s.status_tracking || []
          const latestByJpn = new Map<string, any>()
          for (const st of trackings) {
            const jid = st.assigned_jpn?.id
            const jname = st.assigned_jpn?.name?.toLowerCase() || ''
            if (!jid) continue
            if (zoneIds ? !zoneIds.includes(jid) : jid !== user?.jpn_id) continue
            // If search tugasan active, filter by entityName
            if (dashSearchTugasan && !jname.includes(dashSearchTugasan.toLowerCase())) continue
            const existing = latestByJpn.get(jid)
            if (!existing || new Date(st.updated_at || 0) > new Date(existing.updated_at || 0)) {
              latestByJpn.set(jid, st)
            }
          }
          // Only show syor if at least one latest assignment for filtered JPN matches status
          return [...latestByJpn.values()].some(entry => (entry?.status || 'belum_selesai') === status)
        })
      }
    } else if (status === 'all') {
      filteredSyor = source
    } else {
      filteredSyor = source.filter(syor => {
        const syorStatus = getSyorStatusForUser(
          syor.status_tracking,
          user?.role || '',
          user?.department_id,
          user?.jpn_id,
          sameStateJpnIds.length > 0 ? sameStateJpnIds : null
        )
        return syorStatus === status
      })
    }

    setModalState({
      isOpen: true,
      title,
      syorList: filteredSyor,
      status
    })
  }

  // Function to close modal
  const closeModal = () => {
    setModalState({
      isOpen: false,
      title: '',
      syorList: [],
      status: ''
    })
  }

  const handleEntityCardClick = (status: string, title: string) => {
    const filtered = status === 'all'
      ? displayEntityRows
      : displayEntityRows.filter(r => r.status === status)
    setEntityModalState({ isOpen: true, title, rows: filtered, status })
  }

  const closeEntityModal = () => setEntityModalState({ isOpen: false, title: '', rows: [], status: '' })

  // Function to handle Perakuan Menteri item click
  const handleSyorClick = (syorId: string) => {
    router.push(`/syor/${syorId}`)
  }

  // Check authentication only after auth loading is complete
  useEffect(() => {
    if (!authLoading && !user) {
      router.push('/login')
    }
  }, [user, authLoading, router])

  useEffect(() => {
    async function fetchDashboardData() {
      // Local variable to hold JNN zone JPN IDs — avoids React state race condition
      // when both syorQuery and allSyorQuery blocks need the same computed list.
      let computedJnnJpnIds: string[] = []

      try {
        setLoading(true)
        setError(null)

        // Use user from context (already has department/JPN details from login)
        if (user) {
          setUserDetails(user as any)
        }

        // Build query based on user's role for Perakuan Menteri
        let syorQuery = supabase
          .from('syor')
          .select(`
            *,
            creator:created_by(name, sector),
            department:assigned_to_department(name, code, sector),
            jpn:assigned_to_jpn(name, state),
            status_tracking(
              *,
              assigned_department:department_id(id, name, code),
              assigned_jpn:jpn_id(id, name, state)
            )
          `)

        // Apply role-based filtering for Perakuan Menteri
        if (user?.role === 'penyelaras_bahagian' && user?.department_id) {
          // Filter via status_tracking.department_id instead of deprecated column
          const { data: syorIds } = await supabase
            .from('status_tracking')
            .select('syor_id')
            .eq('department_id', user.department_id)
          
          if (syorIds && syorIds.length > 0) {
            const ids = syorIds.map(s => s.syor_id)
            syorQuery = syorQuery.in('id', ids)
          } else {
            // No assignments - will set empty data later
            syorQuery = null as any
          }
        } else if ((user?.role === 'penyelaras_jpn' || user?.role === 'penyelaras_jnn') && user?.jpn_id) {
          // For penyelaras_jnn: include all JPNs in the same JNN zone
          // (JNN Sabah → JPN Sabah + JPN W.P Labuan;
          //  JNN W.P KL → JPN W.P Kuala Lumpur + JPN W.P Putrajaya)
          let jpnIdsToFilter = [user.jpn_id]
          if (user?.role === 'penyelaras_jnn') {
            const { data: userJpn } = await supabase.from('jpn').select('jnn_zone').eq('id', user.jpn_id).single()
            if (userJpn?.jnn_zone) {
              const { data: zoneJpns } = await supabase.from('jpn').select('id').eq('jnn_zone', userJpn.jnn_zone)
              jpnIdsToFilter = zoneJpns?.map((j: any) => j.id) || [user.jpn_id]
              computedJnnJpnIds = jpnIdsToFilter
              sameStateJpnIdsRef.current = jpnIdsToFilter // set ref immediately
              setSameStateJpnIds(jpnIdsToFilter)
            }
          }
          const { data: syorIds } = await supabase
            .from('status_tracking')
            .select('syor_id')
            .in('jpn_id', jpnIdsToFilter)
          
          if (syorIds && syorIds.length > 0) {
            const ids = syorIds.map(s => s.syor_id)
            syorQuery = syorQuery.in('id', ids)
          } else {
            // No assignments - will set empty data later
            syorQuery = null as any
          }
        } else if (user?.role === 'peneraju_pemeriksaan' && user?.sector) {
          // Peneraju Pemeriksaan: see Perakuan Menteri created by users in their sector
          const { data: usersInSector } = await supabase
            .from('users')
            .select('id')
            .eq('sector', user.sector)
          
          if (usersInSector && usersInSector.length > 0) {
            const userIds = usersInSector.map(u => u.id)
            syorQuery = syorQuery.in('created_by', userIds)
          } else {
            // No users in sector - will set empty data later
            syorQuery = null as any
          }
        }

        const { data: syorData, error: syorError } = syorQuery 
          ? await syorQuery.order('created_at', { ascending: false }).limit(10)
          : { data: [], error: null }

        if (syorError) throw syorError

        // Also fetch ALL Perakuan Menteri data for modal (without limit)
        let allSyorQuery = supabase
          .from('syor')
          .select(`
            *,
            creator:created_by(name, sector),
            department:assigned_to_department(name, code, sector),
            jpn:assigned_to_jpn(name, state),
            status_tracking(
              *,
              assigned_department:department_id(id, name, code),
              assigned_jpn:jpn_id(id, name, state)
            )
          `)

        // Apply same role-based filtering for all Perakuan Menteri
        if (user?.role === 'penyelaras_bahagian' && user?.department_id) {
          const { data: syorIds } = await supabase
            .from('status_tracking')
            .select('syor_id')
            .eq('department_id', user.department_id)
          
          if (syorIds && syorIds.length > 0) {
            const ids = syorIds.map(s => s.syor_id)
            allSyorQuery = allSyorQuery.in('id', ids)
          } else {
            allSyorQuery = null as any
          }
        } else if ((user?.role === 'penyelaras_jpn' || user?.role === 'penyelaras_jnn') && user?.jpn_id) {
          // Use same jpnIdsToFilter computed above (stored in computedJnnJpnIds local var)
          const jpnIdsToFilter = (user?.role === 'penyelaras_jnn' && computedJnnJpnIds.length > 0)
            ? computedJnnJpnIds
            : [user.jpn_id]
          const { data: syorIds } = await supabase
            .from('status_tracking')
            .select('syor_id')
            .in('jpn_id', jpnIdsToFilter)
          
          if (syorIds && syorIds.length > 0) {
            const ids = syorIds.map(s => s.syor_id)
            allSyorQuery = allSyorQuery.in('id', ids)
          } else {
            allSyorQuery = null as any
          }
        } else if (user?.role === 'peneraju_pemeriksaan' && user?.sector) {
          // Reuse the same user filtering logic
          const { data: usersInSector } = await supabase
            .from('users')
            .select('id')
            .eq('sector', user.sector)
          
          if (usersInSector && usersInSector.length > 0) {
            const userIds = usersInSector.map(u => u.id)
            allSyorQuery = allSyorQuery.in('created_by', userIds)
          } else {
            allSyorQuery = null as any
          }
        }

        const { data: allSyorData, error: allSyorError } = allSyorQuery 
          ? await allSyorQuery.order('created_at', { ascending: false })
          : { data: [], error: null }

        if (allSyorError) throw allSyorError

        // Calculate dashboard statistics from allSyorData (which includes status_tracking)
        const totalSyor = allSyorData?.length || 0
        const statusCounts = { belum_selesai: 0, dalam_tindakan: 0, selesai: 0 }
        let totalWeight = 0
        let weightCount = 0

        // Calculate stats using user-scoped status
        allSyorData?.forEach((syor) => {
          const status = getSyorStatusForUser(
            syor.status_tracking,
            user?.role || '',
            user?.department_id,
            user?.jpn_id,
            computedJnnJpnIds.length > 0 ? computedJnnJpnIds : null
          )
          
          // Count overall status for this syor
          if (status in statusCounts) {
            statusCounts[status as keyof typeof statusCounts]++
          }
          
          // Weight: average per-entity weight
          const sortedST = Array.isArray(syor.status_tracking)
            ? [...syor.status_tracking].sort((a, b) => {
                const dateA = a?.updated_at ? new Date(a.updated_at).getTime() : 0
                const dateB = b?.updated_at ? new Date(b.updated_at).getTime() : 0
                return dateB - dateA
              })
            : []
          const latestOverall = sortedST[0] || null
          if (latestOverall?.weight !== undefined) {
            totalWeight += latestOverall.weight
            weightCount++
          }
        })

        const avgWeight = weightCount > 0 ? totalWeight / weightCount : 0

        const calculatedStats: DashboardStats = {
          total_syor: totalSyor,
          selesai: statusCounts.selesai,
          dalam_tindakan: statusCounts.dalam_tindakan,
          belum_selesai: statusCounts.belum_selesai,
          overdue: 0, // Calculate based on due dates
          avg_completion_time: avgWeight,
          department_performance: []
        }

        setStats(calculatedStats)
        setRecentSyor(syorData || [])
        setAllSyor(allSyorData || []) // Store all syor for modal filtering

        // Build entity-level assignment stats for admin/peneraju
        if (user?.role === 'admin' || user?.role === 'peneraju_pemeriksaan') {
          const entityRows: EntityAssignmentRow[] = []
          const entitySeenMap = new Map<string, string>() // key → latest status

          // First pass: collect latest status per entity per syor
          for (const syor of allSyorData || []) {
            if (!Array.isArray(syor.status_tracking)) continue
            const sorted = [...syor.status_tracking].sort(
              (a: any, b: any) => new Date(b?.updated_at || 0).getTime() - new Date(a?.updated_at || 0).getTime()
            )
            const seenEntity = new Set<string>()
            for (const st of sorted) {
              const entityKey = st.assigned_jpn?.id
                ? `jpn-${st.assigned_jpn.id}`
                : st.assigned_department?.id
                ? `dept-${st.assigned_department.id}`
                : null
              if (!entityKey) continue
              const rowKey = `${syor.id}::${entityKey}`
              if (seenEntity.has(entityKey)) continue
              seenEntity.add(entityKey)
              const entityName = st.assigned_jpn
                ? `${st.assigned_jpn.name}${st.assigned_jpn.state ? ` (${st.assigned_jpn.state})` : ''}`
                : st.assigned_department
                ? `${st.assigned_department.name}${st.assigned_department.code ? ` (${st.assigned_department.code})` : ''}`
                : '-'
              entityRows.push({
                syorId: syor.id,
                syorTitle: syor.title || '-',
                entityName,
                entityType: st.assigned_jpn ? 'jpn' : 'bahagian',
                status: st.status || 'belum_selesai',
                updatedAt: st.updated_at || null,
              })
            }
          }
          setAllEntityRows(entityRows)
          const eStats: EntityAssignmentStats = {
            total: entityRows.length,
            selesai: entityRows.filter(r => r.status === 'selesai').length,
            dalam_tindakan: entityRows.filter(r => r.status === 'dalam_tindakan').length,
            belum_selesai: entityRows.filter(r => r.status === 'belum_selesai').length,
          }
          setEntityStats(eStats)
        }

      } catch (err) {
        console.error('Dashboard data fetch error:', err)
        const errorMessage = err instanceof Error 
          ? `${err.message}\n\nStack: ${err.stack?.substring(0, 200)}` 
          : 'Unknown error occurred'
        setError(errorMessage)
      } finally {
        setLoading(false)
      }
    }

    if (user) {
      fetchDashboardData()
    }
  }, [user])

  // ── Derived: search-filtered syor list ────────────────────────────────────
  const dashFiltered = useMemo(() => {
    const getDashAssignedNamesLocal = (s: any): string => {
      const jpns = Array.isArray(s.status_tracking)
        ? s.status_tracking.filter((st: any) => st.assigned_jpn).map((st: any) => st.assigned_jpn?.name || '')
        : []
      const depts = Array.isArray(s.status_tracking)
        ? s.status_tracking.filter((st: any) => st.assigned_department).map((st: any) => st.assigned_department?.name || '')
        : []
      return [...new Set([...jpns, ...depts])].join(' ')
    }
    return allSyor.filter(s => {
      const tOk = !dashSearchTitle || (s.title || '').toLowerCase().includes(dashSearchTitle.toLowerCase())
      const sOk = !dashSearchSektor || (s.creator?.sector || '').toLowerCase().includes(dashSearchSektor.toLowerCase())
      const aOk = !dashSearchTugasan || getDashAssignedNamesLocal(s).toLowerCase().includes(dashSearchTugasan.toLowerCase())
      return tOk && sOk && aOk
    })
  }, [allSyor, dashSearchTitle, dashSearchSektor, dashSearchTugasan])

  // ── Derived: per-syor status counts from filtered list ────────────────────
  const displayStats = useMemo(() => {
    if (!stats) return null
    const zoneIds = sameStateJpnIds.length > 0 ? sameStateJpnIds : null

    // JNN with multiple JPNs in zone: count per-JPN-assignment (each JPN entry counted separately).
    // e.g. JNN WP KL covers WP KL (18 assignments) + WP Putrajaya (14 assignments) = 32 total.
    // This matches the admin per-JPN monitoring cards.
    if (user?.role === 'penyelaras_jnn') {
      const source = (dashSearchTitle || dashSearchSektor || dashSearchTugasan) ? dashFiltered : allSyor
      let total = 0, selesai = 0, dalam_tindakan = 0, belum_selesai = 0
      for (const s of source) {
        const trackings: any[] = s.status_tracking || []
        // Get latest status entry per zone JPN for this syor
        const latestByJpn = new Map<string, any>()
        for (const st of trackings) {
          const jid = st.assigned_jpn?.id
          const jname = st.assigned_jpn?.name?.toLowerCase() || ''
          if (!jid) continue
          if (zoneIds ? !zoneIds.includes(jid) : jid !== user?.jpn_id) continue
          // If search tugasan active, filter by entityName
          if (dashSearchTugasan && !jname.includes(dashSearchTugasan.toLowerCase())) continue
          const existing = latestByJpn.get(jid)
          if (!existing || new Date(st.updated_at || 0) > new Date(existing.updated_at || 0)) {
            latestByJpn.set(jid, st)
          }
        }
        // Each zone JPN assignment counts as one unit
        for (const entry of latestByJpn.values()) {
          total++
          const st = entry?.status || 'belum_selesai'
          if (st === 'selesai') selesai++
          else if (st === 'dalam_tindakan') dalam_tindakan++
          else belum_selesai++
        }
      }
      return { ...stats, total_syor: total, selesai, dalam_tindakan, belum_selesai }
    }

    // Non-JNN: per-syor counting (only recompute when search is active)
    const isFiltered = dashSearchTitle || dashSearchSektor || dashSearchTugasan
    if (!isFiltered) return stats
    let selesai = 0, dalam_tindakan = 0, belum_selesai = 0
    for (const s of dashFiltered) {
      const st = getSyorStatusForUser(
        s.status_tracking, user?.role || '',
        user?.department_id, user?.jpn_id,
        null
      )
      if (st === 'selesai') selesai++
      else if (st === 'dalam_tindakan') dalam_tindakan++
      else belum_selesai++
    }
    return { ...stats, total_syor: dashFiltered.length, selesai, dalam_tindakan, belum_selesai }
  }, [dashFiltered, allSyor, stats, user, sameStateJpnIds, dashSearchTitle, dashSearchSektor, dashSearchTugasan])

  // ── Derived: per-entity rows from filtered list ───────────────────────────
  const displayEntityRows = useMemo(() => {
    const isFiltered = dashSearchTitle || dashSearchSektor || dashSearchTugasan
    // Step 1: get syor IDs that match title+sektor search (from dashFiltered)
    const matchingSyorIds = isFiltered
      ? new Set(dashFiltered.map((s: any) => s.id))
      : null

    // Step 2: filter allEntityRows to matching syor (if filtered)
    let rows = isFiltered
      ? allEntityRows.filter(r => matchingSyorIds.has(r.syorId))
      : allEntityRows

    // Step 3: if tugasan search is active, further narrow to only the matching entity
    if (dashSearchTugasan) {
      rows = rows.filter(r =>
        r.entityName.toLowerCase().includes(dashSearchTugasan.toLowerCase())
      )
    }

    // Step 4: For each (syorId + entityId), only keep the latest updated_at row
    const latestMap = new Map<string, typeof rows[0]>()
    for (const row of rows) {
      // Key: syorId + entityId (JPN or Bahagian)
      const entityKey = row.entityType === 'jpn'
        ? `syor-${row.syorId}-jpn-${row.entityId}`
        : `syor-${row.syorId}-dept-${row.entityId}`
      const existing = latestMap.get(entityKey)
      if (!existing || new Date(row.updatedAt || 0) > new Date(existing.updatedAt || 0)) {
        latestMap.set(entityKey, row)
      }
    }
    return Array.from(latestMap.values())
  }, [dashFiltered, allEntityRows, dashSearchTitle, dashSearchSektor, dashSearchTugasan])

  const displayEntityStats = useMemo(() => {
    if (!entityStats) return null
    const isFiltered = dashSearchTitle || dashSearchSektor || dashSearchTugasan
    if (!isFiltered) return entityStats
    return {
      total: displayEntityRows.length,
      selesai: displayEntityRows.filter(r => r.status === 'selesai').length,
      dalam_tindakan: displayEntityRows.filter(r => r.status === 'dalam_tindakan').length,
      belum_selesai: displayEntityRows.filter(r => r.status === 'belum_selesai').length,
    }
  }, [displayEntityRows, entityStats, dashSearchTitle, dashSearchSektor, dashSearchTugasan])

  // Show loading if either auth is loading or data is loading
  if (authLoading || loading) {
    return (
      <div className="min-h-screen overflow-x-clip">
        <DashboardHeader />
        <PageContainer>
          <Skeleton className="h-7 w-48" />
          <Skeleton className="mt-2 h-4 w-80" />
          <div className="mt-6 grid grid-cols-2 gap-3 lg:grid-cols-4">
            {[0, 1, 2, 3].map((i) => (
              <Skeleton key={i} className="h-[104px] rounded-xl" />
            ))}
          </div>
          <div className="mt-6 grid gap-4 lg:grid-cols-3">
            <Skeleton className="h-72 rounded-xl" />
            <Skeleton className="h-72 rounded-xl lg:col-span-2" />
          </div>
          <p className="mt-4 flex items-center gap-2 text-[0.8125rem] text-ink-muted">
            <Spinner /> {authLoading ? 'Mengesahkan pengguna…' : 'Memuat data dashboard…'}
          </p>
        </PageContainer>
      </div>
    )
  }

  if (error) {
    return (
      <div className="flex min-h-screen items-center justify-center p-4">
        <div className="w-full max-w-md rounded-2xl border border-line bg-panel p-6">
          <Alert tone="bad" title="Ralat memuat dashboard">
            <pre className="mt-1 whitespace-pre-wrap break-all font-mono text-xs">{error}</pre>
          </Alert>
          <Link href="/" className={`${buttonVariants({ variant: 'secondary' })} mt-4 w-full`}>
            Kembali ke laman utama
          </Link>
        </div>
      </div>
    )
  }

  // Guard: user jadi null semasa logout transition (sebelum Next.js redirect selesai)
  if (!user) return null

  const completionPercentage = displayEntityStats && displayEntityStats.total > 0
    ? Math.round((displayEntityStats.selesai / displayEntityStats.total) * 100)
    : displayStats && displayStats.total_syor > 0
      ? Math.round((displayStats.selesai / displayStats.total_syor) * 100)
      : 0

  // Breakdown that drives the ring (same source as completionPercentage)
  const ring = displayEntityStats && displayEntityStats.total > 0
    ? { total: displayEntityStats.total, selesai: displayEntityStats.selesai, dalam: displayEntityStats.dalam_tindakan, belum: displayEntityStats.belum_selesai, unit: 'tugasan' }
    : { total: displayStats?.total_syor ?? 0, selesai: displayStats?.selesai ?? 0, dalam: displayStats?.dalam_tindakan ?? 0, belum: displayStats?.belum_selesai ?? 0, unit: 'Perakuan Menteri' }

  const scope = (() => {
    if (user?.role === 'penyelaras_bahagian' && userDetails?.department)
      return <Badge tone="brand"><Building2 className="size-3" aria-hidden="true" />Bahagian: {userDetails.department.name}</Badge>
    if (user?.role === 'penyelaras_jpn' && userDetails?.jpn)
      return <Badge tone="brand"><Building2 className="size-3" aria-hidden="true" />JPN: {userDetails.jpn.name}, {userDetails.jpn.state}</Badge>
    if (user?.role === 'penyelaras_jnn' && userDetails?.jpn)
      return (
        <>
          <Badge tone="brand"><Building2 className="size-3" aria-hidden="true" />JPN: {userDetails.jpn.name}, {userDetails.jpn.state}</Badge>
          <Badge tone="neutral"><Eye className="size-3" aria-hidden="true" />Lihat sahaja</Badge>
        </>
      )
    if (user?.role === 'peneraju_pemeriksaan' && userDetails?.sector)
      return <Badge tone="brand"><Target className="size-3" aria-hidden="true" />Sektor: {userDetails.sector}</Badge>
    if (user?.role === 'peneraju_pemeriksaan')
      return <Badge tone="warn" dot>Sektor belum ditetapkan, hubungi admin</Badge>
    if (user?.role === 'admin') return <Badge tone="brand"><ShieldCheck className="size-3" aria-hidden="true" />Admin · akses penuh</Badge>
    if (user?.role === 'pemantau') return <Badge tone="neutral"><Eye className="size-3" aria-hidden="true" />Pemantau · lihat semua data</Badge>
    return null
  })()

  const isFiltered = Boolean(dashSearchTitle || dashSearchSektor || dashSearchTugasan)
  const RING_R = 52
  const RING_C = 2 * Math.PI * RING_R

  return (
    <div className="min-h-screen overflow-x-clip">
      <DashboardHeader />
      <PageContainer>
        <div className="relative">
          <div aria-hidden="true" className="pointer-events-none absolute -top-24 left-1/3 h-56 w-[36rem] -translate-x-1/2 rounded-full bg-brand/15 blur-3xl" />
          <PageHeader
            className="relative"
            title="Dashboard"
            meta={scope}
            description="Pemantauan status tindakan Perakuan Menteri dan maklum balas Bahagian / JPN."
            actions={
              isFiltered ? (
                <Badge tone="warn" dot>Dashboard ditapis mengikut carian</Badge>
              ) : undefined
            }
          />
        </div>

        {/* Status keseluruhan PM */}
        {displayStats && (
          <section className="mb-6">
            <SectionTitle title="Status keseluruhan Perakuan Menteri" hint="Selesai = semua JPN/Bahagian yang ditugaskan telah memberi respons" />
            <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
              <StatTile
                className="rise"
                label="Jumlah Perakuan Menteri"
                value={displayStats.total_syor}
                tone="brand"
                footnote="Klik untuk senarai penuh"
                hint="Jumlah keseluruhan Perakuan Menteri yang telah didaftarkan dalam sistem."
                onClick={() => handleScoreCardClick('all', 'Semua Perakuan Menteri')}
              />
              <StatTile
                className="rise rise-1"
                label="Selesai"
                value={displayStats.selesai}
                tone="ok"
                aside={`${pct(displayStats.selesai, displayStats.total_syor)}%`}
                percent={pct(displayStats.selesai, displayStats.total_syor)}
                hint="Kesemua JPN/Bahagian yang ditugaskan telah mengemukakan respons muktamad. Klik untuk lihat senarai."
                onClick={() => handleScoreCardClick('selesai', 'Senarai Perakuan Menteri Selesai')}
              />
              <StatTile
                className="rise rise-2"
                label="Dalam tindakan"
                value={displayStats.dalam_tindakan}
                tone="warn"
                aside={`${pct(displayStats.dalam_tindakan, displayStats.total_syor)}%`}
                percent={pct(displayStats.dalam_tindakan, displayStats.total_syor)}
                hint="Sekurang-kurangnya satu JPN/Bahagian telah memberi respons tetapi belum selesai sepenuhnya. Klik untuk lihat senarai."
                onClick={() => handleScoreCardClick('dalam_tindakan', 'Senarai Perakuan Menteri Dalam Tindakan')}
              />
              <StatTile
                className="rise rise-3"
                label="Belum diambil tindakan"
                value={displayStats.belum_selesai}
                tone="bad"
                aside={`${pct(displayStats.belum_selesai, displayStats.total_syor)}%`}
                percent={pct(displayStats.belum_selesai, displayStats.total_syor)}
                hint="Belum ada sebarang respons daripada mana-mana JPN/Bahagian yang ditugaskan. Klik untuk lihat senarai."
                onClick={() => handleScoreCardClick('belum_selesai', 'Senarai Perakuan Menteri Belum Diambil Tindakan')}
              />
            </div>
          </section>
        )}

        {/* Entity-level Assignment Scorecard — admin & peneraju only */}
        {displayEntityStats && (user?.role === 'admin' || user?.role === 'peneraju_pemeriksaan') && (
          <section className="mb-6">
            <SectionTitle title="Status mengikut tugasan" hint="Kiraan individu bagi setiap JPN/Bahagian yang ditugaskan" />
            <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
              <StatTile
                label="Jumlah tugasan"
                value={displayEntityStats.total}
                tone="brand"
                footnote="Satu syor boleh ada banyak tugasan"
                hint="Jumlah tugasan yang diagihkan kepada JPN dan Bahagian merentasi semua syor. Klik untuk lihat senarai."
                onClick={() => handleEntityCardClick('all', 'Semua Tugasan Entiti')}
              />
              <StatTile
                label="Selesai"
                value={displayEntityStats.selesai}
                tone="ok"
                aside={`${pct(displayEntityStats.selesai, displayEntityStats.total)}%`}
                percent={pct(displayEntityStats.selesai, displayEntityStats.total)}
                hint="Tugasan JPN/Bahagian yang telah selesai memberi respons. Klik untuk lihat senarai."
                onClick={() => handleEntityCardClick('selesai', 'Tugasan Entiti — Selesai')}
              />
              <StatTile
                label="Dalam tindakan"
                value={displayEntityStats.dalam_tindakan}
                tone="warn"
                aside={`${pct(displayEntityStats.dalam_tindakan, displayEntityStats.total)}%`}
                percent={pct(displayEntityStats.dalam_tindakan, displayEntityStats.total)}
                hint="Respons telah dikemukakan tetapi belum ditanda selesai. Klik untuk lihat senarai."
                onClick={() => handleEntityCardClick('dalam_tindakan', 'Tugasan Entiti — Dalam Tindakan')}
              />
              <StatTile
                label="Belum diambil tindakan"
                value={displayEntityStats.belum_selesai}
                tone="bad"
                aside={`${pct(displayEntityStats.belum_selesai, displayEntityStats.total)}%`}
                percent={pct(displayEntityStats.belum_selesai, displayEntityStats.total)}
                hint="Tugasan yang langsung belum ada sebarang tindak balas. Klik untuk lihat senarai."
                onClick={() => handleEntityCardClick('belum_selesai', 'Tugasan Entiti — Belum Diambil Tindakan')}
              />
            </div>
          </section>
        )}

        <div className="grid gap-4 lg:grid-cols-3">
          <div className="flex flex-col gap-4">
            {/* Peratus selesai */}
            <Card>
              <CardHeader title="Peratus selesai keseluruhan" description={`Dikira daripada ${ring.total} ${ring.unit}`} />
              <CardBody>
                <div className="flex items-center gap-6">
                  <div className="relative size-[132px] shrink-0">
                    <svg viewBox="0 0 120 120" className="size-full -rotate-90" aria-hidden="true">
                      <defs>
                        <linearGradient id="ringGrad" x1="0" y1="0" x2="1" y2="1">
                          <stop offset="0%" stopColor="var(--brand)" />
                          <stop offset="100%" stopColor="var(--ok)" />
                        </linearGradient>
                      </defs>
                      <circle cx="60" cy="60" r={RING_R} fill="none" stroke="var(--line)" strokeWidth="10" />
                      <circle
                        cx="60"
                        cy="60"
                        r={RING_R}
                        fill="none"
                        stroke="url(#ringGrad)"
                        strokeWidth="10"
                        strokeLinecap="round"
                        strokeDasharray={RING_C}
                        strokeDashoffset={RING_C * (1 - completionPercentage / 100)}
                        className="transition-[stroke-dashoffset] duration-1000 ease-out"
                      />
                    </svg>
                    <div className="absolute inset-0 flex flex-col items-center justify-center">
                      <span className="tabular text-[1.875rem] font-semibold leading-none text-ink">{completionPercentage}%</span>
                      <span className="mt-1 text-[0.6875rem] uppercase tracking-wider text-ink-muted">selesai</span>
                    </div>
                  </div>
                  <dl className="min-w-0 flex-1 space-y-2.5 text-[0.8125rem]">
                    {[
                      { label: 'Selesai', n: ring.selesai, dot: 'bg-ok' },
                      { label: 'Dalam tindakan', n: ring.dalam, dot: 'bg-warn' },
                      { label: 'Belum tindakan', n: ring.belum, dot: 'bg-bad' },
                    ].map((r) => (
                      <div key={r.label} className="flex items-center justify-between gap-2">
                        <dt className="flex items-center gap-2 text-ink-muted">
                          <span className={`size-2 rounded-[2px] ${r.dot}`} aria-hidden="true" />
                          {r.label}
                        </dt>
                        <dd className="tabular font-medium text-ink">{r.n}</dd>
                      </div>
                    ))}
                  </dl>
                </div>
                {ring.total > 0 && (
                  <div className="mt-5 flex h-2 overflow-hidden rounded-full bg-line" aria-hidden="true">
                    <div className="bg-ok" style={{ width: `${(ring.selesai / ring.total) * 100}%` }} />
                    <div className="bg-warn" style={{ width: `${(ring.dalam / ring.total) * 100}%` }} />
                    <div className="bg-bad" style={{ width: `${(ring.belum / ring.total) * 100}%` }} />
                  </div>
                )}
              </CardBody>
            </Card>

            {/* Pesan Pentadbir — visible to penyelaras only */}
            {isPenyelarasRole && (
              <Card>
                <CardHeader
                  title={<span className="flex items-center gap-2"><Megaphone className="size-4 text-brand-ink" aria-hidden="true" />Pesan pentadbir</span>}
                  action={pesanPentadbir.some(n => !n.read) ? <Badge tone="warn" dot>{pesanPentadbir.filter(n => !n.read).length} baharu</Badge> : undefined}
                />
                <CardBody>
                  {pesanLoading ? (
                    <p className="flex items-center gap-2 py-2 text-[0.8125rem] text-ink-muted"><Spinner /> Memuatkan…</p>
                  ) : pesanPentadbir.length === 0 ? (
                    <p className="text-[0.8125rem] text-ink-muted">Tiada pesan daripada pentadbir.</p>
                  ) : (
                    <div className="max-h-72 space-y-2 overflow-y-auto pr-1">
                      {pesanPentadbir.map(n => (
                        <button
                          type="button"
                          key={n.id}
                          onClick={() => !n.read && markPesanRead(n.id)}
                          className={`block w-full rounded-lg border p-3 text-left transition-colors ${
                            n.read ? 'border-line bg-sunken/60 opacity-70' : 'border-warn/40 bg-warn-soft hover:border-warn/60'
                          }`}
                        >
                          <div className="flex items-start gap-2">
                            {!n.read && <span className="mt-1.5 size-2 shrink-0 rounded-full bg-warn" aria-hidden="true" />}
                            <div className="min-w-0 flex-1">
                              <p className={`text-[0.8125rem] font-semibold leading-snug ${n.read ? 'text-ink' : 'text-warn-ink'}`}>{n.title}</p>
                              <p className="mt-1 whitespace-pre-line text-xs leading-relaxed text-ink-muted">{n.message}</p>
                              <p className="mt-1.5 text-xs text-ink-faint">
                                {new Date(n.created_at).toLocaleString('ms-MY', { dateStyle: 'short', timeStyle: 'short' })}
                                {!n.read && <span className="ml-2 text-warn-ink/80">Klik untuk tandakan dibaca</span>}
                              </p>
                            </div>
                          </div>
                        </button>
                      ))}
                    </div>
                  )}
                </CardBody>
              </Card>
            )}
          </div>

          {/* Perakuan Menteri terkini */}
          <Card className="lg:col-span-2">
            <CardHeader title="Perakuan Menteri terkini" description="Klik mana-mana syor untuk lihat butiran lengkap" />
            <div className="grid grid-cols-1 gap-2 border-b border-line px-5 pb-4 sm:grid-cols-3">
              <Input
                aria-label="Cari nama syor"
                icon={<Search />}
                placeholder="Cari nama syor…"
                value={dashSearchTitle}
                onChange={e => { setDashSearchTitle(e.target.value); setDashPage(1) }}
                className="h-9"
              />
              <Input
                aria-label="Sektor peneraju"
                icon={<Building2 />}
                placeholder="Sektor peneraju…"
                value={dashSearchSektor}
                onChange={e => { setDashSearchSektor(e.target.value); setDashPage(1) }}
                className="h-9"
              />
              <Input
                aria-label="Penerima tugasan"
                icon={<Users />}
                placeholder="Penerima tugasan…"
                value={dashSearchTugasan}
                onChange={e => { setDashSearchTugasan(e.target.value); setDashPage(1) }}
                className="h-9"
              />
            </div>
            <CardBody className="pt-4">
              {(() => {
                // Use memo-computed dashFiltered (also drives stat cards)
                // Group by title
                const dashGrouped = dashFiltered.reduce<{ title: string; syors: any[] }[]>((acc, item) => {
                  const existing = acc.find(g => g.title === item.title)
                  if (existing) { existing.syors.push(item) } else { acc.push({ title: item.title, syors: [item] }) }
                  return acc
                }, [])
                const dashTotalPages = Math.max(1, Math.ceil(dashGrouped.length / DASH_PAGE_SIZE))
                const dashSafePage = Math.min(dashPage, dashTotalPages)
                const dashPaginatedGroups = dashGrouped.slice((dashSafePage - 1) * DASH_PAGE_SIZE, dashSafePage * DASH_PAGE_SIZE)
                return (
                  <>
                    {dashGrouped.length > 0 && (
                      <p className="mb-3 text-xs text-ink-muted tabular">
                        {dashGrouped.length} pemeriksaan · {dashFiltered.length} syor{isFiltered ? ' · ditapis' : ''} · halaman {dashSafePage}/{dashTotalPages}
                      </p>
                    )}
                    <div className="space-y-3">
                      {dashPaginatedGroups.map((group, groupIdx) => {
                        const globalGroupIdx = (dashSafePage - 1) * DASH_PAGE_SIZE + groupIdx + 1
                        return (
                          <div key={`dash-group-${groupIdx}`} className="overflow-hidden rounded-xl border border-line">
                            {/* Group header */}
                            <div className="flex items-center gap-3 border-b border-line bg-sunken px-4 py-2.5">
                              <span className="tabular flex size-6 shrink-0 items-center justify-center rounded-md bg-brand-soft text-xs font-semibold text-brand-ink">
                                {globalGroupIdx}
                              </span>
                              <h3 className="flex-1 text-[0.8125rem] font-semibold leading-snug text-ink">{group.title}</h3>
                              {group.syors.length > 1 && <Badge tone="neutral" className="tabular">{group.syors.length} syor</Badge>}
                            </div>
                            {/* Sub-items */}
                            <div className="divide-y divide-line">
                              {group.syors.map((syor: any, syorIdx: number) => {
                                // Use state for rendering; fall back to ref if state hasn't updated yet
                                const zoneIds = sameStateJpnIds.length > 0
                                  ? sameStateJpnIds
                                  : sameStateJpnIdsRef.current.length > 0
                                  ? sameStateJpnIdsRef.current
                                  : [user?.jpn_id]
                                const statusType = getSyorStatusForUser(
                                  syor.status_tracking, user?.role || '',
                                  user?.department_id, user?.jpn_id,
                                  user?.role === 'penyelaras_jnn' ? zoneIds : null
                                )
                                const today = new Date()
                                const responseDeadline = syor.response_deadline ? new Date(syor.response_deadline) : null
                                const daysUntilDeadline = responseDeadline
                                  ? Math.ceil((responseDeadline.getTime() - today.getTime()) / (1000 * 60 * 60 * 24))
                                  : null
                                const isCompleted = statusType === 'selesai'
                                const isOverdue = daysUntilDeadline !== null && daysUntilDeadline < 0 && statusType === 'belum_selesai'
                                const isOverdueInAction = daysUntilDeadline !== null && daysUntilDeadline < 0 && statusType === 'dalam_tindakan'
                                const isUrgent = daysUntilDeadline !== null && daysUntilDeadline <= 3 && daysUntilDeadline >= 0 && !isCompleted
                                const isApproaching = daysUntilDeadline !== null && daysUntilDeadline <= 7 && daysUntilDeadline > 3 && !isCompleted

                                const isRestricted = user?.role === 'penyelaras_bahagian' || user?.role === 'penyelaras_jpn' || user?.role === 'penyelaras_jnn'
                                const visible = Array.isArray(syor.status_tracking)
                                  ? syor.status_tracking.filter((st: any) => {
                                      if (!isRestricted) return true
                                      if (user?.role === 'penyelaras_bahagian') return st.assigned_department?.id === user.department_id
                                      if (user?.role === 'penyelaras_jpn') return st.assigned_jpn?.id === user.jpn_id
                                      if (user?.role === 'penyelaras_jnn') return zoneIds.includes(st.assigned_jpn?.id)
                                      return true
                                    })
                                  : []
                                const assignedNames = [
                                  ...visible.filter((st: any) => st.assigned_jpn).map((st: any) => st.assigned_jpn?.name),
                                  ...visible.filter((st: any) => st.assigned_department).map((st: any) => st.assigned_department?.name),
                                ].filter((n: any, i: number, a: any[]) => n && a.indexOf(n) === i)

                                return (
                                  <button
                                    type="button"
                                    key={syor.id}
                                    className={`flex w-full items-start justify-between gap-3 px-4 py-3 text-left transition-colors hover:bg-sunken ${urgencyEdge(isOverdue, isOverdueInAction, isUrgent, isApproaching)}`}
                                    onClick={() => handleSyorClick(syor.id)}
                                  >
                                    <div className="min-w-0 flex-1">
                                      {(group.syors.length > 1 || daysUntilDeadline !== null) && (
                                        <div className="mb-1.5 flex flex-wrap items-center gap-1.5 empty:hidden">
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
                                      <div className="flex flex-wrap items-center gap-1.5 text-[0.8125rem] text-ink-muted">
                                        <span>Ditugaskan kepada:</span>
                                        {assignedNames.length > 0
                                          ? assignedNames.map((name: string, i: number) => (
                                              <EntityChip
                                                key={i}
                                                name={name}
                                                highlight={Boolean(dashSearchTugasan && name?.toLowerCase().includes(dashSearchTugasan.toLowerCase()))}
                                              />
                                            ))
                                          : <span className="italic text-ink-faint">Tidak ditetapkan</span>}
                                      </div>
                                      {syor.creator && (
                                        <p className="mt-1 text-xs text-ink-muted">
                                          Dicipta oleh <span className="text-ink">{syor.creator.name}</span>
                                          {syor.creator.sector && <span> · {syor.creator.sector}</span>}
                                        </p>
                                      )}
                                      <div className="mt-1 flex flex-wrap gap-x-4 gap-y-0.5 text-xs text-ink-muted tabular">
                                        {responseDeadline && (
                                          <span className={isOverdue ? 'font-semibold text-bad-ink' : isOverdueInAction || isUrgent ? 'font-medium text-warn-ink' : ''}>
                                            Maklum balas: {responseDeadline.toLocaleDateString('ms-MY')}
                                          </span>
                                        )}
                                        <span>Jangkaan tindakan: {new Date(syor.due_date).toLocaleDateString('ms-MY')}</span>
                                      </div>
                                    </div>
                                    <div className="flex shrink-0 items-center gap-2">
                                      <StatusBadge status={statusType as StatusType} />
                                      <ChevronRight className="size-4 text-ink-faint" aria-hidden="true" />
                                    </div>
                                  </button>
                                )
                              })}
                            </div>
                          </div>
                        )
                      })}
                    </div>

                    {/* Pagination */}
                    {dashTotalPages > 1 && (
                      <nav className="mt-4 flex flex-wrap items-center justify-center gap-1.5" aria-label="Halaman">
                        <Button variant="secondary" size="sm" onClick={() => setDashPage(p => Math.max(1, p - 1))} disabled={dashSafePage === 1}>
                          <ChevronLeft aria-hidden="true" /> Sebelum
                        </Button>
                        {Array.from({ length: dashTotalPages }, (_, i) => i + 1)
                          .filter(p => p === 1 || p === dashTotalPages || Math.abs(p - dashSafePage) <= 1)
                          .reduce<(number | '...')[]>((acc, p, i, arr) => {
                            if (i > 0 && (p as number) - (arr[i - 1] as number) > 1) acc.push('...')
                            acc.push(p)
                            return acc
                          }, [])
                          .map((p, i) =>
                            p === '...' ? (
                              <span key={`de-${i}`} className="px-1 text-ink-faint">…</span>
                            ) : (
                              <Button
                                key={p}
                                size="sm"
                                variant={dashSafePage === p ? 'primary' : 'ghost'}
                                aria-current={dashSafePage === p ? 'page' : undefined}
                                className="tabular min-w-8"
                                onClick={() => setDashPage(p as number)}
                              >
                                {p}
                              </Button>
                            )
                          )}
                        <Button variant="secondary" size="sm" onClick={() => setDashPage(p => Math.min(dashTotalPages, p + 1))} disabled={dashSafePage === dashTotalPages}>
                          Seterusnya <ChevronRight aria-hidden="true" />
                        </Button>
                      </nav>
                    )}

                    {dashFiltered.length === 0 && (
                      <EmptyState
                        icon={<FileText />}
                        title={
                          user?.role === 'penyelaras_bahagian'
                            ? 'Tiada Perakuan Menteri ditugaskan kepada bahagian anda lagi.'
                            : user?.role === 'penyelaras_jpn'
                            ? 'Tiada Perakuan Menteri ditugaskan kepada JPN anda lagi.'
                            : isFiltered
                            ? 'Tiada rekod sepadan dengan carian.'
                            : 'Tiada Perakuan Menteri dijumpai.'
                        }
                        description={
                          (user?.role === 'penyelaras_bahagian' || user?.role === 'penyelaras_jpn')
                            ? `Anda hanya boleh melihat Perakuan Menteri yang ditugaskan kepada ${user.role === 'penyelaras_bahagian' ? 'bahagian' : 'JPN'} anda.`
                            : undefined
                        }
                      />
                    )}
                  </>
                )
              })()}
            </CardBody>
          </Card>
        </div>
      </PageContainer>

      {/* Modal for showing syor by status */}
      <SyorModal
        isOpen={modalState.isOpen}
        onClose={closeModal}
        title={modalState.title}
        syorList={modalState.syorList}
        status={modalState.status}
        currentUser={user ? { ...user, sameStateJpnIds } : user}
      />

      {/* Entity Assignment Modal */}
      {entityModalState.isOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4" role="dialog" aria-modal="true" aria-labelledby="entity-modal-title">
          <button type="button" aria-label="Tutup" className="absolute inset-0 bg-black/70 backdrop-blur-sm" onClick={closeEntityModal} />
          <div className="relative flex max-h-[85vh] w-full max-w-2xl flex-col overflow-hidden rounded-2xl border border-line bg-raised shadow-2xl">
            <div className="flex items-center justify-between gap-4 border-b border-line px-5 py-4">
              <div>
                <h2 id="entity-modal-title" className="text-base font-semibold text-ink">{entityModalState.title}</h2>
                <p className="mt-0.5 text-xs text-ink-muted tabular">{entityModalState.rows.length} rekod tugasan entiti</p>
              </div>
              <Button variant="ghost" size="icon" aria-label="Tutup" onClick={closeEntityModal}>
                <X aria-hidden="true" />
              </Button>
            </div>
            <div className="flex-1 space-y-2 overflow-y-auto p-4 sm:p-5">
              {entityModalState.rows.length === 0 ? (
                <EmptyState icon={<Inbox />} title="Tiada rekod ditemui." />
              ) : (
                entityModalState.rows.map((row, idx) => (
                  <div key={idx} className="flex items-start gap-3 rounded-lg border border-line bg-panel p-3">
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-[0.8125rem] font-medium text-ink" title={row.syorTitle}>{row.syorTitle}</p>
                      <div className="mt-1 flex flex-wrap items-center gap-2">
                        <EntityChip name={row.entityName} type={row.entityType === 'jpn' ? 'jpn' : 'bahagian'} />
                      </div>
                      {row.updatedAt && (
                        <p className="mt-1 text-xs text-ink-faint tabular">
                          Dikemas kini {new Date(row.updatedAt).toLocaleDateString('ms-MY', { day: '2-digit', month: 'short', year: 'numeric' })}
                        </p>
                      )}
                    </div>
                    <StatusBadge status={(row.status || 'belum_selesai') as StatusType} className="shrink-0" />
                  </div>
                ))
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  )
}
