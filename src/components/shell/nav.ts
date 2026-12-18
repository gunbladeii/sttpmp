import type { LucideIcon } from 'lucide-react'
import { LayoutDashboard, FileText, Bell, BarChart3, Users, Megaphone, FilePlus2 } from 'lucide-react'
import type { RoleType } from '@/types'

export interface NavItem {
  href: string
  label: string
  icon: LucideIcon
  /** Only an exact pathname match counts as active (for parents like /admin). */
  exact?: boolean
}

export interface NavGroup {
  label: string
  items: NavItem[]
}

export const ROLE_LABEL: Record<RoleType, string> = {
  admin: 'Pentadbir',
  peneraju_pemeriksaan: 'Peneraju Pemeriksaan',
  penyelaras_bahagian: 'Penyelaras Bahagian',
  penyelaras_jpn: 'Penyelaras JPN',
  penyelaras_jnn: 'Penyelaras JNN',
  pemantau: 'Pemantau',
}

/** Same access rules as the previous header: everyone sees Dashboard + PM; admin gets the admin pages; peneraju can create a syor. */
export function navFor(role: RoleType | undefined): NavGroup[] {
  const main: NavItem[] = [
    { href: '/dashboard', label: 'Dashboard', icon: LayoutDashboard, exact: true },
    { href: '/syor', label: 'Perakuan Menteri', icon: FileText },
  ]
  if (role === 'peneraju_pemeriksaan') {
    main.push({ href: '/create-syor', label: 'Syor baharu', icon: FilePlus2, exact: true })
  }
  main.push({ href: '/notifications', label: 'Notifikasi', icon: Bell, exact: true })

  const groups: NavGroup[] = [{ label: 'Utama', items: main }]

  if (role === 'admin') {
    groups.push({
      label: 'Pentadbiran',
      items: [
        { href: '/admin/laporan', label: 'Laporan', icon: BarChart3, exact: true },
        { href: '/admin', label: 'Pengguna', icon: Users, exact: true },
        { href: '/admin/announcements', label: 'Pengumuman', icon: Megaphone },
      ],
    })
  }
  return groups
}

export function isActive(pathname: string, item: NavItem): boolean {
  if (item.exact) return pathname === item.href
  return pathname === item.href || pathname.startsWith(item.href + '/')
}

/** Breadcrumb label for the current page. */
export function pageLabel(pathname: string): string {
  if (pathname.startsWith('/syor/')) return 'Butiran Perakuan Menteri'
  const all: Record<string, string> = {
    '/dashboard': 'Dashboard',
    '/syor': 'Perakuan Menteri',
    '/create-syor': 'Syor baharu',
    '/notifications': 'Notifikasi',
    '/admin': 'Pengguna',
    '/admin/laporan': 'Laporan',
    '/admin/announcements': 'Pengumuman',
    '/admin/users': 'Pengguna',
    '/admin/create-admin': 'Cipta pentadbir',
  }
  return all[pathname] ?? 'STRiKe'
}

export function initials(name: string | undefined): string {
  return (name || '?')
    .split(/\s+/)
    .filter((w) => w && !/^(bin|binti|bt|b\.|a\/l|a\/p)$/i.test(w))
    .slice(0, 2)
    .map((w) => w[0])
    .join('')
    .toUpperCase()
}
