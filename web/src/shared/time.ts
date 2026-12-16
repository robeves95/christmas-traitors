import { useEffect, useState, type MutableRefObject } from 'react';
import type { Timer } from '../../../shared/types.ts';

/** Seconds left on a server timer, ticking locally. `offset` is serverTime - localTime. */
export function useCountdown(timer: Timer | null, offset: MutableRefObject<number>): number | null {
  const calc = () => (timer ? Math.max(0, Math.ceil((timer.endsAt - (Date.now() + offset.current)) / 1000)) : null);
  const [left, setLeft] = useState(calc);
  useEffect(() => {
    setLeft(calc());
    if (!timer) return;
    const t = setInterval(() => setLeft(calc()), 200);
    return () => clearInterval(t);
  }, [timer?.endsAt]);
  return left;
}

export const clock = (s: number) => `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
