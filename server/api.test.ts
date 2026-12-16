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

  it('runs the host: announces each step and looks ahead', async () => {
    await admin('PUT', '/host', { voiceId: 'v1', voiceName: 'Chris' });
    await admin('PUT', '/host', { enabled: true });
    await next(); // welcome
    await new Promise((r) => setTimeout(r, 50));
    const s = await pub();
    assert.ok(s.host.cue?.url.startsWith('/media/audio/'), 'the welcome line is cued');
    assert.match(s.host.cue!.text, /welcome to the castle/);
    assert.ok(spoken.some((t) => t.startsWith('The Faithful.')), 'the first rules card was made ahead of time');
  });

  it('keeps roles secret from the TV while the facilitator sees them', async () => {
    for (let i = 0; i < 7; i++) await next();
    let s = await admin('GET', '/state');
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
