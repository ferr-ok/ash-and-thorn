# «Пепел и Терн» / Ash & Thorn v1 — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** A playable Telegram Mini App souls-like demo: one forest area, bonfire, 4 enemy types, a two-phase boss, fixed loot, equipment, upgrades, continuous autosave, touch + keyboard/mouse, RU/EN.

**Architecture:** All game rules live in framework-free TypeScript under `src/core/` (pure, deterministic, unit-tested with Vitest; time passed in as `dt`/`now`, randomness injected as `rng`). Phaser 3 under `src/game/` only renders, collides and forwards input intents to the core. Graphics are drawn procedurally into textures at boot. Saves go through a `KeyValueStore` interface backed by Telegram CloudStorage and localStorage.

**Tech Stack:** TypeScript 5, Vite 6, Phaser 3.80+, Vitest 2, Telegram WebApp JS SDK (`https://telegram.org/js/telegram-web-app.js`), GitHub Pages + GitHub Actions.

**Spec:** `soulslike/docs/2026-12-16-soulslike-telegram-design.md` (Russian). Read it before any task.

## Global Constraints

- Project root: `C:\Soft\CLaude code\soulslike` (all paths below are relative to it). Own git repo, branch `main`.
- Static hosting only; no server code. Vite `base: './'`.
- No external art/audio assets. Graphics drawn in code. Only bundled font: a Cyrillic-capable OFL font (e.g. "Kurale" or "PT Serif") in `public/fonts/`, its `OFL.txt` alongside.
- Game title: «Пепел и Терн» (ru) / "Ash & Thorn" (en); i18n key `game.title`, also `<title>` in index.html and package name `ash-and-thorn`.
- Original names/characters only. Nothing named or shaped after Dark Souls or Don't Starve content.
- CloudStorage: ≤1024 keys, value ≤4096 chars, key `[A-Za-z0-9_-]{1,128}`. Chunk size used: 4000 chars.
- Every balance number lives in `src/core/balance.ts`; tests read values from there, not literals, except where a test pins a spec rule.
- Target 60 fps on a mid-range Android phone; acceptable floor 30 fps.
- Languages: `ru`, `en`. Default from Telegram `language_code` (`ru*` → `ru`, else `en`). Every user-visible string via `t()`.
- Portrait-first on phones; landscape/desktop fully supported (keyboard+mouse).
- Commands: `npm test` = `vitest run`; `npm run typecheck` = `tsc --noEmit`; `npm run dev` = vite; `npm run build` = `tsc --noEmit && vite build`.

## Review Focus

1. App closed or backgrounded mid-roll / mid-attack / mid-flask → on reload the player is restored at the saved position with saved HP/flasks in `idle`, never stuck in a half-finished action or with a flask both consumed and not healed. (Test: Task 9 `restore puts player idle with saved hp and flasks`.)
2. CloudStorage missing (plain browser), erroring, or slower than localStorage → game still saves and loads; the newer of the two saves wins; no crash. (Tests: Task 9 `loadBest picks newest…`, `cloud store failure keeps local saves working`.)
3. Dying again before recovering shards, and dying in a spot the player can't reach (inside boss arena after the gate closes, at a wall edge) → old drop lost, new drop placed at the last safe walkable position. (Tests: Task 8 `second death replaces drop`, `drop uses last safe position`.)
4. Corrupted, partial (one chunk missing) or older-version save → load returns a fresh/migrated state and reports it, never throws. (Test: Task 9 `deserialize rejects missing chunk`, `deserialize rejects bad json`.)
5. Simultaneous inputs: joystick held + attack + roll pressed in the same frame; roll pressed during attack recovery → exactly one buffered action, no double stamina spend. (Tests: Task 5 `buffered roll fires once after recovery`, Task 6 `simultaneous presses produce one intent each`.)

---

## File Structure

```
soulslike/
  index.html                      Telegram SDK script tag, #game div, viewport meta
  package.json, tsconfig.json, vite.config.ts, vitest.config.ts
  .github/workflows/pages.yml     build + deploy to GitHub Pages
  README.md                       how to deploy and connect via @BotFather (Russian)
  public/fonts/                   OFL font + OFL.txt
  src/
    main.ts                       Phaser.Game config, scene list
    core/                         ── pure logic, no Phaser imports ──
      types.ts                    shared types (Vec2, ids, Facing)
      balance.ts                  every number
      stats.ts                    levels, derived stats, level cost
      stamina.ts                  Stamina meter
      items.ts                    item catalog (weapons, armor, talismans, consumables, materials)
      inventory.ts                inventory + equipment + talisman modifiers
      upgrade.ts                  weapon upgrade rules
      combat.ts                   damage/defense/block/poise math
      geometry.ts                 hit shapes (arc, line, circle) tests
      playerFsm.ts                player action state machine
      input.ts                    press classifier + intent type
      enemies.ts                  enemy + boss definitions (data)
      enemyBrain.ts               enemy/boss AI state machine
      world.ts                    WorldState + death/rest/pickup/kill transitions
      map.ts                      forest map data + validation helpers
      save/serialize.ts           chunked (de)serialization + migration
      save/stores.ts              KeyValueStore, LocalStore, TelegramCloudStore, DualStore
      save/autosave.ts            AutosaveScheduler
      i18n.ts                     strings ru/en, t(), detectLang()
    game/                         ── Phaser layer ──
      telegram.ts                 TelegramBridge (ready/expand/swipes/haptics/lang/viewport)
      art/palette.ts              colours
      art/paper.ts                procedural paper-cut sprite drawing → textures
      art/environment.ts          trees, ground, bonfire, fog, vignette textures
      scenes/BootScene.ts         generate textures, load font, load save
      scenes/TitleScene.ts        continue/new game, language switch
      scenes/GameScene.ts         world, entities, collisions, camera
      scenes/HudScene.ts          bars, flasks, shards, quick slot, touch controls
      scenes/BonfireScene.ts      rest / level up / upgrade menu
      scenes/InventoryScene.ts    equip weapon/armor/talismans/quick item
      scenes/CreditsScene.ts      "demo complete"
      entities/PlayerView.ts      paper sprite rig driven by PlayerFsm
      entities/EnemyView.ts       paper rig + telegraph flash driven by EnemyBrain
      entities/Projectiles.ts     knives, fire flask, lantern orbs, boss thorns
      input/touch.ts              virtual joystick + buttons → raw press events
      input/keyboard.ts           keyboard/mouse → raw press events
      layout.ts                   computes HUD/button rects for any viewport
  tests/core/*.test.ts            one file per core module
```

---

### Task 1: Project scaffold

**Files:**
- Create: `package.json`, `tsconfig.json`, `vite.config.ts`, `vitest.config.ts`, `index.html`, `src/main.ts`, `src/core/types.ts`, `tests/core/smoke.test.ts`, `.gitignore`

**Interfaces:**
- Produces: `src/core/types.ts`:
  `type Vec2 = { x: number; y: number }`, `type Lang = 'ru' | 'en'`, `type Rng = () => number` (returns [0,1)).

- [ ] **Step 1:** `git init` in `soulslike/`, `.gitignore` with `node_modules`, `dist`.
- [ ] **Step 2:** `npm init -y`; install `phaser` and dev deps `typescript vite vitest @types/node`. Scripts per Global Constraints. `tsconfig` strict, `moduleResolution: bundler`, `lib: [ES2022, DOM]`.
- [ ] **Step 3:** Write `tests/core/smoke.test.ts`: `expect(1 + 1).toBe(2)`; run `npm test` → PASS.
- [ ] **Step 4:** `index.html`: `<meta name="viewport" content="width=device-width,initial-scale=1,maximum-scale=1,user-scalable=no">`, `<script src="https://telegram.org/js/telegram-web-app.js"></script>`, `<div id="game">`, body margin 0, background `#0d0b0a`, `touch-action: none`, `overscroll-behavior: none`.
- [ ] **Step 5:** `src/main.ts`: Phaser game, `type: AUTO`, `parent: 'game'`, `scale.mode: RESIZE`, `backgroundColor: '#0d0b0a'`, `physics.arcade` no gravity, `input.activePointers: 4`, one placeholder scene drawing a circle.
- [ ] **Step 6:** `npm run build` → succeeds; `npm run dev`, open in the browser pane, screenshot shows the circle on dark background.
- [ ] **Step 7:** Commit `chore: scaffold vite + phaser + vitest`.

---

### Task 2: Balance config, stats and leveling

**Files:**
- Create: `src/core/balance.ts`, `src/core/stats.ts`, `src/core/stamina.ts`
- Test: `tests/core/stats.test.ts`, `tests/core/stamina.test.ts`

**Interfaces:**
- Produces:
  - `type StatName = 'vitality' | 'endurance' | 'strength'`; `type StatLevels = Record<StatName, number>`
  - `startingStats(): StatLevels` (all 1); `playerLevel(s: StatLevels): number` (= sum − 2)
  - `maxHp(s): number`, `maxStamina(s): number`, `damageMult(s): number`
  - `levelUpCost(level: number): number`
  - `levelUp(s: StatLevels, stat: StatName, shards: number): { stats: StatLevels; shards: number } | null` (null if not enough shards or stat at `BALANCE.stats.maxStatLevel`)
  - `class Stamina { constructor(max: number); value: number; max: number; canSpend(n): boolean; spend(n, now: number): boolean; update(dtMs: number, now: number, regenMult?: number): void; setMax(max): void }` — `canSpend` is true whenever `value > 0` (an action is allowed with any positive stamina); `spend` clamps the meter at 0. Regen starts `BALANCE.stamina.regenDelayMs` after last spend.

Initial numbers in `BALANCE` (tunable later, my calls):
`stats: { baseHp: 100, hpPerVit: 12, baseStamina: 80, staminaPerEnd: 6, dmgPerStr: 0.06, maxStatLevel: 20, levelCostBase: 80, levelCostGrowth: 1.15 }`,
`stamina: { regenPerSec: 45, regenDelayMs: 600 }`, `flask: { count: 4, healFraction: 0.4, drinkMs: 900 }`.
`levelUpCost(L) = Math.round(levelCostBase * levelCostGrowth ** (L - 1))`.

- [ ] **Step 1: Write failing tests**
```ts
test('starting player is level 1 with base stats', () => {
  const s = startingStats();
  expect(playerLevel(s)).toBe(1);
  expect(maxHp(s)).toBe(100); expect(maxStamina(s)).toBe(80); expect(damageMult(s)).toBe(1);
});
test('level cost grows', () => { expect(levelUpCost(1)).toBe(80); expect(levelUpCost(2)).toBe(92); });
test('levelUp spends shards and raises stat', () => {
  const r = levelUp(startingStats(), 'vitality', 100)!;
  expect(r.stats.vitality).toBe(2); expect(r.shards).toBe(20); expect(maxHp(r.stats)).toBe(112);
});
test('levelUp fails without shards', () => expect(levelUp(startingStats(), 'strength', 79)).toBeNull());
test('stamina action allowed with any positive value, clamps at 0', () => {
  const st = new Stamina(80); st.spend(75, 0);
  expect(st.canSpend(20)).toBe(true); st.spend(20, 10); expect(st.value).toBe(0);
  expect(st.canSpend(1)).toBe(false);
});
test('stamina regen waits for delay', () => {
  const st = new Stamina(80); st.spend(40, 0);
  st.update(500, 500); expect(st.value).toBe(40);
  st.update(1000, 1600); expect(st.value).toBeGreaterThan(40);
});
```
- [ ] **Step 2:** `npm test` → FAIL (modules missing).
- [ ] **Step 3:** Implement `balance.ts`, `stats.ts`, `stamina.ts` per interfaces. (`update` regenerates only the part of `dtMs` after `lastSpend + regenDelayMs`.)
- [ ] **Step 4:** `npm test` → PASS.
- [ ] **Step 5:** Commit `feat(core): stats, leveling, stamina`.

---

### Task 3: Item catalog, inventory, equipment, upgrades

**Files:**
- Create: `src/core/items.ts`, `src/core/inventory.ts`, `src/core/upgrade.ts`
- Modify: `src/core/balance.ts` (weapons, armor, talismans, upgrade)
- Test: `tests/core/inventory.test.ts`, `tests/core/upgrade.test.ts`

**Interfaces:**
- Produces:
  - `type WeaponId = 'dagger' | 'sword' | 'axe' | 'spear' | 'thornSickle'`
  - `type ArmorId = 'cloak' | 'leather' | 'ironplate'` (light / medium / heavy)
  - `type TalismanId = 'greedCharm' | 'quickBreath' | 'ironSkin' | 'bloodPact' | 'featherStep'`
  - `type ConsumableId = 'throwingKnife' | 'fireFlask' | 'herb'`; `type MaterialId = 'ember'`
  - `type ItemId = WeaponId | ArmorId | TalismanId | ConsumableId | MaterialId`
  - `interface AttackDef { windupMs; activeMs; recoveryMs; stamina; damage; poise; range; arcDeg }` (all numbers)
  - `interface WeaponDef { id: WeaponId; light: AttackDef; heavy: AttackDef }`
  - `interface ArmorDef { id: ArmorId; weight: 'light'|'medium'|'heavy'; defense: number; rollMs; iframeStartMs; iframeEndMs; rollDistance; moveSpeedMult }`
  - `interface TalismanMods { shardMult?; maxHpMult?; staminaRegenMult?; flaskHealMult?; defenseAdd?; healOnKillFraction?; flaskCountAdd?; iframeBonusMs?; damageMult? }`
  - `ITEMS: Record<ItemId, { kind: 'weapon'|'armor'|'talisman'|'consumable'|'material'; nameKey: string; descKey: string }>`
  - `interface InventoryState { weapons: Partial<Record<WeaponId, number>> /* id → upgrade level */; armor: ArmorId[]; talismans: TalismanId[]; consumables: Partial<Record<ConsumableId, number>>; materials: Partial<Record<MaterialId, number>>; equipped: { weapon: WeaponId; armor: ArmorId; talismans: [TalismanId|null, TalismanId|null]; quick: ConsumableId|null } }`
  - `startingInventory(): InventoryState` — sword +0, cloak, no talismans, quick null.
  - `addItem(inv, id: ItemId, count = 1): InventoryState` (weapon already owned → no-op; consumables stack, cap `BALANCE.consumableCap` = 10 each)
  - `equip(inv, slot: 'weapon'|'armor'|'talisman0'|'talisman1'|'quick', id: ItemId | null): InventoryState` — throws `Error` if not owned or wrong kind; same talisman can't be in both slots (moving it clears the other slot).
  - `useConsumable(inv, id): InventoryState | null` (null if none left)
  - `combinedMods(inv): Required<TalismanMods>` — multiplicative fields default 1, additive default 0; multiple talismans multiply/add.
  - `upgradeCost(toLevel: number): { shards: number; ember: number }` = `{ shards: 50 * toLevel, ember: toLevel }`; max level `BALANCE.upgrade.maxLevel` = 5.
  - `upgradeWeapon(inv, weapon: WeaponId, shards: number): { inv: InventoryState; shards: number } | null`
  - `weaponDamage(def: AttackDef, upgradeLevel: number): number` = `def.damage * (1 + 0.12 * upgradeLevel)`

Initial weapon/armor/talisman numbers (my calls; put verbatim in `BALANCE`):

| weapon | light windup/active/recovery, stamina, dmg, poise, range, arc | heavy |
|---|---|---|
| dagger | 120/80/200, 12, 14, 5, 50, 90 | 300/100/400, 24, 32, 12, 55, 60 |
| sword | 200/100/300, 18, 22, 10, 70, 110 | 450/120/500, 32, 48, 25, 75, 120 |
| axe | 350/120/450, 26, 34, 30, 65, 130 | 700/150/650, 40, 75, 60, 70, 140 |
| spear | 250/100/350, 20, 24, 12, 110, 30 | 500/120/500, 32, 50, 28, 130, 25 |
| thornSickle | 220/120/320, 20, 26, 14, 85, 160 | 520/150/520, 34, 55, 30, 90, 200 |

| armor | defense | rollMs | iframes | rollDistance | moveSpeedMult |
|---|---|---|---|---|---|
| cloak | 0.05 | 450 | 50–350 | 150 | 1.0 |
| leather | 0.15 | 500 | 60–330 | 135 | 0.95 |
| ironplate | 0.28 | 620 | 80–300 | 110 | 0.85 |

Talismans: greedCharm `{shardMult:1.25, maxHpMult:0.9}`; quickBreath `{staminaRegenMult:1.3, flaskHealMult:0.75}`; ironSkin `{defenseAdd:0.1, staminaRegenMult:0.85}`; bloodPact `{healOnKillFraction:0.05, flaskCountAdd:-1}`; featherStep `{iframeBonusMs:60, damageMult:0.9}`.

- [ ] **Step 1: Write failing tests**
```ts
test('starting inventory equips sword and cloak', () => {
  const inv = startingInventory();
  expect(inv.equipped).toEqual({ weapon: 'sword', armor: 'cloak', talismans: [null, null], quick: null });
});
test('equip rejects unowned item', () => expect(() => equip(startingInventory(), 'weapon', 'axe')).toThrow());
test('same talisman moves between slots', () => {
  let inv = addItem(startingInventory(), 'greedCharm');
  inv = equip(inv, 'talisman0', 'greedCharm'); inv = equip(inv, 'talisman1', 'greedCharm');
  expect(inv.equipped.talismans).toEqual([null, 'greedCharm']);
});
test('consumables stack and cap', () => {
  const inv = addItem(startingInventory(), 'herb', 15);
  expect(inv.consumables.herb).toBe(BALANCE.consumableCap);
});
test('useConsumable returns null when empty', () => expect(useConsumable(startingInventory(), 'herb')).toBeNull());
test('talisman mods combine', () => {
  let inv = addItem(addItem(startingInventory(), 'quickBreath'), 'ironSkin');
  inv = equip(equip(inv, 'talisman0', 'quickBreath'), 'talisman1', 'ironSkin');
  expect(combinedMods(inv).staminaRegenMult).toBeCloseTo(1.3 * 0.85);
  expect(combinedMods(inv).defenseAdd).toBeCloseTo(0.1);
});
test('upgrade costs shards and ember, caps at +5', () => {
  let inv = addItem(startingInventory(), 'ember', 20);
  const r = upgradeWeapon(inv, 'sword', 100)!;
  expect(r.inv.weapons.sword).toBe(1); expect(r.shards).toBe(50); expect(r.inv.materials.ember).toBe(19);
  inv = { ...inv, weapons: { sword: 5 } };
  expect(upgradeWeapon(inv, 'sword', 9999)).toBeNull();
});
test('upgrade damage scaling', () => expect(weaponDamage(BALANCE.weapons.sword.light, 5)).toBeCloseTo(22 * 1.6));
```
- [ ] **Step 2:** `npm test` → FAIL.
- [ ] **Step 3:** Implement. All functions return new objects (no mutation) — world/save code relies on this.
- [ ] **Step 4:** `npm test` → PASS.
- [ ] **Step 5:** Commit `feat(core): items, inventory, equipment, upgrades`.

---

### Task 4: Combat math and hit geometry

**Files:**
- Create: `src/core/combat.ts`, `src/core/geometry.ts`
- Test: `tests/core/combat.test.ts`, `tests/core/geometry.test.ts`

**Interfaces:**
- Consumes: `AttackDef`, `ArmorDef`, `TalismanMods` (Task 3).
- Produces:
  - `type HitShape = { kind: 'arc'; range: number; arcDeg: number } | { kind: 'line'; length: number; width: number } | { kind: 'circle'; radius: number }`
  - `hitTest(shape: HitShape, origin: Vec2, facingRad: number, target: Vec2, targetRadius: number): boolean`
  - `incomingDamage(raw: number, defense: number): number` = `Math.max(1, Math.round(raw * (1 - min(defense, 0.7))))`
  - `blockedHit(raw: number, stamina: number): { damage: number; staminaCost: number; guardBroken: boolean }` — 80% reduction, `staminaCost = raw * 0.8`; if `staminaCost > stamina` → `guardBroken: true`, damage = full `incomingDamage` portion not absorbed (`raw - stamina/0.8 * 0.8`, min 0).
  - `applyPoise(poise: number, hitPoise: number): { poise: number; staggered: boolean }` — staggered when poise ≤ 0, then poise resets to full by caller.
  - `outgoingDamage(base: number, upgradeLevel: number, damageMult: number, mods: TalismanMods): number`

- [ ] **Step 1: Write failing tests**
```ts
test('arc hits in front within range and angle', () => {
  const s = { kind: 'arc', range: 70, arcDeg: 110 } as const;
  expect(hitTest(s, {x:0,y:0}, 0, {x:60,y:0}, 10)).toBe(true);
  expect(hitTest(s, {x:0,y:0}, 0, {x:-60,y:0}, 10)).toBe(false);
  expect(hitTest(s, {x:0,y:0}, 0, {x:0,y:60}, 10)).toBe(false);
});
test('target radius extends reach', () => expect(hitTest({kind:'arc',range:70,arcDeg:110},{x:0,y:0},0,{x:78,y:0},10)).toBe(true));
test('line hit', () => {
  const s = { kind: 'line', length: 130, width: 20 } as const;
  expect(hitTest(s,{x:0,y:0},0,{x:120,y:5},5)).toBe(true);
  expect(hitTest(s,{x:0,y:0},0,{x:120,y:40},5)).toBe(false);
});
test('defense reduces and caps', () => {
  expect(incomingDamage(100, 0.28)).toBe(72); expect(incomingDamage(100, 0.95)).toBe(30); expect(incomingDamage(1, 0.7)).toBe(1);
});
test('block absorbs 80% when stamina suffices', () => expect(blockedHit(50, 80)).toEqual({ damage: 10, staminaCost: 40, guardBroken: false }));
test('guard break when stamina too low', () => expect(blockedHit(50, 10).guardBroken).toBe(true));
test('poise break', () => expect(applyPoise(20, 25)).toEqual({ poise: -5, staggered: true }));
```
- [ ] **Step 2:** `npm test` → FAIL.
- [ ] **Step 3:** Implement. Angles: facing in radians, `atan2(dy, dx)`; arc half-angle check with wrap.
- [ ] **Step 4:** `npm test` → PASS.
- [ ] **Step 5:** Commit `feat(core): combat math and hit geometry`.

---

### Task 5: Player action state machine

**Files:**
- Create: `src/core/playerFsm.ts`
- Modify: `src/core/balance.ts` (`player: { walkSpeed: 150, sprintSpeed: 230, sprintStaminaPerSec: 20, rollStamina: 20, parryWindowMs: 180, parryRecoveryMs: 400, blockMoveMult: 0.4, staggerMs: 600, guardBreakMs: 1000, inputBufferMs: 300, herbHealFraction: 0.15, itemUseMs: 600 }`)
- Test: `tests/core/playerFsm.test.ts`

**Interfaces:**
- Consumes: `Stamina` (T2), `WeaponDef`, `ArmorDef`, `combinedMods` (T3), `blockedHit`, `incomingDamage` (T4).
- Produces:
  - `type PlayerAction = 'idle'|'move'|'sprint'|'light'|'heavy'|'roll'|'block'|'parry'|'flask'|'item'|'stagger'|'dead'`
  - `type AttackPhase = 'windup'|'active'|'recovery'`
  - `interface PlayerIntent { move: Vec2 /* length 0..1 */; light: boolean; heavy: boolean; roll: boolean; sprint: boolean; block: boolean; parry: boolean; flask: boolean; item: boolean; interact: boolean }` (button flags are one-frame events except `sprint`/`block`, which are held)
  - `interface Hit { damage: number; poise: number; from: Vec2; parryable: boolean }`
  - `type HitOutcome = 'ignored'|'parried'|'blocked'|'guardBroken'|'hurt'|'killed'`
  - `class PlayerFsm` with
    - `constructor(cfg: { maxHp; stamina: Stamina; weapon: WeaponDef; armor: ArmorDef; mods: Required<TalismanMods>; flasks: number; flaskHeal: number })`
    - fields: `action`, `phase: AttackPhase | null`, `hp`, `flasks`, `facing: number` (rad), `velocity: Vec2`, `actionTimeMs`
    - `update(dtMs: number, now: number, intent: PlayerIntent): PlayerEvent[]` where `type PlayerEvent = { type: 'attackActive'; attack: 'light'|'heavy' } | { type: 'healed'; amount: number } | { type: 'useItem' } | { type: 'interact' } | { type: 'died' }`
    - `receiveHit(hit: Hit, now: number): HitOutcome`
    - `isInvulnerable(): boolean`
    - `setEquipment(weapon, armor, mods): void` (only valid in idle/move)
    - `restore(hp: number, flasks: number): void` → action `idle`
- Rules (from spec + my calls):
  - Attacks, roll, flask, item are committed: no other action can start until the current one ends. Movement input during them is ignored except roll direction captured at start.
  - A button pressed while committed is buffered if within `inputBufferMs` of the action's end; only the latest buffered action is kept; it fires once.
  - Starting an action requires `stamina.canSpend` (any positive stamina). Flask/item need no stamina.
  - Roll invulnerability window = `[armor.iframeStartMs, armor.iframeEndMs + mods.iframeBonusMs]` from roll start; distance/duration from armor.
  - `parry` (tap of block button with no hold — produced by input layer) opens `parryWindowMs`; a `parryable` hit inside it → `'parried'`, no damage, attacker should be staggered (caller handles).
  - `block` held: hits from the front half-plane go through `blockedHit`; guard break → `stagger` for `guardBreakMs`.
  - `hurt` with attack in windup does not cancel (hyper-armor none) — the player is put into `stagger` for `staggerMs` unless current action is `heavy` in `active` phase.
  - Sprint drains `sprintStaminaPerSec`; at 0 stamina falls back to `move`.
  - Flask: if `flasks > 0`, heals `flaskHeal` after `drinkMs` (event `healed` at the end); hit during drinking cancels the heal but the flask is still spent (DS rule).
  - hp ≤ 0 → `dead`, emits `died` once.

- [ ] **Step 1: Write failing tests** (helper `mkFsm(overrides)` with sword+cloak, 100 hp, 80 stamina, 4 flasks; `noIntent()` returns all-false intent)
```ts
test('light attack goes windup→active→recovery→idle and emits attackActive once', () => {...
  // expect phases at t=0,200,300,600 and exactly one attackActive event
});
test('attack is committed: roll pressed early is ignored', ...);
test('buffered roll fires once after recovery', () => {
  // press roll at recovery-200ms and again at recovery-100ms → after recovery action==='roll', stamina spent exactly once (rollStamina)
});
test('roll grants iframes only inside armor window', () => {
  // cloak: isInvulnerable false at 20ms, true at 100ms, false at 400ms
});
test('featherStep extends iframes by 60ms', ...);
test('cannot attack at 0 stamina, can at 1', ...);
test('flask heals at end and decrements flasks', ...);
test('hit while drinking cancels heal but spends flask', ...);
test('parry window negates parryable hit', () => expect(fsm.receiveHit({damage:30,poise:10,from:{x:50,y:0},parryable:true}, now)).toBe('parried'));
test('block from behind does not protect', ...);
test('guard break staggers', ...);
test('death emits died once', ...);
test('restore sets idle with given hp and flasks', ...);
```
Each test asserts `fsm.action`, `fsm.phase`, `fsm.hp`, `fsm.flasks`, `stamina.value` with values derived from `BALANCE`.
- [ ] **Step 2:** `npm test` → FAIL.
- [ ] **Step 3:** Implement as an explicit `switch(action)` per tick; timings from `WeaponDef`/`ArmorDef`/`BALANCE.player`.
- [ ] **Step 4:** `npm test` → PASS.
- [ ] **Step 5:** Commit `feat(core): player action state machine`.

---

### Task 6: Input classification

**Files:**
- Create: `src/core/input.ts`
- Modify: `src/core/balance.ts` (`input: { heavyHoldMs: 250, rollTapMaxMs: 200, parryTapMaxMs: 150, deadzone: 0.15 }`)
- Test: `tests/core/input.test.ts`

**Interfaces:**
- Consumes: `PlayerIntent` (T5).
- Produces:
  - `type Button = 'attack'|'roll'|'block'|'flask'|'item'|'interact'`
  - `class InputCollector { setMove(v: Vec2): void; press(b: Button, now: number): void; release(b: Button, now: number): void; poll(now: number): PlayerIntent }`
  - Rules: `attack` released before `heavyHoldMs` → `light` on release; held to `heavyHoldMs` → `heavy` fires at that moment (once, release ignored). `roll` released before `rollTapMaxMs` → `roll`; held longer → `sprint` true while held. `block` released before `parryTapMaxMs` → `parry`; held → `block` true while held (starts immediately on press). `flask`/`item`/`interact` fire on press. Move vector below `deadzone` → `{0,0}`; above → normalized and rescaled to 0..1. Each one-frame flag is reported by exactly one `poll`.
  - Keyboard maps `Shift` held to sprint directly: `setSprintHeld(held: boolean)`.

- [ ] **Step 1: Write failing tests**
```ts
test('quick attack tap is light on release', ...);              // press 0, release 100 → poll(100).light
test('held attack becomes heavy at threshold, not light', ...);  // press 0, poll(250).heavy, release 400 → no light
test('roll tap rolls, roll hold sprints', ...);
test('block tap parries, block hold blocks immediately', ...);
test('simultaneous presses produce one intent each', () => {
  // setMove({x:1,y:0}); press attack 0; press roll 0; release both 50 → one poll has light && roll && move.x===1; next poll has neither
});
test('deadzone zeroes small move', ...);
```
- [ ] **Step 2:** `npm test` → FAIL.
- [ ] **Step 3:** Implement.
- [ ] **Step 4:** `npm test` → PASS.
- [ ] **Step 5:** Commit `feat(core): input classification`.

---

### Task 7: Enemies, boss and their AI

**Files:**
- Create: `src/core/enemies.ts`, `src/core/enemyBrain.ts`
- Modify: `src/core/balance.ts` (enemy numbers)
- Test: `tests/core/enemyBrain.test.ts`

**Interfaces:**
- Consumes: `HitShape`, `hitTest` (T4), `Rng` (T1).
- Produces:
  - `type EnemyKind = 'shambler'|'hound'|'thornGuard'|'lanternKeeper'|'thornMatron'`
  - `interface EnemyAttackDef { id: string; windupMs; activeMs; recoveryMs; damage; poise; shape: HitShape; parryable: boolean; lungeDistance?: number; projectile?: { speed: number; radius: number }; minRange: number; maxRange: number; weight: number; phase?: 1 | 2 }`
  - `interface EnemyDef { kind; hp; poise; speed; radius; aggroRadius; leashRadius; shards: number; attacks: EnemyAttackDef[]; drops: { item: ItemId; chance: number }[]; boss?: { phase2At: number; phase2SpeedMult: number } }`
  - `ENEMIES: Record<EnemyKind, EnemyDef>` — names are mine, all original:
    - shambler "Гниловей / Rotwalker": hp 90, slow (60), wide overhead swing windup 900ms, 2-hit combo windup 700/500; drops `axe` 0.05.
    - hound "Падальная гончая / Carrion Hound": hp 45, fast (190), lunge bite windup 400ms, double bite; low poise.
    - thornGuard "Терновый страж / Thorn Warden": hp 110, speed 90, spear thrust (line) windup 600ms, lunge 120; shield-up stance blocks frontal hits 50%; drops `spear` 0.08.
    - lanternKeeper "Фонарщик / Lanternkeeper": hp 60, keeps distance 160–260, throws ember orb (projectile, windup 800ms), melee shove if player < 60.
    - thornMatron "Терновая Матрона / Thorn Matron" (boss): hp 1400, poise 120, `phase2At: 0.5`, `phase2SpeedMult: 1.25`. Phase 1: sweep (arc 180°, windup 900), thorn line (ground spikes along a line toward player, windup 1100, not parryable), lunge grab (windup 700). Phase 2 adds: thorn ring (circle around her, windup 1200, not parryable), double sweep combo. Shards 2000, guaranteed drop `thornSickle`.
  - `type BrainState = 'idle'|'chase'|'windup'|'active'|'recovery'|'stagger'|'return'|'dead'`
  - `class EnemyBrain { constructor(def: EnemyDef, home: Vec2, rng: Rng); state; hp; poise; phase: 1|2; currentAttack: EnemyAttackDef | null; update(dtMs: number, self: Vec2, player: Vec2 | null /* null = player dead/out of sight */): EnemyCommand; takeDamage(dmg: number, poiseDmg: number): 'hurt'|'staggered'|'died'; parried(): void /* → stagger 1500ms */; reset(hp?: number): void }`
  - `type EnemyCommand = { move: Vec2 /* unit or zero */; speedMult: number; facing: number | null; telegraph: boolean /* true during windup */; strike: EnemyAttackDef | null /* set on the tick active phase starts */ }`
  - Rules: attack choice = weighted random among attacks whose `[minRange, maxRange]` contains distance (and `phase` matches if set). Telegraph = windup state. Facing locks at the start of `active` (player can roll past). Beyond `leashRadius` from home → `return`, heals to full on arrival. Boss enters phase 2 once when `hp ≤ phase2At * maxHp`, emits a 1200ms `stagger`-like roar (no damage taken bonus).

- [ ] **Step 1: Write failing tests** (deterministic rng `() => 0`)
```ts
test('idle until player within aggro radius', ...);
test('chases then winds up when in range, telegraph true during windup', ...);
test('strike emitted exactly once at active start', ...);
test('facing locks during active', ...);
test('poise break staggers', ...);
test('parry staggers 1500ms', ...);
test('leash: returns home and heals', ...);
test('boss enters phase 2 once at 50% and gains phase-2 attacks', ...);
test('phase-1 brain never picks a phase-2 attack', ...);
test('attack choice respects range', ...);
test('all enemy defs: windup ≥ 400ms (readable telegraph)', () => {
  for (const d of Object.values(ENEMIES)) for (const a of d.attacks) expect(a.windupMs).toBeGreaterThanOrEqual(400);
});
```
- [ ] **Step 2:** `npm test` → FAIL.
- [ ] **Step 3:** Implement.
- [ ] **Step 4:** `npm test` → PASS.
- [ ] **Step 5:** Commit `feat(core): enemies, boss, AI brains`.

---

### Task 8: World state, death, bonfire, loot, map data

**Files:**
- Create: `src/core/world.ts`, `src/core/map.ts`
- Test: `tests/core/world.test.ts`, `tests/core/map.test.ts`

**Interfaces:**
- Consumes: T2 stats, T3 inventory, T7 `EnemyKind`, `Rng`.
- Produces (`map.ts`):
  - `TILE = 64`; `interface MapData { width; height; tiles: string[] /* rows */; bonfires: { id: string; tile: Vec2 }[]; enemies: { id: string; kind: EnemyKind; tile: Vec2 }[]; items: { id: string; item: ItemId; count: number; tile: Vec2 }[]; bossArena: { rect: { x; y; w; h } /* tiles */; gateTile: Vec2; bossId: string }; playerStart: Vec2 }`
  - Legend: `#` tree/wall, `.` ground, `~` deep water (blocks), `,` thicket (slow ×0.6), `G` boss gate (wall while boss fight active).
  - `FOREST: MapData` — ~60×80 tiles. Layout: start clearing with bonfire "Костёр у Старого Дуба"; branching paths to (a) ruined hut with `dagger` and 3 herbs, (b) hound pack with `ember`×2 behind them, (c) cliff path with `axe` guarded by 2 shamblers + thornGuard, (d) lantern grove with `greedCharm`, `quickBreath`, `ironSkin`, `featherStep`, `bloodPact` spread across secret corners, `leather` on a body by the river, `ironplate` behind the thornGuard pair before the boss, throwing knives/fire flasks sprinkled; `ember` total in map ≥ 10. Boss arena at the far end behind gate `G`. Second bonfire `"Костёр у Ворот"` near the arena (opened on first touch).
  - `isWalkable(map, tile: Vec2): boolean`; `reachableFrom(map, start: Vec2): Set<string>` (BFS over walkable, `G` counts walkable for this check).
- Produces (`world.ts`):
  - `interface WorldState { version: 1; savedAt: number; lang: Lang | null; player: { pos: Vec2; hp: number; flasks: number; shards: number; stats: StatLevels; inv: InventoryState; lastSafePos: Vec2 }; lastBonfire: string; litBonfires: string[]; pickedItems: string[]; killedEnemies: string[]; enemyHp: Record<string, number>; droppedShards: { pos: Vec2; amount: number } | null; bossDefeated: boolean; playTimeMs: number }`
  - `newWorld(map: MapData): WorldState`
  - `pickUp(w, placementId, map): WorldState` (adds item(s) to inventory, records id; idempotent)
  - `killEnemy(w, enemyId, kind, rng): { world: WorldState; drops: ItemId[] }` — shards × `shardMult`, rolls drops; boss → `bossDefeated: true` and guaranteed drop.
  - `playerDied(w, map): WorldState` — `droppedShards = shards > 0 ? { pos: lastSafePos, amount: shards } : null` (replaces any previous drop), `shards = 0`, position → last bonfire, hp/flasks full, `killedEnemies` and `enemyHp` cleared (enemies respawn), boss stays defeated if defeated.
  - `recoverShards(w): WorldState`
  - `restAt(w, bonfireId, map): WorldState` — lights bonfire, sets `lastBonfire`, refills hp/flasks (flask count = `BALANCE.flask.count + mods.flaskCountAdd`), clears `killedEnemies`, `enemyHp`.
  - `updateSafePos(w, pos: Vec2, map): WorldState` — sets `lastSafePos` only if tile walkable, not thicket edge next to water, and not inside the boss arena while fight active.

- [ ] **Step 1: Write failing tests**
```ts
// map.test.ts
test('map rows all have width', ...);
test('every item, enemy, bonfire and the boss arena is reachable from the start', () => {
  const r = reachableFrom(FOREST, FOREST.playerStart);
  for (const p of [...FOREST.items, ...FOREST.enemies, ...FOREST.bonfires]) expect(r.has(`${p.tile.x},${p.tile.y}`)).toBe(true);
});
test('all equipment from the spec is placed or dropped', () => {
  // dagger, leather, ironplate, axe, 5 talismans placed; spear via thornGuard drop; thornSickle via boss
});
test('placement ids are unique', ...);
test('at least 10 ember in the map', ...);
// world.test.ts
test('death drops shards at last safe position and respawns at bonfire', ...);
test('second death replaces drop', () => { /* die with 100 → drop 100; collect 30 more; die → drop 30 at new pos, 100 gone */ });
test('drop uses last safe position', ...);
test('recovering shards adds them back and clears drop', ...);
test('rest refills flasks with bloodPact -1 and respawns enemies', ...);
test('pickUp is idempotent', ...);
test('boss stays defeated after death', ...);
test('greedCharm multiplies shards from kills', ...);
```
- [ ] **Step 2:** `npm test` → FAIL.
- [ ] **Step 3:** Implement map data (draw the ASCII by hand, keep paths ≥3 tiles wide for combat room) and world transitions (pure, return new objects).
- [ ] **Step 4:** `npm test` → PASS.
- [ ] **Step 5:** Commit `feat(core): world state, death, bonfires, forest map`.

---

### Task 9: Saves — serialization, stores, autosave

**Files:**
- Create: `src/core/save/serialize.ts`, `src/core/save/stores.ts`, `src/core/save/autosave.ts`
- Test: `tests/core/save.test.ts`

**Interfaces:**
- Consumes: `WorldState` (T8).
- Produces:
  - `serialize(w: WorldState): Record<string, string>` — JSON split into `save_c0..save_cN` (4000 chars each) + `save_meta` = `JSON.stringify({ version, chunks: N+1, savedAt, hash })` (`hash` = simple 32-bit FNV-1a of the full JSON, hex).
  - `chunkKeys(meta): string[]`
  - `deserialize(meta: string | null, chunks: Record<string, string | null>): { world: WorldState; migrated: boolean } | { error: 'missing'|'corrupt'|'version' }` — never throws.
  - `migrate(raw: unknown): WorldState | null` (v1 only now; place for future).
  - `interface KeyValueStore { get(keys: string[]): Promise<Record<string, string | null>>; set(items: Record<string, string>): Promise<void>; remove(keys: string[]): Promise<void> }`
  - `class MemoryStore implements KeyValueStore` (tests), `class LocalStore` (localStorage, prefix `soul_`), `class TelegramCloudStore` (wraps `Telegram.WebApp.CloudStorage` callback API in promises; rejects on error).
  - `loadBest(stores: KeyValueStore[]): Promise<{ world: WorldState; source: number } | null>` — reads each store (errors → skipped), picks highest `savedAt` among valid saves.
  - `class AutosaveScheduler { constructor(opts: { stores: { store: KeyValueStore; minIntervalMs: number }[]; getWorld: () => WorldState; now: () => number }); markDirty(): void; tick(): void; flush(): Promise<void> }` — per store: write if dirty and `minIntervalMs` passed; only changed keys are sent (diff against last written); one write in flight per store; failure keeps dirty. Stale chunk keys beyond new N are removed. Intervals (my calls): LocalStore 1000ms, TelegramCloudStore 5000ms; `flush()` writes all immediately (used on `visibilitychange`/`pagehide`/Telegram `close`).
  - `restoreRuntime(w: WorldState): { pos: Vec2; hp: number; flasks: number; enemyHp: Record<string, number> }` — clamps hp to [1, maxHp], flasks to [0, max]; player starts `idle`.

- [ ] **Step 1: Write failing tests**
```ts
test('roundtrip a large world through chunks', () => {
  const w = bigWorld(); // pickedItems with 600 long ids so JSON > 8000 chars
  const rec = serialize(w); expect(Object.keys(rec).length).toBeGreaterThan(2);
  for (const v of Object.values(rec)) expect(v.length).toBeLessThanOrEqual(4096);
  const r = deserialize(rec.save_meta, rec); expect('world' in r && r.world).toEqual(w);
});
test('deserialize rejects missing chunk', ...);   // delete save_c1 → { error: 'missing' }
test('deserialize rejects bad json', ...);        // corrupt chunk → { error: 'corrupt' } (hash mismatch)
test('deserialize rejects unknown version', ...);
test('loadBest picks newest across stores and skips a throwing store', ...);
test('cloud store failure keeps local saves working', ...);    // scheduler with failing cloud store still writes local
test('scheduler writes only changed keys and respects interval', ...);
test('scheduler removes stale chunks when save shrinks', ...);
test('flush writes all stores immediately', ...);
test('restore puts player idle with saved hp and flasks', ...);    // hp 0 → 1, flasks 9 → max
```
- [ ] **Step 2:** `npm test` → FAIL.
- [ ] **Step 3:** Implement.
- [ ] **Step 4:** `npm test` → PASS.
- [ ] **Step 5:** Commit `feat(core): chunked saves, stores, autosave`.

---

### Task 10: Localization

**Files:**
- Create: `src/core/i18n.ts`
- Test: `tests/core/i18n.test.ts`

**Interfaces:**
- Produces: `STRINGS: Record<Lang, Record<string, string>>`; `detectLang(code?: string | null): Lang`; `setLang(l: Lang): void`; `getLang(): Lang`; `t(key: string, params?: Record<string, string | number>): string` (`{name}` placeholders; missing key → returns key and `console.warn` once).
- Keys cover: menu (continue, newGame, language, confirmNewGame), HUD, bonfire menu (rest, levelUp, upgrade, leave, stat names, costs), inventory slots and categories, every `ITEMS[*].nameKey`/`descKey`, every enemy/boss name, prompts ("Отдохнуть у костра", "Подобрать"), death screen ("ВЫ ПАЛИ" / "YOU FELL" — own phrasing, not DS's), boss victory banner, credits text, "Играйте с телефона" not needed (desktop supported).

- [ ] **Step 1: Write failing tests**
```ts
test('detectLang', () => { expect(detectLang('ru')).toBe('ru'); expect(detectLang('ru-RU')).toBe('ru'); expect(detectLang('de')).toBe('en'); expect(detectLang(undefined)).toBe('en'); });
test('ru and en have the same keys', () => expect(Object.keys(STRINGS.ru).sort()).toEqual(Object.keys(STRINGS.en).sort()));
test('every item and enemy has name strings', () => { /* iterate ITEMS and ENEMIES */ });
test('params substitute', () => { setLang('en'); expect(t('hud.shards', { n: 5 })).toContain('5'); });
```
- [ ] **Step 2:** FAIL. **Step 3:** Implement. **Step 4:** PASS.
- [ ] **Step 5:** Commit `feat(core): ru/en localization`.

---

### Task 11: Procedural art

**Files:**
- Create: `src/game/art/palette.ts`, `src/game/art/paper.ts`, `src/game/art/environment.ts`, `src/game/scenes/BootScene.ts`
- Modify: `src/main.ts` (BootScene first; a temporary `ArtPreviewScene` behind `?preview=art`)

**Interfaces:**
- Consumes: `WeaponId`, `ArmorId`, `EnemyKind`.
- Produces:
  - `PALETTE` (ink `#14100e`, paper tones, moss, rust, bone, ember orange `#e8742a`, blood `#7a1c1c`, fog `#2a2a33`)
  - `generatePaperTextures(scene: Phaser.Scene): void` — creates texture keys: `p_head`, `p_body_<armor>`, `p_arm`, `p_leg`, `w_<weapon>`, `e_<kind>_<part>` for each enemy, `boss_<part>`, `fx_slash`, `fx_telegraph`, `fx_ember`, `shard_pile`, `proj_<kind>`.
  - `generateEnvironmentTextures(scene): void` — `tile_ground_0..3`, `tree_0..4`, `bush_0..2`, `rock_0..2`, `water`, `thicket`, `gate`, `bonfire_unlit`, `bonfire_lit_0..3`, `item_glint`, `vignette`, `fog`.
  - Style rules: each part = filled polygon with slightly jittered vertices (seeded per texture, stable), 3px ink outline, 1–2 paper-grain specks/hatch lines; big heads, thin limbs, round dark eyes for the hero; long spiky silhouettes for trees.
- No unit tests (visual). Verification is by screenshot.

- [ ] **Step 1:** Implement palette and drawing helpers (`jitterPoly(points, amount, seed)`, `inkStroke`, `hatch`).
- [ ] **Step 2:** Implement all textures listed above.
- [ ] **Step 3:** ArtPreviewScene lays out every texture in a grid with its key.
- [ ] **Step 4:** `npm run dev`, open `/?preview=art` in the browser pane, screenshot. Check: all keys present, outlines visible on dark background, armor tiers distinguishable at 1× zoom, no copied likeness. Send the screenshot to the user.
- [ ] **Step 5:** Commit `feat(art): procedural paper-cut textures`.

---

### Task 12: Game scene — world, player movement, camera

**Files:**
- Create: `src/game/scenes/GameScene.ts`, `src/game/entities/PlayerView.ts`, `src/game/input/keyboard.ts`, `src/game/layout.ts`
- Modify: `src/main.ts`

**Interfaces:**
- Consumes: `FOREST`, `isWalkable` (T8), `PlayerFsm` (T5), `InputCollector` (T6), textures (T11).
- Produces:
  - `GameScene` with `world: WorldState`, `player: PlayerView`, `input: InputCollector`, `emit('worldChanged')` after every world transition.
  - `PlayerView { constructor(scene, fsm: PlayerFsm, inv: InventoryState); sync(dtMs): void; refreshEquipment(inv): void; body: Phaser.Physics.Arcade.Body }` — rig of containers; bob while moving, tilt on attack, squash on roll, flip by facing x; weapon sprite per `equipped.weapon`, body by armor.
  - `bindKeyboard(scene, collector: InputCollector): void` — WASD/arrows move; LMB = attack; RMB = block (contextmenu disabled); Space = roll; Shift = sprint; R = flask; Q = item; E = interact; Tab = inventory; Esc = menu. Facing toward mouse when mouse moved within last 2s on desktop (feeds `move` facing only when idle-attacking — soft-lock still primary).
  - `computeLayout(w: number, h: number, touch: boolean): Layout` — zoom so the shorter screen side shows ~10 tiles; HUD rects; button rects (used in T14).
- Map rendering: ground tiles + trees as y-sorted sprites (depth = y); static arcade bodies for `#`, `~`, closed `G`; thicket multiplies speed 0.6.
- Overlay: `vignette` + drifting `fog` on a top layer, slow parallax.

- [ ] **Step 1:** Implement scene, map build, player physics (velocity from `fsm.velocity`), camera follow with lerp 0.12, y-sorting.
- [ ] **Step 2:** Implement keyboard binding.
- [ ] **Step 3:** `npm run typecheck && npm test` → PASS.
- [ ] **Step 4:** Manual: dev server, walk around with WASD, roll with Space, sprint with Shift; screenshot portrait (resize 390×844) and landscape (1280×720). Check y-sorting behind trees and that collisions hold.
- [ ] **Step 5:** Commit `feat(game): forest scene, player movement, camera`.

---

### Task 13: Combat in the world, HUD, death and respawn

**Files:**
- Create: `src/game/entities/EnemyView.ts`, `src/game/entities/Projectiles.ts`, `src/game/scenes/HudScene.ts`
- Modify: `src/game/scenes/GameScene.ts`

**Interfaces:**
- Consumes: `EnemyBrain`, `ENEMIES` (T7), `hitTest`, `incomingDamage`, `outgoingDamage` (T4), `killEnemy`, `playerDied`, `recoverShards`, `updateSafePos` (T8), `t` (T10).
- Produces:
  - `EnemyView { id; brain: EnemyBrain; sync(dtMs, player: Vec2 | null): EnemyCommand; flashTelegraph(on: boolean); playHurt(); playDeath(); }` — telegraph: weapon glints + red-orange flash on `fx_telegraph` and a brief pose lean-back during windup.
  - Soft-lock: on `attackActive` the player's facing snaps to the nearest live enemy within `attack.range + 40` and within 120° of input direction (or nearest at all if no input).
  - Damage resolution in `GameScene.resolveHits()` each frame: player strike vs every enemy with `hitTest`; enemy strike vs player via `fsm.receiveHit`; parried → `brain.parried()`; riposte not in v1.
  - `HudScene` (parallel scene): HP bar, stamina bar, flask count, shards counter, quick-slot icon with count, boss bar (name + hp) when boss active, death overlay "ВЫ ПАЛИ" 2.5s then respawn, small "+N" shard popups.
  - Hit feel: 60ms hitstop, 3px camera shake on heavy hits, `navigator.vibrate`/Telegram haptic hook (no-op until T17).
  - Shard drop rendered as `shard_pile` with glow at `droppedShards.pos`; walking over it → `recoverShards`.
  - `updateSafePos` called every 500ms while player is `idle`/`move`/`sprint`.

- [ ] **Step 1:** Spawn enemies from `FOREST.enemies` skipping `killedEnemies`, applying `enemyHp`.
- [ ] **Step 2:** Implement hit resolution, soft-lock, projectiles (lanternKeeper orbs, thorn lines).
- [ ] **Step 3:** Implement HUD and death/respawn flow.
- [ ] **Step 4:** `npm run typecheck && npm test` → PASS.
- [ ] **Step 5:** Manual: fight each enemy type with keyboard; confirm every attack is readable before it lands, roll through a swing, parry a shambler, die, respawn at bonfire, recover shards, die twice to lose them. Screenshot a fight with telegraph visible.
- [ ] **Step 6:** Commit `feat(game): combat, enemies, HUD, death loop`.

---

### Task 14: Touch controls and responsive layout

**Files:**
- Create: `src/game/input/touch.ts`
- Modify: `src/game/layout.ts`, `src/game/scenes/HudScene.ts`

**Interfaces:**
- Consumes: `InputCollector` (T6), `computeLayout` (T12).
- Produces: `class TouchControls { constructor(scene, collector, layout: Layout); relayout(layout: Layout): void; setInteractVisible(v: boolean): void; destroy(): void }`
  - Floating joystick: appears where the thumb lands in the left 45% of the screen, radius 60 css px, knob clamps; releases recentre.
  - Right cluster: big ATTACK (tap light / hold heavy), ROLL (tap roll / hold sprint), BLOCK (tap parry / hold block), FLASK, ITEM (shows quick-slot icon+count), contextual INTERACT above ATTACK. Each button tracks its own pointer id; multi-touch up to 4.
  - Shown only when `scene.sys.game.device.input.touch` or first touch event; hidden after keyboard use on hybrid devices until next touch.
  - `scale.on('resize')` → `computeLayout` → `relayout` everywhere (HUD, buttons, camera zoom). Safe-area insets from Telegram `safeAreaInset`/`contentSafeAreaInset` when available (T17 supplies; default 0).

- [ ] **Step 1:** Write `tests/game/layout.test.ts` (`computeLayout` is pure even though it lives in the game layer; it must not import Phaser), run → FAIL, then implement:
```ts
test('portrait phone: buttons inside screen and not overlapping joystick zone', () => { const L = computeLayout(390, 844, true); /* every button rect within [0,390]x[0,844], all x > 390*0.45 */ });
test('landscape desktop without touch has no buttons', () => expect(computeLayout(1280, 720, false).buttons).toEqual([]));
test('zoom shows about 10 tiles on short side', () => { const L = computeLayout(390, 844, true); expect(390 / (64 * L.zoom)).toBeCloseTo(10, 0); });
```
- [ ] **Step 2:** `npm test` → PASS after implementation.
- [ ] **Step 3:** Manual: browser pane mobile preset (375×812): move with joystick while attacking and rolling (multi-touch emulated via two pointers in a quick Playwright script); rotate to landscape; resize desktop window mid-fight; reset viewport to desktop afterwards. Screenshots portrait + landscape.
- [ ] **Step 4:** Commit `feat(game): touch controls and responsive layout`.

---

### Task 15: Loot in the world, bonfire menu, inventory, consumables

**Files:**
- Create: `src/game/scenes/BonfireScene.ts`, `src/game/scenes/InventoryScene.ts`
- Modify: `src/game/scenes/GameScene.ts`, `src/game/entities/Projectiles.ts`, `src/game/entities/PlayerView.ts`

**Interfaces:**
- Consumes: `pickUp`, `restAt` (T8), `levelUp`, `levelUpCost` (T2), `equip`, `useConsumable`, `upgradeWeapon`, `upgradeCost`, `combinedMods` (T3).
- Produces:
  - Items not in `pickedItems` render as `item_glint` (pulsing) on a body/stone; INTERACT/E within 48px → `pickUp`, toast "+ <item name>".
  - Enemy drops spawn a glint at death position (stored in world as a transient placement id `drop_<enemyId>_<n>` — add `extraDrops: { id; item; pos }[]` to `WorldState` in this task, with migration-free default `[]` and a test in `tests/core/world.test.ts`: `enemy drop becomes pickup and survives save roundtrip`).
  - Bonfire: unlit → INTERACT lights it (banner). Lit → INTERACT opens `BonfireScene`: Rest (calls `restAt`, enemies respawn, scene reload of enemies), Level up (three stats with current → next derived values and cost), Upgrade weapon (current +n → +n+1 damage, cost shards+ember), Leave. Opening the menu = rest (DS rule), done once on open.
  - `InventoryScene` (Tab / HUD bag button): tabs Weapons / Armor / Talismans / Items; tap to equip into a slot; shows the stat deltas (damage, defense, roll speed tier) and description. Equipment change refreshes `PlayerView` and `PlayerFsm.setEquipment` (blocked while not idle → toast).
  - Consumables: throwingKnife (projectile 18 dmg, range 300), fireFlask (lob, 45 dmg circle r 50, 0.6s fuse), herb (heals 15% maxHp over 3s; use time `itemUseMs`).
  - Max flask count and maxHp recalculated after equip/level-up (`combinedMods`).

- [ ] **Step 1:** Write failing test for `extraDrops` roundtrip; implement in `world.ts`; PASS.
- [ ] **Step 2:** Implement pickups, bonfire menu, inventory, consumables.
- [ ] **Step 3:** `npm run typecheck && npm test` → PASS.
- [ ] **Step 4:** Manual: pick up dagger and leather, equip both, see the hero change; level up vitality, upgrade sword to +1, throw knives, use a fire flask. Screenshot bonfire menu in RU and EN.
- [ ] **Step 5:** Commit `feat(game): loot, bonfire menu, inventory, consumables`.

---

### Task 16: Boss fight and credits

**Files:**
- Create: `src/game/scenes/CreditsScene.ts`
- Modify: `src/game/scenes/GameScene.ts`, `src/game/entities/EnemyView.ts`

**Interfaces:**
- Consumes: `thornMatron` brain (T7), `bossArena` (T8), `killEnemy` (T8).
- Produces:
  - Entering the arena rect while `!bossDefeated` closes gate `G` (static body on), shows boss bar, starts fight. Player death → gate opens on respawn, boss resets to full HP.
  - Phase 2 transition: roar (camera shake, red vignette pulse), thorn growth decorations at arena edges.
  - Thorn line: ground spikes appear tile by tile along the telegraphed line (telegraph = cracks for full windup).
  - Victory: slow-mo 600ms, boss falls apart into paper pieces, banner from `t('boss.victory')`, `thornSickle` glint dropped, gate opens; after pickup or 10s → `CreditsScene` (scrolling credits from `t('credits.*')`, "Continue exploring" returns to GameScene).
  - `bossDefeated` persists; arena empty afterwards.

- [ ] **Step 1:** Implement arena gate, boss bar wiring, phase-2 transition, thorn line and ring visuals.
- [ ] **Step 2:** Implement victory flow and credits.
- [ ] **Step 3:** `npm run typecheck && npm test` → PASS.
- [ ] **Step 4:** Manual: beat the boss with a debug flag `?debug=godmode` (only in dev builds, `import.meta.env.DEV`) to verify the flow; then one honest attempt to judge readability of each boss attack. Screenshots: phase 1, phase 2, victory banner.
- [ ] **Step 5:** Commit `feat(game): thorn matron boss fight and credits`.

---

### Task 17: Telegram integration, title screen, autosave wiring

**Files:**
- Create: `src/game/telegram.ts`, `src/game/scenes/TitleScene.ts`
- Modify: `src/game/scenes/BootScene.ts`, `src/game/scenes/GameScene.ts`, `src/main.ts`

**Interfaces:**
- Consumes: stores + `AutosaveScheduler` + `loadBest` + `restoreRuntime` (T9), `detectLang`/`setLang` (T10).
- Produces: `class TelegramBridge { readonly available: boolean; init(): void /* ready(), expand(), disableVerticalSwipes(), setHeaderColor/BackgroundColor '#0d0b0a', enableClosingConfirmation() during boss fight only */; languageCode(): string | null; cloudStore(): KeyValueStore | null /* null if CloudStorage missing or WebApp.version < 6.9 */; haptic(kind: 'light'|'heavy'|'error'): void; safeArea(): { top; bottom; left; right }; onViewportChanged(cb): void; onClose(cb): void }`
  - Boot: init bridge → `loadBest([local, cloud?])` → set lang (`world.lang ?? detectLang(bridge.languageCode())`) → Title.
  - Title: "Продолжить/Continue" (if save), "Новая игра/New game" (confirm if save exists), language toggle (saved in `world.lang`).
  - Autosave: `markDirty()` on every `worldChanged`, on position change ≥ 1 tile, on hp/flask change; `tick()` every frame; `flush()` on `visibilitychange` → hidden, `pagehide`, Telegram `close`-related events. World snapshot includes player pos/hp/flasks/enemyHp so a mid-fight quit resumes in place (spec: no escape by closing).
  - Haptics wired to hits taken (heavy), parries (light), death (error).

- [ ] **Step 1:** Implement bridge with graceful absence (plain browser = `available: false`).
- [ ] **Step 2:** Implement Title and boot load; wire autosave.
- [ ] **Step 3:** `npm run typecheck && npm test` → PASS.
- [ ] **Step 4:** Manual in plain browser: play, pick an item, hurt an enemy, reload mid-fight → same position, same hp, enemy hp kept, item still picked. Clear localStorage → New game path. Switch language → persists after reload.
- [ ] **Step 5:** Commit `feat(game): telegram bridge, title screen, autosave`.

---

### Task 18: Deploy and bot connection guide

**Files:**
- Create: `.github/workflows/pages.yml`, `README.md`

**Interfaces:**
- Produces: a public HTTPS URL to the built game; README (Russian) with exact user steps.

- [ ] **Step 1:** Workflow: on push to `main` → `npm ci`, `npm test`, `npm run build`, `actions/upload-pages-artifact` (`dist`), `actions/deploy-pages`.
- [ ] **Step 2:** README steps for the user: create GitHub account/repo (public), push, enable Pages → GitHub Actions; in @BotFather: `/mybots` → bot → Bot Settings → Menu Button → URL of the game, title "Играть"; optionally `/newapp` for a direct `t.me/<bot>/<app>` link. Note: nothing else is needed — no server.
- [ ] **Step 3:** `npm run build` locally → `dist/` opens via `npx vite preview` and plays.
- [ ] **Step 4:** Ask the user before creating any GitHub repo or pushing (outward-facing). After their go-ahead and their own sign-in, push and confirm the Pages URL loads.
- [ ] **Step 5:** Commit `chore: pages deploy and README`.

---

### Task 19: Balance and feel pass

**Files:**
- Modify: `src/core/balance.ts`, `src/core/map.ts` (placements only)

- [ ] **Step 1:** Play the whole demo on a phone-sized viewport with touch and on desktop. Record per encounter: deaths, whether each death felt like the player's mistake. Target: first clear 30–60 min, boss 5–15 attempts for a new player.
- [ ] **Step 2:** Adjust numbers only in `balance.ts`; if touch makes rolls feel unfair, widen iframes by ≤40ms for all armor rather than slowing enemies.
- [ ] **Step 3:** `npm test` → PASS (tests read from BALANCE; spec-pinned rule tests unchanged).
- [ ] **Step 4:** Commit `tune: balance pass`.
