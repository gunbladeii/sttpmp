'use client';

import { useEffect, useRef, useCallback } from 'react';

const POLL_INTERVAL_MS = 5 * 60 * 1000;

/**
 * useAppVersion — polls /version.json every 5 minutes to detect new deployments.
 * Calls `onNewVersion()` when buildTime changes from the value observed at page load.
 */
export function useAppVersion(onNewVersion: () => void) {
  const storedBuildTime = useRef<string | null>(null);
  const onNewVersionRef = useRef(onNewVersion);
  useEffect(() => { onNewVersionRef.current = onNewVersion; }, [onNewVersion]);

  const check = useCallback(async () => {
    try {
      const res = await fetch(`/version.json?t=${Date.now()}`, {
        cache: 'no-store',
        headers: { 'Cache-Control': 'no-cache' }
      });
      if (!res.ok) return;
      const data = await res.json();
      const latest = (data.buildTime || data.version || '').trim();
      if (!latest) return;

      if (storedBuildTime.current === null) {
        storedBuildTime.current = latest;
        return;
      }

      if (storedBuildTime.current !== latest) {
        onNewVersionRef.current();
      }
    } catch {
      // Network error — ignore silently
    }
  }, []);

  useEffect(() => {
    check();
    const id = setInterval(check, POLL_INTERVAL_MS);
    return () => clearInterval(id);
  }, [check]);
}
