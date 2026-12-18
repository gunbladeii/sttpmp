import * as React from 'react'
import Link from 'next/link'
import Image from 'next/image'

interface AuthLayoutProps {
  title: React.ReactNode
  subtitle?: React.ReactNode
  children: React.ReactNode
  /** Wider column for long forms (register). */
  wide?: boolean
}

/** Split screen used by every sign-in / account page: form on the left, brand panel on the right. */
export default function AuthLayout({ title, subtitle, children, wide = false }: AuthLayoutProps) {
  return (
    <div className="flex min-h-screen flex-wrap bg-canvas text-ink">
      <div className="flex min-w-0 flex-[1_1_480px] flex-col px-6 py-7 sm:px-10">
        <Link href="/" className="self-start" aria-label="STRiKe — laman utama">
          <Image src="/LogoStrike.png" alt="STRiKe" width={160} height={40} priority className="h-[34px] w-auto" />
        </Link>

        <main className="flex flex-1 items-center justify-center py-10">
          <div className={wide ? 'w-full max-w-[440px]' : 'w-full max-w-[380px]'}>
            <h1 className="text-[1.75rem] font-bold tracking-tight text-ink">{title}</h1>
            {subtitle && <p className="mt-1.5 text-ink-muted">{subtitle}</p>}
            <div className="mt-6">{children}</div>
          </div>
        </main>

        <p className="text-xs text-ink-muted">© {new Date().getFullYear()} Jemaah Nazir, Kementerian Pendidikan Malaysia</p>
      </div>

      <aside className="relative hidden min-h-[420px] flex-[1_1_480px] overflow-hidden bg-panel lg:block" aria-hidden="true">
        <Image src="/minister-bg.jpg" alt="" fill priority sizes="50vw" className="object-cover" />
        <div className="absolute inset-0 bg-[#0e0d14]/70" />
        <div className="absolute inset-x-12 bottom-12 max-w-[520px] text-white">
          <div className="inline-flex items-center gap-2 rounded-full border border-white/20 bg-white/10 px-2.5 py-1 text-[0.8125rem] font-medium">
            <span className="size-1.5 rounded-full bg-accent" />
            Dashboard Status Tindakan
          </div>
          <p className="mt-4 text-[1.75rem] font-semibold leading-snug tracking-tight">
            Setiap Perakuan Menteri dijejak, setiap tindakan direkodkan.
          </p>
          <p className="mt-3 text-white/80">Jemaah Nazir · Kementerian Pendidikan Malaysia</p>
        </div>
      </aside>
    </div>
  )
}
