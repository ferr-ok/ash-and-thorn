import { expect, test } from 'vitest';
import { FOREST, TILE, circleInsideArena, isBlocked, isWalkable, reachableFrom, regionOf, tileAt, type MapData } from '../../src/core/map';
import { ENEMIES } from '../../src/core/enemies';
import type { ItemId } from '../../src/core/items';

const key = (p: { x: number; y: number }) => `${p.x},${p.y}`;

test('map rows all have width', () => {
  expect(FOREST.tiles).toHaveLength(FOREST.height);
  for (const r of FOREST.tiles) expect(r).toHaveLength(FOREST.width);
});

test('every item, enemy, bonfire and the boss arena is reachable from the start', () => {
  const r = reachableFrom(FOREST, FOREST.playerStart);
  for (const p of [...FOREST.items, ...FOREST.enemies, ...FOREST.bonfires]) {
    expect(r.has(key(p.tile)), `${'id' in p ? p.id : ''} at ${key(p.tile)}`).toBe(true);
  }
  const a = FOREST.bossArena.rect;
  expect(r.has(key({ x: a.x + Math.floor(a.w / 2), y: a.y + Math.floor(a.h / 2) }))).toBe(true);
});

test('placements stand on plain ground', () => {
  for (const p of [...FOREST.items, ...FOREST.enemies, ...FOREST.bonfires]) expect(tileAt(FOREST, p.tile)).toBe('.');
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
