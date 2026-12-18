import { expect, test } from 'vitest';
import { deserialize, migrate, serialize, CHUNK_SIZE } from '../../src/core/save/serialize';
import { LocalStore, MemoryStore, TelegramCloudStore, loadBest, loadStores, type CloudStorageLike, type KeyValueStore } from '../../src/core/save/stores';
import { AutosaveScheduler, restoreRuntime } from '../../src/core/save/autosave';
import { newWorld, playerMaxFlasks, playerMaxHp, type WorldState } from '../../src/core/world';
import { FOREST } from '../../src/core/map';

function bigWorld(): WorldState {
  const w = newWorld(FOREST);
  return { ...w, savedAt: 1234, pickedItems: Array.from({ length: 600 }, (_, i) => `placement_with_a_long_id_${i}`) };
}

async function save(store: KeyValueStore, w: WorldState) {
  await store.set(serialize(w));
}

test('roundtrip a large world through chunks', () => {
  const w = bigWorld();
  const rec = serialize(w);
  expect(Object.keys(rec).length).toBeGreaterThan(2);
  for (const [k, v] of Object.entries(rec)) {
    expect(v.length).toBeLessThanOrEqual(4096);
    expect(k).toMatch(/^[A-Za-z0-9_-]{1,128}$/);
  }
  const r = deserialize(rec.save_meta, rec);
  expect('world' in r && r.world).toEqual(w);
});

test('chunk size leaves room under the 4096 limit', () => {
  expect(CHUNK_SIZE).toBeLessThanOrEqual(4000);
});

test('deserialize rejects missing chunk', () => {
  const rec = serialize(bigWorld());
  delete rec.save_c1;
  expect(deserialize(rec.save_meta, rec)).toEqual({ error: 'missing' });
});

test('deserialize rejects missing meta', () => {
  expect(deserialize(null, {})).toEqual({ error: 'missing' });
});

test('deserialize rejects bad json', () => {
  const rec = serialize(bigWorld());
  rec.save_c0 = rec.save_c0.slice(0, -5) + '#####';
  expect(deserialize(rec.save_meta, rec)).toEqual({ error: 'corrupt' });
  expect(deserialize('{not json', rec)).toEqual({ error: 'corrupt' });
});

test('deserialize rejects unknown version', () => {
  const rec = serialize(bigWorld());
  const meta = { ...JSON.parse(rec.save_meta), version: 99 };
  expect(deserialize(JSON.stringify(meta), rec)).toEqual({ error: 'version' });
});

test('deserialize fills fields missing from an older v1 save', () => {
  const w = newWorld(FOREST) as Partial<WorldState>;
  delete w.extraDrops;
  const rec = serialize(w as WorldState);
  const r = deserialize(rec.save_meta, rec);
  expect('world' in r && r.world.extraDrops).toEqual([]);
  expect('world' in r && r.migrated).toBe(true);
});

test('loadBest picks newest across stores and skips a throwing store', async () => {
  const a = new MemoryStore();
  const b = new MemoryStore();
  await save(a, { ...newWorld(FOREST), savedAt: 100 });
  await save(b, { ...newWorld(FOREST), savedAt: 200, playTimeMs: 7 });
  const broken: KeyValueStore = { get: () => Promise.reject(new Error('x')), set: async () => {}, remove: async () => {} };
  const r = await loadBest([broken, a, b]);
  expect(r?.world.savedAt).toBe(200);
  expect(r?.source).toBe(2);
  expect(await loadBest([new MemoryStore()])).toBeNull();
});

test('loadBest falls back to the older store when the newer one is corrupt', async () => {
  const a = new MemoryStore();
  const b = new MemoryStore();
  await save(a, { ...newWorld(FOREST), savedAt: 100 });
  await save(b, { ...bigWorld(), savedAt: 200 });
  await b.remove(['save_c1']);
  expect((await loadBest([a, b]))?.world.savedAt).toBe(100);
});

class CountingStore extends MemoryStore {
  calls: string[][] = [];
  override async set(items: Record<string, string>) {
    this.calls.push(Object.keys(items).sort());
    await super.set(items);
  }
}

test('scheduler writes only changed keys and respects interval', async () => {
  let w = bigWorld();
  let now = 0;
  const store = new CountingStore();
  const s = new AutosaveScheduler({ stores: [{ store, minIntervalMs: 1000 }], getWorld: () => w, now: () => now });
  s.tick();
  await s.idle();
  expect(store.calls).toHaveLength(0); // not dirty yet
  s.markDirty();
  s.tick();
  await s.idle();
  const first = store.calls[0];
  expect(first.length).toBeGreaterThan(2);
  w = { ...w, playTimeMs: 9 };
  now = 500;
  s.markDirty();
  s.tick();
  await s.idle();
  expect(store.calls).toHaveLength(1);
  now = 1000;
  s.tick();
  await s.idle();
  expect(store.calls).toHaveLength(2);
  expect(store.calls[1].length).toBeLessThan(first.length);
  expect(store.calls[1]).toContain('save_meta');
  const r = deserialize((await store.get(['save_meta'])).save_meta, await store.get(first));
  expect('world' in r && r.world.playTimeMs).toBe(9);
  expect('world' in r && r.world.savedAt).toBe(1000);
});

test('scheduler removes stale chunks when save shrinks', async () => {
  let w = bigWorld();
  let now = 0;
  const store = new MemoryStore();
  const s = new AutosaveScheduler({ stores: [{ store, minIntervalMs: 0 }], getWorld: () => w, now: () => now });
  s.markDirty();
  await s.flush();
  expect(Object.keys(store.dump())).toContain('save_c2');
  w = newWorld(FOREST);
  now = 5;
  s.markDirty();
  await s.flush();
  expect(Object.keys(store.dump()).sort()).toEqual(['save_c0', 'save_meta']);
});

test('cloud store failure keeps local saves working', async () => {
  const w = newWorld(FOREST);
  const local = new MemoryStore();
  const failing: KeyValueStore = { get: async () => ({}), set: () => Promise.reject(new Error('down')), remove: async () => {} };
  const s = new AutosaveScheduler({
    stores: [{ store: failing, minIntervalMs: 0 }, { store: local, minIntervalMs: 0 }],
    getWorld: () => w,
    now: () => 1,
  });
  s.markDirty();
  await s.flush();
  expect(local.dump().save_meta).toBeDefined();
  expect(s.isDirty(0)).toBe(true);
  expect(s.isDirty(1)).toBe(false);
});

test('flush writes all stores immediately', async () => {
  const w = newWorld(FOREST);
  const a = new MemoryStore();
  const b = new MemoryStore();
  const s = new AutosaveScheduler({
    stores: [{ store: a, minIntervalMs: 1e9 }, { store: b, minIntervalMs: 1e9 }],
    getWorld: () => w,
    now: () => 1,
  });
  s.markDirty();
  s.tick();
  await s.idle();
  s.markDirty();
  await s.flush();
  expect(a.dump().save_meta).toBeDefined();
  expect(b.dump().save_meta).toBeDefined();
});

test('restore puts player idle with saved hp and flasks', () => {
  const w = newWorld(FOREST);
  expect(restoreRuntime({ ...w, player: { ...w.player, hp: 0, flasks: 9 } })).toMatchObject({
    hp: 1,
    flasks: playerMaxFlasks(w),
    pos: w.player.pos,
  });
  expect(restoreRuntime({ ...w, player: { ...w.player, hp: 9999 } }).hp).toBe(playerMaxHp(w));
});

test('LocalStore uses a prefix on a Storage-like object', async () => {
  const backing = new Map<string, string>();
  const fake = {
    getItem: (k: string) => backing.get(k) ?? null,
    setItem: (k: string, v: string) => void backing.set(k, v),
    removeItem: (k: string) => void backing.delete(k),
  };
  const s = new LocalStore(fake);
  await s.set({ a: '1' });
  expect(backing.get('soul_a')).toBe('1');
  expect(await s.get(['a', 'b'])).toEqual({ a: '1', b: null });
  await s.remove(['a']);
  expect(backing.size).toBe(0);
});

test('TelegramCloudStore wraps callback API and writes meta last', async () => {
  const backing = new Map<string, string>();
  const order: string[] = [];
  const cloud: CloudStorageLike = {
    setItem: (k, v, cb) => { order.push(k); backing.set(k, v); setTimeout(() => cb?.(null, true)); },
    getItems: (keys, cb) => setTimeout(() => cb(null, Object.fromEntries(keys.map((k) => [k, backing.get(k) ?? ''])))),
    removeItems: (keys, cb) => { keys.forEach((k) => backing.delete(k)); setTimeout(() => cb?.(null, true)); },
  };
  const s = new TelegramCloudStore(cloud);
  await s.set({ save_meta: 'm', save_c0: 'x' });
  expect(order[order.length - 1]).toBe('save_meta');
  expect(await s.get(['save_c0', 'nope'])).toEqual({ save_c0: 'x', nope: null });
  const bad: CloudStorageLike = { ...cloud, setItem: (_k, _v, cb) => setTimeout(() => cb?.('ERR', false)) };
  await expect(new TelegramCloudStore(bad).set({ a: '1' })).rejects.toThrow();
});

test('loadStores marks a store whose read failed as not writable', async () => {
  const local = new MemoryStore();
  await save(local, { ...newWorld(FOREST), savedAt: 1000 });
  const failing: KeyValueStore = { get: () => Promise.reject(new Error('timeout')), set: async () => {}, remove: async () => {} };
  const r = await loadStores([local, failing]);
  expect(r.best?.world.savedAt).toBe(1000);
  expect(r.writable).toEqual([true, false]);
});

test('loadStores keeps an empty or corrupt store writable but not one holding a newer-version save', async () => {
  const empty = new MemoryStore();
  const corrupt = new MemoryStore();
  await corrupt.set({ save_meta: '{not json' });
  const newer = new MemoryStore();
  const rec = serialize({ ...newWorld(FOREST), savedAt: 5 });
  const meta = JSON.parse(rec.save_meta);
  await newer.set({ ...rec, save_meta: JSON.stringify({ ...meta, version: meta.version + 1 }) });
  const r = await loadStores([empty, corrupt, newer]);
  expect(r.best).toBeNull();
  expect(r.writable).toEqual([true, true, false]);
});

test('scheduler never writes to a store the load marked unwritable', async () => {
  const local = new MemoryStore();
  const cloud = new CountingStore();
  await save(cloud, { ...newWorld(FOREST), savedAt: 2000 });
  cloud.calls = [];
  const failingRead: KeyValueStore = { get: () => Promise.reject(new Error('timeout')), set: (i) => cloud.set(i), remove: (k) => cloud.remove(k) };
  const { writable } = await loadStores([local, failingRead]);
  const stores = [local, failingRead].filter((_, i) => writable[i]).map((store) => ({ store, minIntervalMs: 0 }));
  const sch = new AutosaveScheduler({ stores, getWorld: () => newWorld(FOREST), now: () => 3000 });
  sch.markDirty();
  await sch.flush();
  expect(cloud.calls).toEqual([]);
  expect((await loadBest([cloud]))?.world.savedAt).toBe(2000);
});

test('flush writes local right away even while a cloud write hangs', async () => {
  let w = newWorld(FOREST);
  const local = new MemoryStore();
  const hanging: KeyValueStore = { get: async () => ({}), set: () => new Promise(() => {}), remove: () => new Promise(() => {}) };
  const sch = new AutosaveScheduler({
    stores: [{ store: local, minIntervalMs: 0 }, { store: hanging, minIntervalMs: 0 }],
    getWorld: () => w,
    now: () => 10,
  });
  sch.markDirty();
  sch.tick();
  w = { ...w, playTimeMs: 4242 };
  sch.markDirty();
  await Promise.race([sch.flush(), new Promise((r) => setTimeout(r, 50))]);
  expect((await loadBest([local]))?.world.playTimeMs).toBe(4242);
});

test('migrate fills the v1.1 fields on an old save', () => {
  const old = JSON.parse(JSON.stringify(newWorld(FOREST))) as Record<string, unknown>;
  delete old.mapRegions;
  delete old.openedChests;
  delete old.defeatedElites;
  const r = migrate(old)!;
  expect(r.migrated).toBe(true);
  expect(r.world.mapRegions).toEqual([]);
  expect(r.world.openedChests).toEqual([]);
  expect(r.world.defeatedElites).toEqual([]);
});
