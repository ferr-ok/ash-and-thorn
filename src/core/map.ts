import type { EnemyKind } from './enemies';
import type { ItemId } from './items';
import type { Vec2 } from './types';

export const TILE = 64;

export interface Rect {
  x: number;
  y: number;
  w: number;
  h: number;
}

export type RegionId = 'south' | 'river' | 'east';

export interface Region {
  id: RegionId;
  nameKey: string;
  rects: Rect[];
}

export interface EnemyPlacement {
  id: string;
  kind: EnemyKind;
  tile: Vec2;
  /** Patrol waypoints in tiles; route[0] equals tile. Consecutive points share a row or a column. */
  route?: Vec2[];
  /** Enemies of one group wake together. */
  group?: string;
}

export interface MapData {
  width: number;
  height: number;
  /** Legend: '#' tree/wall, '.' ground, '~' deep water, ',' thicket (slow), 'G' boss gate, 'H' hut wall, 'P' palisade. */
  tiles: string[];
  bonfires: { id: string; tile: Vec2 }[];
  enemies: EnemyPlacement[];
  items: { id: string; item: ItemId; count: number; tile: Vec2 }[];
  bossArena: { rect: Rect; gateTile: Vec2; bossId: string };
  playerStart: Vec2;
  regions: Region[];
  /** One map fragment per region: picking it up reveals that region on the map. */
  fragments: { regionId: RegionId; tile: Vec2 }[];
  chests: { id: string; tile: Vec2; loot: { item: ItemId; count: number }[] }[];
}

export function tileAt(map: MapData, t: Vec2): string {
  if (t.x < 0 || t.y < 0 || t.x >= map.width || t.y >= map.height) return '#';
  return map.tiles[t.y][t.x];
}

export function isWalkable(map: MapData, t: Vec2): boolean {
  const c = tileAt(map, t);
  return c === '.' || c === ',' || c === 'G';
}

/** Walls, trees, huts, palisade, deep water and out of bounds block movement; the gate only while closed. */
export function isBlocked(map: MapData, t: Vec2, gateClosed: boolean): boolean {
  const c = tileAt(map, t);
  return c === '#' || c === '~' || c === 'H' || c === 'P' || (c === 'G' && gateClosed);
}

export function regionOf(map: MapData, t: Vec2): RegionId | null {
  for (const r of map.regions) if (r.rects.some((rc) => inRect(t, rc))) return r.id;
  return null;
}

export function tileCenter(t: Vec2): Vec2 {
  return { x: t.x * TILE + TILE / 2, y: t.y * TILE + TILE / 2 };
}

export function tileOf(p: Vec2): Vec2 {
  return { x: Math.floor(p.x / TILE), y: Math.floor(p.y / TILE) };
}

export function inRect(t: Vec2, r: Rect): boolean {
  return t.x >= r.x && t.x < r.x + r.w && t.y >= r.y && t.y < r.y + r.h;
}

/** True when the whole circle is inside the boss arena: no part of it still touches the gate or the path behind it. */
export function circleInsideArena(map: MapData, pos: Vec2, r: number): boolean {
  const a = map.bossArena.rect;
  return pos.x - r >= a.x * TILE && pos.x + r < (a.x + a.w) * TILE && pos.y - r >= a.y * TILE && pos.y + r < (a.y + a.h) * TILE;
}

export function reachableFrom(map: MapData, start: Vec2): Set<string> {
  const seen = new Set<string>();
  const queue: Vec2[] = [start];
  seen.add(`${start.x},${start.y}`);
  while (queue.length) {
    const p = queue.shift()!;
    for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      const n = { x: p.x + dx, y: p.y + dy };
      const k = `${n.x},${n.y}`;
      if (!seen.has(k) && isWalkable(map, n)) {
        seen.add(k);
        queue.push(n);
      }
    }
  }
  return seen;
}

// ── The forest ────────────────────────────────────────────────

const W = 60;
const H = 80;

function buildTiles(): string[] {
  const g: string[][] = Array.from({ length: H }, () => Array<string>(W).fill('#'));
  const fill = (x0: number, y0: number, x1: number, y1: number, ch = '.') => {
    for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) g[y][x] = ch;
  };

  // Start clearing with the Old Oak bonfire.
  fill(23, 64, 36, 76);
  fill(34, 66, 35, 67, ',');
  // West path to the ruined hut.
  fill(12, 69, 22, 71);
  fill(3, 61, 13, 73);
  g[66][7] = '#';
  g[66][9] = '#';
  fill(5, 61, 8, 62, '#');
  // North path to the hound hollow.
  fill(28, 51, 31, 63);
  fill(19, 39, 40, 50);
  fill(20, 48, 22, 50, ',');
  fill(26, 44, 27, 45, '#');
  // West: riverbank.
  fill(8, 44, 18, 46);
  fill(3, 37, 12, 47);
  // River with a bridge.
  fill(3, 34, 44, 36, '~');
  fill(28, 34, 31, 38);
  // Lantern grove north of the river.
  fill(5, 14, 45, 33);
  for (const [x, y] of [[12, 20], [20, 26], [36, 24], [26, 18], [40, 30], [16, 30], [9, 25], [43, 22]]) fill(x, y, x + 1, y + 1, '#');
  fill(30, 28, 33, 30, ',');
  fill(10, 16, 12, 17, ',');
  // Hidden nook with heavy armour, west of the gate path.
  fill(20, 11, 24, 13);
  // Gate path and the boss arena.
  fill(28, 11, 31, 13);
  fill(28, 10, 31, 10, 'G');
  fill(19, 1, 40, 9);
  for (const [x, y] of [[21, 3], [38, 3], [21, 7], [38, 7]]) g[y][x] = '#';
  // East: cliff path to the axe.
  fill(41, 44, 47, 46);
  fill(47, 24, 50, 46);
  fill(47, 17, 56, 23);
  fill(51, 44, 56, 47);
  return g.map((r) => r.join(''));
}

const t = (x: number, y: number): Vec2 => ({ x, y });

export const FOREST: MapData = {
  width: W,
  height: H,
  tiles: buildTiles(),
  playerStart: t(30, 72),
  bonfires: [
    { id: 'oak', tile: t(30, 69) },
    { id: 'gate', tile: t(30, 13) },
  ],
  enemies: [
    { id: 's1', kind: 'shambler', tile: t(8, 68) },
    { id: 'h1', kind: 'hound', tile: t(24, 44) },
    { id: 'h2', kind: 'hound', tile: t(35, 47) },
    { id: 'h3', kind: 'hound', tile: t(30, 41) },
    { id: 'h4', kind: 'hound', tile: t(7, 43) },
    { id: 's2', kind: 'shambler', tile: t(48, 30) },
    { id: 's3', kind: 'shambler', tile: t(49, 38) },
    { id: 'g1', kind: 'thornGuard', tile: t(53, 20) },
    { id: 'l1', kind: 'lanternKeeper', tile: t(14, 24) },
    { id: 'l2', kind: 'lanternKeeper', tile: t(32, 20) },
    { id: 'l3', kind: 'lanternKeeper', tile: t(24, 30) },
    { id: 'g2', kind: 'thornGuard', tile: t(27, 16) },
    { id: 'g3', kind: 'thornGuard', tile: t(33, 16) },
    { id: 'matron', kind: 'thornMatron', tile: t(30, 5) },
  ],
  items: [
    { id: 'i_dagger', item: 'dagger', count: 1, tile: t(5, 64) },
    { id: 'i_herb_hut', item: 'herb', count: 3, tile: t(11, 72) },
    { id: 'i_ember_hollow', item: 'ember', count: 2, tile: t(38, 40) },
    { id: 'i_leather', item: 'leather', count: 1, tile: t(10, 38) },
    { id: 'i_greed', item: 'greedCharm', count: 1, tile: t(4, 46) },
    { id: 'i_ember_bank', item: 'ember', count: 1, tile: t(6, 40) },
    { id: 'i_quick', item: 'quickBreath', count: 1, tile: t(6, 15) },
    { id: 'i_iron', item: 'ironSkin', count: 1, tile: t(44, 15) },
    { id: 'i_feather', item: 'featherStep', count: 1, tile: t(6, 32) },
    { id: 'i_ember_grove', item: 'ember', count: 1, tile: t(12, 28) },
    { id: 'i_ember_grove2', item: 'ember', count: 2, tile: t(42, 18) },
    { id: 'i_ember_north', item: 'ember', count: 1, tile: t(24, 15) },
    { id: 'i_knives', item: 'throwingKnife', count: 5, tile: t(20, 16) },
    { id: 'i_fire', item: 'fireFlask', count: 3, tile: t(40, 28) },
    { id: 'i_ironplate', item: 'ironplate', count: 1, tile: t(21, 12) },
    { id: 'i_axe', item: 'axe', count: 1, tile: t(55, 18) },
    { id: 'i_ember_cliff', item: 'ember', count: 2, tile: t(54, 22) },
    { id: 'i_blood', item: 'bloodPact', count: 1, tile: t(55, 46) },
    { id: 'i_ember_nook', item: 'ember', count: 1, tile: t(53, 45) },
    { id: 'i_herb_cliff', item: 'herb', count: 2, tile: t(48, 26) },
  ],
  bossArena: { rect: { x: 19, y: 1, w: 22, h: 9 }, gateTile: t(29, 10), bossId: 'matron' },
  regions: [
    { id: 'south', nameKey: 'region.south', rects: [{ x: 0, y: 51, w: W, h: H - 51 }] },
    { id: 'river', nameKey: 'region.river', rects: [{ x: 0, y: 14, w: 41, h: 37 }] },
    { id: 'east', nameKey: 'region.east', rects: [{ x: 41, y: 0, w: W - 41, h: 51 }, { x: 0, y: 0, w: 41, h: 14 }] },
  ],
  fragments: [],
  chests: [],
};
