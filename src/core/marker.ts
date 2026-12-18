import { TILE } from './map';
import type { Vec2 } from './types';

export interface ViewRect {
  x: number;
  y: number;
  w: number;
  h: number;
}

/**
 * Where to draw an off-screen pointer: the point where the line from the view centre to `target`
 * leaves the view inset by `margin`, and the direction to the target. Null when the target is inside.
 */
export function edgeMarker(view: ViewRect, target: Vec2, margin: number): { x: number; y: number; angle: number } | null {
  const x0 = view.x + margin;
  const x1 = view.x + view.w - margin;
  const y0 = view.y + margin;
  const y1 = view.y + view.h - margin;
  if (target.x >= x0 && target.x <= x1 && target.y >= y0 && target.y <= y1) return null;
  const cx = view.x + view.w / 2;
  const cy = view.y + view.h / 2;
  const dx = target.x - cx;
  const dy = target.y - cy;
  // the target is outside the inset rect, so it is never at the centre: dx and dy are not both zero
  let k = Infinity;
  if (dx > 0) k = Math.min(k, (x1 - cx) / dx);
  if (dx < 0) k = Math.min(k, (x0 - cx) / dx);
  if (dy > 0) k = Math.min(k, (y1 - cy) / dy);
  if (dy < 0) k = Math.min(k, (y0 - cy) / dy);
  return { x: cx + dx * k, y: cy + dy * k, angle: Math.atan2(dy, dx) };
}

/** Distance in metres, one tile being one metre. */
export function metersTo(a: Vec2, b: Vec2): number {
  return Math.round(Math.hypot(b.x - a.x, b.y - a.y) / TILE);
}
