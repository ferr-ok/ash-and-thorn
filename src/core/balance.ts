import type { ArmorDef, ArmorId, AttackDef, TalismanId, TalismanMods, WeaponDef, WeaponId } from './items';

const atk = (
  windupMs: number, activeMs: number, recoveryMs: number,
  stamina: number, damage: number, poise: number, range: number, arcDeg: number,
): AttackDef => ({ windupMs, activeMs, recoveryMs, stamina, damage, poise, range, arcDeg });

const weapons: Record<WeaponId, WeaponDef> = {
  dagger: { id: 'dagger', light: atk(120, 80, 200, 12, 14, 5, 50, 90), heavy: atk(300, 100, 400, 24, 32, 12, 55, 60) },
  sword: { id: 'sword', light: atk(200, 100, 300, 18, 22, 10, 70, 110), heavy: atk(450, 120, 500, 32, 48, 25, 75, 120) },
  axe: { id: 'axe', light: atk(350, 120, 450, 26, 34, 30, 65, 130), heavy: atk(700, 150, 650, 40, 75, 60, 70, 140) },
  spear: { id: 'spear', light: atk(250, 100, 350, 20, 24, 12, 110, 30), heavy: atk(500, 120, 500, 32, 50, 28, 130, 25) },
  thornSickle: { id: 'thornSickle', light: atk(220, 120, 320, 20, 26, 14, 85, 160), heavy: atk(520, 150, 520, 34, 55, 30, 90, 200) },
};

const armor: Record<ArmorId, ArmorDef> = {
  cloak: { id: 'cloak', weight: 'light', defense: 0.05, rollMs: 450, iframeStartMs: 50, iframeEndMs: 350, rollDistance: 150, moveSpeedMult: 1.0 },
  leather: { id: 'leather', weight: 'medium', defense: 0.15, rollMs: 500, iframeStartMs: 60, iframeEndMs: 330, rollDistance: 135, moveSpeedMult: 0.95 },
  ironplate: { id: 'ironplate', weight: 'heavy', defense: 0.28, rollMs: 620, iframeStartMs: 80, iframeEndMs: 300, rollDistance: 110, moveSpeedMult: 0.85 },
};

const talismans: Record<TalismanId, TalismanMods> = {
  greedCharm: { shardMult: 1.25, maxHpMult: 0.9 },
  quickBreath: { staminaRegenMult: 1.3, flaskHealMult: 0.75 },
  ironSkin: { defenseAdd: 0.1, staminaRegenMult: 0.85 },
  bloodPact: { healOnKillFraction: 0.05, flaskCountAdd: -1 },
  featherStep: { iframeBonusMs: 60, damageMult: 0.9 },
  alphaFang: { damageMult: 1.1, maxHpMult: 0.95 },
  widowVeil: { staminaRegenMult: 1.2, flaskHealMult: 0.9 },
};

/**
 * Every tunable number in the game lives here.
 * Tests read values from BALANCE so tuning does not break them.
 */
export const BALANCE = {
  stats: {
    baseHp: 100,
    hpPerVit: 12,
    baseStamina: 80,
    staminaPerEnd: 6,
    dmgPerStr: 0.06,
    maxStatLevel: 20,
    levelCostBase: 80,
    levelCostGrowth: 1.15,
  },
  stamina: { regenPerSec: 45, regenDelayMs: 600 },
  flask: { count: 4, healFraction: 0.4, drinkMs: 900 },
  weapons,
  armor,
  talismans,
  player: {
    walkSpeed: 150,
    sprintSpeed: 230,
    sprintStaminaPerSec: 20,
    rollStamina: 20,
    parryWindowMs: 180,
    parryRecoveryMs: 400,
    blockMoveMult: 0.4,
    staggerMs: 600,
    guardBreakMs: 1000,
    inputBufferMs: 300,
    herbHealFraction: 0.15,
    itemUseMs: 600,
  },
  input: { heavyHoldMs: 250, rollTapMaxMs: 200, parryTapMaxMs: 150, deadzone: 0.15 },
  consumableCap: 10,
  consumables: {
    throwingKnife: { damage: 18, poise: 8, range: 300, speed: 520, radius: 8 },
    fireFlask: { damage: 45, poise: 35, radius: 50, fuseMs: 600, range: 220, speed: 320 },
    herb: { healMs: 3000 },
  },
  /** Distance at which the INTERACT prompt appears for pickups and bonfires. */
  interactRadius: 48,
  upgrade: { maxLevel: 5, damagePerLevel: 0.12, shardsPerLevel: 50 },
};
