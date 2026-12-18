import type { WorldState } from '../world';

export const CHUNK_SIZE = 4000;
export const SAVE_VERSION = 1;
export const META_KEY = 'save_meta';

export interface SaveMeta {
  version: number;
  chunks: number;
  savedAt: number;
  hash: string;
}

export type DeserializeResult = { world: WorldState; migrated: boolean } | { error: 'missing' | 'corrupt' | 'version' };

export function fnv1a(s: string): string {
  let h = 0x811c9dc5;
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  return (h >>> 0).toString(16).padStart(8, '0');
}

export function chunkKey(i: number): string {
  return `save_c${i}`;
}

export function chunkKeys(meta: SaveMeta): string[] {
  return Array.from({ length: meta.chunks }, (_, i) => chunkKey(i));
}

/** savedAt lives in the meta only, so chunk contents stay stable between saves. */
export function serialize(w: WorldState): Record<string, string> {
  const json = JSON.stringify({ ...w, savedAt: 0 });
  const out: Record<string, string> = {};
  const n = Math.max(1, Math.ceil(json.length / CHUNK_SIZE));
  for (let i = 0; i < n; i++) out[chunkKey(i)] = json.slice(i * CHUNK_SIZE, (i + 1) * CHUNK_SIZE);
  const meta: SaveMeta = { version: SAVE_VERSION, chunks: n, savedAt: w.savedAt, hash: fnv1a(json) };
  out[META_KEY] = JSON.stringify(meta);
  return out;
}

export function parseMeta(meta: string | null): SaveMeta | null | 'corrupt' {
  if (!meta) return null;
  try {
    const m = JSON.parse(meta) as SaveMeta;
    if (typeof m.version !== 'number' || typeof m.chunks !== 'number' || typeof m.hash !== 'string') return 'corrupt';
    return m;
  } catch {
    return 'corrupt';
  }
}

export function deserialize(meta: string | null, chunks: Record<string, string | null>): DeserializeResult {
  const m = parseMeta(meta);
  if (m === null) return { error: 'missing' };
  if (m === 'corrupt') return { error: 'corrupt' };
  if (m.version !== SAVE_VERSION) return { error: 'version' };
  const parts: string[] = [];
  for (const k of chunkKeys(m)) {
    const c = chunks[k];
    if (c === null || c === undefined || c === '') return { error: 'missing' };
    parts.push(c);
  }
  const json = parts.join('');
  if (fnv1a(json) !== m.hash) return { error: 'corrupt' };
  let raw: unknown;
  try {
    raw = JSON.parse(json);
  } catch {
    return { error: 'corrupt' };
  }
  const r = migrate(raw);
  if (!r) return { error: 'corrupt' };
  return { world: { ...r.world, savedAt: m.savedAt }, migrated: r.migrated };
}

/** Brings any v1 save to the current shape. Returns null if it is not a usable world. */
export function migrate(raw: unknown): { world: WorldState; migrated: boolean } | null {
  if (!raw || typeof raw !== 'object') return null;
  const w = raw as Partial<WorldState>;
  if (w.version !== 1 || !w.player || typeof w.player.hp !== 'number' || !w.player.inv) return null;
  let migrated = false;
  const fill = <K extends keyof WorldState>(k: K, v: WorldState[K]) => {
    if (w[k] === undefined) {
      (w as WorldState)[k] = v;
      migrated = true;
    }
  };
  fill('extraDrops', []);
  fill('litBonfires', []);
  fill('pickedItems', []);
  fill('killedEnemies', []);
  fill('enemyHp', {});
  fill('droppedShards', null);
  fill('bossDefeated', false);
  fill('playTimeMs', 0);
  fill('lang', null);
  fill('mapRegions', []);
  fill('openedChests', []);
  fill('defeatedElites', []);
  return { world: w as WorldState, migrated };
}
