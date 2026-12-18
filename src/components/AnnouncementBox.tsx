'use client'

import React, { useEffect, useState } from 'react'
import { CalendarDays, ChevronLeft, ChevronRight, Megaphone, X } from 'lucide-react'
import { supabase } from '@/lib/supabase'
import { Database } from '@/types/database.types'
import { Skeleton, EmptyState } from '@/components/ui/page'
import { Button } from '@/components/ui/button'

export type Announcement = Database['public']['Tables']['announcements']['Row']

const ITEMS_PER_PAGE = 6

const extractFirstImage = (html: string) => {
  const m = html.match(/<img[^>]+src=["']([^"'>]+)["']/i) || html.match(/<img[^>]+src=([^\s>]+)/i)
  return m?.[1] ?? null
}
const removeImages = (html: string) => html.replace(/<img[^>]*>/g, '')
const stripHtml = (html: string) => {
  if (typeof window === 'undefined') return html.replace(/<[^>]*>/g, '').replace(/&nbsp;/g, ' ')
  const tmp = document.createElement('div')
  tmp.innerHTML = html
  return tmp.textContent || tmp.innerText || ''
}
const formatDate = (d: string) => new Date(d).toLocaleDateString('ms-MY', { day: 'numeric', month: 'short', year: 'numeric' })

const AnnouncementBox: React.FC = () => {
  const [announcements, setAnnouncements] = useState<Announcement[]>([])
  const [loading, setLoading] = useState(true)
  const [currentPage, setCurrentPage] = useState(1)
  const [totalCount, setTotalCount] = useState(0)
  const [selected, setSelected] = useState<Announcement | null>(null)

  useEffect(() => {
    const fetchAnnouncements = async () => {
      try {
        setLoading(true)
        const { count } = await supabase.from('announcements').select('*', { count: 'exact', head: true }).eq('published', true)
        if (count !== null) setTotalCount(count)

        const { data, error } = await supabase
          .from('announcements')
          .select('id, title, description, image_url, published, author_id, created_at, updated_at')
          .eq('published', true)
          .order('created_at', { ascending: false })
          .range((currentPage - 1) * ITEMS_PER_PAGE, currentPage * ITEMS_PER_PAGE - 1)

        if (error) {
          console.error('Error fetching announcements:', error)
          setAnnouncements([])
        } else if (data) {
          setAnnouncements(data as Announcement[])
        }
      } catch (error) {
        console.error('Unexpected error fetching announcements:', error)
        setAnnouncements([])
      } finally {
        setLoading(false)
      }
    }
    fetchAnnouncements()
  }, [currentPage])

  useEffect(() => {
    if (!selected) return
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && setSelected(null)
    document.addEventListener('keydown', onKey)
    return () => document.removeEventListener('keydown', onKey)
  }, [selected])

  if (loading) {
    return (
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
        {[0, 1, 2].map((i) => (
          <div key={i} className="rounded-xl border border-line bg-panel p-5">
            <Skeleton className="h-3 w-20" />
            <Skeleton className="mt-3 h-4 w-4/5" />
            <Skeleton className="mt-2 h-3 w-full" />
            <Skeleton className="mt-1.5 h-3 w-2/3" />
          </div>
        ))}
      </div>
    )
  }

  if (announcements.length === 0) {
    return <EmptyState icon={<Megaphone />} title="Tiada pengumuman" description="Tiada pengumuman terkini pada masa ini." />
  }

  const totalPages = Math.ceil(totalCount / ITEMS_PER_PAGE)

  return (
    <>
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
        {announcements.map((a) => {
          const imageUrl = a.image_url || extractFirstImage(a.description || '')
          const preview = stripHtml(removeImages(a.description || '')).trim()
          return (
            <button
              key={a.id}
              type="button"
              onClick={() => setSelected(a)}
              className="group flex flex-col overflow-hidden rounded-xl border border-line bg-panel/70 text-left backdrop-blur-md transition duration-300 hover:-translate-y-0.5 hover:border-brand/40 hover:bg-sunken/80"
            >
              {imageUrl && (
                // eslint-disable-next-line @next/next/no-img-element
                <img
                  src={imageUrl}
                  alt=""
                  className="h-36 w-full object-cover"
                  onError={(e) => {
                    e.currentTarget.style.display = 'none'
                  }}
                />
              )}
              <div className="flex flex-1 flex-col p-5">
                <div className="flex items-center gap-1.5 text-xs text-ink-muted">
                  <CalendarDays className="size-3.5" aria-hidden="true" />
                  {formatDate(a.created_at)}
                </div>
                <h3 className="mt-2 line-clamp-2 font-semibold text-ink">{a.title}</h3>
                {preview && <p className="mt-1.5 line-clamp-3 text-[0.8125rem] text-ink-muted">{preview}</p>}
                <span className="mt-auto pt-3 text-[0.8125rem] font-medium text-brand-ink group-hover:underline">Baca selanjutnya</span>
              </div>
            </button>
          )
        })}
      </div>

      {totalPages > 1 && (
        <div className="mt-4 flex items-center justify-between gap-3 text-[0.8125rem] text-ink-muted">
          <span className="tabular">
            Halaman {currentPage} daripada {totalPages}
          </span>
          <div className="flex gap-2">
            <Button variant="secondary" size="sm" onClick={() => setCurrentPage((p) => Math.max(1, p - 1))} disabled={currentPage === 1}>
              <ChevronLeft aria-hidden="true" /> Sebelum
            </Button>
            <Button variant="secondary" size="sm" onClick={() => setCurrentPage((p) => Math.min(totalPages, p + 1))} disabled={currentPage === totalPages}>
              Seterusnya <ChevronRight aria-hidden="true" />
            </Button>
          </div>
        </div>
      )}

      {selected && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4" role="dialog" aria-modal="true" aria-labelledby="announcement-title">
          <button type="button" aria-label="Tutup" className="absolute inset-0 bg-black/70" onClick={() => setSelected(null)} />
          <div className="relative flex max-h-[85vh] w-full max-w-2xl flex-col overflow-hidden rounded-2xl border border-line bg-raised shadow-2xl">
            <div className="flex items-start justify-between gap-4 border-b border-line px-6 py-4">
              <div className="min-w-0">
                <div className="text-xs text-ink-muted">{formatDate(selected.created_at)}</div>
                <h2 id="announcement-title" className="mt-1 text-lg font-semibold text-ink">{selected.title}</h2>
              </div>
              <Button variant="ghost" size="icon" aria-label="Tutup" onClick={() => setSelected(null)}>
                <X aria-hidden="true" />
              </Button>
            </div>
            <div className="overflow-y-auto px-6 py-5">
              {selected.image_url && (
                // eslint-disable-next-line @next/next/no-img-element
                <img src={selected.image_url} alt="" className="mb-4 max-h-64 w-full rounded-lg object-contain" />
              )}
              <div
                className="rich-text-content announcement-body text-[0.9375rem]"
                dangerouslySetInnerHTML={{ __html: selected.description || '' }}
              />
            </div>
            <div className="flex justify-end border-t border-line px-6 py-3">
              <Button variant="secondary" onClick={() => setSelected(null)}>Tutup</Button>
            </div>
          </div>
        </div>
      )}
    </>
  )
}

export default AnnouncementBox
