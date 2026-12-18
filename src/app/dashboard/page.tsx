'use client'

import { useEffect, useState, useRef, useMemo } from 'react'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { supabase } from '@/lib/supabase'
import { useAuth } from '@/hooks/useAuthSimple'
import DashboardHeader from '@/components/DashboardHeader'
import type { Syor, StatusTracking, DashboardStats } from '@/types'
import { getStatusColor, getStatusText } from '@/lib/utils'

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

  if (!isOpen) return null

  return (
    <div className="fixed inset-0 bg-black bg-opacity-50 flex items-center justify-center z-50 p-2 sm:p-4">
      <div className="bg-slate-800 rounded-lg max-w-4xl w-full max-h-[90vh] sm:max-h-[80vh] overflow-hidden">
        <div className="px-4 sm:px-6 py-3 sm:py-4 border-b border-slate-700 flex items-center justify-between">
          <h2 className="text-lg sm:text-xl font-bold text-white">{title}</h2>
          <button
            onClick={onClose}
            className="text-slate-400 hover:text-white text-2xl"
          >
            ×
          </button>
        </div>
        <div className="p-4 sm:p-6 overflow-y-auto max-h-[70vh] sm:max-h-[60vh]">
          {syorList.length === 0 ? (
            <p className="text-slate-400 text-center py-8">Tiada Perakuan Menteri dengan status ini</p>
          ) : (
            <div className="space-y-4">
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
                
                return (
                  <div 
                    key={syor.id} 
                    className={`bg-slate-700/30 border rounded-lg p-4 hover:bg-slate-600/30 transition-colors cursor-pointer ${
                      isOverdue 
                        ? 'bg-red-500/10 border-red-500 border-l-4'
                        : isOverdueInAction
                        ? 'bg-yellow-500/10 border-yellow-500 border-l-4'
                        : isUrgent 
                        ? 'bg-orange-500/10 border-orange-500 border-l-4'
                        : isApproaching
                        ? 'bg-yellow-500/5 border-yellow-500/50 border-l-4'
                        : 'border-slate-600'
                    }`}
                    onClick={() => {
                      onClose(); // Close modal first
                      router.push(`/syor/${syor.id}`); // Use Next.js router
                    }}
                  >
                    <div className="flex items-start justify-between">
                      <div className="flex-1">
                        <div className="flex items-center gap-2 mb-2">
                          <h3 className="font-semibold text-white">{syor.title}</h3>
                          {isOverdue && (
                            <span className="text-xs px-2 py-1 bg-red-500/30 text-red-200 border-2 border-red-500 rounded-full font-bold animate-pulse shadow-lg shadow-red-500/50">
                              🔴 TERTUNGGAK ({Math.abs(daysUntilDeadline!)} hari lepas)
                            </span>
                          )}
                          {isOverdueInAction && (
                            <span className="text-xs px-2 py-1 bg-yellow-500/30 text-yellow-200 border-2 border-yellow-500 rounded-full font-bold animate-pulse shadow-lg shadow-yellow-500/50">
                              🟡 Masih dalam Tindakan
                            </span>
                          )}
                          {isUrgent && (
                            <span className="text-xs px-2 py-1 bg-orange-500/30 text-orange-200 border-2 border-orange-500 rounded-full font-bold animate-pulse shadow-lg shadow-orange-500/50">
                              ⚠️ SEGERA ({daysUntilDeadline} hari lagi)
                            </span>
                          )}
                          {isApproaching && (
                            <span className="text-xs px-2 py-1 bg-yellow-500/20 text-yellow-200 border border-yellow-500/30 rounded-full font-medium">
                              ⏰ {daysUntilDeadline} hari lagi
                            </span>
                          )}
                        </div>
                        {(() => {
                          const entities = getMyEntities(syor.status_tracking)
                          if (entities.length === 0) {
                            return (
                              <p className="text-sm text-slate-400 mb-2">
                                Ditugaskan Kepada: <span className="italic">Tidak ditetapkan</span>
                              </p>
                            )
                          }
                          if (entities.length === 1) {
                            return (
                              <p className="text-sm text-slate-300 mb-2">
                                Ditugaskan Kepada:{' '}
                                <span className={`font-medium ${entities[0].type === 'jpn' ? 'text-green-300' : 'text-blue-300'}`}>
                                  {entities[0].name}
                                </span>
                              </p>
                            )
                          }
                          return (
                            <div className="mb-2">
                              <p className="text-sm text-slate-300 mb-1.5">
                                Ditugaskan Kepada{' '}
                                <span className="text-xs text-slate-400">({entities.length} {entities[0].type === 'jpn' ? 'JPN' : 'Bahagian'})</span>:
                              </p>
                              <div className="flex flex-wrap gap-1.5">
                                {entities.map(entity => (
                                  <span
                                    key={entity.id}
                                    className={`inline-flex items-center text-xs px-2 py-0.5 rounded-full font-medium ${
                                      entity.type === 'jpn'
                                        ? 'bg-green-500/20 text-green-300 border border-green-500/30'
                                        : 'bg-blue-500/20 text-blue-300 border border-blue-500/30'
                                    }`}
                                  >
                                    {entity.name}
                                  </span>
                                ))}
                              </div>
                            </div>
                          )
                        })()}
                        {syor.creator && (
                          <p className="text-sm text-blue-300 mb-2">
                            Dicipta oleh: {syor.creator.name}
                            {syor.creator.sector && (
                              <span className="text-slate-400"> ({syor.creator.sector})</span>
                            )}
                          </p>
                        )}
                        {responseDeadline && (
                          <p className={`text-xs mb-1 ${
                            isOverdue ? 'text-red-400 font-bold' :
                            isUrgent ? 'text-orange-400 font-bold' :
                            isApproaching ? 'text-yellow-400 font-semibold' :
                            'text-slate-400'
                          }`}>
                            🕐 Tarikh Akhir Maklum Balas: {responseDeadline.toLocaleDateString('ms-MY')}
                          </p>
                        )}
                        <p className="text-xs text-slate-400">
                          Jangkaan Tarikh Akhir Tindakan: {new Date(syor.due_date).toLocaleDateString('ms-MY')}
                        </p>
                        {(() => {
                          const comment = getMyLatestComment(syor.status_tracking)
                          return comment ? (
                            <p className="text-xs text-slate-400 mt-2">
                              Maklum Balas: {comment}
                            </p>
                          ) : null
                        })()}
                      </div>
                      <span className={`cloudpeak-badge ${
                        status === 'all' 
                          ? getStatusColor(overallStatus)
                          : getStatusColor(status as 'belum_selesai' | 'dalam_tindakan' | 'selesai')
                      }`}>
                        {status === 'all' 
                          ? getStatusText(overallStatus)
                          : getStatusText(status as 'belum_selesai' | 'dalam_tindakan' | 'selesai')
                        }
                      </span>
                    </div>
                  </div>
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
      <div className="min-h-screen flex items-center justify-center" style={{ background: 'linear-gradient(135deg, #0f1629 0%, #1a2236 50%, #0f1629 100%)' }}>
        <div className="text-center">
          <div className="w-16 h-16 border-4 border-blue-500 border-t-transparent rounded-full animate-spin mx-auto mb-6"></div>
          <p className="text-slate-300 text-lg">
            {authLoading ? 'Mengesahkan pengguna...' : 'Memuat data papan pemuka...'}
          </p>
        </div>
      </div>
    )
  }

  if (error) {
    return (
      <div className="min-h-screen flex items-center justify-center" style={{ background: 'linear-gradient(135deg, #0f1629 0%, #1a2236 50%, #0f1629 100%)' }}>
        <div className="max-w-md mx-auto cloudpeak-card p-8">
          <div className="text-center">
            <div className="w-16 h-16 bg-red-500/20 rounded-full flex items-center justify-center mx-auto mb-6">
              <svg className="w-8 h-8 text-red-400" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" />
              </svg>
            </div>
            <h3 className="text-xl font-bold text-white mb-3">Ralat Memuat Papan Pemuka</h3>
            <div className="text-left bg-slate-900 rounded p-4 mb-4">
              <p className="text-red-300 font-mono text-xs whitespace-pre-wrap break-all">{error}</p>
            </div>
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

  // Guard: user jadi null semasa logout transition (sebelum Next.js redirect selesai)
  if (!user) return null

  const completionPercentage = displayEntityStats && displayEntityStats.total > 0
    ? Math.round((displayEntityStats.selesai / displayEntityStats.total) * 100)
    : displayStats && displayStats.total_syor > 0
      ? Math.round((displayStats.selesai / displayStats.total_syor) * 100)
      : 0

  return (
    <div className="min-h-screen overflow-x-hidden" style={{ background: 'linear-gradient(135deg, #0f1629 0%, #1a2236 50%, #0f1629 100%)' }}>
      <DashboardHeader />
      <div className="container mx-auto px-4 py-8 max-w-full overflow-x-hidden">
        <div className="mb-6 sm:mb-8">
          <h1 className="text-2xl sm:text-3xl md:text-4xl font-bold cloudpeak-title mb-3">Dashboard STRiKe</h1>
          <div className="mt-2 space-y-1">
            <p className="text-slate-300 text-sm sm:text-base md:text-lg">Dashboard sistem pemantauan Perakuan Menteri dan maklum balas</p>
            {user?.role === 'penyelaras_bahagian' && userDetails?.department && (
              <p className="text-sm text-blue-400 font-medium bg-blue-500/10 px-3 py-1 rounded-full inline-block">
                📋 Dashboard untuk Bahagian: <span className="font-bold">{userDetails.department.name}</span>
              </p>
            )}
            {user?.role === 'penyelaras_jpn' && userDetails?.jpn && (
              <p className="text-sm text-green-400 font-medium bg-green-500/10 px-3 py-1 rounded-full inline-block">
                🏢 Dashboard untuk JPN: <span className="font-bold">{userDetails.jpn.name}, {userDetails.jpn.state}</span>
              </p>
            )}
            {user?.role === 'penyelaras_jnn' && userDetails?.jpn && (
              <p className="text-sm text-teal-400 font-medium bg-teal-500/10 px-3 py-1 rounded-full inline-block">
                🏢 Dashboard untuk JPN: <span className="font-bold">{userDetails.jpn.name}, {userDetails.jpn.state}</span>
                <span className="ml-2 text-xs">(VIEW ONLY)</span>
              </p>
            )}
            {user?.role === 'peneraju_pemeriksaan' && userDetails?.sector && (
              <p className="text-sm text-purple-400 font-medium bg-purple-500/10 px-3 py-1 rounded-full inline-block">
                🎯 Dashboard untuk Sektor: <span className="font-bold">{userDetails.sector}</span>
              </p>
            )}
            {user?.role === 'admin' && (
              <p className="text-sm text-red-400 font-medium bg-red-500/10 px-3 py-1 rounded-full inline-block">
                👑 Dashboard Admin - Akses Penuh Semua Data
              </p>
            )}
            {user?.role === 'pemantau' && (
              <p className="text-sm text-slate-400 font-medium bg-slate-500/10 px-3 py-1 rounded-full inline-block">
                👁️ Dashboard Pemantau - Akses Lihat Semua Data
              </p>
            )}
            {user?.role === 'peneraju_pemeriksaan' && (!userDetails?.sector) && (
              <p className="text-sm text-orange-400 font-medium bg-orange-500/10 px-3 py-1 rounded-full inline-block">
                ⚠️ Sektor belum ditetapkan - Hubungi admin untuk penetapan sektor
              </p>
            )}
          </div>
        </div>

        {/* Stats Cards - 2x2 Grid for Mobile */}
        {displayStats && (
          <div className="mb-6 sm:mb-8">
            <div className="flex items-center gap-3 mb-3">
              <h3 className="text-base font-semibold text-slate-300">Status Keseluruhan Perakuan Menteri</h3>
              <span className="text-xs text-slate-500 bg-slate-800/60 border border-slate-700/50 px-2 py-0.5 rounded-full">
                Perakuan Menteri Selesai = semua JPN/Bahagian yang ditugaskan telah memberi respons
              </span>
            </div>
            <div className="grid grid-cols-2 lg:grid-cols-4 gap-4 sm:gap-5">
              {/* Total PM */}
              <div className="relative group">
                <div className="rounded-2xl overflow-hidden cursor-pointer transition-transform duration-200 hover:-translate-y-1.5" style={{ boxShadow: '6px 6px 0px rgba(0,0,0,0.35)' }} onClick={() => handleScoreCardClick('all', 'Semua Perakuan Menteri')}>
                  <div className="relative flex items-center justify-center overflow-hidden" style={{ height: 120, background: 'linear-gradient(135deg, #1e40af 0%, #60a5fa 100%)' }}>
                    <div className="absolute top-2 right-2 w-16 h-16 rounded-full" style={{ background: 'rgba(255,255,255,0.12)' }} />
                    <div className="absolute -bottom-6 -left-6 w-24 h-24 rounded-full" style={{ background: 'rgba(255,255,255,0.07)' }} />
                    <div className="absolute top-7 left-9 w-5 h-5 rounded-full" style={{ background: 'rgba(255,255,255,0.14)' }} />
                    <div className="absolute top-3 left-3 w-8 h-8 flex items-center justify-center rounded-xl" style={{ background: 'rgba(255,255,255,0.22)', backdropFilter: 'blur(6px)', border: '1px solid rgba(255,255,255,0.3)' }}>
                      <svg className="w-4 h-4 text-white" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 12h6m-6 4h6m2 5H7a2 2 0 01-2-2V5a2 2 0 012-2h5.586a1 1 0 01.707.293l5.414 5.414a1 1 0 01.293.707V19a2 2 0 01-2 2z" /></svg>
                    </div>
                    <p className="relative z-10 font-black text-white leading-none" style={{ fontSize: '3.5rem', textShadow: '0 2px 16px rgba(0,0,0,0.3)' }}>{displayStats.total_syor}</p>
                  </div>
                  <div className="px-4 py-3 text-center" style={{ background: 'linear-gradient(180deg, #0a1628 0%, #0d1b2e 100%)' }}>
                    <p className="text-white font-semibold text-xs sm:text-sm leading-tight">Jumlah Perakuan Menteri</p>
                    <div className="h-5 mt-1" />
                  </div>
                </div>
                <div className="absolute bottom-full left-1/2 -translate-x-1/2 mb-2.5 w-60 px-3 py-2.5 bg-slate-900 border border-slate-600/70 rounded-lg text-xs text-slate-300 leading-relaxed opacity-0 group-hover:opacity-100 transition-opacity duration-200 pointer-events-none z-50 shadow-2xl text-center">
                  Jumlah keseluruhan Perakuan Menteri yang telah didaftarkan dalam sistem. Klik untuk lihat senarai penuh.
                  <div className="absolute top-full left-1/2 -translate-x-1/2 border-[5px] border-transparent border-t-slate-600/70" />
                </div>
              </div>

              {/* Selesai */}
              <div className="relative group">
                <div className="rounded-2xl overflow-hidden cursor-pointer transition-transform duration-200 hover:-translate-y-1.5" style={{ boxShadow: '6px 6px 0px rgba(0,0,0,0.35)' }} onClick={() => handleScoreCardClick('selesai', 'Senarai Perakuan Menteri Selesai')}>
                  <div className="relative flex items-center justify-center overflow-hidden" style={{ height: 120, background: 'linear-gradient(135deg, #065f46 0%, #34d399 100%)' }}>
                    <div className="absolute top-2 right-2 w-16 h-16 rounded-full" style={{ background: 'rgba(255,255,255,0.12)' }} />
                    <div className="absolute -bottom-6 -left-6 w-24 h-24 rounded-full" style={{ background: 'rgba(255,255,255,0.07)' }} />
                    <div className="absolute top-7 left-9 w-5 h-5 rounded-full" style={{ background: 'rgba(255,255,255,0.14)' }} />
                    <div className="absolute top-3 left-3 w-8 h-8 flex items-center justify-center rounded-xl" style={{ background: 'rgba(255,255,255,0.22)', backdropFilter: 'blur(6px)', border: '1px solid rgba(255,255,255,0.3)' }}>
                      <svg className="w-4 h-4 text-white" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M5 13l4 4L19 7" /></svg>
                    </div>
                    <p className="relative z-10 font-black text-white leading-none" style={{ fontSize: '3.5rem', textShadow: '0 2px 16px rgba(0,0,0,0.3)' }}>{displayStats.selesai}</p>
                  </div>
                  <div className="px-4 py-3 text-center" style={{ background: 'linear-gradient(180deg, #0a1628 0%, #0d1b2e 100%)' }}>
                    <p className="text-white font-semibold text-xs sm:text-sm leading-tight">Selesai</p>
                    <span className="inline-block mt-1 text-xs font-bold px-2.5 py-0.5 rounded-full" style={{ background: 'rgba(52,211,153,0.18)', color: '#34d399' }}>{displayStats.total_syor > 0 ? `${Math.round(displayStats.selesai / displayStats.total_syor * 100)}%` : '0%'}</span>
                  </div>
                </div>
                <div className="absolute bottom-full left-1/2 -translate-x-1/2 mb-2.5 w-60 px-3 py-2.5 bg-slate-900 border border-slate-600/70 rounded-lg text-xs text-slate-300 leading-relaxed opacity-0 group-hover:opacity-100 transition-opacity duration-200 pointer-events-none z-50 shadow-2xl text-center">
                  Perakuan Menteri yang telah diselesaikan sepenuhnya — kesemua JPN/Bahagian yang ditugaskan telah mengemukakan respons muktamad. Klik untuk lihat senarai.
                  <div className="absolute top-full left-1/2 -translate-x-1/2 border-[5px] border-transparent border-t-slate-600/70" />
                </div>
              </div>

              {/* Dalam Tindakan */}
              <div className="relative group">
                <div className="rounded-2xl overflow-hidden cursor-pointer transition-transform duration-200 hover:-translate-y-1.5" style={{ boxShadow: '6px 6px 0px rgba(0,0,0,0.35)' }} onClick={() => handleScoreCardClick('dalam_tindakan', 'Senarai Perakuan Menteri Dalam Tindakan')}>
                  <div className="relative flex items-center justify-center overflow-hidden" style={{ height: 120, background: 'linear-gradient(135deg, #92400e 0%, #fbbf24 100%)' }}>
                    <div className="absolute top-2 right-2 w-16 h-16 rounded-full" style={{ background: 'rgba(255,255,255,0.12)' }} />
                    <div className="absolute -bottom-6 -left-6 w-24 h-24 rounded-full" style={{ background: 'rgba(255,255,255,0.07)' }} />
                    <div className="absolute top-7 left-9 w-5 h-5 rounded-full" style={{ background: 'rgba(255,255,255,0.14)' }} />
                    <div className="absolute top-3 left-3 w-8 h-8 flex items-center justify-center rounded-xl" style={{ background: 'rgba(255,255,255,0.22)', backdropFilter: 'blur(6px)', border: '1px solid rgba(255,255,255,0.3)' }}>
                      <svg className="w-4 h-4 text-white" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 8v4l3 3m6-3a9 9 0 11-18 0 9 9 0 0118 0z" /></svg>
                    </div>
                    <p className="relative z-10 font-black text-white leading-none" style={{ fontSize: '3.5rem', textShadow: '0 2px 16px rgba(0,0,0,0.3)' }}>{displayStats.dalam_tindakan}</p>
                  </div>
                  <div className="px-4 py-3 text-center" style={{ background: 'linear-gradient(180deg, #0a1628 0%, #0d1b2e 100%)' }}>
                    <p className="text-white font-semibold text-xs sm:text-sm leading-tight">Dalam Tindakan</p>
                    <span className="inline-block mt-1 text-xs font-bold px-2.5 py-0.5 rounded-full" style={{ background: 'rgba(251,191,36,0.18)', color: '#fbbf24' }}>{displayStats.total_syor > 0 ? `${Math.round(displayStats.dalam_tindakan / displayStats.total_syor * 100)}%` : '0%'}</span>
                  </div>
                </div>
                <div className="absolute bottom-full left-1/2 -translate-x-1/2 mb-2.5 w-60 px-3 py-2.5 bg-slate-900 border border-slate-600/70 rounded-lg text-xs text-slate-300 leading-relaxed opacity-0 group-hover:opacity-100 transition-opacity duration-200 pointer-events-none z-50 shadow-2xl text-center">
                  Perakuan Menteri yang sedang diambil tindakan — sekurang-kurangnya satu JPN/Bahagian telah memberi respons tetapi belum selesai sepenuhnya. Klik untuk lihat senarai.
                  <div className="absolute top-full left-1/2 -translate-x-1/2 border-[5px] border-transparent border-t-slate-600/70" />
                </div>
              </div>

              {/* Belum Diambil Tindakan */}
              <div className="relative group">
                <div className="rounded-2xl overflow-hidden cursor-pointer transition-transform duration-200 hover:-translate-y-1.5" style={{ boxShadow: '6px 6px 0px rgba(0,0,0,0.35)' }} onClick={() => handleScoreCardClick('belum_selesai', 'Senarai Perakuan Menteri Belum Diambil Tindakan')}>
                  <div className="relative flex items-center justify-center overflow-hidden" style={{ height: 120, background: 'linear-gradient(135deg, #7f1d1d 0%, #f87171 100%)' }}>
                    <div className="absolute top-2 right-2 w-16 h-16 rounded-full" style={{ background: 'rgba(255,255,255,0.12)' }} />
                    <div className="absolute -bottom-6 -left-6 w-24 h-24 rounded-full" style={{ background: 'rgba(255,255,255,0.07)' }} />
                    <div className="absolute top-7 left-9 w-5 h-5 rounded-full" style={{ background: 'rgba(255,255,255,0.14)' }} />
                    <div className="absolute top-3 left-3 w-8 h-8 flex items-center justify-center rounded-xl" style={{ background: 'rgba(255,255,255,0.22)', backdropFilter: 'blur(6px)', border: '1px solid rgba(255,255,255,0.3)' }}>
                      <svg className="w-4 h-4 text-white" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 9v2m0 4h.01m-6.938 4h13.856c1.54 0 2.502-1.667 1.732-2.5L13.732 4c-.77-.833-1.964-.833-2.732 0L3.732 16.5c-.77.833.192 2.5 1.732 2.5z" /></svg>
                    </div>
                    <p className="relative z-10 font-black text-white leading-none" style={{ fontSize: '3.5rem', textShadow: '0 2px 16px rgba(0,0,0,0.3)' }}>{displayStats.belum_selesai}</p>
                  </div>
                  <div className="px-4 py-3 text-center" style={{ background: 'linear-gradient(180deg, #0a1628 0%, #0d1b2e 100%)' }}>
                    <p className="text-white font-semibold text-xs sm:text-sm leading-tight">Belum Diambil Tindakan</p>
                    <span className="inline-block mt-1 text-xs font-bold px-2.5 py-0.5 rounded-full" style={{ background: 'rgba(248,113,113,0.18)', color: '#f87171' }}>{displayStats.total_syor > 0 ? `${Math.round(displayStats.belum_selesai / displayStats.total_syor * 100)}%` : '0%'}</span>
                  </div>
                </div>
                <div className="absolute bottom-full left-1/2 -translate-x-1/2 mb-2.5 w-60 px-3 py-2.5 bg-slate-900 border border-slate-600/70 rounded-lg text-xs text-slate-300 leading-relaxed opacity-0 group-hover:opacity-100 transition-opacity duration-200 pointer-events-none z-50 shadow-2xl text-center">
                  Perakuan Menteri yang masih belum ada sebarang respons daripada mana-mana JPN/Bahagian yang ditugaskan. Memerlukan perhatian segera. Klik untuk lihat senarai.
                  <div className="absolute top-full left-1/2 -translate-x-1/2 border-[5px] border-transparent border-t-slate-600/70" />
                </div>
              </div>
            </div>
          </div>
        )}

        {/* Entity-level Assignment Scorecard — admin & peneraju only */}
        {displayEntityStats && (user?.role === 'admin' || user?.role === 'peneraju_pemeriksaan') && (
          <div className="mb-6 sm:mb-8">
            <div className="flex items-center gap-3 mb-3">
              <h3 className="text-base font-semibold text-slate-300">Status Perakuan Menteri Mengikut Tugasan</h3>
              <span className="text-xs text-slate-500 bg-slate-800/60 border border-slate-700/50 px-2 py-0.5 rounded-full">
                Kiraan individu bagi setiap JPN/Bahagian yang ditugaskan
              </span>
            </div>
            <div className="grid grid-cols-2 lg:grid-cols-4 gap-4 sm:gap-5">
              {/* Total Tugasan */}
              <div className="relative group">
                <div className="rounded-2xl overflow-hidden cursor-pointer transition-transform duration-200 hover:-translate-y-1.5" style={{ boxShadow: '6px 6px 0px rgba(0,0,0,0.35)' }} onClick={() => handleEntityCardClick('all', 'Semua Tugasan Entiti')}>
                  <div className="relative flex items-center justify-center overflow-hidden" style={{ height: 120, background: 'linear-gradient(135deg, #1e40af 0%, #60a5fa 100%)' }}>
                    <div className="absolute top-2 right-2 w-16 h-16 rounded-full" style={{ background: 'rgba(255,255,255,0.12)' }} />
                    <div className="absolute -bottom-6 -left-6 w-24 h-24 rounded-full" style={{ background: 'rgba(255,255,255,0.07)' }} />
                    <div className="absolute top-7 left-9 w-5 h-5 rounded-full" style={{ background: 'rgba(255,255,255,0.14)' }} />
                    <div className="absolute top-3 left-3 w-8 h-8 flex items-center justify-center rounded-xl" style={{ background: 'rgba(255,255,255,0.22)', backdropFilter: 'blur(6px)', border: '1px solid rgba(255,255,255,0.3)' }}>
                      <svg className="w-4 h-4 text-white" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M17 20h5v-2a3 3 0 00-5.356-1.857M17 20H7m10 0v-2c0-.656-.126-1.283-.356-1.857M7 20H2v-2a3 3 0 015.356-1.857M7 20v-2c0-.656.126-1.283.356-1.857m0 0a5.002 5.002 0 019.288 0" /></svg>
                    </div>
                    <p className="relative z-10 font-black text-white leading-none" style={{ fontSize: '3.5rem', textShadow: '0 2px 16px rgba(0,0,0,0.3)' }}>{displayEntityStats.total}</p>
                  </div>
                  <div className="px-4 py-3 text-center" style={{ background: 'linear-gradient(180deg, #0a1628 0%, #0d1b2e 100%)' }}>
                    <p className="text-white font-semibold text-xs sm:text-sm leading-tight">Jumlah Tugasan</p>
                    <div className="h-5 mt-1" />
                  </div>
                </div>
                <div className="absolute bottom-full left-1/2 -translate-x-1/2 mb-2.5 w-60 px-3 py-2.5 bg-slate-900 border border-slate-600/70 rounded-lg text-xs text-slate-300 leading-relaxed opacity-0 group-hover:opacity-100 transition-opacity duration-200 pointer-events-none z-50 shadow-2xl text-center">
                  Jumlah keseluruhan tugasan yang telah diagihkan kepada JPN dan Bahagian merentasi semua syor. Satu syor boleh mempunyai banyak tugasan. Klik untuk lihat senarai.
                  <div className="absolute top-full left-1/2 -translate-x-1/2 border-[5px] border-transparent border-t-slate-600/70" />
                </div>
              </div>

              {/* Selesai */}
              <div className="relative group">
                <div className="rounded-2xl overflow-hidden cursor-pointer transition-transform duration-200 hover:-translate-y-1.5" style={{ boxShadow: '6px 6px 0px rgba(0,0,0,0.35)' }} onClick={() => handleEntityCardClick('selesai', 'Tugasan Entiti — Selesai')}>
                  <div className="relative flex items-center justify-center overflow-hidden" style={{ height: 120, background: 'linear-gradient(135deg, #065f46 0%, #34d399 100%)' }}>
                    <div className="absolute top-2 right-2 w-16 h-16 rounded-full" style={{ background: 'rgba(255,255,255,0.12)' }} />
                    <div className="absolute -bottom-6 -left-6 w-24 h-24 rounded-full" style={{ background: 'rgba(255,255,255,0.07)' }} />
                    <div className="absolute top-7 left-9 w-5 h-5 rounded-full" style={{ background: 'rgba(255,255,255,0.14)' }} />
                    <div className="absolute top-3 left-3 w-8 h-8 flex items-center justify-center rounded-xl" style={{ background: 'rgba(255,255,255,0.22)', backdropFilter: 'blur(6px)', border: '1px solid rgba(255,255,255,0.3)' }}>
                      <svg className="w-4 h-4 text-white" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M5 13l4 4L19 7" /></svg>
                    </div>
                    <p className="relative z-10 font-black text-white leading-none" style={{ fontSize: '3.5rem', textShadow: '0 2px 16px rgba(0,0,0,0.3)' }}>{displayEntityStats.selesai}</p>
                  </div>
                  <div className="px-4 py-3 text-center" style={{ background: 'linear-gradient(180deg, #0a1628 0%, #0d1b2e 100%)' }}>
                    <p className="text-white font-semibold text-xs sm:text-sm leading-tight">Selesai</p>
                    <span className="inline-block mt-1 text-xs font-bold px-2.5 py-0.5 rounded-full" style={{ background: 'rgba(52,211,153,0.18)', color: '#34d399' }}>{displayEntityStats.total > 0 ? `${Math.round(displayEntityStats.selesai / displayEntityStats.total * 100)}%` : '0%'}</span>
                  </div>
                </div>
                <div className="absolute bottom-full left-1/2 -translate-x-1/2 mb-2.5 w-60 px-3 py-2.5 bg-slate-900 border border-slate-600/70 rounded-lg text-xs text-slate-300 leading-relaxed opacity-0 group-hover:opacity-100 transition-opacity duration-200 pointer-events-none z-50 shadow-2xl text-center">
                  Bilangan tugasan JPN/Bahagian yang telah selesai memberi respons. Dikira secara individu — berbeza daripada status Perakuan Menteri keseluruhan. Klik untuk lihat senarai.
                  <div className="absolute top-full left-1/2 -translate-x-1/2 border-[5px] border-transparent border-t-slate-600/70" />
                </div>
              </div>

              {/* Dalam Tindakan */}
              <div className="relative group">
                <div className="rounded-2xl overflow-hidden cursor-pointer transition-transform duration-200 hover:-translate-y-1.5" style={{ boxShadow: '6px 6px 0px rgba(0,0,0,0.35)' }} onClick={() => handleEntityCardClick('dalam_tindakan', 'Tugasan Entiti — Dalam Tindakan')}>
                  <div className="relative flex items-center justify-center overflow-hidden" style={{ height: 120, background: 'linear-gradient(135deg, #92400e 0%, #fbbf24 100%)' }}>
                    <div className="absolute top-2 right-2 w-16 h-16 rounded-full" style={{ background: 'rgba(255,255,255,0.12)' }} />
                    <div className="absolute -bottom-6 -left-6 w-24 h-24 rounded-full" style={{ background: 'rgba(255,255,255,0.07)' }} />
                    <div className="absolute top-7 left-9 w-5 h-5 rounded-full" style={{ background: 'rgba(255,255,255,0.14)' }} />
                    <div className="absolute top-3 left-3 w-8 h-8 flex items-center justify-center rounded-xl" style={{ background: 'rgba(255,255,255,0.22)', backdropFilter: 'blur(6px)', border: '1px solid rgba(255,255,255,0.3)' }}>
                      <svg className="w-4 h-4 text-white" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 8v4l3 3m6-3a9 9 0 11-18 0 9 9 0 0118 0z" /></svg>
                    </div>
                    <p className="relative z-10 font-black text-white leading-none" style={{ fontSize: '3.5rem', textShadow: '0 2px 16px rgba(0,0,0,0.3)' }}>{displayEntityStats.dalam_tindakan}</p>
                  </div>
                  <div className="px-4 py-3 text-center" style={{ background: 'linear-gradient(180deg, #0a1628 0%, #0d1b2e 100%)' }}>
                    <p className="text-white font-semibold text-xs sm:text-sm leading-tight">Dalam Tindakan</p>
                    <span className="inline-block mt-1 text-xs font-bold px-2.5 py-0.5 rounded-full" style={{ background: 'rgba(251,191,36,0.18)', color: '#fbbf24' }}>{displayEntityStats.total > 0 ? `${Math.round(displayEntityStats.dalam_tindakan / displayEntityStats.total * 100)}%` : '0%'}</span>
                  </div>
                </div>
                <div className="absolute bottom-full left-1/2 -translate-x-1/2 mb-2.5 w-60 px-3 py-2.5 bg-slate-900 border border-slate-600/70 rounded-lg text-xs text-slate-300 leading-relaxed opacity-0 group-hover:opacity-100 transition-opacity duration-200 pointer-events-none z-50 shadow-2xl text-center">
                  Bilangan tugasan JPN/Bahagian yang masih dalam proses tindakan balas — respons telah dikemukakan tetapi belum ditanda selesai. Klik untuk lihat senarai.
                  <div className="absolute top-full left-1/2 -translate-x-1/2 border-[5px] border-transparent border-t-slate-600/70" />
                </div>
              </div>

              {/* Belum Diambil Tindakan */}
              <div className="relative group">
                <div className="rounded-2xl overflow-hidden cursor-pointer transition-transform duration-200 hover:-translate-y-1.5" style={{ boxShadow: '6px 6px 0px rgba(0,0,0,0.35)' }} onClick={() => handleEntityCardClick('belum_selesai', 'Tugasan Entiti — Belum Diambil Tindakan')}>
                  <div className="relative flex items-center justify-center overflow-hidden" style={{ height: 120, background: 'linear-gradient(135deg, #7f1d1d 0%, #f87171 100%)' }}>
                    <div className="absolute top-2 right-2 w-16 h-16 rounded-full" style={{ background: 'rgba(255,255,255,0.12)' }} />
                    <div className="absolute -bottom-6 -left-6 w-24 h-24 rounded-full" style={{ background: 'rgba(255,255,255,0.07)' }} />
                    <div className="absolute top-7 left-9 w-5 h-5 rounded-full" style={{ background: 'rgba(255,255,255,0.14)' }} />
                    <div className="absolute top-3 left-3 w-8 h-8 flex items-center justify-center rounded-xl" style={{ background: 'rgba(255,255,255,0.22)', backdropFilter: 'blur(6px)', border: '1px solid rgba(255,255,255,0.3)' }}>
                      <svg className="w-4 h-4 text-white" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 9v2m0 4h.01m-6.938 4h13.856c1.54 0 2.502-1.667 1.732-2.5L13.732 4c-.77-.833-1.964-.833-2.732 0L3.732 16.5c-.77.833.192 2.5 1.732 2.5z" /></svg>
                    </div>
                    <p className="relative z-10 font-black text-white leading-none" style={{ fontSize: '3.5rem', textShadow: '0 2px 16px rgba(0,0,0,0.3)' }}>{displayEntityStats.belum_selesai}</p>
                  </div>
                  <div className="px-4 py-3 text-center" style={{ background: 'linear-gradient(180deg, #0a1628 0%, #0d1b2e 100%)' }}>
                    <p className="text-white font-semibold text-xs sm:text-sm leading-tight">Belum Diambil Tindakan</p>
                    <span className="inline-block mt-1 text-xs font-bold px-2.5 py-0.5 rounded-full" style={{ background: 'rgba(248,113,113,0.18)', color: '#f87171' }}>{displayEntityStats.total > 0 ? `${Math.round(displayEntityStats.belum_selesai / displayEntityStats.total * 100)}%` : '0%'}</span>
                  </div>
                </div>
                <div className="absolute bottom-full left-1/2 -translate-x-1/2 mb-2.5 w-60 px-3 py-2.5 bg-slate-900 border border-slate-600/70 rounded-lg text-xs text-slate-300 leading-relaxed opacity-0 group-hover:opacity-100 transition-opacity duration-200 pointer-events-none z-50 shadow-2xl text-center">
                  Bilangan tugasan JPN/Bahagian yang langsung belum ada sebarang tindak balas. Memerlukan tindakan susulan segera. Klik untuk lihat senarai.
                  <div className="absolute top-full left-1/2 -translate-x-1/2 border-[5px] border-transparent border-t-slate-600/70" />
                </div>
              </div>
            </div>
          </div>
        )}

        {/* Progress Overview */}
        <div className="grid lg:grid-cols-3 gap-8">
          {/* Kemajuan Keseluruhan */}
          <div className="lg:col-span-1">
            <div className="cloudpeak-card p-6 w-full">
              <h3 className="text-xl font-bold text-white mb-6">Peratus Selesai Keseluruhan</h3>
              <div className="text-center">
                <div className="relative w-32 h-32 mx-auto mb-4">
                  <svg className="w-32 h-32 transform -rotate-90" viewBox="0 0 36 36">
                    <path
                      className="text-slate-600"
                      d="M18 2.0845 a 15.9155 15.9155 0 0 1 0 31.831 a 15.9155 15.9155 0 0 1 0 -31.831"
                      fill="none"
                      stroke="currentColor"
                      strokeWidth="3"
                    />
                    <path
                      className={completionPercentage > 66 ? "text-green-400" : completionPercentage > 33 ? "text-yellow-400" : "text-red-400"}
                      strokeDasharray={`${completionPercentage}, 100`}
                      d="M18 2.0845 a 15.9155 15.9155 0 0 1 0 31.831 a 15.9155 15.9155 0 0 1 0 -31.831"
                      fill="none"
                      stroke="currentColor"
                      strokeWidth="3"
                      strokeLinecap="round"
                    />
                  </svg>
                  <div className="absolute inset-0 flex items-center justify-center">
                    <span className="text-3xl font-bold text-white">{completionPercentage}%</span>
                  </div>
                </div>
                <p className="text-slate-400 font-medium">Purata Selesai</p>
              </div>
            </div>

            {/* Pesan Pentadbir — visible to penyelaras only */}
            {isPenyelarasRole && (
              <div className="cloudpeak-card p-6 w-full mt-6">
                <div className="flex items-center justify-between mb-4">
                  <h3 className="text-lg font-bold text-white flex items-center gap-2">
                    <span className="text-xl">📣</span> Pesan Pentadbir
                  </h3>
                  {pesanPentadbir.some(n => !n.read) && (
                    <span className="px-2 py-0.5 bg-amber-500 text-white text-xs font-bold rounded-full">
                      {pesanPentadbir.filter(n => !n.read).length} baru
                    </span>
                  )}
                </div>

                {pesanLoading ? (
                  <div className="flex items-center gap-2 text-slate-400 text-sm py-2">
                    <span className="animate-spin">⏳</span> Memuatkan...
                  </div>
                ) : pesanPentadbir.length === 0 ? (
                  <p className="text-slate-500 text-sm italic">Tiada pesan dari pentadbir.</p>
                ) : (
                  <div className="space-y-3 max-h-72 overflow-y-auto pr-1">
                    {pesanPentadbir.map(n => (
                      <div
                        key={n.id}
                        onClick={() => !n.read && markPesanRead(n.id)}
                        className={`rounded-lg border p-3 cursor-pointer transition-all ${
                          n.read
                            ? 'bg-slate-800/30 border-slate-700/40 opacity-70'
                            : 'bg-amber-500/10 border-amber-500/40 hover:bg-amber-500/15'
                        }`}
                      >
                        <div className="flex items-start gap-2">
                          {!n.read && <span className="mt-0.5 w-2 h-2 rounded-full bg-amber-400 flex-shrink-0" />}
                          <div className="flex-1 min-w-0">
                            <p className={`text-sm font-semibold leading-snug ${n.read ? 'text-slate-300' : 'text-amber-200'}`}>{n.title}</p>
                            <p className="text-slate-400 text-xs mt-1 leading-relaxed whitespace-pre-line">{n.message}</p>
                            <p className="text-slate-600 text-xs mt-1.5">
                              {new Date(n.created_at).toLocaleString('ms-MY', { dateStyle: 'short', timeStyle: 'short' })}
                              {!n.read && <span className="ml-2 text-amber-500/70">Klik untuk tandakan dibaca</span>}
                            </p>
                          </div>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            )}
          </div>

          {/* Syor Terkini */}
          <div className="lg:col-span-2">
            <div className="cloudpeak-card">
              <div className="px-6 py-4 border-b border-slate-600">
                <h3 className="text-xl font-bold text-white mb-3">Perakuan Menteri Terkini</h3>
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                  <div className="relative">
                    <svg className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-400" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M21 21l-6-6m2-5a7 7 0 11-14 0 7 7 0 0114 0z" />
                    </svg>
                    <input
                      type="text"
                      placeholder="Cari nama syor..."
                      value={dashSearchTitle}
                      onChange={e => { setDashSearchTitle(e.target.value); setDashPage(1) }}
                      className="w-full pl-9 pr-3 py-2 bg-slate-800 border border-slate-600 rounded-lg text-white placeholder-slate-400 focus:outline-none focus:ring-2 focus:ring-blue-500 text-sm"
                    />
                  </div>
                  <div className="relative">
                    <svg className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-400" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M19 21V5a2 2 0 00-2-2H7a2 2 0 00-2 2v16m14 0h2m-2 0h-2m-12 0H3m2 0h2" />
                    </svg>
                    <input
                      type="text"
                      placeholder="Sektor peneraju..."
                      value={dashSearchSektor}
                      onChange={e => { setDashSearchSektor(e.target.value); setDashPage(1) }}
                      className="w-full pl-9 pr-3 py-2 bg-slate-800 border border-slate-600 rounded-lg text-white placeholder-slate-400 focus:outline-none focus:ring-2 focus:ring-blue-500 text-sm"
                    />
                  </div>
                  <div className="relative">
                    <svg className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-400" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M17 20h5v-2a3 3 0 00-5.356-1.857M17 20H7m10 0v-2c0-.656-.126-1.283-.356-1.857M7 20H2v-2a3 3 0 015.356-1.857M7 20v-2c0-.656.126-1.283.356-1.857m0 0a5.002 5.002 0 019.288 0" />
                    </svg>
                    <input
                      type="text"
                      placeholder="Penerima tugasan..."
                      value={dashSearchTugasan}
                      onChange={e => { setDashSearchTugasan(e.target.value); setDashPage(1) }}
                      className="w-full pl-9 pr-3 py-2 bg-slate-800 border border-slate-600 rounded-lg text-white placeholder-slate-400 focus:outline-none focus:ring-2 focus:ring-blue-500 text-sm"
                    />
                  </div>
                </div>
              </div>
              <div className="p-6">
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
                        <p className="text-xs text-slate-400 mb-4">
                          {dashGrouped.length} pemeriksaan ({dashFiltered.length} syor){(dashSearchTitle || dashSearchSektor || dashSearchTugasan) ? ' · ditapis' : ''}
                          {' '}· Halaman {dashSafePage}/{dashTotalPages}
                        </p>
                      )}
                      <div className="space-y-4">
                        {dashPaginatedGroups.map((group, groupIdx) => {
                          const globalGroupIdx = (dashSafePage - 1) * DASH_PAGE_SIZE + groupIdx + 1
                          return (
                            <div key={`dash-group-${groupIdx}`} className="border border-slate-700/60 rounded-xl overflow-hidden">
                              {/* Group header */}
                              <div className="flex items-center gap-3 px-4 py-3 bg-slate-700/40 border-b border-slate-700/60">
                                <div className="flex-shrink-0 w-7 h-7 bg-slate-600 rounded-full flex items-center justify-center">
                                  <span className="text-xs font-bold text-slate-200">{globalGroupIdx}</span>
                                </div>
                                <h4 className="font-semibold text-white text-sm leading-snug flex-1">{group.title}</h4>
                                {group.syors.length > 1 && (
                                  <span className="text-xs px-2 py-0.5 bg-blue-500/20 text-blue-300 border border-blue-500/30 rounded-full shrink-0">
                                    {group.syors.length} Syor
                                  </span>
                                )}
                              </div>
                              {/* Sub-items */}
                              <div className="divide-y divide-slate-700/40">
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
                                    <div
                                      key={syor.id}
                                      className={`flex items-start justify-between gap-3 p-4 hover:bg-slate-600/20 transition-colors cursor-pointer ${
                                        isOverdue ? 'bg-red-500/10 border-l-4 border-red-500' :
                                        isOverdueInAction ? 'bg-yellow-500/10 border-l-4 border-yellow-500' :
                                        isUrgent ? 'bg-orange-500/10 border-l-4 border-orange-500' :
                                        isApproaching ? 'bg-yellow-500/5 border-l-4 border-yellow-500/50' : ''
                                      }`}
                                      onClick={() => handleSyorClick(syor.id)}
                                    >
                                      <div className="flex-1 min-w-0">
                                        <div className="flex items-center gap-2 flex-wrap mb-1">
                                          {group.syors.length > 1 && (
                                            <span className="text-xs font-bold px-2 py-0.5 bg-slate-600/80 text-slate-200 rounded">
                                              Syor {syorIdx + 1}
                                            </span>
                                          )}
                                          {isOverdue && (
                                            <span className="text-xs px-2 py-0.5 bg-red-500/30 text-red-200 border border-red-500 rounded-full font-bold animate-pulse">
                                              🔴 TERTUNGGAK ({Math.abs(daysUntilDeadline!)} hari lepas)
                                            </span>
                                          )}
                                          {isOverdueInAction && (
                                            <span className="text-xs px-2 py-0.5 bg-yellow-500/30 text-yellow-200 border border-yellow-500 rounded-full font-bold animate-pulse">
                                              🟡 Masih dalam Tindakan
                                            </span>
                                          )}
                                          {isUrgent && !isOverdue && (
                                            <span className="text-xs px-2 py-0.5 bg-orange-500/30 text-orange-200 border border-orange-500 rounded-full font-bold animate-pulse">
                                              ⚠️ SEGERA ({daysUntilDeadline} hari lagi)
                                            </span>
                                          )}
                                          {isApproaching && !isUrgent && !isOverdue && (
                                            <span className="text-xs px-2 py-0.5 bg-yellow-500/20 text-yellow-200 border border-yellow-500/30 rounded-full">
                                              ⏰ {daysUntilDeadline} hari lagi
                                            </span>
                                          )}
                                        </div>
                                        <p className="text-sm text-slate-300 mb-0.5">
                                          Ditugaskan kepada:{' '}
                                          {assignedNames.length > 0
                                            ? <span className="flex flex-wrap gap-1 inline-flex">
                                                {assignedNames.map((name: string, i: number) => {
                                                  const isMatch = dashSearchTugasan && name?.toLowerCase().includes(dashSearchTugasan.toLowerCase())
                                                  return (
                                                    <span key={i} className={isMatch
                                                      ? 'text-yellow-300 font-semibold bg-yellow-500/20 px-1.5 py-0.5 rounded'
                                                      : 'text-green-300 font-medium'
                                                    }>{name}</span>
                                                  )
                                                })}
                                              </span>
                                            : <span className="text-slate-500 italic">Tidak ditetapkan</span>
                                          }
                                        </p>
                                        {syor.creator && (
                                          <p className="text-xs text-blue-300 mb-0.5">
                                            Dicipta oleh: {syor.creator.name}
                                            {syor.creator.sector && <span className="text-slate-400"> ({syor.creator.sector})</span>}
                                          </p>
                                        )}
                                        <div className="flex flex-wrap gap-x-4 gap-y-0.5 text-xs">
                                          {responseDeadline && (
                                            <span className={isOverdue ? 'text-red-400 font-bold' : isOverdueInAction ? 'text-yellow-400 font-bold' : isUrgent ? 'text-orange-400 font-bold' : isApproaching ? 'text-yellow-400' : 'text-slate-400'}>
                                              🕐 Tarikh Akhir Maklum Balas: {responseDeadline.toLocaleDateString('ms-MY')}
                                            </span>
                                          )}
                                          <span className="text-slate-400">
                                            Jangkaan Tarikh Akhir Tindakan: {new Date(syor.due_date).toLocaleDateString('ms-MY')}
                                          </span>
                                        </div>
                                        <p className="text-xs text-blue-400 mt-1">👆 Klik untuk lihat butiran lengkap</p>
                                      </div>
                                      <div className="shrink-0">
                                        <span className={`cloudpeak-badge ${getStatusColor(statusType as 'belum_selesai' | 'dalam_tindakan' | 'selesai')}`}>
                                          {getStatusText(statusType as 'belum_selesai' | 'dalam_tindakan' | 'selesai')}
                                        </span>
                                      </div>
                                    </div>
                                  )
                                })}
                              </div>
                            </div>
                          )
                        })}
                    </div>

                    {/* Pagination */}
                    {dashTotalPages > 1 && (
                      <div className="mt-4 flex items-center justify-center gap-2">
                        <button
                          onClick={() => setDashPage(p => Math.max(1, p - 1))}
                          disabled={dashSafePage === 1}
                          className="px-3 py-1.5 rounded-lg bg-slate-700 text-white text-sm disabled:opacity-40 hover:bg-slate-600 transition-colors"
                        >
                          ‹ Sebelum
                        </button>
                        {Array.from({ length: dashTotalPages }, (_, i) => i + 1)
                          .filter(p => p === 1 || p === dashTotalPages || Math.abs(p - dashSafePage) <= 1)
                          .reduce<(number | '...')[]>((acc, p, i, arr) => {
                            if (i > 0 && (p as number) - (arr[i - 1] as number) > 1) acc.push('...')
                            acc.push(p)
                            return acc
                          }, [])
                          .map((p, i) =>
                            p === '...' ? (
                              <span key={`de-${i}`} className="text-slate-400 px-1">…</span>
                            ) : (
                              <button
                                key={p}
                                onClick={() => setDashPage(p as number)}
                                className={`px-3 py-1.5 rounded-lg text-sm transition-colors ${
                                  dashSafePage === p
                                    ? 'bg-blue-600 text-white font-bold'
                                    : 'bg-slate-700 text-white hover:bg-slate-600'
                                }`}
                              >
                                {p}
                              </button>
                            )
                          )}
                        <button
                          onClick={() => setDashPage(p => Math.min(dashTotalPages, p + 1))}
                          disabled={dashSafePage === dashTotalPages}
                          className="px-3 py-1.5 rounded-lg bg-slate-700 text-white text-sm disabled:opacity-40 hover:bg-slate-600 transition-colors"
                        >
                          Seterus ›
                        </button>
                      </div>
                    )}

                    {dashFiltered.length === 0 && (
                      <div className="text-center py-12">
                        <div className="w-16 h-16 bg-slate-600 rounded-full flex items-center justify-center mx-auto mb-4">
                          <svg className="w-8 h-8 text-slate-400" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1} d="M9 12h6m-6 4h6m2 5H7a2 2 0 01-2-2V5a2 2 0 012-2h5.586a1 1 0 01.707.293l5.414 5.414a1 1 0 01.293.707V19a2 2 0 01-2 2z" />
                          </svg>
                        </div>
                        <p className="text-slate-300 mb-2">
                          {user?.role === 'penyelaras_bahagian' 
                            ? 'Tiada Perakuan Menteri ditugaskan kepada bahagian anda lagi.'
                            : user?.role === 'penyelaras_jpn'
                            ? 'Tiada Perakuan Menteri ditugaskan kepada JPN anda lagi.'
                            : (dashSearchTitle || dashSearchSektor || dashSearchTugasan)
                            ? 'Tiada rekod sepadan dengan carian.'
                            : 'Tiada Perakuan Menteri dijumpai.'
                          }
                        </p>
                        {(user?.role === 'penyelaras_bahagian' || user?.role === 'penyelaras_jpn') && (
                          <p className="text-xs text-slate-400">
                            Anda hanya boleh melihat Perakuan Menteri yang ditugaskan kepada {user.role === 'penyelaras_bahagian' ? 'bahagian' : 'JPN'} anda.
                          </p>
                        )}
                      </div>
                    )}
                    </>
                  )
                })()}
              </div>
            </div>
          </div>
        </div>
      </div>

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
        <div className="fixed inset-0 bg-black/70 backdrop-blur-sm z-50 flex items-center justify-center p-4" onClick={closeEntityModal}>
          <div className="cloudpeak-card w-full max-w-2xl max-h-[80vh] flex flex-col" onClick={e => e.stopPropagation()}>
            {/* Header */}
            <div className="flex items-center justify-between p-4 sm:p-5 border-b border-slate-700/50">
              <div>
                <h2 className="text-base sm:text-lg font-bold text-white">{entityModalState.title}</h2>
                <p className="text-xs text-slate-400 mt-0.5">{entityModalState.rows.length} rekod tugasan entiti</p>
              </div>
              <button onClick={closeEntityModal} className="text-slate-400 hover:text-white transition-colors p-1">
                <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" />
                </svg>
              </button>
            </div>

            {/* Body */}
            <div className="overflow-y-auto flex-1 p-4 sm:p-5 space-y-2">
              {entityModalState.rows.length === 0 ? (
                <p className="text-slate-400 text-sm text-center py-6">Tiada rekod ditemui.</p>
              ) : (
                entityModalState.rows.map((row, idx) => {
                  const statusColor = row.status === 'selesai'
                    ? 'text-green-400 bg-green-500/10 border-green-500/30'
                    : row.status === 'dalam_tindakan'
                    ? 'text-yellow-400 bg-yellow-500/10 border-yellow-500/30'
                    : 'text-red-400 bg-red-500/10 border-red-500/30'
                  const statusLabel = row.status === 'selesai'
                    ? 'Selesai'
                    : row.status === 'dalam_tindakan'
                    ? 'Dalam Tindakan'
                    : 'Belum Tindakan'
                  const typeTag = row.entityType === 'jpn'
                    ? <span className="text-xs px-1.5 py-0.5 rounded bg-purple-500/20 text-purple-300 border border-purple-500/30">JPN</span>
                    : <span className="text-xs px-1.5 py-0.5 rounded bg-blue-500/20 text-blue-300 border border-blue-500/30">Bahagian</span>
                  return (
                    <div key={idx} className="flex items-start gap-3 p-3 bg-slate-800/40 border border-slate-700/40 rounded-lg">
                      <div className="flex-1 min-w-0">
                        <p className="text-sm font-medium text-slate-200 truncate" title={row.syorTitle}>{row.syorTitle}</p>
                        <div className="flex items-center gap-2 mt-1 flex-wrap">
                          {typeTag}
                          <p className="text-xs text-slate-400 truncate">{row.entityName}</p>
                        </div>
                        {row.updatedAt && (
                          <p className="text-xs text-slate-600 mt-0.5">
                            Dikemaskini: {new Date(row.updatedAt).toLocaleDateString('ms-MY', { day: '2-digit', month: 'short', year: 'numeric' })}
                          </p>
                        )}
                      </div>
                      <span className={`text-xs px-2 py-1 rounded border whitespace-nowrap font-medium ${statusColor}`}>{statusLabel}</span>
                    </div>
                  )
                })
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  )
}