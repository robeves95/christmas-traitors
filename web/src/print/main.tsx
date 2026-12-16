// Printable kit for the night: Shield and Dagger tokens, place cards in seat order, and a pocket guide.
import { useEffect, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { ruleCards } from '../../../shared/rules.ts';
import type { DisplayState } from '../../../shared/types.ts';
import '../shared/fonts.ts';
import '../shared/base.css';
import { roman } from '../shared/words.ts';
import { Divider } from '../display/art.tsx';
import { DaggerIcon, Holly, ShieldIcon } from '../display/parts.tsx';
import './print.css';

function Print() {
  const [s, setS] = useState<DisplayState | null>(null);
  useEffect(() => { fetch('/api/public/state').then((r) => r.json()).then(setS).catch(() => undefined); }, []);
  if (!s) return <p className="loading">Loading…</p>;
  const players = [...s.players].sort((a, b) => a.seat - b.seat);
  const rules = ruleCards({ traitors: s.traitorCount, coinName: s.coinName, days: s.days });
  const tents: (typeof players)[] = [];
  for (let i = 0; i < players.length; i += 3) tents.push(players.slice(i, i + 3));

  return (
    <>
      <div className="toolbar no-print">
        <h1>Print the kit</h1>
        <p>Use A4, portrait, at 100% scale with background graphics on. Cut along the dotted lines.
          The place cards follow the seat order on the Players tab, which is also the order slates are shown.
          The last page holds two pocket guides: print it as many times as you need, one guide for every two players.</p>
        <button onClick={() => window.print()}>Print</button>
      </div>

      <section className="sheet tokens">
        <Token kind="shield" note="The mission prize." />
        <Token kind="shield" note="Hide this one for the Hidden Shield." />
        <Token kind="dagger" note="The mission prize." />
        <Token kind="dagger" note="A spare." />
      </section>

      {tents.map((group, gi) => (
        <section className="sheet tents" key={gi}>
          {group.map((p) => (
            <div className="tent" key={p.id}>
              <div className="half back"><Name name={p.name} seat={p.seat} venue={s.venue} /></div>
              <div className="fold" />
              <div className="half"><Name name={p.name} seat={p.seat} venue={s.venue} /></div>
            </div>
          ))}
        </section>
      ))}

      <section className="sheet guides">
        {[0, 1].map((k) => (
          <div className="guide" key={k}>
            <header>
              <div className="g-the">the</div>
              <div className="g-main">Traitors</div>
              <div className="g-sub"><Holly /> How to play <Holly flip /></div>
              {s.venue && <div className="g-venue">{s.venue}</div>}
            </header>
            <ol className="g-rules">
              {rules.map((r, i) => <li key={i}><b>{r.title}.</b> {r.body}</li>)}
            </ol>
            <Divider />
            <div className="g-tips">
              <div>
                <h3>If you are Faithful</h3>
                <ul>
                  <li>Watch who votes with whom, and who changes their mind.</li>
                  <li>Ask people to explain their vote. Listen for the vague answers.</li>
                  <li>At the Final, only write End if you are sure.</li>
                </ul>
              </div>
              <div>
                <h3>If you are a Traitor</h3>
                <ul>
                  <li>At night, point quickly and agree without a sound.</li>
                  <li>Don’t always vote with the other Traitors. Sometimes, vote one out.</li>
                  <li>At the Final, write End, and talk the others into it.</li>
                </ul>
              </div>
            </div>
          </div>
        ))}
      </section>
    </>
  );
}

function Token({ kind, note }: { kind: 'shield' | 'dagger'; note?: string }) {
  return (
    <div className={`token ${kind}`}>
      <div className="t-icon">{kind === 'shield' ? <ShieldIcon /> : <DaggerIcon />}</div>
      <div className="t-name">The {kind === 'shield' ? 'Shield' : 'Dagger'}</div>
      <p>{kind === 'shield'
        ? 'Whoever holds the Shield cannot be murdered tonight. Keep it secret, or don’t. It lasts one night: hand it back at breakfast.'
        : 'Whoever holds the Dagger has two votes at the next round table. Then it is spent: hand it back.'}</p>
      {note && <p className="t-note">{note}</p>}
    </div>
  );
}

function Name({ name, seat, venue }: { name: string; seat: number; venue: string }) {
  return (
    <div className="name">
      <div className="n-seat">Seat {roman(seat)}</div>
      <div className="n-name">{name}</div>
      <div className="n-mark">The Traitors{venue ? ` · ${venue}` : ''}</div>
    </div>
  );
}

createRoot(document.getElementById('root')!).render(<Print />);
