import { expect, test } from 'vitest';
import { edgeMarker, metersTo } from '../../src/core/marker';

const view = { x: 0, y: 0, w: 400, h: 300 };

test('target inside the inset view gets no arrow', () => {
  expect(edgeMarker(view, { x: 200, y: 150 }, 20)).toBeNull();
  expect(edgeMarker(view, { x: 370, y: 270 }, 20)).toBeNull();
});

test('target straight to the right pins to the right edge at the centre line', () => {
  const m = edgeMarker(view, { x: 1000, y: 150 }, 20)!;
  expect(m.x).toBeCloseTo(380);
  expect(m.y).toBeCloseTo(150);
  expect(m.angle).toBeCloseTo(0);
});

test('diagonal target lands on the inset border, between centre and target', () => {
  const m = edgeMarker(view, { x: -500, y: -800 }, 20)!;
  const onX = Math.abs(m.x - 20) < 1e-6 || Math.abs(m.x - 380) < 1e-6;
  const onY = Math.abs(m.y - 20) < 1e-6 || Math.abs(m.y - 280) < 1e-6;
  expect(onX || onY).toBe(true);
  expect(m.x).toBeGreaterThanOrEqual(20);
  expect(m.y).toBeGreaterThanOrEqual(20);
  expect(m.angle).toBeCloseTo(Math.atan2(-950, -700));
});

test('target just past the inset edge near a corner still pins inside the view', () => {
  const m = edgeMarker(view, { x: 395, y: 5 }, 20)!;
  expect(Number.isFinite(m.x) && Number.isFinite(m.y) && Number.isFinite(m.angle)).toBe(true);
  expect(m.x).toBeLessThanOrEqual(380);
  expect(m.y).toBeGreaterThanOrEqual(20);
});

test('target at the centre: no arrow and no NaN', () => {
  expect(edgeMarker(view, { x: 200, y: 150 }, 0)).toBeNull();
});

test('metersTo counts tiles', () => {
  expect(metersTo({ x: 0, y: 0 }, { x: 640, y: 0 })).toBe(10);
  expect(metersTo({ x: 0, y: 0 }, { x: 0, y: 0 })).toBe(0);
});
