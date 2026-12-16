import { BALANCE } from './balance';
import type { TalismanMods } from './items';

const MAX_DEFENSE = 0.7;
const BLOCK_ABSORB = 0.8;

export function incomingDamage(raw: number, defense: number): number {
  return Math.max(1, Math.round(raw * (1 - Math.min(defense, MAX_DEFENSE))));
}

/** Raw (pre-defense) damage through a block. Guard break: stamina absorbs what it can, the rest goes through. */
export function blockedHit(raw: number, stamina: number): { damage: number; staminaCost: number; guardBroken: boolean } {
  const cost = raw * BLOCK_ABSORB;
  if (cost <= stamina) return { damage: raw - cost, staminaCost: cost, guardBroken: false };
  return { damage: Math.max(0, raw - stamina), staminaCost: stamina, guardBroken: true };
}

export function applyPoise(poise: number, hitPoise: number): { poise: number; staggered: boolean } {
  const left = poise - hitPoise;
  return { poise: left, staggered: left <= 0 };
}

export function outgoingDamage(base: number, upgradeLevel: number, damageMult: number, mods: TalismanMods): number {
  return base * (1 + BALANCE.upgrade.damagePerLevel * upgradeLevel) * damageMult * (mods.damageMult ?? 1);
}
