// Types shared by the server, the TV display and the facilitator's admin.

export type Role = 'faithful' | 'traitor';
export type Fate = 'playing' | 'murdered' | 'banished';

export interface Player {
  id: string;
  name: string;
  /** Position around the round table. Votes are revealed in this order. */
  seat: number;
  /** Object path of the portrait, or null for a monogram. */
  photo: string | null;
  photoAt?: number;
  /** Off for small children who should not be given the Traitor role. */
  canBeTraitor: boolean;
  role: Role;
  fate: Fate;
  /** The day they were murdered or banished. */
  outDay?: number;
  /** Protected from murder tonight (won in a mission). */
  shield: boolean;
  /** Their vote counts twice at the next round table. */
  dagger: boolean;
  /** Their role has been shown on the TV (banished, or at the final reveal). */
  revealed: boolean;
}

export interface QuizQuestion {
  q: string;
  options: string[];
  /** Index into options. */
  answer: number;
}

export type MissionKind = 'quiz' | 'memory' | 'hunt';
export type Prize = 'none' | 'shield' | 'dagger';

export interface Mission {
  id: string;
  kind: MissionKind;
  name: string;
  /** Read out on the TV before the mission starts. */
  blurb: string;
  /** Coins added to the pot: per right answer (quiz), per item remembered (memory), or for success (hunt). */
  coins: number;
  /** What one player can win in this mission. */
  prize: Prize;
  /** Seconds per question (quiz), to memorise (memory) or to search (hunt). */
  seconds: number;
  questions?: QuizQuestion[];
  items?: string[];
}

export interface Config {
  title: string;
  subtitle: string;
  traitors: number;
  /** Ordinary days before the Final. Day N+1 is the Final. */
  days: number;
  /** The night of this day is a double murder. 0 for never. */
  doubleMurderDay: number;
  /** Mission id for each day (index 0 is day 1). Empty string for no mission. */
  missionPlan: string[];
  discussSeconds: number;
  writeSeconds: number;
  /** Seconds for the Traitors to look at each other when they are chosen. */
  meetSeconds: number;
  endgameRule: 'unanimous' | 'majority';
  potStart: number;
  /** What the pot is counted in, plural ("gold coins"). */
  coinName: string;
  snow: boolean;
  ambience: boolean;
}

export type Phase =
  | 'lobby' | 'welcome' | 'selection' | 'breakfast' | 'mission'
  | 'roundtable' | 'endgame' | 'night' | 'finale';

export interface Timer {
  endsAt: number;
  seconds: number;
}

export interface Vote {
  voter: string;
  target: string;
  /** 2 when the voter holds the dagger. */
  weight: number;
}

export interface MissionRun {
  missionId: string;
  /** quiz: question index; memory/hunt: unused. */
  index: number;
  /** quiz: one entry per question answered (true = right). */
  answers: boolean[];
  /** memory: how many items the room remembered. */
  recalled: number | null;
  /** hunt: who found it (null = nobody / not yet). */
  found: string | null;
  /** Who won the shield or dagger. */
  prizeTo: string | null;
  earned: number;
}

export interface RoundTable {
  /** 1 for the first vote, 2 for the revote after a tie. */
  ballot: number;
  /** On a revote, only these players can be voted for (and they do not vote). */
  candidates: string[] | null;
  votes: Vote[];
  banished: string | null;
  /** Decided by drawing lots after a second tie. */
  lots: boolean;
  /** A "banish again" round in the endgame. */
  again: boolean;
}

export interface EndVote {
  voter: string;
  choice: 'end' | 'banish';
}

export interface LogEntry {
  day: number;
  at: number;
  kind: 'murder' | 'foiled' | 'banished' | 'shield' | 'dagger' | 'mission';
  playerId?: string;
  note?: string;
}

export interface Game {
  phase: Phase;
  step: string;
  day: number;
  pot: number;
  timer: Timer | null;
  /** welcome: which rules card. */
  slide: number;
  /** night: chosen tonight. Never public. */
  victims: string[];
  /** breakfast: who died last night, and how many attempts the shield stopped. */
  murdered: string[];
  foiled: number;
  mission: MissionRun | null;
  table: RoundTable | null;
  endVotes: EndVote[];
  /** finale: reveal order and how many are shown. */
  revealOrder: string[];
  revealed: number;
  winner: 'faithful' | 'traitors' | null;
  /** The TV shows the portrait gallery over everything. */
  gallery: boolean;
  log: LogEntry[];
}

export interface AudioEntry {
  path: string;
  at: number;
  text: string;
  voiceId: string;
  modelId: string;
}

export interface HostSettings {
  enabled: boolean;
  voiceId: string;
  voiceName: string;
  modelId: string;
  /** Portrait of the host shown on the TV while speaking. */
  image: string | null;
  imageAt?: number;
  /** Generated speech, keyed by a hash of text + voice + model. */
  audio: Record<string, AudioEntry>;
  /** Lines the facilitator has rewritten, keyed by line id. */
  overrides: Record<string, string>;
}

// ---- what the TV sees ---------------------------------------------------------------------

export interface PublicPlayer {
  id: string;
  name: string;
  seat: number;
  photo: string | null;
  fate: Fate;
  outDay?: number;
  /** Only once the role has been revealed on the TV. */
  role: Role | null;
}

export interface PublicMission {
  id: string;
  kind: MissionKind;
  name: string;
  blurb: string;
  coins: number;
  prize: Prize;
  seconds: number;
  /** quiz */
  question: { q: string; options: string[]; number: number; of: number; answer: number | null; right: boolean | null } | null;
  answers: boolean[];
  /** memory: shown while memorising and once scored. */
  items: string[] | null;
  itemCount: number;
  recalled: number | null;
  /** hunt */
  found: string | null;
  earned: number;
  prizeWon: boolean;
}

export interface PublicTable {
  ballot: number;
  candidates: string[] | null;
  votes: Vote[];
  /** Whose slate is next. */
  next: string | null;
  tally: { id: string; votes: number }[];
  banished: string | null;
  lots: boolean;
  again: boolean;
  /** Only on the role step. */
  role: Role | null;
}

export interface HostCue {
  id: number;
  at: number;
  url: string;
  text: string;
}

export interface DisplayState {
  serverTime: number;
  title: string;
  subtitle: string;
  coinName: string;
  traitorCount: number;
  snow: boolean;
  ambience: boolean;
  phase: Phase;
  step: string;
  day: number;
  finalDay: boolean;
  days: number;
  pot: number;
  timer: Timer | null;
  slide: number;
  gallery: boolean;
  players: PublicPlayer[];
  murdered: string[];
  foiled: number;
  doubleMurder: boolean;
  mission: PublicMission | null;
  table: PublicTable | null;
  endVotes: EndVote[];
  endNext: string | null;
  endDecision: 'end' | 'banish' | null;
  endgameRule: Config['endgameRule'];
  revealed: { id: string; role: Role }[];
  winner: 'faithful' | 'traitors' | null;
  winners: string[];
  share: number;
  host: { enabled: boolean; image: string | null; cue: HostCue | null };
}

// ---- what the facilitator sees ------------------------------------------------------------

export interface AdminState {
  config: Config;
  players: Player[];
  missions: Mission[];
  game: Game;
  host: Omit<HostSettings, 'audio'> & { hasKey: boolean; audioCount: number };
  display: DisplayState;
  /** Label for the big button, or null when it cannot move on yet. */
  next: { label: string; blocked: string | null } | null;
  canUndo: boolean;
  estimateMinutes: number;
  /** What the host says at this step, for reading aloud when the voice is off. */
  line: string | null;
}

export const ROLE_LABEL: Record<Role, string> = { faithful: 'Faithful', traitor: 'Traitor' };

export function plural(n: number, one: string, many: string) {
  return `${n} ${n === 1 ? one : many}`;
}
