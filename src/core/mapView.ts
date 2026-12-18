import { regionOf, tileOf, type MapData } from './map';
import type { Vec2 } from './types';
import type { WorldState } from './world';

export type MapMarkerKind = 'bonfire' | 'bonfireLit' | 'player' | 'shards';

/** Per tile: is it inside a region the player has a fragment for? */
export function revealedTiles(map: MapData, regions: string[]): boolean[][] {
  return Array.from({ length: map.height }, (_, y) =>
    Array.from({ length: map.width }, (_, x) => {
      const r = regionOf(map, { x, y });
      return r !== null && regions.includes(r);
    }),
  );
}

/** What the map shows: bonfires in revealed regions, plus the player and dropped shards anywhere. Never enemies or loot. */
export function mapMarkers(map: MapData, w: WorldState, playerPos: Vec2): { kind: MapMarkerKind; tile: Vec2 }[] {
  const out: { kind: MapMarkerKind; tile: Vec2 }[] = [];
  for (const b of map.bonfires) {
    const r = regionOf(map, b.tile);
    if (r === null || !w.mapRegions.includes(r)) continue;
    out.push({ kind: w.litBonfires.includes(b.id) ? 'bonfireLit' : 'bonfire', tile: { ...b.tile } });
  }
  if (w.droppedShards) out.push({ kind: 'shards', tile: tileOf(w.droppedShards.pos) });
  out.push({ kind: 'player', tile: tileOf(playerPos) });
  return out;
}
