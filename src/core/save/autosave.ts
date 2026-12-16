import { serialize } from './serialize';
import type { KeyValueStore } from './stores';
import { playerMaxFlasks, playerMaxHp, type WorldState } from '../world';
import type { Vec2 } from '../types';

interface Slot {
  store: KeyValueStore;
  minIntervalMs: number;
  lastWritten: Record<string, string>;
  lastWriteAt: number;
  dirty: boolean;
  inFlight: Promise<void> | null;
}

export class AutosaveScheduler {
  private slots: Slot[];
  private readonly getWorld: () => WorldState;
  private readonly now: () => number;

  constructor(opts: {
    stores: { store: KeyValueStore; minIntervalMs: number }[];
    getWorld: () => WorldState;
    now: () => number;
  }) {
    this.slots = opts.stores.map((s) => ({ ...s, lastWritten: {}, lastWriteAt: -Infinity, dirty: false, inFlight: null }));
    this.getWorld = opts.getWorld;
    this.now = opts.now;
  }

  markDirty(): void {
    for (const s of this.slots) s.dirty = true;
  }

  isDirty(i: number): boolean {
    return this.slots[i].dirty;
  }

  tick(): void {
    const now = this.now();
    const due = this.slots.filter((s) => s.dirty && !s.inFlight && now - s.lastWriteAt >= s.minIntervalMs);
    if (due.length === 0) return;
    const rec = this.snapshot(now);
    for (const s of due) this.write(s, rec, now);
  }

  /** Writes every dirty store now, ignoring intervals (app is closing or hiding). */
  async flush(): Promise<void> {
    // Each store on its own: a slow cloud write must never hold up the local one.
    await Promise.all(
      this.slots.map(async (s) => {
        if (s.inFlight) await s.inFlight;
        if (!s.dirty) return;
        const now = this.now();
        this.write(s, this.snapshot(now), now);
        await s.inFlight;
      }),
    );
  }

  async idle(): Promise<void> {
    await Promise.all(this.slots.map((s) => s.inFlight));
  }

  private snapshot(now: number): Record<string, string> {
    return serialize({ ...this.getWorld(), savedAt: now });
  }

  private write(s: Slot, rec: Record<string, string>, now: number): void {
    const changed: Record<string, string> = {};
    for (const [k, v] of Object.entries(rec)) if (s.lastWritten[k] !== v) changed[k] = v;
    const stale = Object.keys(s.lastWritten).filter((k) => !(k in rec));
    s.dirty = false;
    s.lastWriteAt = now;
    s.inFlight = (async () => {
      try {
        await s.store.set(changed);
        if (stale.length) await s.store.remove(stale);
        s.lastWritten = rec;
      } catch {
        s.dirty = true;
      } finally {
        s.inFlight = null;
      }
    })();
  }
}

/** What the game needs to put the player back after loading. The player always resumes idle. */
export function restoreRuntime(w: WorldState): { pos: Vec2; hp: number; flasks: number; enemyHp: Record<string, number> } {
  return {
    pos: { ...w.player.pos },
    hp: Math.min(playerMaxHp(w), Math.max(1, Math.round(w.player.hp))),
    flasks: Math.min(playerMaxFlasks(w), Math.max(0, w.player.flasks)),
    enemyHp: { ...w.enemyHp },
  };
}
