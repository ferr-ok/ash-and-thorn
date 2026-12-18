import { BALANCE } from './balance';
import { blockedHit, incomingDamage } from './combat';
import type { ArmorDef, AttackDef, TalismanMods, WeaponDef } from './items';
import type { Stamina } from './stamina';
import type { Vec2 } from './types';

export type PlayerAction =
  | 'idle' | 'move' | 'sprint' | 'light' | 'heavy' | 'roll' | 'block' | 'parry' | 'flask' | 'item' | 'stagger' | 'dead';
export type AttackPhase = 'windup' | 'active' | 'recovery';

export interface PlayerIntent {
  move: Vec2;
  light: boolean;
  heavy: boolean;
  roll: boolean;
  sprint: boolean;
  block: boolean;
  parry: boolean;
  flask: boolean;
  item: boolean;
  interact: boolean;
}

export interface Hit {
  damage: number;
  poise: number;
  from: Vec2;
  parryable: boolean;
}

export type HitOutcome = 'ignored' | 'parried' | 'blocked' | 'guardBroken' | 'hurt' | 'killed';

export type PlayerEvent =
  | { type: 'attackActive'; attack: 'light' | 'heavy' }
  | { type: 'healed'; amount: number }
  | { type: 'useItem' }
  | { type: 'interact' }
  | { type: 'died' };

type Bufferable = 'light' | 'heavy' | 'roll' | 'flask' | 'item' | 'parry';
const BUFFER_ORDER: Bufferable[] = ['roll', 'light', 'heavy', 'flask', 'item', 'parry'];

export interface PlayerFsmConfig {
  maxHp: number;
  stamina: Stamina;
  weapon: WeaponDef;
  armor: ArmorDef;
  mods: Required<TalismanMods>;
  flasks: number;
  flaskHeal: number;
}

const P = BALANCE.player;
const ZERO: Vec2 = { x: 0, y: 0 };

/**
 * Pure player action state machine. Time is passed in; no rendering.
 * The player's own position is not known here — `from` in a Hit is relative
 * to the player (hit source position minus player position).
 */
export class PlayerFsm {
  action: PlayerAction = 'idle';
  phase: AttackPhase | null = null;
  hp: number;
  flasks: number;
  maxHp: number;
  flaskHeal: number;
  facing = 0;
  velocity: Vec2 = { ...ZERO };
  actionTimeMs = 0;

  readonly stamina: Stamina;
  weapon: WeaponDef;
  armor: ArmorDef;
  mods: Required<TalismanMods>;

  private buffered: Bufferable | null = null;
  private rollDir: Vec2 = { x: 1, y: 0 };
  private staggerMs = 0;
  private flaskCancelled = false;
  private pendingDied = false;
  private sprintLocked = false;

  constructor(cfg: PlayerFsmConfig) {
    this.maxHp = cfg.maxHp;
    this.hp = cfg.maxHp;
    this.stamina = cfg.stamina;
    this.weapon = cfg.weapon;
    this.armor = cfg.armor;
    this.mods = cfg.mods;
    this.flasks = cfg.flasks;
    this.flaskHeal = cfg.flaskHeal;
  }

  /** Free = can start a new action right now. */
  isFree(): boolean {
    return this.action === 'idle' || this.action === 'move' || this.action === 'sprint' || this.action === 'block';
  }

  isInvulnerable(): boolean {
    if (this.action !== 'roll') return false;
    const t = this.actionTimeMs;
    return t >= this.armor.iframeStartMs && t <= this.armor.iframeEndMs + this.mods.iframeBonusMs;
  }

  currentAttack(): AttackDef | null {
    if (this.action === 'light') return this.weapon.light;
    if (this.action === 'heavy') return this.weapon.heavy;
    return null;
  }

  setFacing(rad: number): void {
    this.facing = rad;
  }

  setEquipment(weapon: WeaponDef, armor: ArmorDef, mods: Required<TalismanMods>): boolean {
    if (!this.isFree()) return false;
    this.weapon = weapon;
    this.armor = armor;
    this.mods = mods;
    return true;
  }

  /** HP and flasks as they should be saved: a drink in progress counts as not taken yet, so quitting mid-drink loses nothing. */
  persistable(): { hp: number; flasks: number } {
    const drinking = this.action === 'flask' && !this.flaskCancelled;
    return { hp: this.hp, flasks: this.flasks + (drinking ? 1 : 0) };
  }

  restore(hp: number, flasks: number): void {
    this.hp = hp;
    this.flasks = flasks;
    this.toIdle();
    this.buffered = null;
    this.pendingDied = false;
  }

  update(dtMs: number, now: number, intent: PlayerIntent): PlayerEvent[] {
    const events: PlayerEvent[] = [];
    if (this.pendingDied) {
      this.pendingDied = false;
      events.push({ type: 'died' });
    }
    if (this.action === 'dead') {
      this.velocity = { ...ZERO };
      return events;
    }
    if (!intent.sprint) this.sprintLocked = false;
    if (this.action !== 'sprint') this.stamina.update(dtMs, now, this.mods.staminaRegenMult);

    const attacking = this.action === 'light' || this.action === 'heavy';
    if (attacking && this.phase === 'windup' && intent.roll && this.start('roll', intent, now, events)) {
      // a roll cancels a swing that has not landed yet; its stamina stays spent
      this.buffered = null;
    } else if (!this.isFree()) {
      this.captureBuffer(intent);
      this.advance(dtMs, events);
    }

    if (this.isFree()) {
      const next = this.buffered ?? this.firstPressed(intent);
      this.buffered = null;
      if (!(next && this.start(next, intent, now, events))) this.locomotion(dtMs, now, intent);
      if (intent.interact && this.isFree()) events.push({ type: 'interact' });
    }
    this.updateVelocity(intent);
    return events;
  }

  receiveHit(hit: Hit, _now: number): HitOutcome {
    if (this.action === 'dead' || this.isInvulnerable()) return 'ignored';
    const fromAngle = Math.atan2(hit.from.y, hit.from.x);
    if (this.action === 'parry' && this.actionTimeMs <= P.parryWindowMs && hit.parryable) return 'parried';

    const defense = this.armor.defense + this.mods.defenseAdd;
    if (this.action === 'block' && angleDiff(fromAngle, this.facing) <= Math.PI / 2) {
      const r = blockedHit(hit.damage, this.stamina.value);
      this.stamina.drain(r.staminaCost, _now);
      if (r.damage > 0) this.hp -= incomingDamage(r.damage, defense);
      if (this.hp <= 0) return this.die();
      if (r.guardBroken) {
        this.enterStagger(P.guardBreakMs);
        return 'guardBroken';
      }
      return 'blocked';
    }

    this.hp -= incomingDamage(hit.damage, defense);
    if (this.hp <= 0) return this.die();
    if (this.action === 'flask') this.flaskCancelled = true;
    const heavyActive = this.action === 'heavy' && this.phase === 'active';
    if (!heavyActive) this.enterStagger(P.staggerMs);
    return 'hurt';
  }

  // ── internals ────────────────────────────────────────────────

  private die(): HitOutcome {
    this.hp = 0;
    this.action = 'dead';
    this.phase = null;
    this.buffered = null;
    this.velocity = { ...ZERO };
    this.pendingDied = true;
    return 'killed';
  }

  private enterStagger(ms: number): void {
    this.action = 'stagger';
    this.phase = null;
    this.actionTimeMs = 0;
    this.staggerMs = ms;
    this.buffered = null;
  }

  private toIdle(): void {
    this.action = 'idle';
    this.phase = null;
    this.actionTimeMs = 0;
    this.velocity = { ...ZERO };
  }

  private duration(): number {
    switch (this.action) {
      case 'light':
      case 'heavy': {
        const a = this.currentAttack()!;
        return a.windupMs + a.activeMs + a.recoveryMs;
      }
      case 'roll': return this.armor.rollMs;
      case 'parry': return P.parryWindowMs + P.parryRecoveryMs;
      case 'flask': return BALANCE.flask.drinkMs;
      case 'item': return P.itemUseMs;
      case 'stagger': return this.staggerMs;
      default: return 0;
    }
  }

  private firstPressed(intent: PlayerIntent): Bufferable | null {
    for (const b of BUFFER_ORDER) if (intent[b]) return b;
    return null;
  }

  private captureBuffer(intent: PlayerIntent): void {
    const pressed = this.firstPressed(intent);
    if (!pressed) return;
    const remaining = this.duration() - this.actionTimeMs;
    if (remaining <= P.inputBufferMs) this.buffered = pressed;
  }

  private advance(dtMs: number, events: PlayerEvent[]): void {
    this.actionTimeMs += dtMs;
    const t = this.actionTimeMs;
    const attack = this.currentAttack();
    if (attack) {
      const prev = this.phase;
      this.phase = t < attack.windupMs ? 'windup' : t < attack.windupMs + attack.activeMs ? 'active' : 'recovery';
      if (prev === 'windup' && this.phase !== 'windup') {
        events.push({ type: 'attackActive', attack: this.action as 'light' | 'heavy' });
      }
    }
    if (t >= this.duration()) {
      if (this.action === 'flask' && !this.flaskCancelled) {
        const amount = Math.min(this.flaskHeal, this.maxHp - this.hp);
        this.hp += amount;
        events.push({ type: 'healed', amount });
      }
      this.toIdle();
    }
  }

  private start(b: Bufferable, intent: PlayerIntent, now: number, events: PlayerEvent[]): boolean {
    const begin = (a: PlayerAction) => {
      this.action = a;
      this.actionTimeMs = 0;
      this.phase = null;
    };
    switch (b) {
      case 'roll': {
        if (!this.stamina.spend(P.rollStamina, now)) return false;
        const m = intent.move;
        const len = Math.hypot(m.x, m.y);
        this.rollDir = len > 0 ? { x: m.x / len, y: m.y / len } : { x: Math.cos(this.facing), y: Math.sin(this.facing) };
        this.facing = Math.atan2(this.rollDir.y, this.rollDir.x);
        begin('roll');
        return true;
      }
      case 'light':
      case 'heavy': {
        const a = this.weapon[b];
        if (!this.stamina.spend(a.stamina, now)) return false;
        const m = intent.move;
        if (Math.hypot(m.x, m.y) > 0) this.facing = Math.atan2(m.y, m.x);
        begin(b);
        this.phase = 'windup';
        return true;
      }
      case 'flask':
        if (this.flasks <= 0) return false;
        this.flasks -= 1;
        this.flaskCancelled = false;
        begin('flask');
        return true;
      case 'item':
        begin('item');
        events.push({ type: 'useItem' });
        return true;
      case 'parry':
        begin('parry');
        return true;
    }
  }

  private locomotion(dtMs: number, now: number, intent: PlayerIntent): void {
    const m = intent.move;
    const moving = Math.hypot(m.x, m.y) > 0;
    if (intent.block) {
      this.action = 'block';
      return;
    }
    if (moving && intent.sprint && !this.sprintLocked && this.stamina.value > 0) {
      this.action = 'sprint';
      this.stamina.drain((P.sprintStaminaPerSec * dtMs) / 1000, now);
      if (this.stamina.value <= 0) {
        this.sprintLocked = true;
        this.action = 'move';
      }
    } else {
      this.action = moving ? 'move' : 'idle';
    }
    if (moving) this.facing = Math.atan2(m.y, m.x);
  }

  private updateVelocity(intent: PlayerIntent): void {
    const m = intent.move;
    const mult = this.armor.moveSpeedMult;
    switch (this.action) {
      case 'move':
        this.velocity = { x: m.x * P.walkSpeed * mult, y: m.y * P.walkSpeed * mult };
        break;
      case 'sprint': {
        const len = Math.hypot(m.x, m.y) || 1;
        this.velocity = { x: (m.x / len) * P.sprintSpeed * mult, y: (m.y / len) * P.sprintSpeed * mult };
        break;
      }
      case 'block':
        this.velocity = { x: m.x * P.walkSpeed * P.blockMoveMult * mult, y: m.y * P.walkSpeed * P.blockMoveMult * mult };
        break;
      case 'roll': {
        const speed = (this.armor.rollDistance / this.armor.rollMs) * 1000;
        this.velocity = { x: this.rollDir.x * speed, y: this.rollDir.y * speed };
        break;
      }
      default:
        this.velocity = { ...ZERO };
    }
  }
}

function angleDiff(a: number, b: number): number {
  let d = (a - b) % (2 * Math.PI);
  if (d > Math.PI) d -= 2 * Math.PI;
  if (d < -Math.PI) d += 2 * Math.PI;
  return Math.abs(d);
}
