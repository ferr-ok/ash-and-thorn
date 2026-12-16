import { TILE } from './map';
import type { Vec2 } from './types';

const STEP = 8;

function hitsTile(cx: number, cy: number, r: number, tx: number, ty: number): boolean {
  const nx = Math.max(tx * TILE, Math.min(cx, (tx + 1) * TILE));
  const ny = Math.max(ty * TILE, Math.min(cy, (ty + 1) * TILE));
  return (cx - nx) ** 2 + (cy - ny) ** 2 < r * r;
}

export function circleBlocked(p: Vec2, r: number, blocked: (tx: number, ty: number) => boolean): boolean {
  const x0 = Math.floor((p.x - r) / TILE);
  const x1 = Math.floor((p.x + r) / TILE);
  const y0 = Math.floor((p.y - r) / TILE);
  const y1 = Math.floor((p.y + r) / TILE);
  for (let ty = y0; ty <= y1; ty++)
    for (let tx = x0; tx <= x1; tx++) if (blocked(tx, ty) && hitsTile(p.x, p.y, r, tx, ty)) return true;
  return false;
}

/** Moves a circle through a tile grid, sliding along walls. Axis-separated with small substeps. */
export function moveCircle(pos: Vec2, delta: Vec2, r: number, blocked: (tx: number, ty: number) => boolean): Vec2 {
  const steps = Math.max(1, Math.ceil(Math.max(Math.abs(delta.x), Math.abs(delta.y)) / STEP));
  const sx = delta.x / steps;
  const sy = delta.y / steps;
  let x = pos.x;
  let y = pos.y;
  let xFree = true;
  let yFree = true;
  for (let i = 0; i < steps; i++) {
    if (xFree && sx !== 0) {
      if (circleBlocked({ x: x + sx, y }, r, blocked)) xFree = false;
      else x += sx;
    }
    if (yFree && sy !== 0) {
      if (circleBlocked({ x, y: y + sy }, r, blocked)) yFree = false;
      else y += sy;
    }
  }
  return { x, y };
}
