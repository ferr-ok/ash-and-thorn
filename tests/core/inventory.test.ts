import { expect, test } from 'vitest';
import { addItem, combinedMods, equip, startingInventory, useConsumable } from '../../src/core/inventory';
import { ITEMS } from '../../src/core/items';
import { BALANCE } from '../../src/core/balance';

test('starting inventory equips sword and cloak', () => {
  const inv = startingInventory();
  expect(inv.equipped).toEqual({ weapon: 'sword', armor: 'cloak', talismans: [null, null], quick: null });
  expect(inv.weapons.sword).toBe(0);
  expect(inv.armor).toEqual(['cloak']);
});

test('equip rejects unowned item', () => {
  expect(() => equip(startingInventory(), 'weapon', 'axe')).toThrow();
});

test('equip rejects wrong kind for slot', () => {
  const inv = addItem(startingInventory(), 'greedCharm');
  expect(() => equip(inv, 'weapon', 'greedCharm')).toThrow();
});

test('equip owned weapon and armor', () => {
  let inv = addItem(addItem(startingInventory(), 'axe'), 'ironplate');
  inv = equip(equip(inv, 'weapon', 'axe'), 'armor', 'ironplate');
  expect(inv.equipped.weapon).toBe('axe');
  expect(inv.equipped.armor).toBe('ironplate');
});

test('same talisman moves between slots', () => {
  let inv = addItem(startingInventory(), 'greedCharm');
  inv = equip(inv, 'talisman0', 'greedCharm');
  inv = equip(inv, 'talisman1', 'greedCharm');
  expect(inv.equipped.talismans).toEqual([null, 'greedCharm']);
});

test('talisman slot can be cleared', () => {
  let inv = equip(addItem(startingInventory(), 'greedCharm'), 'talisman0', 'greedCharm');
  inv = equip(inv, 'talisman0', null);
  expect(inv.equipped.talismans).toEqual([null, null]);
});

test('weapon slot cannot be cleared', () => {
  expect(() => equip(startingInventory(), 'weapon', null)).toThrow();
});

test('consumables stack and cap', () => {
  const inv = addItem(startingInventory(), 'herb', 15);
  expect(inv.consumables.herb).toBe(BALANCE.consumableCap);
});

test('adding an owned weapon keeps its upgrade level', () => {
  const inv = { ...startingInventory(), weapons: { sword: 3 } };
  expect(addItem(inv, 'sword').weapons.sword).toBe(3);
});

test('useConsumable returns null when empty', () => {
  expect(useConsumable(startingInventory(), 'herb')).toBeNull();
});

test('useConsumable decrements and clears quick slot at zero', () => {
  let inv = equip(addItem(startingInventory(), 'herb', 1), 'quick', 'herb');
  inv = useConsumable(inv, 'herb')!;
  expect(inv.consumables.herb ?? 0).toBe(0);
  expect(inv.equipped.quick).toBeNull();
});

test('talisman mods combine', () => {
  let inv = addItem(addItem(startingInventory(), 'quickBreath'), 'ironSkin');
  inv = equip(equip(inv, 'talisman0', 'quickBreath'), 'talisman1', 'ironSkin');
  const m = combinedMods(inv);
  expect(m.staminaRegenMult).toBeCloseTo(1.3 * 0.85);
  expect(m.defenseAdd).toBeCloseTo(0.1);
  expect(m.shardMult).toBe(1);
  expect(m.flaskCountAdd).toBe(0);
});

test('every item has catalog entry with name and description keys', () => {
  for (const [id, def] of Object.entries(ITEMS)) {
    expect(def.nameKey).toBe(`item.${id}.name`);
    expect(def.descKey).toBe(`item.${id}.desc`);
  }
});
