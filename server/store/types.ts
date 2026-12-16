import type { DB, Secrets } from '../engine.ts';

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
    missions: saved.missions ?? base.missions,
  };
}
