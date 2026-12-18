"use client";

import { useState, useEffect, useCallback } from "react";
import AnnouncementBox from "@/components/AnnouncementBox";
import { useAnnouncementApi, type Announcement } from "@/hooks/useAnnouncementApi";
import { useAuth } from "@/hooks/useAuthSimple";
import TipTapEditor from '@/components/TipTapEditor';
import { supabase } from '@/lib/supabase';
import { Eye, EyeOff, Inbox, Megaphone, Pencil, Plus, Save, Send, Trash2, X } from 'lucide-react'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Card, CardBody, CardHeader } from '@/components/ui/card'
import { Alert, Field, Input, Spinner } from '@/components/ui/field'
import { EmptyState, PageContainer, PageHeader, Skeleton } from '@/components/ui/page'
import { Pager } from '@/components/syor/syor-ui'

type BroadcastHistory = {
  id: string
  title: string
  message: string
  created_at: string
}

export default function AdminAnnouncementsPage() {
  const [announcements, setAnnouncements] = useState<Announcement[]>([]);
  const [form, setForm] = useState({
    title: "",
    description: "",
    image_url: ""
  });
  const [editId, setEditId] = useState<string | null>(null);
  const [editForm, setEditForm] = useState({ title: "", description: "", image_url: "" });
  const [showCreateForm, setShowCreateForm] = useState(false);
  const [selectedAnnouncement, setSelectedAnnouncement] = useState<Announcement | null>(null);
  const [currentPage, setCurrentPage] = useState(1);
  const [activeTab, setActiveTab] = useState<'announcements' | 'broadcast'>('announcements');
  const [broadcastForm, setBroadcastForm] = useState({ title: '', message: '', targetRoles: ['penyelaras_bahagian', 'penyelaras_jpn', 'penyelaras_jnn'] });
  const [broadcastLoading, setBroadcastLoading] = useState(false);
  const [broadcastError, setBroadcastError] = useState<string | null>(null);
  const [broadcastSuccess, setBroadcastSuccess] = useState<string | null>(null);
  const [broadcastHistory, setBroadcastHistory] = useState<BroadcastHistory[]>([]);
  const [broadcastHistoryLoading, setBroadcastHistoryLoading] = useState(false);
  const itemsPerPage = 5;
  
  const {
    loading,
    error,
    fetchAnnouncements,
    addAnnouncement,
    updateAnnouncement,
    deleteAnnouncement,
    publishAnnouncement,
  } = useAnnouncementApi();
  const { user, loading: authLoading } = useAuth();

  useEffect(() => {
    if (!authLoading && user) {
      fetchAnnouncements().then(setAnnouncements);
    }
  }, [authLoading, user]);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    const success = await addAnnouncement(form);
    if (success) {
       setForm({ title: "", description: "", image_url: "" });
       setShowCreateForm(false);
      fetchAnnouncements().then(setAnnouncements);
    }
  }

  async function handleDelete(id: string) {
    if (confirm("Padam pengumuman ini?")) {
       const success = await deleteAnnouncement(id);
      if (success) fetchAnnouncements().then(setAnnouncements);
    }
  }

  async function handlePublish(id: string, published: boolean) {
    const success = await publishAnnouncement(id, published);
    if (success) fetchAnnouncements().then(setAnnouncements);
  }

  const getAuthHeader = useCallback(async () => {
    const { data } = await supabase.auth.getSession();
    const token = data?.session?.access_token;
    if (!token) throw new Error('Sesi tamat. Sila login semula.');
    return { Authorization: `Bearer ${token}` };
  }, []);

  const fetchBroadcastHistory = useCallback(async () => {
    setBroadcastHistoryLoading(true);
    try {
      const headers = await getAuthHeader();
      const res = await fetch('/api/admin/broadcast-message', { headers });
      if (res.ok) setBroadcastHistory(await res.json());
    } catch (e) {
      console.error('Failed to fetch broadcast history:', e);
    } finally {
      setBroadcastHistoryLoading(false);
    }
  }, [getAuthHeader]);

  useEffect(() => {
    if (activeTab === 'broadcast' && user) fetchBroadcastHistory();
  }, [activeTab, user, fetchBroadcastHistory]);

  async function handleBroadcast(e: React.FormEvent) {
    e.preventDefault();
    setBroadcastError(null);
    setBroadcastSuccess(null);
    if (!broadcastForm.title.trim() || !broadcastForm.message.trim()) {
      setBroadcastError('Sila isi tajuk dan mesej.');
      return;
    }
    if (broadcastForm.targetRoles.length === 0) {
      setBroadcastError('Sila pilih sekurang-kurangnya satu kumpulan sasaran.');
      return;
    }
    setBroadcastLoading(true);
    try {
      const headers = { ...(await getAuthHeader()), 'Content-Type': 'application/json' };
      const res = await fetch('/api/admin/broadcast-message', {
        method: 'POST',
        headers,
        body: JSON.stringify(broadcastForm),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Gagal hantar mesej');
      setBroadcastSuccess(`✅ Mesej berjaya dihantar kepada ${data.sent} pengguna.`);
      setBroadcastForm({ title: '', message: '', targetRoles: ['penyelaras_bahagian', 'penyelaras_jpn', 'penyelaras_jnn'] });
      fetchBroadcastHistory();
    } catch (err: any) {
      setBroadcastError(err.message || 'Ralat semasa menghantar mesej.');
    } finally {
      setBroadcastLoading(false);
    }
  }

  async function handleDeleteBroadcast(item: BroadcastHistory) {
    if (!confirm('Padam mesej ini? Semua notifikasi berkaitan akan dipadamkan.')) return;
    try {
      const headers = { ...(await getAuthHeader()), 'Content-Type': 'application/json' };
      await fetch('/api/admin/broadcast-message', {
        method: 'DELETE',
        headers,
        body: JSON.stringify({ title: item.title, message: item.message, createdAt: item.created_at }),
      });
      fetchBroadcastHistory();
    } catch (e) {
      console.error('Failed to delete broadcast:', e);
    }
  }

  function startEdit(a: Announcement) {
    setEditId(a.id);
    setEditForm({ title: a.title, description: a.description || "", image_url: a.image_url || "" });
  }

  async function handleEditSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (editId) {
      const success = await updateAnnouncement({ id: editId, ...editForm });
      if (success) {
        setEditId(null);
        fetchAnnouncements().then(setAnnouncements);
      }
    }
  }

  // Helper functions
  const extractFirstImage = (html: string) => {
    // Try multiple patterns to handle different HTML formats
    const patterns = [
      /<img[^>]+src=["']([^"'>]+)["']/i,  // Standard: src="URL" or src='URL'
      /<img[^>]+src=([^\s>]+)/i,           // No quotes: src=URL
    ];
    
    for (const pattern of patterns) {
      const match = html.match(pattern);
      if (match && match[1]) {
        console.log('✅ Image extracted from HTML:', match[1]);
        return match[1];
      }
    }
    
    console.warn('⚠️ No image found in HTML:', html.substring(0, 200));
    return null;
  };

  const removeImages = (html: string) => {
    return html.replace(/<img[^>]*>/g, '');
  };

  const stripHtml = (html: string) => {
    const tmp = document.createElement('div');
    tmp.innerHTML = html;
    return tmp.textContent || tmp.innerText || '';
  };

  const truncateText = (text: string, maxLength: number = 150) => {
    const stripped = stripHtml(text);
    if (stripped.length <= maxLength) return stripped;
    return stripped.substring(0, maxLength).trim() + '...';
  };

  // Pagination
  const totalPages = Math.ceil(announcements.length / itemsPerPage);
  const paginatedAnnouncements = announcements.slice(
    (currentPage - 1) * itemsPerPage,
    currentPage * itemsPerPage
  );

  return (
    <>
      <PageContainer className="max-w-5xl">
        <PageHeader
          title="Hebahan & pengumuman"
          description="Pengumuman awam di laman utama, dan pesan terus kepada penyelaras."
          actions={
            activeTab === 'announcements' && !showCreateForm && !editId ? (
              <Button onClick={() => setShowCreateForm(true)}>
                <Plus aria-hidden="true" /> Pengumuman baharu
              </Button>
            ) : undefined
          }
        />

        {/* Tab Navigation */}
        <div className="mb-5 inline-flex rounded-lg border border-line bg-panel p-1" role="tablist" aria-label="Jenis hebahan">
          {([
            { key: 'announcements', label: 'Pengumuman awam', Icon: Megaphone },
            { key: 'broadcast', label: 'Pesan penyelaras', Icon: Send },
          ] as const).map(({ key, label, Icon }) => (
            <button
              key={key}
              type="button"
              role="tab"
              aria-selected={activeTab === key}
              onClick={() => setActiveTab(key)}
              className={`inline-flex items-center gap-2 rounded-md px-3.5 py-1.5 text-[0.8125rem] font-medium transition-colors ${
                activeTab === key ? 'bg-brand text-white' : 'text-ink-muted hover:text-ink'
              }`}
            >
              <Icon className="size-4" aria-hidden="true" /> {label}
            </button>
          ))}
        </div>

        {/* ── BROADCAST TAB ── */}
        {activeTab === 'broadcast' && (
          <div className="grid gap-4 lg:grid-cols-5">
            {/* Compose form */}
            <Card className="lg:col-span-3">
              <CardHeader
                title="Hantar pesan kepada penyelaras"
                description="Mesej dihantar sebagai notifikasi sistem dan dipaparkan dalam dashboard penyelaras yang dipilih."
              />
              <CardBody>
                {broadcastError && <Alert tone="bad" className="mb-4">{broadcastError}</Alert>}
                {broadcastSuccess && <Alert tone="ok" className="mb-4">{broadcastSuccess}</Alert>}

                <form onSubmit={handleBroadcast} className="space-y-4">
                  <Field label="Tajuk mesej" htmlFor="bc-title">
                    <Input
                      id="bc-title"
                      type="text"
                      value={broadcastForm.title}
                      onChange={e => setBroadcastForm(p => ({ ...p, title: e.target.value }))}
                      placeholder="cth: Peringatan: Tarikh akhir tindakan 30 April 2026"
                      required
                    />
                  </Field>
                  <Field label="Kandungan mesej" htmlFor="bc-message">
                    <textarea
                      id="bc-message"
                      value={broadcastForm.message}
                      onChange={e => setBroadcastForm(p => ({ ...p, message: e.target.value }))}
                      placeholder="Tulis arahan atau peringatan di sini…"
                      rows={5}
                      className="w-full resize-none rounded-lg border border-line-strong bg-sunken px-3 py-2.5 text-[0.9375rem] text-ink outline-none placeholder:text-ink-faint focus:border-brand focus:ring-[3px] focus:ring-brand-soft"
                      required
                    />
                  </Field>
                  <fieldset>
                    <legend className="mb-2 text-[0.8125rem] font-medium text-ink">Kumpulan sasaran</legend>
                    <div className="flex flex-wrap gap-2">
                      {([
                        { value: 'penyelaras_bahagian', label: 'Penyelaras Bahagian' },
                        { value: 'penyelaras_jpn', label: 'Penyelaras JPN' },
                        { value: 'penyelaras_jnn', label: 'Penyelaras JNN' },
                      ] as const).map(opt => {
                        const on = broadcastForm.targetRoles.includes(opt.value)
                        return (
                          <label
                            key={opt.value}
                            className={`inline-flex cursor-pointer items-center gap-2 rounded-full border px-3 py-1.5 text-[0.8125rem] font-medium transition-colors ${
                              on ? 'border-brand/50 bg-brand-soft text-brand-ink' : 'border-line text-ink-muted hover:border-line-strong hover:text-ink'
                            }`}
                          >
                            <input
                              type="checkbox"
                              checked={on}
                              onChange={e => {
                                setBroadcastForm(p => ({
                                  ...p,
                                  targetRoles: e.target.checked
                                    ? [...p.targetRoles, opt.value]
                                    : p.targetRoles.filter(r => r !== opt.value),
                                }));
                              }}
                              className="size-3.5 accent-[var(--brand)]"
                            />
                            {opt.label}
                          </label>
                        )
                      })}
                    </div>
                  </fieldset>
                  <div className="flex justify-end border-t border-line pt-4">
                    <Button type="submit" disabled={broadcastLoading}>
                      {broadcastLoading ? <><Spinner /> Menghantar…</> : <><Send aria-hidden="true" /> Hantar pesan</>}
                    </Button>
                  </div>
                </form>
              </CardBody>
            </Card>

            {/* History */}
            <Card className="lg:col-span-2">
              <CardHeader title="Sejarah pesan" description={`${broadcastHistory.length} pesan dihantar`} />
              <CardBody>
                {broadcastHistoryLoading ? (
                  <div className="space-y-2">{[0, 1, 2].map(i => <Skeleton key={i} className="h-16 rounded-lg" />)}</div>
                ) : broadcastHistory.length === 0 ? (
                  <p className="text-[0.8125rem] text-ink-muted">Tiada pesan dihantar lagi.</p>
                ) : (
                  <div className="max-h-[32rem] space-y-2 overflow-y-auto pr-1">
                    {broadcastHistory.map(item => (
                      <div key={item.id} className="group flex items-start justify-between gap-3 rounded-lg border border-line bg-sunken/60 p-3">
                        <div className="min-w-0 flex-1">
                          <p className="truncate text-[0.8125rem] font-semibold text-ink">{item.title}</p>
                          <p className="mt-0.5 line-clamp-2 text-xs text-ink-muted">{item.message}</p>
                          <p className="mt-1.5 text-xs text-ink-faint">
                            {new Date(item.created_at).toLocaleString('ms-MY', { dateStyle: 'medium', timeStyle: 'short' })}
                          </p>
                        </div>
                        <Button
                          variant="ghost"
                          size="icon"
                          className="size-7 text-ink-faint hover:bg-bad-soft hover:text-bad-ink"
                          onClick={() => handleDeleteBroadcast(item)}
                          title="Padam pesan ini"
                          aria-label="Padam pesan ini"
                        >
                          <Trash2 aria-hidden="true" />
                        </Button>
                      </div>
                    ))}
                  </div>
                )}
              </CardBody>
            </Card>
          </div>
        )}

        {/* ── ANNOUNCEMENTS TAB ── */}
        {activeTab === 'announcements' && (
          <div className="space-y-4">
            {error && <Alert tone="bad">{error}</Alert>}

            {/* Create Form */}
            {showCreateForm && (
              <Card>
                <CardHeader
                  title="Pengumuman baharu"
                  action={
                    <Button
                      variant="ghost"
                      size="icon"
                      aria-label="Tutup"
                      onClick={() => {
                        setShowCreateForm(false);
                        setForm({ title: "", description: "", image_url: "" });
                      }}
                    >
                      <X aria-hidden="true" />
                    </Button>
                  }
                />
                <CardBody>
                  <form onSubmit={handleSubmit} className="space-y-4">
                    <Field label="Tajuk pengumuman" htmlFor="ann-title">
                      <Input id="ann-title" type="text" placeholder="Masukkan tajuk pengumuman…" value={form.title} onChange={e => setForm({ ...form, title: e.target.value })} required />
                    </Field>
                    <div>
                      <p className="mb-1.5 text-[0.8125rem] font-medium text-ink">Deskripsi</p>
                      <TipTapEditor value={form.description} onChange={val => setForm({ ...form, description: val })} />
                    </div>
                    <div className="flex justify-end gap-2 border-t border-line pt-4">
                      <Button
                        variant="secondary"
                        onClick={() => {
                          setShowCreateForm(false);
                          setForm({ title: "", description: "", image_url: "" });
                        }}
                      >
                        Batal
                      </Button>
                      <Button type="submit" disabled={loading}>
                        {loading ? <><Spinner /> Menyimpan…</> : <><Plus aria-hidden="true" /> Tambah hebahan</>}
                      </Button>
                    </div>
                  </form>
                </CardBody>
              </Card>
            )}

            {/* Edit form */}
            {editId && (
              <Card className="border-brand/40">
                <CardHeader
                  title="Edit pengumuman"
                  action={<Button variant="ghost" size="icon" aria-label="Tutup" onClick={() => setEditId(null)}><X aria-hidden="true" /></Button>}
                />
                <CardBody>
                  <form onSubmit={handleEditSubmit} className="space-y-4">
                    <Field label="Tajuk pengumuman" htmlFor="ann-edit-title">
                      <Input id="ann-edit-title" type="text" placeholder="Masukkan tajuk pengumuman…" value={editForm.title} onChange={e => setEditForm({ ...editForm, title: e.target.value })} required />
                    </Field>
                    <div>
                      <p className="mb-1.5 text-[0.8125rem] font-medium text-ink">Deskripsi</p>
                      <TipTapEditor value={editForm.description} onChange={val => setEditForm({ ...editForm, description: val })} />
                    </div>
                    <div className="flex justify-end gap-2 border-t border-line pt-4">
                      <Button variant="secondary" onClick={() => setEditId(null)}>Batal</Button>
                      <Button type="submit" disabled={loading}><Save aria-hidden="true" /> Simpan perubahan</Button>
                    </div>
                  </form>
                </CardBody>
              </Card>
            )}

            {/* List announcements */}
            <SectionHeading count={announcements.length} />

            {announcements.length === 0 ? (
              <EmptyState icon={<Inbox />} title="Tiada pengumuman terkini." />
            ) : (
              <>
                <div className="space-y-2.5">
                  {paginatedAnnouncements.map(a => {
                    const imageUrl = a.image_url || extractFirstImage(a.description || '');
                    const contentWithoutImages = removeImages(a.description || '');
                    const previewText = truncateText(contentWithoutImages, 160);

                    return (
                      <div key={a.id} className="flex gap-4 rounded-xl border border-line bg-panel p-4 transition-colors hover:border-line-strong">
                        {/* Image Section - Fixed size */}
                        {imageUrl && (
                          <div className="relative hidden h-24 w-32 shrink-0 overflow-hidden rounded-lg bg-sunken sm:block">
                            {/* eslint-disable-next-line @next/next/no-img-element */}
                            <img
                              src={imageUrl}
                              alt=""
                              className="h-full w-full object-cover"
                              onError={(e) => {
                                e.currentTarget.style.display = 'none';
                              }}
                              crossOrigin="anonymous"
                            />
                          </div>
                        )}

                        {/* Content Section */}
                        <div className="flex min-w-0 flex-1 flex-col">
                          <div className="flex items-start justify-between gap-3">
                            <button type="button" onClick={() => setSelectedAnnouncement(a)} className="text-left">
                              <h3 className="line-clamp-2 font-semibold text-ink hover:text-brand-ink">{a.title}</h3>
                            </button>
                            <Badge tone={a.published ? 'ok' : 'neutral'} dot>{a.published ? 'Diterbitkan' : 'Draf'}</Badge>
                          </div>
                          {previewText && <p className="mt-1 line-clamp-2 text-[0.8125rem] text-ink-muted">{previewText}</p>}

                          {/* Action Buttons */}
                          <div className="mt-auto flex flex-wrap items-center gap-1.5 pt-3">
                            <Button size="sm" variant="secondary" onClick={() => startEdit(a)}>
                              <Pencil aria-hidden="true" /> Edit
                            </Button>
                            <Button size="sm" variant={a.published ? 'secondary' : 'primary'} onClick={() => handlePublish(a.id, !a.published)}>
                              {a.published ? <><EyeOff aria-hidden="true" /> Nyahterbit</> : <><Eye aria-hidden="true" /> Terbitkan</>}
                            </Button>
                            <Button size="sm" variant="ghost" className="text-ink-muted hover:bg-bad-soft hover:text-bad-ink" onClick={() => handleDelete(a.id)}>
                              <Trash2 aria-hidden="true" /> Padam
                            </Button>
                            <span className="tabular ml-auto text-xs text-ink-faint">
                              {new Date(a.created_at).toLocaleDateString('ms-MY', { day: '2-digit', month: 'short', year: 'numeric' })}
                            </span>
                          </div>
                        </div>
                      </div>
                    );
                  })}
                </div>

                {/* Pagination */}
                <div className="pt-2">
                  <Pager page={currentPage} total={totalPages} onChange={setCurrentPage} spread={2} />
                </div>
              </>
            )}
          </div>
        )}
      </PageContainer>

      {/* Modal for Full Content */}
      {selectedAnnouncement && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4" role="dialog" aria-modal="true" aria-labelledby="ann-modal-title">
          <button type="button" aria-label="Tutup" className="absolute inset-0 bg-black/70 backdrop-blur-sm" onClick={() => setSelectedAnnouncement(null)} />
          <div className="relative flex max-h-[88vh] w-full max-w-3xl flex-col overflow-hidden rounded-2xl border border-line bg-raised shadow-2xl">
            <div className="flex items-start justify-between gap-4 border-b border-line px-6 py-4">
              <div className="min-w-0">
                <div className="flex flex-wrap items-center gap-2 text-xs text-ink-muted">
                  {new Date(selectedAnnouncement.created_at).toLocaleDateString('ms-MY', { day: '2-digit', month: 'long', year: 'numeric' })}
                  <Badge tone={selectedAnnouncement.published ? 'ok' : 'neutral'} dot>{selectedAnnouncement.published ? 'Diterbitkan' : 'Draf'}</Badge>
                </div>
                <h2 id="ann-modal-title" className="mt-1 text-lg font-semibold text-ink">{selectedAnnouncement.title}</h2>
              </div>
              <Button variant="ghost" size="icon" aria-label="Tutup" onClick={() => setSelectedAnnouncement(null)}>
                <X aria-hidden="true" />
              </Button>
            </div>
            <div className="overflow-y-auto px-6 py-5">
              {selectedAnnouncement.image_url && (
                // eslint-disable-next-line @next/next/no-img-element
                <img src={selectedAnnouncement.image_url} alt="" className="mb-4 max-h-64 w-full rounded-lg object-contain" />
              )}
              <div className="rich-text-content text-[0.9375rem]" dangerouslySetInnerHTML={{ __html: selectedAnnouncement.description || '' }} />
            </div>
            <div className="flex justify-end border-t border-line px-6 py-3">
              <Button variant="secondary" onClick={() => setSelectedAnnouncement(null)}>Tutup</Button>
            </div>
          </div>
        </div>
      )}
    </>
  );
}

function SectionHeading({ count }: { count: number }) {
  return (
    <div className="flex items-baseline gap-2 pt-1">
      <h2 className="text-[0.9375rem] font-semibold text-ink">Senarai pengumuman</h2>
      <span className="tabular text-xs text-ink-muted">{count} jumlah</span>
    </div>
  )
}
