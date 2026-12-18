# Ash & Thorn v1.1 — Living Forest Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** The roll cancels an attack's windup. A death marker shows where the shards lie. A fragment-unlocked world map. A readable forest: patrols, groups, a settlement with a chest, two lairs of named elites.

**Architecture:**
- Rules live in pure `src/core/` modules, tested with Vitest. That covers the map data, enemy brain, world state, geometry helpers and group alerts.
- Phaser `src/game/` only renders and wires: EnemyView rigs, the forest view, the HUD bar and arrow, and the new MapScene.
- Save format stays v1. New fields are filled by `migrate`.

**Tech Stack:** TypeScript 7, Phaser 3.90, Vite 8, Vitest 5. Procedural canvas art (`src/game/art/paper.ts`, `environment.ts`).

**Spec:** `docs/superpowers/specs/2026-12-18-world-content-design.md`

## Global Constraints

- Work on branch `v1.1-world`, not `main` (pushing `main` publishes the live game).
- `SAVE_VERSION` stays `1`. Old v1 saves must load. New fields default to empty arrays via `migrate`.
- Map stays 60×80 tiles, `TILE = 64`.
- Placed enemies (not summoned) total 24–28.
- New elite attacks: windup ≥ 400 ms, damage 30–45. The exception is the howl, which deals 0 damage.
- Every player-facing string has RU and EN keys in `src/core/i18n.ts`. No names referencing existing games.
- Art is procedural in the existing paper style. No image files.
- Write files with LF line endings (`.gitattributes` enforces `eol=lf`).
- Commit trailer: `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>`.

## Review Focus

1. **Old v1 save loading.** An old save has no `mapRegions`, `openedChests` or `defeatedElites`. It must load with empty arrays and no crash in MapScene, HUD or the spawn code. The test goes in Task 2.
2. **Dying to an elite, then resting.** The elite must respawn at full HP. A defeated elite must stay gone after a rest, a reload and a death. The test goes in Task 2 (`restAt` and `playerDied` keep `defeatedElites`). GameScene skips them in Task 7.
3. **A patrol interrupted mid-route.** It chases, loses the hero, then must resume its route from the waypoint it was heading to. It must not walk to `home`, and must not stall. The test goes in Task 4.
4. **Summoned hounds outliving the howl.** No more than 2 may be alive at once. They expire after 6 s. They give no shards, are not saved, and are cleared on death or rest. Task 7 owns this through a pure `canSummon` test.
5. **Death marker when shards lie on screen near an edge, or exactly at the camera centre.** No arrow is drawn when the target is inside the inset view. The angle must not be NaN. The test goes in Task 9.

---

### Task 1: Roll cancels an attack windup

**Files:**
- Modify: `src/core/playerFsm.ts`
- Test: `tests/core/playerFsm.test.ts`

**Interfaces:**
- Produces: no new API. Behaviour of `PlayerFsm.update`: while `action` is `light` or `heavy` with `phase === 'windup'`, a pressed `roll` with enough stamina starts the roll immediately.

- [ ] **Step 1: Write the failing tests** in `tests/core/playerFsm.test.ts`. Reuse the file's existing fsm/stamina factory.

```ts
test('roll pressed during attack windup cancels the swing; attack stamina is not refunded', () => {
  // start a light attack, advance 50 ms (< sword.light.windupMs), press roll
  // expect fsm.action === 'roll'
  // expect stamina === start - sword.light.stamina - P.rollStamina
  // advance past the attack's windup: no 'attackActive' event was emitted
});
test('roll during the active or recovery phase is buffered, not cancelling', () => {
  // advance to the active phase, press roll: action stays 'light'; after duration ends the roll starts
});
test('roll without stamina for it during windup leaves the swing running', () => {
  // drain stamina to below P.rollStamina after the attack starts; press roll in windup → action stays 'light'
});
```

- [ ] **Step 2: Run** `npx vitest run tests/core/playerFsm.test.ts`. Expected: the first and third tests FAIL. The second may pass already.
- [ ] **Step 3: Implement.** In `update`, inside the `!this.isFree()` branch and before `captureBuffer`: if the action is `light` or `heavy`, the phase is `'windup'` and `intent.roll` is set, call `this.start('roll', intent, now, events)`. On success, clear `this.buffered` and skip `advance` this tick.
- [ ] **Step 4: Run** `npm test`. Expected: all pass.
- [ ] **Step 5: Commit** `feat: roll cancels an attack windup`.

---

### Task 2: World state for regions, chests, elites

**Files:**
- Modify: `src/core/world.ts`, `src/core/save/serialize.ts`, `src/core/enemies.ts` (only the `elite?: true` field on `EnemyDef`)
- Test: `tests/core/world.test.ts`, `tests/core/save.test.ts`

**Interfaces:**
- Produces, on `WorldState`:
  - `mapRegions: string[]`
  - `openedChests: string[]`
  - `defeatedElites: string[]`
- Produces these functions:
  - `pickFragment(w: WorldState, regionId: string): WorldState`: idempotent; adds the id to `mapRegions`.
  - `openChest(w: WorldState, chestId: string, loot: { item: ItemId; count: number }[]): WorldState`: idempotent. It adds the loot through `addItem` and pushes the id to `openedChests`. A second call returns `w` unchanged.
  - `killEnemy(...)` also appends `enemyId` to `defeatedElites` when `ENEMIES[kind].elite`.
- Produces on `EnemyDef`: `elite?: true`.

- [ ] **Step 1: Write the failing tests:**
  - `newWorld has empty mapRegions, openedChests, defeatedElites`;
  - `pickFragment is idempotent`;
  - `openChest adds loot once` (fireFlask ×3, ember ×2; a second call gives no extra items);
  - `defeatedElites survive restAt and playerDied`;
  - in `save.test.ts`: `migrate fills the v1.1 fields on an old save` (delete the three keys from a `newWorld` copy, then `migrate`: all three are `[]` and `migrated === true`).
  - The `killEnemy` elite test waits for Task 5, which defines the elite kinds. In this task, test that `killEnemy` with a non-elite kind leaves `defeatedElites` empty.
- [ ] **Step 2: Run** `npx vitest run tests/core/world.test.ts tests/core/save.test.ts`. Expected: FAIL (`pickFragment` not exported, fields undefined).
- [ ] **Step 3: Implement.**
  - Add the fields to the interface and to `newWorld`.
  - Add the two functions.
  - Add the elite branch to `killEnemy`.
  - In `migrate`, add `fill('mapRegions', [])`, `fill('openedChests', [])` and `fill('defeatedElites', [])`.
- [ ] **Step 4: Run** `npm test` and `npm run typecheck`. Expected: all pass, no type errors.
- [ ] **Step 5: Commit** `feat: world state for map regions, chests and elites`.

---

### Task 3: Map model — huts, palisade, regions, fragments, chests, routes, groups

**Files:**
- Modify: `src/core/map.ts`, `src/game/world/ForestView.ts` (the blocked check only)
- Test: `tests/core/map.test.ts`

**Interfaces:**
- Produces:
  - Legend additions: `'H'` (hut wall, blocks), `'P'` (palisade, blocks).
  - `isBlocked(map: MapData, t: Vec2, gateClosed: boolean): boolean`. It returns true for `#`, `~`, `H`, `P`, out of bounds, and `G` when `gateClosed`. `ForestView`'s blocked function delegates to it.
  - `MapData.regions: { id: 'south' | 'river' | 'east'; nameKey: string; rects: Rect[] }[]`
  - `MapData.fragments: { regionId: string; tile: Vec2 }[]`
  - `MapData.chests: { id: string; tile: Vec2; loot: { item: ItemId; count: number }[] }[]`
  - `MapData.enemies[i].route?: Vec2[]` (tile coords; `tile` equals `route[0]`) and `MapData.enemies[i].group?: string`
  - `regionOf(map: MapData, t: Vec2): string | null`

- [ ] **Step 1: Write the failing tests:**
  - `isBlocked treats H and P as walls and G only when closed`. Use a tiny inline `MapData`.
  - `regionOf returns the region whose rect contains the tile`.
- [ ] **Step 2: Run** `npx vitest run tests/core/map.test.ts`. Expected: FAIL (not exported).
- [ ] **Step 3: Implement.**
  - Add the types and `isBlocked`, and use `isBlocked` in `ForestView`.
  - Give `FOREST` three regions covering the existing layout:
    - `south`: y 51–79;
    - `river`: y 14–50, x 0–40;
    - `east`: everything else, including the gate path and arena.
  - Fill `fragments`, `chests` and routes as empty arrays for now; Task 6 fills them.
  - Keep the current enemy list.
- [ ] **Step 4: Run** `npm test`. Expected: all pass. The existing reachability tests still pass.
- [ ] **Step 5: Commit** `feat: map model for regions, huts, chests and patrol routes`.

---

### Task 4: Patrols and group alerts in the enemy brain

**Files:**
- Modify: `src/core/enemyBrain.ts`
- Create: `src/core/groups.ts`
- Test: `tests/core/enemyBrain.test.ts`, `tests/core/groups.test.ts`

**Interfaces:**
- Produces:
  - `new EnemyBrain(def, home, rng, route?: Vec2[])`. `route` is in world coords; when given, `home` must equal `route[0]`.
  - `EnemyBrain.anchor(): Vec2`: the current waypoint for a patrol, `home` otherwise. Leash distance and the `return` target use `anchor()`.
  - `EnemyBrain.alert(): void`: `idle` or `return` → `chase`. Other states are unchanged.
  - `PATROL_SPEED_MULT = 0.5`: patrol walking speed.
  - `groups.ts`:
    - `interface GroupMember { group?: string; engaged: boolean; dead: boolean; diedNow: boolean }`
    - `membersToAlert(ms: GroupMember[]): number[]`: indices of living, non-engaged members whose group has a member that is `engaged` or `diedNow`.

- [ ] **Step 1: Write the failing tests:**
  - `idle patrol walks toward the next waypoint at half speed and loops` (2-point route; step until it reaches point 1, then heads back to point 0; `speedMult === 0.5`);
  - `patrol that loses the hero resumes from its current waypoint` (chase while heading to wp1, remove the player beyond the leash: the `return` target equals wp1, then idle patrol continues);
  - `alert() wakes an idle enemy and ignores a dead one`;
  - `membersToAlert` cases:
    - one engaged → the others in its group;
    - different groups untouched;
    - `diedNow` triggers;
    - no group → never.
- [ ] **Step 2: Run** `npx vitest run tests/core/enemyBrain.test.ts tests/core/groups.test.ts`. Expected: FAIL.
- [ ] **Step 3: Implement.**
  - In `idle` with a route: move toward the waypoint and advance the index within `HOME_EPS`.
  - `return` targets `anchor()` and resets HP on arrival, as now.
  - `chase` leashes from `anchor()`.
- [ ] **Step 4: Run** `npm test`. Expected: all pass.
- [ ] **Step 5: Commit** `feat: patrol routes and group alerts for enemies`.

---

### Task 5: Elite enemy kinds, new talismans, projectile fans, summons

**Files:**
- Modify: `src/core/enemies.ts`, `src/core/items.ts`, `src/core/balance.ts`, `src/core/i18n.ts`, `src/core/geometry.ts`
- Test: `tests/core/enemies.test.ts` (create it if missing), `tests/core/geometry.test.ts`, `tests/core/world.test.ts`

**Interfaces:**
- Produces:
  - `EnemyKind` gains `'alphaHound' | 'lanternWidow'`.
  - `EnemyAttackDef.projectile` gains `count?: number; spreadDeg?: number`.
  - `EnemyAttackDef.summon?: { kind: EnemyKind; count: number; lifeMs: number; maxAlive: number }`.
  - `TalismanId` gains `'alphaFang' | 'widowVeil'`.
  - `fanAngles(base: number, count: number, spreadDeg: number): number[]` in `geometry.ts`: evenly spread, centred on `base`, in radians.
- Values from the spec:
  - **`alphaHound`:**
    - stats: hp 420, poise 60, speed 200, radius 24, aggro 280, leash 700, shards 600, cooldown 700, stagger 900, `elite: true`;
    - drops: `alphaFang` at chance 1;
    - `lunge`: windup 500, active 220, recovery 700, dmg 36, poise 30, `arc(55, 90)`, lunge 160, range 70–220, weight 3, parryable;
    - `swipe`: windup 600, active 150, recovery 650, dmg 32, poise 35, `arc(80, 160)`, range 0–85, weight 2, parryable;
    - `howl`: windup 900, active 100, recovery 900, dmg 0, poise 0, `circle(1)`, not parryable, range 0–400, weight 1, summon `{ kind: 'hound', count: 2, lifeMs: 6000, maxAlive: 2 }`.
  - **`lanternWidow`:**
    - stats: hp 380, poise 40, speed 85, radius 20, aggro 320, leash 600, shards 600, cooldown 900, stagger 800, keepDistance [150, 280], `elite: true`;
    - drops: `widowVeil` at chance 1;
    - `emberFan`: windup 900, active 100, recovery 700, dmg 30, poise 15, `circle(12)`, not parryable, projectile `{ speed: 230, radius: 12, count: 3, spreadDeg: 20 }`, range 120–340, weight 3;
    - `poleStrike`: windup 600, active 150, recovery 600, dmg 32, poise 30, `arc(80, 120)`, range 0–85, weight 2, parryable;
    - `snuff`: windup 700, active 1200, recovery 700, dmg 34, poise 30, `circle(130)`, not parryable, range 0–130, weight 2.
  - Talismans:
    - `alphaFang: { damageMult: 1.1, maxHpMult: 0.95 }`;
    - `widowVeil: { staminaRegenMult: 1.2, flaskHealMult: 0.9 }`.
  - i18n:

    | Key | RU | EN |
    |---|---|---|
    | `enemy.alphaHound` | Старый Вожак | Old Packleader |
    | `enemy.lanternWidow` | Фонарная Вдова | Lantern Widow |
    | `item.alphaFang.name` | Клык Вожака | Packleader's Fang |
    | `item.widowVeil.name` | Вуаль Вдовы | Widow's Veil |

    Each talisman also gets a one-line desc in both languages, naming its trade-off.

- [ ] **Step 1: Write the failing tests:**
  - `fanAngles(0, 3, 20)` ≈ `[-20°, 0, +20°]` in radians, and `fanAngles(1, 1, 20)` equals `[1]`;
  - `new elite attacks respect windup ≥ 400 and damage 30–45 except the howl`;
  - `killEnemy on an elite records it in defeatedElites` (the Task 2 follow-up);
  - `every TalismanId has balance and i18n entries` (if a similar test already exists, extend it).
- [ ] **Step 2: Run** the three test files. Expected: FAIL.
- [ ] **Step 3: Implement** the type, data and i18n changes above, plus `fanAngles`.
- [ ] **Step 4: Run** `npm test` and `npm run typecheck`. Expected: pass. Fix exhaustive `switch (kind)` errors in `EnemyView` with temporary rigs that reuse the hound and lanternKeeper parts; Task 7 replaces them.
- [ ] **Step 5: Commit** `feat: elite enemy kinds, fan projectiles, summons, new talismans`.

---

### Task 6: Forest layout — settlement, lairs, patrols, groups, fragments

**Files:**
- Modify: `src/core/map.ts` (`buildTiles`, the `FOREST` placements, the fragment spec wording)
- Test: `tests/core/map.test.ts`

**Interfaces:**
- Consumes: Task 3 model; Task 5 kinds.
- Produces: final `FOREST` data. Coordinates are the builder's choice within these rules.
  - **Settlement «Заброшенный хутор»** in the west clearing (enlarge it as needed):
    - a palisade ring of `P` with ≥ 2 gaps;
    - 3 huts of `H`, each at least 2×2;
    - 5–6 enemies, of which ≥ 1 is on a route and the rest are posts;
    - all in group `'farm'`;
    - chest `'farmChest'` at the centre, loot `[{ item: 'fireFlask', count: 3 }, { item: 'ember', count: 2 }]`.
  - **Packleader's den** on the riverbank (west, south of the river): one `alphaHound` in a dead-end pocket.
  - **Widow's hollow** in a dead end of the Lantern grove: one `lanternWidow`.
  - **Groups:** a hound pack of 3–4 near the river in group `'pack'`, and 2–3 thornGuards before the gate in group `'gate'`.
  - **Patrols:** 2–3 routes along existing paths.
  - **Fragments:**
    - `south`: off the path to the farm;
    - `river`: by the bridge;
    - `east`: at the start of the cliff path.
  - Placed enemies total 24–28.

- [ ] **Step 1: Write the failing tests:**
  - `placed enemies number 24–28, exactly one boss, exactly one of each elite`;
  - `every walkable tile belongs to exactly one region`;
  - `patrol routes: consecutive waypoints share a row or column and every tile between is walkable`;
  - `fragments: one per region, on plain ground, reachable`;
  - `farm: chest reachable, palisade has ≥2 openings, 5–6 enemies in group farm`.
  - Extend the existing reachability test to include chests and fragments.
- [ ] **Step 2: Run** `npx vitest run tests/core/map.test.ts`. Expected: FAIL.
- [ ] **Step 3: Implement** the layout and placements. Also correct item 3 of the spec's "Решения" section: fragments are a `MapData.fragments` list stored in `WorldState.mapRegions`, not inventory items.
- [ ] **Step 4: Run** `npm test`. Expected: all pass.
- [ ] **Step 5: Commit** `feat: forest layout with farm settlement, lairs, patrols and groups`.

---

### Task 7: Game layer for enemies — routes, groups, fans, summons, elites, named-foe bar, elite art

**Files:**
- Modify:
  - `src/game/scenes/GameScene.ts` (spawn, update loop, strike resolution)
  - `src/game/entities/EnemyView.ts` (rigs for `alphaHound` and `lanternWidow`, plus a `summoned` flag)
  - `src/game/art/paper.ts` (textures `e_alpha_body`, `e_alpha_head`, `e_widow_body`, `e_widow_pole`)
  - `src/game/scenes/HudScene.ts` (named-foe bar)
- Create: `src/core/summon.ts`
- Test: `tests/core/summon.test.ts`

**Interfaces:**
- Consumes:
  - `EnemyBrain(…, route)`, `alert()`, `membersToAlert` (Task 4);
  - `fanAngles` and the `summon` field (Task 5);
  - `defeatedElites` (Task 2).
- Produces:
  - `canSummon(alive: number, s: { count: number; maxAlive: number }): number`: how many to spawn now, `min(count, maxAlive - alive)` floored at 0.
  - `GameScene.namedFoe(): EnemyView | undefined`. During the boss fight it returns the boss. Otherwise it returns the nearest living elite within 600 px whose brain state is not `idle` or `return`. The HUD bar uses it in place of `activeBoss()`.

- [ ] **Step 1: Write the failing test** `canSummon` with `(0, {2,2}) → 2`, `(1, {2,2}) → 1` and `(2, {2,2}) → 0`.
- [ ] **Step 2: Run** `npx vitest run tests/core/summon.test.ts`. Expected: FAIL.
- [ ] **Step 3: Implement** `canSummon`, then the game wiring:
  - `spawnEnemies` passes routes (tile→world via `tileCenter`) and skips ids in `defeatedElites`;
  - each frame, build `GroupMember[]` and call `alert()` on `membersToAlert` results (`engaged` = state not `idle`/`return`/`dead`; `diedNow` = died this frame);
  - a projectile strike with `count > 1` spawns one orb per `fanAngles`;
  - a summon strike spawns hounds at the elite's position offset by ±40 px, `summoned = true`, with an expiry at `time + lifeMs`; they are excluded from saves, shards and kill tracking, and removed on expiry, death or respawn;
  - the HUD uses `namedFoe()`;
  - rigs: `alphaHound` is a hound rig with the new larger grey textures; `lanternWidow` is a tall veiled body plus a pole arm with a lantern.
- [ ] **Step 4: Verify** with `npm test` and `npm run typecheck` (expected: pass). Then in the dev server (`preview_start` "ash-and-thorn"):
  - teleport next to each elite: the bar appears with its name; the Widow fires 3 orbs; the howl brings 2 hounds that vanish after 6 s;
  - hit one farm enemy: its idle groupmates switch to chase;
  - a patrol visibly walks its route.
- [ ] **Step 5: Commit** `feat: patrols, group alerts, elites and named-foe bar in game`.

---

### Task 8: Settlement and pickups in the game — huts, palisade, chest, fragments

**Files:**
- Modify:
  - `src/game/world/ForestView.ts` (draw `H` as hut sprites, `P` as palisade stakes)
  - `src/game/art/environment.ts` (textures `hut`, `palisade`, `chest_closed`, `chest_open`, `map_fragment`)
  - `src/game/scenes/GameScene.ts` (interactables `chest` and `fragment`, prompts, toasts)
  - `src/core/i18n.ts`

**Interfaces:**
- Consumes: `openChest`, `pickFragment` (Task 2); `MapData.chests`/`fragments`; `regions[].nameKey` (Task 3).
- Produces:
  - i18n:

    | Key | RU | EN |
    |---|---|---|
    | `prompt.open` | Открыть | Open |
    | `prompt.fragment` | Подобрать фрагмент карты | Take map fragment |
    | `toast.fragment` | Фрагмент карты: {region} | Map fragment: {region} |
    | `region.south` | Южная поляна | Southern Glade |
    | `region.river` | Речная низина и Фонарная роща | River Hollow & Lantern Grove |
    | `region.east` | Восточные скалы и Терновые ворота | Eastern Cliffs & Thorn Gate |

  - GameScene event `'mapUnlocked'`, emitted when `mapRegions` goes from empty to non-empty.

- [ ] **Step 1: Write the failing test** in `tests/core/i18n.test.ts` (or the existing key-parity test): the new keys exist in both languages.
- [ ] **Step 2: Run** it. Expected: FAIL.
- [ ] **Step 3: Implement** the textures, drawing, interactables and keys.
  - An opened chest shows `chest_open` and offers no prompt.
  - A picked fragment is hidden.
  - Both persist through `setWorld`.
- [ ] **Step 4: Verify** with `npm test` (expected: pass). Then in the browser:
  - open the chest: inventory gains fireFlask +3 and ember +2;
  - reload: the chest stays open;
  - pick a fragment: the toast shows the region name.
- [ ] **Step 5: Commit** `feat: farm huts, palisade, chest and map fragments`.

---

### Task 9: Death marker — light pillar, edge arrow, safe point on every action

**Files:**
- Create: `src/core/marker.ts`
- Modify:
  - `src/game/scenes/GameScene.ts` (`trackSafePos` condition; a pillar sprite with the shard pile)
  - `src/game/scenes/HudScene.ts` (edge arrow plus distance text)
  - `src/game/art/paper.ts` (texture `fx_pillar`)
- Test: `tests/core/marker.test.ts`

**Interfaces:**
- Produces:
  - `edgeMarker(view: { x: number; y: number; w: number; h: number }, target: Vec2, margin: number): { x: number; y: number; angle: number } | null`. It returns null when the target is inside the view inset by `margin`. Otherwise it returns the point where the segment from the view centre to the target crosses the inset rect, plus `angle = atan2(target - centre)`.
  - `metersTo(a: Vec2, b: Vec2): number` = `Math.round(dist / TILE)`.

- [ ] **Step 1: Write the failing tests:**
  - target inside → null;
  - target to the right → `x === view.x + w - margin`, y on the centre line, angle 0;
  - diagonal target → the point lies on the inset rect border;
  - target exactly at the centre → null, and no NaN anywhere;
  - `metersTo` 640 px → 10.
- [ ] **Step 2: Run** `npx vitest run tests/core/marker.test.ts`. Expected: FAIL.
- [ ] **Step 3: Implement** `marker.ts`, then the wiring:
  - `trackSafePos` runs for every action except `dead` and `stagger`;
  - the pillar is tall, semi-transparent and pulsing, at depth above trees, placed at `droppedShards.pos` and hidden when null;
  - the HUD arrow uses `edgeMarker(cam.worldView, pos, 28 * scale)` and is converted to screen coords; it shows `{n} м` / `{n} m` (i18n `hud.meters`).
- [ ] **Step 4: Verify** with `npm test` (expected: pass). Then in the browser:
  - gain shards, die mid-roll near a shambler;
  - the pillar stands at `droppedShards.pos`;
  - after respawn the arrow points toward it, and the distance falls as you walk there;
  - picking the shards up removes the pillar and the arrow.
- [ ] **Step 5: Commit** `feat: death marker pillar and edge arrow`.

---

### Task 10: World map screen

**Files:**
- Create: `src/game/scenes/MapScene.ts`, `src/core/mapView.ts`
- Modify:
  - `src/main.ts` or the game config (register the scene)
  - `src/game/input/keyboard.ts` (M key → `onMap`)
  - `src/game/scenes/GameScene.ts` (open and close the map)
  - `src/game/scenes/HudScene.ts` (map button, visible when `mapRegions.length > 0`)
  - `src/core/i18n.ts` (`map.title` = Карта леса / Forest map; `map.hint` = закрыть: M / Esc · close: M / Esc)
- Test: `tests/core/mapView.test.ts`

**Interfaces:**
- Consumes: `regionOf` (Task 3), `mapRegions` (Task 2), `droppedShards`, `litBonfires`.
- Produces:
  - `revealedTiles(map: MapData, regions: string[]): boolean[][]`: true where `regionOf` is in `regions`.
  - `mapMarkers(map: MapData, w: WorldState): { kind: 'bonfire' | 'bonfireLit' | 'player' | 'shards'; tile: Vec2 }[]`. It includes only markers in revealed tiles, except `player` and `shards`, which always show. It never includes enemies or items.
  - MapScene is launched with `{ world, pos }`. The game is not paused (like the inventory). M, Esc or a tap closes it.

- [ ] **Step 1: Write the failing tests:**
  - `revealedTiles` with `['south']` is true only for south tiles;
  - `mapMarkers` hides an unlit bonfire in an unrevealed region, always includes the player, includes shards when dropped, and never contains enemy kinds.
- [ ] **Step 2: Run** `npx vitest run tests/core/mapView.test.ts`. Expected: FAIL.
- [ ] **Step 3: Implement.**
  - MapScene draws revealed tiles onto a paper-coloured panel fitted to the screen. Each tile is a small rect coloured by type (ground, thicket, water, wall/tree, hut, palisade). Unrevealed tiles are covered by a fog colour.
  - Markers are drawn on top, with the title and hint.
  - The HUD map button and the M key both open it.
  - The `openMenu` and inventory guards treat the map like the inventory: one overlay at a time.
- [ ] **Step 4: Verify** with `npm test` (expected: pass). Then in the browser:
  - before any fragment: no button, and M does nothing;
  - after the south fragment: the button appears, and M shows the south area with the player and bonfire markers; other areas are fogged;
  - Esc closes the map;
  - mobile viewport (`resize_window` mobile): the button is tappable and the map fits.
- [ ] **Step 5: Commit** `feat: world map unlocked by fragments`.

---

### Task 11: Docs and full playthrough check

**Files:**
- Modify: `README.md` (controls: M is the map; the roll cancels a swing's windup), `src/game/scenes/TitleScene.ts` if it lists controls

- [ ] **Step 1: Update** the README controls section in Russian.
- [ ] **Step 2: Run** `npm test`, `npm run typecheck` and `npm run build`. Expected: all succeed.
- [ ] **Step 3: Browser smoke test.** New game; walk from the start to the farm; check the group reaction; open the chest; pick the south fragment; open the map; die with shards and follow the arrow back; enter the boss arena through the gate and confirm you are not stuck.
- [ ] **Step 4: Commit** `docs: v1.1 controls and notes`.
