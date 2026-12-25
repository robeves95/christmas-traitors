import { useEffect, useRef, useState } from 'react';
import type { DisplayState } from '../../../shared/types.ts';

/** Live display state over SSE with polling fallback. `offset` = serverTime - localTime. */
export function useLiveState() {
  const [state, setState] = useState<DisplayState | null>(null);
  const [online, setOnline] = useState(true);
  const offset = useRef(0);

  useEffect(() => {
    let es: EventSource | null = null;
    let poll: ReturnType<typeof setInterval> | null = null;
    let closed = false;
    let newest = 0;
    let heard = Date.now();
    const accept = (s: DisplayState) => {
      // A slow fetch can land after a newer live update: never go backwards.
      if (s.serverTime < newest) return;
      newest = s.serverTime;
      offset.current = s.serverTime - Date.now();
      setState(s);
      setOnline(true);
    };
    const fetchOnce = async () => {
      try {
        const r = await fetch('/api/public/state');
        if (!r.ok) throw new Error();
        accept(await r.json());
      } catch { setOnline(false); }
    };
    const connect = () => {
      es?.close();
      heard = Date.now();
      const mine = es = new EventSource('/api/public/stream');
      es.addEventListener('state', (e) => { heard = Date.now(); accept(JSON.parse((e as MessageEvent).data)); });
      es.addEventListener('ping', () => { heard = Date.now(); });
      es.onopen = () => { heard = Date.now(); if (poll) { clearInterval(poll); poll = null; } };
      es.onerror = () => {
        if (closed) return;
        setOnline(false);
        void fetchOnce();
        poll ??= setInterval(fetchOnce, 3000);
        // After an error page (a deploy, say) the browser gives up for good: start again.
        if (mine.readyState === EventSource.CLOSED) setTimeout(() => { if (!closed && es === mine) connect(); }, 3000);
      };
    };
    connect();
    // The server pings every 15 seconds. Silence for much longer means the connection died without
    // saying so (the wifi dropped, or the TV slept): fetch the latest and connect afresh.
    const watchdog = setInterval(() => {
      if (Date.now() - heard < 40_000) return;
      void fetchOnce();
      connect();
    }, 5000);
    const wake = () => {
      if (document.visibilityState !== 'visible') return;
      void fetchOnce();
      if (Date.now() - heard > 20_000) connect();
    };
    document.addEventListener('visibilitychange', wake);
    window.addEventListener('online', wake);
    return () => {
      closed = true; es?.close(); clearInterval(watchdog); if (poll) clearInterval(poll);
      document.removeEventListener('visibilitychange', wake); window.removeEventListener('online', wake);
    };
  }, []);

  return { state, online, offset };
}
