import { BALANCE } from './balance';

export type StatName = 'vitality' | 'endurance' | 'strength';
export type StatLevels = Record<StatName, number>;

export function startingStats(): StatLevels {
  return { vitality: 1, endurance: 1, strength: 1 };
}

export function playerLevel(s: StatLevels): number {
  return s.vitality + s.endurance + s.strength - 2;
}

export function maxHp(s: StatLevels): number {
  return BALANCE.stats.baseHp + BALANCE.stats.hpPerVit * (s.vitality - 1);
}

export function maxStamina(s: StatLevels): number {
  return BALANCE.stats.baseStamina + BALANCE.stats.staminaPerEnd * (s.endurance - 1);
}

export function damageMult(s: StatLevels): number {
  return 1 + BALANCE.stats.dmgPerStr * (s.strength - 1);
}

export function levelUpCost(level: number): number {
  const { levelCostBase, levelCostGrowth } = BALANCE.stats;
  return Math.round(levelCostBase * levelCostGrowth ** (level - 1));
}

export function levelUp(
  s: StatLevels,
  stat: StatName,
  shards: number,
): { stats: StatLevels; shards: number } | null {
  if (s[stat] >= BALANCE.stats.maxStatLevel) return null;
  const cost = levelUpCost(playerLevel(s));
  if (shards < cost) return null;
  return { stats: { ...s, [stat]: s[stat] + 1 }, shards: shards - cost };
}
