import { expect, test } from 'vitest';
import { damageMult, levelUp, levelUpCost, maxHp, maxStamina, playerLevel, startingStats } from '../../src/core/stats';
import { BALANCE } from '../../src/core/balance';

test('starting player is level 1 with base stats', () => {
  const s = startingStats();
  expect(playerLevel(s)).toBe(1);
  expect(maxHp(s)).toBe(100);
  expect(maxStamina(s)).toBe(80);
  expect(damageMult(s)).toBe(1);
});

test('level cost grows', () => {
  expect(levelUpCost(1)).toBe(80);
  expect(levelUpCost(2)).toBe(92);
});

test('levelUp spends shards and raises stat', () => {
  const r = levelUp(startingStats(), 'vitality', 100)!;
  expect(r.stats.vitality).toBe(2);
  expect(r.shards).toBe(20);
  expect(maxHp(r.stats)).toBe(112);
  expect(playerLevel(r.stats)).toBe(2);
});

test('levelUp fails without shards', () => {
  expect(levelUp(startingStats(), 'strength', 79)).toBeNull();
});

test('levelUp fails at max stat level', () => {
  const s = { ...startingStats(), strength: BALANCE.stats.maxStatLevel };
  expect(levelUp(s, 'strength', 1e9)).toBeNull();
});

test('levelUp does not mutate input', () => {
  const s = startingStats();
  levelUp(s, 'endurance', 1000);
  expect(s.endurance).toBe(1);
});
