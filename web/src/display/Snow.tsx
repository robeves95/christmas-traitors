import { useMemo } from 'react';

/** A faint snowfall drifting past the window. */
export function Snow() {
  const flakes = useMemo(() => Array.from({ length: 60 }, (_, i) => {
    const r = (n: number) => ((Math.sin(i * 12.9898 + n * 78.233) * 43758.5453) % 1 + 1) % 1;
    return {
      left: r(1) * 100,
      size: 2 + r(2) * 4,
      duration: 14 + r(3) * 18,
      delay: -r(4) * 30,
      drift: (r(5) - 0.5) * 120,
      opacity: 0.12 + r(6) * 0.3,
    };
  }), []);
  return (
    <div className="snow" aria-hidden>
      {flakes.map((f, i) => (
        <i key={i} style={{
          left: `${f.left}%`, width: f.size, height: f.size, opacity: f.opacity,
          animationDuration: `${f.duration}s`, animationDelay: `${f.delay}s`,
          ['--drift' as string]: `${f.drift}px`,
        }} />
      ))}
    </div>
  );
}
