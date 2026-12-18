import * as React from 'react'
import { cn } from '@/lib/utils'
import type { StatusType, PriorityType } from '@/types'

type Tone = 'neutral' | 'brand' | 'ok' | 'warn' | 'bad'

const tones: Record<Tone, { box: string; dot: string }> = {
  neutral: { box: 'border border-line text-ink-muted', dot: 'bg-ink-faint' },
  brand: { box: 'bg-brand-soft text-brand-ink', dot: 'bg-brand' },
  ok: { box: 'bg-ok-soft text-ok-ink', dot: 'bg-ok' },
  warn: { box: 'bg-warn-soft text-warn-ink', dot: 'bg-warn' },
  bad: { box: 'bg-bad-soft text-bad-ink', dot: 'bg-bad' },
}

interface BadgeProps extends React.HTMLAttributes<HTMLSpanElement> {
  tone?: Tone
  dot?: boolean
}

export function Badge({ tone = 'neutral', dot = false, className, children, ...props }: BadgeProps) {
  const t = tones[tone]
  return (
    <span
      className={cn('inline-flex items-center gap-1.5 whitespace-nowrap rounded-full px-2.5 py-0.5 text-xs font-semibold', t.box, className)}
      {...props}
    >
      {dot && <span aria-hidden="true" className={cn('size-1.5 rounded-full', t.dot)} />}
      {children}
    </span>
  )
}

const STATUS: Record<StatusType, { label: string; tone: Tone }> = {
  belum_selesai: { label: 'Belum selesai', tone: 'bad' },
  dalam_tindakan: { label: 'Dalam tindakan', tone: 'warn' },
  selesai: { label: 'Selesai', tone: 'ok' },
}

export function StatusBadge({ status, className }: { status: StatusType; className?: string }) {
  const s = STATUS[status] ?? STATUS.belum_selesai
  return (
    <Badge tone={s.tone} dot className={className}>
      {s.label}
    </Badge>
  )
}

const PRIORITY: Record<PriorityType, string> = {
  rendah: 'Rendah',
  sederhana: 'Sederhana',
  tinggi: 'Tinggi',
  kritikal: 'Kritikal',
}

export function PriorityBadge({ priority, className }: { priority: PriorityType; className?: string }) {
  return (
    <Badge tone={priority === 'kritikal' ? 'bad' : 'neutral'} className={className}>
      Keutamaan {PRIORITY[priority]?.toLowerCase() ?? priority}
    </Badge>
  )
}

/** "12 hari lewat" / "3 hari lagi" chip for a deadline. Returns null when done. */
export function DeadlineBadge({ date, done = false }: { date: string | Date; done?: boolean }) {
  if (done) return null
  const days = Math.ceil((new Date(date).getTime() - Date.now()) / 86_400_000)
  if (days < 0) {
    return <Badge tone={days <= -60 ? 'bad' : 'warn'} className="tabular">{Math.abs(days)} hari lewat</Badge>
  }
  if (days <= 7) return <Badge tone="warn" className="tabular">{days === 0 ? 'Hari ini' : `${days} hari lagi`}</Badge>
  return null
}
