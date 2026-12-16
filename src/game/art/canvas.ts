import Phaser from 'phaser';
import { PALETTE, RES } from './palette';

export type Ctx = CanvasRenderingContext2D;
export type Rand = () => number;

export function mulberry32(seed: number): Rand {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function hashSeed(s: string): number {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619);
  return h >>> 0;
}

/** Origins (0..1) for textures whose pivot is not the centre. */
export const ORIGINS: Record<string, [number, number]> = {};

/**
 * Draws a texture in a canvas at RES× scale and registers it with Phaser.
 * `w`/`h` are on-screen sizes; the drawing callback works in on-screen units (ctx is pre-scaled).
 */
export function addTex(
  scene: Phaser.Scene,
  key: string,
  w: number,
  h: number,
  draw: (ctx: Ctx, rnd: Rand) => void,
  origin?: [number, number],
): void {
  if (scene.textures.exists(key)) scene.textures.remove(key);
  const canvas = document.createElement('canvas');
  canvas.width = Math.ceil(w * RES);
  canvas.height = Math.ceil(h * RES);
  const ctx = canvas.getContext('2d')!;
  ctx.scale(RES, RES);
  ctx.lineJoin = 'round';
  ctx.lineCap = 'round';
  draw(ctx, mulberry32(hashSeed(key)));
  scene.textures.addCanvas(key, canvas);
  if (origin) ORIGINS[key] = origin;
}

export function jit(rnd: Rand, amount: number): number {
  return (rnd() * 2 - 1) * amount;
}

/** Closed smooth wobbly shape through points (quadratic curves via midpoints). */
export function smoothPath(ctx: Ctx, pts: [number, number][]): void {
  const n = pts.length;
  ctx.beginPath();
  const mid = (i: number): [number, number] => {
    const a = pts[i % n];
    const b = pts[(i + 1) % n];
    return [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];
  };
  const m0 = mid(n - 1);
  ctx.moveTo(m0[0], m0[1]);
  for (let i = 0; i < n; i++) {
    const m = mid(i);
    ctx.quadraticCurveTo(pts[i][0], pts[i][1], m[0], m[1]);
  }
  ctx.closePath();
}

/** Straight-edged polygon with jittered vertices (paper-cut look). */
export function cutPath(ctx: Ctx, pts: [number, number][], rnd: Rand, j = 0.8): void {
  ctx.beginPath();
  pts.forEach(([x, y], i) => (i === 0 ? ctx.moveTo(x + jit(rnd, j), y + jit(rnd, j)) : ctx.lineTo(x + jit(rnd, j), y + jit(rnd, j))));
  ctx.closePath();
}

export function blob(ctx: Ctx, cx: number, cy: number, rx: number, ry: number, rnd: Rand, wobble = 0.08, n = 12): void {
  const pts: [number, number][] = [];
  for (let i = 0; i < n; i++) {
    const a = (i / n) * Math.PI * 2;
    const k = 1 + jit(rnd, wobble);
    pts.push([cx + Math.cos(a) * rx * k, cy + Math.sin(a) * ry * k]);
  }
  smoothPath(ctx, pts);
}

export function ink(ctx: Ctx, fill: string, width = 1.6): void {
  ctx.fillStyle = fill;
  ctx.fill();
  ctx.strokeStyle = PALETTE.ink;
  ctx.lineWidth = width;
  ctx.stroke();
}

/** Short inky strokes for texture/shading inside the current clip. */
export function hatch(ctx: Ctx, x: number, y: number, w: number, h: number, count: number, rnd: Rand, color: string = PALETTE.ink, len = 4, alpha = 0.35): void {
  ctx.save();
  ctx.strokeStyle = color;
  ctx.globalAlpha = alpha;
  ctx.lineWidth = 0.8;
  for (let i = 0; i < count; i++) {
    const px = x + rnd() * w;
    const py = y + rnd() * h;
    ctx.beginPath();
    ctx.moveTo(px, py);
    ctx.lineTo(px + len * 0.6 + jit(rnd, 1), py + len + jit(rnd, 1));
    ctx.stroke();
  }
  ctx.restore();
}

export function specks(ctx: Ctx, w: number, h: number, count: number, rnd: Rand, color: string, alpha = 0.25, size = 1.2): void {
  ctx.save();
  ctx.fillStyle = color;
  ctx.globalAlpha = alpha;
  for (let i = 0; i < count; i++) {
    ctx.beginPath();
    ctx.arc(rnd() * w, rnd() * h, size * (0.4 + rnd()), 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.restore();
}

export function line(ctx: Ctx, pts: [number, number][], width: number, color: string = PALETTE.ink): void {
  ctx.beginPath();
  pts.forEach(([x, y], i) => (i === 0 ? ctx.moveTo(x, y) : ctx.lineTo(x, y)));
  ctx.strokeStyle = color;
  ctx.lineWidth = width;
  ctx.stroke();
}
