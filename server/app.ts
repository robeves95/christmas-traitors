import { PRESET_MISSIONS } from '../shared/missions.ts';
import express, { type NextFunction, type Request, type Response } from 'express';
import { randomUUID } from 'node:crypto';
import { existsSync } from 'node:fs';
import path from 'node:path';
import { SCENES, type AdminState, type Config, type HostCue, type Mission, type Player, type SceneKey } from '../shared/types.ts';
import { Auth } from './auth.ts';
import {
  addTime, castEndVote, castVote, chooseBanished, displayState, drawLots, endTimer, estimateMinutes, forceFinale, leaveGame,
  markAnswer, nextStep, player, randomTraitors, resetGame, RuleError, setFound, setPrize, setRecalled, setTraitors,
  setVictims, undoEndVote, undoVote, type DB,
} from './engine.ts';
import { allLines, audioKey, clipKey, LINES, lineFor, listVoices, MODELS, render, script, speak, stripTags } from './host.ts';
import type { MediaStore, Store } from './store/types.ts';

export interface AppOptions {
  store: Store;
  media: MediaStore;
  password: string;
  secret: string;
  webDir?: string;
  now?: () => number;
  rand?: () => number;
  /** Replaces ElevenLabs in tests. */
  tts?: (text: string) => Promise<Buffer>;
}

const UNDO_KEEP = 15;
const newId = () => randomUUID().replace(/-/g, '').slice(0, 12);

const SAMPLE_NAMES = [
  'Grandma Rose', 'Grandad Ted', 'Auntie Pam', 'Uncle Keith', 'Mum', 'Dad', 'Lucy', 'Oliver', 'Hannah', 'Jack',
  'Sophie', 'Tom', 'Ellie', 'Sam', 'Megan', 'Josh', 'Ruby', 'Alfie', 'Daisy', 'Freddie',
];

export async function createApp(opts: AppOptions) {
  const { store, media } = opts;
  const now = opts.now ?? Date.now;
  const rand = opts.rand ?? Math.random;
  const auth = new Auth(opts.password, opts.secret);
  const saved = await store.load();
  const db: DB = saved.db;
  let undo: string[] = saved.undo;

  // ---- serialised changes, undo, broadcast -------------------------------------------------
  let queue: Promise<unknown> = Promise.resolve();
  const snapshot = () => JSON.stringify({ players: db.players, game: db.game });
  /** Undo restores the game, but keeps the photos as they are now (old files are deleted when replaced). */
  const restore = (s: string) => {
    const v = JSON.parse(s) as { players: Player[]; game: DB['game'] };
    const photos = new Map(db.players.map((p) => [p.id, { photo: p.photo, photoAt: p.photoAt }]));
    db.players = v.players.map((p) => ({ ...p, ...(photos.get(p.id) ?? {}) }));
    db.game = v.game;
  };

  /** Runs one change at a time. A change that throws leaves the game exactly as it was. */
  function mutate<T>(fn: () => Promise<T> | T, opts: { undoable?: boolean } = {}): Promise<T> {
    const run = queue.then(async () => {
      const before = snapshot();
      const beforeAll = JSON.stringify({ config: db.config, missions: db.missions, host: db.host });
      let out: T;
      try {
        out = await fn();
      } catch (e) {
        restore(before);
        const all = JSON.parse(beforeAll);
        db.config = all.config; db.missions = all.missions; db.host = all.host;
        throw e;
      }
      const changed = snapshot() !== before;
      const undoBefore = undo;
      try {
        if (opts.undoable !== false && changed) {
          undo = [...undo, before].slice(-UNDO_KEEP);
          await store.saveUndo(undo);
        }
        await store.save(db);
      } catch (e) {
        // Not saved, so not done: put everything back so a retry does not apply the change twice.
        console.error('save failed', e);
        restore(before);
        const all = JSON.parse(beforeAll);
        db.config = all.config; db.missions = all.missions; db.host = all.host;
        undo = undoBefore;
        throw new RuleError('Could not save. Nothing changed: try again.', 503);
      }
      afterChange();
      return out;
    });
    queue = run.catch(() => undefined);
    return run.then(async (v) => { await broadcast(); return v; });
  }

  // ---- media -----------------------------------------------------------------------------
  const mediaUrl = (p: string | null, at?: number) => (p ? `/media/${p}${at ? `?v=${at}` : ''}` : null);
  const cache = new Map<string, { data: Buffer; contentType: string }>();
  let cached = 0;
  async function getMedia(p: string) {
    const hit = cache.get(p);
    if (hit) return hit;
    const m = await media.get(p);
    if (m && m.data.length < 2_000_000) {
      cache.set(p, m);
      cached += m.data.length;
      while (cached > 60_000_000) { // keep about 60 MB
        const [k, v] = cache.entries().next().value!;
        cache.delete(k);
        cached -= v.data.length;
      }
    }
    return m;
  }
  async function putMedia(p: string, data: Buffer, type: string) {
    await media.put(p, data, type);
    cache.delete(p);
  }
  async function dropMedia(p: string | null) {
    if (!p) return;
    cache.delete(p);
    await media.remove(p).catch((e) => console.error('remove media', e));
  }

  // ---- the host's voice ------------------------------------------------------------------
  let cueSeq = now();
  let cue: HostCue | null = null;
  let cueStep = '';
  const generating = new Map<string, Promise<string | null>>();
  const tts = opts.tts ?? ((text: string) => speak(db.secrets.elevenLabsKey, db.host.voiceId, db.host.modelId, text));
  /** Live speech: lines with no pre-made clip are spoken on the fly, when there is a key and a voice. */
  const liveReady = () => !!db.host.voiceId && (!!db.secrets.elevenLabsKey || !!opts.tts);
  const hasClips = () => Object.keys(db.host.clips ?? {}).length > 0;
  const hostReady = () => db.host.enabled && (liveReady() || hasClips());
  const clipFor = (text: string) => db.host.clips?.[clipKey(text)];
  /** Every video of the host, so the TV can fetch them all before they are needed. */
  const videos = () => Object.values(db.host.clips ?? {}).flatMap((c) => (c.video ? [mediaUrl(c.video, c.videoAt)!] : []));
  const stepKey = () => JSON.stringify([db.game.phase, db.game.step, db.game.slide, db.game.mission?.index, db.game.revealed, db.game.day, db.game.table?.ballot]);

  /** The MP3 for a line, generating it the first time. Returns the media path, or null if it failed. */
  function audioFor(text: string): Promise<string | null> {
    const key = audioKey(text, db.host.voiceId, db.host.modelId, opts.secret);
    const have = db.host.audio[key];
    if (have) return Promise.resolve(have.path);
    const busy = generating.get(key);
    if (busy) return busy;
    const voiceId = db.host.voiceId;
    const modelId = db.host.modelId;
    const job = (async () => {
      try {
        const mp3 = await tts(text);
        const p = `audio/${key}.mp3`;
        await putMedia(p, mp3, 'audio/mpeg');
        await mutate(() => { db.host.audio[key] = { path: p, at: now(), text, voiceId, modelId }; }, { undoable: false });
        return p;
      } catch (e) {
        console.error('host speech', (e as Error).message);
        return null;
      } finally {
        generating.delete(key);
      }
    })();
    generating.set(key, job);
    return job;
  }

  function say(text: string, forStep: string | null) {
    const id = ++cueSeq;
    const clip = clipFor(text);
    if (clip) {
      cue = { id, at: now(), url: mediaUrl(clip.audio)!, text, video: clip.video ? mediaUrl(clip.video, clip.videoAt) : null };
      return;
    }
    cue = { id, at: now(), url: '', text: '' }; // silence whatever is playing now
    if (!liveReady()) return;
    void audioFor(text).then((p) => {
      if (!p || cue?.id !== id) return;
      if (forStep && forStep !== stepKey()) return; // the game moved on while we were generating
      cue = { id, at: now(), url: mediaUrl(p)!, text };
      void broadcast();
    });
  }

  /** After every change: announce a new step, and get the next couple of lines ready. */
  function afterChange() {
    if (!hostReady()) return;
    const key = stepKey();
    if (key !== cueStep) {
      cueStep = key;
      const line = lineFor(db);
      if (line) say(render(db, line), key);
      else cue = { id: ++cueSeq, at: now(), url: '', text: '' };
    }
    if (!liveReady()) return;
    // Look ahead: simulate the next two steps and generate what the host would say there.
    let sim: DB = structuredClone(db);
    for (let i = 0; i < 2; i++) {
      const s = nextStep(sim, now());
      if (!s || s.blocked) break;
      try { s.run(); } catch { break; }
      const line = lineFor(sim);
      if (line && !clipFor(render(db, line))) void audioFor(render(db, line));
    }
    sim = null!;
  }

  // ---- what everyone sees ----------------------------------------------------------------
  function publicState() {
    const s = displayState(db, now(), mediaUrl);
    s.host.cue = hostReady() ? cue : null;
    s.host.preload = hostReady() ? videos() : [];
    return s;
  }

  function adminState(): AdminState {
    const n = nextStep(db, now());
    const { audio, clips = {}, ...host } = db.host;
    return {
      config: db.config,
      players: [...db.players].sort((a, b) => a.seat - b.seat).map((p) => ({ ...p, photo: mediaUrl(p.photo, p.photoAt) })),
      missions: db.missions,
      game: db.game,
      host: { ...host, image: mediaUrl(db.host.image, db.host.imageAt), theme: mediaUrl(db.host.theme ?? null, db.host.themeAt), hasKey: !!db.secrets.elevenLabsKey, audioCount: Object.keys(audio).length,
        clipCount: Object.keys(clips).length, videoCount: Object.values(clips).filter((c) => c.video).length },
      display: publicState(),
      next: n ? { label: n.label, blocked: n.blocked } : null,
      canUndo: undo.length > 0,
      estimateMinutes: estimateMinutes(db),
      line: (() => { const l = lineFor(db); return l ? stripTags(render(db, l)) : null; })(),
    };
  }

  const clients = new Set<Response>();
  async function broadcast() {
    if (!clients.size) return;
    const payload = JSON.stringify(publicState());
    for (const res of clients) res.write(`event: state\ndata: ${payload}\n\n`);
  }
  // A real event, not a comment, so the TV can tell a quiet game from a dead connection.
  const keepAlive = setInterval(() => { for (const res of clients) res.write(`event: ping\ndata: ${now()}\n\n`); }, 15_000);
  keepAlive.unref();

  // ---- app -------------------------------------------------------------------------------
  const app = express();
  app.disable('x-powered-by');
  app.set('trust proxy', true);
  app.use(express.json({ limit: '200kb' }));

  const wrap = (fn: (req: Request, res: Response) => Promise<unknown>) =>
    (req: Request, res: Response, next: NextFunction) => { fn(req, res).catch(next); };
  const requireAdmin = (req: Request, res: Response, next: NextFunction) => {
    const h = req.headers.authorization ?? '';
    if (auth.verify(h.startsWith('Bearer ') ? h.slice(7) : undefined)) return next();
    res.status(401).json({ error: 'Please log in.' });
  };
  /** Admin endpoint that changes the game and answers with the new admin state. */
  const act = (fn: (req: Request) => unknown, o?: { undoable?: boolean }) =>
    wrap(async (req, res) => { await mutate(() => fn(req), o); res.json(adminState()); });

  const str = (v: unknown, max = 200) => (typeof v === 'string' ? v.trim().slice(0, max) : '');
  const ids = (v: unknown) => (Array.isArray(v) ? v.filter((x): x is string => typeof x === 'string') : []);
  const optId = (v: unknown) => (typeof v === 'string' && v ? v : null);

  // public
  app.get('/api/health', (_req, res) => { res.json({ ok: true }); });
  app.get('/api/public/state', (_req, res) => { res.set('Cache-Control', 'no-store').json(publicState()); });
  app.get('/api/public/stream', (req, res) => {
    res.set({ 'Content-Type': 'text/event-stream', 'Cache-Control': 'no-store', Connection: 'keep-alive', 'X-Accel-Buffering': 'no' });
    res.flushHeaders();
    res.write(`retry: 2000\nevent: state\ndata: ${JSON.stringify(publicState())}\n\n`);
    clients.add(res);
    req.on('close', () => clients.delete(res));
  });
  app.get('/media/*path', wrap(async (req, res) => {
    const p = ([] as string[]).concat((req.params as { path: string | string[] }).path).join('/');
    if (!/^(photos|host|audio|music|scenes|clips)\/[\w.-]+$/.test(p)) return res.status(404).end();
    const m = await getMedia(p);
    if (!m) return res.status(404).end();
    res.set({ 'Content-Type': m.contentType, 'Cache-Control': 'public, max-age=31536000, immutable', 'Accept-Ranges': 'bytes' });
    // Video players (Safari above all) ask for byte ranges.
    const range = /^bytes=(\d*)-(\d*)$/.exec(String(req.headers.range ?? ''));
    const size = m.data.length;
    if (range && (range[1] || range[2])) {
      const start = range[1] ? Number(range[1]) : Math.max(0, size - Number(range[2]));
      const end = range[1] && range[2] ? Math.min(Number(range[2]), size - 1) : size - 1;
      if (start >= size || start > end) return res.status(416).set('Content-Range', `bytes */${size}`).end();
      return res.status(206).set('Content-Range', `bytes ${start}-${end}/${size}`).send(m.data.subarray(start, end + 1));
    }
    res.send(m.data);
  }));

  // At most 20 wrong passwords a minute across everyone: guessing is hopeless, and the
  // facilitator waits a minute at worst. (Per-address limits are easy to dodge behind a proxy.)
  let wrong = { n: 0, since: 0 };
  app.post('/api/auth/login', (req, res) => {
    const t = now();
    if (t - wrong.since > 60_000) wrong = { n: 0, since: t };
    if (wrong.n >= 20) return void res.status(429).json({ error: 'Too many tries. Wait a minute.' });
    if (!auth.check(req.body?.password)) {
      wrong.n++;
      return void res.status(401).json({ error: 'Wrong password.' });
    }
    res.json({ token: auth.issue() });
  });

  // admin
  const admin = express.Router();
  admin.use(requireAdmin);
  admin.get('/state', (_req, res) => { res.json(adminState()); });

  admin.post('/next', act(() => {
    const s = nextStep(db, now());
    if (!s) throw new RuleError('The game is over.');
    s.run();
  }));
  admin.post('/undo', wrap(async (_req, res) => {
    await mutate(async () => {
      const last = undo.pop();
      if (!last) throw new RuleError('Nothing to undo.');
      restore(last);
      await store.saveUndo(undo);
    }, { undoable: false });
    res.json(adminState());
  }));

  // players
  admin.post('/players', act((req) => {
    const name = str(req.body?.name, 40);
    if (!name) throw new RuleError('Give the player a name.', 400);
    if (db.game.phase !== 'lobby') throw new RuleError('Players can only join before the game begins.');
    if (db.players.some((p) => p.name.toLowerCase() === name.toLowerCase())) throw new RuleError(`${name} is already playing.`, 400);
    const seat = Math.max(0, ...db.players.map((p) => p.seat)) + 1;
    db.players.push({
      id: newId(), name, seat, photo: null, canBeTraitor: true, role: 'faithful', fate: 'playing',
      shield: false, dagger: false, revealed: false,
    });
  }));
  admin.post('/players/sample', act(() => {
    if (db.game.phase !== 'lobby') throw new RuleError('Only before the game begins.');
    const taken = new Set(db.players.map((p) => p.name.toLowerCase()));
    let seat = Math.max(0, ...db.players.map((p) => p.seat));
    for (const name of SAMPLE_NAMES) {
      if (db.players.length >= 18) break;
      if (taken.has(name.toLowerCase())) continue;
      db.players.push({
        id: newId(), name, seat: ++seat, photo: null, canBeTraitor: true, role: 'faithful', fate: 'playing',
        shield: false, dagger: false, revealed: false,
      });
    }
  }));
  admin.patch('/players/:id', act((req) => {
    const p = player(db, String(req.params.id));
    const b = req.body ?? {};
    if (b.name !== undefined) {
      const name = str(b.name, 40);
      if (!name) throw new RuleError('Give the player a name.', 400);
      if (db.players.some((x) => x.id !== p.id && x.name.toLowerCase() === name.toLowerCase())) throw new RuleError(`${name} is already playing.`, 400);
      p.name = name;
    }
    if (typeof b.canBeTraitor === 'boolean') {
      if (!b.canBeTraitor && p.role === 'traitor') throw new RuleError(`${p.name} is already a Traitor.`);
      p.canBeTraitor = b.canBeTraitor;
    }
    if (typeof b.shield === 'boolean') p.shield = b.shield;
    if (typeof b.dagger === 'boolean') p.dagger = b.dagger;
  }));
  /** Someone has to go mid-game: out, without revealing who they were. */
  admin.post('/players/:id/leave', act((req) => leaveGame(db, String(req.params.id), now())));
  admin.delete('/players/:id', act(async (req) => {
    if (db.game.phase !== 'lobby') throw new RuleError('Players can only leave before the game begins.');
    const p = player(db, String(req.params.id));
    // The photo file is kept: undo can bring the player back.
    db.players = db.players.filter((x) => x.id !== p.id);
  }));
  admin.post('/players/order', act((req) => {
    const order = ids(req.body?.ids);
    if (order.length !== db.players.length || !db.players.every((p) => order.includes(p.id))) {
      throw new RuleError('Send every player once.', 400);
    }
    order.forEach((id, i) => { player(db, id).seat = i + 1; });
  }));
  admin.put('/players/:id/photo', express.raw({ type: 'image/*', limit: '4mb' }), act(async (req) => {
    const p = player(db, String(req.params.id));
    const img = imageOf(req.body);
    const path = `photos/${p.id}-${now()}.${img.ext}`;
    await putMedia(path, req.body as Buffer, img.type);
    const old = p.photo;
    p.photo = path;
    p.photoAt = now();
    await dropMedia(old);
  }, { undoable: false }));
  admin.delete('/players/:id/photo', act(async (req) => {
    const p = player(db, String(req.params.id));
    const old = p.photo;
    p.photo = null;
    await dropMedia(old);
  }, { undoable: false }));

  // the game
  admin.post('/traitors', act((req) => setTraitors(db, ids(req.body?.ids))));
  admin.post('/traitors/random', act(() => randomTraitors(db, rand)));
  admin.post('/victims', act((req) => setVictims(db, ids(req.body?.ids))));
  admin.post('/answer', act((req) => markAnswer(db, !!req.body?.right, now())));
  admin.post('/recalled', act((req) => setRecalled(db, Number(req.body?.n))));
  admin.post('/found', act((req) => setFound(db, optId(req.body?.id))));
  admin.post('/prize', act((req) => setPrize(db, optId(req.body?.id))));
  admin.post('/vote', act((req) => castVote(db, str(req.body?.voter), str(req.body?.target))));
  admin.post('/vote/undo', act(() => undoVote(db)));
  admin.post('/lots', act(() => drawLots(db, rand)));
  admin.post('/banish', act((req) => chooseBanished(db, str(req.body?.id))));
  admin.post('/endvote', act((req) => castEndVote(db, str(req.body?.voter), req.body?.choice === 'end' ? 'end' : 'banish')));
  admin.post('/endvote/undo', act(() => undoEndVote(db)));
  admin.post('/timer', act((req) => {
    if (req.body?.end) endTimer(db, now());
    else addTime(db, Math.max(5, Math.min(600, Number(req.body?.add) || 30)), now());
  }, { undoable: false }));
  admin.post('/gallery', act((req) => { db.game.gallery = !!req.body?.on; }, { undoable: false }));
  admin.post('/finale', act(() => forceFinale(db, now())));
  admin.post('/reset', act(() => resetGame(db)));

  // settings and missions
  admin.put('/config', act((req) => { db.config = cleanConfig(db, req.body ?? {}); }, { undoable: false }));
  admin.post('/missions', act((req) => {
    const m = cleanMission({ ...(req.body ?? {}), id: `m-${newId()}` });
    db.missions.push(m);
  }, { undoable: false }));
  admin.put('/missions/:id', act((req) => {
    const i = db.missions.findIndex((m) => m.id === req.params.id);
    if (i < 0) throw new RuleError('No such mission.', 404);
    if (db.game.mission?.missionId === req.params.id && db.game.phase === 'mission') throw new RuleError('That mission is being played right now.');
    db.missions[i] = cleanMission({ ...req.body, id: db.missions[i].id });
  }, { undoable: false }));
  admin.delete('/missions/:id', act((req) => {
    if (db.game.mission?.missionId === req.params.id && db.game.phase === 'mission') throw new RuleError('That mission is being played right now.');
    db.missions = db.missions.filter((m) => m.id !== req.params.id);
    if (PRESET_MISSIONS.some((m) => m.id === req.params.id)) db.removedPresets = [...(db.removedPresets ?? []), String(req.params.id)];
    db.config.missionPlan = db.config.missionPlan.map((id) => (id === req.params.id ? '' : id));
  }, { undoable: false }));

  // host
  const hostView = () => ({
    models: MODELS,
    lines: Object.entries(LINES).map(([id, l]) => ({ id, label: l.label, template: l.template, override: db.host.overrides[id] ?? null })),
    prepare: { ...prep },
    current: cue?.text ?? null,
  });
  let prep = { running: false, done: 0, total: 0, failed: 0 };
  admin.get('/host', (_req, res) => { res.json(hostView()); });
  admin.put('/host', act((req) => {
    const b = req.body ?? {};
    if (typeof b.enabled === 'boolean') {
      if (b.enabled && !db.host.voiceId && !hasClips()) throw new RuleError('Choose a voice, or upload the host’s clips, first.');
      db.host.enabled = b.enabled;
      cueStep = ''; // announce the current step when switched on
    }
    if (typeof b.voiceId === 'string') { db.host.voiceId = str(b.voiceId, 64); db.host.voiceName = str(b.voiceName, 80); }
    if (typeof b.modelId === 'string' && MODELS.some((m) => m.id === b.modelId)) db.host.modelId = b.modelId;
  }, { undoable: false }));
  admin.put('/host/key', wrap(async (req, res) => {
    const key = str(req.body?.key, 200);
    if (key) await listVoices(key); // check it works before saving
    db.secrets.elevenLabsKey = key;
    await store.saveSecrets(db.secrets);
    res.json(adminState());
  }));
  admin.get('/host/voices', wrap(async (_req, res) => {
    if (!db.secrets.elevenLabsKey) throw new RuleError('Add your ElevenLabs API key first.', 400);
    res.json({ voices: await listVoices(db.secrets.elevenLabsKey) });
  }));
  admin.put('/host/lines/:id', act((req) => {
    const id = String(req.params.id);
    if (!LINES[id]) throw new RuleError('No such line.', 404);
    const t = str(req.body?.template, 1000);
    if (t && t !== LINES[id].template) db.host.overrides[id] = t; else delete db.host.overrides[id];
  }, { undoable: false }));
  admin.post('/host/prepare', wrap(async (_req, res) => {
    if (!db.host.voiceId || (!db.secrets.elevenLabsKey && !opts.tts)) throw new RuleError('Add your API key and choose a voice first.');
    if (!prep.running) {
      const texts = [...new Set(allLines(db).map((l) => render(db, l)))];
      prep = { running: true, done: 0, total: texts.length, failed: 0 };
      void (async () => {
        const work = [...texts];
        await Promise.all([0, 1, 2].map(async () => {
          for (let t = work.shift(); t !== undefined; t = work.shift()) {
            if (!(await audioFor(t))) prep.failed++;
            prep.done++;
          }
        }));
        prep.running = false;
      })();
    }
    res.json(hostView());
  }));
  admin.post('/host/say', wrap(async (req, res) => {
    const text = str(req.body?.text, 600);
    if (!text) throw new RuleError('Type what the host should say.', 400);
    if (!hostReady()) throw new RuleError('Switch the host on first.');
    if (!clipFor(text) && !liveReady()) throw new RuleError('There is no clip of that line, and no live voice to say it.');
    say(text, null);
    await broadcast();
    res.json(hostView());
  }));
  admin.post('/host/replay', wrap(async (_req, res) => {
    if (!hostReady()) throw new RuleError('Switch the host on first.');
    const line = lineFor(db);
    if (!line) throw new RuleError('The host has nothing to say at this step.');
    say(render(db, line), stepKey());
    await broadcast();
    res.json(hostView());
  }));
  admin.post('/host/stop', wrap(async (_req, res) => {
    cue = { id: ++cueSeq, at: now(), url: '', text: '' };
    await broadcast();
    res.json(hostView());
  }));
  // Pre-made clips: the voice for every line, and a video of the host for the big moments.
  const scriptView = () => script(db).map((l) => {
    const c = db.host.clips?.[l.key];
    return { ...l, audio: c ? mediaUrl(c.audio) : null, videoUrl: c?.video ? mediaUrl(c.video, c.videoAt) : null };
  });
  const scriptLine = (key: unknown) => {
    const l = script(db).find((x) => x.key === key);
    if (!l) throw new RuleError('That line is not in tonight’s script. (Was it rewritten?)', 404);
    return l;
  };
  admin.get('/host/script', (_req, res) => {
    const lines = scriptView();
    const keys = new Set(lines.map((l) => l.key));
    res.json({ lines, unused: Object.keys(db.host.clips ?? {}).filter((k) => !keys.has(k)).length });
  });
  admin.put('/host/clips/:key/audio', express.raw({ type: ['audio/*', 'application/octet-stream'], limit: '10mb' }), act(async (req) => {
    const l = scriptLine(req.params.key);
    const a = audioOf(req.body);
    const p = `clips/${l.key}-${now()}.${a.ext}`;
    await putMedia(p, req.body as Buffer, a.type);
    const old = db.host.clips?.[l.key];
    db.host.clips = { ...db.host.clips, [l.key]: { text: l.text, audio: p, at: now() } }; // new voice: the old video no longer matches
    await dropMedia(old?.audio ?? null);
    await dropMedia(old?.video ?? null);
  }, { undoable: false }));
  admin.put('/host/clips/:key/video', express.raw({ type: ['video/*', 'application/octet-stream'], limit: '60mb' }), act(async (req) => {
    const l = scriptLine(req.params.key);
    const c = db.host.clips?.[l.key];
    if (!c) throw new RuleError('Upload the voice for this line first: the video is made from it.', 409);
    const v = videoOf(req.body);
    const p = `clips/${l.key}-${now()}.${v.ext}`;
    await putMedia(p, req.body as Buffer, v.type);
    const old = c.video ?? null;
    db.host.clips = { ...db.host.clips, [l.key]: { ...c, video: p, videoAt: now() } };
    await dropMedia(old);
  }, { undoable: false }));
  admin.delete('/host/clips/:key/video', act(async (req) => {
    const c = db.host.clips?.[String(req.params.key)];
    if (!c) return;
    const old = c.video ?? null;
    db.host.clips = { ...db.host.clips, [String(req.params.key)]: { ...c, video: null } };
    await dropMedia(old);
  }, { undoable: false }));
  admin.delete('/host/clips/:key', act(async (req) => {
    const key = String(req.params.key);
    const c = db.host.clips?.[key];
    if (!c) return;
    const { [key]: _gone, ...rest } = db.host.clips ?? {};
    db.host.clips = rest;
    await dropMedia(c.audio);
    await dropMedia(c.video ?? null);
  }, { undoable: false }));
  admin.put('/host/image', express.raw({ type: 'image/*', limit: '6mb' }), act(async (req) => {
    const img = imageOf(req.body);
    const p = `host/host-${now()}.${img.ext}`;
    await putMedia(p, req.body as Buffer, img.type);
    const old = db.host.image;
    db.host.image = p;
    db.host.imageAt = now();
    await dropMedia(old);
  }, { undoable: false }));
  admin.put('/scenes/:key', express.raw({ type: 'image/*', limit: '8mb' }), act(async (req) => {
    const key = sceneKey(req.params.key);
    const img = imageOf(req.body);
    const p = `scenes/${key}-${now()}.${img.ext}`;
    await putMedia(p, req.body as Buffer, img.type);
    const old = db.scenes?.[key]?.path ?? null;
    db.scenes = { ...db.scenes, [key]: { path: p, at: now() } };
    await dropMedia(old);
  }, { undoable: false }));
  admin.delete('/scenes/:key', act(async (req) => {
    const key = sceneKey(req.params.key);
    const old = db.scenes?.[key]?.path ?? null;
    const { [key]: _gone, ...rest } = db.scenes ?? {};
    db.scenes = rest;
    await dropMedia(old);
  }, { undoable: false }));
  admin.put('/host/theme', express.raw({ type: ['audio/*', 'application/octet-stream'], limit: '20mb' }), act(async (req) => {
    const a = audioOf(req.body);
    const p = `music/theme-${now()}.${a.ext}`;
    await putMedia(p, req.body as Buffer, a.type);
    const old = db.host.theme ?? null;
    db.host.theme = p;
    db.host.themeAt = now();
    await dropMedia(old);
  }, { undoable: false }));
  admin.delete('/host/theme', act(async () => {
    const old = db.host.theme ?? null;
    db.host.theme = null;
    await dropMedia(old);
  }, { undoable: false }));
  admin.delete('/host/image', act(async () => {
    const old = db.host.image;
    db.host.image = null;
    await dropMedia(old);
  }, { undoable: false }));

  app.use('/api/admin', admin);

  // web
  if (opts.webDir && existsSync(opts.webDir)) {
    const dir = opts.webDir;
    app.use(express.static(dir, { index: false, maxAge: '1h' }));
    app.get(['/display', '/display/'], (_req, res) => res.sendFile(path.join(dir, 'display', 'index.html')));
    app.get(['/admin', '/admin/'], (_req, res) => res.sendFile(path.join(dir, 'admin', 'index.html')));
    app.get(['/print', '/print/'], (_req, res) => res.sendFile(path.join(dir, 'print', 'index.html')));
    app.get('/', (_req, res) => res.sendFile(path.join(dir, 'index.html')));
  }

  app.use((err: unknown, _req: Request, res: Response, _next: NextFunction) => {
    if (err instanceof RuleError) return void res.status(err.status).json({ error: err.message });
    const status = (err as { status?: number }).status;
    if (status === 413) return void res.status(413).json({ error: 'That file is too big.' });
    console.error(err);
    res.status(500).json({ error: 'Something went wrong on the server.' });
  });

  return { app, db, close: () => { clearInterval(keepAlive); for (const c of clients) c.end(); } };
}

// ---- input checking -------------------------------------------------------------------------

function sceneKey(k: unknown): SceneKey {
  const hit = SCENES.find((x) => x.key === k);
  if (!hit) throw new RuleError('There is no such room.', 404);
  return hit.key;
}

/** The kinds of music file a browser will play: MP3, AAC/M4A, Ogg and WAV, judged by their first bytes. */
function audioOf(body: unknown): { ext: string; type: string } {
  if (!Buffer.isBuffer(body) || body.length < 16) throw new RuleError('Send an MP3, M4A, OGG or WAV file.', 400);
  if (body.subarray(0, 3).toString() === 'ID3' || (body[0] === 0xff && (body[1] & 0xe0) === 0xe0 && (body[1] & 0x06) !== 0)) return { ext: 'mp3', type: 'audio/mpeg' };
  if (body.subarray(4, 8).toString() === 'ftyp') return { ext: 'm4a', type: 'audio/mp4' };
  if (body.subarray(0, 4).toString() === 'OggS') return { ext: 'ogg', type: 'audio/ogg' };
  if (body.subarray(0, 4).toString() === 'RIFF' && body.subarray(8, 12).toString() === 'WAVE') return { ext: 'wav', type: 'audio/wav' };
  throw new RuleError('Send an MP3, M4A, OGG or WAV file.', 400);
}

function videoOf(body: unknown): { ext: string; type: string } {
  if (!Buffer.isBuffer(body) || body.length < 16) throw new RuleError('Send a WebM or MP4 video.', 400);
  if (body.subarray(0, 4).equals(Buffer.from([0x1a, 0x45, 0xdf, 0xa3]))) return { ext: 'webm', type: 'video/webm' };
  if (body.subarray(4, 8).toString() === 'ftyp') return { ext: 'mp4', type: 'video/mp4' };
  throw new RuleError('Send a WebM or MP4 video.', 400);
}

function imageOf(body: unknown): { ext: string; type: string } {
  if (!Buffer.isBuffer(body) || body.length < 12) throw new RuleError('Send a photo (JPEG, PNG or WebP).', 400);
  if (body[0] === 0xff && body[1] === 0xd8) return { ext: 'jpg', type: 'image/jpeg' };
  if (body.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))) return { ext: 'png', type: 'image/png' };
  if (body.subarray(0, 4).toString() === 'RIFF' && body.subarray(8, 12).toString() === 'WEBP') return { ext: 'webp', type: 'image/webp' };
  throw new RuleError('Send a photo (JPEG, PNG or WebP).', 400);
}

const int = (v: unknown, min: number, max: number, fallback: number) => {
  const n = Math.round(Number(v));
  return Number.isFinite(n) ? Math.max(min, Math.min(max, n)) : fallback;
};
const text = (v: unknown, max: number, fallback: string) => (typeof v === 'string' ? v.trim().slice(0, max) : fallback);

function cleanConfig(db: DB, b: Partial<Config>): Config {
  const c = db.config;
  const started = db.game.phase !== 'lobby';
  const next: Config = {
    title: text(b.title, 60, c.title) || c.title,
    subtitle: text(b.subtitle, 80, c.subtitle),
    traitors: b.traitors === undefined ? c.traitors : int(b.traitors, 1, 6, c.traitors),
    days: b.days === undefined ? c.days : int(b.days, 1, 6, c.days),
    doubleMurderDay: b.doubleMurderDay === undefined ? c.doubleMurderDay : int(b.doubleMurderDay, 0, 6, c.doubleMurderDay),
    missionPlan: Array.isArray(b.missionPlan) ? b.missionPlan.slice(0, 6).map((x) => (typeof x === 'string' ? x : '')) : c.missionPlan,
    discussSeconds: b.discussSeconds === undefined ? c.discussSeconds : int(b.discussSeconds, 30, 1200, c.discussSeconds),
    writeSeconds: b.writeSeconds === undefined ? c.writeSeconds : int(b.writeSeconds, 10, 180, c.writeSeconds),
    meetSeconds: b.meetSeconds === undefined ? c.meetSeconds : int(b.meetSeconds, 5, 60, c.meetSeconds),
    endgameRule: b.endgameRule === 'majority' || b.endgameRule === 'unanimous' ? b.endgameRule : c.endgameRule,
    potStart: b.potStart === undefined ? c.potStart : int(b.potStart, 0, 10000, c.potStart),
    coinName: text(b.coinName, 30, c.coinName) || c.coinName,
    snow: typeof b.snow === 'boolean' ? b.snow : c.snow,
    ambience: typeof b.ambience === 'boolean' ? b.ambience : c.ambience,
    theme: typeof b.theme === 'boolean' ? b.theme : c.theme,
    venue: b.venue === undefined ? c.venue : text(b.venue, 40, ''),
  };
  if (started && next.traitors !== c.traitors) throw new RuleError('The number of Traitors is fixed once the game begins.');
  if (started && next.days !== c.days && db.game.day > next.days) throw new RuleError('The game is already past that day.');
  if (!started) db.game.pot = next.potStart;
  return next;
}

function cleanMission(b: Partial<Mission> & { id: string }): Mission {
  const kind = b.kind === 'memory' || b.kind === 'hunt' ? b.kind : 'quiz';
  const prize = b.prize === 'shield' || b.prize === 'dagger' ? b.prize : 'none';
  const m: Mission = {
    id: b.id, kind, prize, edited: true,
    name: text(b.name, 60, '') || 'New mission',
    blurb: text(b.blurb, 600, ''),
    coins: int(b.coins, 0, 1000, 1),
    seconds: int(b.seconds, 5, 900, kind === 'hunt' ? 120 : 25),
  };
  if (kind === 'quiz') {
    m.questions = (Array.isArray(b.questions) ? b.questions : []).slice(0, 20).map((q) => {
      const options = (Array.isArray(q?.options) ? q.options : []).slice(0, 4).map((o) => text(o, 80, ''));
      while (options.length < 2) options.push('');
      return { q: text(q?.q, 240, ''), options, answer: int(q?.answer, 0, options.length - 1, 0) };
    });
  }
  if (kind === 'memory') {
    m.items = (Array.isArray(b.items) ? b.items : []).map((i) => text(i, 40, '')).filter(Boolean).slice(0, 30);
  }
  return m;
}

export type { Player };
