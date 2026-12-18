import type { Vec2 } from './types';

export type HitShape =
  | { kind: 'arc'; range: number; arcDeg: number }
  | { kind: 'line'; length: number; width: number }
  | { kind: 'circle'; radius: number };

function angleDiff(a: number, b: number): number {
  let d = (a - b) % (2 * Math.PI);
  if (d > Math.PI) d -= 2 * Math.PI;
  if (d < -Math.PI) d += 2 * Math.PI;
  return Math.abs(d);
}

export function hitTest(shape: HitShape, origin: Vec2, facingRad: number, target: Vec2, targetRadius: number): boolean {
  const dx = target.x - origin.x;
  const dy = target.y - origin.y;
  const dist = Math.hypot(dx, dy);
  switch (shape.kind) {
    case 'circle':
      return dist <= shape.radius + targetRadius;
    case 'arc': {
      if (dist <= targetRadius) return true;
      if (dist - targetRadius > shape.range) return false;
      const tolerance = Math.asin(Math.min(1, targetRadius / dist));
      const half = (shape.arcDeg * Math.PI) / 360;
      return angleDiff(Math.atan2(dy, dx), facingRad) <= half + tolerance;
    }
    case 'line': {
      const cos = Math.cos(facingRad);
      const sin = Math.sin(facingRad);
      const along = dx * cos + dy * sin;
      const across = -dx * sin + dy * cos;
      return along >= -targetRadius && along <= shape.length + targetRadius && Math.abs(across) <= shape.width / 2 + targetRadius;
    }
  }
}

/** Angles (radians) for a fan of `count` shots centred on `base`, `spreadDeg` apart. */
export function fanAngles(base: number, count: number, spreadDeg: number): number[] {
  const step = (spreadDeg * Math.PI) / 180;
  return Array.from({ length: count }, (_, i) => base + (i - (count - 1) / 2) * step);
}
