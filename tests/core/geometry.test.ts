import { expect, test } from 'vitest';
import { fanAngles, hitTest } from '../../src/core/geometry';

const o = { x: 0, y: 0 };

test('arc hits in front within range and angle', () => {
  const s = { kind: 'arc', range: 70, arcDeg: 110 } as const;
  expect(hitTest(s, o, 0, { x: 60, y: 0 }, 10)).toBe(true);
  expect(hitTest(s, o, 0, { x: -60, y: 0 }, 10)).toBe(false);
  expect(hitTest(s, o, 0, { x: 0, y: 60 }, 10)).toBe(false);
});

test('target radius extends reach', () => {
  expect(hitTest({ kind: 'arc', range: 70, arcDeg: 110 }, o, 0, { x: 78, y: 0 }, 10)).toBe(true);
  expect(hitTest({ kind: 'arc', range: 70, arcDeg: 110 }, o, 0, { x: 85, y: 0 }, 10)).toBe(false);
});

test('arc works across the -pi/pi wrap', () => {
  const s = { kind: 'arc', range: 70, arcDeg: 90 } as const;
  expect(hitTest(s, o, Math.PI, { x: -60, y: 5 }, 5)).toBe(true);
  expect(hitTest(s, o, Math.PI, { x: -60, y: -5 }, 5)).toBe(true);
});

test('target overlapping origin is always hit by arc', () => {
  expect(hitTest({ kind: 'arc', range: 70, arcDeg: 30 }, o, 0, { x: -3, y: 0 }, 10)).toBe(true);
});

test('line hit', () => {
  const s = { kind: 'line', length: 130, width: 20 } as const;
  expect(hitTest(s, o, 0, { x: 120, y: 5 }, 5)).toBe(true);
  expect(hitTest(s, o, 0, { x: 120, y: 40 }, 5)).toBe(false);
  expect(hitTest(s, o, 0, { x: -20, y: 0 }, 5)).toBe(false);
});

test('rotated line', () => {
  const s = { kind: 'line', length: 130, width: 20 } as const;
  expect(hitTest(s, o, Math.PI / 2, { x: 0, y: 100 }, 5)).toBe(true);
});

test('circle hit', () => {
  const s = { kind: 'circle', radius: 50 } as const;
  expect(hitTest(s, o, 0, { x: 0, y: -55 }, 10)).toBe(true);
  expect(hitTest(s, o, 0, { x: 0, y: -70 }, 10)).toBe(false);
});

test('fanAngles spreads evenly around the base angle', () => {
  const r = fanAngles(0, 3, 20);
  const deg = Math.PI / 180;
  expect(r).toHaveLength(3);
  expect(r[0]).toBeCloseTo(-20 * deg);
  expect(r[1]).toBeCloseTo(0);
  expect(r[2]).toBeCloseTo(20 * deg);
  expect(fanAngles(1, 1, 20)).toEqual([1]);
});
