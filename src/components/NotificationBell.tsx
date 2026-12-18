'use client'

import { useState, useRef, useEffect } from 'react'
import { useRouter } from 'next/navigation'
import { createPortal } from 'react-dom'
import { useNotifications } from '@/hooks/useNotifications'

export default function NotificationBell() {
  const router = useRouter()
  const { notifications, unreadCount, markAsRead, markAllAsRead, deleteNotification } = useNotifications()
  const [isOpen, setIsOpen] = useState(false)
  const dropdownRef = useRef<HTMLDivElement>(null)
  const buttonRef = useRef<HTMLButtonElement>(null)
  const [isNavigating, setIsNavigating] = useState(false)
  const [dropdownPosition, setDropdownPosition] = useState({ top: 0, right: 0 })
  const [mounted, setMounted] = useState(false)

  useEffect(() => {
    setMounted(true)
  }, [])

  // Toggle dropdown
  const handleToggle = () => {
    if (!isOpen && buttonRef.current) {
      const rect = buttonRef.current.getBoundingClientRect()
      setDropdownPosition({
        top: rect.bottom + 8,
        right: window.innerWidth - rect.right
      })
    }
    setIsOpen(!isOpen)
  }

  // Close dropdown when clicking outside
  useEffect(() => {
    function handleClickOutside(event: MouseEvent) {
      if (dropdownRef.current && !dropdownRef.current.contains(event.target as Node) &&
          buttonRef.current && !buttonRef.current.contains(event.target as Node)) {
        setIsOpen(false)
      }
    }

    if (isOpen) {
      document.addEventListener('mousedown', handleClickOutside)
    }

    return () => {
      document.removeEventListener('mousedown', handleClickOutside)
    }
  }, [isOpen])

  const handleNotificationClick = async (notification: typeof notifications[0]) => {
    try {
      // Prevent multiple clicks
      if (isNavigating || !notification.syor_id) return
      
      setIsNavigating(true)
      
      // Close dropdown first
      setIsOpen(false)
      
      // Mark as read (non-blocking)
      if (!notification.read) {
        markAsRead(notification.id).catch(err => console.error('Failed to mark as read:', err))
      }
      
      // Small delay before navigation to ensure dropdown closes
      await new Promise(resolve => setTimeout(resolve, 150))
      
      // Navigate to syor detail
      router.push(`/syor/${notification.syor_id}`)
    } catch (error) {
      console.error('Error handling notification click:', error)
    } finally {
      setIsNavigating(false)
    }
  }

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
    switch (type) {
      case 'new_syor':
        return (
          <div className="w-10 h-10 rounded-full bg-brand-soft flex items-center justify-center flex-shrink-0">
            <svg className="w-5 h-5 text-brand-ink" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 6v6m0 0v6m0-6h6m-6 0H6" />
            </svg>
          </div>
        )
      case 'status_update':
        return (
          <div className="w-10 h-10 rounded-full bg-ok-soft flex items-center justify-center flex-shrink-0">
            <svg className="w-5 h-5 text-ok-ink" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 12l2 2 4-4m6 2a9 9 0 11-18 0 9 9 0 0118 0z" />
            </svg>
          </div>
        )
      case 'new_response':
        return (
          <div className="w-10 h-10 rounded-full bg-brand-soft flex items-center justify-center flex-shrink-0">
            <svg className="w-5 h-5 text-brand-ink" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M8 10h.01M12 10h.01M16 10h.01M9 16H5a2 2 0 01-2-2V6a2 2 0 012-2h14a2 2 0 012 2v8a2 2 0 01-2 2h-5l-5 5v-5z" />
            </svg>
          </div>
        )
      case 'deadline':
      case 'overdue':
        return (
          <div className={`w-10 h-10 rounded-full ${type === 'overdue' ? 'bg-bad-soft' : 'bg-warn-soft'} flex items-center justify-center flex-shrink-0`}>
            <svg className={`w-5 h-5 ${type === 'overdue' ? 'text-bad-ink' : 'text-warn-ink'}`} fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 8v4l3 3m6-3a9 9 0 11-18 0 9 9 0 0118 0z" />
            </svg>
          </div>
        )
      case 'system':
        return (
          <div className="w-10 h-10 rounded-full bg-brand-soft flex items-center justify-center flex-shrink-0">
            <svg className="w-5 h-5 text-brand-ink" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M13 16h-1v-4h-1m1-4h.01M21 12a9 9 0 11-18 0 9 9 0 0118 0z" />
            </svg>
          </div>
        )
      default:
        return (
          <div className="w-10 h-10 rounded-full bg-warn-soft flex items-center justify-center flex-shrink-0">
            <svg className="w-5 h-5 text-warn-ink" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M7 8h10M7 12h4m1 8l-4-4H5a2 2 0 01-2-2V6a2 2 0 012-2h14a2 2 0 012 2v8a2 2 0 01-2 2h-3l-4 4z" />
            </svg>
          </div>
        )
    }
  }

  return (
    <>
      <div className="relative">
        {/* Bell Button */}
        <button
          ref={buttonRef}
          onClick={handleToggle}
          aria-label="Notifikasi"
          className="relative flex size-9 items-center justify-center rounded-lg border border-line bg-panel text-ink-muted transition-colors hover:bg-sunken hover:text-ink"
        >
          <svg className="w-[18px] h-[18px]" fill="none" stroke="currentColor" viewBox="0 0 24 24" aria-hidden="true">
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M15 17h5l-1.405-1.405A2.032 2.032 0 0118 14.158V11a6.002 6.002 0 00-4-5.659V5a2 2 0 10-4 0v.341C7.67 6.165 6 8.388 6 11v3.159c0 .538-.214 1.055-.595 1.436L4 17h5m6 0v1a3 3 0 11-6 0v-1m6 0H9" />
          </svg>
          
          {/* Badge */}
          {unreadCount > 0 && (
            <span className="tabular absolute -top-1.5 -right-1.5 flex h-[18px] min-w-[18px] items-center justify-center rounded-full bg-bad px-1 text-[11px] font-semibold text-white ring-2 ring-canvas">
              {unreadCount > 9 ? '9+' : unreadCount}
            </span>
          )}
        </button>
      </div>

      {/* Dropdown Panel - Using Portal to render outside header */}
      {isOpen && mounted && createPortal(
        <>
          <div 
            ref={dropdownRef}
            className="fixed w-[min(24rem,calc(100vw-1.5rem))] bg-raised border border-line rounded-xl shadow-2xl max-h-[min(600px,80vh)] flex flex-col"
            style={{
              zIndex: 99999,
              top: `${dropdownPosition.top}px`,
              right: `${dropdownPosition.right}px`
            }}
          >
            {/* Header */}
            <div className="px-4 py-3 border-b border-line flex items-center justify-between">
            <div>
              <h3 className="text-ink font-semibold">Notifikasi</h3>
              {unreadCount > 0 && (
                <p className="text-xs text-ink-muted mt-0.5">{unreadCount} belum dibaca</p>
              )}
            </div>
            {unreadCount > 0 && (
              <button
                onClick={() => markAllAsRead()}
                className="text-xs text-brand-ink hover:text-brand-ink transition-colors"
              >
                Tandakan semua dibaca
              </button>
            )}
          </div>

          {/* Notifications List */}
          <div className="overflow-y-auto max-h-[500px] custom-scrollbar">
            {notifications.length === 0 ? (
              <div className="py-12 text-center">
                <svg className="w-16 h-16 text-ink-faint mx-auto mb-3" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M15 17h5l-1.405-1.405A2.032 2.032 0 0118 14.158V11a6.002 6.002 0 00-4-5.659V5a2 2 0 10-4 0v.341C7.67 6.165 6 8.388 6 11v3.159c0 .538-.214 1.055-.595 1.436L4 17h5m6 0v1a3 3 0 11-6 0v-1m6 0H9" />
                </svg>
                <p className="text-ink-muted text-sm">Tiada notifikasi</p>
              </div>
            ) : (
              <div className="divide-y divide-line">
                {notifications.map((notification) => (
                  <div
                    key={notification.id}
                    className={`p-4 hover:bg-sunken transition-colors ${
                      isNavigating ? 'cursor-wait opacity-50' : 'cursor-pointer'
                    } ${!notification.read ? 'bg-sunken' : ''}`}
                    onClick={() => !isNavigating && handleNotificationClick(notification)}
                  >
                    <div className="flex gap-3">
                      {getNotificationIcon(notification.notification_type)}
                      
                      <div className="flex-1 min-w-0">
                        <div className="flex items-start justify-between gap-2 mb-1">
                          <h4 className={`text-sm font-medium ${
                            !notification.read ? 'text-ink' : 'text-ink-muted'
                          }`}>
                            {notification.title}
                          </h4>
                          {!notification.read && (
                            <span className="w-2 h-2 bg-brand rounded-full flex-shrink-0 mt-1"></span>
                          )}
                        </div>
                        
                        <p className="text-sm text-ink-muted line-clamp-2 mb-2">
                          {notification.message}
                        </p>
                        
                        <div className="flex items-center justify-between">
                          <span className="text-xs text-ink-faint">
                            {getTimeAgo(notification.created_at)}
                          </span>
                          
                          <button
                            onClick={(e) => {
                              e.stopPropagation()
                              deleteNotification(notification.id)
                            }}
                            className="text-xs text-bad-ink hover:text-bad-ink transition-colors"
                            disabled={isNavigating}
                          >
                            Padam
                          </button>
                        </div>
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* Footer */}
          {notifications.length > 0 && (
            <div className="px-4 py-3 border-t border-line bg-raised/50">
              <button
                onClick={() => {
                  setIsOpen(false)
                  router.push('/notifications')
                }}
                className="text-sm text-brand-ink hover:text-brand-ink transition-colors w-full text-center"
              >
                Lihat semua notifikasi
              </button>
            </div>
          )}
          </div>

          <style jsx>{`
            .custom-scrollbar::-webkit-scrollbar {
              width: 6px;
            }
            .custom-scrollbar::-webkit-scrollbar-track {
              background: rgba(51, 65, 85, 0.3);
              border-radius: 3px;
            }
            .custom-scrollbar::-webkit-scrollbar-thumb {
              background: rgba(100, 116, 139, 0.5);
              border-radius: 3px;
            }
            .custom-scrollbar::-webkit-scrollbar-thumb:hover {
              background: rgba(100, 116, 139, 0.7);
            }
          `}</style>
        </>
      , document.body)}
    </>
  )
}
