import Link from 'next/link'
import Image from 'next/image'
import { Activity, ArrowRight, BarChart3, Network } from 'lucide-react'
import AnnouncementBox from '@/components/AnnouncementBox'
import { buttonVariants } from '@/components/ui/button'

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
    <div className="min-h-screen bg-canvas text-ink">
      <header className="border-b border-line">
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
            <div className="inline-flex items-center gap-2 rounded-full bg-brand-soft px-2.5 py-1 text-[0.8125rem] font-medium text-brand-ink">
              <span className="size-1.5 rounded-full bg-accent" aria-hidden="true" />
              Jemaah Nazir · Kementerian Pendidikan Malaysia
            </div>
            <h1 className="mt-5 text-[2.5rem] font-bold leading-[1.15] tracking-[-0.025em] text-ink sm:text-[2.75rem]">
              Pantau tindakan setiap Perakuan Menteri, dari syor hingga selesai.
            </h1>
            <p className="mt-4 max-w-[540px] text-[1.0625rem] text-ink-muted">
              STRiKe menghimpunkan maklum balas Bahagian dan JPN ke atas Perakuan Menteri Pendidikan dalam satu dashboard, supaya status
              tindakan sentiasa jelas dan terkini.
            </p>
            <div className="mt-7 flex flex-wrap gap-2.5">
              <Link href="/login" className={buttonVariants({ size: 'lg' })}>
                Log masuk ke sistem <ArrowRight aria-hidden="true" />
              </Link>
              <Link href="/register" className={buttonVariants({ variant: 'secondary', size: 'lg' })}>
                Mohon pendaftaran
              </Link>
            </div>
            <p className="mt-5 text-[0.8125rem] text-ink-muted">
              Untuk pegawai berdaftar dengan emel @moe.gov.my, @ipgm.edu.my atau @iab.moe.gov.my.
            </p>
          </div>

          <div className="relative min-w-0 flex-[1_1_420px]">
            <div className="relative aspect-[5/4] overflow-hidden rounded-2xl border border-line">
              <Image
                src="/minister-bg.jpg"
                alt="Bangunan Kementerian Pendidikan Malaysia, Putrajaya"
                fill
                priority
                sizes="(min-width: 1024px) 560px, 100vw"
                className="object-cover"
              />
              <div className="absolute inset-0 bg-gradient-to-t from-[#0e0d14]/60 via-transparent to-transparent" />
            </div>
          </div>
        </section>

        <section id="ciri" className="border-y border-line bg-panel">
          <div className="mx-auto grid max-w-[1200px] gap-8 px-6 py-10 sm:grid-cols-2 sm:px-8 lg:grid-cols-3">
            {FEATURES.map(({ icon: Icon, title, body }) => (
              <div key={title}>
                <div className="flex size-9 items-center justify-center rounded-lg bg-brand-soft text-brand-ink">
                  <Icon className="size-[18px]" aria-hidden="true" />
                </div>
                <h2 className="mt-3.5 text-[0.9375rem] font-semibold text-ink">{title}</h2>
                <p className="mt-1.5 text-[0.875rem] text-ink-muted">{body}</p>
              </div>
            ))}
          </div>
        </section>

        <section id="pengumuman" className="mx-auto max-w-[1200px] px-6 pt-10 pb-8 sm:px-8">
          <h2 className="mb-4 text-xl font-semibold tracking-tight text-ink">Pengumuman</h2>
          <AnnouncementBox />
        </section>
      </main>

      <footer className="mx-auto flex max-w-[1200px] flex-wrap justify-between gap-3 border-t border-line px-6 pt-6 pb-8 text-[0.8125rem] text-ink-muted sm:px-8">
        <span>© {new Date().getFullYear()} Jemaah Nazir, Kementerian Pendidikan Malaysia</span>
        <span>Untuk kegunaan rasmi sahaja · Akses terhad kepada pengguna berdaftar</span>
      </footer>
    </div>
  )
}
