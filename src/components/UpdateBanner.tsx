'use client';

import { useState, useCallback, useRef, useEffect } from 'react';
import { useAppVersion } from '@/hooks/useAppVersion';

const AUTO_RELOAD_SECONDS = 60;

/**
 * UpdateBanner — shows at the top of every page when a new deployment is detected.
 *
 * Behaviour:
 *  - 60-second countdown → auto-reloads (unless user is actively typing in a form).
 *  - "Kemaskini Sekarang" → immediate reload.
 *  - "Kemudian" → hides banner and cancels countdown for this session.
 */
export default function UpdateBanner() {
  const [visible, setVisible] = useState(false);
  const [countdown, setCountdown] = useState(AUTO_RELOAD_SECONDS);
  const dismissed = useRef(false);
  const timerRef = useRef<ReturnType<typeof setInterval> | null>(null);

  const startCountdown = useCallback(() => {
    setCountdown(AUTO_RELOAD_SECONDS);
    timerRef.current = setInterval(() => {
      setCountdown(prev => {
        if (prev <= 1) {
          clearInterval(timerRef.current!);
          const hasActiveInput = Array.from(
            document.querySelectorAll<HTMLInputElement | HTMLTextAreaElement>(
              'input[type="text"], input[type="email"], input[type="password"], textarea'
            )
          ).some(el => el.value.trim().length > 0);

          if (!hasActiveInput) window.location.reload();
          return 0;
        }
        return prev - 1;
      });
    }, 1000);
  }, []);

  const handleNewVersion = useCallback(() => {
    if (dismissed.current) return;
    setVisible(true);
    startCountdown();
  }, [startCountdown]);

  useAppVersion(handleNewVersion);

  useEffect(() => () => {
    if (timerRef.current) clearInterval(timerRef.current);
  }, []);

  const handleReload = () => {
    if (timerRef.current) clearInterval(timerRef.current);
    window.location.reload();
  };

  const handleDismiss = () => {
    dismissed.current = true;
    if (timerRef.current) clearInterval(timerRef.current);
    setVisible(false);
  };

  if (!visible) return null;

  return (
    <div
      role="alert"
      className="fixed top-0 left-0 right-0 z-[9999] bg-blue-600 text-white shadow-md"
    >
      <div className="max-w-7xl mx-auto px-4 py-2.5 flex flex-wrap items-center justify-between gap-x-4 gap-y-1">
        <span className="text-sm font-medium">
          🔄 Versi baharu tersedia. Kemaskini automatik dalam{' '}
          <strong>{countdown}s</strong>.
        </span>
        <div className="flex items-center gap-2 shrink-0">
          <button
            onClick={handleReload}
            className="text-xs bg-white text-blue-700 font-semibold px-3 py-1 rounded hover:bg-blue-50 transition-colors"
          >
            Kemaskini Sekarang
          </button>
          <button
            onClick={handleDismiss}
            className="text-blue-200 hover:text-white text-xl leading-none px-1"
            aria-label="Tangguh kemaskini"
          >
            ×
          </button>
        </div>
      </div>
    </div>
  );
}
