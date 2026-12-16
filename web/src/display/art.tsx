// Scenery and illustrations for the TV, drawn as SVG so they stay sharp on any screen.
// Silhouettes are near-black against the glow; line drawings share the gold of the icons.
import type { CSSProperties } from 'react';

// ---- the castle: Fordyce Castle, the house where the game is played -----------------------

type Pt = [number, number];
const path = (pts: Pt[]) => `M${pts.map(([x, y]) => `${x} ${y}`).join(' L')} Z`;

/** A pine tree: tiers of branches narrowing to the tip. */
function pine(x: number, base: number, h: number, w: number): string {
  const tiers = 5;
  let d = `M${x - 2} ${base} L${x - 2} ${base - h * 0.12} L${x + 2} ${base - h * 0.12} L${x + 2} ${base} Z `;
  for (let i = 0; i < tiers; i++) {
    const y0 = base - h * 0.1 - (h * 0.9 * i) / tiers;
    const half = (w / 2) * (1 - i / (tiers + 0.5));
    const y1 = y0 - h * 0.34;
    d += `M${x - half} ${y0} Q${x - half * 0.4} ${y0 - 6} ${x} ${y1} Q${x + half * 0.4} ${y0 - 6} ${x + half} ${y0} Z `;
  }
  return d;
}

/** A bare winter tree: a trunk that forks and forks again. The same seed always draws the same tree. */
function bareTree(x: number, base: number, h: number, seed: number): { d: string; w: number }[] {
  let r = seed;
  const rand = () => { r = (r * 16807) % 2147483647; return r / 2147483647; };
  const layers: string[] = ['', '', '', '', '', ''];
  const grow = (x0: number, y0: number, len: number, ang: number, depth: number) => {
    const x1 = x0 + Math.sin(ang) * len;
    const y1 = y0 - Math.cos(ang) * len;
    layers[Math.min(depth, 5)] += `M${x0.toFixed(1)} ${y0.toFixed(1)} L${x1.toFixed(1)} ${y1.toFixed(1)} `;
    if (depth >= 5) return;
    const forks = depth < 2 ? 2 : 2 + (rand() > 0.6 ? 1 : 0);
    for (let i = 0; i < forks; i++) {
      const spread = 0.35 + rand() * 0.35;
      const a = ang + (i - (forks - 1) / 2) * spread + (rand() - 0.5) * 0.2;
      grow(x1, y1, len * (0.66 + rand() * 0.12), a, depth + 1);
    }
  };
  grow(x, base, h * 0.34, (rand() - 0.5) * 0.08, 0);
  return layers.map((d, i) => ({ d, w: [7, 4.5, 3, 1.8, 1.1, 0.7][i] * (h / 260) }));
}

// Lit windows of the house: x, y, w, h, and how many panes across.
const WINDOWS: [number, number, number, number, number][] = [
  [992, 214, 76, 34, 4], [992, 276, 76, 34, 4], // the tall front gable, up and down
  [1150, 214, 26, 30, 2], [1200, 214, 22, 30, 1], [1262, 212, 40, 30, 3], // the first floor
  [1150, 284, 40, 32, 2], [1262, 284, 40, 32, 3], // the ground floor
  [1278, 178, 16, 18, 1], // the little gable
];

/** Fordyce Castle by night: the house with its tall gable, garage, gate and bare trees, lights in the windows. */
export function Castle({ tone = 'night', className = '', style }: { tone?: 'night' | 'dawn' | 'dusk'; className?: string; style?: CSSProperties }) {
  const base = 330;
  const house = [
    // the main house behind: a hipped roof with a chimney
    path([[1100, base], [1100, 200], [1086, 200], [1140, 128], [1300, 128], [1354, 200], [1340, 200], [1340, base]]),
    path([[1286, 140], [1286, 96], [1306, 96], [1306, 140]]),
    // the little gable on the right, with its dormer window
    path([[1246, 206], [1286, 160], [1326, 206]]),
    // the tall front gable, its roof sweeping down low on the left
    path([[960, base], [960, 222], [928, 222], [1030, 84], [1128, 200], [1110, 200], [1110, base]]),
    // the porch roof across the front
    path([[1136, 266], [1150, 250], [1316, 250], [1330, 266]]),
    // the double garage with its hipped roof
    path([[718, base], [718, 270], [708, 270], [744, 214], [876, 214], [912, 270], [902, 270], [902, base]]),
    // the iron gate between garage and house, arched on top
    `M906 ${base} L906 282 Q933 268 960 282 L960 ${base} Z`,
  ].join(' ');
  // Half-timbering on the tall gable: picked out faintly by the light from the windows.
  const timber = [
    'M960 252 H1110', 'M960 266 H1110', 'M985 200 V330', 'M1076 200 V330', 'M1030 92 V200', 'M960 200 H1110',
    'M1100 248 H1340', 'M1136 200 V250', 'M1236 200 V250',
  ].join(' ');
  const lights = Array.from({ length: 16 }, (_, i) => 716 + i * 12.4);
  const pines = [
    pine(140, 372, 150, 70), pine(196, 382, 190, 84), pine(262, 376, 120, 56),
    pine(1640, 374, 170, 76), pine(1712, 380, 200, 88), pine(1790, 384, 130, 60),
  ].join(' ');
  const trees = [...bareTree(560, 352, 300, 7), ...bareTree(1036, 340, 150, 21), ...bareTree(1480, 356, 240, 13)];
  return (
    <svg className={`castle ${tone} ${className}`} style={style} viewBox="0 0 1920 420" preserveAspectRatio="xMidYMax slice" aria-hidden>
      <defs>
        <linearGradient id={`sky-${tone}`} x1="0" y1="0" x2="0" y2="1">
          {tone === 'dawn' ? (
            <><stop offset="0" stopColor="#2a1c22" stopOpacity="0" /><stop offset=".55" stopColor="#6b3b2a" stopOpacity=".35" /><stop offset="1" stopColor="#d08a4a" stopOpacity=".45" /></>
          ) : tone === 'dusk' ? (
            <><stop offset="0" stopColor="#150d0c" stopOpacity="0" /><stop offset="1" stopColor="#4a2a18" stopOpacity=".5" /></>
          ) : (
            <><stop offset="0" stopColor="#0b1020" stopOpacity="0" /><stop offset="1" stopColor="#1c2742" stopOpacity=".6" /></>
          )}
        </linearGradient>
        <radialGradient id="window-glow">
          <stop offset="0" stopColor="#ffcf7a" stopOpacity=".5" />
          <stop offset="1" stopColor="#ffcf7a" stopOpacity="0" />
        </radialGradient>
      </defs>
      <rect x="0" y="0" width="1920" height="420" fill={`url(#sky-${tone})`} />
      <path className="hill far" d="M0 330 C220 300 420 310 620 322 C800 334 980 326 1180 324 C1400 322 1600 316 1920 306 L1920 420 L0 420 Z" />
      <g transform="translate(1030 330) scale(1.1) translate(-1030 -330)">
        <path className="body" d={house} />
        <path className="rim" d={house} />
        <path className="timber" d={timber} />
        <g className="windows">
          {WINDOWS.map(([x, y, w, h, panes], i) => (
            <g key={i} className={i % 3 === 1 ? 'flicker' : ''} style={{ animationDelay: `${(i * 0.73) % 3}s` }}>
              <ellipse cx={x + w / 2} cy={y + h / 2} rx={w * 0.9} ry={h * 1.1} fill="url(#window-glow)" />
              <rect x={x} y={y} width={w} height={h} className="pane" />
              <path className="bars" d={`${Array.from({ length: panes - 1 }, (_, k) => `M${x + ((k + 1) * w) / panes} ${y} V${y + h}`).join(' ')} M${x} ${y + h * 0.36} H${x + w}`} />
            </g>
          ))}
          {/* the front door, its glass lit, and the lamps by the garage and the gate */}
          <rect x="1212" y="282" width="18" height="48" className="door" />
          <rect x="1216" y="288" width="10" height="16" className="pane" />
          <circle cx="1221" cy="296" r="22" fill="url(#window-glow)" />
          {[[712, 292], [900, 292], [966, 280]].map(([x, y], i) => (
            <g key={i}><circle cx={x} cy={y} r="16" fill="url(#window-glow)" /><circle cx={x} cy={y} r="2.6" className="pane" /></g>
          ))}
        </g>
        {/* fairy lights along the garage eaves */}
        <g className="fairy">
          {lights.map((x, i) => <circle key={i} cx={x} cy={271 + Math.sin(i * 1.3) * 1.5} r="1.9" className={`l${i % 3}`} style={{ animationDelay: `${(i * 0.37) % 2}s` }} />)}
        </g>
      </g>
      <path className="hill near" d="M0 362 C180 346 360 352 560 348 C760 344 880 338 1040 340 C1240 344 1420 352 1640 348 C1760 346 1840 342 1920 346 L1920 420 L0 420 Z" />
      <g className="bare">{trees.map((t, i) => <path key={i} d={t.d} style={{ strokeWidth: t.w }} />)}</g>
      <path className="trees" d={pines} />
      <path className="drift" d="M0 392 C240 380 520 396 820 388 C1120 380 1420 394 1920 384 L1920 420 L0 420 Z" />
    </svg>
  );
}

// ---- the Traitor -----------------------------------------------------------------------------

/** A hooded figure in a long cloak: the face is never seen. */
export function Cloak({ className = '', style }: { className?: string; style?: CSSProperties }) {
  return (
    <svg className={`cloak ${className}`} style={style} viewBox="0 0 400 600" aria-hidden>
      <defs>
        <linearGradient id="cloak-rim" x1="0" y1="0" x2="1" y2="0">
          <stop offset="0" stopColor="#a3191c" stopOpacity=".9" />
          <stop offset=".25" stopColor="#a3191c" stopOpacity="0" />
          <stop offset=".75" stopColor="#c9a76a" stopOpacity="0" />
          <stop offset="1" stopColor="#c9a76a" stopOpacity=".55" />
        </linearGradient>
        <linearGradient id="cloak-fill" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#1a1012" />
          <stop offset="1" stopColor="#050304" />
        </linearGradient>
      </defs>
      <path className="robe" fill="url(#cloak-fill)" stroke="url(#cloak-rim)" strokeWidth="3"
        d="M200 36 C146 36 112 88 108 150 C105 192 96 216 76 242 C54 272 44 322 40 384 L24 600 L376 600 L360 384 C356 322 346 272 324 242 C304 216 295 192 292 150 C288 88 254 36 200 36 Z" />
      <path className="face" d="M200 92 C166 92 148 128 148 168 C148 206 170 234 200 236 C230 234 252 206 252 168 C252 128 234 92 200 92 Z" />
      <path className="fold" d="M200 236 C196 330 188 450 178 600 M150 252 C134 340 116 450 96 600 M252 252 C268 340 286 450 304 600 M118 196 C140 220 170 236 200 240 C230 236 260 220 282 196" />
      <path className="clasp" d="M188 250 L200 238 L212 250 L200 262 Z" />
    </svg>
  );
}

// ---- mission drawings --------------------------------------------------------------------------

/** An open book with a quill: the quiz. */
export function QuizArt() {
  return (
    <svg className="art line" viewBox="0 0 320 200" width="272" height="170" aria-hidden>
      <path d="M160 52 C130 36 80 34 30 44 V170 C80 160 130 162 160 178 C190 162 240 160 290 170 V44 C240 34 190 36 160 52 Z" />
      <path d="M160 52 V178" />
      <path className="thin" d="M48 70 C80 64 116 64 144 74 M48 90 C80 84 116 84 144 94 M48 110 C80 104 116 104 144 114 M48 130 C80 124 104 124 120 130" />
      <path className="thin" d="M176 74 C204 64 240 64 272 70 M176 94 C204 84 240 84 272 90 M200 114 C224 106 250 106 272 110" />
      <path d="M298 8 C262 24 232 58 214 104 C236 84 260 62 274 40 C268 66 250 92 222 112 L208 150" />
      <path className="thin" d="M214 104 C246 70 272 40 298 8" />
    </svg>
  );
}

/** A candelabrum between two goblets and a covered dish: the banquet. */
export function BanquetArt() {
  return (
    <svg className="art line" viewBox="0 0 360 220" width="278" height="170" aria-hidden>
      <path d="M180 200 V120 M150 200 H210 M180 120 C150 120 132 104 132 80 M180 120 C210 120 228 104 228 80 M180 120 V70" />
      <path d="M124 80 H140 V62 H124 Z M172 70 H188 V50 H172 Z M220 80 H236 V62 H220 Z" />
      <path className="flame" d="M132 58 C128 50 132 44 132 40 C136 46 138 52 132 58 Z M180 46 C176 38 180 30 180 26 C184 34 186 40 180 46 Z M228 58 C224 50 228 44 228 40 C232 46 234 52 228 58 Z" />
      <path d="M40 140 C40 160 56 170 70 170 C84 170 100 160 100 140 Z M70 170 V196 M54 200 H86" />
      <path d="M260 140 C260 160 276 170 290 170 C304 170 320 160 320 140 Z M290 170 V196 M274 200 H306" />
      <path className="thin" d="M10 204 H350" />
    </svg>
  );
}

/** A lantern on a ring, lit: the hunt. */
export function LanternArt() {
  return (
    <svg className="art line" viewBox="0 0 160 240" width="113" height="170" aria-hidden>
      <circle cx="80" cy="16" r="10" />
      <path d="M58 46 L80 26 L102 46 Z M52 46 H108 V58 H52 Z" />
      <path d="M58 58 L50 178 H110 L102 58 M80 58 V178 M54 118 H106" className="thin" />
      <path d="M50 178 L44 198 H116 L110 178" />
      <path className="flame" d="M80 146 C70 132 78 118 80 104 C84 118 92 132 80 146 Z" />
      <circle className="halo" cx="80" cy="126" r="54" />
    </svg>
  );
}

/** Snuffed: a candle whose flame is out, smoke curling up. */
export function SnuffedArt() {
  return (
    <svg className="art line snuffed" viewBox="0 0 120 220" width="76" height="140" aria-hidden>
      <path className="smoke thin" d="M60 92 C48 78 72 66 60 50 C50 38 70 26 62 8" />
      <path d="M60 96 V108" />
      <path d="M44 108 H76 V196 H44 Z" />
      <path className="thin" d="M44 128 C52 132 56 124 62 132 C66 136 72 128 76 132" />
      <path d="M26 196 H94 L88 208 H32 Z" />
    </svg>
  );
}

/** A heap of gold coins. */
export function CoinHoard({ className = '' }: { className?: string }) {
  const coins: [number, number, number][] = [];
  const stacks: [number, number][] = [[70, 4], [120, 7], [170, 5], [220, 9], [270, 6], [320, 3]];
  for (const [x, n] of stacks) for (let i = 0; i < n; i++) coins.push([x, 160 - i * 12, 0]);
  const loose: [number, number, number][] = [[40, 172, -10], [150, 176, 8], [250, 176, -6], [350, 172, 12], [195, 182, 0]];
  return (
    <svg className={`hoard ${className}`} viewBox="0 0 390 200" aria-hidden>
      <defs>
        <linearGradient id="coin-side" x1="0" y1="0" x2="1" y2="0">
          <stop offset="0" stopColor="#7a5a24" /><stop offset=".5" stopColor="#e6c27a" /><stop offset="1" stopColor="#6a4c1c" />
        </linearGradient>
        <radialGradient id="coin-face" cx=".4" cy=".35" r=".8">
          <stop offset="0" stopColor="#ffe9b0" /><stop offset=".6" stopColor="#d4a751" /><stop offset="1" stopColor="#8a6428" />
        </radialGradient>
      </defs>
      {[...coins, ...loose].map(([x, y, r], i) => (
        <g key={i} transform={`translate(${x} ${y}) rotate(${r})`}>
          <rect x="-26" y="0" width="52" height="8" fill="url(#coin-side)" />
          <ellipse cx="0" cy="8" rx="26" ry="7" fill="#5a3f14" />
          <ellipse cx="0" cy="0" rx="26" ry="7" fill="url(#coin-face)" stroke="#8a6428" strokeWidth=".8" />
          <ellipse cx="0" cy="0" rx="18" ry="4.6" fill="none" stroke="#9a7430" strokeWidth=".8" opacity=".7" />
        </g>
      ))}
    </svg>
  );
}

// ---- ornament ----------------------------------------------------------------------------------

/** A scrolling flourish for the corner of a frame; rotate it for the other corners. */
export function Flourish({ className = '' }: { className?: string }) {
  return (
    <svg className={`flourish ${className}`} viewBox="0 0 120 120" aria-hidden>
      <path d="M4 116 V40 C4 18 18 4 40 4 H116" />
      <path className="thin" d="M14 116 V46 C14 26 26 14 46 14 H116" />
      <path d="M40 4 C40 24 28 34 14 34 C24 40 30 30 32 22 C36 34 46 34 50 26" />
      <circle cx="4" cy="4" r="3" />
      <path className="thin" d="M70 14 C74 22 82 24 88 18 M14 70 C22 74 24 82 18 88" />
    </svg>
  );
}

/** Four flourishes, one in each corner of the parent (which must be position: relative). */
export function Frame() {
  return (
    <div className="ornate" aria-hidden>
      <Flourish className="tl" /><Flourish className="tr" /><Flourish className="bl" /><Flourish className="br" />
    </div>
  );
}

/** A divider: two rules meeting at a holly-like diamond. */
export function Divider() {
  return (
    <svg className="divider" viewBox="0 0 400 24" aria-hidden>
      <path className="thin" d="M0 12 H170 M230 12 H400" />
      <path d="M180 12 L200 2 L220 12 L200 22 Z" />
      <circle cx="200" cy="12" r="3.5" className="berry" />
      <path className="thin" d="M150 12 C158 6 166 6 172 12 M228 12 C234 6 242 6 250 12" />
    </svg>
  );
}
