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
import type { StatusType } from '@/types'
import { ChevronRight, CircleCheck, Download, Inbox, RotateCw, Search, X } from 'lucide-react'
import { Badge, StatusBadge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Card, CardBody, CardHeader } from '@/components/ui/card'
import { Alert, Input, Spinner } from '@/components/ui/field'
import { EmptyState, PageContainer, PageHeader, Skeleton } from '@/components/ui/page'
import { StatTile } from '@/components/ui/stat-tile'
import { Pager } from '@/components/syor/syor-ui'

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

// Categorical (identity) palette for the dark surface — validated with the dataviz checker (CVD/contrast pass)
const COLORS = ['#9887ef', '#e76624', '#00a888', '#d28e05', '#e24d8b', '#338ced']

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

function statusAccent(d?: { selesai: number; dalam_tindakan: number; belum_selesai: number }) {
  if (!d) return 'before:bg-line'
  if (d.belum_selesai > 0) return 'before:bg-bad'
  if (d.dalam_tindakan > 0) return 'before:bg-warn'
  if (d.selesai > 0) return 'before:bg-ok'
  return 'before:bg-line'
}

function EntityTile({
  name,
  avatar,
  data,
  onClick,
}: {
  name: string
  avatar: React.ReactNode
  data?: { selesai: number; dalam_tindakan: number; belum_selesai: number }
  onClick?: () => void
}) {
  const total = data ? data.selesai + data.dalam_tindakan + data.belum_selesai : 0
  const pctDone = total > 0 ? Math.round((data!.selesai / total) * 100) : 0
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={!onClick}
      className={`group relative overflow-hidden rounded-xl border border-line bg-panel p-3.5 text-left transition duration-200 before:absolute before:inset-x-0 before:top-0 before:h-[3px] enabled:hover:-translate-y-0.5 enabled:hover:border-line-strong enabled:hover:shadow-[0_12px_30px_-12px_rgba(0,0,0,0.8)] disabled:cursor-default ${statusAccent(data)}`}
    >
      <div className="flex items-center gap-3">
        {avatar}
        <div className="min-w-0 flex-1">
          <p className="line-clamp-2 text-[0.8125rem] font-semibold leading-tight text-ink">{name}</p>
          {data && <p className="tabular mt-0.5 text-xs text-ink-muted">{total} tugasan · {pctDone}% selesai</p>}
        </div>
      </div>
      {data ? (
        <>
          <div className="tabular mt-3 grid grid-cols-3 gap-1 text-center">
            <div className="rounded-md bg-ok-soft py-1">
              <p className="text-base font-semibold leading-none text-ok-ink">{data.selesai}</p>
              <p className="mt-0.5 text-[0.625rem] uppercase tracking-wide text-ok-ink/80">Selesai</p>
            </div>
            <div className="rounded-md bg-warn-soft py-1">
              <p className="text-base font-semibold leading-none text-warn-ink">{data.dalam_tindakan}</p>
              <p className="mt-0.5 text-[0.625rem] uppercase tracking-wide text-warn-ink/80">Tindakan</p>
            </div>
            <div className="rounded-md bg-bad-soft py-1">
              <p className="text-base font-semibold leading-none text-bad-ink">{data.belum_selesai}</p>
              <p className="mt-0.5 text-[0.625rem] uppercase tracking-wide text-bad-ink/80">Belum</p>
            </div>
          </div>
          {total > 0 && (
            <div className="mt-2.5 flex h-1 overflow-hidden rounded-full bg-line" aria-hidden="true">
              {data.selesai > 0 && <div className="bg-ok" style={{ width: `${data.selesai / total * 100}%` }} />}
              {data.dalam_tindakan > 0 && <div className="bg-warn" style={{ width: `${data.dalam_tindakan / total * 100}%` }} />}
              {data.belum_selesai > 0 && <div className="bg-bad" style={{ width: `${data.belum_selesai / total * 100}%` }} />}
            </div>
          )}
        </>
      ) : (
        <p className="mt-3 text-center text-xs italic text-ink-faint">Tiada data</p>
      )}
    </button>
  )
}

function StateGrid({ statusByJPN, onStateClick }: { statusByJPN: StatusByJPN[]; onStateClick: (name: string) => void }) {
  const getJPNData = (jpnKey: string) =>
    statusByJPN.find(j => j.name.toLowerCase() === jpnKey || j.name.toLowerCase().includes(jpnKey))

  return (
    <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-3 xl:grid-cols-4">
      {STATE_LIST.map(state => {
        const data = getJPNData(state.jpnKey)
        return (
          <EntityTile
            key={state.abbr}
            name={state.label}
            data={data}
            onClick={data ? () => onStateClick(data.name) : undefined}
            avatar={
              <span className="size-9 shrink-0 overflow-hidden rounded-full ring-2 ring-line-strong">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={state.flag} alt="" className="h-full w-full object-cover" draggable={false} />
              </span>
            }
          />
        )
      })}
    </div>
  )
}

function BahagianGrid({ statusByDepartment, onBahagianClick }: { statusByDepartment: StatusByDepartment[]; onBahagianClick: (name: string) => void }) {
  const getAbbr = (name: string): string =>
    name.split(/\s+/).filter(w => w.length > 0 && w.toLowerCase() !== 'dan').map(w => w[0].toUpperCase()).join('')

  return (
    <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-3 xl:grid-cols-4">
      {statusByDepartment.map(dept => {
        const abbr = getAbbr(dept.name)
        return (
          <EntityTile
            key={dept.name}
            name={dept.name}
            data={dept}
            onClick={() => onBahagianClick(dept.name)}
            avatar={
              <span className={`flex size-9 shrink-0 items-center justify-center rounded-lg bg-brand-soft font-semibold tracking-wide text-brand-ink ring-1 ring-brand/30 ${abbr.length > 4 ? 'text-[0.5625rem]' : 'text-[0.6875rem]'}`}>
                {abbr.slice(0, 6)}
              </span>
            }
          />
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
      <PageContainer>
        <Skeleton className="h-7 w-56" />
        <Skeleton className="mt-2 h-4 w-96 max-w-full" />
        <div className="mt-6 grid grid-cols-2 gap-2.5 sm:grid-cols-3 xl:grid-cols-4">
          {Array.from({ length: 8 }, (_, i) => <Skeleton key={i} className="h-32 rounded-xl" />)}
        </div>
        <p className="mt-4 flex items-center gap-2 text-[0.8125rem] text-ink-muted">
          <Spinner /> {authLoading ? 'Mengesahkan pengguna…' : 'Memuat data laporan…'}
        </p>
      </PageContainer>
    )
  }

  if (error) {
    return (
      <PageContainer className="flex min-h-[60vh] items-center justify-center">
        <div className="w-full max-w-md rounded-2xl border border-line bg-panel p-6">
          <Alert tone="bad" title="Ralat memuat data">{error}</Alert>
          <Button variant="secondary" className="mt-4 w-full" onClick={() => window.location.reload()}>
            <RotateCw aria-hidden="true" /> Cuba lagi
          </Button>
        </div>
      </PageContainer>
    )
  }

  const tooltipStyle = {
    backgroundColor: 'var(--raised)',
    border: '1px solid var(--line-strong)',
    borderRadius: 10,
    color: 'var(--ink)',
    fontSize: 12,
    boxShadow: '0 12px 30px -10px rgba(0,0,0,0.7)',
  }
  const totals = statusByDepartment.concat(statusByJPN).reduce(
    (acc, d) => ({ s: acc.s + d.selesai, d: acc.d + d.dalam_tindakan, b: acc.b + d.belum_selesai }),
    { s: 0, d: 0, b: 0 }
  )
  const totalTugasan = totals.s + totals.d + totals.b

  return (
    <PageContainer>
      <PageHeader
        title="Laporan"
        description="Analisis status Perakuan Menteri mengikut Bahagian, JPN dan sektor peneraju."
        actions={
          <Button onClick={handleExcelDownload} disabled={excelLoading}>
            {excelLoading ? <><Spinner /> Menjana…</> : <><Download aria-hidden="true" /> Muat turun Excel</>}
          </Button>
        }
      />

      {/* Ringkasan tugasan */}
      <div className="mb-6 grid grid-cols-2 gap-3 lg:grid-cols-4">
        <StatTile label="Jumlah tugasan" value={totalTugasan} tone="brand" footnote="Bahagian + JPN" />
        <StatTile label="Selesai" value={totals.s} tone="ok" aside={`${totalTugasan ? Math.round(totals.s / totalTugasan * 100) : 0}%`} percent={totalTugasan ? totals.s / totalTugasan * 100 : 0} />
        <StatTile label="Dalam tindakan" value={totals.d} tone="warn" aside={`${totalTugasan ? Math.round(totals.d / totalTugasan * 100) : 0}%`} percent={totalTugasan ? totals.d / totalTugasan * 100 : 0} />
        <StatTile label="Tiada maklum balas" value={topDelayedSyor.length} tone="bad" footnote="Rekod dalam senarai di bawah" />
      </div>

      <div className="mb-6 grid gap-4 xl:grid-cols-2">
        {/* Status by Department — Card Grid */}
        <Card>
          <CardHeader title="Status mengikut Bahagian" description="Klik kad untuk senarai Perakuan Menteri" action={<Badge tone="neutral" className="tabular">{statusByDepartment.length}</Badge>} />
          <CardBody>
            <BahagianGrid statusByDepartment={statusByDepartment} onBahagianClick={(name) => openDrilldown('bahagian', name)} />
          </CardBody>
        </Card>

        {/* Status by JPN — State Grid Cards */}
        <Card>
          <CardHeader title="Status mengikut JPN" description="Klik kad negeri untuk senarai Perakuan Menteri" action={<Badge tone="neutral" className="tabular">{STATE_LIST.length}</Badge>} />
          <CardBody>
            <StateGrid statusByJPN={statusByJPN} onStateClick={(name) => openDrilldown('jpn', name)} />
          </CardBody>
        </Card>
      </div>

      {/* Senarai PM Tiada Maklum Balas */}
      <Card className="mb-6">
        <div className="flex flex-wrap items-start justify-between gap-3 px-5 pt-4 pb-3">
          <div>
            <h2 className="text-[0.9375rem] font-semibold text-ink">Perakuan Menteri tiada maklum balas</h2>
            <p className="mt-0.5 text-xs text-ink-muted">Disusun mengikut tempoh terlama tiada tindakan · {topDelayedSyor.length} rekod</p>
          </div>
          <Input
            aria-label="Cari bahagian, JPN atau peneraju"
            icon={<Search />}
            placeholder="Cari bahagian / JPN / peneraju…"
            value={noResponseSearch}
            onChange={e => { setNoResponseSearch(e.target.value); setNoResponsePage(1) }}
            className="h-9 w-full sm:w-72"
          />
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
            <CardBody>
              <EmptyState icon={<CircleCheck />} title="Tiada Perakuan Menteri tanpa maklum balas" description="Semua Perakuan Menteri telah diambil tindakan." />
            </CardBody>
          )

          return (
            <>
              <div className="overflow-x-auto border-t border-line">
                <table className="w-full text-[0.875rem]">
                  <thead className="bg-sunken/60 text-left text-xs font-medium uppercase tracking-wider text-ink-muted">
                    <tr>
                      <th className="w-12 px-5 py-3">#</th>
                      <th className="px-5 py-3">Tajuk Perakuan Menteri</th>
                      <th className="px-5 py-3">Bahagian / JPN</th>
                      <th className="px-5 py-3">Peneraju</th>
                      <th className="px-5 py-3 text-center">Keutamaan</th>
                      <th className="px-5 py-3 text-right">Hari tiada maklum balas</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-line">
                    {paged.length === 0 ? (
                      <tr>
                        <td colSpan={6} className="py-10 text-center italic text-ink-faint">Tiada rekod sepadan carian</td>
                      </tr>
                    ) : paged.map((syor, i) => {
                      const rowNum = (page - 1) * NO_RESPONSE_PER_PAGE + i + 1
                      return (
                        <tr
                          key={syor.rowKey}
                          onClick={() => router.push(`/syor/${syor.id}`)}
                          className="cursor-pointer transition-colors hover:bg-sunken"
                        >
                          <td className="tabular px-5 py-3 text-xs text-ink-faint">{rowNum}</td>
                          <td className="px-5 py-3">
                            <p className="line-clamp-2 max-w-sm font-medium leading-snug text-ink">{syor.title}</p>
                          </td>
                          <td className="max-w-[200px] px-5 py-3 text-[0.8125rem] text-ink"><span className="line-clamp-2">{syor.assignedTo}</span></td>
                          <td className="px-5 py-3 text-[0.8125rem] text-ink-muted">{syor.creatorSector}</td>
                          <td className="px-5 py-3 text-center">
                            <Badge tone={syor.priority === 'kritikal' ? 'bad' : syor.priority === 'tinggi' ? 'warn' : 'neutral'}>{syor.priority}</Badge>
                          </td>
                          <td className="px-5 py-3 text-right">
                            <span className={`tabular text-base font-semibold ${
                              syor.daysNoResponse >= 30 ? 'text-bad-ink' :
                              syor.daysNoResponse >= 14 ? 'text-warn-ink' : 'text-ink'
                            }`}>{syor.daysNoResponse}</span>
                            <span className="ml-1 text-xs text-ink-faint">hari</span>
                          </td>
                        </tr>
                      )
                    })}
                  </tbody>
                </table>
              </div>

              {/* Pagination */}
              {totalPages > 1 && (
                <div className="flex flex-wrap items-center justify-between gap-3 border-t border-line px-5 py-3">
                  <p className="tabular text-xs text-ink-muted">
                    {(page - 1) * NO_RESPONSE_PER_PAGE + 1}–{Math.min(page * NO_RESPONSE_PER_PAGE, filtered.length)} daripada {filtered.length} rekod
                  </p>
                  <Pager page={page} total={totalPages} onChange={setNoResponsePage} />
                </div>
              )}
            </>
          )
        })()}
      </Card>

      {/* Pie Chart and Spider Web Chart */}
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
        {/* Sector Issues Pie Chart */}
        <Card>
          <CardHeader title="Perakuan Menteri ikut sektor peneraju" description="Klik pada potongan atau label untuk senarai syor sektor" />
          <CardBody>
            <ResponsiveContainer width="100%" height={260}>
              <PieChart>
                <Pie
                  data={sectorIssues}
                  cx="50%"
                  cy="50%"
                  labelLine={false}
                  label={false}
                  innerRadius={62}
                  outerRadius={104}
                  paddingAngle={1}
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
                      stroke={drilldown?.name === entry.sector ? 'var(--ink)' : 'var(--panel)'}
                      strokeWidth={2}
                    />
                  ))}
                </Pie>
                <Tooltip
                  formatter={(value: any, name: any, props: any) => [
                    `${value} syor (${props.payload.percentage}%)`,
                    props.payload.sector
                  ]}
                  contentStyle={tooltipStyle}
                  itemStyle={{ color: 'var(--ink)' }}
                />
              </PieChart>
            </ResponsiveContainer>
            <div className="mt-3 flex flex-wrap justify-center gap-1.5">
              {sectorIssues.map((sector, index) => (
                <button
                  type="button"
                  key={sector.sector}
                  className="inline-flex items-center gap-2 rounded-full border border-line bg-sunken/60 px-3 py-1.5 text-[0.8125rem] transition-colors hover:border-line-strong"
                  onClick={() => openDrilldown('sektor', sector.sector)}
                >
                  <span className="size-2.5 shrink-0 rounded-full" style={{ backgroundColor: COLORS[index % COLORS.length] }} aria-hidden="true" />
                  <span className="font-medium text-ink">{sector.sector}</span>
                  <span className="tabular text-ink-muted">{sector.count} · {sector.percentage}%</span>
                </button>
              ))}
            </div>
          </CardBody>
        </Card>

        {/* Dimension Spider Web Chart */}
        <Card>
          <CardHeader title="Dimensi tumpuan Perakuan Menteri" description="Bilangan Perakuan Menteri bagi setiap dimensi" />
          <CardBody>
            <ResponsiveContainer width="100%" height={320}>
              <RadarChart data={dimensionData}>
                <PolarGrid stroke="var(--line-strong)" />
                <PolarAngleAxis dataKey="dimension" tick={{ fontSize: 12, fill: 'var(--ink-muted)' }} />
                <PolarRadiusAxis angle={90} domain={[0, 'dataMax']} tick={{ fontSize: 10, fill: 'var(--ink-faint)' }} axisLine={false} />
                <Radar
                  name="Bilangan Perakuan Menteri"
                  dataKey="count"
                  stroke="#9887ef"
                  fill="#9887ef"
                  fillOpacity={0.22}
                  strokeWidth={2}
                  dot={{ r: 4, fill: '#9887ef', stroke: 'var(--panel)', strokeWidth: 2 }}
                />
                <Tooltip contentStyle={tooltipStyle} itemStyle={{ color: 'var(--ink)' }} />
              </RadarChart>
            </ResponsiveContainer>
          </CardBody>
        </Card>
      </div>

      {/* Drilldown Modal */}
      {drilldown && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4" role="dialog" aria-modal="true" aria-labelledby="drill-title">
          <button type="button" aria-label="Tutup" className="absolute inset-0 bg-black/70 backdrop-blur-sm" onClick={() => setDrilldown(null)} />
          <div className="relative flex max-h-[85vh] w-full max-w-2xl flex-col overflow-hidden rounded-2xl border border-line bg-raised shadow-2xl">
            <div className="flex items-start justify-between gap-4 border-b border-line px-5 py-4">
              <div className="min-w-0">
                <p className="text-xs font-medium uppercase tracking-wider text-ink-faint">
                  {drilldown.type === 'bahagian' ? 'Bahagian' : drilldown.type === 'jpn' ? 'JPN' : 'Sektor peneraju'}
                </p>
                <h3 id="drill-title" className="mt-0.5 text-base font-semibold text-ink">{drilldown.name}</h3>
                <p className="tabular mt-0.5 text-xs text-ink-muted">{drilldown.items.length} Perakuan Menteri dijumpai</p>
              </div>
              <Button variant="ghost" size="icon" aria-label="Tutup" onClick={() => setDrilldown(null)}>
                <X aria-hidden="true" />
              </Button>
            </div>

            <div className="space-y-2 overflow-y-auto p-4 sm:p-5">
              {drilldown.items.length === 0 ? (
                <EmptyState icon={<Inbox />} title="Tiada Perakuan Menteri dijumpai untuk entiti ini." />
              ) : (
                drilldown.items.map(item => (
                  <button
                    type="button"
                    key={item.id}
                    onClick={() => router.push(`/syor/${item.id}`)}
                    className="flex w-full items-start gap-3 rounded-lg border border-line bg-panel p-3.5 text-left transition-colors hover:border-line-strong hover:bg-sunken"
                  >
                    <div className="min-w-0 flex-1">
                      <p className="line-clamp-2 text-[0.875rem] font-medium leading-snug text-ink">{item.title}</p>
                      <p className="tabular mt-1 text-xs text-ink-faint">
                        {new Date(item.createdAt).toLocaleDateString('ms-MY', { day: '2-digit', month: 'short', year: 'numeric' })}
                      </p>
                    </div>
                    <div className="flex shrink-0 flex-col items-end gap-1.5">
                      <StatusBadge status={(item.status || 'belum_selesai') as StatusType} />
                      {item.priority && (
                        <Badge tone={item.priority === 'kritikal' ? 'bad' : item.priority === 'tinggi' ? 'warn' : 'neutral'}>{item.priority}</Badge>
                      )}
                    </div>
                    <ChevronRight className="mt-0.5 size-4 shrink-0 text-ink-faint" aria-hidden="true" />
                  </button>
                ))
              )}
            </div>
          </div>
        </div>
      )}
    </PageContainer>
  )
}