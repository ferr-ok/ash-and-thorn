import type { EnemyAttackDef, EnemyDef } from './enemies';
import type { Rng, Vec2 } from './types';

export type BrainState = 'idle' | 'chase' | 'windup' | 'active' | 'recovery' | 'stagger' | 'return' | 'dead';

export interface EnemyCommand {
  /** Unit vector or zero. */
  move: Vec2;
  speedMult: number;
  facing: number | null;
  /** True during windup: the game shows the warning flash. */
  telegraph: boolean;
  /** Set only on the tick the active phase starts. */
  strike: EnemyAttackDef | null;
}

const ZERO: Vec2 = { x: 0, y: 0 };
const POISE_RESET_MS = 3000;
const PARRY_STAGGER_MS = 1500;
const HOME_EPS = 10;
/** Patrols stroll their route at half speed. */
export const PATROL_SPEED_MULT = 0.5;

export class EnemyBrain {
  state: BrainState = 'idle';
  hp: number;
  poise: number;
  phase: 1 | 2 = 1;
  roaring = false;
  currentAttack: EnemyAttackDef | null = null;
  facing = 0;

  private t = 0;
  /** Time spent in the current state (ms). */
  stateTime = 0;
  private staggerMs = 0;
  private cooldownUntil = 0;
  private lastHitAt = -Infinity;
  /** Index of the waypoint a patrol is heading to. */
  private wp = 0;

  constructor(
    readonly def: EnemyDef,
    readonly home: Vec2,
    private readonly rng: Rng,
    /** Patrol waypoints in world coords; route[0] is home. */
    readonly route?: Vec2[],
  ) {
    this.hp = def.hp;
    this.poise = def.poise;
    if (route && route.length > 1) this.wp = 1;
  }

  /** The waypoint a patrol is heading to, else home. */
  anchor(): Vec2 {
    return this.isPatrol() ? this.route![this.wp] : this.home;
  }

  /**
   * Where the leash is tied: home, or for a patrol the nearest point of the leg it is walking.
   * Tying it to the waypoint instead would make a patrol drop a chase at once on legs longer than its leash.
   */
  leashPoint(self: Vec2): Vec2 {
    if (!this.isPatrol()) return this.home;
    const r = this.route!;
    const a = r[(this.wp - 1 + r.length) % r.length];
    const b = r[this.wp];
    const dx = b.x - a.x;
    const dy = b.y - a.y;
    const len2 = dx * dx + dy * dy;
    const k = len2 === 0 ? 0 : Math.max(0, Math.min(1, ((self.x - a.x) * dx + (self.y - a.y) * dy) / len2));
    return { x: a.x + dx * k, y: a.y + dy * k };
  }

  /** A groupmate is fighting: join in, if resting and the hero is within this enemy's leash. */
  alert(self: Vec2, player: Vec2 | null): void {
    if (this.state !== 'idle' || !player) return;
    if (dist(this.leashPoint(self), player) > this.def.leashRadius) return;
    this.setState('chase');
  }

  private isPatrol(): boolean {
    return !!this.route && this.route.length > 1;
  }

  get isDead(): boolean {
    return this.state === 'dead';
  }

  update(dtMs: number, self: Vec2, player: Vec2 | null): EnemyCommand {
    this.t += dtMs;
    this.stateTime += dtMs;
    if (this.t - this.lastHitAt > POISE_RESET_MS) this.poise = this.def.poise;
    const cmd: EnemyCommand = { move: ZERO, speedMult: this.speedMult(), facing: null, telegraph: false, strike: null };

    switch (this.state) {
      case 'dead':
        return cmd;

      case 'idle':
        if (player && dist(self, player) <= this.def.aggroRadius) {
          this.setState('chase');
          return cmd;
        }
        if (this.isPatrol()) {
          if (dist(self, this.anchor()) <= HOME_EPS) this.wp = (this.wp + 1) % this.route!.length;
          const to = this.anchor();
          cmd.move = unit(self, to);
          cmd.speedMult *= PATROL_SPEED_MULT;
          cmd.facing = this.facing = angle(self, to);
        }
        return cmd;

      case 'return': {
        const to = this.leashPoint(self);
        if (dist(self, to) <= HOME_EPS) {
          this.hp = this.def.hp;
          this.poise = this.def.poise;
          this.setState('idle');
          // a patrol back on its route walks on in the same tick
          return this.isPatrol() ? this.update(0, self, player) : cmd;
        }
        cmd.move = unit(self, to);
        cmd.facing = this.facing = angle(self, to);
        return cmd;
      }

      case 'chase': {
        if (!player || dist(self, this.leashPoint(self)) > this.def.leashRadius) {
          this.setState('return');
          return cmd;
        }
        const d = dist(self, player);
        this.facing = angle(self, player);
        cmd.facing = this.facing;
        if (this.t >= this.cooldownUntil) {
          const atk = this.pickAttack(d);
          if (atk) {
            this.beginAttack(atk);
            cmd.telegraph = true;
            return cmd;
          }
        }
        cmd.move = this.chaseMove(self, player, d);
        return cmd;
      }

      case 'windup': {
        const a = this.currentAttack!;
        if (player) this.facing = angle(self, player);
        cmd.facing = this.facing;
        if (this.stateTime >= a.windupMs) {
          this.setState('active');
          cmd.strike = a;
          cmd.move = this.lungeMove(a);
          return cmd;
        }
        cmd.telegraph = true;
        return cmd;
      }

      case 'active': {
        const a = this.currentAttack!;
        cmd.facing = this.facing;
        if (this.stateTime >= a.activeMs) {
          this.setState('recovery');
          return cmd;
        }
        cmd.move = this.lungeMove(a);
        return cmd;
      }

      case 'recovery': {
        const a = this.currentAttack!;
        cmd.facing = this.facing;
        if (this.stateTime >= a.recoveryMs) {
          const next = a.followUp ? this.def.attacks.find((x) => x.id === a.followUp) : undefined;
          if (next) {
            this.beginAttack(next);
            cmd.telegraph = true;
          } else {
            this.currentAttack = null;
            this.cooldownUntil = this.t + this.def.cooldownMs;
            this.setState('chase');
          }
        }
        return cmd;
      }

      case 'stagger':
        if (this.stateTime >= this.staggerMs) {
          this.roaring = false;
          this.setState('chase');
        }
        return cmd;
    }
  }

  takeDamage(dmg: number, poiseDmg: number): 'hurt' | 'staggered' | 'died' {
    if (this.state === 'dead') return 'died';
    this.lastHitAt = this.t;
    this.hp -= dmg;
    if (this.hp <= 0) {
      this.hp = 0;
      this.currentAttack = null;
      this.roaring = false;
      this.setState('dead');
      return 'died';
    }
    const boss = this.def.boss;
    if (boss && this.phase === 1 && this.hp <= boss.phase2At * this.def.hp) {
      this.phase = 2;
      this.roaring = true;
      this.stagger(boss.roarMs);
      return 'staggered';
    }
    if (this.roaring) return 'hurt';
    this.poise -= poiseDmg;
    if (this.poise <= 0) {
      this.poise = this.def.poise;
      this.stagger(this.def.staggerMs);
      return 'staggered';
    }
    if (this.state === 'idle' || this.state === 'return') this.setState('chase');
    return 'hurt';
  }

  parried(): void {
    if (this.state === 'dead') return;
    this.stagger(PARRY_STAGGER_MS);
  }

  reset(hp?: number): void {
    this.hp = hp ?? this.def.hp;
    this.poise = this.def.poise;
    this.phase = this.def.boss && this.hp <= this.def.boss.phase2At * this.def.hp ? 2 : 1;
    this.roaring = false;
    this.currentAttack = null;
    this.cooldownUntil = 0;
    this.setState('idle');
  }

  // ── internals ────────────────────────────────────────────────

  private setState(s: BrainState): void {
    this.state = s;
    this.stateTime = 0;
  }

  private stagger(ms: number): void {
    this.currentAttack = null;
    this.staggerMs = ms;
    this.setState('stagger');
  }

  private beginAttack(a: EnemyAttackDef): void {
    this.currentAttack = a;
    this.setState('windup');
  }

  private speedMult(): number {
    return this.phase === 2 && this.def.boss ? this.def.boss.phase2SpeedMult : 1;
  }

  private pickAttack(d: number): EnemyAttackDef | null {
    const options = this.def.attacks.filter(
      (a) => a.weight > 0 && d >= a.minRange && d <= a.maxRange && (a.phase === undefined || a.phase === this.phase),
    );
    if (options.length === 0) return null;
    const total = options.reduce((s, a) => s + a.weight, 0);
    let r = this.rng() * total;
    for (const a of options) {
      r -= a.weight;
      if (r < 0) return a;
    }
    return options[options.length - 1];
  }

  private chaseMove(self: Vec2, player: Vec2, d: number): Vec2 {
    const keep = this.def.keepDistance;
    if (keep) {
      if (d < keep[0]) return unit(player, self);
      if (d <= keep[1]) return ZERO;
    }
    return unit(self, player);
  }

  private lungeMove(a: EnemyAttackDef): Vec2 {
    if (!a.lungeDistance) return ZERO;
    // Magnitude > 1 is intentional: the game multiplies by def.speed, so scale to lunge speed.
    const lungeSpeed = (a.lungeDistance / a.activeMs) * 1000;
    const k = lungeSpeed / this.def.speed;
    return { x: Math.cos(this.facing) * k, y: Math.sin(this.facing) * k };
  }
}

function dist(a: Vec2, b: Vec2): number {
  return Math.hypot(b.x - a.x, b.y - a.y);
}

function angle(from: Vec2, to: Vec2): number {
  return Math.atan2(to.y - from.y, to.x - from.x);
}

function unit(from: Vec2, to: Vec2): Vec2 {
  const d = dist(from, to);
  return d === 0 ? ZERO : { x: (to.x - from.x) / d, y: (to.y - from.y) / d };
}
