import assert from 'node:assert/strict';
import { mkdtemp, rm } from 'node:fs/promises';
import type { AddressInfo } from 'node:net';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { after, before, describe, it } from 'node:test';
import type { AdminState, DisplayState } from '../shared/types.ts';
import { createApp } from './app.ts';
import { FileMedia, FileStore } from './store/file.ts';

let base = '';
let dir = '';
let token = '';
let close = () => {};
let server: import('node:http').Server;
const spoken: string[] = [];

async function call<T = AdminState>(method: string, p: string, body?: unknown, auth = true): Promise<{ status: number; data: T }> {
  const res = await fetch(base + p, {
    method,
    headers: { 'Content-Type': 'application/json', ...(auth ? { Authorization: `Bearer ${token}` } : {}) },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  return { status: res.status, data: (await res.json().catch(() => ({}))) as T };
}
const admin = async (method: string, p: string, body?: unknown) => {
  const r = await call(method, `/api/admin${p}`, body);
  assert.equal(r.status, 200, `${method} ${p}: ${JSON.stringify(r.data)}`);
  return r.data;
};
const next = () => admin('POST', '/next');
const put = (p: string, type: string, body: BodyInit) =>
  fetch(`${base}/api/admin${p}`, { method: 'PUT', headers: { 'Content-Type': type, Authorization: `Bearer ${token}` }, body });
const pub = async () => (await call<DisplayState>('GET', '/api/public/state', undefined, false)).data;

async function start() {
  const store = new FileStore(dir);
  const media = new FileMedia(dir);
  const app = await createApp({
    store, media, password: 'pw', secret: 's', rand: () => 0,
    tts: async (text) => { spoken.push(text); return Buffer.from('ID3fake-mp3'); },
  });
  close = app.close;
  server = app.app.listen(0);
  base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
}
async function stop() {
  close();
  await new Promise((r) => server.close(r));
}

before(async () => {
  dir = await mkdtemp(path.join(tmpdir(), 'traitors-'));
  await start();
});
after(async () => {
  await stop();
  await rm(dir, { recursive: true, force: true });
});

describe('the API', () => {
  it('refuses the admin without a token, and logs in with the password', async () => {
    assert.equal((await call('GET', '/api/admin/state', undefined, false)).status, 401);
    assert.equal((await call('POST', '/api/auth/login', { password: 'nope' }, false)).status, 401);
    const r = await call<{ token: string }>('POST', '/api/auth/login', { password: 'pw' }, false);
    token = r.data.token;
    assert.ok(token);
  });

  it('adds players and takes photos', async () => {
    const s = await admin('POST', '/players/sample');
    assert.equal(s.players.length, 18);
    assert.equal((await call('POST', '/api/admin/players', { name: 'Mum' })).status, 400, 'duplicate name');
    const id = s.players[0].id;
    const jpeg = Buffer.concat([Buffer.from([0xff, 0xd8, 0xff, 0xe0]), Buffer.alloc(200)]);
    const up = await fetch(`${base}/api/admin/players/${id}/photo`, {
      method: 'PUT', headers: { 'Content-Type': 'image/jpeg', Authorization: `Bearer ${token}` }, body: jpeg,
    });
    assert.equal(up.status, 200);
    const photo = ((await up.json()) as AdminState).players[0].photo!;
    assert.match(photo, /^\/media\/photos\//);
    const img = await fetch(base + photo);
    assert.equal(img.headers.get('content-type'), 'image/jpeg');
    const bad = await fetch(`${base}/api/admin/players/${id}/photo`, {
      method: 'PUT', headers: { 'Content-Type': 'image/png', Authorization: `Bearer ${token}` }, body: Buffer.from('not an image at all'),
    });
    assert.equal(bad.status, 400);
    assert.equal((await fetch(`${base}/media/../secrets`)).status, 404);
  });

  it('shows photos of the house by room, and takes a theme track', async () => {
    const jpeg = Buffer.concat([Buffer.from([0xff, 0xd8, 0xff, 0xe0]), Buffer.alloc(200)]);
    assert.equal((await put('/scenes/kitchen', 'image/jpeg', jpeg)).status, 200);
    assert.equal((await put('/scenes/cellar', 'image/jpeg', jpeg)).status, 404, 'only known rooms');
    let s = await pub();
    assert.match(s.scenes.kitchen!, /^\/media\/scenes\/kitchen-/);
    assert.equal((await fetch(base + s.scenes.kitchen!)).headers.get('content-type'), 'image/jpeg');
    await admin('DELETE', '/scenes/kitchen');
    assert.equal((await pub()).scenes.kitchen, undefined);

    assert.equal((await put('/host/theme', 'audio/mpeg', Buffer.from('this is not music at all'))).status, 400);
    assert.equal((await put('/host/theme', 'audio/mpeg', Buffer.concat([Buffer.from('ID3'), Buffer.alloc(100)]))).status, 200);
    s = await pub();
    assert.ok(s.theme.on);
    assert.match(s.theme.track!, /^\/media\/music\/theme-.*\.mp3/);
    await admin('DELETE', '/host/theme');
    assert.equal((await pub()).theme.track, null);
    assert.equal((await pub()).venue, 'Fordyce Castle');
  });

  it('runs the host: announces each step and looks ahead', async () => {
    await admin('PUT', '/host', { voiceId: 'v1', voiceName: 'Chris' });
    await admin('PUT', '/host', { enabled: true });
    await next(); // welcome
    await new Promise((r) => setTimeout(r, 50));
    const s = await pub();
    assert.ok(s.host.cue?.url.startsWith('/media/audio/'), 'the welcome line is cued');
    assert.match(s.host.cue!.text, /welcome to Fordyce Castle/, 'the house is named');
    assert.ok(spoken.some((t) => t.startsWith('The Faithful.')), 'the first rules card was made ahead of time');
  });

  it('plays pre-made clips: voice, and video for the big moments', async () => {
    type Line = { key: string; id: string; text: string; video: boolean; audio: string | null; videoUrl: string | null };
    const script = async () => (await call<{ lines: Line[]; unused: number }>('GET', '/api/admin/host/script')).data.lines;
    let lines = await script();
    const line = lines.find((l) => l.id === 'roundtable.role.traitor')!;
    assert.ok(line.video, 'a big moment is filmed');
    assert.doesNotMatch(line.text, /\{|undefined/, 'and names nobody');
    assert.equal(lines.filter((l) => l.id === 'roundtable.role.traitor').length, 1, 'one clip serves every player');
    assert.ok(lines.some((l) => l.id === 'welcome.rules' && !l.video), 'rules are voice only');

    const webm = Buffer.concat([Buffer.from([0x1a, 0x45, 0xdf, 0xa3]), Buffer.alloc(400, 7)]);
    assert.equal((await put(`/host/clips/${line.key}/video`, 'video/webm', webm)).status, 409, 'the voice comes first');
    assert.equal((await put('/host/clips/nope/audio', 'audio/mpeg', Buffer.concat([Buffer.from('ID3'), Buffer.alloc(100)]))).status, 404);
    assert.equal((await put(`/host/clips/${line.key}/audio`, 'audio/mpeg', Buffer.concat([Buffer.from('ID3'), Buffer.alloc(100)]))).status, 200);
    assert.equal((await put(`/host/clips/${line.key}/video`, 'video/webm', Buffer.from('not a video at all'))).status, 400);
    assert.equal((await put(`/host/clips/${line.key}/video`, 'video/webm', webm)).status, 200);
    lines = await script();
    const got = lines.find((l) => l.key === line.key)!;
    assert.match(got.videoUrl!, /^\/media\/clips\/.*\.webm/);

    let s = await pub();
    assert.deepEqual(s.host.preload, [got.videoUrl], 'the TV fetches the videos ahead');
    const part = await fetch(base + got.videoUrl!, { headers: { Range: 'bytes=0-9' } });
    assert.equal(part.status, 206);
    assert.equal(part.headers.get('content-range'), `bytes 0-9/${webm.length}`);
    assert.equal((await part.arrayBuffer()).byteLength, 10);

    const before = spoken.length;
    await admin('POST', '/host/say', { text: line.text });
    s = await pub();
    assert.equal(s.host.cue?.url, got.audio);
    assert.equal(s.host.cue?.video, got.videoUrl);
    assert.equal(spoken.length, before, 'a clip needs no live speech');

    // New voice: the old video no longer matches it.
    await put(`/host/clips/${line.key}/audio`, 'audio/mpeg', Buffer.concat([Buffer.from('ID3'), Buffer.alloc(120)]));
    assert.equal((await script()).find((l) => l.key === line.key)!.videoUrl, null);
    await admin('DELETE', `/host/clips/${line.key}`);
    assert.equal((await script()).find((l) => l.key === line.key)!.audio, null);
  });

  it('keeps roles secret from the TV while the facilitator sees them', async () => {
    let s = await admin('GET', '/state');
    for (let i = 0; i < 20 && s.game.step !== 'tap'; i++) s = await next();
    assert.equal(s.game.step, 'tap');
    s = await admin('POST', '/traitors/random');
    const traitors = s.players.filter((p) => p.role === 'traitor');
    assert.equal(traitors.length, 3);
    const d = await pub();
    assert.ok(d.players.every((p) => p.role === null));
    assert.ok(!JSON.stringify(d).includes('"traitor"'));
  });

  it('undoes a step', async () => {
    const before = await admin('GET', '/state');
    await next();
    const after = await admin('POST', '/undo');
    assert.equal(after.game.step, before.game.step);
  });

  it('rejects a move the rules do not allow, and leaves the game as it was', async () => {
    const before = await admin('GET', '/state');
    const r = await call('POST', '/api/admin/victims', { ids: [before.players[0].id] });
    assert.equal(r.status, 409);
    const after = await admin('GET', '/state');
    assert.deepEqual(after.game, before.game);
  });

  it('survives a restart with the game where it was', async () => {
    const before = await admin('GET', '/state');
    await stop();
    await start();
    const after = await admin('GET', '/state');
    assert.equal(after.game.step, before.game.step);
    assert.equal(after.players.filter((p) => p.role === 'traitor').length, 3);
    assert.ok(after.canUndo, 'the undo history is kept too');
  });

  it('streams state to the TV', async () => {
    const ctl = new AbortController();
    const res = await fetch(`${base}/api/public/stream`, { signal: ctl.signal });
    const reader = res.body!.getReader();
    const { value } = await reader.read();
    assert.match(new TextDecoder().decode(value), /event: state/);
    ctl.abort();
  });

  it('validates settings', async () => {
    const r = await call('PUT', '/api/admin/config', { traitors: 5 });
    assert.equal(r.status, 409, 'the number of Traitors is fixed once the game begins');
    const s = await admin('PUT', '/config', { discussSeconds: 99999, title: '  Castle  ' });
    assert.equal(s.config.discussSeconds, 1200);
    assert.equal(s.config.title, 'Castle');
  });
});

describe('when things go wrong', () => {
  /** A second app on a store whose saves can be made to fail. */
  async function flaky() {
    const inner = new FileStore(await mkdtemp(path.join(tmpdir(), 'traitors-flaky-')));
    let fail = false;
    const store = {
      load: () => inner.load(),
      save: async (db: Parameters<FileStore['save']>[0]) => { if (fail) throw new Error('disk on fire'); return inner.save(db); },
      saveUndo: async (u: string[]) => { if (fail) throw new Error('disk on fire'); return inner.saveUndo(u); },
      saveSecrets: (s: Parameters<FileStore['saveSecrets']>[0]) => inner.saveSecrets(s),
    };
    const app = await createApp({ store, media: new FileMedia(dir), password: 'pw2', secret: 's2' });
    const srv = app.app.listen(0);
    const url = `http://127.0.0.1:${(srv.address() as AddressInfo).port}`;
    const login = (password: string) => fetch(`${url}/api/auth/login`, {
      method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ password }),
    });
    const tok = ((await (await login('pw2')).json()) as { token: string }).token;
    const post = (p: string) => fetch(`${url}/api/admin${p}`, { method: 'POST', headers: { Authorization: `Bearer ${tok}` } });
    return {
      post, login, setFail: (v: boolean) => { fail = v; },
      state: async () => (await (await fetch(`${url}/api/admin/state`, { headers: { Authorization: `Bearer ${tok}` } })).json()) as AdminState,
      stop: async () => { app.close(); await new Promise((r) => srv.close(r)); },
    };
  }

  it('undoes a change that could not be saved, so pressing again does not skip a step', async () => {
    const f = await flaky();
    try {
      assert.equal((await f.post('/players/sample')).status, 200);
      assert.equal((await f.post('/next')).status, 200); // lobby -> welcome
      const before = await f.state();
      f.setFail(true);
      const r = await f.post('/next');
      assert.equal(r.status, 503);
      const after = await f.state();
      assert.deepEqual([after.game.phase, after.game.step, after.game.slide], [before.game.phase, before.game.step, before.game.slide]);
      assert.equal(after.canUndo, before.canUndo);
      f.setFail(false);
      assert.equal((await f.post('/next')).status, 200);
      const moved = (await f.state()).game;
      assert.notDeepEqual([moved.step, moved.slide], [before.game.step, before.game.slide]);
      assert.equal((await f.post('/undo')).status, 200);
      const back = (await f.state()).game;
      assert.deepEqual([back.step, back.slide], [before.game.step, before.game.slide], 'one undo goes back exactly one step');
    } finally {
      await f.stop();
    }
  });

  it('stops answering password guesses after twenty wrong ones in a minute', async () => {
    const f = await flaky();
    try {
      for (let i = 0; i < 20; i++) assert.equal((await f.login('guess')).status, 401);
      assert.equal((await f.login('guess')).status, 429);
      assert.equal((await f.login('pw2')).status, 429, 'even the right password waits');
    } finally {
      await f.stop();
    }
  });
});
