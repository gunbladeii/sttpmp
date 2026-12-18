'use client'

import Link from 'next/link'
import Image from 'next/image'
import { usePathname } from 'next/navigation'
import { LogOut } from 'lucide-react'
import { cn } from '@/lib/utils'
import type { User } from '@/types'
import { navFor, isActive, ROLE_LABEL, initials } from './nav'

interface AppSidebarProps {
  user: User
  onLogout: () => void
  onNavigate?: () => void
  className?: string
}

/** Sidebar content. Rendered fixed on desktop (DashboardHeader) and inside the mobile drawer. */
export function SidebarContent({ user, onLogout, onNavigate }: Omit<AppSidebarProps, 'className'>) {
  const pathname = usePathname() || ''
  const groups = navFor(user.role)

  return (
    <div className="flex h-full flex-col gap-5 overflow-y-auto px-2.5 pt-3 pb-3">
      <Link href="/dashboard" onClick={onNavigate} className="flex items-center px-1.5 py-1" aria-label="STRiKe — Dashboard">
        <Image src="/LogoStrike.png" alt="STRiKe" width={160} height={40} priority className="h-[34px] w-auto" />
      </Link>

      <nav aria-label="Navigasi utama" className="flex flex-col gap-5">
        {groups.map((g) => (
          <div key={g.label} className="flex flex-col gap-0.5">
            <div className="px-2.5 pb-1.5 text-[11px] font-semibold uppercase tracking-[0.06em] text-ink-faint">{g.label}</div>
            {g.items.map((item) => {
              const active = isActive(pathname, item)
              const Icon = item.icon
              return (
                <Link
                  key={item.href}
                  href={item.href}
                  onClick={onNavigate}
                  aria-current={active ? 'page' : undefined}
                  className={cn(
                    'flex h-[34px] items-center gap-2.5 rounded-lg px-2.5 text-[0.9rem] font-medium transition-colors',
                    active ? 'bg-brand-soft text-brand-ink' : 'text-ink-muted hover:bg-sunken hover:text-ink'
                  )}
                >
                  <Icon className="size-[17px] shrink-0" aria-hidden="true" />
                  <span className="truncate">{item.label}</span>
                </Link>
              )
            })}
          </div>
        ))}
      </nav>

      <div className="mt-auto flex items-center gap-2.5 rounded-xl border border-line bg-panel p-2.5">
        <span className="flex size-8 shrink-0 items-center justify-center rounded-full bg-brand-soft text-xs font-semibold text-brand-ink">
          {initials(user.name)}
        </span>
        <div className="min-w-0 flex-1">
          <div className="truncate text-[0.8125rem] font-semibold text-ink" title={user.name}>{user.name}</div>
          <div className="truncate text-xs text-ink-muted">{ROLE_LABEL[user.role] ?? user.role}</div>
        </div>
        <button
          type="button"
          onClick={onLogout}
          aria-label="Log keluar"
          title="Log keluar"
          className="flex size-8 items-center justify-center rounded-lg text-ink-muted transition-colors hover:bg-bad-soft hover:text-bad-ink"
        >
          <LogOut className="size-4" aria-hidden="true" />
        </button>
      </div>
    </div>
  )
}

/** Fixed, full-height desktop sidebar. `.app-sidebar` makes <body> reserve its width (globals.css). */
export function AppSidebar({ className, ...props }: AppSidebarProps) {
  return (
    <aside className={cn('app-sidebar fixed inset-y-0 left-0 z-40 hidden w-[244px] border-r border-line bg-canvas lg:block', className)}>
      <SidebarContent {...props} />
    </aside>
  )
}
