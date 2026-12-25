// The game: a pure state machine over the DB. The server serialises every call and persists the result.
import { DEFAULT_PLAN, PRESET_MISSIONS } from '../shared/missions.ts';
import { ruleCards } from '../shared/rules.ts';
import type { SceneKey,
  Config, DisplayState, Game, HostSettings, Mission, MissionRun, Player, PublicMission, PublicPlayer,
  PublicTable, RoundTable, Timer, Vote,
} from '../shared/types.ts';

export interface Secrets {
  elevenLabsKey: string;
}

export interface DB {
  config: Config;
  players: Player[];
  missions: Mission[];
  game: Game;
  host: HostSettings;
  secrets: Secrets;
  /** Ready-made missions the facilitator deleted, so they are not added back. */
  removedPresets?: string[];
  /** Photos of the house by room: object path and upload time. */
  scenes?: Partial<Record<SceneKey, { path: string; at: number }>>;
}

export class RuleError extends Error {
  status: number;
  constructor(message: string, status = 409) {
    super(message);
    this.status = status;
  }
}

export const DEFAULT_CONFIG: Config = {
  title: 'The Traitors',
  subtitle: 'A Christmas Special',
  traitors: 3,
  days: 3,
  doubleMurderDay: 2,
  missionPlan: [...DEFAULT_PLAN],
  discussSeconds: 120,
  writeSeconds: 30,
  meetSeconds: 15,
  endgameRule: 'unanimous',
  potStart: 10,
  coinName: 'gold coins',
  snow: true,
  ambience: true,
  theme: true,
  venue: 'Fordyce Castle',
};

export function newGame(config: Config): Game {
  return {
    phase: 'lobby', step: 'lobby', day: 1, pot: config.potStart, timer: null, slide: 0,
    victims: [], murdered: [], foiled: 0, mission: null, table: null, endVotes: [],
    revealOrder: [], revealed: 0, winner: null, gallery: false, log: [],
  };
}

export function emptyHost(): HostSettings {
  return {
    enabled: false, voiceId: '', voiceName: '', modelId: 'eleven_v3', image: null, audio: {}, overrides: {}, clips: {},
  };
}

export function emptyDB(): DB {
  const config = structuredClone(DEFAULT_CONFIG);
  return {
    config,
    players: [],
    missions: structuredClone(PRESET_MISSIONS),
    game: newGame(config),
    host: emptyHost(),
    secrets: { elevenLabsKey: '' },
  };
}

// ---- helpers -------------------------------------------------------------------------------

export const bySeat = (a: Player, b: Player) => a.seat - b.seat;
export const alive = (db: DB) => db.players.filter((p) => p.fate === 'playing').sort(bySeat);
export const aliveFaithful = (db: DB) => alive(db).filter((p) => p.role === 'faithful');
export const aliveTraitors = (db: DB) => alive(db).filter((p) => p.role === 'traitor');
export const isFinalDay = (db: DB) => db.game.day > db.config.days;

export function player(db: DB, id: string): Player {
  const p = db.players.find((x) => x.id === id);
  if (!p) throw new RuleError('No such player.', 404);
  return p;
}

export function missionFor(db: DB, day: number): Mission | null {
  if (day > db.config.days) return null;
  const id = db.config.missionPlan[day - 1];
  return (id && db.missions.find((m) => m.id === id)) || null;
}

export function currentMission(db: DB): Mission | null {
  const run = db.game.mission;
  return (run && db.missions.find((m) => m.id === run.missionId)) || null;
}

export function victimsNeeded(db: DB): number {
  const n = db.game.day === db.config.doubleMurderDay ? 2 : 1;
  return Math.min(n, aliveFaithful(db).length);
}

/** Who still has to show their slate at the round table (in seat order). */
export function tableVoters(db: DB): Player[] {
  const t = db.game.table;
  if (!t) return [];
  return alive(db).filter((p) => !t.candidates || !t.candidates.includes(p.id));
}

export function tableTargets(db: DB, voter?: string): Player[] {
  const t = db.game.table;
  if (!t) return [];
  return alive(db).filter((p) => p.id !== voter && (!t.candidates || t.candidates.includes(p.id)));
}

export function tally(votes: Vote[]): { id: string; votes: number }[] {
  const m = new Map<string, number>();
  for (const v of votes) m.set(v.target, (m.get(v.target) ?? 0) + v.weight);
  return [...m.entries()].map(([id, n]) => ({ id, votes: n })).sort((a, b) => b.votes - a.votes);
}

export function leaders(votes: Vote[]): string[] {
  const t = tally(votes);
  if (!t.length) return [];
  return t.filter((x) => x.votes === t[0].votes).map((x) => x.id);
}

function nextVoter(db: DB): Player | null {
  const t = db.game.table;
  if (!t) return null;
  return tableVoters(db).find((p) => !t.votes.some((v) => v.voter === p.id)) ?? null;
}

function nextEndVoter(db: DB): Player | null {
  return alive(db).find((p) => !db.game.endVotes.some((v) => v.voter === p.id)) ?? null;
}

export function endDecision(db: DB): 'end' | 'banish' {
  const votes = db.game.endVotes;
  const ends = votes.filter((v) => v.choice === 'end').length;
  if (db.config.endgameRule === 'majority') return ends * 2 > votes.length ? 'end' : 'banish';
  return ends === votes.length && votes.length > 0 ? 'end' : 'banish';
}

function missionEarned(m: Mission, run: MissionRun): number {
  switch (m.kind) {
    case 'quiz': return run.answers.filter(Boolean).length * m.coins;
    case 'memory': return Math.min(run.recalled ?? 0, m.items?.length ?? 0) * m.coins;
    case 'hunt': return run.found ? m.coins : 0;
  }
}

/** Seconds the current step runs for, or null for an untimed step. */
function stepSeconds(db: DB): number | null {
  const { phase, step } = db.game;
  const c = db.config;
  const m = currentMission(db);
  if (phase === 'selection' && step === 'meet') return c.meetSeconds;
  if (phase === 'mission' && m) {
    if (step === 'question' || step === 'memorise' || step === 'hunt') return m.seconds;
    if (step === 'recall') return 60;
  }
  if (phase === 'roundtable' && step === 'discuss') return db.game.table?.again ? 60 : c.discussSeconds;
  if ((phase === 'roundtable' || phase === 'endgame') && step === 'write') return c.writeSeconds;
  return null;
}

function go(db: DB, phase: Game['phase'], step: string, now: number) {
  db.game.phase = phase;
  db.game.step = step;
  const s = stepSeconds(db);
  db.game.timer = s ? { endsAt: now + s * 1000, seconds: s } : null;
}

function newTable(again: boolean): RoundTable {
  return { ballot: 1, candidates: null, votes: [], banished: null, lots: false, again };
}

/** After breakfast (or the selection on day 1): the mission, then the round table. */
function startDay(db: DB, now: number) {
  const m = missionFor(db, db.game.day);
  if (m) {
    db.game.mission = { missionId: m.id, index: 0, answers: [], recalled: null, found: null, prizeTo: null, earned: 0 };
    go(db, 'mission', 'intro', now);
  } else {
    db.game.mission = null;
    db.game.table = newTable(false);
    go(db, 'roundtable', 'gather', now);
  }
}

function startFinale(db: DB, now: number) {
  db.game.revealOrder = alive(db).map((p) => p.id);
  db.game.revealed = 0;
  db.game.winner = null;
  db.game.table = null;
  go(db, 'finale', 'reveal', now);
}

export function winner(db: DB): 'faithful' | 'traitors' {
  return aliveTraitors(db).length ? 'traitors' : 'faithful';
}

// ---- the big button -----------------------------------------------------------------------

export interface Step {
  label: string;
  /** Why it cannot move on yet. */
  blocked: string | null;
  run: () => void;
}

/** What NEXT does from here. Null when the game is over. */
export function nextStep(db: DB, now: number): Step | null {
  const g = db.game;
  const c = db.config;
  const ok = (label: string, run: () => void): Step => ({ label, blocked: null, run });
  const wait = (label: string, blocked: string): Step => ({ label, blocked, run: () => { throw new RuleError(blocked); } });

  switch (g.phase) {
    case 'lobby': {
      const n = db.players.length;
      if (n < 4) return wait('Begin the game', 'Add at least four players first.');
      if (c.traitors < 1 || c.traitors >= n / 2) return wait('Begin the game', 'The number of Traitors must be at least one and fewer than half the players.');
      return ok('Begin the game', () => go(db, 'welcome', 'title', now));
    }

    case 'welcome': {
      const cards = ruleCards(c).length;
      if (g.step === 'title') return ok('Explain the rules', () => { g.slide = 0; go(db, 'welcome', 'rules', now); });
      if (g.slide < cards - 1) return ok('Next rule', () => { g.slide++; });
      return ok('Choose the Traitors', () => go(db, 'selection', 'blindfolds', now));
    }

    case 'selection':
      switch (g.step) {
        case 'blindfolds': return ok('Begin the selection', () => go(db, 'selection', 'tap', now));
        case 'tap': {
          const t = db.players.filter((p) => p.role === 'traitor').length;
          if (t !== c.traitors) return wait('Traitors, look up', `Choose ${c.traitors} Traitors in the panel above (${t} chosen).`);
          return ok('Traitors, look up', () => go(db, 'selection', 'meet', now));
        }
        case 'meet': return ok('Traitors, eyes closed', () => go(db, 'selection', 'hide', now));
        case 'hide': return ok('Blindfolds off', () => go(db, 'selection', 'unmask', now));
        default: return ok(missionFor(db, g.day) ? 'Go to the mission' : 'Go to the round table', () => startDay(db, now));
      }

    case 'breakfast':
      if (g.step === 'gather') return ok('Reveal the night', () => go(db, 'breakfast', 'reveal', now));
      if (!aliveFaithful(db).length) return ok('The final reveal', () => startFinale(db, now));
      return ok(isFinalDay(db) ? 'The final round table' : missionFor(db, g.day) ? 'Go to the mission' : 'Go to the round table',
        () => startDay(db, now));

    case 'mission': {
      const m = currentMission(db);
      const run = g.mission;
      if (!m || !run) return ok('Go to the round table', () => { g.table = newTable(false); go(db, 'roundtable', 'gather', now); });
      const toResult = () => {
        run.earned = missionEarned(m, run);
        g.pot += run.earned;
        if (m.kind === 'hunt' && m.prize !== 'none') run.prizeTo = run.found;
        g.log.push({ day: g.day, at: now, kind: 'mission', note: `${m.name}: +${run.earned}` });
        go(db, 'mission', 'result', now);
      };
      switch (g.step) {
        case 'intro':
          if (m.kind === 'quiz') {
            if (!m.questions?.length) return wait('Start the mission', 'This quiz has no questions. Add some in Missions.');
            return ok('First question', () => { run.index = 0; go(db, 'mission', 'question', now); });
          }
          if (m.kind === 'memory') return ok('Show the banquet', () => go(db, 'mission', 'memorise', now));
          return ok('Start the search', () => go(db, 'mission', 'hunt', now));
        case 'question': return wait('Reveal the answer', 'Did the room get it right? Tap Right or Wrong.');
        case 'answer':
          if (run.index < (m.questions?.length ?? 0) - 1) {
            return ok('Next question', () => { run.index++; go(db, 'mission', 'question', now); });
          }
          return ok('Mission result', toResult);
        case 'memorise': return ok('Cover the banquet', () => go(db, 'mission', 'recall', now));
        case 'recall': return ok('Show the answers', () => go(db, 'mission', 'score', now));
        case 'score':
          if (run.recalled === null) return wait('Mission result', 'Enter how many items the room remembered.');
          return ok('Mission result', toResult);
        case 'hunt': return ok('Stop the search', () => go(db, 'mission', 'found', now));
        case 'found': return ok(run.found ? 'Mission result' : 'Nobody found it', toResult);
        default:
          return ok('Go to the round table', () => {
            if (run.prizeTo && m.prize !== 'none') {
              const p = player(db, run.prizeTo);
              if (m.prize === 'shield') p.shield = true; else p.dagger = true;
              g.log.push({ day: g.day, at: now, kind: m.prize, playerId: p.id });
            }
            g.table = newTable(false);
            go(db, 'roundtable', 'gather', now);
          });
      }
    }

    case 'roundtable': {
      const t = g.table ?? (g.table = newTable(false));
      switch (g.step) {
        case 'gather': return ok('Start the discussion', () => go(db, 'roundtable', 'discuss', now));
        case 'discuss': return ok('Write your votes', () => go(db, 'roundtable', 'write', now));
        case 'write': return ok('Reveal the votes', () => go(db, 'roundtable', 'reveal', now));
        case 'reveal': {
          const left = tableVoters(db).length - t.votes.length;
          if (left > 0) return wait('Count the votes', `${left} ${left === 1 ? 'slate' : 'slates'} still to reveal.`);
          const top = leaders(t.votes);
          if (top.length === 1) return ok('Banish', () => { t.banished = top[0]; go(db, 'roundtable', 'banished', now); });
          if (t.ballot === 1) return ok('It’s a tie', () => go(db, 'roundtable', 'tie', now));
          // Lots are drawn between those still tied on the revote, not everyone tied the first time.
          return ok('Draw lots', () => { t.candidates = top; go(db, 'roundtable', 'lots', now); });
        }
        case 'tie':
          return ok('Revote', () => {
            t.candidates = leaders(t.votes);
            t.ballot = 2;
            t.votes = [];
            // When every player still in is tied there is nobody to revote: straight to lots.
            go(db, 'roundtable', tableVoters(db).length ? 'write' : 'lots', now);
          });
        case 'lots':
          if (!t.banished) return wait('Banish', 'Draw lots, or choose who is banished.');
          return ok('Banish', () => go(db, 'roundtable', 'banished', now));
        case 'banished':
          return ok('Reveal their role', () => {
            const p = player(db, t.banished!);
            p.fate = 'banished';
            p.outDay = g.day;
            p.revealed = true;
            p.shield = false;
            for (const x of db.players) x.dagger = false; // the dagger is spent at this round table
            g.log.push({ day: g.day, at: now, kind: 'banished', playerId: p.id });
            go(db, 'roundtable', 'role', now);
          });
        default:
          if (!aliveFaithful(db).length) return ok('The final reveal', () => startFinale(db, now));
          // A lone survivor has nobody left to banish.
          if (isFinalDay(db) && alive(db).length < 2) return ok('The final reveal', () => startFinale(db, now));
          if (isFinalDay(db)) return ok('End the game, or banish again?', () => { g.endVotes = []; go(db, 'endgame', 'ask', now); });
          return ok('Night falls', () => { g.victims = []; go(db, 'night', 'fall', now); });
      }
    }

    case 'night':
      switch (g.step) {
        case 'fall': return ok('Traitors, wake', () => go(db, 'night', 'traitors', now));
        case 'traitors': {
          const need = victimsNeeded(db);
          if (g.victims.length !== need) {
            return wait('Traitors, sleep', `Record the Traitors’ ${need === 2 ? 'two victims' : 'victim'} first.`);
          }
          return ok('Traitors, sleep', () => go(db, 'night', 'sleep', now));
        }
        default:
          return ok('Morning', () => {
            g.murdered = [];
            g.foiled = 0;
            for (const id of g.victims) {
              const p = player(db, id);
              if (p.shield) {
                g.foiled++;
                g.log.push({ day: g.day, at: now, kind: 'foiled', playerId: id });
              } else {
                p.fate = 'murdered';
                p.outDay = g.day;
                g.murdered.push(id);
                g.log.push({ day: g.day, at: now, kind: 'murder', playerId: id });
              }
            }
            for (const p of db.players) p.shield = false; // a shield lasts one night
            g.victims = [];
            g.day++;
            go(db, 'breakfast', 'gather', now);
          });
      }

    case 'endgame':
      switch (g.step) {
        case 'ask': return ok('Write your decision', () => go(db, 'endgame', 'write', now));
        case 'write': return ok('Reveal the decisions', () => go(db, 'endgame', 'reveal', now));
        case 'reveal': {
          const left = alive(db).length - g.endVotes.length;
          if (left > 0) return wait('The decision', `${left} still to reveal.`);
          return ok('The decision', () => go(db, 'endgame', 'decision', now));
        }
        default:
          if (endDecision(db) === 'end') return ok('The final reveal', () => startFinale(db, now));
          return ok('Banish again', () => { g.table = newTable(true); go(db, 'roundtable', 'discuss', now); });
      }

    case 'finale':
      if (g.step === 'reveal') {
        if (g.revealed < g.revealOrder.length) {
          const p = player(db, g.revealOrder[g.revealed]);
          return ok(`Reveal ${p.name}`, () => { p.revealed = true; g.revealed++; });
        }
        return ok('The winners', () => { g.winner = winner(db); go(db, 'finale', 'result', now); });
      }
      if (g.step === 'result') {
        return ok('Show every role', () => { for (const p of db.players) p.revealed = true; go(db, 'finale', 'credits', now); });
      }
      return null;
  }
}

// ---- facilitator actions ------------------------------------------------------------------

function need(cond: unknown, msg: string): asserts cond {
  if (!cond) throw new RuleError(msg);
}

const selectionOpen = (db: DB) =>
  db.game.phase === 'lobby' || db.game.phase === 'welcome' || (db.game.phase === 'selection' && ['blindfolds', 'tap'].includes(db.game.step));

export function setTraitors(db: DB, ids: string[]) {
  need(selectionOpen(db), 'The Traitors have already been chosen.');
  const set = new Set(ids);
  need(set.size <= db.config.traitors, `Choose at most ${db.config.traitors} Traitors.`);
  for (const id of set) need(player(db, id).fate === 'playing', `${player(db, id).name} has left the game.`);
  for (const id of set) need(player(db, id).canBeTraitor, `${player(db, id).name} is marked as not to be a Traitor.`);
  for (const p of db.players) p.role = set.has(p.id) ? 'traitor' : 'faithful';
}

export function randomTraitors(db: DB, rand = Math.random) {
  const pool = db.players.filter((p) => p.canBeTraitor && p.fate === 'playing');
  need(pool.length >= db.config.traitors, 'Not enough players can be a Traitor.');
  const picked: string[] = [];
  const left = [...pool];
  while (picked.length < db.config.traitors) picked.push(left.splice(Math.floor(rand() * left.length), 1)[0].id);
  setTraitors(db, picked);
}

export function setVictims(db: DB, ids: string[]) {
  const g = db.game;
  need(g.phase === 'night' && (g.step === 'traitors' || g.step === 'sleep'), 'Victims are chosen at night.');
  const n = victimsNeeded(db);
  const set = [...new Set(ids)];
  need(set.length <= n, n === 2 ? 'Choose two victims.' : 'Choose one victim.');
  for (const id of set) {
    const p = player(db, id);
    need(p.fate === 'playing', `${p.name} is not in the game.`);
    need(p.role === 'faithful', 'The Traitors cannot murder a Traitor.');
  }
  g.victims = set;
}

export function markAnswer(db: DB, right: boolean, now: number) {
  const g = db.game;
  need(g.phase === 'mission' && g.step === 'question' && g.mission, 'There is no question to mark.');
  g.mission.answers[g.mission.index] = right;
  go(db, 'mission', 'answer', now);
}

export function setRecalled(db: DB, n: number) {
  const g = db.game;
  const m = currentMission(db);
  need(g.phase === 'mission' && g.step === 'score' && g.mission && m, 'Not scoring a memory mission.');
  need(Number.isInteger(n) && n >= 0 && n <= (m.items?.length ?? 0), `Enter a number from 0 to ${m.items?.length ?? 0}.`);
  g.mission.recalled = n;
}

export function setFound(db: DB, id: string | null) {
  const g = db.game;
  need(g.phase === 'mission' && (g.step === 'found' || g.step === 'hunt') && g.mission, 'Not in a hunt.');
  if (id) need(player(db, id).fate === 'playing', 'That player is out of the game.');
  g.mission.found = id;
}

export function setPrize(db: DB, id: string | null) {
  const g = db.game;
  const m = currentMission(db);
  need(g.phase === 'mission' && g.step === 'result' && g.mission && m, 'The prize is given after the mission.');
  need(m.prize !== 'none', 'This mission has no prize.');
  if (id) need(player(db, id).fate === 'playing', 'That player is out of the game.');
  g.mission.prizeTo = id;
}

export function castVote(db: DB, voterId: string, targetId: string) {
  const g = db.game;
  const t = g.table;
  need(g.phase === 'roundtable' && g.step === 'reveal' && t, 'Votes are revealed at the round table.');
  const voter = player(db, voterId);
  need(tableVoters(db).some((p) => p.id === voterId), `${voter.name} does not vote on this ballot.`);
  need(!t.votes.some((v) => v.voter === voterId), `${voter.name} has already shown their slate.`);
  need(tableTargets(db, voterId).some((p) => p.id === targetId), 'They cannot vote for that player.');
  t.votes.push({ voter: voterId, target: targetId, weight: voter.dagger ? 2 : 1 });
}

export function undoVote(db: DB) {
  const t = db.game.table;
  need(db.game.phase === 'roundtable' && db.game.step === 'reveal' && t?.votes.length, 'No vote to take back.');
  t.votes.pop();
}

export function drawLots(db: DB, rand = Math.random) {
  const t = db.game.table;
  need(db.game.phase === 'roundtable' && db.game.step === 'lots' && t, 'Lots are drawn after a second tie.');
  const pool = t.candidates ?? leaders(t.votes);
  t.banished = pool[Math.floor(rand() * pool.length)];
  t.lots = true;
}

export function chooseBanished(db: DB, id: string) {
  const t = db.game.table;
  need(db.game.phase === 'roundtable' && db.game.step === 'lots' && t, 'Only after a second tie.');
  need((t.candidates ?? []).includes(id), 'Choose one of the tied players.');
  t.banished = id;
  t.lots = true;
}

export function castEndVote(db: DB, voterId: string, choice: 'end' | 'banish') {
  const g = db.game;
  need(g.phase === 'endgame' && g.step === 'reveal', 'Decisions are revealed in the endgame.');
  const p = player(db, voterId);
  need(p.fate === 'playing', `${p.name} is out of the game.`);
  need(!g.endVotes.some((v) => v.voter === voterId), `${p.name} has already revealed.`);
  g.endVotes.push({ voter: voterId, choice });
}

export function undoEndVote(db: DB) {
  need(db.game.phase === 'endgame' && db.game.step === 'reveal' && db.game.endVotes.length, 'Nothing to take back.');
  db.game.endVotes.pop();
}

export function addTime(db: DB, seconds: number, now: number) {
  const t = db.game.timer;
  need(t, 'There is no timer running.');
  const base = Math.max(t.endsAt, now);
  db.game.timer = { endsAt: base + seconds * 1000, seconds: t.seconds + seconds };
}

export function endTimer(db: DB, now: number) {
  need(db.game.timer, 'There is no timer running.');
  db.game.timer = { ...db.game.timer, endsAt: now };
}

/** A player has to go mid-game. Nobody waits for their slate any more, and their role stays a secret. */
export function leaveGame(db: DB, id: string, now: number) {
  const g = db.game;
  const p = player(db, id);
  need(g.phase !== 'lobby', 'Remove them from the list instead: the game has not begun.');
  need(g.phase !== 'finale', 'The game is being settled. They can stay in for the final reveal.');
  need(p.fate === 'playing', `${p.name} is already out of the game.`);
  const t = g.phase === 'roundtable' ? g.table : null;
  if (t) {
    need(!['banished', 'role'].includes(g.step) || t.banished !== id, `${p.name} is being banished anyway. Carry on.`);
    const tied = t.candidates ?? (g.step === 'tie' ? leaders(t.votes) : []);
    need(['banished', 'role'].includes(g.step) || !tied.includes(id), `${p.name} is in the tie. Settle that first, then mark them as left.`);
  }
  need(!(g.phase === 'night' && g.step === 'sleep' && g.victims.includes(id)), 'Press Morning first, then look at who is still in.');

  // Before the selection is over the Traitors can still be chosen again without them.
  if (selectionOpen(db)) p.role = 'faithful';
  p.fate = 'left';
  p.outDay = g.day;
  p.shield = false;
  p.dagger = false;
  g.log.push({ day: g.day, at: now, kind: 'left', playerId: id });

  g.victims = g.victims.filter((x) => x !== id);
  if (g.mission) {
    if (g.mission.prizeTo === id) g.mission.prizeTo = null;
    if (g.mission.found === id && g.step !== 'result') g.mission.found = null;
  }
  if (g.phase === 'endgame' && g.step === 'reveal') g.endVotes = g.endVotes.filter((v) => v.voter !== id);
  if (t && g.step === 'reveal') {
    // Their own slate goes, and so does any vote for them: those players choose again.
    t.votes = t.votes.filter((v) => v.voter !== id && v.target !== id);
  }
  if (selectionOpen(db) || g.phase === 'selection') return;
  if (alive(db).length < 2 || !aliveFaithful(db).length) { startFinale(db, now); return; }
  // Everyone still in is tied, so there is nobody to break the tie: straight to lots.
  if (t && t.ballot > 1 && (g.step === 'write' || g.step === 'reveal') && !tableVoters(db).length) go(db, 'roundtable', 'lots', now);
}

/** Escape hatch for a game running late: everyone left reveals now. */
export function forceFinale(db: DB, now: number) {
  need(!['lobby', 'welcome', 'selection', 'finale'].includes(db.game.phase), 'The game has not started yet, or is already over.');
  startFinale(db, now);
}

export function resetGame(db: DB) {
  db.game = newGame(db.config);
  for (const p of db.players) {
    p.role = 'faithful'; p.fate = 'playing'; p.outDay = undefined;
    p.shield = false; p.dagger = false; p.revealed = false;
  }
}

/** Rough running time in minutes for the planned game with this many players. */
export function estimateMinutes(db: DB): number {
  const c = db.config;
  let n = Math.max(db.players.length, 4);
  let secs = 180 + 150; // welcome and rules, the selection
  const table = (players: number, again: boolean) =>
    (again ? 60 : c.discussSeconds) + c.writeSeconds + players * 9 + 75;
  for (let day = 1; day <= c.days; day++) {
    if (day > 1) secs += 75; // breakfast
    const id = c.missionPlan[day - 1];
    const m = id ? db.missions.find((x) => x.id === id) : undefined;
    if (m?.kind === 'quiz') secs += 45 + (m.questions?.length ?? 0) * (m.seconds + 20);
    if (m?.kind === 'memory') secs += 45 + m.seconds + 60 + 60;
    if (m?.kind === 'hunt') secs += 60 + m.seconds;
    secs += table(n, false);
    n -= 1;
    secs += 120; // night
    n -= day === c.doubleMurderDay ? 2 : 1;
  }
  secs += 75 + table(n, false) + 60 + c.writeSeconds + n * 8; // final breakfast, round table, endgame
  secs += 60 + (n - 1) * 15 + 60; // final reveal
  return Math.round(secs / 60);
}

// ---- what the TV sees ---------------------------------------------------------------------

export type MediaUrl = (path: string | null, at?: number) => string | null;

export function displayState(db: DB, now: number, url: MediaUrl): DisplayState {
  const g = db.game;
  const c = db.config;
  // Until breakfast is revealed, last night's victims still look alive.
  const hidden = g.phase === 'breakfast' && g.step === 'gather' ? new Set(g.murdered) : new Set<string>();
  const players: PublicPlayer[] = [...db.players].sort(bySeat).map((p) => ({
    id: p.id, name: p.name, seat: p.seat, photo: url(p.photo, p.photoAt),
    fate: hidden.has(p.id) ? 'playing' : p.fate, outDay: hidden.has(p.id) ? undefined : p.outDay,
    role: p.revealed ? p.role : null,
  }));

  let mission: PublicMission | null = null;
  const m = currentMission(db);
  if (g.phase === 'mission' && m && g.mission) {
    const run = g.mission;
    const qs = m.questions ?? [];
    const q = m.kind === 'quiz' && (g.step === 'question' || g.step === 'answer') ? qs[run.index] : undefined;
    const answered = g.step === 'answer';
    mission = {
      id: m.id, kind: m.kind, name: m.name, blurb: m.blurb, coins: m.coins, prize: m.prize, seconds: m.seconds,
      question: q ? {
        q: q.q, options: q.options, number: run.index + 1, of: qs.length,
        answer: answered ? q.answer : null, right: answered ? (run.answers[run.index] ?? null) : null,
      } : null,
      answers: run.answers,
      items: m.kind === 'memory' && (g.step === 'memorise' || g.step === 'score' || g.step === 'result') ? (m.items ?? []) : null,
      itemCount: m.items?.length ?? 0,
      recalled: g.step === 'result' || g.step === 'score' ? run.recalled : null,
      found: g.step === 'found' || g.step === 'result' ? run.found : null,
      earned: g.step === 'result' ? run.earned : 0,
      prizeWon: g.step === 'result' && !!run.prizeTo,
    };
  }

  let table: PublicTable | null = null;
  if (g.phase === 'roundtable' && g.table) {
    const t = g.table;
    const showRole = g.step === 'role' && t.banished;
    table = {
      ballot: t.ballot, candidates: t.candidates, votes: t.votes,
      next: g.step === 'reveal' ? (nextVoter(db)?.id ?? null) : null,
      tally: tally(t.votes),
      banished: ['banished', 'role'].includes(g.step) ? t.banished : null,
      lots: t.lots, again: t.again,
      role: showRole ? player(db, t.banished!).role : null,
    };
  }

  const revealed = g.phase === 'finale'
    ? g.revealOrder.slice(0, g.revealed).map((id) => ({ id, role: player(db, id).role }))
    : [];
  const winners = g.winner ? alive(db).filter((p) => (g.winner === 'traitors' ? p.role === 'traitor' : true)).map((p) => p.id) : [];

  return {
    serverTime: now,
    title: c.title, subtitle: c.subtitle, coinName: c.coinName, traitorCount: c.traitors,
    snow: c.snow, ambience: c.ambience,
    theme: { on: c.theme, track: url(db.host.theme ?? null, db.host.themeAt) },
    venue: c.venue,
    scenes: Object.fromEntries(Object.entries(db.scenes ?? {}).map(([k, v]) => [k, url(v.path, v.at)])),
    phase: g.phase, step: g.step, day: g.day, finalDay: isFinalDay(db), days: c.days, pot: g.pot,
    timer: g.timer as Timer | null, slide: g.slide, gallery: g.gallery,
    players,
    murdered: g.phase === 'breakfast' && g.step === 'reveal' ? g.murdered : [],
    foiled: g.phase === 'breakfast' && g.step === 'reveal' ? g.foiled : 0,
    doubleMurder: g.phase === 'night' && g.day === c.doubleMurderDay,
    mission, table,
    endVotes: g.phase === 'endgame' ? g.endVotes : [],
    endNext: g.phase === 'endgame' && g.step === 'reveal' ? (nextEndVoter(db)?.id ?? null) : null,
    endDecision: g.phase === 'endgame' && g.step === 'decision' ? endDecision(db) : null,
    endgameRule: c.endgameRule,
    revealed,
    winner: g.winner,
    winners,
    share: winners.length ? Math.floor(g.pot / winners.length) : 0,
    host: { enabled: db.host.enabled, image: url(db.host.image, db.host.imageAt), cue: null, preload: [] },
  };
}

export { nextVoter, nextEndVoter };
