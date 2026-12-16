import { expect, test } from 'vitest';
import { Stamina } from '../../src/core/stamina';
import { BALANCE } from '../../src/core/balance';

test('stamina action allowed with any positive value, clamps at 0', () => {
  const st = new Stamina(80);
  st.spend(75, 0);
  expect(st.canSpend(20)).toBe(true);
  st.spend(20, 10);
  expect(st.value).toBe(0);
  expect(st.canSpend(1)).toBe(false);
  expect(st.spend(1, 20)).toBe(false);
});

test('stamina regen waits for delay', () => {
  const st = new Stamina(80);
  st.spend(40, 0);
  st.update(500, 500);
  expect(st.value).toBe(40);
  st.update(500, 1000);
  // regen active for 1000 - 600 = 400ms of this tick
  expect(st.value).toBeCloseTo(40 + BALANCE.stamina.regenPerSec * 0.4);
});

test('stamina regen respects multiplier and caps at max', () => {
  const st = new Stamina(80);
  st.spend(10, 0);
  st.update(5000, 5000, 2);
  expect(st.value).toBe(80);
});

test('setMax clamps value', () => {
  const st = new Stamina(80);
  st.setMax(50);
  expect(st.max).toBe(50);
  expect(st.value).toBe(50);
});
