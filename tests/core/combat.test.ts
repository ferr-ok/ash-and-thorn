import { expect, test } from 'vitest';
import { applyPoise, blockedHit, incomingDamage, outgoingDamage } from '../../src/core/combat';

test('defense reduces and caps', () => {
  expect(incomingDamage(100, 0.28)).toBe(72);
  expect(incomingDamage(100, 0.95)).toBe(30);
  expect(incomingDamage(1, 0.7)).toBe(1);
});

test('block absorbs 80% when stamina suffices', () => {
  expect(blockedHit(50, 80)).toEqual({ damage: 10, staminaCost: 40, guardBroken: false });
});

test('guard break when stamina too low takes the unabsorbed part', () => {
  expect(blockedHit(50, 10)).toEqual({ damage: 40, staminaCost: 10, guardBroken: true });
});

test('poise break', () => {
  expect(applyPoise(20, 25)).toEqual({ poise: -5, staggered: true });
  expect(applyPoise(20, 5)).toEqual({ poise: 15, staggered: false });
});

test('outgoing damage multiplies upgrade, strength and talisman', () => {
  expect(outgoingDamage(22, 0, 1, {})).toBe(22);
  expect(outgoingDamage(22, 5, 1.06, { damageMult: 0.9 })).toBeCloseTo(22 * 1.6 * 1.06 * 0.9);
});
