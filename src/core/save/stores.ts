import { deserialize, chunkKeys, META_KEY, parseMeta, SAVE_VERSION } from './serialize';
import type { WorldState } from '../world';

export interface KeyValueStore {
  get(keys: string[]): Promise<Record<string, string | null>>;
  set(items: Record<string, string>): Promise<void>;
  remove(keys: string[]): Promise<void>;
}

export class MemoryStore implements KeyValueStore {
  private data = new Map<string, string>();
  async get(keys: string[]) {
    return Object.fromEntries(keys.map((k) => [k, this.data.get(k) ?? null]));
  }
  async set(items: Record<string, string>) {
    for (const [k, v] of Object.entries(items)) this.data.set(k, v);
  }
  async remove(keys: string[]) {
    for (const k of keys) this.data.delete(k);
  }
  dump(): Record<string, string> {
    return Object.fromEntries(this.data);
  }
}

export interface StorageLike {
  getItem(k: string): string | null;
  setItem(k: string, v: string): void;
  removeItem(k: string): void;
}

export class LocalStore implements KeyValueStore {
  constructor(
    private readonly storage: StorageLike = globalThis.localStorage,
    private readonly prefix = 'soul_',
  ) {}
  async get(keys: string[]) {
    return Object.fromEntries(keys.map((k) => [k, this.storage.getItem(this.prefix + k)]));
  }
  async set(items: Record<string, string>) {
    for (const [k, v] of Object.entries(items)) this.storage.setItem(this.prefix + k, v);
  }
  async remove(keys: string[]) {
    for (const k of keys) this.storage.removeItem(this.prefix + k);
  }
}

/** The subset of Telegram.WebApp.CloudStorage we use. */
export interface CloudStorageLike {
  setItem(key: string, value: string, cb?: (err: unknown, ok?: boolean) => void): void;
  getItems(keys: string[], cb: (err: unknown, values?: Record<string, string>) => void): void;
  removeItems(keys: string[], cb?: (err: unknown, ok?: boolean) => void): void;
}

export class TelegramCloudStore implements KeyValueStore {
  constructor(private readonly cloud: CloudStorageLike) {}

  get(keys: string[]): Promise<Record<string, string | null>> {
    return new Promise((resolve, reject) => {
      this.cloud.getItems(keys, (err, values) => {
        if (err) return reject(new Error(String(err)));
        resolve(Object.fromEntries(keys.map((k) => [k, values?.[k] ? values[k] : null])));
      });
    });
  }

  async set(items: Record<string, string>): Promise<void> {
    // Chunks first, meta last: an interrupted write leaves a hash mismatch, never a half-new save.
    const keys = Object.keys(items).sort((a, b) => Number(a === META_KEY) - Number(b === META_KEY));
    for (const k of keys) {
      await new Promise<void>((resolve, reject) => {
        this.cloud.setItem(k, items[k], (err) => (err ? reject(new Error(String(err))) : resolve()));
      });
    }
  }

  remove(keys: string[]): Promise<void> {
    if (keys.length === 0) return Promise.resolve();
    return new Promise((resolve, reject) => {
      this.cloud.removeItems(keys, (err) => (err ? reject(new Error(String(err))) : resolve()));
    });
  }
}

export async function readSave(store: KeyValueStore): Promise<WorldState | null> {
  const metaRaw = (await store.get([META_KEY]))[META_KEY];
  const meta = parseMeta(metaRaw);
  if (!meta || meta === 'corrupt') return null;
  const chunks = await store.get(chunkKeys(meta));
  const r = deserialize(metaRaw, chunks);
  return 'world' in r ? r.world : null;
}

/**
 * Reads every store and returns the newest valid save, plus which stores are safe to write this session.
 * A store whose read failed (error, timeout) or that holds a save from a newer game version is not writable:
 * writing to it could destroy progress this session never saw.
 */
export async function loadStores(stores: KeyValueStore[]): Promise<{ best: { world: WorldState; source: number } | null; writable: boolean[] }> {
  let best: { world: WorldState; source: number } | null = null;
  const writable: boolean[] = [];
  for (let i = 0; i < stores.length; i++) {
    try {
      const metaRaw = (await stores[i].get([META_KEY]))[META_KEY];
      const meta = parseMeta(metaRaw);
      if (meta && meta !== 'corrupt' && meta.version > SAVE_VERSION) {
        writable.push(false);
        continue;
      }
      writable.push(true);
      if (!meta || meta === 'corrupt') continue;
      const r = deserialize(metaRaw, await stores[i].get(chunkKeys(meta)));
      if ('world' in r && (!best || r.world.savedAt > best.world.savedAt)) best = { world: r.world, source: i };
    } catch {
      // A failing store must never block loading from the others, and must not be overwritten blind.
      writable[i] = false;
    }
  }
  return { best, writable };
}

/** Reads every store, ignores broken ones, returns the newest valid save. */
export async function loadBest(stores: KeyValueStore[]): Promise<{ world: WorldState; source: number } | null> {
  return (await loadStores(stores)).best;
}
