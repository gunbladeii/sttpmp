import * as React from 'react'
import { Building2, ChevronLeft, ChevronRight, Eye, ShieldCheck, Target } from 'lucide-react'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'

/** Coloured left edge for a row/card, by deadline urgency. */
export function urgencyEdge(isOverdue: boolean, isOverdueInAction: boolean, isUrgent: boolean, isApproaching: boolean) {
  if (isOverdue) return 'shadow-[inset_3px_0_0_var(--bad)]'
  if (isOverdueInAction || isUrgent) return 'shadow-[inset_3px_0_0_var(--warn)]'
  if (isApproaching) return 'shadow-[inset_3px_0_0_color-mix(in_oklab,var(--warn)_50%,transparent)]'
  return ''
}

export function UrgencyBadge({ days, isOverdue, isOverdueInAction, isUrgent, isApproaching }: {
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

export function EntityChip({ name, type, highlight = false }: { name: string; type?: 'jpn' | 'bahagian'; highlight?: boolean }) {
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

export function SectionTitle({ title, hint }: { title: string; hint?: string }) {
  return (
    <div className="mb-2.5 flex flex-wrap items-baseline gap-x-3 gap-y-1">
      <h2 className="text-[0.9375rem] font-semibold text-ink">{title}</h2>
      {hint && <span className="text-xs text-ink-muted">{hint}</span>}
    </div>
  )
}

/** Chips describing what slice of data the signed-in user sees. */
export function RoleScope({ role, details }: { role?: string; details?: any }) {
  const icon = 'size-3'
  if (role === 'penyelaras_bahagian' && details?.department)
    return <Badge tone="brand"><Building2 className={icon} aria-hidden="true" />Bahagian: {details.department.name}</Badge>
  if (role === 'penyelaras_jpn' && details?.jpn)
    return <Badge tone="brand"><Building2 className={icon} aria-hidden="true" />JPN: {details.jpn.name}, {details.jpn.state}</Badge>
  if (role === 'penyelaras_jnn' && details?.jpn)
    return (
      <>
        <Badge tone="brand"><Building2 className={icon} aria-hidden="true" />JPN: {details.jpn.name}, {details.jpn.state}</Badge>
        <Badge tone="neutral"><Eye className={icon} aria-hidden="true" />Lihat sahaja</Badge>
      </>
    )
  if (role === 'peneraju_pemeriksaan' && details?.sector)
    return <Badge tone="brand"><Target className={icon} aria-hidden="true" />Sektor: {details.sector}</Badge>
  if (role === 'peneraju_pemeriksaan') return <Badge tone="warn" dot>Sektor belum ditetapkan, hubungi admin</Badge>
  if (role === 'admin') return <Badge tone="brand"><ShieldCheck className={icon} aria-hidden="true" />Admin · akses penuh</Badge>
  if (role === 'pemantau') return <Badge tone="neutral"><Eye className={icon} aria-hidden="true" />Pemantau · lihat semua data</Badge>
  return null
}

/** Numbered pager: first, last and `spread` pages either side of the current one. */
export function Pager({ page, total, onChange, spread = 1 }: { page: number; total: number; onChange: (p: number) => void; spread?: number }) {
  if (total <= 1) return null
  const items = Array.from({ length: total }, (_, i) => i + 1)
    .filter((p) => p === 1 || p === total || Math.abs(p - page) <= spread)
    .reduce<(number | '...')[]>((acc, p, i, arr) => {
      if (i > 0 && p - (arr[i - 1] as number) > 1) acc.push('...')
      acc.push(p)
      return acc
    }, [])
  return (
    <nav className="flex flex-wrap items-center justify-center gap-1.5" aria-label="Halaman">
      <Button variant="secondary" size="sm" onClick={() => onChange(Math.max(1, page - 1))} disabled={page === 1}>
        <ChevronLeft aria-hidden="true" /> Sebelum
      </Button>
      {items.map((p, i) =>
        p === '...' ? (
          <span key={`e-${i}`} className="px-1 text-ink-faint">…</span>
        ) : (
          <Button
            key={p}
            size="sm"
            variant={page === p ? 'primary' : 'ghost'}
            aria-current={page === p ? 'page' : undefined}
            className="tabular min-w-8"
            onClick={() => onChange(p)}
          >
            {p}
          </Button>
        )
      )}
      <Button variant="secondary" size="sm" onClick={() => onChange(Math.min(total, page + 1))} disabled={page === total}>
        Seterusnya <ChevronRight aria-hidden="true" />
      </Button>
    </nav>
  )
}
