import Phaser from 'phaser';
import { BALANCE } from '../../core/balance';
import { moveCircle } from '../../core/collision';
import { outgoingDamage } from '../../core/combat';
import { fanAngles, hitTest } from '../../core/geometry';
import type { EnemyAttackDef } from '../../core/enemies';
import { membersToAlert, type GroupMember } from '../../core/groups';
import { canSummon } from '../../core/summon';
import { InputCollector } from '../../core/input';
import { t } from '../../core/i18n';
import { combinedMods, equip, useConsumable, type EquipSlot, type InventoryState } from '../../core/inventory';
import type { ConsumableId, ItemId } from '../../core/items';
import { FOREST, TILE, circleInsideArena, inRect, tileAt, tileCenter, tileOf, type MapData, type RegionId } from '../../core/map';
import { PlayerFsm, type HitOutcome, type PlayerAction, type PlayerEvent } from '../../core/playerFsm';
import { AutosaveScheduler, restoreRuntime } from '../../core/save/autosave';
import { Stamina } from '../../core/stamina';
import { damageMult, levelUp, maxStamina, type StatName } from '../../core/stats';
import { upgradeWeapon } from '../../core/upgrade';
import type { Vec2 } from '../../core/types';
import {
  addDrop, killEnemy, lightBonfire, newWorld, openChest, pickFragment, pickUp, playerDied, playerMaxFlasks, playerMaxHp, recoverShards, restAt, unstick, updateSafePos,
  type WorldState,
} from '../../core/world';
import { RES } from '../art/palette';
import { BossFx } from '../entities/BossFx';
import { EnemyView } from '../entities/EnemyView';
import type { InventoryScene } from './InventoryScene';
import { PlayerView } from '../entities/PlayerView';
import { Projectiles, type Projectile } from '../entities/Projectiles';
import { KeyboardInput } from '../input/keyboard';
import { computeLayout, type Layout } from '../layout';
import type { HapticKind, TelegramBridge } from '../telegram';
import { ForestView, isBlockedTile } from '../world/ForestView';
import type { Stores } from './BootScene';

export const PLAYER_RADIUS = 12;
const ACTIVE_RADIUS = 1100;
/** How often the shard drop point follows the player; short so a death mid-roll drops near the body. */
const SAFE_POS_INTERVAL_MS = 200;
/** An awake elite this close shows its name and health in the HUD bar. */
const NAMED_FOE_RANGE = 600;
const SHARD_PICKUP_RADIUS = 30;
const SOFT_LOCK_EXTRA = 40;
/** Half-angle of the soft-lock cone around the input direction (120° total). */
const SOFT_LOCK_HALF = Math.PI / 3;

export type Interactable =
  | { kind: 'pickup'; id: string; item: ItemId; pos: Vec2 }
  | { kind: 'bonfire'; id: string; lit: boolean; pos: Vec2 }
  | { kind: 'chest'; id: string; pos: Vec2 }
  | { kind: 'fragment'; id: RegionId; pos: Vec2 };

const BONFIRE_REACH = 56;
const SLOWMO_MS = 600;
const SLOWMO_FACTOR = 0.3;
const CREDITS_AFTER_MS = 10000;
const LOCAL_SAVE_INTERVAL_MS = 1000;
const CLOUD_SAVE_INTERVAL_MS = 5000;
const GODMODE = import.meta.env.DEV && new URLSearchParams(location.search).get('debug') === 'godmode';

function angleDiff(a: number, b: number): number {
  let d = (a - b) % (2 * Math.PI);
  if (d > Math.PI) d -= 2 * Math.PI;
  if (d < -Math.PI) d += 2 * Math.PI;
  return Math.abs(d);
}

export class GameScene extends Phaser.Scene {
  readonly map: MapData = FOREST;
  world!: WorldState;
  fsm!: PlayerFsm;
  stamina!: Stamina;
  readonly collector = new InputCollector();
  pos: Vec2 = { x: 0, y: 0 };
  view!: PlayerView;
  forest!: ForestView;
  keyboard!: KeyboardInput;
  layout!: Layout;
  enemies: EnemyView[] = [];
  projectiles!: Projectiles;
  /** Enemies killed since the last group check: their groupmates come running. */
  private diedNow = new Set<EnemyView>();
  gateClosed = false;
  usingTouch = false;
  dying = false;
  paused = false;
  private blocked!: (tx: number, ty: number) => boolean;
  private enemyBlocked!: (tx: number, ty: number) => boolean;
  private bossBlocked!: (tx: number, ty: number) => boolean;
  private bonfireFx = new Map<string, Phaser.GameObjects.GameObject[]>();
  private hitstopUntil = 0;
  private attackHits = new Set<string>();
  private lastAction: PlayerAction = 'idle';
  private shardPile?: Phaser.GameObjects.Image;
  private shardPillar?: Phaser.GameObjects.Image;
  private safePosTimer = 0;
  private pickups = new Map<string, Phaser.GameObjects.GameObject[]>();
  /** Chest sprites by id (they stay, opened or not). */
  private chests = new Map<string, Phaser.GameObjects.Image>();
  interactTarget: Interactable | null = null;
  private herbHeal: { perMs: number; leftMs: number } | null = null;
  private herbFx?: Phaser.GameObjects.Particles.ParticleEmitter;
  boss?: EnemyView;
  private bossFx?: BossFx;
  private bossPhase: 1 | 2 = 1;
  private slowmoUntil = 0;
  private creditsAt: number | null = null;
  autosave: AutosaveScheduler | null = null;
  bridge: TelegramBridge | null = null;
  /** The world as it will be after the death in progress (drop placed, back at the bonfire). Saved instead of the live state while dying. */
  private deathWorld: WorldState | null = null;
  private savedTile = '';
  private savedHp = -1;
  private savedFlasks = -1;

  constructor() {
    super('game');
  }

  create(): void {
    // scene events outlive a restart (title → continue): drop handlers from the previous run
    for (const ev of ['openInventory', 'openMenu', 'openMap', 'worldChanged', 'haptic']) this.events.removeAllListeners(ev);
    // an older save may stand inside walls added since: put everything back on open ground
    this.world = unstick((this.registry.get('world') as WorldState | undefined) ?? newWorld(this.map), this.map);
    this.usingTouch = this.sys.game.device.input.touch;
    this.dying = false;
    this.paused = false;
    this.enemies = [];
    this.bonfireFx.clear();
    this.pickups.clear();
    this.gateClosed = false;
    this.creditsAt = null;
    this.slowmoUntil = 0;
    this.hitstopUntil = 0;
    this.deathWorld = null;
    this.bridge = (this.registry.get('bridge') as TelegramBridge | undefined) ?? null;
    this.forest = new ForestView(this, this.map);
    this.updateBlockers();
    this.projectiles = new Projectiles(this, () => this.blocked);
    this.buildBonfires();
    this.buildPlayer();
    this.spawnEnemies();
    this.refreshShardPile();
    this.refreshPickups();
    this.interactTarget = null;
    this.herbHeal = null;

    const cam = this.cameras.main;
    cam.setBounds(0, 0, this.map.width * TILE, this.map.height * TILE);
    cam.startFollow(this.view.root, false, 0.12, 0.12, 0, 30);
    cam.setBackgroundColor('#0f1310');
    this.applyLayout();
    this.scale.on('resize', this.applyLayout, this);
    this.events.once('shutdown', () => this.scale.off('resize', this.applyLayout, this));

    this.keyboard = new KeyboardInput(this, this.collector, {
      onInventory: () => this.events.emit('openInventory'),
      onMenu: () => this.events.emit('openMenu'),
      onMap: () => this.events.emit('openMap'),
      onKeyboardUsed: () => {
        if (this.usingTouch) {
          this.usingTouch = false;
          this.applyLayout();
        }
      },
    });
    const onBlur = () => this.collector.reset();
    this.game.events.on('blur', onBlur);
    this.events.once('shutdown', () => this.game.events.off('blur', onBlur));
    this.setupSaving();
    this.setupTelegram();
    this.events.on('openMenu', () => {
      if (this.dying || this.scene.isActive('menu') || this.scene.isActive('credits')) return;
      if (this.scene.isActive('bonfire') || this.scene.isPaused('bonfire')) return;
      // Esc / ≡ while the bag or the map is open just closes it (each scene handles its own Esc too)
      if (this.scene.isActive('inventory')) {
        (this.scene.get('inventory') as InventoryScene).close();
        return;
      }
      if (this.scene.isActive('worldmap')) {
        this.scene.stop('worldmap');
        return;
      }
      this.scene.launch('menu');
    });
    this.events.on('openInventory', () => {
      if (this.scene.isActive('bonfire') || this.scene.isPaused('bonfire')) return;
      if (this.scene.isActive('worldmap')) this.scene.stop('worldmap');
      if (this.scene.isActive('inventory')) (this.scene.get('inventory') as InventoryScene).close();
      else if (!this.dying) this.scene.launch('inventory', { returnTo: null }); // Phaser reuses the last launch's data when none is given
    });
    this.events.on('openMap', () => {
      if (this.scene.isActive('bonfire') || this.scene.isPaused('bonfire') || this.scene.isActive('menu') || this.scene.isActive('credits')) return;
      if (this.scene.isActive('worldmap')) {
        this.scene.stop('worldmap');
        return;
      }
      if (this.dying || this.world.mapRegions.length === 0) return;
      if (this.scene.isActive('inventory')) (this.scene.get('inventory') as InventoryScene).close();
      this.scene.launch('worldmap');
    });

    this.scene.launch('hud');
  }

  applyLayout(): void {
    this.layout = computeLayout(this.scale.width, this.scale.height, this.usingTouch, this.bridge?.safeArea());
    this.cameras.main.setZoom(this.layout.zoom);
    this.events.emit('layout', this.layout);
  }

  /** Called by touch controls on first touch. */
  setTouchMode(): void {
    // the next key press switches back to keyboard mode
    this.keyboard.setActive(false);
    if (!this.usingTouch) {
      this.usingTouch = true;
      this.applyLayout();
    }
  }

  // ── building ────────────────────────────────────────────────

  private updateBlockers(): void {
    this.blocked = isBlockedTile(this.map, this.gateClosed);
    this.enemyBlocked = this.blocked;
    this.bossBlocked = isBlockedTile(this.map, true);
  }

  private buildPlayer(): void {
    const w = this.world;
    const rt = restoreRuntime(w);
    const inv = w.player.inv;
    const mods = combinedMods(inv);
    const maxHp = playerMaxHp(w);
    this.stamina = new Stamina(maxStamina(w.player.stats));
    this.fsm = new PlayerFsm({
      maxHp,
      stamina: this.stamina,
      weapon: BALANCE.weapons[inv.equipped.weapon],
      armor: BALANCE.armor[inv.equipped.armor],
      mods,
      flasks: rt.flasks,
      flaskHeal: Math.round(maxHp * BALANCE.flask.healFraction * mods.flaskHealMult),
    });
    this.fsm.restore(rt.hp, rt.flasks);
    this.pos = rt.pos;
    this.view = new PlayerView(this, this.fsm, inv);
    this.view.setPosition(this.pos.x, this.pos.y);
  }

  /** Re-derives max hp / stamina / flask heal / equipment after the world changed (level up, equip, death). */
  refreshPlayerStats(): void {
    const w = this.world;
    const inv = w.player.inv;
    const mods = combinedMods(inv);
    const maxHp = playerMaxHp(w);
    this.fsm.maxHp = maxHp;
    this.fsm.hp = Math.min(this.fsm.hp, maxHp);
    this.fsm.flaskHeal = Math.round(maxHp * BALANCE.flask.healFraction * mods.flaskHealMult);
    this.stamina.setMax(maxStamina(w.player.stats));
    this.fsm.weapon = BALANCE.weapons[inv.equipped.weapon];
    this.fsm.armor = BALANCE.armor[inv.equipped.armor];
    this.fsm.mods = mods;
    this.fsm.flasks = Math.min(this.fsm.flasks, playerMaxFlasks(w));
    this.view.refreshEquipment(inv);
  }

  private spawnEnemies(): void {
    for (const e of this.enemies) e.destroy();
    this.enemies = [];
    for (const p of this.map.enemies) {
      if (p.kind === 'thornMatron' && this.world.bossDefeated) continue;
      if (this.world.defeatedElites.includes(p.id)) continue;
      const home = tileCenter(p.tile);
      const route = p.route?.map(tileCenter);
      const v = new EnemyView(this, p.id, p.kind, home, Math.random, this.world.enemyHp[p.id], route);
      v.setPosition(home);
      if (this.world.killedEnemies.includes(p.id)) {
        v.dead = true;
        v.root.setVisible(false);
      }
      this.enemies.push(v);
    }
    this.bossFx?.reset();
    this.boss = this.enemies.find((e) => e.isBoss);
    this.bossFx = this.boss ? new BossFx(this, this.boss) : undefined;
    this.bossPhase = 1;
  }

  private buildBonfires(): void {
    for (const b of this.map.bonfires) {
      const c = tileCenter(b.tile);
      this.add.image(c.x, c.y, 'bonfire').setScale(1 / RES).setOrigin(0.5, 0.8).setDepth(c.y);
      this.setBonfireLit(b.id, this.world.litBonfires.includes(b.id));
    }
  }

  setBonfireLit(id: string, lit: boolean): void {
    const b = this.map.bonfires.find((x) => x.id === id)!;
    const c = tileCenter(b.tile);
    for (const o of this.bonfireFx.get(id) ?? []) o.destroy();
    if (!lit) {
      this.bonfireFx.set(id, []);
      return;
    }
    const glow = this.add.image(c.x, c.y - 6, 'light').setScale(2.4 / RES).setBlendMode(Phaser.BlendModes.ADD).setDepth(c.y + 1);
    const flames = [-7, 0, 7].map((dx, i) => {
      const f = this.add.image(c.x + dx, c.y - 4, 'fx_flame').setScale((i === 1 ? 1.3 : 0.9) / RES).setOrigin(0.5, 0.9).setDepth(c.y + 2);
      this.tweens.add({ targets: f, scaleY: f.scaleY * 1.25, scaleX: f.scaleX * 0.85, duration: 180 + i * 40, yoyo: true, repeat: -1, ease: 'Sine.easeInOut' });
      return f;
    });
    this.tweens.add({ targets: glow, alpha: 0.75, duration: 420, yoyo: true, repeat: -1 });
    const embers = this.add
      .particles(c.x, c.y - 10, 'fx_ember', {
        speedY: { min: -40, max: -20 },
        speedX: { min: -10, max: 10 },
        lifespan: 1200,
        frequency: 220,
        alpha: { start: 1, end: 0 },
        scale: { start: 1 / RES, end: 0.3 / RES },
      })
      .setDepth(c.y + 3);
    this.bonfireFx.set(id, [glow, ...flames, embers]);
  }

  private refreshShardPile(): void {
    this.shardPile?.destroy();
    this.shardPile = undefined;
    this.shardPillar?.destroy();
    this.shardPillar = undefined;
    const d = this.world.droppedShards;
    if (!d) return;
    this.shardPile = this.add.image(d.pos.x, d.pos.y, 'shard_pile').setScale(1 / RES).setOrigin(0.5, 0.9).setDepth(d.pos.y);
    this.tweens.add({ targets: this.shardPile, alpha: 0.55, duration: 700, yoyo: true, repeat: -1 });
    // the pillar stands above everything, trees included, so the spot is seen from afar
    this.shardPillar = this.add.image(d.pos.x, d.pos.y + 4, 'fx_pillar').setScale(1 / RES).setDepth(1e6).setAlpha(0.95);
    this.shardPillar.setBlendMode(Phaser.BlendModes.ADD);
    this.tweens.add({ targets: this.shardPillar, alpha: 0.6, duration: 1100, yoyo: true, repeat: -1, ease: 'Sine.easeInOut' });
  }

  // ── world snapshot ──────────────────────────────────────────

  /** Copies runtime state (position, hp, enemy hp) into the world object. */
  syncWorld(): WorldState {
    const saved = this.fsm.persistable();
    const enemyHp: Record<string, number> = {};
    for (const e of this.enemies) if (!e.dead && !e.summoned && e.brain.hp < e.brain.def.hp) enemyHp[e.id] = Math.round(e.brain.hp);
    this.world = {
      ...this.world,
      player: { ...this.world.player, pos: { ...this.pos }, hp: Math.max(0, Math.round(saved.hp)), flasks: saved.flasks },
      enemyHp,
    };
    return this.world;
  }

  setWorld(w: WorldState): void {
    this.world = w;
    this.events.emit('worldChanged');
  }

  // ── main loop ───────────────────────────────────────────────

  update(time: number, delta: number): void {
    let dt = Math.min(delta, 50);
    if (time < this.slowmoUntil) dt *= SLOWMO_FACTOR;
    this.keyboard.update();
    if (this.creditsAt !== null && time >= this.creditsAt && !this.paused) this.showCredits();
    if (this.paused) {
      this.collector.poll(time);
      // bonfire level-ups and upgrades happen while paused: keep saving them
      this.autosave?.tick();
      return;
    }
    if (time < this.hitstopUntil) return;

    const intent = this.collector.poll(time);
    if (this.dying) {
      intent.light = intent.heavy = intent.roll = intent.flask = intent.item = intent.parry = intent.interact = false;
    }
    if (intent.item && !this.quickUsable()) intent.item = false;
    if (GODMODE && this.fsm.action !== 'dead') this.fsm.hp = this.fsm.maxHp;
    const events = this.fsm.update(dt, time, intent);
    this.onActionChanged(intent.move);
    this.handlePlayerEvents(events);
    this.movePlayer(dt);
    this.updateEnemies(dt, time);
    this.updateBoss();
    this.resolvePlayerAttack(time);
    this.projectiles.update(dt, {
      hitPlayer: (p) => this.projectileHitsPlayer(p, time),
      hitEnemy: (p) => this.projectileHitsEnemy(p, time),
    });
    this.checkShardPile();
    this.updateInteractTarget();
    this.tickHerb(dt);
    this.trackSafePos(dt);
    this.world.playTimeMs += dt;
    this.trackSaveTriggers();

    this.view.setPosition(this.pos.x, this.pos.y);
    this.view.sync(dt);
    this.forest.fadeTreesNear(this.pos.x, this.pos.y);
  }

  private onActionChanged(move: Vec2): void {
    const a = this.fsm.action;
    if (a === this.lastAction) return;
    if (a === 'light' || a === 'heavy') {
      this.attackHits.clear();
      const target = this.softLockTarget(move);
      if (target) this.fsm.setFacing(Math.atan2(target.pos.y - this.pos.y, target.pos.x - this.pos.x));
    }
    this.lastAction = a;
  }

  private softLockTarget(move: Vec2): EnemyView | null {
    const atk = this.fsm.currentAttack();
    if (!atk) return null;
    const moving = Math.hypot(move.x, move.y) > 0.2;
    const dir = moving ? Math.atan2(move.y, move.x) : this.fsm.facing;
    let best: EnemyView | null = null;
    let bestScore = Infinity;
    for (const e of this.enemies) {
      if (e.dead) continue;
      const d = Math.hypot(e.pos.x - this.pos.x, e.pos.y - this.pos.y);
      if (d > atk.range + SOFT_LOCK_EXTRA + e.radius) continue;
      const ang = Math.atan2(e.pos.y - this.pos.y, e.pos.x - this.pos.x);
      const off = angleDiff(ang, dir);
      if (moving && off > SOFT_LOCK_HALF) continue;
      const score = d + off * 40;
      if (score < bestScore) {
        bestScore = score;
        best = e;
      }
    }
    return best;
  }

  protected handlePlayerEvents(events: PlayerEvent[]): void {
    for (const e of events) {
      if (e.type === 'attackActive') this.slashFx();
      if (e.type === 'died') this.onPlayerDied();
      if (e.type === 'healed') this.events.emit('healed', e.amount);
      if (e.type === 'useItem') this.useQuickItem();
      if (e.type === 'interact') this.interact();
    }
  }

  private movePlayer(dt: number): void {
    const v = this.fsm.velocity;
    if (v.x === 0 && v.y === 0) return;
    const thicket = tileAt(this.map, tileOf(this.pos)) === ',' ? 0.6 : 1;
    const d = { x: (v.x * dt * thicket) / 1000, y: (v.y * dt * thicket) / 1000 };
    this.pos = moveCircle(this.pos, d, PLAYER_RADIUS, this.blocked);
  }

  // ── enemies ─────────────────────────────────────────────────

  private updateEnemies(dt: number, time: number): void {
    const target = this.fsm.action === 'dead' || this.dying ? null : this.pos;
    this.expireSummons(time);
    this.alertGroups();
    for (const e of this.enemies) {
      if (e.dead) continue;
      const far = Math.hypot(e.pos.x - this.pos.x, e.pos.y - this.pos.y) > ACTIVE_RADIUS;
      if (far && e.brain.state === 'idle') continue;
      const cmd = e.think(dt, target);
      const def = e.brain.def;
      if (cmd.move.x !== 0 || cmd.move.y !== 0) {
        const sp = (def.speed * cmd.speedMult * dt) / 1000;
        const blocked = e.isBoss ? this.bossBlocked : this.enemyBlocked;
        let np = moveCircle(e.pos, { x: cmd.move.x * sp, y: cmd.move.y * sp }, e.radius, blocked);
        // keep bodies apart from the player
        const dx = np.x - this.pos.x;
        const dy = np.y - this.pos.y;
        const d = Math.hypot(dx, dy);
        const min = e.radius + PLAYER_RADIUS;
        if (d < min && d > 0.001 && this.fsm.action !== 'roll') {
          np = moveCircle(np, { x: (dx / d) * (min - d), y: (dy / d) * (min - d) }, e.radius, blocked);
        }
        e.setPosition(np);
      } else {
        e.setPosition(e.pos);
      }
      this.resolveEnemyStrike(e, cmd.strike !== null, time);
      e.sync(dt, time, cmd);
    }
  }

  private resolveEnemyStrike(e: EnemyView, strikeTick: boolean, time: number): void {
    const a = e.brain.currentAttack;
    if (!a || e.brain.state !== 'active' || e.attackHitDone || this.dying) return;
    if (a.summon) {
      if (!strikeTick) return;
      e.attackHitDone = true;
      this.summonHelpers(e, a.summon, time);
      return;
    }
    if (a.projectile) {
      if (!strikeTick) return;
      e.attackHitDone = true;
      const pr = a.projectile;
      const aim = Math.atan2(this.pos.y - e.pos.y, this.pos.x - e.pos.x);
      for (const ang of fanAngles(aim, pr.count ?? 1, pr.spreadDeg ?? 0)) {
        this.projectiles.spawn({
          texture: 'proj_orb', x: e.pos.x + Math.cos(ang) * 20, y: e.pos.y, z: 30,
          vx: Math.cos(ang) * pr.speed, vy: Math.sin(ang) * pr.speed,
          radius: pr.radius, damage: a.damage, poise: a.poise, owner: 'enemy', lifeMs: 2500,
        });
      }
      return;
    }
    if (strikeTick) this.events.emit('enemyStrike', e, a);
    let shape = a.shape;
    // the thorn line grows outward during its active phase: only the grown part hurts
    if (e === this.boss && shape.kind === 'line' && this.bossFx) shape = { ...shape, length: shape.length * this.bossFx.lineProgress() };
    if (!hitTest(shape, e.pos, e.brain.facing, this.pos, PLAYER_RADIUS)) return;
    const out = this.fsm.receiveHit(
      { damage: a.damage, poise: a.poise, from: { x: e.pos.x - this.pos.x, y: e.pos.y - this.pos.y }, parryable: a.parryable },
      time,
    );
    if (out === 'ignored') return;
    e.attackHitDone = true;
    this.onPlayerHit(out, time, e);
  }

  private projectileHitsPlayer(p: Projectile, time: number): boolean {
    if (this.dying) return false;
    if (Math.hypot(p.x - this.pos.x, p.y - this.pos.y) > p.radius + PLAYER_RADIUS) return false;
    const out = this.fsm.receiveHit(
      { damage: p.damage, poise: p.poise, from: { x: p.x - this.pos.x, y: p.y - this.pos.y }, parryable: false },
      time,
    );
    if (out === 'ignored') return false;
    this.burst(p.x, p.y - p.z, 'fx_ember', 10);
    this.onPlayerHit(out, time);
    return true;
  }

  /** Player projectiles (knives) — fire flasks resolve on landing instead. */
  private projectileHitsEnemy(p: Projectile, time: number): boolean {
    for (const e of this.enemies) {
      if (e.dead) continue;
      if (Math.hypot(p.x - e.pos.x, p.y - e.pos.y) > p.radius + e.radius) continue;
      this.damageEnemy(e, p.damage, p.poise, time, false);
      return true;
    }
    return false;
  }

  private onPlayerHit(out: HitOutcome, time: number, from?: EnemyView): void {
    const cam = this.cameras.main;
    switch (out) {
      case 'parried':
        if (from) from.brain.parried();
        this.burst(this.pos.x + Math.cos(this.fsm.facing) * 16, this.pos.y - 26, 'fx_spark', 14);
        this.hitstop(time, 120);
        this.events.emit('haptic', 'light');
        break;
      case 'blocked':
        this.burst(this.pos.x + Math.cos(this.fsm.facing) * 14, this.pos.y - 26, 'fx_spark', 6);
        cam.shake(80, 0.002);
        break;
      case 'guardBroken':
        this.burst(this.pos.x, this.pos.y - 26, 'fx_spark', 10);
        cam.shake(160, 0.005);
        this.view.flash(0xff8a7a);
        this.events.emit('haptic', 'heavy');
        break;
      case 'hurt':
      case 'killed':
        this.view.flash(0xff6a5a);
        this.burst(this.pos.x, this.pos.y - 24, 'fx_blood', 10);
        cam.shake(140, 0.005);
        this.hitstop(time, 70);
        this.events.emit('haptic', 'heavy');
        break;
      default:
        break;
    }
  }

  private resolvePlayerAttack(time: number): void {
    const atk = this.fsm.currentAttack();
    if (!atk || this.fsm.phase !== 'active') return;
    const shape = { kind: 'arc', range: atk.range, arcDeg: atk.arcDeg } as const;
    const inv = this.world.player.inv;
    const base = outgoingDamage(
      atk.damage,
      inv.weapons[inv.equipped.weapon] ?? 0,
      damageMult(this.world.player.stats),
      this.fsm.mods,
    );
    for (const e of this.enemies) {
      if (e.dead || this.attackHits.has(e.id)) continue;
      if (!hitTest(shape, this.pos, this.fsm.facing, e.pos, e.radius)) continue;
      this.attackHits.add(e.id);
      this.damageEnemy(e, base, atk.poise, time, this.fsm.action === 'heavy');
    }
  }

  damageEnemy(e: EnemyView, raw: number, poise: number, time: number, heavy: boolean): void {
    // a knife or fire flask landing after the player fell must not change a world the death already decided
    if (this.dying) return;
    let dmg = raw;
    const def = e.brain.def;
    const toPlayer = Math.atan2(this.pos.y - e.pos.y, this.pos.x - e.pos.x);
    const guarding = def.frontalBlock && ['idle', 'chase', 'return', 'recovery'].includes(e.brain.state);
    if (guarding && angleDiff(e.brain.facing, toPlayer) < 1.0) {
      dmg *= 1 - (def.frontalBlock ?? 0);
      this.burst(e.pos.x + Math.cos(e.brain.facing) * 14, e.pos.y - 24, 'fx_spark', 6);
    }
    const res = e.brain.takeDamage(Math.round(dmg), poise);
    e.hurt(time);
    this.burst(e.pos.x, e.pos.y - 22, 'fx_blood', heavy ? 12 : 7);
    this.hitstop(time, heavy ? 90 : 55);
    if (res === 'died') this.onEnemyKilled(e);
  }

  private onEnemyKilled(e: EnemyView): void {
    e.die();
    if (e.summoned) {
      this.diedNow.add(e);
      return;
    }
    this.diedNow.add(e);
    const before = this.world.player.shards;
    const r = killEnemy(this.syncWorld(), e.id, e.kind, Math.random);
    let w = r.world;
    r.drops.forEach((item) => {
      w = addDrop(w, e.id, item, { ...e.pos });
    });
    this.setWorld(w);
    this.events.emit('shardsGained', w.player.shards - before);
    const heal = this.fsm.mods.healOnKillFraction;
    if (heal > 0 && this.fsm.action !== 'dead') this.fsm.hp = Math.min(this.fsm.maxHp, this.fsm.hp + Math.round(this.fsm.maxHp * heal));
    if (r.drops.length) this.refreshPickups();
    if (e.isBoss) this.onBossDefeated();
  }


  // ── pickups & interaction ───────────────────────────────────

  private refreshPickups(): void {
    for (const objs of this.pickups.values()) for (const o of objs) o.destroy();
    this.pickups.clear();
    for (const it of this.map.items) {
      if (this.world.pickedItems.includes(it.id)) continue;
      const c = tileCenter(it.tile);
      const corpse = this.add.image(c.x, c.y, 'corpse').setScale(1 / RES).setDepth(c.y - 2);
      this.pickups.set(it.id, [corpse, this.glint(c.x - 4, c.y - 6)]);
    }
    for (const d of this.world.extraDrops) this.pickups.set(d.id, [this.glint(d.pos.x, d.pos.y)]);
    for (const f of this.map.fragments) {
      if (this.world.mapRegions.includes(f.regionId)) continue;
      const c = tileCenter(f.tile);
      const img = this.add.image(c.x, c.y, 'map_fragment').setScale(1 / RES).setDepth(c.y - 2);
      this.pickups.set(`fragment_${f.regionId}`, [img, this.glint(c.x, c.y - 6)]);
    }
    for (const ch of this.map.chests) {
      const c = tileCenter(ch.tile);
      const key = this.world.openedChests.includes(ch.id) ? 'chest_open' : 'chest_closed';
      const img = this.chests.get(ch.id) ?? this.add.image(c.x, c.y, key).setScale(1 / RES).setDepth(c.y);
      img.setTexture(key);
      this.chests.set(ch.id, img);
    }
  }

  private glint(x: number, y: number): Phaser.GameObjects.Image {
    const g = this.add.image(x, y, 'item_glint').setScale(1 / RES).setDepth(y + 1).setBlendMode(Phaser.BlendModes.ADD);
    this.tweens.add({ targets: g, alpha: 0.35, scale: 0.75 / RES, duration: 650, yoyo: true, repeat: -1, ease: 'Sine.easeInOut' });
    return g;
  }

  /** Everything the player could interact with right now, nearest first. */
  private findInteractable(): Interactable | null {
    if (this.dying || this.paused) return null;
    let best: Interactable | null = null;
    let bestD = Infinity;
    const consider = (cand: Interactable, reach: number) => {
      const d = Math.hypot(cand.pos.x - this.pos.x, cand.pos.y - this.pos.y);
      if (d <= reach && d < bestD) {
        best = cand;
        bestD = d;
      }
    };
    for (const it of this.map.items) {
      if (this.world.pickedItems.includes(it.id)) continue;
      consider({ kind: 'pickup', id: it.id, item: it.item, pos: tileCenter(it.tile) }, BALANCE.interactRadius);
    }
    for (const d of this.world.extraDrops) consider({ kind: 'pickup', id: d.id, item: d.item, pos: d.pos }, BALANCE.interactRadius);
    for (const b of this.map.bonfires) {
      consider({ kind: 'bonfire', id: b.id, lit: this.world.litBonfires.includes(b.id), pos: tileCenter(b.tile) }, BONFIRE_REACH);
    }
    for (const ch of this.map.chests) {
      if (!this.world.openedChests.includes(ch.id)) consider({ kind: 'chest', id: ch.id, pos: tileCenter(ch.tile) }, BALANCE.interactRadius);
    }
    for (const f of this.map.fragments) {
      if (!this.world.mapRegions.includes(f.regionId)) consider({ kind: 'fragment', id: f.regionId, pos: tileCenter(f.tile) }, BALANCE.interactRadius);
    }
    return best;
  }

  private updateInteractTarget(): void {
    const next = this.findInteractable();
    const key = (i: Interactable | null) => (i ? `${i.kind}:${i.id}:${i.kind === 'bonfire' ? i.lit : ''}` : '');
    if (key(next) === key(this.interactTarget)) return;
    this.interactTarget = next;
    this.events.emit('interactAvailable', next !== null);
    this.events.emit('prompt', next ? this.promptText(next) : null);
  }

  private promptText(i: Interactable): string {
    if (i.kind === 'pickup') return t('prompt.pickup');
    if (i.kind === 'chest') return t('prompt.open');
    if (i.kind === 'fragment') return t('prompt.fragment');
    return i.lit ? t('prompt.rest') : t('prompt.light');
  }

  private interact(): void {
    const target = this.interactTarget;
    if (!target) return;
    if (target.kind === 'pickup') {
      const before = this.world;
      this.setWorld(pickUp(this.world, target.id, this.map));
      if (this.world === before) return;
      const placed = this.map.items.find((i) => i.id === target.id);
      const count = placed?.count ?? 1;
      const name = t(`item.${target.item}.name`) + (count > 1 ? ` ${t('inv.count', { n: count })}` : '');
      this.events.emit('toast', t('pickup.got', { item: name }));
      this.refreshPickups();
      if (target.item === 'thornSickle' && this.creditsAt !== null) this.creditsAt = this.time.now + 1500;
    } else if (target.kind === 'chest') {
      const ch = this.map.chests.find((c) => c.id === target.id)!;
      this.setWorld(openChest(this.world, ch.id, ch.loot));
      const names = ch.loot.map((l) => t(`item.${l.item}.name`) + (l.count > 1 ? ` ${t('inv.count', { n: l.count })}` : ''));
      this.events.emit('toast', t('pickup.got', { item: names.join(', ') }));
      this.events.emit('haptic', 'success');
      this.refreshPickups();
    } else if (target.kind === 'fragment') {
      const first = this.world.mapRegions.length === 0;
      this.setWorld(pickFragment(this.world, target.id));
      const region = this.map.regions.find((r) => r.id === target.id)!;
      this.events.emit('toast', t('toast.fragment', { region: t(region.nameKey) }));
      this.events.emit('haptic', 'success');
      this.refreshPickups();
      if (first) this.events.emit('mapUnlocked');
    } else if (!target.lit) {
      this.setWorld(lightBonfire(this.world, target.id, this.map));
      this.setBonfireLit(target.id, true);
      this.events.emit('banner', t('bonfire.lit'));
      this.events.emit('haptic', 'success');
    } else {
      this.restAtBonfire(target.id);
    }
  }

  /** Resting happens when the bonfire menu opens (and only then). */
  restAtBonfire(id: string): void {
    this.syncWorld();
    this.setWorld(restAt(this.world, id, this.map));
    this.refreshPlayerStats();
    this.fsm.restore(this.world.player.hp, this.world.player.flasks);
    this.stamina.value = this.stamina.max;
    this.stopHerb();
    this.projectiles.clear();
    this.reviveEnemies();
    this.collector.reset();
    this.paused = true;
    this.interactTarget = null;
    this.events.emit('interactAvailable', false);
    this.events.emit('prompt', null);
    this.events.emit('rested', id);
    this.scene.stop('worldmap');
    this.scene.launch('bonfire', { bonfireId: id });
  }

  /** Called by BonfireScene when the player leaves the bonfire. */
  leaveBonfire(): void {
    this.collector.reset();
    this.paused = false;
  }

  // ── progression (bonfire menu / inventory) ──────────────────

  tryLevelUp(stat: StatName): boolean {
    const r = levelUp(this.world.player.stats, stat, this.world.player.shards);
    if (!r) return false;
    this.setWorld({ ...this.world, player: { ...this.world.player, stats: r.stats, shards: r.shards } });
    this.refreshPlayerStats();
    // at the bonfire: top up to the new maximum
    this.fsm.hp = this.fsm.maxHp;
    this.stamina.value = this.stamina.max;
    this.syncWorld();
    return true;
  }

  tryUpgradeWeapon(): boolean {
    const inv = this.world.player.inv;
    const r = upgradeWeapon(inv, inv.equipped.weapon, this.world.player.shards);
    if (!r) return false;
    this.setWorld({ ...this.world, player: { ...this.world.player, inv: r.inv, shards: r.shards } });
    this.events.emit('haptic', 'success');
    return true;
  }

  /** Equipment can only change while standing or walking. Returns false (and toasts) otherwise. */
  tryEquip(slot: EquipSlot, id: ItemId | null): boolean {
    const a = this.fsm.action;
    if (a !== 'idle' && a !== 'move' && !this.paused) {
      this.events.emit('toast', t('inv.busy'));
      return false;
    }
    const next: InventoryState = equip(this.world.player.inv, slot, id);
    if (next === this.world.player.inv) return false;
    this.setWorld({ ...this.world, player: { ...this.world.player, inv: next } });
    this.refreshPlayerStats();
    return true;
  }

  // ── consumables ─────────────────────────────────────────────

  private quickUsable(): boolean {
    const inv = this.world.player.inv;
    const id = inv.equipped.quick;
    return !!id && (inv.consumables[id] ?? 0) > 0;
  }

  private useQuickItem(): void {
    const inv = this.world.player.inv;
    const id = inv.equipped.quick as ConsumableId | null;
    if (!id) return;
    const next = useConsumable(inv, id);
    if (!next) return;
    this.view.throwing = id !== 'herb';
    this.setWorld({ ...this.world, player: { ...this.world.player, inv: next } });
    if (id === 'throwingKnife') this.throwKnife();
    else if (id === 'fireFlask') this.throwFireFlask();
    else this.startHerb();
  }

  /** Direction to the soft-lock target if there is one in range, else the facing. */
  private aimAt(range: number): { dir: number; target: EnemyView | null } {
    let best: EnemyView | null = null;
    let bestD = Infinity;
    for (const e of this.enemies) {
      if (e.dead) continue;
      const d = Math.hypot(e.pos.x - this.pos.x, e.pos.y - this.pos.y);
      if (d > range) continue;
      const off = angleDiff(Math.atan2(e.pos.y - this.pos.y, e.pos.x - this.pos.x), this.fsm.facing);
      if (off > SOFT_LOCK_HALF) continue;
      if (d < bestD) {
        bestD = d;
        best = e;
      }
    }
    const dir = best ? Math.atan2(best.pos.y - this.pos.y, best.pos.x - this.pos.x) : this.fsm.facing;
    return { dir, target: best };
  }

  private throwKnife(): void {
    const k = BALANCE.consumables.throwingKnife;
    const { dir } = this.aimAt(k.range);
    this.fsm.setFacing(dir);
    this.projectiles.spawn({
      texture: 'proj_knife', x: this.pos.x + Math.cos(dir) * 14, y: this.pos.y + Math.sin(dir) * 6, z: 22,
      vx: Math.cos(dir) * k.speed, vy: Math.sin(dir) * k.speed, radius: k.radius,
      damage: k.damage, poise: k.poise, owner: 'player', lifeMs: (k.range / k.speed) * 1000,
    });
  }

  private throwFireFlask(): void {
    const f = BALANCE.consumables.fireFlask;
    const { dir, target } = this.aimAt(f.range);
    this.fsm.setFacing(dir);
    const land = target ? { ...target.pos } : { x: this.pos.x + Math.cos(dir) * f.range * 0.8, y: this.pos.y + Math.sin(dir) * f.range * 0.8 };
    const secs = f.fuseMs / 1000;
    this.projectiles.spawn({
      texture: 'proj_fire', x: this.pos.x, y: this.pos.y, z: 24,
      vx: (land.x - this.pos.x) / secs, vy: (land.y - this.pos.y) / secs, radius: 6,
      damage: f.damage, poise: f.poise, owner: 'player', lifeMs: f.fuseMs, spin: 9, landAt: land,
      onLand: (p) => this.fireBurst(p.x, p.y),
    });
  }

  private fireBurst(x: number, y: number): void {
    const f = BALANCE.consumables.fireFlask;
    const time = this.time.now;
    for (const e of this.enemies) {
      if (e.dead) continue;
      if (Math.hypot(e.pos.x - x, e.pos.y - y) <= f.radius + e.radius) this.damageEnemy(e, f.damage, f.poise, time, true);
    }
    const fx = this.add.particles(x, y, 'fx_flame', {
      speed: { min: 30, max: 120 },
      angle: { min: 200, max: 340 },
      lifespan: 500,
      quantity: 26,
      emitting: false,
      scale: { start: 1.3 / RES, end: 0 },
      alpha: { start: 1, end: 0 },
      blendMode: 'ADD',
    });
    fx.setDepth(y + 30);
    fx.explode();
    this.time.delayedCall(700, () => fx.destroy());
    const glow = this.add.image(x, y, 'light').setScale(1.8 / RES).setBlendMode(Phaser.BlendModes.ADD).setDepth(y + 29);
    this.tweens.add({ targets: glow, alpha: 0, duration: 450, onComplete: () => glow.destroy() });
    this.cameras.main.shake(120, 0.004);
  }

  private startHerb(): void {
    const ms = BALANCE.consumables.herb.healMs;
    this.herbHeal = { perMs: (this.fsm.maxHp * BALANCE.player.herbHealFraction) / ms, leftMs: ms };
    this.herbFx?.destroy();
    this.herbFx = this.add.particles(0, 0, 'fx_ember', {
      follow: this.view.root,
      followOffset: { x: 0, y: -20 },
      speedY: { min: -40, max: -15 },
      speedX: { min: -12, max: 12 },
      lifespan: 700,
      frequency: 90,
      tint: 0x9fd77a,
      scale: { start: 0.8 / RES, end: 0 },
    });
  }

  private tickHerb(dt: number): void {
    const h = this.herbHeal;
    if (!h) return;
    if (this.fsm.action === 'dead') return this.stopHerb();
    const step = Math.min(dt, h.leftMs);
    this.fsm.hp = Math.min(this.fsm.maxHp, this.fsm.hp + h.perMs * step);
    h.leftMs -= step;
    this.herbFx?.setDepth(this.pos.y + 6);
    if (h.leftMs <= 0) this.stopHerb();
  }

  private stopHerb(): void {
    this.herbHeal = null;
    this.herbFx?.destroy();
    this.herbFx = undefined;
  }


  // ── boss ────────────────────────────────────────────────────

  private updateBoss(): void {
    const b = this.boss;
    if (!b || b.dead) return;
    // close the gate only once the player is fully through it, or they get shut inside the gate itself
    if (!this.gateClosed && !this.world.bossDefeated && !this.dying && circleInsideArena(this.map, this.pos, PLAYER_RADIUS)) this.startBossFight();
    this.bossFx?.update();
    if (b.brain.phase === 2 && this.bossPhase === 1) {
      this.bossPhase = 2;
      this.cameras.main.shake(b.brain.def.boss?.roarMs ?? 1200, 0.006);
      this.events.emit('bossPhase2');
      this.events.emit('haptic', 'heavy');
      this.bossFx?.growArenaThorns(this.map.bossArena.rect);
    }
  }

  private startBossFight(): void {
    this.setGateClosed(true);
    this.events.emit('toast', t('boss.gateClosed'));
    this.events.emit('bossFight', true);
    this.bridge?.setClosingConfirmation(true);
  }

  private onBossDefeated(): void {
    const now = this.time.now;
    this.slowmoUntil = now + SLOWMO_MS;
    this.time.delayedCall(SLOWMO_MS, () => {
      this.events.emit('banner', t('boss.victory'));
      this.setGateClosed(false);
      this.events.emit('haptic', 'success');
    });
    this.events.emit('bossFight', false);
    this.bridge?.setClosingConfirmation(false);
    this.creditsAt = now + CREDITS_AFTER_MS;
  }

  private showCredits(): void {
    this.creditsAt = null;
    this.collector.reset();
    this.paused = true;
    this.scene.launch('credits');
  }

  /** Called by CreditsScene's "continue exploring". */
  leaveCredits(): void {
    this.collector.reset();
    this.paused = false;
  }


  // ── saving & Telegram ───────────────────────────────────────

  private setupSaving(): void {
    const stores = this.registry.get('stores') as Stores | undefined;
    if (!stores) {
      this.autosave = null;
      return;
    }
    const list = [{ store: stores.local, minIntervalMs: LOCAL_SAVE_INTERVAL_MS }];
    if (stores.cloud) list.push({ store: stores.cloud, minIntervalMs: CLOUD_SAVE_INTERVAL_MS });
    this.autosave = new AutosaveScheduler({ stores: list, getWorld: () => this.saveSnapshot(), now: Date.now });
    this.autosave.markDirty();
    const dirty = () => this.autosave?.markDirty();
    this.events.on('worldChanged', dirty);
    const flush = () => {
      this.autosave?.markDirty();
      void this.autosave?.flush();
    };
    this.game.events.on('appClose', flush);
    this.game.events.on('hidden', flush);
    this.events.once('shutdown', () => {
      this.game.events.off('appClose', flush);
      this.game.events.off('hidden', flush);
    });
  }

  /** What goes to disk: the live world, or the post-death world while the death screen plays. */
  private saveSnapshot(): WorldState {
    if (this.dying && this.deathWorld) return { ...this.deathWorld, playTimeMs: this.world.playTimeMs };
    return this.syncWorld();
  }

  /** Marks the save dirty when the player moves to another tile or hp/flasks change. */
  private trackSaveTriggers(): void {
    const a = this.autosave;
    if (!a) return;
    const tile = `${Math.floor(this.pos.x / TILE)},${Math.floor(this.pos.y / TILE)}`;
    const hp = Math.round(this.fsm.hp);
    if (tile !== this.savedTile || hp !== this.savedHp || this.fsm.flasks !== this.savedFlasks) {
      this.savedTile = tile;
      this.savedHp = hp;
      this.savedFlasks = this.fsm.flasks;
      a.markDirty();
    }
    a.tick();
  }

  /** Saves everything now and waits for the stores (used before leaving to the title screen). */
  async saveNow(): Promise<void> {
    if (!this.autosave) return;
    this.autosave.markDirty();
    await this.autosave.flush();
  }

  private setupTelegram(): void {
    const b = this.bridge;
    const onHaptic = (kind: HapticKind) => b?.haptic(kind);
    this.events.on('haptic', onHaptic);
    this.events.once('shutdown', () => this.events.off('haptic', onHaptic));
    const relayout = () => this.applyLayout();
    this.game.events.on('viewport', relayout);
    this.events.once('shutdown', () => this.game.events.off('viewport', relayout));
  }

  // ── death & respawn ─────────────────────────────────────────

  private onPlayerDied(): void {
    if (this.dying) return;
    this.dying = true;
    this.collector.reset();
    this.scene.stop('worldmap');
    // closing the app now must not undo the death: save the post-death world immediately
    this.syncWorld();
    this.deathWorld = playerDied(this.world, this.map);
    this.autosave?.markDirty();
    void this.autosave?.flush();
    this.bridge?.setClosingConfirmation(false);
    this.events.emit('haptic', 'error');
    this.events.emit('playerDied');
    this.time.delayedCall(2800, () => this.respawn());
  }

  respawn(): void {
    if (!this.deathWorld) {
      this.syncWorld();
      this.deathWorld = playerDied(this.world, this.map);
    }
    this.setWorld(this.deathWorld);
    this.deathWorld = null;
    this.refreshPlayerStats();
    this.fsm.restore(this.world.player.hp, this.world.player.flasks);
    this.stamina.value = this.stamina.max;
    this.pos = { ...this.world.player.pos };
    this.view.setPosition(this.pos.x, this.pos.y);
    this.view.sync(0);
    this.projectiles.clear();
    this.stopHerb();
    this.reviveEnemies();
    this.bossFx?.reset();
    this.bossPhase = 1;
    if (this.gateClosed) this.setGateClosed(false);
    this.refreshShardPile();
    this.cameras.main.centerOn(this.pos.x, this.pos.y);
    this.dying = false;
    this.events.emit('respawned');
  }

  /** Wakes every idle groupmate of an enemy that is fighting or just died. */
  private alertGroups(): void {
    const placed = this.enemies.filter((e) => !e.summoned);
    const groups = new Map(this.map.enemies.filter((p) => p.group).map((p) => [p.id, p.group!]));
    const members: GroupMember[] = placed.map((e) => ({
      group: groups.get(e.id),
      engaged: !e.dead && !['idle', 'return', 'dead'].includes(e.brain.state),
      dead: e.dead,
      diedNow: this.diedNow.has(e),
    }));
    this.diedNow.clear();
    const hero = this.fsm.action === 'dead' || this.dying ? null : this.pos;
    for (const i of membersToAlert(members)) placed[i].brain.alert(placed[i].pos, hero);
  }

  private summonHelpers(owner: EnemyView, s: NonNullable<EnemyAttackDef['summon']>, time: number): void {
    const alive = this.enemies.filter((e) => e.summoned && !e.dead).length;
    const n = canSummon(alive, s);
    for (let i = 0; i < n; i++) {
      const side = i % 2 === 0 ? -1 : 1;
      const home = { x: owner.pos.x + side * 40, y: owner.pos.y + 30 };
      const v = new EnemyView(this, `summon_${owner.id}_${time}_${i}`, s.kind, home, Math.random);
      v.summoned = true;
      v.expiresAt = time + s.lifeMs;
      v.setPosition(home);
      v.brain.alert(home, this.pos);
      this.enemies.push(v);
      this.burst(home.x, home.y - 10, 'fx_ember', 8);
    }
  }

  private expireSummons(time: number): void {
    const gone = this.enemies.filter((e) => e.summoned && (e.dead || time >= e.expiresAt));
    if (gone.length === 0) return;
    for (const e of gone) {
      if (!e.dead) e.die();
      this.time.delayedCall(800, () => e.destroy());
    }
    this.enemies = this.enemies.filter((e) => !gone.includes(e));
  }

  private clearSummons(): void {
    for (const e of this.enemies) if (e.summoned) e.destroy();
    this.enemies = this.enemies.filter((e) => !e.summoned);
  }

  /** The foe whose name and health fill the HUD bar: the boss in its fight, else the nearest awake elite. */
  namedFoe(): EnemyView | undefined {
    const b = this.boss;
    if (b && !b.dead && (this.gateClosed || !['idle', 'return'].includes(b.brain.state))) return b;
    let best: EnemyView | undefined;
    let bestD = NAMED_FOE_RANGE;
    for (const e of this.enemies) {
      if (!e.isElite || e.dead || ['idle', 'return', 'dead'].includes(e.brain.state)) continue;
      const d = Math.hypot(e.pos.x - this.pos.x, e.pos.y - this.pos.y);
      if (d <= bestD) {
        best = e;
        bestD = d;
      }
    }
    return best;
  }

  reviveEnemies(): void {
    this.clearSummons();
    for (const p of this.map.enemies) {
      const v = this.enemies.find((e) => e.id === p.id);
      if (!v) continue;
      if (v.isBoss && this.world.bossDefeated) continue;
      if (this.world.defeatedElites.includes(p.id)) continue;
      v.revive(tileCenter(p.tile));
    }
  }

  private checkShardPile(): void {
    const d = this.world.droppedShards;
    if (!d || this.dying) return;
    if (Math.hypot(d.pos.x - this.pos.x, d.pos.y - this.pos.y) > SHARD_PICKUP_RADIUS) return;
    const n = d.amount;
    this.setWorld(recoverShards(this.world));
    this.refreshShardPile();
    this.events.emit('shardsRecovered', n);
  }

  private trackSafePos(dt: number): void {
    this.safePosTimer += dt;
    if (this.safePosTimer < SAFE_POS_INTERVAL_MS) return;
    this.safePosTimer = 0;
    // any action counts (attacks and rolls too), so the drop point never lags far behind
    const a = this.fsm.action;
    if (a === 'dead' || a === 'stagger') return;
    this.world = updateSafePos(this.world, this.pos, this.map, this.gateClosed);
  }

  inBossArena(): boolean {
    return inRect(tileOf(this.pos), this.map.bossArena.rect);
  }

  setGateClosed(closed: boolean): void {
    this.gateClosed = closed;
    this.updateBlockers();
    this.forest.setGateClosed(closed);
  }

  // ── effects ─────────────────────────────────────────────────

  hitstop(time: number, ms: number): void {
    this.hitstopUntil = Math.max(this.hitstopUntil, time + ms);
  }

  burst(x: number, y: number, texture: string, n: number): void {
    const p = this.add.particles(x, y, texture, {
      speed: { min: 40, max: 140 },
      lifespan: 350,
      quantity: n,
      emitting: false,
      scale: { start: 1 / RES, end: 0 },
      alpha: { start: 1, end: 0 },
    });
    p.setDepth(y + 40);
    p.explode();
    this.time.delayedCall(500, () => p.destroy());
  }

  private slashFx(): void {
    const a = this.fsm.currentAttack();
    if (!a) return;
    const f = this.fsm.facing;
    const reach = Math.min(a.range, 90) * 0.6;
    const img = this.add
      .image(this.pos.x + Math.cos(f) * reach, this.pos.y - 22 + Math.sin(f) * reach * 0.6, 'fx_slash')
      .setRotation(f)
      .setScale(a.range / 60 / RES)
      .setDepth(this.pos.y + 5)
      .setBlendMode(Phaser.BlendModes.ADD);
    this.tweens.add({ targets: img, alpha: 0, duration: 160, onComplete: () => img.destroy() });
  }
}
