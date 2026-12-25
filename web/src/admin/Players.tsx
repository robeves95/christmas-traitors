// Players: add the family, photograph them, set the seating order. During the game: roles, fates, shield and dagger.
import { useRef, useState } from 'react';
import type { Player } from '../../../shared/types.ts';
import { apiBytes } from '../shared/api.ts';
import { Section, useGame } from './App.tsx';
import { portraitJpeg } from './photo.ts';
import { Face, LeftButton, Secret } from './ui.tsx';

export function Players() {
  const { s, act } = useGame();
  const [name, setName] = useState('');
  const lobby = s.game.phase === 'lobby';
  const add = async (e: React.FormEvent) => {
    e.preventDefault();
    if (name.trim() && (await act('POST', '/players', { name }))) setName('');
  };
  const move = (i: number, d: number) => {
    const ids = s.players.map((p) => p.id);
    const j = i + d;
    if (j < 0 || j >= ids.length) return;
    [ids[i], ids[j]] = [ids[j], ids[i]];
    void act('POST', '/players/order', { ids });
  };
  return (
    <>
      {lobby && (
        <Section title="Add a player">
          <form className="row" onSubmit={add}>
            <input className="grow" placeholder="Name as it should appear on the TV" value={name} onChange={(e) => setName(e.target.value)} maxLength={40} />
            <button className="btn primary" disabled={!name.trim()}>Add</button>
          </form>
          {s.players.length === 0 && (
            <button className="btn ghost" onClick={() => act('POST', '/players/sample')}>Add 18 sample players (for a rehearsal)</button>
          )}
        </Section>
      )}
      <Section title={`${s.players.length} players`} aside={!lobby ? <span className="hint">Seat order is the voting order</span> : undefined}>
        {lobby && <p className="hint">Tap a face to take a photo. Order the list the way people sit around the table: votes are revealed in this order.</p>}
        <div className="plist">
          {s.players.map((p, i) => <Row key={p.id} p={p} i={i} lobby={lobby} move={move} />)}
        </div>
      </Section>
      {!lobby && (
        <Section title="Roles">
          <Secret label="Show every role">
            <div className="names">
              {s.players.map((p) => (
                <span key={p.id} className={`name ${p.fate !== 'playing' ? 'gone' : ''}`}>
                  {p.name} <b className={p.role === 'traitor' ? 'red' : 'goldtext'}>{p.role === 'traitor' ? 'Traitor' : 'Faithful'}</b>
                </span>
              ))}
            </div>
          </Secret>
        </Section>
      )}
    </>
  );
}

function Row({ p, i, lobby, move }: { p: Player; i: number; lobby: boolean; move: (i: number, d: number) => void }) {
  const { s, act, toast, refresh } = useGame();
  const file = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);
  const [editing, setEditing] = useState(false);
  const [name, setName] = useState(p.name);

  const upload = async (f: File | undefined) => {
    if (!f) return;
    setBusy(true);
    try {
      const jpeg = await portraitJpeg(f);
      await apiBytes('PUT', `/admin/players/${p.id}/photo`, jpeg, 'image/jpeg');
      refresh();
    } catch (e) {
      toast((e as Error).message);
    } finally {
      setBusy(false);
      if (file.current) file.current.value = '';
    }
  };
  const save = async () => {
    if (name.trim() && name !== p.name && (await act('PATCH', `/players/${p.id}`, { name }))) setEditing(false);
    else setEditing(false);
  };

  return (
    <div className={`prow ${p.fate !== 'playing' ? 'gone' : ''}`}>
      <button className={`photo-btn ${busy ? 'busy' : ''}`} onClick={() => file.current?.click()} aria-label={`Photo of ${p.name}`}>
        <Face p={p} size={48} />
      </button>
      <input ref={file} type="file" accept="image/*" capture="environment" hidden onChange={(e) => upload(e.target.files?.[0])} />
      <div className="prow-main">
        {editing ? (
          <input autoFocus value={name} onChange={(e) => setName(e.target.value)} onBlur={save} onKeyDown={(e) => e.key === 'Enter' && save()} maxLength={40} />
        ) : (
          <button className="pname" onClick={() => { setName(p.name); setEditing(true); }}>{p.name}</button>
        )}
        <div className="prow-tags">
          {p.fate !== 'playing' && <span className="tag">{{ murdered: 'Murdered', banished: 'Banished', left: 'Left' }[p.fate]} {p.outDay! > s.config.days ? 'at the Final' : `day ${p.outDay}`}</span>}
          {lobby && (
            <label className="check">
              <input type="checkbox" checked={p.canBeTraitor} onChange={(e) => act('PATCH', `/players/${p.id}`, { canBeTraitor: e.target.checked })} />
              Can be a Traitor
            </label>
          )}
          {!lobby && p.fate === 'playing' && (
            <>
              <label className="check"><input type="checkbox" checked={p.shield} onChange={(e) => act('PATCH', `/players/${p.id}`, { shield: e.target.checked })} />Shield</label>
              <label className="check"><input type="checkbox" checked={p.dagger} onChange={(e) => act('PATCH', `/players/${p.id}`, { dagger: e.target.checked })} />Dagger</label>
              {s.game.phase !== 'finale' && <LeftButton p={p} />}
            </>
          )}
        </div>
      </div>
      {lobby && (
        <div className="prow-actions">
          <button className="btn small ghost" onClick={() => move(i, -1)} aria-label="Move up">↑</button>
          <button className="btn small ghost" onClick={() => move(i, 1)} aria-label="Move down">↓</button>
          <button className="btn small ghost" onClick={() => confirm(`Remove ${p.name}?`) && act('DELETE', `/players/${p.id}`)} aria-label="Remove">✕</button>
        </div>
      )}
    </div>
  );
}
