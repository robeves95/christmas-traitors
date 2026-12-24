import { useEffect, useLayoutEffect, useRef, useState, type CSSProperties, type MutableRefObject, type ReactNode } from 'react';
import { ruleCards } from '../../../shared/rules.ts';
import type { DisplayState, PublicPlayer, SceneKey } from '../../../shared/types.ts';
import { useLiveState } from '../shared/live.ts';
import { useCountdown } from '../shared/time.ts';
import { dayLabel, listNames, numberWord, roman } from '../shared/words.ts';
import {
  Candle, Coin, DaggerIcon, Moon, Portrait, PortraitGrid, RoundTable, ShieldIcon, Slate, TallyMarks, TimerRing, Wordmark,
} from './parts.tsx';
import { BanquetArt, Castle, Cloak, CoinHoard, Divider, Frame, LanternArt, QuizArt, SnuffedArt } from './art.tsx';
import { Snow } from './Snow.tsx';
import { sound } from './sound.ts';

const W = 1920;
const H = 1080;
const params = new URLSearchParams(location.search);

function useStageScale() {
  const [s, setS] = useState(1);
  useLayoutEffect(() => {
    const fit = () => setS(Math.min(window.innerWidth / W, window.innerHeight / H));
    fit();
    window.addEventListener('resize', fit);
    return () => window.removeEventListener('resize', fit);
  }, []);
  return s;
}

export function Display() {
  const { state, online, offset } = useLiveState();
  const scale = useStageScale();
  const [started, setStarted] = useState(params.has('autostart'));

  useEffect(() => { document.title = state ? `${state.title} · TV` : 'The Traitors · TV'; }, [state?.title]);

  // A kiosk browser starts without a click: start the sound at once (kiosk flags usually allow it),
  // and resume it on the first touch or key press in case the browser held it back.
  useEffect(() => {
    if (params.has('autostart')) sound.start();
    const resume = () => { if (params.has('autostart')) sound.start(); };
    window.addEventListener('pointerdown', resume);
    window.addEventListener('keydown', resume);
    return () => { window.removeEventListener('pointerdown', resume); window.removeEventListener('keydown', resume); };
  }, []);

  const start = () => {
    setStarted(true);
    sound.start();
    document.documentElement.requestFullscreen?.().catch(() => undefined);
  };

  const mood = !state || !started || !state.ambience ? 'off'
    : state.phase === 'night' || (state.phase === 'selection' && state.step !== 'unmask') ? 'night'
      : state.phase === 'roundtable' || state.phase === 'endgame' || state.phase === 'finale' ? 'tension' : 'day';
  useEffect(() => { sound.setMood(mood); }, [mood]);

  // The theme plays at the title and over the closing credits.
  const themeNow = !!state && started && state.theme.on
    && ((state.phase === 'welcome' && state.step === 'title') || (state.phase === 'finale' && state.step === 'credits'));
  const track = state?.theme.track ?? null;
  useEffect(() => {
    if (themeNow) sound.theme(track); else sound.stopTheme();
  }, [themeNow, track]);

  return (
    <div className={`tv phase-${state?.phase ?? 'loading'} step-${state?.step ?? ''}`} onClick={started ? undefined : start}
      onKeyDown={started ? undefined : start} tabIndex={0}>
      <div className="stage" style={{ '--s': scale } as CSSProperties}>
        <div className="bg"><div className="glow" /><div className="grain" /><div className="vignette" /></div>
        {state?.snow && state.phase !== 'night' && <Snow />}
        {state ? <Screen state={state} offset={offset} /> : <div className="centre"><Wordmark size={1.2} /></div>}
        {state && state.gallery && <Gallery state={state} />}
        {state && <Host state={state} started={started} offset={offset} />}
        {state && <Cues state={state} offset={offset} started={started} />}
        {!started && (
          <div className="splash">
            <Wordmark size={1.1} subtitle={state?.subtitle || undefined} />
            <p>Click, or press OK, to begin</p>
          </div>
        )}
        {!online && <div className="offline" title="Reconnecting" />}
      </div>
    </div>
  );
}

// ---- chrome --------------------------------------------------------------------------------

function TopBar({ s, title }: { s: DisplayState; title?: ReactNode }) {
  return (
    <header className="topbar">
      <div className="tb-day">{s.phase === 'lobby' || s.phase === 'welcome' ? 'Christmas Night' : dayLabel(s.day, s.finalDay)}</div>
      <div className="tb-title">{title ?? <span className="tb-mark">The Traitors</span>}</div>
      <div className="tb-pot">
        <span className="tb-pot-label">Prize pot</span>
        <span className="tb-pot-value"><Coin size={0.8} /><Rolling value={s.pot} /></span>
      </div>
    </header>
  );
}

/** A number that counts up to its new value. */
function Rolling({ value }: { value: number }) {
  const [shown, setShown] = useState(value);
  useEffect(() => {
    if (shown === value) return;
    const from = shown;
    const t0 = performance.now();
    let raf = 0;
    const step = () => {
      const k = Math.min(1, (performance.now() - t0) / 1400);
      setShown(Math.round(from + (value - from) * (1 - (1 - k) ** 3)));
      if (k < 1) raf = requestAnimationFrame(step);
    };
    raf = requestAnimationFrame(step);
    return () => cancelAnimationFrame(raf);
  }, [value]);
  return <>{shown}</>;
}

function Label({ children }: { children: ReactNode }) {
  return <div className="label"><i />{children}<i /></div>;
}

// ---- screens -------------------------------------------------------------------------------

function Screen({ state: s, offset }: { state: DisplayState; offset: MutableRefObject<number> }) {
  const left = useCountdown(s.timer, offset);
  const key = `${s.phase}-${s.step}-${s.slide}-${s.mission?.question?.number ?? ''}-${s.table?.ballot ?? ''}`;
  let body: ReactNode;
  switch (s.phase) {
    case 'lobby': body = <Lobby s={s} />; break;
    case 'welcome': body = <Welcome s={s} />; break;
    case 'selection': body = <Selection s={s} left={left} />; break;
    case 'breakfast': body = <Breakfast s={s} />; break;
    case 'mission': body = <Mission s={s} left={left} />; break;
    case 'roundtable': body = <Table s={s} left={left} />; break;
    case 'night': body = <Night s={s} />; break;
    case 'endgame': body = <Endgame s={s} left={left} />; break;
    case 'finale': body = <Finale s={s} />; break;
  }
  const scene = sceneFor(s);
  const photo = scene && s.scenes[scene.key];
  return (
    <main className="screen" key={key}>
      {photo && <div className={`scene ${scene.tone} ${scene.dim ? 'dim' : ''} ${scene.hero ? 'hero' : ''} ${scene.deep ? 'deep' : ''}`} style={{ backgroundImage: `url("${photo}")` }} />}
      <div className="fit">{body}</div>
    </main>
  );
}

/** Which room of the house belongs behind this screen, if any. */
function sceneFor(s: DisplayState): { key: SceneKey; tone: 'night' | 'warm'; dim?: boolean; hero?: boolean; deep?: boolean } | null {
  switch (s.phase) {
    case 'lobby': return { key: 'front', tone: 'night', dim: s.players.length > 0 };
    case 'welcome': return s.step === 'title' ? { key: 'front', tone: 'night', hero: true } : null;
    case 'selection':
      if (s.step === 'unmask') return null;
      return s.step === 'meet' ? { key: 'den', tone: 'night', deep: true } : { key: 'garden', tone: 'night' };
    case 'breakfast': return { key: 'kitchen', tone: 'warm', dim: s.step === 'gather' };
    case 'mission': return ['intro', 'result', 'hunt', 'found'].includes(s.step) ? { key: 'games', tone: 'warm', dim: s.step !== 'intro' } : null;
    case 'roundtable': return ['gather', 'discuss', 'write'].includes(s.step) ? { key: 'lounge', tone: 'warm', dim: true } : null;
    case 'night': return s.step === 'traitors' ? { key: 'den', tone: 'night', deep: true } : { key: 'garden', tone: 'night' };
    case 'endgame': return s.step === 'ask' ? { key: 'lounge', tone: 'warm', dim: true } : null;
    case 'finale':
      if (s.step === 'credits') return { key: 'front', tone: 'night', dim: true };
      return s.step === 'result' && s.winner === 'faithful' ? { key: 'front', tone: 'night' } : null;
  }
  return null;
}

/** The drawn house, unless a photo of the house is already behind this screen. */
function Scenery({ s, tone, className }: { s: DisplayState; tone: 'night' | 'dawn' | 'dusk'; className: string }) {
  const scene = sceneFor(s);
  if (scene && s.scenes[scene.key]) return null;
  return <Castle tone={tone} className={className} />;
}

const playing = (s: DisplayState) => s.players.filter((p) => p.fate === 'playing');
const byId = (s: DisplayState, id: string | null | undefined) => s.players.find((p) => p.id === id);

function Lobby({ s }: { s: DisplayState }) {
  return (
    <div className="lobby">
      <Scenery s={s} tone="dusk" className={`scenery ${s.players.length ? 'faint' : ''}`} />
      <div className="lobby-head"><Wordmark size={s.players.length ? 0.9 : 1.35} subtitle={s.subtitle || undefined} /></div>
      {s.players.length > 0 && (
        <div className="lobby-players">
          <Label>{numberWord(s.players.length)} {s.players.length === 1 ? 'guest has' : 'guests have'} arrived at {s.venue || 'the castle'}</Label>
          <PortraitGrid players={s.players} boxW={1720} boxH={560} />
        </div>
      )}
    </div>
  );
}

function Welcome({ s }: { s: DisplayState }) {
  if (s.step === 'title') {
    return (
      <div className="centre welcome-title">
        <Scenery s={s} tone="night" className="scenery rise" />
        <Wordmark size={1.45} subtitle={s.subtitle || undefined} />
        {s.venue && <p className="venue">Live from {s.venue}</p>}
        <p className="whisper">Friends. Family. And Traitors.</p>
      </div>
    );
  }
  const cards = ruleCards({ traitors: s.traitorCount, coinName: s.coinName, days: s.days });
  const card = cards[s.slide];
  return (
    <>
      <TopBar s={s} />
      <div className="rule">
        <Frame />
        {card?.title === 'The Traitors' && <Cloak className="cloak-behind" />}
        <div className="rule-num">{roman(s.slide + 1)}</div>
        <h1>{card?.title}</h1>
        <Divider />
        <p>{card?.body}</p>
        <div className="dots">{cards.map((_, i) => <i key={i} className={i === s.slide ? 'on' : ''} />)}</div>
      </div>
    </>
  );
}

function Selection({ s, left }: { s: DisplayState; left: number | null }) {
  const big: Record<string, [string, string]> = {
    blindfolds: ['Blindfolds on', 'Every player. Sit still and say nothing. If you feel a hand on your shoulder, you are a Traitor. Audience: watch, and not a sound.'],
    tap: ['The Traitors are being chosen', 'Blindfolds stay on. Not a sound.'],
    meet: ['Traitors, lift your blindfolds', 'Look around the room. These are your fellow Traitors. Everyone else, blindfolds stay on.'],
    hide: ['Traitors, blindfolds back on', 'Quickly, and quietly.'],
    unmask: ['Blindfolds off', `${numberWord(s.traitorCount)} ${s.traitorCount === 1 ? 'Traitor walks' : 'Traitors walk'} among you. If nobody touched your shoulder, you are Faithful.`],
  };
  const [h, sub] = big[s.step] ?? ['', ''];
  return (
    <div className={`centre instruction ${s.step === 'unmask' ? 'unmask' : 'dark'}`}>
      {s.step !== 'unmask' && <Scenery s={s} tone="night" className="scenery faint" />}
      {s.step === 'meet' && <><Cloak className="cloak-side left" /><Cloak className="cloak-side right" /></>}
      {s.step === 'tap' && <Candle height={360} />}
      <Label>The Selection</Label>
      <h1>{h}</h1>
      {sub && <p>{sub}</p>}
      {s.step === 'meet' && <TimerRing timer={s.timer} left={left} size={170} />}
    </div>
  );
}

function Breakfast({ s }: { s: DisplayState }) {
  if (s.step === 'gather') {
    return (
      <>
        <TopBar s={s} />
        <Scenery s={s} tone="dawn" className="scenery faint" />
        <div className="breakfast">
          <Label>Breakfast</Label>
          <h1 className="title">Who made it through the night?</h1>
          <PortraitGrid players={playing(s)} boxW={1720} boxH={640} />
        </div>
      </>
    );
  }
  const dead = s.murdered.map((id) => byId(s, id)!).filter(Boolean);
  return (
    <>
      <TopBar s={s} />
      <div className="centre breakfast-reveal">
        {dead.length > 0 && <SnuffedArt />}
        <Label>Last night</Label>
        {dead.length ? (
          <>
            <div className="victims">{dead.map((p) => <Portrait key={p.id} p={p} w={dead.length > 1 ? 300 : 360} />)}</div>
            <h1>{listNames(dead.map((p) => p.name))} {dead.length > 1 ? 'were' : 'was'} murdered</h1>
            {s.foiled > 0 && <p className="note"><ShieldIcon /> A second victim was saved by the Shield.</p>}
            <p className="howto">Please leave the table and join the audience. Watch, but say nothing at the round table.</p>
          </>
        ) : (
          <>
            <ShieldIcon />
            <h1>Nobody was murdered</h1>
            <p className="note">The Traitors struck, but their victim held the Shield.</p>
          </>
        )}
      </div>
    </>
  );
}

function PrizeLine({ prize }: { prize: 'none' | 'shield' | 'dagger' }) {
  if (prize === 'none') return null;
  return (
    <div className="prize-line">
      {prize === 'shield' ? <ShieldIcon /> : <DaggerIcon />}
      <span>{prize === 'shield' ? 'The Shield: safe from murder for one night' : 'The Dagger: a double vote at the round table'}</span>
    </div>
  );
}

function Mission({ s, left }: { s: DisplayState; left: number | null }) {
  const m = s.mission;
  if (!m) return <TopBar s={s} />;
  const reward = m.kind === 'quiz' ? `${m.coins} ${s.coinName} for every right answer`
    : m.kind === 'memory' ? `${m.coins} ${m.coins === 1 ? s.coinName.replace(/s$/, '') : s.coinName} for every item remembered`
      : `${m.coins} ${s.coinName} if it is found in time`;

  let body: ReactNode;
  switch (s.step) {
    case 'intro':
      body = (
        <div className="centre mission-intro">
          {m.kind === 'quiz' ? <QuizArt /> : m.kind === 'memory' ? <BanquetArt /> : <LanternArt />}
          <Label>Today’s mission</Label>
          <h1 className="mission-name">{m.name}</h1>
          <p className="blurb">{m.blurb}</p>
          <div className="reward"><Coin size={0.9} /> {reward}</div>
          <PrizeLine prize={m.prize} />
        </div>
      );
      break;
    case 'question':
    case 'answer': {
      const q = m.question!;
      body = (
        <div className="quiz">
          <div className="quiz-head">
            <Label>Question {numberWord(q.number)} of {numberWord(q.of)}</Label>
            {s.step === 'question' && <TimerRing timer={s.timer} left={left} size={150} />}
          </div>
          {q.number === q.of && m.prize !== 'none' && (
            <div className="race">{m.prize === 'shield' ? <ShieldIcon /> : <DaggerIcon />}The last question is a race. First to shout the right answer wins the {m.prize === 'shield' ? 'Shield' : 'Dagger'}.</div>
          )}
          <h1 className="quiz-q">{q.q}</h1>
          <ol className={`quiz-options n${q.options.length}`}>
            {q.options.map((o, i) => (
              <li key={i} className={q.answer === null ? '' : i === q.answer ? 'correct' : 'wrong'}>
                <b>{'ABCD'[i]}</b><span>{o}</span>
              </li>
            ))}
          </ol>
          {q.right !== null && (
            <div className={`verdict ${q.right ? 'right' : 'wrong'}`}>
              {q.right ? <>Correct <em>+{m.coins}</em></> : 'Not this time'}
            </div>
          )}
          <div className="quiz-progress">{Array.from({ length: q.of }, (_, i) => (
            <i key={i} className={m.answers[i] === true ? 'right' : m.answers[i] === false ? 'wrong' : i === q.number - 1 ? 'now' : ''} />
          ))}</div>
        </div>
      );
      break;
    }
    case 'memorise':
    case 'recall':
    case 'score':
      body = (
        <div className="memory">
          <div className="memory-head">
            <div>
              <Label>{m.name}</Label>
              <h1 className="title">
                {s.step === 'memorise' ? 'Memorise the banquet' : s.step === 'recall' ? 'Write down everything you remember' : 'The banquet'}
              </h1>
              <p className="howto">
                {s.step === 'memorise' ? 'Watch closely. Don’t write anything yet.' : s.step === 'recall' ? 'Everyone writes their own list. No copying, no conferring.' : 'One coin for every item anyone remembered. Longest correct list wins the prize.'}
              </p>
            </div>
            {s.step !== 'score' && <TimerRing timer={s.timer} left={left} size={150} />}
            {s.step === 'score' && m.recalled !== null && <div className="recalled"><b>{m.recalled}</b> of {m.itemCount} remembered</div>}
          </div>
          <div className="banquet">
            {Array.from({ length: m.itemCount }, (_, i) => (
              <div key={i} className={`dish ${m.items ? 'up' : 'down'}`} style={{ animationDelay: `${i * 40}ms` }}>
                <span>{m.items?.[i] ?? ''}</span>
              </div>
            ))}
          </div>
        </div>
      );
      break;
    case 'hunt':
    case 'found': {
      const finder = byId(s, m.found);
      body = (
        <div className="hunt">
          {s.step === 'hunt' ? (
            <>
              <Candle left={left !== null && s.timer ? left / s.timer.seconds : 1} height={520} />
              <div className="hunt-text">
                <Label>{m.name}</Label>
                <h1>The search is on</h1>
                <p className="howto">Search the room. Shout when you find it.</p>
                <TimerRing timer={s.timer} left={left} size={190} />
              </div>
            </>
          ) : (
            <div className="centre">
              <Label>{m.name}</Label>
              {finder ? <><Portrait p={finder} w={300} /><h1>Found!</h1></> : <h1>It stays hidden</h1>}
            </div>
          )}
        </div>
      );
      break;
    }
    default:
      body = (
        <div className="centre mission-result">
          <Label>Mission complete</Label>
          <h1 className="mission-name">{m.name}</h1>
          <CoinHoard />
          <div className="earned"><span>+{m.earned}</span></div>
          <p className="pot-now">The pot now stands at <b>{s.pot}</b> {s.coinName}</p>
          {m.prizeWon && (
            <div className="claimed">
              {m.prize === 'shield' ? <ShieldIcon /> : <DaggerIcon />}
              <span>The {m.prize === 'shield' ? 'Shield' : 'Dagger'} has been claimed</span>
            </div>
          )}
        </div>
      );
  }
  return <><TopBar s={s} />{body}</>;
}

function Table({ s, left }: { s: DisplayState; left: number | null }) {
  const t = s.table;
  const seated = playing(s);
  if (!t) return <TopBar s={s} />;
  const cand = t.candidates;
  const heading = t.again ? 'Banish again' : s.finalDay ? 'The Final Round Table' : 'The Round Table';

  if (s.step === 'gather' || s.step === 'discuss' || s.step === 'write') {
    return (
      <>
        <TopBar s={s} />
        <RoundTable players={seated} dim={cand ? (p) => !cand.includes(p.id) : undefined}>
          <Label>{heading}</Label>
          {s.step === 'gather' && <><h1 className="rt-head">Take your seats</h1><p className="rt-howto">Sit where you see your face. Slates are shown in this order.</p></>}
          {s.step === 'discuss' && <><h1 className="rt-head small">Who do you trust?</h1><p className="rt-howto">Accuse, defend, question. The audience stays silent.</p><TimerRing timer={s.timer} left={left} size={160} /></>}
          {s.step === 'write' && (
            <>
              <h1 className="rt-head small">{t.ballot > 1 ? 'Revote: choose between them' : 'Write one name'}</h1>
              <p className="rt-howto">{t.ballot > 1 ? 'Those tied do not vote. Keep your slate hidden.' : 'Not your own. Keep your slate hidden until your name is called.'}</p>
              <TimerRing timer={s.timer} left={left} size={160} />
            </>
          )}
        </RoundTable>
      </>
    );
  }

  if (s.step === 'reveal') {
    const last = t.votes[t.votes.length - 1];
    const voter = byId(s, last?.voter);
    const target = byId(s, last?.target);
    const nextP = byId(s, t.next);
    const voters = seated.filter((p) => !cand || !cand.includes(p.id));
    return (
      <>
        <TopBar s={s} title={<span className="tb-mark">{heading}</span>} />
        <div className="reveal">
          <div className="reveal-main">
            {last && voter && target ? (
              <div className="vote-card" key={t.votes.length}>
                <div className="voter">
                  <Portrait p={voter} w={190} label={false} />
                  <div>
                    <div className="voter-name">{voter.name}</div>
                    <div className="votes-for">votes for{last.weight > 1 && <span className="dagger-note"><DaggerIcon /> with the Dagger: two votes</span>}</div>
                  </div>
                </div>
                <Slate text={target.name} />
              </div>
            ) : (
              <div className="reveal-wait">
                <Label>{t.ballot > 1 ? 'The revote' : 'The vote'}</Label>
                <h1>Reveal your slates</h1>
                <p className="howto">When your name is called, turn your slate round and say why.</p>
              </div>
            )}
            <div className="reveal-next">
              <span>{nextP ? <>Next: <b>{nextP.name}</b></> : 'Every slate is revealed'}</span>
              <span>{t.votes.length} of {voters.length}</span>
            </div>
          </div>
          <aside className="tally">
            <Label>The count</Label>
            {t.tally.map((row, i) => {
              const p = byId(s, row.id);
              return p ? (
                <div key={row.id} className={`tally-row ${i === 0 ? 'lead' : ''}`}>
                  <Portrait p={p} w={64} label={false} />
                  <span className="tally-name">{p.name}</span>
                  <span className="tally-count fig">{row.votes}</span>
                  <TallyMarks n={row.votes} />
                </div>
              ) : null;
            })}
          </aside>
        </div>
      </>
    );
  }

  if (s.step === 'tie' || s.step === 'lots') {
    const tied = (cand ?? t.tally.filter((r) => r.votes === t.tally[0]?.votes).map((r) => r.id)).map((id) => byId(s, id)!).filter(Boolean);
    return (
      <>
        <TopBar s={s} />
        <div className="centre tie">
          <Label>{s.step === 'tie' ? 'A tie' : 'Still a tie'}</Label>
          <div className="tied">{tied.map((p) => <Portrait key={p.id} p={p} w={tied.length > 3 ? 220 : 280} glow={t.banished === p.id} dim={!!t.banished && t.banished !== p.id} />)}</div>
          <h1>{s.step === 'tie' ? 'Those tied do not vote. Everyone else, choose between them.' : t.banished ? 'Fate has decided' : 'Fate will decide'}</h1>
        </div>
      </>
    );
  }

  const b = byId(s, t.banished);
  if (!b) return <TopBar s={s} />;
  if (s.step === 'banished') {
    return (
      <div className="centre banished">
        <Portrait p={{ ...b, fate: 'playing', role: null }} w={380} label={false} />
        <h1 className="name">{b.name}</h1>
        <p className="verdict-line">You have been banished.</p>
        <p className="ask">Please stand, and tell the round table who you are.</p>
      </div>
    );
  }
  return <RoleReveal p={b} role={t.role!} after={`${b.name}, please join the audience.`} />;
}

function RoleReveal({ p, role, line, after }: { p: PublicPlayer; role: 'faithful' | 'traitor'; line?: string; after?: string }) {
  return (
    <div className={`centre role-reveal ${role}`}>
      {role === 'traitor' && <Cloak className="cloak-behind" />}
      <Portrait p={{ ...p, fate: 'playing' }} w={300} mark={null} label={false} />
      <div className="who">{line ?? p.name}</div>
      <div className="iam">was</div>
      <h1 className="role-word">{role === 'traitor' ? 'A Traitor' : 'Faithful'}</h1>
      {after && <p className="howto after">{after}</p>}
    </div>
  );
}

function Night({ s }: { s: DisplayState }) {
  const text: Record<string, [string, string]> = {
    fall: ['Night falls', s.doubleMurder ? 'Blindfolds on, every player. Tonight, the Traitors will murder twice.' : 'Blindfolds on, every player. Audience, not a sound.'],
    traitors: ['Traitors, lift your blindfolds', s.doubleMurder
      ? 'Without a sound, point at two Faithful. Keep pointing until you all agree.'
      : 'Without a sound, point at the Faithful you want to murder. Keep pointing until you all agree.'],
    sleep: ['It is done', 'Traitors, blindfolds back on. Then everyone may take theirs off. Sleep well.'],
  };
  const [h, sub] = text[s.step] ?? ['', ''];
  return (
    <div className="night">
      <Moon />
      <Scenery s={s} tone="night" className="scenery" />
      <div className="mist" />
      {s.step === 'traitors' && <><Cloak className="cloak-side left" /><Cloak className="cloak-side right" /></>}
      <div className="centre instruction dark">
        <Label>{dayLabel(s.day, s.finalDay)} · Night</Label>
        <h1>{h}</h1>
        <p>{sub}</p>
      </div>
    </div>
  );
}

function Endgame({ s, left }: { s: DisplayState; left: number | null }) {
  const seated = playing(s);
  if (s.step === 'ask' || s.step === 'write') {
    return (
      <>
        <TopBar s={s} />
        <div className="centre endgame-ask">
          <Frame />
          <Label>The Endgame</Label>
          <div className="choice"><span>End the game</span><em>or</em><span>Banish again</span></div>
          <p>If you believe every Traitor is gone, end the game. If you fear one remains, banish again.</p>
          {s.step === 'write' && <p className="howto">Write <b>End</b> or <b>Banish</b> on your slate. Keep it hidden until your name is called.</p>}
          {s.step === 'write' ? <TimerRing timer={s.timer} left={left} size={170} /> : <p className="small">{seated.length > 1 ? (s.endgameRule === 'majority' ? 'To end the game, a majority of you must agree.' : 'To end the game, all of you must agree.') : ''}</p>}
        </div>
      </>
    );
  }
  if (s.step === 'reveal') {
    const choice = new Map(s.endVotes.map((v) => [v.voter, v.choice]));
    return (
      <>
        <TopBar s={s} />
        <div className="endgame-reveal">
          <Label>End, or banish?</Label>
          <p className="howto">When your name is called, turn your slate round.</p>
          <div className="end-grid">
            {seated.map((p) => (
              <div key={p.id} className={`end-cell ${s.endNext === p.id ? 'next' : ''}`}>
                <Portrait p={p} w={seated.length > 8 ? 170 : 220} glow={s.endNext === p.id} />
                {choice.has(p.id) && <Slate small text={choice.get(p.id) === 'end' ? 'End' : 'Banish'} />}
              </div>
            ))}
          </div>
        </div>
      </>
    );
  }
  return (
    <>
      <TopBar s={s} />
      <div className="centre endgame-decision">
        <Label>The decision</Label>
        <h1>{s.endDecision === 'end' ? 'The game is over' : 'You will banish again'}</h1>
        <p>{s.endDecision === 'end' ? 'Now we find out who you really are.' : 'Not everyone is convinced.'}</p>
      </div>
    </>
  );
}

function Finale({ s }: { s: DisplayState }) {
  if (s.step === 'reveal') {
    const finalists = s.revealed.length ? s.players.filter((p) => p.fate === 'playing') : playing(s);
    const latest = s.revealed[s.revealed.length - 1];
    const lp = byId(s, latest?.id);
    const roles = new Map(s.revealed.map((r) => [r.id, r.role]));
    return (
      <>
        <TopBar s={s} />
        <div className="finale-reveal">
          {lp && latest ? (
            <div className="finale-latest" key={latest.id}>
              <RoleReveal p={lp} role={latest.role} />
            </div>
          ) : (
            <div className="centre"><Label>The final reveal</Label><h1 className="title">Who are you, really?</h1><p className="howto">One at a time, stand when your name is called.</p></div>
          )}
          <div className="finale-row">
            {finalists.map((p) => <Portrait key={p.id} p={p} w={finalists.length > 8 ? 110 : 140} mark={roles.get(p.id) ?? null} glow={p.id === latest?.id} />)}
          </div>
        </div>
      </>
    );
  }
  if (s.step === 'result') {
    const winners = s.winners.map((id) => byId(s, id)!).filter(Boolean);
    const traitors = s.winner === 'traitors';
    return (
      <>
        <TopBar s={s} />
        <div className={`centre result ${traitors ? 'traitor' : 'faithful'}`}>
          {traitors ? <><Cloak className="cloak-side left" /><Cloak className="cloak-side right" /></> : <Scenery s={s} tone="dawn" className="scenery faint" />}
          <Label>{traitors ? 'Betrayal' : 'Justice'}</Label>
          <h1 className="win">{traitors ? 'The Traitors win' : 'The Faithful win'}</h1>
          <div className="winners">{winners.map((p) => <Portrait key={p.id} p={p} w={winners.length > 6 ? 150 : 200} mark={null} />)}</div>
          <p className="share">
            <Coin size={0.9} /> {s.pot} {s.coinName}
            {winners.length > 1 && <> · <b>{s.share}</b> each</>}
          </p>
        </div>
      </>
    );
  }
  return (
    <div className="credits">
      <Scenery s={s} tone="night" className="scenery faint" />
      <Wordmark size={0.7} subtitle={s.subtitle || undefined} />
      <PortraitGrid players={s.players} boxW={1760} boxH={720} />
      <p className="goodnight">Merry Christmas from {s.venue || 'the castle'}, and goodnight.</p>
    </div>
  );
}

function Gallery({ state: s }: { state: DisplayState }) {
  return (
    <div className="gallery">
      <Label>The players</Label>
      <PortraitGrid players={s.players} boxW={1760} boxH={820} />
    </div>
  );
}

// ---- the host and sound cues ---------------------------------------------------------------

/** Videos of the host, fetched once into memory so a big moment starts the instant it is cued. */
const held = new Map<string, string>();
function usePreload(urls: string[], started: boolean) {
  const list = urls.join('\n');
  useEffect(() => {
    if (!started || !urls.length) return;
    let cancelled = false;
    void (async () => {
      for (const u of urls) {
        if (cancelled) return;
        if (held.has(u)) continue;
        try {
          const r = await fetch(u);
          if (r.ok) held.set(u, URL.createObjectURL(await r.blob()));
        } catch { /* it will stream instead */ }
      }
    })();
    return () => { cancelled = true; };
  }, [list, started]);
}

/** Plays each new line once. A cue with no url silences the host. For the big moments the host appears on
 * screen (a cut-out rising from the corner, or a framed picture for an MP4); otherwise the portrait shows in
 * a gold cameo while the voice plays. */
function Host({ state, started, offset }: { state: DisplayState; started: boolean; offset: MutableRefObject<number> }) {
  const audio = useRef<HTMLAudioElement | null>(null);
  const video = useRef<HTMLVideoElement | null>(null);
  const lastId = useRef<number | null>(null);
  const run = useRef(0); // bumps on every stop, so stale callbacks do nothing
  const [speaking, setSpeaking] = useState(false);
  const [onScreen, setOnScreen] = useState(false);
  const [cutout, setCutout] = useState(true);
  const cue = state.host.enabled ? state.host.cue : null;
  usePreload(state.host.enabled ? state.host.preload ?? [] : [], started);

  const stop = () => {
    run.current++;
    const a = audio.current;
    if (a) { a.onended = null; a.onerror = null; a.pause(); }
    const v = video.current;
    if (v) { v.onended = null; v.onerror = null; v.pause(); }
    setSpeaking(false);
    setOnScreen(false);
    sound.setDuck(false);
  };

  useEffect(() => {
    if (!cue || cue.id === lastId.current) return;
    lastId.current = cue.id;
    stop();
    const age = Date.now() + offset.current - cue.at;
    if (!started || !cue.url || age > 30_000) return; // a reloaded TV must not repeat an old line
    const me = run.current;
    const done = () => { if (me === run.current) stop(); };
    const voice = () => {
      if (me !== run.current) return;
      setOnScreen(false);
      audio.current ??= new Audio();
      const a = audio.current;
      a.onended = done;
      a.onerror = done;
      a.src = cue.url;
      a.play().then(() => { if (me === run.current) { setSpeaking(true); sound.setDuck(true); } }).catch(done);
    };
    const v = video.current;
    if (cue.video && v) {
      const failed = () => { if (me !== run.current) return; v.onended = null; v.onerror = null; voice(); };
      v.onended = done;
      v.onerror = failed;
      v.src = held.get(cue.video) ?? cue.video;
      v.currentTime = 0;
      setCutout(/\.webm$/i.test(new URL(cue.video, location.href).pathname));
      v.play().then(() => { if (me === run.current) { setOnScreen(true); sound.setDuck(true); } }).catch(failed);
    } else voice();
  }, [cue?.id, started]);
  useEffect(() => { if (!state.host.enabled) stop(); }, [state.host.enabled]);
  useEffect(() => () => stop(), []);
  // While she is on screen the page draws in to the left, so she never stands in front of a name or a line.
  useEffect(() => {
    const stage = document.querySelector('.stage');
    stage?.classList.toggle('host-up', onScreen);
    return () => stage?.classList.remove('host-up');
  }, [onScreen]);

  if (!state.host.enabled) return null;
  return (
    <>
      <div className={`host ${speaking ? 'in' : ''} ${state.host.image ? '' : 'voice-only'}`} aria-hidden>
        {state.host.image && <div className="host-cameo"><img src={state.host.image} alt="" /></div>}
        <div className="host-wave"><i /><i /><i /><i /><i /></div>
      </div>
      <div className={`host-video ${cutout ? 'cutout' : 'framed'} ${onScreen ? 'in' : ''}`} aria-hidden>
        <video ref={video} playsInline preload="auto" />
      </div>
    </>
  );
}

/** Stings for the big moments, and ticks for the end of a timer. */
function Cues({ state: s, offset, started }: { state: DisplayState; offset: MutableRefObject<number>; started: boolean }) {
  const left = useCountdown(s.timer, offset);
  const prev = useRef('');
  useEffect(() => {
    const key = `${s.phase}.${s.step}.${s.revealed.length}.${s.table?.votes.length ?? 0}`;
    if (!started || key === prev.current) { prev.current = key; return; }
    const was = prev.current;
    prev.current = key;
    if (s.phase === 'roundtable' && s.step === 'role') (s.table?.role === 'traitor' ? sound.boom() : sound.chord());
    else if (s.phase === 'roundtable' && s.step === 'banished') sound.toll(0.8);
    else if (s.phase === 'roundtable' && s.step === 'reveal' && !was.startsWith('roundtable.reveal.')) sound.toll(1.2);
    else if (s.phase === 'roundtable' && s.step === 'reveal' && (s.table?.votes.length ?? 0) > 0) sound.tick(true);
    else if (s.phase === 'breakfast' && s.step === 'reveal') sound.toll(0.7);
    else if (s.phase === 'finale' && s.step === 'reveal' && s.revealed.length) {
      (s.revealed[s.revealed.length - 1].role === 'traitor' ? sound.boom() : sound.chord());
    } else if (s.phase === 'finale' && s.step === 'result') (s.winner === 'traitors' ? sound.boom() : sound.chord());
    else if (s.phase === 'night' && s.step === 'fall') sound.toll(0.6);
  }, [s.phase, s.step, s.revealed.length, s.table?.votes.length, started]);

  const lastTick = useRef<number | null>(null);
  useEffect(() => {
    if (!started || left === null || left === lastTick.current) return;
    lastTick.current = left;
    if (left > 0 && left <= 10) sound.tick();
    if (left === 0 && s.timer && s.timer.endsAt > Date.now() + offset.current - 1500) sound.tick(true);
  }, [left, started]);
  return null;
}
