'use client'

import { useEffect, useState } from 'react'
import { useRouter } from 'next/navigation'
import { useAuth } from '@/hooks/useAuthSimple'
import DashboardHeader from '@/components/DashboardHeader'
import { supabase } from '@/lib/supabase'
import {
  BarChart,
  Bar,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  Legend,
  ResponsiveContainer,
  PieChart,
  Pie,
  Cell,
  RadarChart,
  PolarGrid,
  PolarAngleAxis,
  PolarRadiusAxis,
  Radar
} from 'recharts'

// Types for our analytics data
interface StatusByDepartment {
  name: string
  selesai: number
  dalam_tindakan: number
  belum_selesai: number
}

interface StatusByJPN {
  name: string
  selesai: number
  dalam_tindakan: number
  belum_selesai: number
}

interface TopDelayedSyor {
  rowKey: string
  id: string
  title: string
  daysNoResponse: number
  assignedTo: string
  priority: string
  creatorSector: string
}

interface SectorIssues {
  sector: string
  count: number
  percentage: number
  [key: string]: string | number
}

interface DimensionData {
  dimension: string
  count: number
  fullMark: number
}

const COLORS = ['#3B82F6', '#10B981', '#F59E0B', '#EF4444', '#8B5CF6', '#06B6D4']

// ─── State Grid Cards ────────────────────────────────────────────────────────
const STATE_LIST = [
  { abbr: 'JH',  label: 'Johor',           jpnKey: 'johor',           flag: '/flags/johor.svg' },
  { abbr: 'KD',  label: 'Kedah',           jpnKey: 'kedah',           flag: '/flags/kedah.svg' },
  { abbr: 'KN',  label: 'Kelantan',        jpnKey: 'kelantan',        flag: '/flags/kelantan.svg' },
  { abbr: 'ML',  label: 'Melaka',          jpnKey: 'melaka',          flag: '/flags/melaka.svg' },
  { abbr: 'NS',  label: 'N. Sembilan',     jpnKey: 'negeri sembilan', flag: '/flags/ns.svg' },
  { abbr: 'PH',  label: 'Pahang',          jpnKey: 'pahang',          flag: '/flags/pahang.svg' },
  { abbr: 'PG',  label: 'Pulau Pinang',    jpnKey: 'pulau pinang',    flag: '/flags/penang.svg' },
  { abbr: 'PK',  label: 'Perak',           jpnKey: 'perak',           flag: '/flags/perak.svg' },
  { abbr: 'PS',  label: 'Perlis',          jpnKey: 'perlis',          flag: '/flags/perlis.svg' },
  { abbr: 'SB',  label: 'Sabah',           jpnKey: 'jpn sabah',       flag: '/flags/sabah.svg' },
  { abbr: 'SK',  label: 'Sarawak',         jpnKey: 'sarawak',         flag: '/flags/sarawak.svg' },
  { abbr: 'SL',  label: 'Selangor',        jpnKey: 'selangor',        flag: '/flags/selangor.svg' },
  { abbr: 'TG',  label: 'Terengganu',      jpnKey: 'terengganu',      flag: '/flags/terengganu.svg' },
  { abbr: 'KL',  label: 'WP Kuala Lumpur', jpnKey: 'w.p kuala lumpur', flag: '/flags/kl.svg' },
  { abbr: 'LB',  label: 'WP Labuan',       jpnKey: 'labuan',          flag: '/flags/labuan.svg' },
  { abbr: 'PJ',  label: 'WP Putrajaya',    jpnKey: 'putrajaya',       flag: '/flags/putrajaya.svg' },
]

function StateGrid({ statusByJPN, onStateClick }: { statusByJPN: StatusByJPN[]; onStateClick: (name: string) => void }) {
  const getJPNData = (jpnKey: string) =>
    statusByJPN.find(j => j.name.toLowerCase() === jpnKey || j.name.toLowerCase().includes(jpnKey))

  const getHeaderStyle = (jpnKey: string): React.CSSProperties => {
    const d = getJPNData(jpnKey)
    if (!d) return { background: 'linear-gradient(135deg, #1e293b 0%, #334155 100%)' }
    if (d.belum_selesai > 0) return { background: 'linear-gradient(135deg, #991b1b 0%, #ef4444 100%)' }
    if (d.dalam_tindakan > 0) return { background: 'linear-gradient(135deg, #b45309 0%, #f59e0b 100%)' }
    if (d.selesai > 0) return { background: 'linear-gradient(135deg, #065f46 0%, #10b981 100%)' }
    return { background: 'linear-gradient(135deg, #1e293b 0%, #334155 100%)' }
  }

  return (
    <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 xl:grid-cols-4 gap-4">
      {STATE_LIST.map(state => {
        const data = getJPNData(state.jpnKey)
        const total = data ? data.selesai + data.dalam_tindakan + data.belum_selesai : 0
        return (
          <div
            key={state.abbr}
            className="rounded-2xl overflow-hidden transition-all duration-200 hover:-translate-y-1 hover:shadow-2xl"
            style={{
              background: 'linear-gradient(160deg, #0d1b2e 0%, #111827 100%)',
              border: '1px solid rgba(51,65,85,0.6)',
              cursor: data ? 'pointer' : 'default',
              boxShadow: '0 2px 12px rgba(0,0,0,0.4)',
            }}
            onClick={() => data && onStateClick(data.name)}
          >
            {/* Gradient header */}
            <div
              className="h-28 flex flex-col items-center justify-center relative overflow-hidden"
              style={getHeaderStyle(state.jpnKey)}
            >
              {/* Decorative blobs */}
              <div className="absolute -top-5 -right-5 w-20 h-20 rounded-full" style={{ background: 'rgba(255,255,255,0.08)' }} />
              <div className="absolute -bottom-7 -left-5 w-24 h-24 rounded-full" style={{ background: 'rgba(0,0,0,0.12)' }} />
              {/* Flag circle */}
              <div
                className="relative z-10 w-16 h-16 rounded-full overflow-hidden shadow-xl flex-shrink-0"
                style={{ border: '2.5px solid rgba(255,255,255,0.55)', boxShadow: '0 4px 16px rgba(0,0,0,0.5)' }}
              >
                <img
                  src={state.flag}
                  alt={state.label}
                  className="w-full h-full object-cover"
                  draggable={false}
                />
              </div>
            </div>

            {/* Content */}
            <div className="px-4 py-3">
              <p className="text-white font-semibold text-center text-sm mb-3 leading-tight truncate">{state.label}</p>

              {data ? (
                <>
                  <div className="grid grid-cols-3 text-center border-t border-slate-700/40 pt-2.5">
                    <div className="border-r border-slate-700/50 pr-1">
                      <p className="text-emerald-400 font-black text-xl leading-none">{data.selesai}</p>
                      <p className="text-slate-500 text-[9px] mt-1 uppercase tracking-wide">Selesai</p>
                    </div>
                    <div className="border-r border-slate-700/50 px-1">
                      <p className="text-amber-400 font-black text-xl leading-none">{data.dalam_tindakan}</p>
                      <p className="text-slate-500 text-[9px] mt-1 uppercase tracking-wide">Tindakan</p>
                    </div>
                    <div className="pl-1">
                      <p className="text-red-400 font-black text-xl leading-none">{data.belum_selesai}</p>
                      <p className="text-slate-500 text-[9px] mt-1 uppercase tracking-wide">Belum</p>
                    </div>
                  </div>
                  {/* Progress bar */}
                  {total > 0 && (
                    <div className="flex h-1.5 rounded-full overflow-hidden mt-3">
                      {data.selesai > 0 && (
                        <div className="bg-emerald-500" style={{ width: `${data.selesai / total * 100}%` }} />
                      )}
                      {data.dalam_tindakan > 0 && (
                        <div className="bg-amber-400" style={{ width: `${data.dalam_tindakan / total * 100}%` }} />
                      )}
                      {data.belum_selesai > 0 && (
                        <div className="bg-red-500" style={{ width: `${data.belum_selesai / total * 100}%` }} />
                      )}
                    </div>
                  )}
                </>
              ) : (
                <p className="text-slate-600 text-center text-xs italic py-2">Tiada Data</p>
              )}
            </div>
          </div>
        )
      })}
    </div>
  )
}
function BahagianGrid({ statusByDepartment, onBahagianClick }: { statusByDepartment: StatusByDepartment[]; onBahagianClick: (name: string) => void }) {
  const getAbbr = (name: string): string =>
    name.split(/\s+/).filter(w => w.length > 0 && w.toLowerCase() !== 'dan').map(w => w[0].toUpperCase()).join('')

  const getHeaderStyle = (d: StatusByDepartment): React.CSSProperties => {
    if (d.belum_selesai > 0) return { background: 'linear-gradient(135deg, #991b1b 0%, #ef4444 100%)' }
    if (d.dalam_tindakan > 0) return { background: 'linear-gradient(135deg, #b45309 0%, #f59e0b 100%)' }
    if (d.selesai > 0) return { background: 'linear-gradient(135deg, #065f46 0%, #10b981 100%)' }
    return { background: 'linear-gradient(135deg, #1e293b 0%, #334155 100%)' }
  }

  return (
    <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 xl:grid-cols-4 gap-4">
      {statusByDepartment.map(dept => {
        const total = dept.selesai + dept.dalam_tindakan + dept.belum_selesai
        const abbr = getAbbr(dept.name)
        return (
          <div
            key={dept.name}
            className="rounded-2xl overflow-hidden transition-all duration-200 hover:-translate-y-1 hover:shadow-2xl cursor-pointer"
            style={{
              background: 'linear-gradient(160deg, #0d1b2e 0%, #111827 100%)',
              border: '1px solid rgba(51,65,85,0.6)',
              boxShadow: '0 2px 12px rgba(0,0,0,0.4)',
            }}
            onClick={() => onBahagianClick(dept.name)}
          >
            {/* Gradient header */}
            <div
              className="h-28 flex flex-col items-center justify-center relative overflow-hidden"
              style={getHeaderStyle(dept)}
            >
              <div className="absolute -top-5 -right-5 w-20 h-20 rounded-full" style={{ background: 'rgba(255,255,255,0.08)' }} />
              <div className="absolute -bottom-7 -left-5 w-24 h-24 rounded-full" style={{ background: 'rgba(0,0,0,0.12)' }} />
              {/* Abbreviation badge */}
              <div
                className="relative z-10 w-16 h-16 rounded-2xl flex items-center justify-center shadow-xl"
                style={{ background: 'rgba(255,255,255,0.18)', backdropFilter: 'blur(6px)', border: '1.5px solid rgba(255,255,255,0.28)' }}
              >
                <span className="font-black text-white tracking-wider" style={{ fontSize: abbr.length > 5 ? '10px' : abbr.length > 3 ? '12px' : '16px', textShadow: '0 1px 4px rgba(0,0,0,0.4)' }}>
                  {abbr}
                </span>
              </div>
            </div>

            {/* Content */}
            <div className="px-4 py-3">
              <p className="text-white font-semibold text-center text-sm mb-3 leading-tight line-clamp-2 min-h-[2.5rem]">{dept.name}</p>
              <div className="grid grid-cols-3 text-center border-t border-slate-700/40 pt-2.5">
                <div className="border-r border-slate-700/50 pr-1">
                  <p className="text-emerald-400 font-black text-xl leading-none">{dept.selesai}</p>
                  <p className="text-slate-500 text-[9px] mt-1 uppercase tracking-wide">Selesai</p>
                </div>
                <div className="border-r border-slate-700/50 px-1">
                  <p className="text-amber-400 font-black text-xl leading-none">{dept.dalam_tindakan}</p>
                  <p className="text-slate-500 text-[9px] mt-1 uppercase tracking-wide">Tindakan</p>
                </div>
                <div className="pl-1">
                  <p className="text-red-400 font-black text-xl leading-none">{dept.belum_selesai}</p>
                  <p className="text-slate-500 text-[9px] mt-1 uppercase tracking-wide">Belum</p>
                </div>
              </div>
              {total > 0 && (
                <div className="flex h-1.5 rounded-full overflow-hidden mt-3">
                  {dept.selesai > 0 && <div className="bg-emerald-500" style={{ width: `${dept.selesai / total * 100}%` }} />}
                  {dept.dalam_tindakan > 0 && <div className="bg-amber-400" style={{ width: `${dept.dalam_tindakan / total * 100}%` }} />}
                  {dept.belum_selesai > 0 && <div className="bg-red-500" style={{ width: `${dept.belum_selesai / total * 100}%` }} />}
                </div>
              )}
            </div>
          </div>
        )
      })}
    </div>
  )
}
// ─────────────────────────────────────────────────────────────────────────────

export default function DashboardLaporan() {
  const router = useRouter()
  const { user, loading: authLoading } = useAuth()
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)

  // Analytics data states
  const [statusByDepartment, setStatusByDepartment] = useState<StatusByDepartment[]>([])
  const [statusByJPN, setStatusByJPN] = useState<StatusByJPN[]>([])
  const [topDelayedSyor, setTopDelayedSyor] = useState<TopDelayedSyor[]>([])
  const [sectorIssues, setSectorIssues] = useState<SectorIssues[]>([])
  const [dimensionData, setDimensionData] = useState<DimensionData[]>([])
  const [rawSyorData, setRawSyorData] = useState<any[]>([])
  const [drilldown, setDrilldown] = useState<{
    type: 'bahagian' | 'jpn' | 'sektor'
    name: string
    items: Array<{ id: string; title: string; priority: string; status: string; createdAt: string }>
  } | null>(null)
  const [excelLoading, setExcelLoading] = useState(false)
  const [noResponseSearch, setNoResponseSearch] = useState('')
  const [noResponsePage, setNoResponsePage] = useState(1)
  const NO_RESPONSE_PER_PAGE = 10

  const handleExcelDownload = async () => {
    setExcelLoading(true)
    try {
      const { data: { session } } = await supabase.auth.getSession()
      const res = await fetch('/api/laporan/export-excel', {
        headers: { 'Authorization': `Bearer ${session?.access_token}` }
      })
      if (!res.ok) throw new Error('Gagal menjana Excel')
      const blob = await res.blob()
      const url = URL.createObjectURL(blob)
      const a = document.createElement('a')
      a.href = url
      a.download = `Laporan_Perakuan_Menteri_${new Date().toISOString().slice(0, 10)}.xlsx`
      document.body.appendChild(a)
      a.click()
      document.body.removeChild(a)
      URL.revokeObjectURL(url)
    } catch (err) {
      alert('Ralat memuat turun Excel. Sila cuba lagi.')
    } finally {
      setExcelLoading(false)
    }
  }
  useEffect(() => {
    if (!authLoading && (!user || user.role !== 'admin')) {
      router.push('/dashboard')
    }
  }, [user, authLoading, router])

  // Fetch analytics data
  useEffect(() => {
    async function fetchAnalyticsData() {
      try {
        setLoading(true)
        setError(null)

        // Fetch all syor with related data
        const { data: syorData, error: syorError } = await supabase
          .from('syor')
          .select(`
            *,
            creator:created_by(name, sector),
            status_tracking(
              id,
              status,
              updated_at,
              department:department_id(id, name, code),
              jpn:jpn_id(id, name, state)
            )
          `)

        if (syorError) throw syorError

        // Process data for analytics
        processStatusByDepartment(syorData || [])
        processStatusByJPN(syorData || [])
        processTopDelayedSyor(syorData || [])
        processSectorIssues(syorData || [])
        processDimensionData(syorData || [])
        setRawSyorData(syorData || [])

      } catch (err) {
        console.error('Analytics data fetch error:', err)
        setError(err instanceof Error ? err.message : 'Unknown error occurred')
      } finally {
        setLoading(false)
      }
    }

    if (user?.role === 'admin') {
      fetchAnalyticsData()
    }
  }, [user])

  // Data processing functions
  const processStatusByDepartment = (syorData: any[]) => {
    // For each syor, look at status_tracking entries that have a department.
    // Get the latest entry per syor+department, then tally.
    const departmentStats: { [key: string]: StatusByDepartment } = {}

    syorData.forEach(syor => {
      const tracking: any[] = syor.status_tracking || []
      // group by department id
      const deptMap = new Map<string, any>()
      const sorted = [...tracking].sort(
        (a, b) => new Date(b.updated_at || 0).getTime() - new Date(a.updated_at || 0).getTime()
      )
      for (const st of sorted) {
        if (!st.department?.id) continue
        if (!deptMap.has(st.department.id)) deptMap.set(st.department.id, st)
      }
      deptMap.forEach((st) => {
        const deptName = st.department.name
        if (!departmentStats[deptName]) {
          departmentStats[deptName] = {
            name: deptName,
            selesai: 0,
            dalam_tindakan: 0,
            belum_selesai: 0
          }
        }
        const s = st.status || 'belum_selesai'
        departmentStats[deptName][s as keyof Omit<StatusByDepartment, 'name'>]++
      })
    })

    setStatusByDepartment(Object.values(departmentStats))
  }

  const processStatusByJPN = (syorData: any[]) => {
    // Group by JPN name — each JPN record is its own entry (W.P Labuan, W.P Putrajaya etc remain separate).
    // Pulau Pinang duplicate was already merged in DB so no collision.
    // Count each syor once per JPN using its latest status entry.
    const jpnStats: { [key: string]: StatusByJPN } = {}

    syorData.forEach(syor => {
      const tracking: any[] = syor.status_tracking || []
      const jpnMap = new Map<string, any>()
      const sorted = [...tracking].sort(
        (a, b) => new Date(b.updated_at || 0).getTime() - new Date(a.updated_at || 0).getTime()
      )
      // Latest status entry per jpn_id for this syor
      for (const st of sorted) {
        if (!st.jpn?.id) continue
        if (!jpnMap.has(st.jpn.id)) jpnMap.set(st.jpn.id, st)
      }

      jpnMap.forEach((st) => {
        const jpnName = st.jpn.name
        if (!jpnStats[jpnName]) {
          jpnStats[jpnName] = { name: jpnName, selesai: 0, dalam_tindakan: 0, belum_selesai: 0 }
        }
        const s = st.status || 'belum_selesai'
        jpnStats[jpnName][s as keyof Omit<StatusByJPN, 'name'>]++
      })
    })

    setStatusByJPN(Object.values(jpnStats))
  }

  const processTopDelayedSyor = (syorData: any[]) => {
    const now = new Date()
    const rows: TopDelayedSyor[] = []

    syorData.forEach(syor => {
      const tracking: any[] = syor.status_tracking || []
      // Get latest status per entity
      const sorted = [...tracking].sort(
        (a, b) => new Date(b.updated_at || 0).getTime() - new Date(a.updated_at || 0).getTime()
      )
      const seen = new Set<string>()
      const latestPerEntity: any[] = []
      for (const st of sorted) {
        const key = st.jpn?.id ? `jpn-${st.jpn.id}` : st.department?.id ? `dept-${st.department.id}` : null
        if (key && !seen.has(key)) { seen.add(key); latestPerEntity.push({ ...st, _key: key }) }
      }

      const createdAt = syor.created_at ? new Date(syor.created_at) : now
      const daysNoResponse = Math.floor((now.getTime() - createdAt.getTime()) / (1000 * 60 * 60 * 24))

      // One row per entity that is still belum_selesai
      latestPerEntity
        .filter(st => st.status === 'belum_selesai')
        .forEach(st => {
          const entityName = st.jpn?.name || st.department?.name || 'Tidak ditetapkan'
          rows.push({
            rowKey: `${syor.id}__${st._key}`,
            id: syor.id,
            title: syor.title,
            daysNoResponse,
            assignedTo: entityName,
            priority: syor.priority,
            creatorSector: syor.creator?.sector || '-',
          })
        })
    })

    // Sort: most days no response first, then by title
    rows.sort((a, b) => b.daysNoResponse - a.daysNoResponse || a.title.localeCompare(b.title))
    setTopDelayedSyor(rows)
  }

  const processSectorIssues = (syorData: any[]) => {
    // Dynamically build sector counts from actual DB data (creator's sector)
    const sectorCounts: { [key: string]: number } = {}

    syorData.forEach(syor => {
      const sector = syor.creator?.sector
      if (sector) {
        sectorCounts[sector] = (sectorCounts[sector] || 0) + 1
      }
    })

    // If no sector data at all, show empty state
    const total = Object.values(sectorCounts).reduce((sum, count) => sum + count, 0)
    const sectorData = Object.entries(sectorCounts)
      .sort((a, b) => b[1] - a[1])
      .map(([sector, count]) => ({
        sector,
        count,
        percentage: total > 0 ? Math.round((count / total) * 100) : 0
      }))

    setSectorIssues(sectorData)
  }

  const processDimensionData = (syorData: any[]) => {
    const dimensionKeywords = {
      'Keselamatan': ['keselamatan', 'selamat', 'bahaya', 'risiko', 'kemalangan'],
      'Kepimpinan': ['kepimpinan', 'pengurusan', 'pentadbiran', 'penyeliaan'],
      'Pencapaian Murid': ['pencapaian', 'prestasi', 'keputusan', 'markah', 'gred'],
      'Infrastruktur': ['infrastruktur', 'bangunan', 'kemudahan', 'peralatan'],
      'Kurikulum': ['kurikulum', 'silibus', 'pengajaran', 'pembelajaran'],
      'Kualiti Guru': ['guru', 'pengajar', 'kemahiran', 'latihan']
    }

    const dimensionCounts: { [key: string]: number } = {}
    Object.keys(dimensionKeywords).forEach(dim => {
      dimensionCounts[dim] = 0
    })

    syorData.forEach(syor => {
      const text = (syor.title + ' ' + syor.description).toLowerCase()
      
      Object.entries(dimensionKeywords).forEach(([dimension, keywords]) => {
        const hasKeyword = keywords.some(keyword => text.includes(keyword))
        if (hasKeyword) {
          dimensionCounts[dimension]++
        }
      })
    })

    const maxCount = Math.max(...Object.values(dimensionCounts), 1)
    const dimensionData = Object.entries(dimensionCounts).map(([dimension, count]) => ({
      dimension,
      count,
      fullMark: maxCount
    }))

    setDimensionData(dimensionData)
  }

  // Drill-down helper: filter + enrich syor by bahagian/jpn/sektor
  const openDrilldown = (type: 'bahagian' | 'jpn' | 'sektor', name: string) => {
    const items = rawSyorData
      .filter(syor => {
        if (type === 'bahagian') {
          return (syor.status_tracking || []).some((st: any) => st.department?.name === name)
        } else if (type === 'jpn') {
          return (syor.status_tracking || []).some((st: any) => st.jpn?.state === name || st.jpn?.name === name)
        } else {
          return syor.creator?.sector === name
        }
      })
      .map(syor => {
        let relevantStatus = 'belum_selesai'
        if (type === 'bahagian') {
          const track = [...(syor.status_tracking || [])]
            .filter((st: any) => st.department?.name === name)
            .sort((a: any, b: any) => new Date(b.updated_at || 0).getTime() - new Date(a.updated_at || 0).getTime())
          if (track.length > 0) relevantStatus = track[0].status || 'belum_selesai'
        } else if (type === 'jpn') {
          const track = [...(syor.status_tracking || [])]
            .filter((st: any) => st.jpn?.state === name || st.jpn?.name === name)
            .sort((a: any, b: any) => new Date(b.updated_at || 0).getTime() - new Date(a.updated_at || 0).getTime())
          if (track.length > 0) relevantStatus = track[0].status || 'belum_selesai'
        }
        return {
          id: syor.id,
          title: syor.title,
          priority: syor.priority,
          status: relevantStatus,
          createdAt: syor.created_at
        }
      })
    setDrilldown({ type, name, items })
  }

  // Show loading if either auth is loading or data is loading
  if (authLoading || loading) {
    return (
      <div className="min-h-screen flex items-center justify-center" style={{ background: 'linear-gradient(135deg, #0f1629 0%, #1a2236 50%, #0f1629 100%)' }}>
        <div className="text-center">
          <div className="w-16 h-16 border-4 border-blue-500 border-t-transparent rounded-full animate-spin mx-auto mb-6"></div>
          <p className="text-slate-300 text-lg">
            {authLoading ? 'Mengesahkan pengguna...' : 'Memuat data laporan...'}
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
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 8v4m0 4h.01M21 12a9 9 0 11-18 0 9 9 0 0118 0z" />
              </svg>
            </div>
            <h3 className="text-xl font-bold text-white mb-3">Ralat Memuat Data</h3>
            <p className="text-slate-300 mb-6">{error}</p>
            <button
              onClick={() => window.location.reload()}
              className="cloudpeak-button px-6 py-3 rounded-lg transition-all"
            >
              Cuba Lagi
            </button>
          </div>
        </div>
      </div>
    )
  }

  return (
    <div className="min-h-screen" style={{ background: 'linear-gradient(135deg, #0f1629 0%, #1a2236 50%, #0f1629 100%)' }}>
      {/* <DashboardHeader /> */}
      <div className="max-w-7xl mx-auto px-6 py-12">
        <div className="mb-8 flex items-start justify-between gap-4 flex-wrap">
          <div>
            <h1 className="cloudpeak-title">Dashboard Laporan</h1>
            <p className="mt-3 text-slate-300 text-lg">Analisis komprehensif data Perakuan Menteri dan tindakan</p>
          </div>
          <button
            onClick={handleExcelDownload}
            disabled={excelLoading}
            className="flex items-center gap-2 px-5 py-3 rounded-lg font-medium text-sm transition-all disabled:opacity-60 disabled:cursor-not-allowed"
            style={{ background: 'linear-gradient(135deg, #16a34a, #15803d)', color: '#fff', boxShadow: '0 2px 8px rgba(22,163,74,0.35)' }}
          >
            {excelLoading ? (
              <>
                <svg className="w-4 h-4 animate-spin" fill="none" viewBox="0 0 24 24">
                  <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4"/>
                  <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8v8z"/>
                </svg>
                Menjana...
              </>
            ) : (
              <>
                <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 10v6m0 0l-3-3m3 3l3-3M3 17V7a2 2 0 012-2h6l2 2h6a2 2 0 012 2v8a2 2 0 01-2 2H5a2 2 0 01-2-2z" />
                </svg>
                Muat Turun Excel
              </>
            )}
          </button>
        </div>

        {/* Bar Charts Section */}
        <div className="flex flex-col gap-8 mb-8">
          {/* Status by Department — Card Grid */}
          <div className="cloudpeak-card p-6">
            <h2 className="text-xl font-bold text-white mb-2">Status Mengikut Bahagian</h2>
            <p className="text-xs text-slate-400 mb-5">Klik pada kad bahagian untuk lihat senarai Perakuan Menteri</p>
            <BahagianGrid
              statusByDepartment={statusByDepartment}
              onBahagianClick={(name) => openDrilldown('bahagian', name)}
            />
          </div>

          {/* Status by JPN — State Grid Cards */}
          <div className="cloudpeak-card p-6">
            <h2 className="text-xl font-bold text-white mb-2">Status Mengikut JPN</h2>
            <p className="text-xs text-slate-400 mb-5">Klik pada kad negeri untuk lihat senarai Perakuan Menteri</p>
            <StateGrid
              statusByJPN={statusByJPN}
              onStateClick={(name) => openDrilldown('jpn', name)}
            />
          </div>
        </div>

        {/* Senarai PM Tiada Maklum Balas */}
        <div className="cloudpeak-card p-6 mb-8">
          <div className="flex items-start justify-between flex-wrap gap-4 mb-5">
            <div>
              <h2 className="text-xl font-bold text-white">Senarai Perakuan Menteri yang tiada maklum balas</h2>
              <p className="text-xs text-slate-400 mt-1">Disusun mengikut tempoh terlama tiada tindakan &mdash; {topDelayedSyor.length} rekod</p>
            </div>
            {/* Search */}
            <div className="relative">
              <svg className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-400" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M21 21l-4.35-4.35M17 11A6 6 0 1 1 5 11a6 6 0 0 1 12 0z" />
              </svg>
              <input
                type="text"
                placeholder="Cari bahagian / JPN / peneraju..."
                value={noResponseSearch}
                onChange={e => { setNoResponseSearch(e.target.value); setNoResponsePage(1) }}
                className="pl-9 pr-4 py-2 rounded-lg text-sm text-slate-200 placeholder-slate-500 outline-none focus:ring-2 focus:ring-blue-500/50"
                style={{ background: 'rgba(30,41,59,0.8)', border: '1px solid rgba(71,85,105,0.5)', minWidth: 260 }}
              />
            </div>
          </div>

          {(() => {
            const q = noResponseSearch.toLowerCase()
            const filtered = topDelayedSyor.filter(s =>
              !q ||
              s.assignedTo.toLowerCase().includes(q) ||
              s.creatorSector.toLowerCase().includes(q) ||
              s.title.toLowerCase().includes(q)
            )
            const totalPages = Math.max(1, Math.ceil(filtered.length / NO_RESPONSE_PER_PAGE))
            const page = Math.min(noResponsePage, totalPages)
            const paged = filtered.slice((page - 1) * NO_RESPONSE_PER_PAGE, page * NO_RESPONSE_PER_PAGE)

            if (topDelayedSyor.length === 0) return (
              <div className="text-center py-12">
                <div className="w-16 h-16 bg-green-500/20 rounded-full flex items-center justify-center mx-auto mb-4">
                  <svg className="w-8 h-8 text-green-400" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M5 13l4 4L19 7" />
                  </svg>
                </div>
                <p className="text-slate-300">Tiada Perakuan Menteri yang tiada maklum balas ketika ini</p>
                <p className="text-slate-400 text-sm mt-2">Semua Perakuan Menteri telah diambil tindakan</p>
              </div>
            )

            return (
              <>
                {/* Table */}
                <div className="overflow-x-auto rounded-xl" style={{ border: '1px solid rgba(51,65,85,0.5)' }}>
                  <table className="w-full text-sm">
                    <thead>
                      <tr style={{ background: 'rgba(15,23,42,0.8)', borderBottom: '1px solid rgba(51,65,85,0.6)' }}>
                        <th className="px-4 py-3 text-left text-xs font-semibold text-slate-400 uppercase tracking-wider w-12">#</th>
                        <th className="px-4 py-3 text-left text-xs font-semibold text-slate-400 uppercase tracking-wider">Tajuk Perakuan Menteri</th>
                        <th className="px-4 py-3 text-left text-xs font-semibold text-slate-400 uppercase tracking-wider">Bahagian / JPN</th>
                        <th className="px-4 py-3 text-left text-xs font-semibold text-slate-400 uppercase tracking-wider">Peneraju</th>
                        <th className="px-4 py-3 text-center text-xs font-semibold text-slate-400 uppercase tracking-wider">Keutamaan</th>
                        <th className="px-4 py-3 text-center text-xs font-semibold text-slate-400 uppercase tracking-wider">Hari Tiada Maklum Balas</th>
                      </tr>
                    </thead>
                    <tbody>
                      {paged.length === 0 ? (
                        <tr>
                          <td colSpan={6} className="text-center py-10 text-slate-500 italic">Tiada rekod sepadan carian</td>
                        </tr>
                      ) : paged.map((syor, i) => {
                        const rowNum = (page - 1) * NO_RESPONSE_PER_PAGE + i + 1
                        const isEven = i % 2 === 0
                        return (
                          <tr
                            key={syor.rowKey}
                            onClick={() => router.push(`/syor/${syor.id}`)}
                            className="cursor-pointer transition-colors duration-150 hover:bg-slate-700/40"
                            style={{ background: isEven ? 'rgba(15,23,42,0.4)' : 'rgba(30,41,59,0.3)', borderBottom: '1px solid rgba(51,65,85,0.3)' }}
                          >
                            <td className="px-4 py-3 text-slate-500 font-mono text-xs">{rowNum}</td>
                            <td className="px-4 py-3">
                              <p className="text-white font-medium leading-snug line-clamp-2 max-w-xs">{syor.title}</p>
                            </td>
                            <td className="px-4 py-3 text-slate-300 text-xs max-w-[180px]">
                              <span className="line-clamp-2">{syor.assignedTo}</span>
                            </td>
                            <td className="px-4 py-3 text-slate-400 text-xs">{syor.creatorSector}</td>
                            <td className="px-4 py-3 text-center">
                              <span className={`inline-block px-2.5 py-1 text-xs font-medium rounded-full ${
                                syor.priority === 'kritikal' ? 'bg-red-500/20 text-red-300' :
                                syor.priority === 'tinggi' ? 'bg-orange-500/20 text-orange-300' :
                                syor.priority === 'sederhana' ? 'bg-yellow-500/20 text-yellow-300' :
                                'bg-green-500/20 text-green-300'
                              }`}>{syor.priority}</span>
                            </td>
                            <td className="px-4 py-3 text-center">
                              <span className={`text-lg font-black ${
                                syor.daysNoResponse >= 30 ? 'text-red-400' :
                                syor.daysNoResponse >= 14 ? 'text-amber-400' : 'text-slate-300'
                              }`}>{syor.daysNoResponse}</span>
                              <p className="text-slate-600 text-[10px]">hari</p>
                            </td>
                          </tr>
                        )
                      })}
                    </tbody>
                  </table>
                </div>

                {/* Pagination */}
                {totalPages > 1 && (
                  <div className="flex items-center justify-between mt-4 px-1">
                    <p className="text-xs text-slate-500">
                      Menunjukkan {(page - 1) * NO_RESPONSE_PER_PAGE + 1}–{Math.min(page * NO_RESPONSE_PER_PAGE, filtered.length)} daripada {filtered.length} rekod
                    </p>
                    <div className="flex items-center gap-1">
                      <button
                        onClick={() => setNoResponsePage(p => Math.max(1, p - 1))}
                        disabled={page === 1}
                        className="px-3 py-1.5 rounded-lg text-xs text-slate-300 disabled:opacity-30 disabled:cursor-not-allowed hover:bg-slate-700/50 transition-colors"
                        style={{ border: '1px solid rgba(71,85,105,0.5)' }}
                      >← Prev</button>
                      {Array.from({ length: totalPages }, (_, i) => i + 1)
                        .filter(p => p === 1 || p === totalPages || Math.abs(p - page) <= 1)
                        .reduce<(number | '...')[]>((acc, p, idx, arr) => {
                          if (idx > 0 && typeof arr[idx - 1] === 'number' && (p as number) - (arr[idx - 1] as number) > 1) acc.push('...')
                          acc.push(p); return acc
                        }, [])
                        .map((p, idx) => p === '...' ? (
                          <span key={`ellipsis-${idx}`} className="px-2 text-slate-600 text-xs">…</span>
                        ) : (
                          <button
                            key={p}
                            onClick={() => setNoResponsePage(p as number)}
                            className={`w-8 h-8 rounded-lg text-xs font-medium transition-colors ${
                              page === p ? 'text-white' : 'text-slate-400 hover:bg-slate-700/50'
                            }`}
                            style={page === p ? { background: 'linear-gradient(135deg, #3b82f6, #2563eb)' } : { border: '1px solid rgba(71,85,105,0.4)' }}
                          >{p}</button>
                        ))}
                      <button
                        onClick={() => setNoResponsePage(p => Math.min(totalPages, p + 1))}
                        disabled={page === totalPages}
                        className="px-3 py-1.5 rounded-lg text-xs text-slate-300 disabled:opacity-30 disabled:cursor-not-allowed hover:bg-slate-700/50 transition-colors"
                        style={{ border: '1px solid rgba(71,85,105,0.5)' }}
                      >Next →</button>
                    </div>
                  </div>
                )}
              </>
            )
          })()}
        </div>

        {/* Pie Chart and Spider Web Chart */}
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-8">
          {/* Sector Issues Pie Chart */}
          <div className="cloudpeak-card p-6">
            <h2 className="text-xl font-bold text-white mb-6">Maklum Balas Perakuan Menteri ikut Sektor Peneraju</h2>
            <p className="text-xs text-slate-400 mb-4">Klik pada slice untuk lihat syor sektor peneraju</p>
            <ResponsiveContainer width="100%" height={260}>
              <PieChart>
                <Pie
                  data={sectorIssues}
                  cx="50%"
                  cy="50%"
                  labelLine={false}
                  label={false}
                  outerRadius={100}
                  fill="#8884d8"
                  dataKey="count"
                  style={{ cursor: 'pointer' }}
                  onClick={(data) => {
                    if (data?.sector) openDrilldown('sektor', data.sector)
                  }}
                >
                  {sectorIssues.map((entry, index) => (
                    <Cell
                      key={`cell-${index}`}
                      fill={COLORS[index % COLORS.length]}
                      stroke={drilldown?.name === entry.sector ? '#fff' : 'none'}
                      strokeWidth={drilldown?.name === entry.sector ? 3 : 0}
                    />
                  ))}
                </Pie>
                <Tooltip 
                  formatter={(value: any, name: any, props: any) => [
                    `${value} syor (${props.payload.percentage}%)`,
                    props.payload.sector
                  ]}
                  contentStyle={{ 
                    backgroundColor: '#1e293b', 
                    border: '1px solid #334155',
                    borderRadius: '8px',
                    color: '#f8fafc'
                  }} 
                />
              </PieChart>
            </ResponsiveContainer>
            <div className="mt-4 flex flex-wrap justify-center gap-4">
              {sectorIssues.map((sector, index) => (
                <div
                  key={sector.sector}
                  className="flex items-center gap-2 px-3 py-2 bg-slate-800/40 rounded-lg cursor-pointer hover:ring-2 hover:ring-white/30 transition-all"
                  onClick={() => openDrilldown('sektor', sector.sector)}
                >
                  <div 
                    className="w-3 h-3 rounded-full flex-shrink-0" 
                    style={{ backgroundColor: COLORS[index % COLORS.length] }}
                  />
                  <span className="text-sm text-white font-medium">{sector.sector}</span>
                  <span className="text-sm text-slate-400">({sector.count} — {sector.percentage}%)</span>
                </div>
              ))}
            </div>
          </div>

          {/* Dimension Spider Web Chart */}
          <div className="cloudpeak-card p-6">
            <h2 className="text-xl font-bold text-white mb-6">Dimensi Tumpuan Perakuan Menteri</h2>
            <ResponsiveContainer width="100%" height={300}>
              <RadarChart data={dimensionData}>
                <PolarGrid stroke="#334155" />
                <PolarAngleAxis dataKey="dimension" tick={{ fontSize: 12, fill: '#94a3b8' }} />
                <PolarRadiusAxis 
                  angle={90} 
                  domain={[0, 'dataMax']} 
                  tick={{ fontSize: 10, fill: '#94a3b8' }} 
                />
                <Radar
                  name="Bilangan Perakuan Menteri"
                  dataKey="count"
                  stroke="#3B82F6"
                  fill="#3B82F6"
                  fillOpacity={0.2}
                  strokeWidth={2}
                />
                <Tooltip 
                  contentStyle={{ 
                    backgroundColor: '#1e293b', 
                    border: '1px solid #334155',
                    borderRadius: '8px',
                    color: '#f8fafc'
                  }} 
                />
              </RadarChart>
            </ResponsiveContainer>
          </div>
        </div>
      </div>

      {/* Drilldown Modal */}
      {drilldown && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-4"
          style={{ backgroundColor: 'rgba(0,0,0,0.7)', backdropFilter: 'blur(4px)' }}
          onClick={() => setDrilldown(null)}
        >
          <div
            className="w-full max-w-2xl rounded-xl shadow-2xl overflow-hidden"
            style={{ background: '#1a2236', border: '1px solid rgba(148,163,184,0.15)', maxHeight: '80vh' }}
            onClick={e => e.stopPropagation()}
          >
            {/* Modal Header */}
            <div className="flex items-start justify-between p-6" style={{ borderBottom: '1px solid rgba(148,163,184,0.15)' }}>
              <div>
                <p className="text-xs text-slate-400 uppercase tracking-wider mb-1">
                  {drilldown.type === 'bahagian' ? 'Bahagian' : drilldown.type === 'jpn' ? 'JPN' : 'Sektor Peneraju'}
                </p>
                <h3 className="text-xl font-bold text-white">{drilldown.name}</h3>
                <p className="text-slate-400 text-sm mt-1">{drilldown.items.length} Perakuan Menteri dijumpai</p>
              </div>
              <button
                onClick={() => setDrilldown(null)}
                className="text-slate-400 hover:text-white p-2 rounded-lg hover:bg-slate-700/50 transition-colors ml-4 mt-1"
              >
                <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" />
                </svg>
              </button>
            </div>

            {/* Modal Body */}
            <div className="overflow-y-auto p-6 space-y-3" style={{ maxHeight: 'calc(80vh - 110px)' }}>
              {drilldown.items.length === 0 ? (
                <div className="text-center py-12 text-slate-400">Tiada Perakuan Menteri dijumpai untuk entiti ini.</div>
              ) : (
                drilldown.items.map(item => (
                  <div
                    key={item.id}
                    onClick={() => router.push(`/syor/${item.id}`)}
                    className="flex items-start gap-4 p-4 rounded-lg cursor-pointer transition-all hover:bg-slate-700/40"
                    style={{ background: 'rgba(30,41,59,0.5)', border: '1px solid rgba(148,163,184,0.1)' }}
                  >
                    {/* Status dot */}
                    <div className="flex-shrink-0 mt-1">
                      <div className={`w-3 h-3 rounded-full ${
                        item.status === 'selesai' ? 'bg-green-400' :
                        item.status === 'dalam_tindakan' ? 'bg-amber-400' : 'bg-red-400'
                      }`} />
                    </div>
                    {/* Content */}
                    <div className="flex-1 min-w-0">
                      <p className="text-white text-sm font-medium leading-snug line-clamp-2">{item.title}</p>
                      <p className="text-slate-500 text-xs mt-1">
                        {new Date(item.createdAt).toLocaleDateString('ms-MY', { day: '2-digit', month: 'short', year: 'numeric' })}
                      </p>
                    </div>
                    {/* Badges */}
                    <div className="flex flex-col items-end gap-2 flex-shrink-0">
                      <span className={`px-2 py-0.5 rounded-full text-xs font-medium ${
                        item.status === 'selesai' ? 'bg-green-500/20 text-green-300' :
                        item.status === 'dalam_tindakan' ? 'bg-amber-500/20 text-amber-300' :
                        'bg-red-500/20 text-red-300'
                      }`}>
                        {item.status === 'selesai' ? 'Selesai' : item.status === 'dalam_tindakan' ? 'Dalam Tindakan' : 'Belum Tindakan'}
                      </span>
                      <span className={`px-2 py-0.5 rounded-full text-xs ${
                        item.priority === 'kritikal' ? 'bg-red-500/20 text-red-300' :
                        item.priority === 'tinggi' ? 'bg-orange-500/20 text-orange-300' :
                        item.priority === 'sederhana' ? 'bg-yellow-500/20 text-yellow-300' :
                        'bg-slate-500/20 text-slate-300'
                      }`}>
                        {item.priority}
                      </span>
                    </div>
                    {/* Arrow */}
                    <svg className="w-4 h-4 text-slate-500 flex-shrink-0 mt-1" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 5l7 7-7 7" />
                    </svg>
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