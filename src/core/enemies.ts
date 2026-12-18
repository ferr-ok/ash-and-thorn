import type { HitShape } from './geometry';
import type { ItemId } from './items';

export type EnemyKind = 'shambler' | 'hound' | 'thornGuard' | 'lanternKeeper' | 'thornMatron' | 'alphaHound' | 'lanternWidow';

export interface EnemyAttackDef {
  id: string;
  windupMs: number;
  activeMs: number;
  recoveryMs: number;
  damage: number;
  poise: number;
  shape: HitShape;
  parryable: boolean;
  /** Distance travelled during the active phase. */
  lungeDistance?: number;
  /** count > 1 fires a fan spread over spreadDeg between neighbours. */
  projectile?: { speed: number; radius: number; count?: number; spreadDeg?: number };
  /** Calls helpers instead of hitting: up to maxAlive at once, each vanishing after lifeMs. */
  summon?: { kind: EnemyKind; count: number; lifeMs: number; maxAlive: number };
  minRange: number;
  maxRange: number;
  /** 0 = only reachable as a follow-up. */
  weight: number;
  phase?: 1 | 2;
  followUp?: string;
}

export interface EnemyDef {
  kind: EnemyKind;
  hp: number;
  poise: number;
  speed: number;
  radius: number;
  aggroRadius: number;
  leashRadius: number;
  shards: number;
  cooldownMs: number;
  staggerMs: number;
  /** Fraction of damage blocked when hit from the front (game layer applies it). */
  frontalBlock?: number;
  /** Ranged enemies try to stay within [min, max] distance. */
  keepDistance?: [number, number];
  attacks: EnemyAttackDef[];
  drops: { item: ItemId; chance: number }[];
  boss?: { phase2At: number; phase2SpeedMult: number; roarMs: number };
  /** Named unique foe: health bar with its name, never respawns once killed. */
  elite?: true;
}

const arc = (range: number, arcDeg: number): HitShape => ({ kind: 'arc', range, arcDeg });
const line = (length: number, width: number): HitShape => ({ kind: 'line', length, width });
const circle = (radius: number): HitShape => ({ kind: 'circle', radius });

export const ENEMIES: Record<EnemyKind, EnemyDef> = {
  // Гниловей / Rotwalker — slow, heavy, readable.
  shambler: {
    kind: 'shambler', hp: 80, poise: 30, speed: 60, radius: 18, aggroRadius: 220, leashRadius: 500,
    shards: 30, cooldownMs: 700, staggerMs: 900,
    attacks: [
      { id: 'overhead', windupMs: 900, activeMs: 150, recoveryMs: 700, damage: 28, poise: 30, shape: arc(70, 120), parryable: true, minRange: 0, maxRange: 75, weight: 2 },
      { id: 'combo1', windupMs: 700, activeMs: 120, recoveryMs: 200, damage: 18, poise: 15, shape: arc(65, 140), parryable: true, minRange: 0, maxRange: 70, weight: 1, followUp: 'combo2' },
      { id: 'combo2', windupMs: 500, activeMs: 120, recoveryMs: 800, damage: 20, poise: 15, shape: arc(65, 140), parryable: true, minRange: 0, maxRange: 0, weight: 0 },
    ],
    drops: [{ item: 'axe', chance: 0.05 }],
  },
  // Падальная гончая / Carrion Hound — fast, fragile.
  hound: {
    kind: 'hound', hp: 45, poise: 8, speed: 190, radius: 14, aggroRadius: 260, leashRadius: 600,
    shards: 20, cooldownMs: 500, staggerMs: 700,
    attacks: [
      { id: 'lungeBite', windupMs: 450, activeMs: 200, recoveryMs: 600, damage: 16, poise: 10, shape: arc(40, 90), parryable: true, lungeDistance: 110, minRange: 60, maxRange: 170, weight: 2 },
      { id: 'bite1', windupMs: 400, activeMs: 100, recoveryMs: 150, damage: 10, poise: 6, shape: arc(45, 100), parryable: true, minRange: 0, maxRange: 50, weight: 2, followUp: 'bite2' },
      { id: 'bite2', windupMs: 400, activeMs: 100, recoveryMs: 700, damage: 12, poise: 6, shape: arc(45, 100), parryable: true, minRange: 0, maxRange: 0, weight: 0 },
    ],
    drops: [],
  },
  // Терновый страж / Thorn Warden — spear and shield.
  thornGuard: {
    kind: 'thornGuard', hp: 110, poise: 45, speed: 90, radius: 18, aggroRadius: 240, leashRadius: 500,
    shards: 45, cooldownMs: 900, staggerMs: 900, frontalBlock: 0.5,
    attacks: [
      { id: 'thrust', windupMs: 600, activeMs: 150, recoveryMs: 600, damage: 26, poise: 20, shape: line(110, 24), parryable: true, lungeDistance: 120, minRange: 40, maxRange: 140, weight: 3 },
      { id: 'bash', windupMs: 500, activeMs: 120, recoveryMs: 600, damage: 14, poise: 30, shape: arc(45, 100), parryable: true, minRange: 0, maxRange: 55, weight: 1 },
    ],
    drops: [{ item: 'spear', chance: 0.08 }],
  },
  // Фонарщик / Lanternkeeper — keeps distance, throws embers.
  lanternKeeper: {
    kind: 'lanternKeeper', hp: 60, poise: 15, speed: 80, radius: 16, aggroRadius: 300, leashRadius: 520,
    shards: 35, cooldownMs: 1200, staggerMs: 800, keepDistance: [160, 260],
    attacks: [
      { id: 'emberOrb', windupMs: 800, activeMs: 100, recoveryMs: 500, damage: 22, poise: 15, shape: circle(14), parryable: false, projectile: { speed: 220, radius: 12 }, minRange: 120, maxRange: 320, weight: 3 },
      { id: 'shove', windupMs: 450, activeMs: 120, recoveryMs: 500, damage: 10, poise: 25, shape: arc(45, 120), parryable: true, minRange: 0, maxRange: 60, weight: 3 },
    ],
    drops: [],
  },
  // Терновая Матрона / Thorn Matron — the boss.
  thornMatron: {
    kind: 'thornMatron', hp: 1100, poise: 120, speed: 110, radius: 34, aggroRadius: 400, leashRadius: 2000,
    shards: 2000, cooldownMs: 600, staggerMs: 1200,
    boss: { phase2At: 0.5, phase2SpeedMult: 1.25, roarMs: 1200 },
    attacks: [
      { id: 'sweep', windupMs: 900, activeMs: 200, recoveryMs: 700, damage: 38, poise: 40, shape: arc(120, 180), parryable: true, minRange: 0, maxRange: 120, weight: 3 },
      { id: 'thornLine', windupMs: 1100, activeMs: 500, recoveryMs: 800, damage: 30, poise: 30, shape: line(360, 40), parryable: false, minRange: 100, maxRange: 380, weight: 2 },
      { id: 'lungeGrab', windupMs: 700, activeMs: 250, recoveryMs: 900, damage: 45, poise: 50, shape: arc(70, 70), parryable: true, lungeDistance: 200, minRange: 120, maxRange: 280, weight: 2 },
      { id: 'thornRing', windupMs: 1200, activeMs: 400, recoveryMs: 900, damage: 34, poise: 30, shape: circle(150), parryable: false, minRange: 0, maxRange: 150, weight: 2, phase: 2 },
      { id: 'doubleSweep1', windupMs: 700, activeMs: 180, recoveryMs: 150, damage: 30, poise: 30, shape: arc(120, 180), parryable: true, minRange: 0, maxRange: 120, weight: 3, phase: 2, followUp: 'doubleSweep2' },
      { id: 'doubleSweep2', windupMs: 500, activeMs: 180, recoveryMs: 800, damage: 34, poise: 30, shape: arc(120, 180), parryable: true, minRange: 0, maxRange: 0, weight: 0, phase: 2 },
    ],
    drops: [{ item: 'thornSickle', chance: 1 }],
  },
  // Старый Вожак / Old Packleader — huge grey hound in its den; howls up its pack.
  alphaHound: {
    kind: 'alphaHound', hp: 420, poise: 60, speed: 200, radius: 24, aggroRadius: 280, leashRadius: 700,
    shards: 600, cooldownMs: 700, staggerMs: 900, elite: true,
    attacks: [
      { id: 'lunge', windupMs: 500, activeMs: 220, recoveryMs: 700, damage: 36, poise: 30, shape: arc(55, 90), parryable: true, lungeDistance: 160, minRange: 70, maxRange: 220, weight: 3 },
      { id: 'swipe', windupMs: 600, activeMs: 150, recoveryMs: 650, damage: 32, poise: 35, shape: arc(80, 160), parryable: true, minRange: 0, maxRange: 85, weight: 2 },
      { id: 'howl', windupMs: 900, activeMs: 100, recoveryMs: 900, damage: 0, poise: 0, shape: circle(1), parryable: false, minRange: 0, maxRange: 400, weight: 1, summon: { kind: 'hound', count: 2, lifeMs: 6000, maxAlive: 2 } },
    ],
    drops: [{ item: 'alphaFang', chance: 1 }],
  },
  // Фонарная Вдова / Lantern Widow — veiled, lantern on a pole; fans of embers and a ring of fire.
  lanternWidow: {
    kind: 'lanternWidow', hp: 380, poise: 40, speed: 85, radius: 20, aggroRadius: 320, leashRadius: 600,
    shards: 600, cooldownMs: 900, staggerMs: 800, keepDistance: [150, 280], elite: true,
    attacks: [
      { id: 'emberFan', windupMs: 900, activeMs: 100, recoveryMs: 700, damage: 30, poise: 15, shape: circle(12), parryable: false, projectile: { speed: 230, radius: 12, count: 3, spreadDeg: 20 }, minRange: 120, maxRange: 340, weight: 3 },
      { id: 'poleStrike', windupMs: 600, activeMs: 150, recoveryMs: 600, damage: 32, poise: 30, shape: arc(80, 120), parryable: true, minRange: 0, maxRange: 85, weight: 2 },
      { id: 'snuff', windupMs: 700, activeMs: 1200, recoveryMs: 700, damage: 34, poise: 30, shape: circle(130), parryable: false, minRange: 0, maxRange: 130, weight: 2 },
    ],
    drops: [{ item: 'widowVeil', chance: 1 }],
  },
};
