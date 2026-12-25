// Visual pieces of the TV: the wordmark, portraits, the slate, the round table and small ornaments.
import type { CSSProperties, ReactNode } from 'react';
import type { PublicPlayer, Timer } from '../../../shared/types.ts';
import { clock } from '../shared/time.ts';
import { initials } from '../shared/words.ts';

export function Wordmark({ size = 1, subtitle }: { size?: number; subtitle?: string }) {
  return (
    <div className="wordmark" style={{ '--wm': size } as CSSProperties}>
      <div className="wm-the"><i />the<i /></div>
      <div className="wm-main">Traitors</div>
      {subtitle && (
        <div className="wm-sub">
          <Holly />
          <span>{subtitle}</span>
          <Holly flip />
        </div>
      )}
    </div>
  );
}

/** A sprig of holly in a single gold line, with three red berries. */
export function Holly({ flip }: { flip?: boolean }) {
  return (
    <svg className="holly" viewBox="0 0 64 32" style={flip ? { transform: 'scaleX(-1)' } : undefined} aria-hidden>
      <path d="M30 20 C 24 12, 14 8, 3 9 C 6 11, 6 14, 4 16 C 8 16, 10 18, 10 21 C 13 19, 16 20, 18 22 C 19 19, 22 18, 25 19 C 25 17, 27 16, 30 20 Z" />
      <path d="M33 20 C 38 11, 47 5, 60 4 C 57 7, 58 10, 60 12 C 56 13, 54 15, 54 18 C 51 16, 48 17, 46 20 C 45 17, 42 16, 39 18 C 38 16, 36 16, 33 20 Z" />
      <circle cx="29" cy="24" r="3.2" className="berry" />
      <circle cx="35" cy="25" r="3.2" className="berry" />
      <circle cx="32" cy="19.5" r="3" className="berry" />
    </svg>
  );
}

export function ShieldIcon() {
  return (
    <svg className="icon" viewBox="0 0 40 48" aria-hidden>
      <path d="M20 3 L36 9 V22 C36 33 29 41 20 45 C11 41 4 33 4 22 V9 Z" />
      <path d="M20 10 V38 M11 20 H29" className="thin" />
    </svg>
  );
}

export function DaggerIcon() {
  return (
    <svg className="icon" viewBox="0 0 24 64" aria-hidden>
      <path d="M12 2 L15 36 H9 Z" />
      <path d="M3 37 H21" />
      <path d="M12 38 V52" />
      <circle cx="12" cy="56" r="3.5" />
    </svg>
  );
}

export function Coin({ size = 1 }: { size?: number }) {
  return (
    <svg className="coin" viewBox="0 0 40 40" style={{ width: `${size}em`, height: `${size}em` }} aria-hidden>
      <circle cx="20" cy="20" r="17" />
      <circle cx="20" cy="20" r="12.5" className="inner" />
      <path d="M20 12 L22.4 17.6 L28.5 18 L23.8 21.9 L25.3 27.8 L20 24.6 L14.7 27.8 L16.2 21.9 L11.5 18 L17.6 17.6 Z" className="star" />
    </svg>
  );
}

export function Moon() {
  return (
    <svg className="moon" viewBox="0 0 200 200" aria-hidden>
      <defs>
        <radialGradient id="moonGlow" cx="50%" cy="50%" r="50%">
          <stop offset="55%" stopColor="rgba(220,226,240,0.25)" />
          <stop offset="100%" stopColor="rgba(220,226,240,0)" />
        </radialGradient>
        <mask id="crescent">
          <rect width="200" height="200" fill="black" />
          <circle cx="100" cy="100" r="46" fill="white" />
          <circle cx="122" cy="88" r="42" fill="black" />
        </mask>
      </defs>
      <circle cx="100" cy="100" r="96" fill="url(#moonGlow)" />
      <rect width="200" height="200" fill="#e8e4d8" mask="url(#crescent)" />
    </svg>
  );
}

/** A candle whose wax burns down as `left` (0..1) falls. */
export function Candle({ left = 1, height = 420 }: { left?: number; height?: number }) {
  const wax = Math.max(0.06, left) * height * 0.78;
  return (
    <div className="candle" style={{ height }}>
      <div className="flame-wrap" style={{ bottom: wax + 6 }}>
        <div className="glow" />
        <div className="flame" />
      </div>
      <div className="wick" style={{ bottom: wax }} />
      <div className="wax" style={{ height: wax }} />
      <div className="holder" />
    </div>
  );
}

export type PortraitMark = 'murdered' | 'banished' | 'left' | 'faithful' | 'traitor' | null;

export function Portrait({ p, w, mark, glow, dim, label = true, className = '' }: {
  p: PublicPlayer; w: number; mark?: PortraitMark; glow?: boolean; dim?: boolean; label?: boolean; className?: string;
}) {
  const out = p.fate !== 'playing';
  const m = mark === undefined ? autoMark(p) : mark;
  return (
    <figure className={`portrait ${out ? 'out' : ''} ${glow ? 'glow' : ''} ${dim ? 'dim' : ''} ${m ? `mark-${m}` : ''} ${className}`}
      style={{ '--w': `${w}px` } as CSSProperties}>
      <div className="frame">
        {p.photo ? <img src={p.photo} alt="" draggable={false} /> : <div className="monogram">{initials(p.name)}</div>}
        {m && <div className="stamp">{STAMP[m]}</div>}
      </div>
      {label && <figcaption>{p.name}</figcaption>}
    </figure>
  );
}

const STAMP: Record<Exclude<PortraitMark, null>, string> = {
  murdered: 'Murdered', banished: 'Banished', left: 'Left', faithful: 'Faithful', traitor: 'Traitor',
};

function autoMark(p: PublicPlayer): PortraitMark {
  if (p.fate === 'banished' && p.role) return p.role;
  if (p.fate === 'murdered') return 'murdered';
  if (p.fate === 'banished') return 'banished';
  if (p.role) return p.role;
  if (p.fate === 'left') return 'left';
  return null;
}

/** Lays portraits out in tidy rows that fill the box. Returns the portrait width. */
export function gridWidth(n: number, boxW: number, boxH: number, gap = 26): { w: number; cols: number } {
  let best = { w: 0, cols: 1 };
  for (let rows = 1; rows <= 4; rows++) {
    const cols = Math.ceil(n / rows);
    const byW = (boxW - gap * (cols - 1)) / cols;
    const byH = ((boxH - gap * (rows - 1)) / rows - 44) / 1.3; // 4:5 frame plus a name line
    const w = Math.min(byW, byH, 260);
    if (w > best.w) best = { w, cols };
  }
  return { w: Math.floor(best.w), cols: best.cols };
}

export function PortraitGrid({ players, boxW = 1700, boxH = 760, mark, highlight }: {
  players: PublicPlayer[]; boxW?: number; boxH?: number; mark?: (p: PublicPlayer) => PortraitMark | undefined; highlight?: string | null;
}) {
  const { w, cols } = gridWidth(players.length, boxW, boxH);
  return (
    <div className="pgrid" style={{ gridTemplateColumns: `repeat(${cols}, ${w}px)` }}>
      {players.map((p, i) => (
        <div key={p.id} className="pgrid-cell" style={{ animationDelay: `${i * 45}ms` }}>
          <Portrait p={p} w={w} mark={mark?.(p)} glow={highlight === p.id} />
        </div>
      ))}
    </div>
  );
}

/** A slate with a name written on it in chalk. */
export function Slate({ text, small }: { text: string; small?: boolean }) {
  const size = text.length > 12 ? 0.72 : text.length > 8 ? 0.86 : 1;
  return (
    <div className={`slate ${small ? 'small' : ''}`}>
      <div className="slate-face">
        <span style={{ '--fit': size } as CSSProperties}>{text}</span>
      </div>
    </div>
  );
}

/** Chalk tally marks: strokes in fives, struck through. */
export function TallyMarks({ n }: { n: number }) {
  const groups: number[] = [];
  for (let left = n; left > 0; left -= 5) groups.push(Math.min(5, left));
  return (
    <span className="tally-marks">
      {groups.map((g, gi) => (
        <svg key={gi} viewBox="0 0 62 44" width={62} height={44} aria-hidden>
          {Array.from({ length: Math.min(g, 4) }, (_, i) => (
            <path key={i} d={`M${8 + i * 12 + jit(gi * 7 + i)} 6 L${6 + i * 12 - jit(gi * 3 + i)} 38`} />
          ))}
          {g === 5 && <path d="M2 30 L58 12" />}
        </svg>
      ))}
    </span>
  );
}
const jit = (k: number) => ((k * 37) % 5) - 2;

export function TimerRing({ timer, left, size = 200 }: { timer: Timer | null; left: number | null; size?: number }) {
  if (!timer || left === null) return null;
  const r = 44;
  const c = 2 * Math.PI * r;
  const frac = timer.seconds ? left / timer.seconds : 0;
  return (
    <div className={`timer-ring ${left <= 10 ? 'urgent' : ''} ${left === 0 ? 'done' : ''}`} style={{ width: size, height: size }}>
      <svg viewBox="0 0 100 100">
        <circle cx="50" cy="50" r={r} className="track" />
        <circle cx="50" cy="50" r={r} className="bar" strokeDasharray={c} strokeDashoffset={c * (1 - frac)} />
      </svg>
      <span>{left === 0 ? 'Time' : clock(left)}</span>
    </div>
  );
}

/** n points spaced evenly along an ellipse (by distance, not angle), starting at the top. */
function seats(n: number, cx: number, cy: number, rx: number, ry: number): [number, number][] {
  const steps = 1440;
  const pts: [number, number][] = [];
  const len: number[] = [0];
  for (let i = 0; i <= steps; i++) {
    const a = (i / steps) * 2 * Math.PI - Math.PI / 2;
    pts.push([cx + rx * Math.cos(a), cy + ry * Math.sin(a)]);
    if (i) len.push(len[i - 1] + Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]));
  }
  const total = len[steps];
  const out: [number, number][] = [];
  let j = 0;
  for (let k = 0; k < n; k++) {
    const want = (k / n) * total;
    while (j < steps && len[j] < want) j++;
    out.push(pts[j]);
  }
  return out;
}

/** Players seated around an oval table, with whatever belongs in the middle. */
export function RoundTable({ players, children, highlight, dim }: {
  players: PublicPlayer[]; children?: ReactNode; highlight?: string | null; dim?: (p: PublicPlayer) => boolean;
}) {
  const n = players.length;
  const cx = 960; const cy = 600; const rx = 800; const ry = 350;
  const w = n > 16 ? 112 : n > 12 ? 128 : 146;
  return (
    <div className="rtable">
      <svg className="rtable-svg" viewBox="0 0 1920 1080" aria-hidden>
        <defs>
          <radialGradient id="wood" cx="50%" cy="40%" r="65%">
            <stop offset="0%" stopColor="#2a1a12" />
            <stop offset="70%" stopColor="#170e0a" />
            <stop offset="100%" stopColor="#0c0706" />
          </radialGradient>
          <radialGradient id="pool" cx="50%" cy="50%" r="50%">
            <stop offset="0%" stopColor="rgba(232,176,96,0.18)" />
            <stop offset="100%" stopColor="rgba(232,176,96,0)" />
          </radialGradient>
        </defs>
        <ellipse cx={cx} cy={cy + 24} rx={590} ry={236} fill="rgba(0,0,0,0.55)" />
        <ellipse cx={cx} cy={cy} rx={580} ry={226} fill="url(#wood)" />
        <ellipse cx={cx} cy={cy} rx={580} ry={226} className="rim" />
        <ellipse cx={cx} cy={cy} rx={556} ry={210} className="rim thin" />
        <ellipse cx={cx} cy={cy} rx={420} ry={150} fill="url(#pool)" />
      </svg>
      {seats(n, cx, cy, rx, ry).map(([x, y], i) => {
        const p = players[i];
        return (
          <div key={p.id} className="rtable-seat" style={{ left: x, top: y, zIndex: Math.round(y) }}>
            <Portrait p={p} w={w} glow={highlight === p.id} dim={dim?.(p)} />
          </div>
        );
      })}
      <div className="rtable-centre">{children}</div>
    </div>
  );
}
