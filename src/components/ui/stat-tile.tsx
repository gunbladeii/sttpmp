import * as React from 'react'
import { cn } from '@/lib/utils'

type Tone = 'neutral' | 'ok' | 'warn' | 'bad' | 'brand'

const dotTone: Record<Tone, string> = {
  neutral: '',
  brand: 'bg-brand',
  ok: 'bg-ok',
  warn: 'bg-warn',
  bad: 'bg-bad',
}

interface StatTileProps {
  label: string
  value: React.ReactNode
  tone?: Tone
  /** Small figure after the value, e.g. "47.7%". */
  aside?: React.ReactNode
  /** 0–100; draws a thin progress bar in the tone colour. */
  percent?: number
  footnote?: React.ReactNode
  onClick?: () => void
  /** Longer explanation shown as a native tooltip. */
  hint?: string
  className?: string
}

export function StatTile({ label, value, tone = 'neutral', aside, percent, footnote, onClick, hint, className }: StatTileProps) {
  const body = (
    <>
      <div className="flex items-center gap-1.5 text-[0.8125rem] font-medium text-ink-muted">
        {tone !== 'neutral' && <span aria-hidden="true" className={cn('size-2 rounded-[2px]', dotTone[tone])} />}
        {label}
      </div>
      <div className="tabular mt-1.5 text-[1.75rem] font-semibold leading-tight tracking-tight text-ink">
        {value}
        {aside && <span className="ml-1.5 text-sm font-medium text-ink-muted">{aside}</span>}
      </div>
      {typeof percent === 'number' && (
        <div className="mt-2.5 h-1 overflow-hidden rounded-full bg-sunken">
          <div className={cn('h-full', dotTone[tone] || 'bg-brand')} style={{ width: `${Math.max(0, Math.min(100, percent))}%` }} />
        </div>
      )}
      {footnote && <div className="mt-1 text-xs text-ink-muted">{footnote}</div>}
    </>
  )

  const base = 'block w-full rounded-xl border border-line bg-panel p-4 text-left'
  if (onClick) {
    return (
      <button type="button" onClick={onClick} title={hint} className={cn(base, 'transition-colors hover:border-line-strong hover:bg-sunken', className)}>
        {body}
      </button>
    )
  }
  return <div title={hint} className={cn(base, className)}>{body}</div>
}
