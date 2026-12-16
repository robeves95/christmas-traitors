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
      <Section title="Host voice" aside={<span className={`tag ${h.enabled ? 'gold' : ''}`}>{h.enabled ? 'On' : 'Off'}</span>}>
        <p className="hint">The TV speaks each step in your cloned voice. Without it, read the “Say” lines on the Game tab yourself.</p>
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
        <div className="row">
          <button className={`btn ${h.enabled ? 'bad' : 'primary'}`} onClick={() => act('PUT', '/host', { enabled: !h.enabled })}>
            {h.enabled ? 'Switch the host off' : 'Switch the host on'}
          </button>
        </div>
      </Section>

      <Section title="Get every line ready">
        <p className="hint">Makes the audio for every line now, including each player’s name lines, so nothing waits on the night. Lines are also made on demand. {h.audioCount} clips made so far.</p>
        <button className="btn" disabled={!h.voiceId || !h.hasKey || p?.running} onClick={() => call('POST', '/host/prepare')}>
          {p?.running ? `Making ${p.done} of ${p.total}…` : 'Make all audio'}
        </button>
        {p && !p.running && p.total > 0 && <p className="hint">Done: {p.done - p.failed} made{p.failed ? `, ${p.failed} failed (try again)` : ''}.</p>}
      </Section>

      <Section title="The host on screen">
        <p className="hint">A portrait (e.g. your AI image of the host) appears in a gold cameo, bottom left, while the host speaks.</p>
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
        <p className="hint">Rewrite any line. {'{name}'}-style words are filled in during the game.</p>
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
