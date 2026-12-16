import Phaser from 'phaser';
import type { EnemyAttackDef } from '../../core/enemies';
import { TILE, type Rect } from '../../core/map';
import { RES } from '../art/palette';
import type { EnemyView } from './EnemyView';

const STEP = 30;

/**
 * Ground effects for the boss: glowing cracks for the whole windup of the thorn
 * attacks, then spikes that grow along the line (tile by tile) or around the ring.
 */
export class BossFx {
  private cracks: Phaser.GameObjects.Image[] = [];
  private spikes: Phaser.GameObjects.Image[] = [];
  private decor: Phaser.GameObjects.Image[] = [];
  private lastKey = '';

  constructor(private scene: Phaser.Scene, private boss: EnemyView) {}

  update(): void {
    const b = this.boss.brain;
    const a = b.currentAttack;
    const key = `${b.state}:${a?.id ?? ''}`;
    if (key !== this.lastKey) {
      this.enter(b.state, a);
      this.lastKey = key;
    }
    if (b.state === 'windup' && a && this.cracks.length) this.placeCracks(a, Math.min(1, b.stateTime / a.windupMs));
  }

  /** Progress (0..1) of the growing thorn line during its active phase, for hit tests. */
  lineProgress(): number {
    const b = this.boss.brain;
    const a = b.currentAttack;
    if (!a || a.id !== 'thornLine' || b.state !== 'active') return 1;
    return Math.min(1, b.stateTime / a.activeMs);
  }

  private enter(state: string, a: EnemyAttackDef | null): void {
    const thorny = a && (a.id === 'thornLine' || a.id === 'thornRing');
    if (state === 'windup' && thorny) {
      this.clearCracks();
      const n = a.shape.kind === 'line' ? Math.ceil(a.shape.length / STEP) : 22;
      for (let i = 0; i < n; i++) {
        const c = this.scene.add
          .image(0, 0, 'fx_crack')
          .setScale((0.7 + Math.random() * 0.4) / RES)
          .setBlendMode(Phaser.BlendModes.ADD)
          .setAlpha(0);
        this.cracks.push(c);
      }
      this.placeCracks(a, 0);
    } else if (state === 'active' && thorny) {
      this.erupt(a);
    } else if (state !== 'active' && state !== 'recovery') {
      this.clearCracks();
    }
  }

  private placeCracks(a: EnemyAttackDef, k: number): void {
    const { x, y } = this.boss.pos;
    const dir = this.boss.brain.facing;
    this.cracks.forEach((c, i) => {
      let px: number;
      let py: number;
      let rot: number;
      if (a.shape.kind === 'line') {
        const d = 30 + i * STEP;
        px = x + Math.cos(dir) * d;
        py = y + Math.sin(dir) * d;
        rot = dir + Math.sin(i * 7.1) * 0.5;
      } else {
        const ang = (i / this.cracks.length) * Math.PI * 2;
        const r = a.shape.kind === 'circle' ? a.shape.radius : 120;
        px = x + Math.cos(ang) * r * 0.85;
        py = y + Math.sin(ang) * r * 0.85;
        rot = ang + Math.PI / 2;
      }
      // cracks light up from the boss outward as the windup fills
      const local = Math.max(0, Math.min(1, k * 1.6 - (i / this.cracks.length) * 0.6));
      c.setPosition(px, py).setRotation(rot).setDepth(py - 30).setAlpha(local * (0.75 + 0.25 * Math.sin(k * 30 + i)));
    });
  }

  private erupt(a: EnemyAttackDef): void {
    const { x, y } = this.boss.pos;
    const dir = this.boss.brain.facing;
    const spots: { px: number; py: number; delay: number }[] = [];
    if (a.shape.kind === 'line') {
      const n = Math.ceil(a.shape.length / STEP);
      for (let i = 0; i < n; i++) {
        const d = 30 + i * STEP;
        const side = (i % 2 === 0 ? 1 : -1) * 6;
        spots.push({
          px: x + Math.cos(dir) * d - Math.sin(dir) * side,
          py: y + Math.sin(dir) * d + Math.cos(dir) * side,
          delay: (i / n) * a.activeMs,
        });
      }
    } else {
      const r = a.shape.kind === 'circle' ? a.shape.radius : 120;
      for (let ring = 0; ring < 2; ring++) {
        const n = ring === 0 ? 14 : 22;
        for (let i = 0; i < n; i++) {
          const ang = (i / n) * Math.PI * 2 + ring * 0.2;
          const rr = r * (ring === 0 ? 0.5 : 0.9);
          spots.push({ px: x + Math.cos(ang) * rr, py: y + Math.sin(ang) * rr, delay: ring * 90 });
        }
      }
    }
    for (const s of spots) {
      this.scene.time.delayedCall(s.delay, () => {
        const sp = this.scene.add
          .image(s.px, s.py, 'proj_thorn')
          .setScale((0.9 + Math.random() * 0.5) / RES, 0)
          .setDepth(s.py)
          .setRotation((Math.random() - 0.5) * 0.4);
        this.spikes.push(sp);
        const sx = sp.scaleX;
        this.scene.tweens.add({ targets: sp, scaleY: sx * 1.1, duration: 90, ease: 'Back.easeOut' });
        this.scene.tweens.add({
          targets: sp,
          alpha: 0,
          scaleY: 0,
          delay: 700,
          duration: 300,
          onComplete: () => {
            sp.destroy();
            this.spikes = this.spikes.filter((x) => x !== sp);
          },
        });
      });
    }
    this.scene.cameras.main.shake(160, 0.004);
    this.clearCracks(250);
  }

  /** Thorn growth along the arena edges when the boss enters phase 2. */
  growArenaThorns(rect: Rect): void {
    const x0 = rect.x * TILE;
    const y0 = rect.y * TILE;
    const x1 = (rect.x + rect.w) * TILE;
    const y1 = (rect.y + rect.h) * TILE;
    const pts: { x: number; y: number }[] = [];
    for (let x = x0 + 20; x < x1; x += 46) pts.push({ x, y: y0 + 18 }, { x, y: y1 - 10 });
    for (let y = y0 + 40; y < y1 - 20; y += 46) pts.push({ x: x0 + 16, y }, { x: x1 - 16, y });
    pts.forEach((p, i) => {
      const img = this.scene.add
        .image(p.x + (Math.random() - 0.5) * 16, p.y, 'proj_thorn')
        .setScale(1.3 / RES, 0)
        .setDepth(p.y)
        .setTint(0x8a4a3a)
        .setRotation((Math.random() - 0.5) * 0.6);
      this.decor.push(img);
      this.scene.tweens.add({ targets: img, scaleY: (1.2 + Math.random() * 0.8) / RES, duration: 500, delay: i * 18, ease: 'Back.easeOut' });
    });
  }

  private clearCracks(fadeMs = 0): void {
    const old = this.cracks;
    this.cracks = [];
    for (const c of old) {
      if (fadeMs) this.scene.tweens.add({ targets: c, alpha: 0, duration: fadeMs, onComplete: () => c.destroy() });
      else c.destroy();
    }
  }

  reset(): void {
    this.clearCracks();
    for (const s of this.spikes) s.destroy();
    this.spikes = [];
    for (const d of this.decor) d.destroy();
    this.decor = [];
    this.lastKey = '';
  }
}
