import { BALANCE } from './balance';
import { ENEMIES, type EnemyKind } from './enemies';
import { addItem, combinedMods, startingInventory, type InventoryState } from './inventory';
import type { ItemId } from './items';
import { inRect, tileAt, tileCenter, tileOf, type MapData } from './map';
import { maxHp, startingStats, type StatLevels } from './stats';
import type { Lang, Rng, Vec2 } from './types';

export interface ExtraDrop {
  id: string;
  item: ItemId;
  pos: Vec2;
}

export interface WorldState {
  version: 1;
  savedAt: number;
  lang: Lang | null;
  player: {
    pos: Vec2;
    hp: number;
    flasks: number;
    shards: number;
    stats: StatLevels;
    inv: InventoryState;
    lastSafePos: Vec2;
  };
  lastBonfire: string;
  litBonfires: string[];
  pickedItems: string[];
  killedEnemies: string[];
  enemyHp: Record<string, number>;
  droppedShards: { pos: Vec2; amount: number } | null;
  extraDrops: ExtraDrop[];
  bossDefeated: boolean;
  playTimeMs: number;
  /** Map regions revealed by picked-up fragments. */
  mapRegions: string[];
  openedChests: string[];
  /** Named elites stay dead for good, like the boss. */
  defeatedElites: string[];
}

export function playerMaxHp(w: WorldState): number {
  return Math.round(maxHp(w.player.stats) * combinedMods(w.player.inv).maxHpMult);
}

export function playerMaxFlasks(w: WorldState): number {
  return Math.max(0, BALANCE.flask.count + combinedMods(w.player.inv).flaskCountAdd);
}

export function newWorld(map: MapData): WorldState {
  const pos = tileCenter(map.playerStart);
  const w: WorldState = {
    version: 1,
    savedAt: 0,
    lang: null,
    player: {
      pos,
      hp: 0,
      flasks: 0,
      shards: 0,
      stats: startingStats(),
      inv: startingInventory(),
      lastSafePos: pos,
    },
    lastBonfire: map.bonfires[0].id,
    litBonfires: [],
    pickedItems: [],
    killedEnemies: [],
    enemyHp: {},
    droppedShards: null,
    extraDrops: [],
    bossDefeated: false,
    playTimeMs: 0,
    mapRegions: [],
    openedChests: [],
    defeatedElites: [],
  };
  return { ...w, player: { ...w.player, hp: playerMaxHp(w), flasks: playerMaxFlasks(w) } };
}

function bonfirePos(map: MapData, id: string): Vec2 {
  const b = map.bonfires.find((x) => x.id === id) ?? map.bonfires[0];
  return tileCenter(b.tile);
}

export function pickUp(w: WorldState, placementId: string, map: MapData): WorldState {
  const placed = map.items.find((i) => i.id === placementId);
  if (placed) {
    if (w.pickedItems.includes(placementId)) return w;
    return {
      ...w,
      pickedItems: [...w.pickedItems, placementId],
      player: { ...w.player, inv: addItem(w.player.inv, placed.item, placed.count) },
    };
  }
  const drop = w.extraDrops.find((d) => d.id === placementId);
  if (!drop) return w;
  return {
    ...w,
    extraDrops: w.extraDrops.filter((d) => d.id !== placementId),
    player: { ...w.player, inv: addItem(w.player.inv, drop.item, 1) },
  };
}

export function addDrop(w: WorldState, enemyId: string, item: ItemId, pos: Vec2): WorldState {
  let n = 0;
  while (w.extraDrops.some((d) => d.id === `drop_${enemyId}_${n}`)) n++;
  return { ...w, extraDrops: [...w.extraDrops, { id: `drop_${enemyId}_${n}`, item, pos }] };
}

export function killEnemy(w: WorldState, enemyId: string, kind: EnemyKind, rng: Rng): { world: WorldState; drops: ItemId[] } {
  const def = ENEMIES[kind];
  const mods = combinedMods(w.player.inv);
  const drops = def.drops.filter((d) => rng() < d.chance).map((d) => d.item);
  const enemyHp = { ...w.enemyHp };
  delete enemyHp[enemyId];
  return {
    world: {
      ...w,
      player: { ...w.player, shards: w.player.shards + Math.round(def.shards * mods.shardMult) },
      killedEnemies: w.killedEnemies.includes(enemyId) ? w.killedEnemies : [...w.killedEnemies, enemyId],
      enemyHp,
      bossDefeated: w.bossDefeated || def.boss !== undefined,
      defeatedElites: def.elite && !w.defeatedElites.includes(enemyId) ? [...w.defeatedElites, enemyId] : w.defeatedElites,
    },
    drops,
  };
}

function refilled(w: WorldState): WorldState {
  return { ...w, player: { ...w.player, hp: playerMaxHp(w), flasks: playerMaxFlasks(w) } };
}

export function playerDied(w: WorldState, map: MapData): WorldState {
  const shards = w.player.shards;
  const pos = bonfirePos(map, w.lastBonfire);
  return refilled({
    ...w,
    droppedShards: shards > 0 ? { pos: w.player.lastSafePos, amount: shards } : null,
    player: { ...w.player, shards: 0, pos, lastSafePos: pos },
    killedEnemies: [],
    enemyHp: {},
  });
}

export function recoverShards(w: WorldState): WorldState {
  if (!w.droppedShards) return w;
  return { ...w, player: { ...w.player, shards: w.player.shards + w.droppedShards.amount }, droppedShards: null };
}

/** Lighting a bonfire marks it lit and makes it the respawn point (no rest, no enemy reset). */
export function lightBonfire(w: WorldState, bonfireId: string, map: MapData): WorldState {
  if (!map.bonfires.some((b) => b.id === bonfireId)) return w;
  const litBonfires = w.litBonfires.includes(bonfireId) ? w.litBonfires : [...w.litBonfires, bonfireId];
  return { ...w, litBonfires, lastBonfire: bonfireId };
}

export function pickFragment(w: WorldState, regionId: string): WorldState {
  if (w.mapRegions.includes(regionId)) return w;
  return { ...w, mapRegions: [...w.mapRegions, regionId] };
}

export function openChest(w: WorldState, chestId: string, loot: { item: ItemId; count: number }[]): WorldState {
  if (w.openedChests.includes(chestId)) return w;
  let inv = w.player.inv;
  for (const l of loot) inv = addItem(inv, l.item, l.count);
  return { ...w, player: { ...w.player, inv }, openedChests: [...w.openedChests, chestId] };
}

export function restAt(w: WorldState, bonfireId: string, map: MapData): WorldState {
  if (!map.bonfires.some((b) => b.id === bonfireId)) return w;
  return refilled({
    ...w,
    lastBonfire: bonfireId,
    litBonfires: w.litBonfires.includes(bonfireId) ? w.litBonfires : [...w.litBonfires, bonfireId],
    killedEnemies: [],
    enemyHp: {},
  });
}

/** Remembers where shards should drop on death: plain ground, away from water, not inside an active boss fight. */
export function updateSafePos(w: WorldState, pos: Vec2, map: MapData, bossFightActive: boolean): WorldState {
  const t = tileOf(pos);
  if (tileAt(map, t) !== '.') return w;
  for (let dy = -1; dy <= 1; dy++)
    for (let dx = -1; dx <= 1; dx++) if (tileAt(map, { x: t.x + dx, y: t.y + dy }) === '~') return w;
  if (bossFightActive && inRect(t, map.bossArena.rect)) return w;
  return { ...w, player: { ...w.player, lastSafePos: { ...pos } } };
}
