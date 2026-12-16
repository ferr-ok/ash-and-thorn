import { BALANCE } from './balance';
import { kindOf } from './items';
import type { ArmorId, ConsumableId, ItemId, MaterialId, TalismanId, TalismanMods, WeaponId } from './items';

export interface InventoryState {
  weapons: Partial<Record<WeaponId, number>>;
  armor: ArmorId[];
  talismans: TalismanId[];
  consumables: Partial<Record<ConsumableId, number>>;
  materials: Partial<Record<MaterialId, number>>;
  equipped: {
    weapon: WeaponId;
    armor: ArmorId;
    talismans: [TalismanId | null, TalismanId | null];
    quick: ConsumableId | null;
  };
}

export type EquipSlot = 'weapon' | 'armor' | 'talisman0' | 'talisman1' | 'quick';

export function startingInventory(): InventoryState {
  return {
    weapons: { sword: 0 },
    armor: ['cloak'],
    talismans: [],
    consumables: {},
    materials: {},
    equipped: { weapon: 'sword', armor: 'cloak', talismans: [null, null], quick: null },
  };
}

export function addItem(inv: InventoryState, id: ItemId, count = 1): InventoryState {
  switch (kindOf(id)) {
    case 'weapon': {
      const w = id as WeaponId;
      return w in inv.weapons ? inv : { ...inv, weapons: { ...inv.weapons, [w]: 0 } };
    }
    case 'armor':
      return inv.armor.includes(id as ArmorId) ? inv : { ...inv, armor: [...inv.armor, id as ArmorId] };
    case 'talisman':
      return inv.talismans.includes(id as TalismanId) ? inv : { ...inv, talismans: [...inv.talismans, id as TalismanId] };
    case 'consumable': {
      const c = id as ConsumableId;
      const n = Math.min(BALANCE.consumableCap, (inv.consumables[c] ?? 0) + count);
      return { ...inv, consumables: { ...inv.consumables, [c]: n } };
    }
    case 'material': {
      const m = id as MaterialId;
      return { ...inv, materials: { ...inv.materials, [m]: (inv.materials[m] ?? 0) + count } };
    }
  }
}

export function owns(inv: InventoryState, id: ItemId): boolean {
  switch (kindOf(id)) {
    case 'weapon': return id in inv.weapons;
    case 'armor': return inv.armor.includes(id as ArmorId);
    case 'talisman': return inv.talismans.includes(id as TalismanId);
    case 'consumable': return (inv.consumables[id as ConsumableId] ?? 0) > 0;
    case 'material': return (inv.materials[id as MaterialId] ?? 0) > 0;
  }
}

const SLOT_KIND = { weapon: 'weapon', armor: 'armor', talisman0: 'talisman', talisman1: 'talisman', quick: 'consumable' } as const;

export function equip(inv: InventoryState, slot: EquipSlot, id: ItemId | null): InventoryState {
  const e = inv.equipped;
  if (id === null) {
    if (slot === 'weapon' || slot === 'armor') throw new Error(`slot ${slot} cannot be empty`);
    if (slot === 'quick') return { ...inv, equipped: { ...e, quick: null } };
    const t: [TalismanId | null, TalismanId | null] = [...e.talismans];
    t[slot === 'talisman0' ? 0 : 1] = null;
    return { ...inv, equipped: { ...e, talismans: t } };
  }
  if (kindOf(id) !== SLOT_KIND[slot]) throw new Error(`${id} does not fit ${slot}`);
  if (!owns(inv, id)) throw new Error(`${id} not owned`);
  switch (slot) {
    case 'weapon': return { ...inv, equipped: { ...e, weapon: id as WeaponId } };
    case 'armor': return { ...inv, equipped: { ...e, armor: id as ArmorId } };
    case 'quick': return { ...inv, equipped: { ...e, quick: id as ConsumableId } };
    default: {
      const i = slot === 'talisman0' ? 0 : 1;
      const t: [TalismanId | null, TalismanId | null] = [...e.talismans];
      if (t[1 - i] === id) t[1 - i] = null;
      t[i] = id as TalismanId;
      return { ...inv, equipped: { ...e, talismans: t } };
    }
  }
}

export function useConsumable(inv: InventoryState, id: ConsumableId): InventoryState | null {
  const n = inv.consumables[id] ?? 0;
  if (n <= 0) return null;
  const left = n - 1;
  const quick = left === 0 && inv.equipped.quick === id ? null : inv.equipped.quick;
  return { ...inv, consumables: { ...inv.consumables, [id]: left }, equipped: { ...inv.equipped, quick } };
}

export function combinedMods(inv: InventoryState): Required<TalismanMods> {
  const m: Required<TalismanMods> = {
    shardMult: 1, maxHpMult: 1, staminaRegenMult: 1, flaskHealMult: 1, damageMult: 1,
    defenseAdd: 0, healOnKillFraction: 0, flaskCountAdd: 0, iframeBonusMs: 0,
  };
  for (const t of inv.equipped.talismans) {
    if (!t) continue;
    const d = BALANCE.talismans[t];
    m.shardMult *= d.shardMult ?? 1;
    m.maxHpMult *= d.maxHpMult ?? 1;
    m.staminaRegenMult *= d.staminaRegenMult ?? 1;
    m.flaskHealMult *= d.flaskHealMult ?? 1;
    m.damageMult *= d.damageMult ?? 1;
    m.defenseAdd += d.defenseAdd ?? 0;
    m.healOnKillFraction += d.healOnKillFraction ?? 0;
    m.flaskCountAdd += d.flaskCountAdd ?? 0;
    m.iframeBonusMs += d.iframeBonusMs ?? 0;
  }
  return m;
}
