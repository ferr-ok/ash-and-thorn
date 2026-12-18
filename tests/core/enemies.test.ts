import { expect, test } from 'vitest';
import { ENEMIES } from '../../src/core/enemies';
import { BALANCE } from '../../src/core/balance';

test('two elites exist and drop their talismans', () => {
  expect(ENEMIES.alphaHound.elite).toBe(true);
  expect(ENEMIES.lanternWidow.elite).toBe(true);
  expect(ENEMIES.alphaHound.drops).toEqual([{ item: 'alphaFang', chance: 1 }]);
  expect(ENEMIES.lanternWidow.drops).toEqual([{ item: 'widowVeil', chance: 1 }]);
});

test('elite attacks: windup at least 400 ms, damage 30-45, except the howl', () => {
  for (const k of ['alphaHound', 'lanternWidow'] as const) {
    for (const a of ENEMIES[k].attacks) {
      expect(a.windupMs, `${k}.${a.id}`).toBeGreaterThanOrEqual(400);
      if (a.summon) {
        expect(a.damage).toBe(0);
        continue;
      }
      expect(a.damage, `${k}.${a.id}`).toBeGreaterThanOrEqual(30);
      expect(a.damage, `${k}.${a.id}`).toBeLessThanOrEqual(45);
    }
  }
});

test('the howl summons up to 2 hounds for 6 s; the widow fans 3 orbs', () => {
  const howl = ENEMIES.alphaHound.attacks.find((a) => a.summon)!;
  expect(howl.summon).toEqual({ kind: 'hound', count: 2, lifeMs: 6000, maxAlive: 2 });
  const fan = ENEMIES.lanternWidow.attacks.find((a) => a.projectile)!;
  expect(fan.projectile).toEqual({ speed: 230, radius: 12, count: 3, spreadDeg: 20 });
});

test('new talismans trade a bonus for a cost', () => {
  expect(BALANCE.talismans.alphaFang).toEqual({ damageMult: 1.1, maxHpMult: 0.95 });
  expect(BALANCE.talismans.widowVeil).toEqual({ staminaRegenMult: 1.2, flaskHealMult: 0.9 });
});
