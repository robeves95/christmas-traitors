// The shape of the night: how many Traitors, days, missions, timers and the pot.
import { useEffect, useRef, useState } from 'react';
import { SCENES, type Config, type SceneKey } from '../../../shared/types.ts';
import { apiBytes } from '../shared/api.ts';
import { Section, useGame } from './App.tsx';

export function Plan() {
  const { s, act } = useGame();
  const [c, setC] = useState<Config>(s.config);
  useEffect(() => setC(s.config), [JSON.stringify(s.config)]);
  const started = s.game.phase !== 'lobby';
  const save = (patch: Partial<Config>) => {
    const next = { ...c, ...patch };
    setC(next);
    void act('PUT', '/config', next);
  };
  const num = (k: keyof Config, label: string, min: number, max: number, hint?: string, disabled?: boolean) => (
    <label className="field">
      <span>{label}</span>
      <input type="number" inputMode="numeric" min={min} max={max} value={c[k] as number} disabled={disabled}
        onChange={(e) => setC({ ...c, [k]: Number(e.target.value) })} onBlur={() => save({})} />
      {hint && <small>{hint}</small>}
    </label>
  );
  const plan = Array.from({ length: c.days }, (_, i) => c.missionPlan[i] ?? '');

  return (
    <>
      <Section title="The game" aside={<span className="count">≈ {s.estimateMinutes} min</span>}>
        <label className="field">
          <span>Title</span>
          <input value={c.title} onChange={(e) => setC({ ...c, title: e.target.value })} onBlur={() => save({})} />
        </label>
        <label className="field">
          <span>Subtitle</span>
          <input value={c.subtitle} onChange={(e) => setC({ ...c, subtitle: e.target.value })} onBlur={() => save({})} />
        </label>
        <div className="grid2">
          {num('traitors', 'Traitors', 1, 6, 'About one for every six players', started)}
          {num('days', 'Days before the Final', 1, 6)}
        </div>
        <label className="field">
          <span>Double murder</span>
          <select value={c.doubleMurderDay} onChange={(e) => save({ doubleMurderDay: Number(e.target.value) })}>
            <option value={0}>Never</option>
            {Array.from({ length: c.days }, (_, i) => <option key={i} value={i + 1}>Night of day {i + 1}</option>)}
          </select>
        </label>
        <label className="field">
          <span>To end the game at the Final</span>
          <select value={c.endgameRule} onChange={(e) => save({ endgameRule: e.target.value as Config['endgameRule'] })}>
            <option value="unanimous">Everyone must agree (as on the show)</option>
            <option value="majority">A majority is enough (quicker)</option>
          </select>
        </label>
      </Section>

      <Section title="The castle">
        <label className="field">
          <span>Name of the house</span>
          <input value={c.venue} placeholder="Fordyce Castle" onChange={(e) => setC({ ...c, venue: e.target.value })} onBlur={() => save({})} />
          <small>Shown on the TV and the printed kit, and spoken by the host.</small>
        </label>
        <p className="hint">Photos of the house appear behind the screens, darkened and graded for the night. Any ordinary daytime photo works. Rooms without a photo show the drawn house.</p>
        <div className="scenes">
          {SCENES.map((x) => <SceneSlot key={x.key} k={x.key} name={x.name} use={x.use} url={s.display.scenes[x.key] ?? null} />)}
        </div>
      </Section>

      <Section title="Missions">
        {plan.map((id, i) => (
          <label key={i} className="field">
            <span>Day {i + 1}</span>
            <select value={id} onChange={(e) => { const mp = [...plan]; mp[i] = e.target.value; save({ missionPlan: mp }); }}>
              <option value="">No mission</option>
              {s.missions.map((m) => <option key={m.id} value={m.id}>{m.name} ({m.kind}{m.prize !== 'none' ? `, ${m.prize}` : ''})</option>)}
            </select>
          </label>
        ))}
        <p className="hint">The Final has no mission. Edit or add missions in the Missions tab.</p>
      </Section>

      <Section title="Timers (seconds)">
        <div className="grid2">
          {num('discussSeconds', 'Round table talk', 30, 1200)}
          {num('writeSeconds', 'Writing votes', 10, 180)}
          {num('meetSeconds', 'Traitors meet', 5, 60)}
        </div>
        <p className="hint">Every timer can be extended or ended early during the game. The button always moves on.</p>
      </Section>

      <Section title="The pot">
        <div className="grid2">
          {num('potStart', 'Starting pot', 0, 10000, undefined, started)}
          <label className="field">
            <span>Counted in</span>
            <input value={c.coinName} onChange={(e) => setC({ ...c, coinName: e.target.value })} onBlur={() => save({})} />
          </label>
        </div>
      </Section>

      <Section title="The TV">
        <label className="check"><input type="checkbox" checked={c.snow} onChange={(e) => save({ snow: e.target.checked })} />Falling snow</label>
        <label className="check"><input type="checkbox" checked={c.ambience} onChange={(e) => save({ ambience: e.target.checked })} />Background sound (drone, wind and bells)</label>
        <label className="check"><input type="checkbox" checked={c.theme} onChange={(e) => save({ theme: e.target.checked })} />Theme music at the title and the credits (choose the track on the Host tab)</label>
        <p className="hint">TV address: <code>{location.origin}/display</code>. Add <code>?autostart</code> for a kiosk browser.</p>
      </Section>

      <Section title="The printed kit">
        <p className="hint">Shield and Dagger tokens, a place card for every player in seat order, and a pocket guide to the rules. Print it once the players and seats are final.</p>
        <a className="btn" href="/print" target="_blank" rel="noreferrer">Open the kit to print</a>
      </Section>

      <Section title="Start again">
        <p className="hint">Keeps the players, photos and plan. Clears roles, votes, murders and the pot.</p>
        <button className="btn bad" onClick={() => confirm('Reset the game to the lobby?') && act('POST', '/reset')}>Reset the game</button>
      </Section>
    </>
  );
}

function SceneSlot({ k, name, use, url }: { k: SceneKey; name: string; use: string; url: string | null }) {
  const { act, toast, refresh } = useGame();
  const file = useRef<HTMLInputElement>(null);
  const upload = async (f: File | undefined) => {
    if (!f) return;
    try { await apiBytes('PUT', `/admin/scenes/${k}`, f, f.type || 'image/jpeg'); refresh(); } catch (e) { toast((e as Error).message); }
  };
  return (
    <div className="scene-slot">
      <button className="scene-pic" onClick={() => file.current?.click()} style={url ? { backgroundImage: `url("${url}")` } : undefined}>
        {!url && <span>Add a photo</span>}
      </button>
      <div>
        <b>{name}</b>
        <small>Behind {use}.</small>
        {url && <button className="btn small ghost" onClick={() => act('DELETE', `/scenes/${k}`)}>Remove</button>}
      </div>
      <input ref={file} type="file" accept="image/*" hidden onChange={(e) => { void upload(e.target.files?.[0]); e.target.value = ''; }} />
    </div>
  );
}
