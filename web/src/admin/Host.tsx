// The virtual host: ElevenLabs voice, the host's portrait, and every line they say.
import { useEffect, useRef, useState } from 'react';
import { api, apiBytes } from '../shared/api.ts';
import { Section, useGame } from './App.tsx';

interface Line { id: string; label: string; template: string; override: string | null }
interface HostView {
  models: { id: string; name: string }[];
  lines: Line[];
  prepare: { running: boolean; done: number; total: number; failed: number };
  current: string | null;
}
interface Voice { voiceId: string; name: string; category: string }
interface Clip { key: string; id: string; label: string; text: string; video: boolean; audio: string | null; videoUrl: string | null }

export function HostTab() {
  const { s, act, toast, refresh } = useGame();
  const [view, setView] = useState<HostView | null>(null);
  const [voices, setVoices] = useState<Voice[] | null>(null);
  const [key, setKey] = useState('');
  const [say, setSay] = useState('');
  const img = useRef<HTMLInputElement>(null);
  const music = useRef<HTMLInputElement>(null);
  const h = s.host;

  const load = () => api<HostView>('GET', '/admin/host').then(setView).catch((e) => toast(e.message));
  useEffect(() => { void load(); }, []);
  useEffect(() => {
    if (!view?.prepare.running) return;
    const t = setInterval(load, 1500);
    return () => clearInterval(t);
  }, [view?.prepare.running]);

  const call = async (method: string, path: string, body?: unknown) => {
    try { setView(await api<HostView>(method, `/admin${path}`, body)); return true; } catch (e) { toast((e as Error).message); return false; }
  };
  const loadVoices = () => api<{ voices: Voice[] }>('GET', '/admin/host/voices').then((r) => setVoices(r.voices)).catch((e) => toast(e.message));
  const saveKey = async () => { if (await act('PUT', '/host/key', { key })) { setKey(''); toast('Key saved.'); void loadVoices(); } };
  const uploadImage = async (f: File | undefined) => {
    if (!f) return;
    try { await apiBytes('PUT', '/admin/host/image', f, f.type || 'image/jpeg'); refresh(); } catch (e) { toast((e as Error).message); }
  };
  const uploadTheme = async (f: File | undefined) => {
    if (!f) return;
    toast('Uploading…');
    try { await apiBytes('PUT', '/admin/host/theme', f, f.type || 'application/octet-stream'); refresh(); toast('Theme saved.'); } catch (e) { toast((e as Error).message); }
  };
  const p = view?.prepare;

  return (
    <>
      <Clips />

      <Section title="Live voice (optional)">
        <p className="hint">
          The host’s clips above play without any of this. A key and a voice here are only needed for lines with no clip:
          a line you rewrite, or the “Say something now” box. Without either, read the “Say” lines on the Game tab yourself.
        </p>
        <label className="field">
          <span>ElevenLabs API key {h.hasKey && <em>(saved)</em>}</span>
          <div className="row">
            <input className="grow" type="password" placeholder={h.hasKey ? 'Paste a new key to replace it' : 'xi-…'} value={key} onChange={(e) => setKey(e.target.value)} autoComplete="off" />
            <button className="btn" disabled={!key} onClick={saveKey}>Save</button>
          </div>
        </label>
        <label className="field">
          <span>Voice</span>
          <div className="row">
            <select className="grow" value={h.voiceId} onChange={(e) => {
              const v = voices?.find((x) => x.voiceId === e.target.value);
              void act('PUT', '/host', { voiceId: e.target.value, voiceName: v?.name ?? '' });
            }}>
              <option value="">{h.voiceName || 'Choose a voice'}</option>
              {h.voiceId && !voices && <option value={h.voiceId}>{h.voiceName || h.voiceId}</option>}
              {voices?.map((v) => <option key={v.voiceId} value={v.voiceId}>{v.name}{v.category ? ` (${v.category})` : ''}</option>)}
            </select>
            <button className="btn" disabled={!h.hasKey} onClick={loadVoices}>Load voices</button>
          </div>
        </label>
        <label className="field">
          <span>Model</span>
          <select value={h.modelId} onChange={(e) => act('PUT', '/host', { modelId: e.target.value })}>
            {view?.models.map((m) => <option key={m.id} value={m.id}>{m.name}</option>)}
          </select>
        </label>
      </Section>

      <Section title="Make live audio ahead">
        <p className="hint">With a key: makes live audio now for any line that has no clip, so nothing waits on the night. {h.audioCount} made so far.</p>
        <button className="btn" disabled={!h.voiceId || !h.hasKey || p?.running} onClick={() => call('POST', '/host/prepare')}>
          {p?.running ? `Making ${p.done} of ${p.total}…` : 'Make all audio'}
        </button>
        {p && !p.running && p.total > 0 && <p className="hint">Done: {p.done - p.failed} made{p.failed ? `, ${p.failed} failed (try again)` : ''}.</p>}
      </Section>

      <Section title="The host on screen">
        <p className="hint">A portrait (ideally with a transparent background) appears in a gold cameo, bottom left, while the host speaks a line that has no video.</p>
        <div className="row">
          {h.image && <img className="host-thumb" src={h.image} alt="Host" />}
          <button className="btn" onClick={() => img.current?.click()}>{h.image ? 'Replace picture' : 'Upload picture'}</button>
          {h.image && <button className="btn ghost" onClick={() => act('DELETE', '/host/image')}>Remove</button>}
          <input ref={img} type="file" accept="image/*" hidden onChange={(e) => uploadImage(e.target.files?.[0])} />
        </div>
      </Section>

      <Section title="Theme music">
        <p className="hint">
          The TV plays a theme at the title and over the closing credits. The built-in one is an original piece, made in the browser:
          brooding strings, timpani and sleigh bells. To use a track of your own instead (one you own, or have bought), upload it
          here as MP3, M4A, OGG or WAV, up to 20 MB. Switch the theme off on the Plan tab.
        </p>
        <div className="row">
          <span className="grow">{h.theme ? 'Playing your own track' : 'Playing the built-in theme'}</span>
          <button className="btn" onClick={() => music.current?.click()}>{h.theme ? 'Replace track' : 'Upload a track'}</button>
          {h.theme && <button className="btn ghost" onClick={() => act('DELETE', '/host/theme')}>Use the built-in theme</button>}
          <input ref={music} type="file" accept="audio/*" hidden onChange={(e) => { void uploadTheme(e.target.files?.[0]); e.target.value = ''; }} />
        </div>
        {h.theme && <audio className="theme-preview" controls src={h.theme} preload="none" />}
      </Section>

      <Section title="Say something now">
        <div className="row">
          <input className="grow" placeholder="[whispers] Somebody here is lying…" value={say} onChange={(e) => setSay(e.target.value)} />
          <button className="btn primary" disabled={!say.trim() || !h.enabled} onClick={async () => { if (await call('POST', '/host/say', { text: say })) setSay(''); }}>Say</button>
        </div>
        <p className="hint">Tags in square brackets set the delivery: [whispers], [pause], [laughs], [dramatically].</p>
      </Section>

      <Section title="The script">
        <p className="hint">Rewrite any line. {'{name}'}-style words are filled in during the game. A rewritten line no longer matches its clip, so it needs a new clip or the live voice.</p>
        {view?.lines.map((l) => <LineEdit key={l.id} line={l} onSave={(t) => act('PUT', `/host/lines/${l.id}`, { template: t }).then(load)} />)}
      </Section>
    </>
  );
}

function LineEdit({ line, onSave }: { line: Line; onSave: (t: string) => void }) {
  const [t, setT] = useState(line.override ?? line.template);
  useEffect(() => setT(line.override ?? line.template), [line.override, line.template]);
  const changed = t !== (line.override ?? line.template);
  return (
    <div className="line">
      <div className="card-head">
        <h3 className="sub">{line.label}{line.override && <em> (edited)</em>}</h3>
        {line.override && <button className="btn small ghost" onClick={() => onSave('')}>Reset</button>}
      </div>
      <textarea rows={3} value={t} onChange={(e) => setT(e.target.value)} />
      {changed && <button className="btn small primary" onClick={() => onSave(t)}>Save line</button>}
    </div>
  );
}

/** The pre-made clips: every line of tonight's script, and whether its voice (and for the big moments, video) is ready. */
function Clips() {
  const { s, toast, refresh, act } = useGame();
  const [lines, setLines] = useState<Clip[] | null>(null);
  const [unused, setUnused] = useState(0);
  const [open, setOpen] = useState(false);
  const pick = useRef<HTMLInputElement>(null);
  const target = useRef<{ key: string; kind: 'audio' | 'video' } | null>(null);
  const h = s.host;
  const load = () => api<{ lines: Clip[]; unused: number }>('GET', '/admin/host/script')
    .then((r) => { setLines(r.lines); setUnused(r.unused); }).catch((e) => toast(e.message));
  useEffect(() => { void load(); }, [h.clipCount, h.videoCount, s.config.venue, s.config.traitors, s.config.missionPlan.join()]);

  const choose = (key: string, kind: 'audio' | 'video') => {
    target.current = { key, kind };
    if (pick.current) { pick.current.accept = kind === 'audio' ? 'audio/*' : 'video/webm,video/mp4'; pick.current.click(); }
  };
  const upload = async (f: File | undefined) => {
    const t = target.current;
    if (!f || !t) return;
    toast('Uploading…');
    try { await apiBytes('PUT', `/admin/host/clips/${t.key}/${t.kind}`, f, f.type || 'application/octet-stream'); refresh(); toast('Saved.'); } catch (e) { toast((e as Error).message); }
  };

  const voiced = lines?.filter((l) => l.audio).length ?? 0;
  const wanted = lines?.filter((l) => l.video) ?? [];
  const filmed = wanted.filter((l) => l.videoUrl).length;
  const missing = lines?.filter((l) => !l.audio || (l.video && !l.videoUrl)) ?? [];
  return (
    <Section title="The host’s clips" aside={<span className={`tag ${h.enabled ? 'gold' : ''}`}>{h.enabled ? 'On' : 'Off'}</span>}>
      <p className="hint">
        Every line the host says tonight, made ahead in the host’s own voice. For the big moments the host appears on
        the TV, rising from the bottom corner. Nothing here needs an API key on the night.
      </p>
      {lines && (
        <p className="clip-summary">
          <b>{voiced}</b> of {lines.length} lines voiced · <b>{filmed}</b> of {wanted.length} big moments filmed
          {unused > 0 && <> · {unused} old clips no longer in the script</>}
        </p>
      )}
      <div className="row">
        <button className={`btn ${h.enabled ? 'bad' : 'primary'}`} disabled={!h.enabled && !h.clipCount && !h.voiceId} onClick={() => act('PUT', '/host', { enabled: !h.enabled })}>
          {h.enabled ? 'Switch the host off' : 'Switch the host on'}
        </button>
        <button className="btn ghost" onClick={() => setOpen(!open)}>{open ? 'Hide the lines' : missing.length ? `Show the lines (${missing.length} missing)` : 'Show the lines'}</button>
      </div>
      <input ref={pick} type="file" hidden onChange={(e) => { void upload(e.target.files?.[0]); e.target.value = ''; }} />
      {open && lines?.map((l) => (
        <div key={l.key} className={`clip ${l.audio && (!l.video || l.videoUrl) ? 'ready' : 'missing'}`}>
          <div className="card-head">
            <h3 className="sub">{l.label}{l.video && <span className="tag gold">On screen</span>}</h3>
            <span className="clip-state">{!l.audio ? 'No voice' : l.video && !l.videoUrl ? 'Voice only, no video yet' : 'Ready'}</span>
          </div>
          <p className="clip-text">{l.text}</p>
          <div className="row">
            {l.videoUrl ? <video className="clip-preview" src={l.videoUrl} controls preload="none" />
              : l.audio && <audio className="theme-preview" src={l.audio} controls preload="none" />}
            <button className="btn small ghost" onClick={() => choose(l.key, 'audio')}>{l.audio ? 'Replace voice' : 'Upload voice'}</button>
            {l.audio && <button className="btn small ghost" onClick={() => choose(l.key, 'video')}>{l.videoUrl ? 'Replace video' : 'Upload video'}</button>}
          </div>
        </div>
      ))}
    </Section>
  );
}
