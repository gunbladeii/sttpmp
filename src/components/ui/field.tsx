'use client'

import * as React from 'react'
import { AlertCircle, CheckCircle2, Info, TriangleAlert, Eye, EyeOff } from 'lucide-react'
import { cn } from '@/lib/utils'

interface FieldProps {
  label: React.ReactNode
  htmlFor: string
  hint?: React.ReactNode
  /** Right-aligned element on the label row, e.g. "Lupa kata laluan?" */
  aside?: React.ReactNode
  children: React.ReactNode
  className?: string
}

export function Field({ label, htmlFor, hint, aside, children, className }: FieldProps) {
  return (
    <div className={cn('flex flex-col gap-1.5', className)}>
      <div className="flex items-baseline justify-between gap-3">
        <label htmlFor={htmlFor} className="text-[0.8125rem] font-medium text-ink">
          {label}
        </label>
        {aside}
      </div>
      {children}
      {hint && <p className="text-xs text-ink-muted">{hint}</p>}
    </div>
  )
}

const boxClass =
  'flex h-11 w-full items-center gap-2 rounded-lg border border-line-strong bg-sunken px-3 text-ink-muted transition-colors focus-within:border-brand focus-within:ring-[3px] focus-within:ring-brand-soft'

interface InputProps extends React.InputHTMLAttributes<HTMLInputElement> {
  icon?: React.ReactNode
  trailing?: React.ReactNode
}

export const Input = React.forwardRef<HTMLInputElement, InputProps>(({ icon, trailing, className, ...props }, ref) => (
  <div className={cn(boxClass, trailing && 'pr-1.5', className)}>
    {icon && <span className="shrink-0 [&_svg]:size-4" aria-hidden="true">{icon}</span>}
    <input
      ref={ref}
      className="h-full min-w-0 flex-1 bg-transparent text-[0.9375rem] text-ink outline-none placeholder:text-ink-faint focus-visible:outline-none"
      {...props}
    />
    {trailing}
  </div>
))
Input.displayName = 'Input'

/** Password input with a show/hide toggle. */
export const PasswordInput = React.forwardRef<HTMLInputElement, Omit<InputProps, 'type' | 'trailing'>>((props, ref) => {
  const [show, setShow] = React.useState(false)
  return (
    <Input
      ref={ref}
      type={show ? 'text' : 'password'}
      trailing={
        <button
          type="button"
          onClick={() => setShow((v) => !v)}
          aria-label={show ? 'Sembunyi kata laluan' : 'Tunjuk kata laluan'}
          className="flex size-8 items-center justify-center rounded-md text-ink-muted hover:bg-raised hover:text-ink"
        >
          {show ? <EyeOff className="size-4" /> : <Eye className="size-4" />}
        </button>
      }
      {...props}
    />
  )
})
PasswordInput.displayName = 'PasswordInput'

export const Select = React.forwardRef<HTMLSelectElement, React.SelectHTMLAttributes<HTMLSelectElement>>(
  ({ className, children, ...props }, ref) => (
    <select
      ref={ref}
      className={cn(
        'h-11 w-full rounded-lg border border-line-strong bg-sunken px-3 text-[0.9375rem] text-ink outline-none transition-colors focus:border-brand focus:ring-[3px] focus:ring-brand-soft',
        className
      )}
      {...props}
    >
      {children}
    </select>
  )
)
Select.displayName = 'Select'

type AlertTone = 'info' | 'ok' | 'warn' | 'bad'

const alertTone: Record<AlertTone, { box: string; Icon: typeof Info }> = {
  info: { box: 'border-brand/30 bg-brand-soft text-brand-ink', Icon: Info },
  ok: { box: 'border-ok/30 bg-ok-soft text-ok-ink', Icon: CheckCircle2 },
  warn: { box: 'border-warn/30 bg-warn-soft text-warn-ink', Icon: TriangleAlert },
  bad: { box: 'border-bad/30 bg-bad-soft text-bad-ink', Icon: AlertCircle },
}

export function Alert({ tone = 'info', title, children, className }: { tone?: AlertTone; title?: React.ReactNode; children?: React.ReactNode; className?: string }) {
  const { box, Icon } = alertTone[tone]
  return (
    <div role={tone === 'bad' ? 'alert' : 'status'} className={cn('flex gap-2.5 rounded-lg border px-3.5 py-3 text-[0.8125rem] leading-relaxed', box, className)}>
      <Icon className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
      <div className="min-w-0">
        {title && <div className="font-semibold">{title}</div>}
        {children}
      </div>
    </div>
  )
}

export function Spinner({ className }: { className?: string }) {
  return <span aria-hidden="true" className={cn('inline-block size-4 animate-spin rounded-full border-2 border-current border-r-transparent', className)} />
}
