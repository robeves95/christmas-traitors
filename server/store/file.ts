// Local development: one JSON file and a folder of media.
import { mkdir, readFile, rename, rm, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { emptyDB, type DB, type Secrets } from '../engine.ts';
import { merge, type MediaStore, type Saved, type Store } from './types.ts';

export class FileStore implements Store {
  private file: string;
  private data: { db?: Omit<DB, 'secrets'>; secrets?: Secrets; undo?: string[] } = {};
  private pending: Promise<void> = Promise.resolve();

  constructor(dir: string) {
    this.file = path.join(dir, 'traitors.json');
  }

  async load(): Promise<Saved> {
    try {
      this.data = JSON.parse(await readFile(this.file, 'utf8'));
    } catch {
      this.data = {};
    }
    const db = merge(emptyDB(), { ...(this.data.db ?? {}), secrets: this.data.secrets } as Partial<DB>);
    return { db, undo: this.data.undo ?? [] };
  }

  private flush(): Promise<void> {
    const snapshot = JSON.stringify(this.data);
    // A failed write must not block the ones after it.
    this.pending = this.pending.catch(() => undefined).then(async () => {
      await mkdir(path.dirname(this.file), { recursive: true });
      const tmp = `${this.file}.tmp`;
      await writeFile(tmp, snapshot);
      await rename(tmp, this.file);
    });
    return this.pending;
  }

  async save(db: DB) {
    const { secrets: _secrets, ...rest } = db;
    this.data.db = structuredClone(rest);
    await this.flush();
  }
  async saveSecrets(s: Secrets) { this.data.secrets = { ...s }; await this.flush(); }
  async saveUndo(stack: string[]) { this.data.undo = [...stack]; await this.flush(); }
}

const TYPES: Record<string, string> = { '.jpg': 'image/jpeg', '.png': 'image/png', '.webp': 'image/webp', '.mp3': 'audio/mpeg', '.m4a': 'audio/mp4', '.ogg': 'audio/ogg', '.wav': 'audio/wav', '.webm': 'video/webm', '.mp4': 'video/mp4' };

export class FileMedia implements MediaStore {
  private dir: string;
  constructor(dir: string) {
    this.dir = path.join(dir, 'media');
  }
  private file(p: string) {
    const f = path.normalize(path.join(this.dir, p));
    if (!f.startsWith(this.dir + path.sep)) throw new Error('bad path');
    return f;
  }
  async put(p: string, data: Buffer) {
    const f = this.file(p);
    await mkdir(path.dirname(f), { recursive: true });
    await writeFile(f, data);
  }
  async get(p: string) {
    try {
      return { data: await readFile(this.file(p)), contentType: TYPES[path.extname(p)] ?? 'application/octet-stream' };
    } catch {
      return null;
    }
  }
  async remove(p: string) { await rm(this.file(p), { force: true }); }
}
