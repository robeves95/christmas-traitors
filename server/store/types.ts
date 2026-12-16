import type { DB, Secrets } from '../engine.ts';
import { PRESET_MISSIONS } from '../../shared/missions.ts';
import type { Mission } from '../../shared/types.ts';

export interface Saved {
  db: DB;
  /** Undo snapshots, oldest first. */
  undo: string[];
}

/** Persistence. The server keeps the game in memory and writes through after every change. */
export interface Store {
  load(): Promise<Saved>;
  save(db: DB): Promise<void>;
  saveSecrets(s: Secrets): Promise<void>;
  saveUndo(stack: string[]): Promise<void>;
}

/** Photos, the host's portrait and generated speech. */
export interface MediaStore {
  put(path: string, data: Buffer, contentType: string): Promise<void>;
  get(path: string): Promise<{ data: Buffer; contentType: string } | null>;
  remove(path: string): Promise<void>;
}

/** Merges what was saved over the defaults, so new settings get a value. */
export function merge(base: DB, saved: Partial<DB>): DB {
  return {
    ...base,
    ...saved,
    config: { ...base.config, ...saved.config },
    game: { ...base.game, ...saved.game },
    host: { ...base.host, ...saved.host },
    secrets: { ...base.secrets, ...saved.secrets },
    players: saved.players ?? base.players,
    missions: saved.missions ? refreshPresets(saved.missions, saved.removedPresets ?? []) : base.missions,
  };
}

/** Unchanged ready-made missions take their latest wording; new ones are added. Edited ones are left alone. */
export function refreshPresets(saved: Mission[], removed: string[]): Mission[] {
  const presets = new Map(PRESET_MISSIONS.map((m) => [m.id, m]));
  const out = saved.map((m) => (!m.edited && presets.has(m.id) ? structuredClone(presets.get(m.id)!) : m));
  for (const p of PRESET_MISSIONS) {
    if (!out.some((m) => m.id === p.id) && !removed.includes(p.id)) out.push(structuredClone(p));
  }
  return out;
}
