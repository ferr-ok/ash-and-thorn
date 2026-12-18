import { expect, test } from 'vitest';
import { FOREST, regionOf, tileCenter } from '../../src/core/map';
import { mapMarkers, revealedTiles } from '../../src/core/mapView';
import { newWorld, type WorldState } from '../../src/core/world';

test('revealedTiles is true only inside the picked regions', () => {
  const r = revealedTiles(FOREST, ['south']);
  expect(r).toHaveLength(FOREST.height);
  expect(r[0]).toHaveLength(FOREST.width);
  expect(r[70][30]).toBe(true);
  expect(r[20][20]).toBe(false);
  for (let y = 0; y < FOREST.height; y++) for (let x = 0; x < FOREST.width; x++) expect(r[y][x]).toBe(regionOf(FOREST, { x, y }) === 'south');
  expect(revealedTiles(FOREST, []).flat().some(Boolean)).toBe(false);
});

test('markers: bonfires only in revealed regions, the player and shards always, never enemies', () => {
  let w: WorldState = { ...newWorld(FOREST), mapRegions: ['south'], litBonfires: ['oak'] };
  w = { ...w, droppedShards: { pos: tileCenter({ x: 30, y: 20 }), amount: 50 } };
  const m = mapMarkers(FOREST, w, tileCenter({ x: 20, y: 30 }));
  expect(m).toContainEqual({ kind: 'bonfireLit', tile: { x: 30, y: 69 } });
  expect(m.some((k) => k.kind.startsWith('bonfire') && k.tile.y === 13)).toBe(false); // gate bonfire is in the east region
  expect(m).toContainEqual({ kind: 'player', tile: { x: 20, y: 30 } });
  expect(m).toContainEqual({ kind: 'shards', tile: { x: 30, y: 20 } });
  expect(m.map((k) => k.kind).every((k) => ['bonfire', 'bonfireLit', 'player', 'shards'].includes(k))).toBe(true);
});

test('an unlit bonfire in a revealed region shows as unlit', () => {
  const w: WorldState = { ...newWorld(FOREST), mapRegions: ['east'] };
  const m = mapMarkers(FOREST, w, tileCenter(FOREST.playerStart));
  expect(m).toContainEqual({ kind: 'bonfire', tile: { x: 30, y: 13 } });
  expect(m.some((k) => k.kind === 'shards')).toBe(false);
});
