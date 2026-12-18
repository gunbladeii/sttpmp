import Link from 'next/link'
import Image from 'next/image'
import { Activity, ArrowRight, BarChart3, Network } from 'lucide-react'
import AnnouncementBox from '@/components/AnnouncementBox'
import { buttonVariants } from '@/components/ui/button'
import HeroBackground from '@/components/HeroBackground'

const FEATURES = [
  {
    icon: Activity,
    title: 'Status masa nyata',
    body: 'Setiap kemas kini Bahagian atau JPN terus dikira dalam skor wajaran: belum selesai, dalam tindakan, selesai.',
  },
  {
    icon: Network,
    title: 'Satu syor, banyak pihak',
    body: 'Satu Perakuan Menteri boleh ditugaskan kepada beberapa Bahagian dan JPN, masing-masing dengan respons sendiri.',
  },
  {
    icon: BarChart3,
    title: 'Laporan sedia eksport',
    body: 'Ringkasan mengikut Bahagian, JPN dan sektor, boleh dimuat turun ke Excel untuk mesyuarat.',
  },
]

export default function Home() {
  return (
    <div className="relative min-h-screen bg-canvas text-ink">
      <HeroBackground fixed />
      <div className="relative z-10">
      <header className="sticky top-0 z-20 border-b border-line/70 bg-canvas/60 backdrop-blur-md">
        <div className="mx-auto flex max-w-[1200px] flex-wrap items-center justify-between gap-4 px-6 py-3.5 sm:px-8">
          <Link href="/" aria-label="STRiKe — laman utama">
            <Image src="/LogoStrike.png" alt="STRiKe" width={160} height={40} priority className="h-9 w-auto" />
          </Link>
          <nav className="flex flex-wrap items-center gap-5 text-[0.875rem] font-medium" aria-label="Laman utama">
            <a href="#pengumuman" className="text-ink-muted hover:text-ink">Pengumuman</a>
            <a href="#ciri" className="text-ink-muted hover:text-ink">Tentang sistem</a>
            <Link href="/login" className={buttonVariants({ size: 'md' })}>Log masuk</Link>
          </nav>
        </div>
      </header>

      <main>
        <section className="mx-auto flex max-w-[1200px] flex-wrap items-center gap-12 px-6 pt-14 pb-12 sm:px-8">
          <div className="min-w-0 flex-[1_1_420px]">
            <div className="rise inline-flex items-center gap-2 rounded-full border border-brand/30 bg-brand-soft/70 px-3 py-1 text-[0.8125rem] font-medium text-brand-ink backdrop-blur">
              <span className="live-dot" aria-hidden="true" />
              Jemaah Nazir · Kementerian Pendidikan Malaysia
            </div>
            <h1 className="rise rise-1 mt-5 text-[2.5rem] font-bold leading-[1.15] tracking-[-0.025em] text-ink sm:text-[2.75rem]">
              Pantau tindakan setiap Perakuan Menteri, <span className="text-shine">dari syor hingga selesai.</span>
            </h1>
            <p className="rise rise-2 mt-4 max-w-[540px] text-[1.0625rem] text-ink-muted">
              STRiKe menghimpunkan maklum balas Bahagian dan JPN ke atas Perakuan Menteri Pendidikan dalam satu dashboard, supaya status
              tindakan sentiasa jelas dan terkini.
            </p>
            <div className="rise rise-3 mt-7 flex flex-wrap gap-2.5">
              <Link href="/login" className={`${buttonVariants({ size: 'lg' })} shadow-[0_8px_30px_-6px_rgba(107,91,240,0.6)]`}>
                Log masuk ke sistem <ArrowRight aria-hidden="true" />
              </Link>
              <Link href="/register" className={`${buttonVariants({ variant: 'secondary', size: 'lg' })} bg-panel/60 backdrop-blur`}>
                Mohon pendaftaran
              </Link>
            </div>
            <p className="rise rise-4 mt-5 text-[0.8125rem] text-ink-muted">
              Untuk pegawai berdaftar dengan emel @moe.gov.my, @ipgm.edu.my atau @iab.moe.gov.my.
            </p>
          </div>

          <div className="rise rise-2 relative min-w-0 flex-[1_1_420px]">
            <div className="absolute -inset-6 rounded-[2rem] bg-[radial-gradient(closest-side,rgba(107,91,240,0.35),transparent)] blur-2xl" aria-hidden="true" />
            <div className="group relative aspect-[5/4] overflow-hidden rounded-2xl border border-white/10 shadow-[0_30px_80px_-20px_rgba(0,0,0,0.8)]">
              <Image
                src="/minister-bg.jpg"
                alt="Bangunan Kementerian Pendidikan Malaysia, Putrajaya"
                fill
                priority
                sizes="(min-width: 1024px) 560px, 100vw"
                className="object-cover transition-transform duration-[1.2s] ease-out group-hover:scale-[1.04]"
              />
              <div className="absolute inset-0 bg-gradient-to-t from-[#0e0d14]/70 via-transparent to-transparent" />
            </div>
            <div className="float-slow absolute -left-5 bottom-8 hidden rounded-xl border border-white/10 bg-raised/80 px-4 py-3 shadow-2xl backdrop-blur-md sm:block" aria-hidden="true">
              <div className="text-[0.6875rem] font-medium uppercase tracking-wider text-ink-muted">Status tindakan</div>
              <div className="mt-2 flex flex-col gap-1.5 text-[0.8125rem] font-medium">
                <span className="flex items-center gap-2 text-bad-ink"><span className="size-2 rounded-full bg-bad" />Belum selesai</span>
                <span className="flex items-center gap-2 text-warn-ink"><span className="size-2 rounded-full bg-warn" />Dalam tindakan</span>
                <span className="flex items-center gap-2 text-ok-ink"><span className="size-2 rounded-full bg-ok" />Selesai</span>
              </div>
            </div>
            <div className="float-slow absolute -right-3 -top-4 hidden items-center gap-2 rounded-full border border-white/10 bg-raised/80 px-3.5 py-2 text-[0.8125rem] font-medium text-ink shadow-2xl backdrop-blur-md [animation-delay:-3s] sm:flex" aria-hidden="true">
              <span className="live-dot" />Dikemas kini masa nyata
            </div>
          </div>
        </section>

        <section id="ciri" className="scroll-mt-20">
          <div className="mx-auto grid max-w-[1200px] gap-4 px-6 py-10 sm:grid-cols-2 sm:px-8 lg:grid-cols-3">
            {FEATURES.map(({ icon: Icon, title, body }) => (
              <div
                key={title}
                className="group rounded-2xl border border-line bg-panel/60 p-6 backdrop-blur-md transition duration-300 hover:-translate-y-1 hover:border-brand/40 hover:shadow-[0_20px_50px_-20px_rgba(107,91,240,0.5)]"
              >
                <div className="flex size-10 items-center justify-center rounded-xl bg-brand-soft text-brand-ink ring-1 ring-brand/30 transition group-hover:bg-brand group-hover:text-white">
                  <Icon className="size-[18px]" aria-hidden="true" />
                </div>
                <h2 className="mt-3.5 text-[0.9375rem] font-semibold text-ink">{title}</h2>
                <p className="mt-1.5 text-[0.875rem] text-ink-muted">{body}</p>
              </div>
            ))}
          </div>
        </section>

        <section id="pengumuman" className="scroll-mt-20 mx-auto max-w-[1200px] px-6 pt-10 pb-8 sm:px-8">
          <h2 className="mb-4 text-xl font-semibold tracking-tight text-ink">Pengumuman</h2>
          <AnnouncementBox />
        </section>
      </main>

      <footer className="mx-auto flex max-w-[1200px] flex-wrap justify-between gap-3 border-t border-line px-6 pt-6 pb-8 text-[0.8125rem] text-ink-muted sm:px-8">
        <span>© {new Date().getFullYear()} Jemaah Nazir, Kementerian Pendidikan Malaysia</span>
        <span>Untuk kegunaan rasmi sahaja · Akses terhad kepada pengguna berdaftar</span>
      </footer>
      </div>
    </div>
  )
}
