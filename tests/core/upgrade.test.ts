import { expect, test } from 'vitest';
import { addItem, startingInventory } from '../../src/core/inventory';
import { upgradeCost, upgradeWeapon, weaponDamage } from '../../src/core/upgrade';
import { BALANCE } from '../../src/core/balance';

test('upgrade cost', () => {
  expect(upgradeCost(1)).toEqual({ shards: 50, ember: 1 });
  expect(upgradeCost(5)).toEqual({ shards: 250, ember: 5 });
});

test('upgrade costs shards and ember, caps at +5', () => {
  let inv = addItem(startingInventory(), 'ember', 20);
  const r = upgradeWeapon(inv, 'sword', 100)!;
  expect(r.inv.weapons.sword).toBe(1);
  expect(r.shards).toBe(50);
  expect(r.inv.materials.ember).toBe(19);
  inv = { ...inv, weapons: { sword: 5 } };
  expect(upgradeWeapon(inv, 'sword', 9999)).toBeNull();
});

test('upgrade fails without ember or shards or weapon', () => {
  expect(upgradeWeapon(startingInventory(), 'sword', 9999)).toBeNull();
  expect(upgradeWeapon(addItem(startingInventory(), 'ember', 5), 'sword', 49)).toBeNull();
  expect(upgradeWeapon(addItem(startingInventory(), 'ember', 5), 'axe', 9999)).toBeNull();
});

test('upgrade damage scaling', () => {
  expect(weaponDamage(BALANCE.weapons.sword.light, 5)).toBeCloseTo(22 * 1.6);
  expect(weaponDamage(BALANCE.weapons.sword.light, 0)).toBe(22);
});
