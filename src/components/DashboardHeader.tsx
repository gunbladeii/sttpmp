'use client'

import { useEffect, useState } from 'react'
import Link from 'next/link'
import Image from 'next/image'
import { useRouter, usePathname } from 'next/navigation'
import { Menu, X, Plus } from 'lucide-react'
import { useAuth } from '@/hooks/useAuthSimple'
import NotificationBell from '@/components/NotificationBell'
import { AppSidebar, SidebarContent } from '@/components/shell/AppSidebar'
import { pageLabel } from '@/components/shell/nav'
import { buttonVariants } from '@/components/ui/button'

/**
 * App shell for signed-in pages: fixed sidebar (desktop), drawer (mobile) and a sticky topbar.
 * Kept under the old name so every page that renders <DashboardHeader /> gets the new shell.
 */
export default function DashboardHeader() {
  const router = useRouter()
  const pathname = usePathname() || ''
  const { user, logout } = useAuth()
  const [drawerOpen, setDrawerOpen] = useState(false)

  useEffect(() => setDrawerOpen(false), [pathname])

  useEffect(() => {
    if (!drawerOpen) return
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && setDrawerOpen(false)
    document.addEventListener('keydown', onKey)
    document.body.style.overflow = 'hidden'
    return () => {
      document.removeEventListener('keydown', onKey)
      document.body.style.overflow = ''
    }
  }, [drawerOpen])

  const handleLogout = async () => {
    await logout()
    router.push('/')
  }

  if (!user) return null

  return (
    <>
      <AppSidebar user={user} onLogout={handleLogout} />

      {drawerOpen && (
        <div className="fixed inset-0 z-50 lg:hidden" role="dialog" aria-modal="true" aria-label="Menu">
          <button type="button" aria-label="Tutup menu" className="absolute inset-0 bg-black/60" onClick={() => setDrawerOpen(false)} />
          <div className="absolute inset-y-0 left-0 w-[270px] max-w-[85vw] border-r border-line bg-canvas shadow-2xl">
            <SidebarContent user={user} onLogout={handleLogout} onNavigate={() => setDrawerOpen(false)} />
          </div>
        </div>
      )}

      <header className="sticky top-0 z-30 border-b border-line bg-canvas/85 backdrop-blur supports-[backdrop-filter]:bg-canvas/70">
        <div className="mx-auto flex h-14 w-full max-w-[1440px] items-center gap-3 px-4 sm:px-6 lg:px-8">
          <button
            type="button"
            onClick={() => setDrawerOpen((v) => !v)}
            aria-label={drawerOpen ? 'Tutup menu' : 'Buka menu'}
            className="flex size-9 items-center justify-center rounded-lg text-ink-muted hover:bg-sunken hover:text-ink lg:hidden"
          >
            {drawerOpen ? <X className="size-5" /> : <Menu className="size-5" />}
          </button>

          <Link href="/dashboard" className="lg:hidden" aria-label="STRiKe — Dashboard">
            <Image src="/LogoStrike.png" alt="STRiKe" width={120} height={30} className="h-7 w-auto" />
          </Link>

          <nav aria-label="Breadcrumb" className="hidden min-w-0 flex-1 items-center gap-1.5 text-[0.8125rem] text-ink-muted lg:flex">
            <Link href="/dashboard" className="hover:text-ink">STRiKe</Link>
            <span aria-hidden="true">/</span>
            <span className="truncate font-medium text-ink">{pageLabel(pathname)}</span>
          </nav>

          <div className="ml-auto flex items-center gap-2">
            {user.role === 'peneraju_pemeriksaan' && pathname !== '/create-syor' && (
              <Link href="/create-syor" className={buttonVariants({ variant: 'primary', size: 'md' })}>
                <Plus aria-hidden="true" />
                <span className="hidden sm:inline">Syor baharu</span>
              </Link>
            )}
            <NotificationBell />
          </div>
        </div>
      </header>
    </>
  )
}
