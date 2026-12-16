import { BALANCE } from './balance';
import type { PlayerIntent } from './playerFsm';
import type { Vec2 } from './types';

export type Button = 'attack' | 'roll' | 'block' | 'flask' | 'item' | 'interact';

type OneShot = 'light' | 'heavy' | 'roll' | 'parry' | 'flask' | 'item' | 'interact';

const I = BALANCE.input;

/**
 * Turns raw press/release events from touch or keyboard into PlayerIntent.
 * Tap vs hold is decided here so the state machine sees clean actions.
 */
export class InputCollector {
  private move: Vec2 = { x: 0, y: 0 };
  private downAt: Partial<Record<Button, number>> = {};
  private heavyFired = false;
  private pending = new Set<OneShot>();
  private sprintHeld = false;

  setMove(v: Vec2): void {
    this.move = { ...v };
  }

  setSprintHeld(held: boolean): void {
    this.sprintHeld = held;
  }

  isDown(b: Button): boolean {
    return this.downAt[b] !== undefined;
  }

  press(b: Button, now: number): void {
    if (this.downAt[b] !== undefined) return;
    this.downAt[b] = now;
    if (b === 'attack') this.heavyFired = false;
    // roll starts on press: a dodge must never wait for the finger to lift
    if (b === 'flask' || b === 'item' || b === 'interact' || b === 'roll') this.pending.add(b);
  }

  release(b: Button, now: number): void {
    const t0 = this.downAt[b];
    if (t0 === undefined) return;
    delete this.downAt[b];
    const held = now - t0;
    if (b === 'attack' && !this.heavyFired && held < I.heavyHoldMs) this.pending.add('light');
    if (b === 'block' && held < I.parryTapMaxMs) this.pending.add('parry');
  }

  /** Releases everything (e.g. when the app loses focus). */
  reset(): void {
    this.downAt = {};
    this.pending.clear();
    this.move = { x: 0, y: 0 };
    this.sprintHeld = false;
  }

  poll(now: number): PlayerIntent {
    const a = this.downAt.attack;
    if (a !== undefined && !this.heavyFired && now - a >= I.heavyHoldMs) {
      this.heavyFired = true;
      this.pending.add('heavy');
    }
    const r = this.downAt.roll;
    const holdSprint = r !== undefined && now - r > I.rollTapMaxMs;
    const p = this.pending;
    const intent: PlayerIntent = {
      move: this.normalizedMove(),
      light: p.has('light'),
      heavy: p.has('heavy'),
      roll: p.has('roll'),
      sprint: this.sprintHeld || holdSprint,
      block: this.downAt.block !== undefined,
      parry: p.has('parry'),
      flask: p.has('flask'),
      item: p.has('item'),
      interact: p.has('interact'),
    };
    p.clear();
    return intent;
  }

  private normalizedMove(): Vec2 {
    const len = Math.hypot(this.move.x, this.move.y);
    if (len < I.deadzone) return { x: 0, y: 0 };
    const scaled = Math.min(1, (len - I.deadzone) / (1 - I.deadzone));
    return { x: (this.move.x / len) * scaled, y: (this.move.y / len) * scaled };
  }
}
