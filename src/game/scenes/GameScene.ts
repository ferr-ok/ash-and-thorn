import Phaser from 'phaser';
import { BALANCE } from '../../core/balance';
import { moveCircle } from '../../core/collision';
import { outgoingDamage } from '../../core/combat';
import { hitTest } from '../../core/geometry';
import { InputCollector } from '../../core/input';
import { combinedMods } from '../../core/inventory';
import { FOREST, TILE, inRect, tileAt, tileCenter, tileOf, type MapData } from '../../core/map';
import { PlayerFsm, type HitOutcome, type PlayerAction, type PlayerEvent } from '../../core/playerFsm';
import { restoreRuntime } from '../../core/save/autosave';
import { Stamina } from '../../core/stamina';
import { damageMult, maxStamina } from '../../core/stats';
import type { Vec2 } from '../../core/types';
import {
  addDrop, killEnemy, newWorld, playerDied, playerMaxHp, recoverShards, updateSafePos, type WorldState,
} from '../../core/world';
import { RES } from '../art/palette';
import { EnemyView } from '../entities/EnemyView';
import { PlayerView } from '../entities/PlayerView';
import { Projectiles, type Projectile } from '../entities/Projectiles';
import { KeyboardInput } from '../input/keyboard';
import { computeLayout, type Layout } from '../layout';
import { ForestView, isBlockedTile } from '../world/ForestView';

export const PLAYER_RADIUS = 12;
const ACTIVE_RADIUS = 1100;
const SHARD_PICKUP_RADIUS = 30;
const SOFT_LOCK_EXTRA = 40;
/** Half-angle of the soft-lock cone around the input direction (120° total). */
const SOFT_LOCK_HALF = Math.PI / 3;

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
  private safePosTimer = 0;

  constructor() {
    super('game');
  }

  create(): void {
    this.world = (this.registry.get('world') as WorldState | undefined) ?? newWorld(this.map);
    this.usingTouch = this.sys.game.device.input.touch;
    this.dying = false;
    this.paused = false;
    this.enemies = [];
    this.forest = new ForestView(this, this.map);
    this.updateBlockers();
    this.projectiles = new Projectiles(this, () => this.blocked);
    this.buildBonfires();
    this.buildPlayer();
    this.spawnEnemies();
    this.refreshShardPile();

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
      onKeyboardUsed: () => {
        if (this.usingTouch) {
          this.usingTouch = false;
          this.applyLayout();
        }
      },
    });
    this.game.events.on('blur', () => this.collector.reset());

    this.scene.launch('hud');
  }

  applyLayout(): void {
    this.layout = computeLayout(this.scale.width, this.scale.height, this.usingTouch);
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
    this.view.refreshEquipment(inv);
  }

  private spawnEnemies(): void {
    for (const e of this.enemies) e.destroy();
    this.enemies = [];
    for (const p of this.map.enemies) {
      if (p.kind === 'thornMatron' && this.world.bossDefeated) continue;
      const home = tileCenter(p.tile);
      const v = new EnemyView(this, p.id, p.kind, home, Math.random, this.world.enemyHp[p.id]);
      v.setPosition(home);
      if (this.world.killedEnemies.includes(p.id)) {
        v.dead = true;
        v.root.setVisible(false);
      }
      this.enemies.push(v);
    }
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
    const d = this.world.droppedShards;
    if (!d) return;
    this.shardPile = this.add.image(d.pos.x, d.pos.y, 'shard_pile').setScale(1 / RES).setOrigin(0.5, 0.9).setDepth(d.pos.y);
    this.tweens.add({ targets: this.shardPile, alpha: 0.55, duration: 700, yoyo: true, repeat: -1 });
  }

  // ── world snapshot ──────────────────────────────────────────

  /** Copies runtime state (position, hp, enemy hp) into the world object. */
  syncWorld(): WorldState {
    const enemyHp: Record<string, number> = {};
    for (const e of this.enemies) if (!e.dead && e.brain.hp < e.brain.def.hp && !e.isBoss) enemyHp[e.id] = Math.round(e.brain.hp);
    this.world = {
      ...this.world,
      player: { ...this.world.player, pos: { ...this.pos }, hp: Math.max(0, Math.round(this.fsm.hp)), flasks: this.fsm.flasks },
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
    const dt = Math.min(delta, 50);
    this.keyboard.update();
    if (this.paused) {
      this.collector.poll(time);
      return;
    }
    if (time < this.hitstopUntil) return;

    const intent = this.collector.poll(time);
    if (this.dying) {
      intent.light = intent.heavy = intent.roll = intent.flask = intent.item = intent.parry = intent.interact = false;
    }
    const events = this.fsm.update(dt, time, intent);
    this.onActionChanged(intent.move);
    this.handlePlayerEvents(events);
    this.movePlayer(dt);
    this.updateEnemies(dt, time);
    this.resolvePlayerAttack(time);
    this.projectiles.update(dt, {
      hitPlayer: (p) => this.projectileHitsPlayer(p, time),
      hitEnemy: (p) => this.projectileHitsEnemy(p, time),
    });
    this.checkShardPile();
    this.trackSafePos(dt);
    this.world.playTimeMs += dt;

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
      if (e.type === 'useItem') this.events.emit('useItem');
      if (e.type === 'interact') this.events.emit('interact');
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
    if (a.projectile) {
      if (!strikeTick) return;
      e.attackHitDone = true;
      const ang = Math.atan2(this.pos.y - e.pos.y, this.pos.x - e.pos.x);
      this.projectiles.spawn({
        texture: 'proj_orb', x: e.pos.x + Math.cos(ang) * 20, y: e.pos.y, z: 30,
        vx: Math.cos(ang) * a.projectile.speed, vy: Math.sin(ang) * a.projectile.speed,
        radius: a.projectile.radius, damage: a.damage, poise: a.poise, owner: 'enemy', lifeMs: 2500,
      });
      return;
    }
    if (strikeTick) this.events.emit('enemyStrike', e, a);
    if (!hitTest(a.shape, e.pos, e.brain.facing, this.pos, PLAYER_RADIUS)) return;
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
    if (r.drops.length) this.events.emit('dropsSpawned');
    if (e.isBoss) this.events.emit('bossDefeated', e);
  }

  // ── death & respawn ─────────────────────────────────────────

  private onPlayerDied(): void {
    if (this.dying) return;
    this.dying = true;
    this.collector.reset();
    this.events.emit('playerDied');
    this.time.delayedCall(2800, () => this.respawn());
  }

  respawn(): void {
    this.syncWorld();
    this.setWorld(playerDied(this.world, this.map));
    this.refreshPlayerStats();
    this.fsm.restore(this.world.player.hp, this.world.player.flasks);
    this.stamina.value = this.stamina.max;
    this.pos = { ...this.world.player.pos };
    this.view.setPosition(this.pos.x, this.pos.y);
    this.view.sync(0);
    this.projectiles.clear();
    this.reviveEnemies();
    if (this.gateClosed) this.setGateClosed(false);
    this.refreshShardPile();
    this.cameras.main.centerOn(this.pos.x, this.pos.y);
    this.dying = false;
    this.events.emit('respawned');
  }

  reviveEnemies(): void {
    for (const p of this.map.enemies) {
      const v = this.enemies.find((e) => e.id === p.id);
      if (!v) continue;
      if (v.isBoss && this.world.bossDefeated) continue;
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
    if (this.safePosTimer < 500) return;
    this.safePosTimer = 0;
    const a = this.fsm.action;
    if (a !== 'idle' && a !== 'move' && a !== 'sprint') return;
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
