import { expect, test } from 'vitest';
import { FOREST, TILE, circleInsideArena, isBlocked, isWalkable, reachableFrom, regionOf, tileAt, type MapData } from '../../src/core/map';
import { ENEMIES } from '../../src/core/enemies';
import type { ItemId } from '../../src/core/items';

const key = (p: { x: number; y: number }) => `${p.x},${p.y}`;

test('map rows all have width', () => {
  expect(FOREST.tiles).toHaveLength(FOREST.height);
  for (const r of FOREST.tiles) expect(r).toHaveLength(FOREST.width);
});

test('every item, enemy, bonfire, chest, fragment and the boss arena is reachable from the start', () => {
  const r = reachableFrom(FOREST, FOREST.playerStart);
  for (const p of [...FOREST.items, ...FOREST.enemies, ...FOREST.bonfires, ...FOREST.chests, ...FOREST.fragments]) {
    expect(r.has(key(p.tile)), `${'id' in p ? p.id : ''} at ${key(p.tile)}`).toBe(true);
  }
  const a = FOREST.bossArena.rect;
  expect(r.has(key({ x: a.x + Math.floor(a.w / 2), y: a.y + Math.floor(a.h / 2) }))).toBe(true);
});

test('placements stand on plain ground', () => {
  for (const p of [...FOREST.items, ...FOREST.enemies, ...FOREST.bonfires, ...FOREST.chests, ...FOREST.fragments]) {
    expect(tileAt(FOREST, p.tile), JSON.stringify(p.tile)).toBe('.');
  }
  expect(tileAt(FOREST, FOREST.playerStart)).toBe('.');
});

test('boss arena is only reachable through the gate', () => {
  const blocked = { ...FOREST, tiles: FOREST.tiles.map((r) => r.replace(/G/g, '#')) };
  const r = reachableFrom(blocked, FOREST.playerStart);
  const a = FOREST.bossArena.rect;
  expect(r.has(key({ x: a.x + Math.floor(a.w / 2), y: a.y + Math.floor(a.h / 2) }))).toBe(false);
});

test('all equipment from the spec is placed or dropped', () => {
  const placed = new Set<ItemId>(FOREST.items.map((i) => i.item));
  for (const id of ['dagger', 'leather', 'ironplate', 'axe', 'greedCharm', 'quickBreath', 'ironSkin', 'bloodPact', 'featherStep'] as ItemId[]) {
    expect(placed.has(id), id).toBe(true);
  }
  const dropped = new Set(Object.values(ENEMIES).flatMap((e) => e.drops.map((d) => d.item)));
  expect(dropped.has('spear')).toBe(true);
  expect(dropped.has('thornSickle')).toBe(true);
  expect(FOREST.enemies.some((e) => e.kind === 'thornGuard')).toBe(true);
});

test('every enemy kind appears and exactly one boss inside the arena', () => {
  const kinds = new Set(FOREST.enemies.map((e) => e.kind));
  for (const k of ['shambler', 'hound', 'thornGuard', 'lanternKeeper', 'thornMatron']) expect(kinds.has(k as never)).toBe(true);
  const bosses = FOREST.enemies.filter((e) => e.kind === 'thornMatron');
  expect(bosses).toHaveLength(1);
  expect(bosses[0].id).toBe(FOREST.bossArena.bossId);
  const a = FOREST.bossArena.rect;
  const t = bosses[0].tile;
  expect(t.x >= a.x && t.x < a.x + a.w && t.y >= a.y && t.y < a.y + a.h).toBe(true);
});

test('placement ids are unique', () => {
  const ids = [...FOREST.items, ...FOREST.enemies, ...FOREST.bonfires].map((p) => p.id);
  expect(new Set(ids).size).toBe(ids.length);
});

test('at least 10 ember in the map', () => {
  const ember = FOREST.items.filter((i) => i.item === 'ember').reduce((s, i) => s + i.count, 0);
  expect(ember).toBeGreaterThanOrEqual(10);
});

test('isWalkable', () => {
  expect(isWalkable(FOREST, { x: -1, y: 0 })).toBe(false);
  expect(isWalkable(FOREST, FOREST.playerStart)).toBe(true);
});

test('boss fight waits until the whole player circle is past the gate', () => {
  const r = 12;
  const gateTop = FOREST.bossArena.gateTile.y * TILE;
  const x = FOREST.bossArena.gateTile.x * TILE + TILE / 2;
  // centre already over the arena row, edge still on the gate tile: closing now would trap the player
  expect(circleInsideArena(FOREST, { x, y: gateTop - 1 }, r)).toBe(false);
  expect(circleInsideArena(FOREST, { x, y: gateTop - r }, r)).toBe(false);
  expect(circleInsideArena(FOREST, { x, y: gateTop - r - 1 }, r)).toBe(true);
  expect(circleInsideArena(FOREST, { x, y: gateTop + 20 }, r)).toBe(false);
});

function tiny(rows: string[]): MapData {
  return {
    ...FOREST, width: rows[0].length, height: rows.length, tiles: rows,
    regions: [
      { id: 'south', nameKey: 'region.south', rects: [{ x: 0, y: 1, w: 4, h: 1 }] },
      { id: 'river', nameKey: 'region.river', rects: [{ x: 0, y: 0, w: 4, h: 1 }] },
    ],
  };
}

test('isBlocked treats H and P as walls and G only when closed', () => {
  const m = tiny(['.HP~', '#G,.']);
  expect(isBlocked(m, { x: 0, y: 0 }, false)).toBe(false);
  expect(isBlocked(m, { x: 1, y: 0 }, false)).toBe(true);
  expect(isBlocked(m, { x: 2, y: 0 }, false)).toBe(true);
  expect(isBlocked(m, { x: 3, y: 0 }, false)).toBe(true);
  expect(isBlocked(m, { x: 0, y: 1 }, false)).toBe(true);
  expect(isBlocked(m, { x: 1, y: 1 }, false)).toBe(false);
  expect(isBlocked(m, { x: 1, y: 1 }, true)).toBe(true);
  expect(isBlocked(m, { x: 2, y: 1 }, true)).toBe(false);
  expect(isBlocked(m, { x: -1, y: 0 }, false)).toBe(true);
  expect(isWalkable(m, { x: 1, y: 0 })).toBe(false);
});

test('regionOf returns the region whose rect contains the tile', () => {
  const m = tiny(['....', '....']);
  expect(regionOf(m, { x: 2, y: 1 })).toBe('south');
  expect(regionOf(m, { x: 2, y: 0 })).toBe('river');
  expect(regionOf(m, { x: 9, y: 9 })).toBe(null);
});

test('placed enemies number 24-28, one boss, one of each elite', () => {
  expect(FOREST.enemies.length).toBeGreaterThanOrEqual(24);
  expect(FOREST.enemies.length).toBeLessThanOrEqual(28);
  for (const k of ['thornMatron', 'alphaHound', 'lanternWidow']) expect(FOREST.enemies.filter((e) => e.kind === k)).toHaveLength(1);
});

test('every walkable tile belongs to exactly one region', () => {
  for (let y = 0; y < FOREST.height; y++) {
    for (let x = 0; x < FOREST.width; x++) {
      if (!isWalkable(FOREST, { x, y })) continue;
      const n = FOREST.regions.filter((r) => r.rects.some((rc) => x >= rc.x && x < rc.x + rc.w && y >= rc.y && y < rc.y + rc.h)).length;
      expect(n, `${x},${y}`).toBe(1);
    }
  }
});

test('patrol routes run along rows or columns over walkable tiles, looping', () => {
  const patrols = FOREST.enemies.filter((e) => e.route);
  // forest patrols, apart from the farm's own walker
  const roaming = patrols.filter((e) => !e.group);
  expect(roaming.length).toBeGreaterThanOrEqual(2);
  expect(roaming.length).toBeLessThanOrEqual(3);
  for (const e of patrols) {
    const r = e.route!;
    expect(r[0]).toEqual(e.tile);
    for (let i = 0; i < r.length; i++) {
      const a = r[i];
      const b = r[(i + 1) % r.length];
      expect(a.x === b.x || a.y === b.y, `${e.id} leg ${i}`).toBe(true);
      const steps = Math.max(Math.abs(b.x - a.x), Math.abs(b.y - a.y));
      for (let k = 0; k <= steps; k++) {
        const p = { x: a.x + Math.sign(b.x - a.x) * k, y: a.y + Math.sign(b.y - a.y) * k };
        expect(tileAt(FOREST, p), `${e.id} at ${key(p)}`).toBe('.');
      }
    }
  }
});

test('one map fragment per region, inside that region', () => {
  expect(FOREST.fragments.map((f) => f.regionId).sort()).toEqual(['east', 'river', 'south']);
  for (const f of FOREST.fragments) expect(regionOf(FOREST, f.tile)).toBe(f.regionId);
});

test('groups: farm has 5-6, the pack 3-4 hounds, the gate 2-3 wardens', () => {
  const g = (id: string) => FOREST.enemies.filter((e) => e.group === id);
  expect(g('farm').length).toBeGreaterThanOrEqual(5);
  expect(g('farm').length).toBeLessThanOrEqual(6);
  expect(g('farm').some((e) => e.route)).toBe(true);
  expect(g('pack').every((e) => e.kind === 'hound')).toBe(true);
  expect(g('pack').length).toBeGreaterThanOrEqual(3);
  expect(g('pack').length).toBeLessThanOrEqual(4);
  expect(g('gate').every((e) => e.kind === 'thornGuard')).toBe(true);
  expect(g('gate').length).toBeGreaterThanOrEqual(2);
  expect(g('gate').length).toBeLessThanOrEqual(3);
});

test('farm: palisade with at least two openings, three huts, the chest inside', () => {
  const chest = FOREST.chests.find((c) => c.id === 'farmChest')!;
  expect(chest.loot).toEqual([{ item: 'fireFlask', count: 3 }, { item: 'ember', count: 2 }]);
  // the palisade ring: bounding box of all P tiles
  const ps: { x: number; y: number }[] = [];
  const hs: { x: number; y: number }[] = [];
  FOREST.tiles.forEach((row, y) => row.split('').forEach((c, x) => (c === 'P' ? ps : c === 'H' ? hs : []).push({ x, y })));
  const x0 = Math.min(...ps.map((p) => p.x)), x1 = Math.max(...ps.map((p) => p.x));
  const y0 = Math.min(...ps.map((p) => p.y)), y1 = Math.max(...ps.map((p) => p.y));
  expect(chest.tile.x > x0 && chest.tile.x < x1 && chest.tile.y > y0 && chest.tile.y < y1).toBe(true);
  // count runs of open tiles along the ring
  const ring: { x: number; y: number }[] = [];
  for (let x = x0; x <= x1; x++) ring.push({ x, y: y0 });
  for (let y = y0 + 1; y <= y1; y++) ring.push({ x: x1, y });
  for (let x = x1 - 1; x >= x0; x--) ring.push({ x, y: y1 });
  for (let y = y1 - 1; y > y0; y--) ring.push({ x: x0, y });
  const open = ring.map((p) => tileAt(FOREST, p) !== 'P');
  let runs = 0;
  open.forEach((o, i) => { if (o && !open[(i - 1 + open.length) % open.length]) runs++; });
  expect(runs).toBeGreaterThanOrEqual(2);
  // three huts: connected components of H tiles, each at least 2x2
  const seen = new Set<string>();
  let huts = 0;
  for (const h of hs) {
    if (seen.has(key(h))) continue;
    huts++;
    const stack = [h];
    let n = 0;
    while (stack.length) {
      const p = stack.pop()!;
      if (seen.has(key(p)) || tileAt(FOREST, p) !== 'H') continue;
      seen.add(key(p));
      n++;
      stack.push({ x: p.x + 1, y: p.y }, { x: p.x - 1, y: p.y }, { x: p.x, y: p.y + 1 }, { x: p.x, y: p.y - 1 });
    }
    expect(n).toBeGreaterThanOrEqual(4);
  }
  expect(huts).toBe(3);
  for (const e of FOREST.enemies.filter((e) => e.group === 'farm')) {
    expect(e.tile.x > x0 && e.tile.x < x1 && e.tile.y > y0 && e.tile.y < y1, e.id).toBe(true);
  }
});
