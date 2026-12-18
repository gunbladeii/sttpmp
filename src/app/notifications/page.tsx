'use client'

import { useState } from 'react'
import { useRouter } from 'next/navigation'
import DashboardHeader from '@/components/DashboardHeader'
import { useNotifications } from '@/hooks/useNotifications'
import type { Notification } from '@/hooks/useNotifications'
import { Bell, BellOff, CheckCheck, CircleCheck, Clock, FilePlus2, Info, MessageSquare } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { EmptyState, PageContainer, PageHeader, Skeleton } from '@/components/ui/page'

export default function NotificationsPage() {
  const router = useRouter()
  const { notifications, loading, markAsRead, markAllAsRead, deleteNotification, unreadCount } = useNotifications()
  const [filter, setFilter] = useState<'all' | 'unread'>('all')

  const filtered = filter === 'unread' ? notifications.filter(n => !n.read) : notifications

  const getTimeAgo = (dateString: string) => {
    const now = new Date()
    const past = new Date(dateString)
    const diffInSeconds = Math.floor((now.getTime() - past.getTime()) / 1000)
    if (diffInSeconds < 60) return 'Baru sahaja'
    if (diffInSeconds < 3600) return `${Math.floor(diffInSeconds / 60)} minit yang lalu`
    if (diffInSeconds < 86400) return `${Math.floor(diffInSeconds / 3600)} jam yang lalu`
    if (diffInSeconds < 604800) return `${Math.floor(diffInSeconds / 86400)} hari yang lalu`
    return past.toLocaleDateString('ms-MY')
  }

  const getNotificationIcon = (type: string) => {
    const map: Record<string, { Icon: typeof Bell; box: string }> = {
      new_syor: { Icon: FilePlus2, box: 'bg-brand-soft text-brand-ink' },
      status_update: { Icon: CircleCheck, box: 'bg-ok-soft text-ok-ink' },
      deadline: { Icon: Clock, box: 'bg-warn-soft text-warn-ink' },
      overdue: { Icon: Clock, box: 'bg-bad-soft text-bad-ink' },
      system: { Icon: Info, box: 'bg-brand-soft text-brand-ink' },
    }
    const { Icon, box } = map[type] ?? { Icon: MessageSquare, box: 'bg-warn-soft text-warn-ink' }
    return (
      <div className={`flex size-9 shrink-0 items-center justify-center rounded-full ${box}`}>
        <Icon className="size-[18px]" aria-hidden="true" />
      </div>
    )
  }

  const handleNotificationClick = async (notification: Notification) => {
    if (!notification.read) {
      markAsRead(notification.id).catch(console.error)
    }
    if (notification.syor_id) {
      router.push(`/syor/${notification.syor_id}`)
    }
  }

  return (
    <div className="min-h-screen overflow-x-clip">
      <DashboardHeader />

      <PageContainer className="max-w-3xl">
        <PageHeader
          title="Notifikasi"
          description={unreadCount > 0 ? `${unreadCount} belum dibaca` : 'Semua notifikasi telah dibaca'}
          actions={
            unreadCount > 0 ? (
              <Button variant="secondary" size="sm" onClick={() => markAllAsRead()}>
                <CheckCheck aria-hidden="true" /> Tandakan semua dibaca
              </Button>
            ) : undefined
          }
        />

        {/* Filter tabs */}
        <div className="mb-4 inline-flex rounded-lg border border-line bg-panel p-1" role="tablist" aria-label="Tapis notifikasi">
          {([
            { key: 'all', label: `Semua (${notifications.length})` },
            { key: 'unread', label: `Belum dibaca (${unreadCount})` },
          ] as const).map(t => (
            <button
              key={t.key}
              type="button"
              role="tab"
              aria-selected={filter === t.key}
              onClick={() => setFilter(t.key)}
              className={`tabular rounded-md px-3.5 py-1.5 text-[0.8125rem] font-medium transition-colors ${
                filter === t.key ? 'bg-brand text-white' : 'text-ink-muted hover:text-ink'
              }`}
            >
              {t.label}
            </button>
          ))}
        </div>

        {/* Notifications list */}
        {loading ? (
          <div className="space-y-2">
            {[0, 1, 2, 3].map(i => <Skeleton key={i} className="h-20 rounded-xl" />)}
          </div>
        ) : filtered.length === 0 ? (
          <EmptyState icon={<BellOff />} title={filter === 'unread' ? 'Tiada notifikasi yang belum dibaca' : 'Tiada notifikasi'} />
        ) : (
          <div className="divide-y divide-line overflow-hidden rounded-xl border border-line bg-panel">
            {filtered.map((notification) => (
              <div
                key={notification.id}
                className={`group flex gap-3 p-4 transition-colors hover:bg-sunken ${
                  !notification.read ? 'bg-brand-soft/30 shadow-[inset_3px_0_0_var(--brand)]' : ''
                } ${notification.syor_id ? 'cursor-pointer' : ''}`}
                onClick={() => handleNotificationClick(notification)}
              >
                {getNotificationIcon(notification.notification_type)}

                <div className="min-w-0 flex-1">
                  <div className="flex items-start justify-between gap-2">
                    <h2 className={`text-[0.875rem] ${!notification.read ? 'font-semibold text-ink' : 'font-medium text-ink'}`}>
                      {notification.title}
                    </h2>
                    <span className="shrink-0 text-xs text-ink-faint">{getTimeAgo(notification.created_at)}</span>
                  </div>
                  <p className="mt-0.5 text-[0.8125rem] text-ink-muted">{notification.message}</p>

                  <div className="mt-2 flex items-center gap-3 text-xs">
                    {!notification.read && (
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation()
                          markAsRead(notification.id)
                        }}
                        className="font-medium text-brand-ink hover:underline"
                      >
                        Tandakan dibaca
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation()
                        deleteNotification(notification.id)
                      }}
                      className="font-medium text-ink-muted hover:text-bad-ink"
                    >
                      Padam
                    </button>
                  </div>
                </div>
              </div>
            ))}
          </div>
        )}
      </PageContainer>
    </div>
  )
}
