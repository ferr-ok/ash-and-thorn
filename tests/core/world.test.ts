import { expect, test } from 'vitest';
import { FOREST, TILE, isWalkable, tileAt, tileCenter, tileOf } from '../../src/core/map';
import {
  unstick,
  addDrop, killEnemy, lightBonfire, newWorld, openChest, pickFragment, pickUp, playerDied, playerMaxFlasks, playerMaxHp, recoverShards, restAt, updateSafePos,
  type WorldState,
} from '../../src/core/world';
import { equip, addItem } from '../../src/core/inventory';
import { ENEMIES } from '../../src/core/enemies';
import { BALANCE } from '../../src/core/balance';
import { META_KEY, deserialize, serialize } from '../../src/core/save/serialize';

const oak = FOREST.bonfires[0];
const ground = tileCenter(FOREST.playerStart);

function withShards(w: WorldState, n: number): WorldState {
  return { ...w, player: { ...w.player, shards: n } };
}

test('new world starts at playerStart with full hp and flasks', () => {
  const w = newWorld(FOREST);
  expect(w.player.pos).toEqual(ground);
  expect(w.player.hp).toBe(100);
  expect(w.player.flasks).toBe(BALANCE.flask.count);
  expect(w.lastBonfire).toBe(oak.id);
  expect(w.extraDrops).toEqual([]);
});

test('death drops shards at last safe position and respawns at bonfire', () => {
  let w = withShards(newWorld(FOREST), 120);
  w = { ...w, player: { ...w.player, hp: 5, flasks: 0, pos: { x: 999, y: 999 } } };
  w = playerDied(w, FOREST);
  expect(w.droppedShards).toEqual({ pos: ground, amount: 120 });
  expect(w.player.shards).toBe(0);
  expect(w.player.pos).toEqual(tileCenter(oak.tile));
  expect(w.player.hp).toBe(playerMaxHp(w));
  expect(w.player.flasks).toBe(playerMaxFlasks(w));
});

test('second death replaces drop', () => {
  let w = playerDied(withShards(newWorld(FOREST), 100), FOREST);
  const p2 = { x: ground.x + TILE, y: ground.y };
  w = updateSafePos(withShards(w, 30), p2, FOREST, false);
  w = playerDied(w, FOREST);
  expect(w.droppedShards).toEqual({ pos: p2, amount: 30 });
});

test('dying with no shards loses the old drop', () => {
  let w = playerDied(withShards(newWorld(FOREST), 100), FOREST);
  w = playerDied(w, FOREST);
  expect(w.droppedShards).toBeNull();
});

test('drop uses last safe position', () => {
  let w = newWorld(FOREST);
  w = updateSafePos(w, { x: -500, y: -500 }, FOREST, false);
  expect(w.player.lastSafePos).toEqual(ground);
  const a = FOREST.bossArena.rect;
  const inArena = tileCenter({ x: a.x + 5, y: a.y + 4 });
  expect(updateSafePos(w, inArena, FOREST, true).player.lastSafePos).toEqual(ground);
  expect(updateSafePos(w, inArena, FOREST, false).player.lastSafePos).toEqual(inArena);
});

test('safe position avoids tiles next to water', () => {
  let found: { x: number; y: number } | null = null;
  for (let y = 0; y < FOREST.height && !found; y++)
    for (let x = 0; x < FOREST.width && !found; x++)
      if (FOREST.tiles[y][x] === '.' && FOREST.tiles[y + 1]?.[x] === '~') found = { x, y };
  expect(found).not.toBeNull();
  const w = updateSafePos(newWorld(FOREST), tileCenter(found!), FOREST, false);
  expect(w.player.lastSafePos).toEqual(ground);
});

test('recovering shards adds them back and clears drop', () => {
  let w = playerDied(withShards(newWorld(FOREST), 100), FOREST);
  w = recoverShards(withShards(w, 7));
  expect(w.player.shards).toBe(107);
  expect(w.droppedShards).toBeNull();
});

test('rest refills flasks with bloodPact -1 and respawns enemies', () => {
  let w = newWorld(FOREST);
  w = { ...w, player: { ...w.player, inv: equip(addItem(w.player.inv, 'bloodPact'), 'talisman0', 'bloodPact'), flasks: 0, hp: 3 } };
  w = { ...w, killedEnemies: ['x'], enemyHp: { y: 10 } };
  const gate = FOREST.bonfires[1];
  w = restAt(w, gate.id, FOREST);
  expect(w.player.flasks).toBe(BALANCE.flask.count - 1);
  expect(w.player.hp).toBe(playerMaxHp(w));
  expect(w.killedEnemies).toEqual([]);
  expect(w.enemyHp).toEqual({});
  expect(w.lastBonfire).toBe(gate.id);
  expect(w.litBonfires).toContain(gate.id);
});

test('pickUp adds the item and is idempotent', () => {
  const dagger = FOREST.items.find((i) => i.item === 'dagger')!;
  let w = pickUp(newWorld(FOREST), dagger.id, FOREST);
  expect(w.player.inv.weapons.dagger).toBe(0);
  expect(w.pickedItems).toContain(dagger.id);
  const herb = FOREST.items.find((i) => i.item === 'herb')!;
  w = pickUp(pickUp(w, herb.id, FOREST), herb.id, FOREST);
  expect(w.player.inv.consumables.herb).toBe(herb.count);
});

test('killEnemy grants shards, rolls drops, records kill', () => {
  const s = FOREST.enemies.find((e) => e.kind === 'shambler')!;
  const r = killEnemy(newWorld(FOREST), s.id, 'shambler', () => 0);
  expect(r.world.player.shards).toBe(ENEMIES.shambler.shards);
  expect(r.drops).toEqual(['axe']);
  expect(r.world.killedEnemies).toContain(s.id);
  expect(killEnemy(newWorld(FOREST), s.id, 'shambler', () => 0.99).drops).toEqual([]);
});

test('greedCharm multiplies shards from kills', () => {
  let w = newWorld(FOREST);
  w = { ...w, player: { ...w.player, inv: equip(addItem(w.player.inv, 'greedCharm'), 'talisman0', 'greedCharm') } };
  const r = killEnemy(w, 'e', 'hound', () => 0.5);
  expect(r.world.player.shards).toBe(Math.round(ENEMIES.hound.shards * 1.25));
});

test('boss stays defeated after death and rest', () => {
  let w = killEnemy(newWorld(FOREST), FOREST.bossArena.bossId, 'thornMatron', () => 0.5).world;
  expect(w.bossDefeated).toBe(true);
  w = restAt(playerDied(w, FOREST), oak.id, FOREST);
  expect(w.bossDefeated).toBe(true);
});

test('enemy drop becomes pickup', () => {
  let w = addDrop(newWorld(FOREST), 'g1', 'spear', { x: 10, y: 20 });
  expect(w.extraDrops).toEqual([{ id: 'drop_g1_0', item: 'spear', pos: { x: 10, y: 20 } }]);
  w = pickUp(w, 'drop_g1_0', FOREST);
  expect(w.player.inv.weapons.spear).toBe(0);
  expect(w.extraDrops).toEqual([]);
});

test('enemy drop becomes pickup and survives save roundtrip', () => {
  const w = addDrop(newWorld(FOREST), 'g1', 'spear', { x: 10, y: 20 });
  const { [META_KEY]: meta, ...chunks } = serialize(w);
  const r = deserialize(meta, chunks);
  if (!('world' in r)) throw new Error(`load failed: ${r.error}`);
  expect(r.world.extraDrops).toEqual([{ id: 'drop_g1_0', item: 'spear', pos: { x: 10, y: 20 } }]);
  const after = pickUp(r.world, 'drop_g1_0', FOREST);
  expect(after.player.inv.weapons.spear).toBe(0);
  expect(after.extraDrops).toEqual([]);
});

test('world transitions do not mutate input', () => {
  const w = newWorld(FOREST);
  const snapshot = JSON.stringify(w);
  playerDied(withShards(w, 10), FOREST);
  restAt(w, oak.id, FOREST);
  killEnemy(w, 'e', 'hound', () => 0);
  expect(JSON.stringify(w)).toBe(snapshot);
});

test('lighting a bonfire makes it the respawn point', () => {
  const gate = FOREST.bonfires.find((b) => b.id === 'gate')!;
  let w = lightBonfire(newWorld(FOREST), gate.id, FOREST);
  expect(w.litBonfires).toContain('gate');
  expect(w.lastBonfire).toBe('gate');
  w = playerDied({ ...w, player: { ...w.player, shards: 10 } }, FOREST);
  expect(w.player.pos).toEqual(tileCenter(gate.tile));
  expect(lightBonfire(w, 'nope', FOREST)).toBe(w);
});

test('new world has empty mapRegions, openedChests, defeatedElites', () => {
  const w = newWorld(FOREST);
  expect(w.mapRegions).toEqual([]);
  expect(w.openedChests).toEqual([]);
  expect(w.defeatedElites).toEqual([]);
});

test('pickFragment is idempotent', () => {
  const w = pickFragment(pickFragment(newWorld(FOREST), 'south'), 'south');
  expect(w.mapRegions).toEqual(['south']);
});

test('openChest adds loot once', () => {
  const loot = [{ item: 'fireFlask' as const, count: 3 }, { item: 'ember' as const, count: 2 }];
  const w0 = newWorld(FOREST);
  const flasks0 = w0.player.inv.consumables.fireFlask ?? 0;
  const embers0 = w0.player.inv.materials.ember ?? 0;
  const w1 = openChest(w0, 'farmChest', loot);
  expect(w1.player.inv.consumables.fireFlask).toBe(flasks0 + 3);
  expect(w1.player.inv.materials.ember).toBe(embers0 + 2);
  expect(w1.openedChests).toEqual(['farmChest']);
  expect(openChest(w1, 'farmChest', loot)).toBe(w1);
});

test('defeatedElites survive restAt and playerDied', () => {
  let w: WorldState = { ...newWorld(FOREST), defeatedElites: ['a1'] };
  w = restAt(w, oak.id, FOREST);
  w = playerDied(w, FOREST);
  expect(w.defeatedElites).toEqual(['a1']);
});

test('killing a non-elite does not touch defeatedElites', () => {
  const { world } = killEnemy(newWorld(FOREST), 's1', 'shambler', () => 0.99);
  expect(world.defeatedElites).toEqual([]);
});

test('killing an elite records it in defeatedElites once', () => {
  let { world } = killEnemy(newWorld(FOREST), 'a1', 'alphaHound', () => 0);
  ({ world } = killEnemy(world, 'a1', 'alphaHound', () => 0));
  expect(world.defeatedElites).toEqual(['a1']);
});

test('unstick moves a hero, safe spot and shards saved inside v1.1 walls onto the nearest open tile', () => {
  // (4,65) was open ground in v1 and is the farm palisade now
  const inWall = tileCenter({ x: 4, y: 65 });
  expect(tileAt(FOREST, { x: 4, y: 65 })).toBe('P');
  const w0 = newWorld(FOREST);
  const w = { ...w0, player: { ...w0.player, pos: inWall, lastSafePos: inWall }, droppedShards: { pos: inWall, amount: 40 } };
  const u = unstick(w, FOREST);
  for (const p of [u.player.pos, u.player.lastSafePos, u.droppedShards!.pos]) {
    expect(isWalkable(FOREST, tileOf(p))).toBe(true);
    expect(Math.hypot(p.x - inWall.x, p.y - inWall.y)).toBeLessThanOrEqual(TILE * 1.5);
  }
  expect(u.droppedShards!.amount).toBe(40);
});

test('unstick leaves positions on open ground untouched', () => {
  const w = newWorld(FOREST);
  expect(unstick(w, FOREST)).toBe(w);
});
