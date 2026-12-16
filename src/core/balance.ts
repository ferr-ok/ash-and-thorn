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
};
