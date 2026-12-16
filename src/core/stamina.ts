import { BALANCE } from './balance';

export class Stamina {
  value: number;
  max: number;
  private lastSpend = -Infinity;

  constructor(max: number) {
    this.max = max;
    this.value = max;
  }

  /** Any positive stamina allows an action, even if it costs more. */
  canSpend(_n: number): boolean {
    return this.value > 0;
  }

  spend(n: number, now: number): boolean {
    if (!this.canSpend(n)) return false;
    this.value = Math.max(0, this.value - n);
    this.lastSpend = now;
    return true;
  }

  /** Drain without the "any positive" gate (sprinting). */
  drain(n: number, now: number): void {
    this.value = Math.max(0, this.value - n);
    this.lastSpend = now;
  }

  update(dtMs: number, now: number, regenMult = 1): void {
    const regenStart = this.lastSpend + BALANCE.stamina.regenDelayMs;
    const activeMs = Math.min(dtMs, now - regenStart);
    if (activeMs <= 0) return;
    this.value = Math.min(this.max, this.value + (BALANCE.stamina.regenPerSec * regenMult * activeMs) / 1000);
  }

  setMax(max: number): void {
    this.max = max;
    this.value = Math.min(this.value, max);
  }
}
