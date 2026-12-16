import Phaser from 'phaser';
import { circleBlocked } from '../../core/collision';
import type { Vec2 } from '../../core/types';
import { RES } from '../art/palette';

export interface Projectile {
  sprite: Phaser.GameObjects.Image;
  x: number;
  y: number;
  vx: number;
  vy: number;
  radius: number;
  damage: number;
  poise: number;
  owner: 'enemy' | 'player';
  lifeMs: number;
  /** Height above ground for drawing only. */
  z: number;
  spin: number;
  /** Lobbed projectiles land at the target instead of flying on. */
  landAt?: Vec2;
  onLand?: (p: Projectile) => void;
  dead: boolean;
}

export interface ProjectileHooks {
  hitPlayer(p: Projectile): boolean;
  hitEnemy(p: Projectile): boolean;
}

export class Projectiles {
  private list: Projectile[] = [];

  constructor(private scene: Phaser.Scene, private blocked: () => (tx: number, ty: number) => boolean) {}

  spawn(o: Omit<Projectile, 'sprite' | 'dead' | 'spin'> & { texture: string; spin?: number; scale?: number }): Projectile {
    const sprite = this.scene.add.image(o.x, o.y - o.z, o.texture).setScale((o.scale ?? 1) / RES);
    if (o.texture === 'proj_orb') sprite.setBlendMode(Phaser.BlendModes.ADD);
    sprite.setRotation(Math.atan2(o.vy, o.vx));
    const p: Projectile = { ...o, sprite, spin: o.spin ?? 0, dead: false };
    this.list.push(p);
    return p;
  }

  update(dtMs: number, hooks: ProjectileHooks): void {
    const blocked = this.blocked();
    for (const p of this.list) {
      if (p.dead) continue;
      p.lifeMs -= dtMs;
      p.x += (p.vx * dtMs) / 1000;
      p.y += (p.vy * dtMs) / 1000;
      if (p.spin) p.sprite.rotation += (p.spin * dtMs) / 1000;
      if (p.landAt) {
        const remaining = Math.hypot(p.landAt.x - p.x, p.landAt.y - p.y);
        p.z = Math.min(60, remaining * 0.35);
        if (remaining < 8 || p.lifeMs <= 0) {
          p.onLand?.(p);
          this.kill(p);
          continue;
        }
      } else {
        if (p.lifeMs <= 0 || circleBlocked({ x: p.x, y: p.y }, p.radius * 0.5, blocked)) {
          this.kill(p);
          continue;
        }
        const consumed = p.owner === 'enemy' ? hooks.hitPlayer(p) : hooks.hitEnemy(p);
        if (consumed) {
          this.kill(p);
          continue;
        }
      }
      p.sprite.setPosition(p.x, p.y - p.z).setDepth(p.y + 4);
    }
    this.list = this.list.filter((p) => !p.dead);
  }

  private kill(p: Projectile): void {
    p.dead = true;
    p.sprite.destroy();
  }

  clear(): void {
    for (const p of this.list) p.sprite.destroy();
    this.list = [];
  }
}
