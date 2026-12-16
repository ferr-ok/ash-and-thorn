import { BALANCE } from './balance';
import type { InventoryState } from './inventory';
import type { AttackDef, WeaponId } from './items';

export function upgradeCost(toLevel: number): { shards: number; ember: number } {
  return { shards: BALANCE.upgrade.shardsPerLevel * toLevel, ember: toLevel };
}

export function upgradeWeapon(
  inv: InventoryState,
  weapon: WeaponId,
  shards: number,
): { inv: InventoryState; shards: number } | null {
  const level = inv.weapons[weapon];
  if (level === undefined || level >= BALANCE.upgrade.maxLevel) return null;
  const cost = upgradeCost(level + 1);
  const ember = inv.materials.ember ?? 0;
  if (shards < cost.shards || ember < cost.ember) return null;
  return {
    inv: {
      ...inv,
      weapons: { ...inv.weapons, [weapon]: level + 1 },
      materials: { ...inv.materials, ember: ember - cost.ember },
    },
    shards: shards - cost.shards,
  };
}

export function weaponDamage(def: AttackDef, upgradeLevel: number): number {
  return def.damage * (1 + BALANCE.upgrade.damagePerLevel * upgradeLevel);
}
