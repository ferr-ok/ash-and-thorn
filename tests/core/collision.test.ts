import { expect, test } from 'vitest';
import { moveCircle } from '../../src/core/collision';
import { TILE } from '../../src/core/map';

// wall column at tile x = 2
const blocked = (tx: number, _ty: number) => tx === 2;

test('free movement is unchanged', () => {
  expect(moveCircle({ x: 40, y: 40 }, { x: 10, y: 5 }, 10, blocked)).toEqual({ x: 50, y: 45 });
});

test('moving into a wall stops at the wall', () => {
  const p = moveCircle({ x: 100, y: 40 }, { x: 40, y: 0 }, 10, blocked);
  expect(p.x).toBeLessThanOrEqual(2 * TILE - 10);
  expect(p.x).toBeGreaterThan(2 * TILE - 20);
});

test('diagonal into a wall slides along it', () => {
  const p = moveCircle({ x: 110, y: 40 }, { x: 30, y: 30 }, 10, blocked);
  expect(p.y).toBeCloseTo(70);
  expect(p.x).toBeLessThanOrEqual(2 * TILE - 10);
});

test('a large step does not tunnel through a wall', () => {
  const p = moveCircle({ x: 100, y: 40 }, { x: 300, y: 0 }, 10, blocked);
  expect(p.x).toBeLessThan(2 * TILE);
});
