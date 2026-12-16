import { createContext, useCallback, useContext, useEffect, useRef, useState, type ReactNode } from 'react';
import type { AdminState } from '../../../shared/types.ts';
import { api, ApiError, setUnauthorizedHandler, token } from '../shared/api.ts';
import { Game } from './Game.tsx';
import { HostTab } from './Host.tsx';
import { Missions } from './Missions.tsx';
import { Plan } from './Plan.tsx';
import { Players } from './Players.tsx';
import { phaseText } from './ui.tsx';

interface Ctx {
  s: AdminState;
  /** Calls an admin endpoint that answers with the new state. Errors become a toast. */
  act: (method: string, path: string, body?: unknown) => Promise<boolean>;
  toast: (msg: string) => void;
  refresh: () => void;
}
const GameCtx = createContext<Ctx | null>(null);
export const useGame = () => useContext(GameCtx)!;

const TABS = ['Game', 'Players', 'Plan', 'Missions', 'Host'] as const;
type Tab = (typeof TABS)[number];

export function App() {
  const [authed, setAuthed] = useState(!!token.get());
  useEffect(() => setUnauthorizedHandler(() => setAuthed(false)), []);
  return authed ? <Main /> : <Login onIn={() => setAuthed(true)} />;
}

function Login({ onIn }: { onIn: () => void }) {
  const [pw, setPw] = useState('');
  const [err, setErr] = useState('');
  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      const r = await api<{ token: string }>('POST', '/auth/login', { password: pw });
      token.set(r.token);
      onIn();
    } catch (x) {
      setErr((x as Error).message);
    }
  };
  return (
    <form className="login" onSubmit={submit}>
      <div className="login-the"><i />the<i /></div>
      <h1>Traitors</h1>
      <p>Facilitator</p>
      <input type="password" placeholder="Password" value={pw} onChange={(e) => setPw(e.target.value)} autoFocus />
      <button className="btn primary">Enter the castle</button>
      {err && <div className="err">{err}</div>}
    </form>
  );
}

function Main() {
  const [s, setS] = useState<AdminState | null>(null);
  const [tab, setTab] = useState<Tab>(() => (localStorage.getItem('tr.tab') as Tab) || 'Game');
  const [msg, setMsg] = useState<string | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);

  const toast = useCallback((m: string) => {
    setMsg(m);
    clearTimeout(timer.current);
    timer.current = setTimeout(() => setMsg(null), 4000);
  }, []);
  const refresh = useCallback(() => { api<AdminState>('GET', '/admin/state').then(setS).catch(() => undefined); }, []);
  const act = useCallback(async (method: string, path: string, body?: unknown) => {
    try {
      const r = await api<AdminState>(method, `/admin${path}`, body);
      if (r && 'game' in r) setS(r);
      return true;
    } catch (e) {
      if (!(e instanceof ApiError && e.status === 401)) toast((e as Error).message);
      return false;
    }
  }, [toast]);

  // Stay in step with every change (another phone, a finished timer): refetch whenever the TV's stream moves.
  useEffect(() => {
    refresh();
    const es = new EventSource('/api/public/stream');
    es.addEventListener('state', () => refresh());
    const poll = setInterval(refresh, 15000);
    return () => { es.close(); clearInterval(poll); };
  }, [refresh]);
  useEffect(() => { localStorage.setItem('tr.tab', tab); }, [tab]);

  if (!s) return <div className="loading">Opening the castle…</div>;
  return (
    <GameCtx.Provider value={{ s, act, toast, refresh }}>
      <div className="admin">
        <header className="head">
          <div>
            <div className="head-title">{phaseText(s)}</div>
            <div className="head-sub">Pot {s.game.pot} · {s.players.filter((p) => p.fate === 'playing').length} playing</div>
          </div>
          <a className="tv-link" href="/display" target="_blank" rel="noreferrer">TV ↗</a>
        </header>
        <nav className="tabs">
          {TABS.map((t) => <button key={t} className={t === tab ? 'on' : ''} onClick={() => setTab(t)}>{t}</button>)}
        </nav>
        <main className="body">
          {tab === 'Game' && <Game />}
          {tab === 'Players' && <Players />}
          {tab === 'Plan' && <Plan />}
          {tab === 'Missions' && <Missions />}
          {tab === 'Host' && <HostTab />}
        </main>
        {tab === 'Game' && <NextBar />}
        {msg && <div className="toast" onClick={() => setMsg(null)}>{msg}</div>}
      </div>
    </GameCtx.Provider>
  );
}

function NextBar() {
  const { s, act } = useGame();
  const [busy, setBusy] = useState(false);
  const go = async (path: string) => {
    if (busy) return;
    setBusy(true);
    await act('POST', path);
    setBusy(false);
  };
  const n = s.next;
  return (
    <footer className="nextbar">
      {n?.blocked && <div className="blocked">{n.blocked}</div>}
      <div className="nextrow">
        <button className="btn undo" disabled={!s.canUndo || busy} onClick={() => go('/undo')} aria-label="Undo">↶</button>
        <button className="btn next" disabled={!n || !!n.blocked || busy} onClick={() => go('/next')}>
          {n ? n.label : 'The game is over'}
        </button>
      </div>
    </footer>
  );
}

export function Section({ title, children, aside }: { title?: ReactNode; children: ReactNode; aside?: ReactNode }) {
  return (
    <section className="card">
      {(title || aside) && <div className="card-head"><h2>{title}</h2>{aside}</div>}
      {children}
    </section>
  );
}
