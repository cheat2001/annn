import { useCallback, useEffect, useRef } from 'react';
import { platform } from '@/services/platform';
import { useSettings } from '@/stores/settings';

const TICK = 15;
/** Someone who has not touched anything for this long has probably stopped reading. */
const AWAY = 3 * 60 * 1000;

export function localDay(date = new Date()): string {
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
}

/**
 * Records time spent reading. Counts only while the window is visible and the reader
 * is active. Returns a function to call on any sign of activity.
 */
export function useReadingTime(bookId: number, ready: boolean): () => void {
  const lastActive = useRef(0);
  const touch = useCallback(() => {
    lastActive.current = Date.now();
  }, []);

  useEffect(() => {
    if (!ready) return;
    touch();
    let session: Promise<number> | null = null;
    let day = '';
    const timer = setInterval(() => {
      if (!useSettings.getState().history.record) return;
      if (document.hidden || Date.now() - lastActive.current > AWAY) return;
      // Reading past midnight belongs to the new day.
      if (!session || day !== localDay()) {
        day = localDay();
        session = platform.startSession(bookId, day);
      }
      // Losing a few seconds of statistics is not worth interrupting anyone for.
      session
        .then((id) => platform.extendSession(id, TICK))
        .catch(() => (session = null));
    }, TICK * 1000);
    return () => clearInterval(timer);
  }, [bookId, ready, touch]);

  return touch;
}
