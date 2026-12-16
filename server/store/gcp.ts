// Production: Firestore for the game, Cloud Storage for media.
import { Firestore } from '@google-cloud/firestore';
import { Storage } from '@google-cloud/storage';
import { emptyDB, type DB, type Secrets } from '../engine.ts';
import { merge, type MediaStore, type Saved, type Store } from './types.ts';

const P = process.env.FIRESTORE_PREFIX ?? 'tr_';

/** The whole game is one document (well under the 1 MB limit for a family-sized game). */
export class FirestoreStore implements Store {
  private fs: Firestore;
  constructor(databaseId?: string) {
    this.fs = new Firestore({ databaseId: databaseId || undefined, ignoreUndefinedProperties: true });
  }
  private doc(id: string) { return this.fs.collection(`${P}state`).doc(id); }

  async load(): Promise<Saved> {
    const [game, secrets, undo] = await Promise.all([this.doc('game').get(), this.doc('secrets').get(), this.doc('undo').get()]);
    const saved = (game.exists ? game.data() : {}) as Partial<DB>;
    const db = merge(emptyDB(), { ...saved, secrets: secrets.exists ? (secrets.data() as Secrets) : undefined });
    return { db, undo: undo.exists ? ((undo.data()?.stack as string[]) ?? []) : [] };
  }
  async save(db: DB) {
    const { secrets: _secrets, ...rest } = db;
    await this.doc('game').set(rest);
  }
  async saveSecrets(s: Secrets) { await this.doc('secrets').set(s); }
  async saveUndo(stack: string[]) { await this.doc('undo').set({ stack }); }
}

export class GcsMedia implements MediaStore {
  private storage = new Storage();
  private bucket: string;
  constructor(bucket: string) {
    this.bucket = bucket;
  }
  private f(p: string) { return this.storage.bucket(this.bucket).file(p); }
  async put(p: string, data: Buffer, contentType: string) {
    await this.f(p).save(data, { contentType, resumable: false, metadata: { cacheControl: 'private, max-age=31536000, immutable' } });
  }
  async get(p: string) {
    try {
      const file = this.f(p);
      const [[data], [meta]] = await Promise.all([file.download(), file.getMetadata()]);
      return { data, contentType: meta.contentType ?? 'application/octet-stream' };
    } catch (e) {
      if ((e as { code?: number }).code === 404) return null;
      throw e;
    }
  }
  async remove(p: string) { await this.f(p).delete({ ignoreNotFound: true }); }
}
