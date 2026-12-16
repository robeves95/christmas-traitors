// The virtual host: what is said at each step, and the ElevenLabs text-to-speech client.
import { createHash } from 'node:crypto';
import { ruleCards, words } from '../shared/rules.ts';
import type { HostSettings, Mission } from '../shared/types.ts';
import { aliveTraitors, currentMission, isFinalDay, player, RuleError, type DB } from './engine.ts';

export const MODELS = [
  { id: 'eleven_v4', name: 'Eleven v4 (most expressive)' },
  { id: 'eleven_v3', name: 'Eleven v3' },
  { id: 'eleven_multilingual_v2', name: 'Multilingual v2' },
];

/** v3/v4 understand [audio tags]; older models would read them aloud. */
export const supportsTags = (modelId: string) => /v3|v4/.test(modelId);
export const stripTags = (text: string) => text.replace(/\[[^\]]*\]\s*/g, '').replace(/\s{2,}/g, ' ').trim();

/** Every line the host can say. Templates use {placeholders}; the facilitator can rewrite any of them. */
export const LINES: Record<string, { label: string; template: string }> = {
  'welcome.title': { label: 'Welcome', template: "[warmly] Good evening, and welcome to {castle}. [pause] Around this table tonight there are friends. There is family. [whispers] And there are Traitors. [pause] Merry Christmas, everyone. Let's play." },
  'welcome.rules': { label: 'Each rules card', template: '{title}. [pause] {body}' },
  'selection.blindfolds': { label: 'Selection: blindfolds on', template: "[firmly] Everyone, blindfolds on, please. Players and audience. No peeking. [pause] In a moment the Traitors will be chosen. If you feel a hand on your shoulder, [whispers] you are a Traitor. Say nothing. Don't move." },
  'selection.tap': { label: 'Selection: choosing', template: "[whispers] The selection has begun. Blindfolds stay on. Not a sound." },
  'selection.meet': { label: 'Selection: Traitors look up', template: "[whispers] Traitors. Lift your blindfolds, quietly. Look around the room. These are your fellow Traitors. [pause] Remember their faces. Everyone else, blindfolds stay on." },
  'selection.hide': { label: 'Selection: Traitors eyes closed', template: "[whispers] Traitors, blindfolds back on. Quickly, and quietly." },
  'selection.unmask': { label: 'Selection: blindfolds off', template: "Everyone, you may remove your blindfolds. [pause] {traitors} Traitors now walk among you. [pause] If nobody touched your shoulder, you are Faithful. [pause] Faithful, good luck. [whispers] You're going to need it." },
  'breakfast.gather': { label: 'Breakfast', template: "[brightly] Good morning, everyone. I do hope you slept well. [pause] [darkly] Some of you, it seems, didn't wake up at all." },
  'breakfast.reveal': { label: 'Breakfast: one murdered', template: "Last night, the Traitors murdered [pause] {name}. [pause] {name}, please leave the table. From now on you watch, but you say nothing at the round table." },
  'breakfast.reveal.double': { label: 'Breakfast: two murdered', template: "Last night, the Traitors murdered twice. [pause] {name} [pause] and {name2}. [pause] Please leave the table. From now on you watch, but you say nothing at the round table." },
  'breakfast.reveal.foiled': { label: 'Breakfast: shield saved everyone', template: '[surprised] Last night the Traitors went to murder. [pause] But their victim was holding the Shield. [pause] Nobody died.' },
  'breakfast.reveal.half': { label: 'Breakfast: one murdered, one saved', template: "Last night, the Traitors murdered [pause] {name}. [pause] Their second victim was saved by the Shield. [pause] {name}, please leave the table." },
  'mission.intro': { label: 'Mission intro', template: "Today's mission. [pause] {mission}. [pause] {blurb}" },
  'mission.question': { label: 'Quiz question', template: 'Question {number}. {question} [pause] {options}?' },
  'mission.question.last': { label: 'Quiz: the last question', template: "The last question, and it's a race. The first to shout the right answer wins the {prize}. [pause] {question} [pause] {options}?" },
  'mission.answer.right': { label: 'Quiz: right', template: "[pleased] Correct. It's {answer}. {coins} more {coinName} for the pot." },
  'mission.answer.wrong': { label: 'Quiz: wrong', template: "[sighs] Oh dear. The answer was {answer}." },
  'mission.memorise': { label: 'Memory: show', template: "Here is the banquet. [pause] You have {seconds} seconds. Watch, but don't write anything yet." },
  'mission.recall': { label: 'Memory: recall', template: "The banquet is gone. [pause] Everyone, write down everything you remember. Your own list, no copying." },
  'mission.score': { label: 'Memory: answers', template: "Let's see how you did." },
  'mission.hunt': { label: 'Hunt: begin', template: "[excited] Search the room, and shout when you find it. You have {seconds} seconds. [pause] Go!" },
  'mission.found': { label: 'Hunt: found', template: '[excited] It has been found!' },
  'mission.notfound': { label: 'Hunt: not found', template: "[sighs] Time's up. It stays hidden." },
  'mission.result': { label: 'Mission result', template: '{earned} {coinName} for the pot. [pause] The pot now stands at {pot}.' },
  'mission.result.shield': { label: 'Mission result: shield won', template: '{earned} {coinName} for the pot. The pot now stands at {pot}. [pause] [whispers] And the Shield has been claimed. Whether they tell you is entirely up to them.' },
  'mission.result.dagger': { label: 'Mission result: dagger won', template: '{earned} {coinName} for the pot. The pot now stands at {pot}. [pause] [whispers] And somebody now holds the Dagger.' },
  'roundtable.gather': { label: 'Round table', template: "[firmly] Please take your seats at the round table, in the places on the screen. [pause] One of you will be leaving us tonight." },
  'roundtable.gather.final': { label: 'Final round table', template: '[firmly] Take your seats for the final round table. [pause] Everything comes down to this.' },
  'roundtable.discuss': { label: 'Discussion', template: "The floor is yours. [pause] Who do you trust? [pause] And who do you not? [pause] Audience, not a word." },
  'roundtable.write': { label: 'Write votes', template: "[firmly] The time for talking is over. Write one name on your slate. Not your own. Keep it hidden until I call you." },
  'roundtable.reveal': { label: 'Reveal votes', template: "Let's see your votes. When I call your name, turn your slate round, and tell us why." },
  'roundtable.tie': { label: 'Tie', template: "[dramatically] We have a tie. [pause] Those tied may not vote. Everyone else, choose between them." },
  'roundtable.lots': { label: 'Second tie', template: 'Still a tie. [pause] Fate will decide.' },
  'roundtable.banished': { label: 'Banished', template: "{name}. [pause] You have been banished. [pause] Before you leave us, please stand, and tell the round table who you are." },
  'roundtable.role.faithful': { label: 'Role: Faithful', template: "{name} [pause] was Faithful. [sighs] {name}, please join the audience. And the Traitors will murder again tonight." },
  'roundtable.role.traitor': { label: 'Role: Traitor', template: "[excited] {name} [pause] was a Traitor! [pause] Well done, Faithful. {name}, please join the audience." },
  'night.fall': { label: 'Night falls', template: '[softly] Night falls on {castle}. Everyone, blindfolds on, please.' },
  'night.fall.double': { label: 'Night falls (double murder)', template: '[softly] Night falls on {castle}. Everyone, blindfolds on, please. [pause] [whispers] And tonight, the Traitors will murder twice.' },
  'night.traitors': { label: 'Traitors wake', template: "[whispers] Traitors. Lift your blindfolds. Without a sound, point at the Faithful you want to murder. Keep pointing until you all agree." },
  'night.traitors.double': { label: 'Traitors wake (double murder)', template: "[whispers] Traitors. Lift your blindfolds. Tonight, you murder twice. Without a sound, point at two Faithful. Keep pointing until you all agree." },
  'night.sleep': { label: 'Traitors sleep', template: "[whispers] Traitors, blindfolds back on. [pause] It's done. [pause] Everyone, you may remove your blindfolds. Sleep well." },
  'endgame.ask': { label: 'Endgame question', template: 'You have reached the end. [pause] Now you must decide. If you believe every Traitor is gone, end the game. If you fear a Traitor still sits among you, banish again. [pause] {rule}' },
  'endgame.write': { label: 'Endgame: write', template: "Write your decision on your slate. End, or banish. Keep it hidden until I call your name." },
  'endgame.reveal': { label: 'Endgame: reveal', template: 'Show me your decisions.' },
  'endgame.decision.end': { label: 'Endgame: end', template: 'You have chosen to end the game.' },
  'endgame.decision.banish': { label: 'Endgame: banish again', template: 'Not everyone is convinced. [pause] You will banish again.' },
  'finale.reveal': { label: 'Final reveal', template: "One by one, stand up, and show us who you really are." },
  'finale.result.traitors': { label: 'Traitors win', template: '[dramatically] The Traitors win! [pause] {names}, you take the entire pot. {pot} {coinName}.' },
  'finale.result.faithful': { label: 'Faithful win', template: '[delighted] The Faithful win! [pause] Every Traitor has been found. You share the pot of {pot} {coinName}.' },
  'finale.credits': { label: 'Goodnight', template: '[warmly] Thank you for playing, and a very merry Christmas from {castle}. [whispers] Sleep tight.' },
};

export interface LineRef {
  id: string;
  vars: Record<string, string | number>;
}

const list = (names: string[]) =>
  names.length <= 1 ? (names[0] ?? '') : `${names.slice(0, -1).join(', ')} and ${names[names.length - 1]}`;

/** The line for the step the game is on, or null for a silent step. */
export function lineFor(db: DB): LineRef | null {
  const g = db.game;
  const c = db.config;
  const name = (id: string | null | undefined) => (id ? player(db, id).name : '');
  const key = `${g.phase}.${g.step}`;
  switch (key) {
    case 'welcome.title': return { id: key, vars: {} };
    case 'welcome.rules': {
      const card = ruleCards(c)[g.slide];
      return card ? { id: key, vars: { title: card.title, body: card.body } } : null;
    }
    case 'selection.unmask': return { id: key, vars: { traitors: words(c.traitors) } };
    case 'breakfast.reveal': {
      const [a, b] = g.murdered;
      if (a && b) return { id: 'breakfast.reveal.double', vars: { name: name(a), name2: name(b) } };
      if (a && g.foiled) return { id: 'breakfast.reveal.half', vars: { name: name(a) } };
      if (a) return { id: 'breakfast.reveal', vars: { name: name(a) } };
      return { id: 'breakfast.reveal.foiled', vars: {} };
    }
    case 'mission.intro': {
      const m = currentMission(db);
      return m ? { id: key, vars: { mission: m.name, blurb: m.blurb } } : null;
    }
    case 'mission.question': {
      const m = currentMission(db);
      const q = m?.questions?.[g.mission?.index ?? 0];
      if (!q) return null;
      return questionLine(m!, g.mission?.index ?? 0);
    }
    case 'mission.answer': {
      const m = currentMission(db);
      const i = g.mission?.index ?? 0;
      const q = m?.questions?.[i];
      if (!m || !q) return null;
      const right = g.mission?.answers[i];
      return { id: right ? 'mission.answer.right' : 'mission.answer.wrong', vars: { answer: q.options[q.answer], coins: m.coins, coinName: c.coinName } };
    }
    case 'mission.memorise':
    case 'mission.hunt': return { id: key, vars: { seconds: currentMission(db)?.seconds ?? 0 } };
    case 'mission.found': return { id: g.mission?.found ? 'mission.found' : 'mission.notfound', vars: {} };
    case 'mission.result': {
      const m = currentMission(db);
      const won = !!g.mission?.prizeTo && m && m.prize !== 'none';
      return { id: won ? `mission.result.${m!.prize}` : key, vars: { earned: g.mission?.earned ?? 0, pot: g.pot, coinName: c.coinName } };
    }
    case 'roundtable.gather': return { id: isFinalDay(db) ? 'roundtable.gather.final' : key, vars: {} };
    case 'roundtable.banished': return { id: key, vars: { name: name(g.table?.banished) } };
    case 'roundtable.role': {
      const id = g.table?.banished;
      if (!id) return null;
      return { id: `roundtable.role.${player(db, id).role}`, vars: { name: name(id) } };
    }
    case 'night.fall': return { id: g.day === c.doubleMurderDay ? 'night.fall.double' : key, vars: {} };
    case 'night.traitors': return { id: g.day === c.doubleMurderDay ? 'night.traitors.double' : key, vars: {} };
    case 'endgame.ask':
      return { id: key, vars: { rule: c.endgameRule === 'unanimous' ? 'To end the game, every one of you must agree.' : 'To end the game, a majority must agree.' } };
    case 'endgame.decision': {
      const votes = g.endVotes;
      const ends = votes.filter((v) => v.choice === 'end').length;
      const end = c.endgameRule === 'majority' ? ends * 2 > votes.length : ends === votes.length && votes.length > 0;
      return { id: end ? 'endgame.decision.end' : 'endgame.decision.banish', vars: {} };
    }
    case 'finale.reveal': return g.revealed === 0 ? { id: key, vars: {} } : null;
    case 'finale.result': {
      const traitors = aliveTraitors(db).map((p) => p.name);
      return g.winner === 'traitors'
        ? { id: 'finale.result.traitors', vars: { names: list(traitors), pot: g.pot, coinName: c.coinName } }
        : { id: 'finale.result.faithful', vars: { pot: g.pot, coinName: c.coinName } };
    }
    default:
      return LINES[key] ? { id: key, vars: {} } : null;
  }
}

/** A quiz question. The last one is a race for the prize, when there is one. */
function questionLine(m: Mission, i: number): LineRef {
  const q = m.questions![i];
  const opts = q.options.filter(Boolean);
  const options = opts.length > 1 ? `${opts.slice(0, -1).join('? ')}? Or ${opts[opts.length - 1]}` : (opts[0] ?? '');
  const last = i === m.questions!.length - 1 && m.prize !== 'none';
  return { id: last ? 'mission.question.last' : 'mission.question', vars: { number: i + 1, question: q.q, options, prize: m.prize === 'shield' ? 'Shield' : 'Dagger' } };
}

export function render(db: Pick<DB, 'host' | 'config'>, ref: LineRef): string {
  const template = db.host.overrides[ref.id] ?? LINES[ref.id]?.template ?? '';
  const vars: LineRef['vars'] = { castle: db.config.venue || 'the castle', ...ref.vars };
  return template.replace(/\{(\w+)\}/g, (_, k: string) => String(vars[k] ?? '')).replace(/\s{2,}/g, ' ').trim();
}

/** Lines worth generating before the night: every fixed line, and the name lines for every player. */
export function allLines(db: DB): LineRef[] {
  const c = db.config;
  const out: LineRef[] = [];
  const add = (id: string, vars: LineRef['vars'] = {}) => out.push({ id, vars });
  const fixed = [
    'welcome.title', 'selection.blindfolds', 'selection.tap', 'selection.meet', 'selection.hide', 'breakfast.gather',
    'breakfast.reveal.foiled', 'mission.recall', 'mission.score', 'mission.found', 'mission.notfound',
    'roundtable.gather', 'roundtable.gather.final', 'roundtable.discuss', 'roundtable.write', 'roundtable.reveal',
    'roundtable.tie', 'roundtable.lots', 'night.fall', 'night.fall.double', 'night.traitors', 'night.traitors.double', 'night.sleep',
    'endgame.write', 'endgame.reveal', 'endgame.decision.end', 'endgame.decision.banish', 'finale.reveal', 'finale.credits',
  ];
  fixed.forEach((id) => add(id));
  ruleCards(c).forEach((card) => add('welcome.rules', { title: card.title, body: card.body }));
  add('selection.unmask', { traitors: words(c.traitors) });
  add('endgame.ask', { rule: c.endgameRule === 'unanimous' ? 'To end the game, every one of you must agree.' : 'To end the game, a majority must agree.' });
  for (const id of c.missionPlan) {
    const m = db.missions.find((x) => x.id === id);
    if (!m) continue;
    add('mission.intro', { mission: m.name, blurb: m.blurb });
    if (m.kind === 'memory' || m.kind === 'hunt') add(`mission.${m.kind === 'memory' ? 'memorise' : 'hunt'}`, { seconds: m.seconds });
    (m.questions ?? []).forEach((q, i) => {
      out.push(questionLine(m, i));
      add('mission.answer.right', { answer: q.options[q.answer], coins: m.coins, coinName: c.coinName });
      add('mission.answer.wrong', { answer: q.options[q.answer] });
    });
  }
  for (const p of db.players) {
    add('breakfast.reveal', { name: p.name });
    add('breakfast.reveal.half', { name: p.name });
    add('roundtable.banished', { name: p.name });
    add('roundtable.role.faithful', { name: p.name });
    add('roundtable.role.traitor', { name: p.name });
  }
  return out;
}

/** The audio file name. Salted with a server secret, so nobody can work out from a line's text
 * whether its audio exists (the look-ahead makes lines such as "{name} was a Traitor" early). */
export function audioKey(text: string, voiceId: string, modelId: string, salt = '') {
  return createHash('sha256').update(`${salt}\n${voiceId}\n${modelId}\n${text}`).digest('hex').slice(0, 32);
}

// ---- ElevenLabs -----------------------------------------------------------------------------
const BASE = () => process.env.ELEVENLABS_BASE ?? 'https://api.elevenlabs.io';

async function el(key: string, path: string, init: RequestInit = {}): Promise<Response> {
  const res = await fetch(BASE() + path, {
    ...init,
    headers: { 'xi-api-key': key, ...(init.headers ?? {}) },
    signal: AbortSignal.timeout(120_000),
  });
  if (!res.ok) {
    let detail = '';
    try {
      const j = await res.json() as { detail?: { message?: string } | string };
      detail = typeof j.detail === 'string' ? j.detail : (j.detail?.message ?? '');
    } catch { /* not json */ }
    if (res.status === 401) throw new RuleError(`ElevenLabs rejected the API key.${detail ? ` (${detail})` : ''}`, 400);
    throw new RuleError(`ElevenLabs error ${res.status}${detail ? `: ${detail}` : ''}`, 502);
  }
  return res;
}

interface ElVoice { voice_id: string; name: string; category?: string }

export async function listVoices(key: string) {
  const out: ElVoice[] = [];
  let token: string | null = null;
  for (let page = 0; page < 10; page++) {
    const q = new URLSearchParams({ page_size: '100' });
    if (token) q.set('next_page_token', token);
    const j = await (await el(key, `/v2/voices?${q}`)).json() as { voices: ElVoice[]; has_more?: boolean; next_page_token?: string | null };
    out.push(...(j.voices ?? []));
    if (!j.has_more || !j.next_page_token) break;
    token = j.next_page_token;
  }
  const rank = (c?: string) => (c === 'cloned' || c === 'professional' ? 0 : 1);
  return out
    .map((v) => ({ voiceId: v.voice_id, name: v.name, category: v.category ?? '' }))
    .sort((a, b) => rank(a.category) - rank(b.category) || a.name.localeCompare(b.name));
}

export async function speak(key: string, voiceId: string, modelId: string, text: string): Promise<Buffer> {
  const res = await el(key, `/v1/text-to-speech/${encodeURIComponent(voiceId)}?output_format=mp3_44100_128`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Accept: 'audio/mpeg' },
    body: JSON.stringify({ text: supportsTags(modelId) ? text : stripTags(text), model_id: modelId }),
  });
  return Buffer.from(await res.arrayBuffer());
}
