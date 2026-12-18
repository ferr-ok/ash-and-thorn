export type WeaponId = 'dagger' | 'sword' | 'axe' | 'spear' | 'thornSickle';
export type ArmorId = 'cloak' | 'leather' | 'ironplate';
export type TalismanId = 'greedCharm' | 'quickBreath' | 'ironSkin' | 'bloodPact' | 'featherStep' | 'alphaFang' | 'widowVeil';
export type ConsumableId = 'throwingKnife' | 'fireFlask' | 'herb';
export type MaterialId = 'ember';
export type ItemId = WeaponId | ArmorId | TalismanId | ConsumableId | MaterialId;
export type ItemKind = 'weapon' | 'armor' | 'talisman' | 'consumable' | 'material';

export interface AttackDef {
  windupMs: number;
  activeMs: number;
  recoveryMs: number;
  stamina: number;
  damage: number;
  poise: number;
  range: number;
  arcDeg: number;
}

export interface WeaponDef {
  id: WeaponId;
  light: AttackDef;
  heavy: AttackDef;
}

export interface ArmorDef {
  id: ArmorId;
  weight: 'light' | 'medium' | 'heavy';
  defense: number;
  rollMs: number;
  iframeStartMs: number;
  iframeEndMs: number;
  rollDistance: number;
  moveSpeedMult: number;
}

export interface TalismanMods {
  shardMult?: number;
  maxHpMult?: number;
  staminaRegenMult?: number;
  flaskHealMult?: number;
  defenseAdd?: number;
  healOnKillFraction?: number;
  flaskCountAdd?: number;
  iframeBonusMs?: number;
  damageMult?: number;
}

const KINDS: Record<ItemId, ItemKind> = {
  dagger: 'weapon', sword: 'weapon', axe: 'weapon', spear: 'weapon', thornSickle: 'weapon',
  cloak: 'armor', leather: 'armor', ironplate: 'armor',
  greedCharm: 'talisman', quickBreath: 'talisman', ironSkin: 'talisman', bloodPact: 'talisman', featherStep: 'talisman', alphaFang: 'talisman', widowVeil: 'talisman',
  throwingKnife: 'consumable', fireFlask: 'consumable', herb: 'consumable',
  ember: 'material',
};

export const ITEMS = Object.fromEntries(
  (Object.keys(KINDS) as ItemId[]).map((id) => [
    id,
    { kind: KINDS[id], nameKey: `item.${id}.name`, descKey: `item.${id}.desc` },
  ]),
) as Record<ItemId, { kind: ItemKind; nameKey: string; descKey: string }>;

export const ALL_ITEM_IDS = Object.keys(KINDS) as ItemId[];

export function kindOf(id: ItemId): ItemKind {
  return KINDS[id];
}
