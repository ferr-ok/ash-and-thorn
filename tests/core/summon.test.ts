import { expect, test } from 'vitest';
import { canSummon } from '../../src/core/summon';

test('canSummon tops up to maxAlive and never goes negative', () => {
  const s = { count: 2, maxAlive: 2 };
  expect(canSummon(0, s)).toBe(2);
  expect(canSummon(1, s)).toBe(1);
  expect(canSummon(2, s)).toBe(0);
  expect(canSummon(5, s)).toBe(0);
  expect(canSummon(0, { count: 1, maxAlive: 3 })).toBe(1);
});
