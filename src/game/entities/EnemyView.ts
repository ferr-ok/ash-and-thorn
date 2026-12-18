import Phaser from 'phaser';
import { EnemyBrain, type EnemyCommand } from '../../core/enemyBrain';
import { ENEMIES, type EnemyKind } from '../../core/enemies';
import type { Rng, Vec2 } from '../../core/types';
import { ORIGINS } from '../art/canvas';
import { PALETTE, RES, TINT } from '../art/palette';

function part(scene: Phaser.Scene, key: string, x: number, y: number): Phaser.GameObjects.Image {
  const img = scene.add.image(x, y, key).setScale(1 / RES);
  const o = ORIGINS[key];
  if (o) img.setOrigin(o[0], o[1]);
  return img;
}

interface Rig {
  body: Phaser.GameObjects.Image;
  head?: Phaser.GameObjects.Image;
  arm?: Phaser.GameObjects.Container;
  arm2?: Phaser.GameObjects.Container;
  extra?: Phaser.GameObjects.Image;
  topY: number;
}

/** A paper-cut enemy driven by EnemyBrain. Root container sits at the enemy's feet. */
export class EnemyView {
  readonly root: Phaser.GameObjects.Container;
  readonly brain: EnemyBrain;
  readonly radius: number;
  pos: Vec2;
  /** Whether the current attack instance has already hit the player. */
  attackHitDone = false;
  private rig: Rig;
  private inner: Phaser.GameObjects.Container;
  private star: Phaser.GameObjects.Image;
  private hpBar: Phaser.GameObjects.Graphics;
  /** Ground decal for wide area attacks (the Widow's ring of fire): warning ring, then flames. */
  private areaGfx: Phaser.GameObjects.Graphics;
  private side = 1;
  private t = Math.random() * 10;
  private lastState = '';
  private hurtUntil = 0;
  dead = false;
  /** Called up by a howl: not on the map, not saved, no shards; vanishes at expiresAt. */
  summoned = false;
  expiresAt = Infinity;

  constructor(
    private scene: Phaser.Scene,
    readonly id: string,
    readonly kind: EnemyKind,
    home: Vec2,
    rng: Rng,
    hp?: number,
    route?: Vec2[],
  ) {
    const def = ENEMIES[kind];
    this.brain = new EnemyBrain(def, home, rng, route);
    if (hp !== undefined) this.brain.reset(hp);
    this.radius = def.radius;
    this.pos = { ...home };
    this.root = scene.add.container(home.x, home.y);
    this.inner = scene.add.container(0, 0);
    const shadow = scene.add.image(0, 0, 'fx_shadow').setScale((def.radius / 14) / RES);
    this.rig = this.buildRig();
    this.star = scene.add.image(0, this.rig.topY - 6, 'fx_telegraph').setScale(1 / RES).setVisible(false).setBlendMode(Phaser.BlendModes.ADD);
    this.hpBar = scene.add.graphics();
    this.areaGfx = scene.add.graphics().setDepth(-90000);
    this.root.add([shadow, this.inner, this.star, this.hpBar]);
  }

  private buildRig(): Rig {
    const s = this.scene;
    const add = (...o: Phaser.GameObjects.GameObject[]) => this.inner.add(o);
    const armOf = (key: string, x: number, y: number) => {
      const c = s.add.container(x, y);
      c.add(part(s, key, 0, 0));
      return c;
    };
    switch (this.kind) {
      case 'shambler': {
        const arm2 = armOf('e_shambler_arm', -14, -34);
        const body = part(s, 'e_shambler_body', 0, 2);
        const arm = armOf('e_shambler_arm', 14, -34);
        add(arm2, body, arm);
        return { body, arm, arm2, topY: -54 };
      }
      case 'hound': {
        const body = part(s, 'e_hound_body', 0, 2);
        const head = part(s, 'e_hound_head', 20, -20);
        add(body, head);
        return { body, head, topY: -34 };
      }
      case 'thornGuard': {
        const arm = s.add.container(10, -30);
        arm.add(part(s, 'w_spear', 0, 0));
        const body = part(s, 'e_thornGuard_body', 0, 2);
        const extra = part(s, 'e_thornGuard_shield', 11, -24);
        add(arm, body, extra);
        return { body, arm, extra, topY: -60 };
      }
      case 'lanternKeeper': {
        const body = part(s, 'e_lanternKeeper_body', 0, 2);
        const arm = armOf('e_lanternKeeper_lantern', 13, -32);
        add(body, arm);
        return { body, arm, topY: -56 };
      }
      case 'alphaHound': {
        const body = part(s, 'e_alpha_body', 0, 2);
        const head = part(s, 'e_alpha_head', 32, -30);
        add(body, head);
        return { body, head, topY: -52 };
      }
      case 'lanternWidow': {
        const body = part(s, 'e_widow_body', 0, 2);
        const arm = s.add.container(14, -40);
        arm.add(part(s, 'e_widow_pole', 0, 0));
        add(body, arm);
        return { body, arm, topY: -84 };
      }
      case 'thornMatron': {
        const arm2 = armOf('boss_arm', -24, -98);
        const body = part(s, 'boss_body', 0, 4);
        const head = part(s, 'boss_head', 0, -100);
        const arm = armOf('boss_arm', 24, -98);
        add(arm2, body, head, arm);
        return { body, head, arm, arm2, topY: -150 };
      }
    }
  }

  get isBoss(): boolean {
    return this.kind === 'thornMatron';
  }

  /** Named unique foe: its health shows in the HUD bar, not over its head. */
  get isElite(): boolean {
    return !!this.brain.def.elite;
  }

  setPosition(p: Vec2): void {
    this.pos = p;
    this.root.setPosition(p.x, p.y);
    this.root.setDepth(p.y);
  }

  /** Advances the brain and returns its command; the scene moves the enemy and resolves strikes. */
  think(dtMs: number, player: Vec2 | null): EnemyCommand {
    const cmd = this.brain.update(dtMs, this.pos, player);
    if (this.brain.state !== this.lastState) {
      if (this.brain.state === 'windup') this.attackHitDone = false;
      this.lastState = this.brain.state;
    }
    return cmd;
  }

  hurt(now: number): void {
    this.hurtUntil = now + 110;
    const k = this.inner;
    this.scene.tweens.add({ targets: k, x: -4 * this.side, duration: 50, yoyo: true });
  }

  die(): void {
    this.dead = true;
    this.areaGfx.clear();
    this.star.setVisible(false);
    this.hpBar.clear();
    if (this.isBoss) this.tearApart();
    this.scene.tweens.add({
      targets: this.inner,
      angle: -80 * this.side,
      alpha: 0,
      y: -6,
      duration: this.isBoss ? 1400 : 700,
      ease: 'Quad.easeIn',
      onComplete: () => this.root.setVisible(false),
    });
    const ashes = this.scene.add.particles(this.pos.x, this.pos.y - 20, 'fx_ember', {
      speed: { min: 10, max: 50 },
      angle: { min: 200, max: 340 },
      lifespan: 900,
      quantity: this.isBoss ? 40 : 14,
      emitting: false,
      tint: 0x9a9088,
      scale: { start: 1.4 / RES, end: 0 },
    });
    ashes.setDepth(this.pos.y + 1);
    ashes.explode();
    this.scene.time.delayedCall(1200, () => ashes.destroy());
  }

  /** The boss falls apart into its paper pieces, which drift away and fade. */
  private tearApart(): void {
    const parts: Phaser.GameObjects.Image[] = [];
    const collect = (o?: Phaser.GameObjects.GameObject) => {
      if (!o) return;
      if (o instanceof Phaser.GameObjects.Container) o.list.forEach((c) => collect(c));
      else if (o instanceof Phaser.GameObjects.Image) parts.push(o);
    };
    collect(this.inner);
    for (const p of parts) {
      const m = p.getWorldTransformMatrix();
      const piece = this.scene.add
        .image(m.tx, m.ty, p.texture.key)
        .setOrigin(p.originX, p.originY)
        .setScale(m.scaleX, m.scaleY)
        .setRotation(m.rotation)
        .setDepth(this.pos.y + 2);
      const dir = Math.atan2(m.ty - (this.pos.y - 60), m.tx - this.pos.x) + (Math.random() - 0.5) * 0.8;
      const dist = 40 + Math.random() * 60;
      this.scene.tweens.add({
        targets: piece,
        x: m.tx + Math.cos(dir) * dist,
        y: m.ty + Math.sin(dir) * dist + 50,
        rotation: m.rotation + (Math.random() - 0.5) * 3,
        alpha: 0,
        duration: 1800 + Math.random() * 700,
        ease: 'Cubic.easeOut',
        onComplete: () => piece.destroy(),
      });
    }
    this.inner.setVisible(false);
  }

  revive(home: Vec2, hp?: number): void {
    this.dead = false;
    this.brain.reset(hp);
    this.inner.setAngle(0).setAlpha(1).setY(0).setVisible(true);
    this.root.setVisible(true);
    this.setPosition({ ...home });
  }

  sync(dtMs: number, now: number, cmd: EnemyCommand): void {
    if (this.dead) return;
    this.t += dtMs / 1000;
    const b = this.brain;
    if (cmd.facing !== null) {
      const c = Math.cos(cmd.facing);
      if (Math.abs(c) > 0.15) this.side = c > 0 ? 1 : -1;
    }
    this.root.scaleX = this.side;
    this.hpBar.scaleX = this.side;

    const a = b.currentAttack;
    let k = 0;
    if (a && b.state === 'windup') k = Math.min(1, b.stateTime / a.windupMs);
    const st = b.stateTime;
    const moving = cmd.move.x !== 0 || cmd.move.y !== 0;

    // idle / walk motion
    const bob = moving ? Math.abs(Math.sin(this.t * 8)) * -2 : Math.sin(this.t * 2) * 0.8;
    this.inner.y = bob;
    this.inner.rotation = moving ? Math.sin(this.t * 8) * 0.05 : 0;

    // attack poses
    const rig = this.rig;
    let armRot = moving ? Math.sin(this.t * 8) * 0.3 : 0.1;
    let arm2Rot = -armRot;
    let lean = 0;
    let headRot = 0;
    if (a && (b.state === 'windup' || b.state === 'active' || b.state === 'recovery')) {
      const phaseK =
        b.state === 'windup' ? k : b.state === 'active' ? Math.min(1, st / a.activeMs) : Math.min(1, st / a.recoveryMs);
      const raise = this.kind === 'thornMatron' ? 2.6 : 2.3;
      if (b.state === 'windup') {
        armRot = raise * easeOut(k);
        arm2Rot = raise * 0.8 * easeOut(k);
        lean = -0.18 * k;
        headRot = -0.15 * k;
      } else if (b.state === 'active') {
        armRot = raise + (-1.8 - raise) * easeOut(phaseK);
        arm2Rot = armRot * 0.9;
        lean = 0.22;
        headRot = 0.2;
      } else {
        armRot = -1.8 + 1.9 * phaseK;
        arm2Rot = armRot * 0.9;
        lean = 0.22 * (1 - phaseK);
      }
    } else if (b.state === 'stagger') {
      lean = b.roaring ? -0.1 + Math.sin(this.t * 40) * 0.04 : -0.3;
      armRot = b.roaring ? 2.8 : 1.2;
      arm2Rot = b.roaring ? 2.8 : 1.4;
    }

    if (this.kind === 'thornGuard' && rig.arm) {
      // spear: upright at rest, levelled and thrust when attacking
      const attacking = !!a && b.state !== 'chase';
      rig.arm.setRotation(attacking ? Math.PI / 2 : 0.15 + Math.sin(this.t * 2) * 0.03);
      // pulled back during windup, thrust forward when active
      const thrust = b.state === 'windup' ? -18 * easeOut(k) : b.state === 'active' ? 14 : b.state === 'recovery' && a ? 14 * (1 - Math.min(1, st / a.recoveryMs)) : 0;
      rig.arm.x = 10 + (attacking ? thrust - 6 : 0);
      rig.arm.y = attacking ? -26 : -30;
    } else if (this.kind === 'hound' && rig.head) {
      rig.head.setRotation(b.state === 'active' ? 0.25 : b.state === 'windup' ? -0.35 * k : Math.sin(this.t * 3) * 0.05);
    } else {
      rig.arm?.setRotation(armRot);
      rig.arm2?.setRotation(arm2Rot);
    }
    rig.head?.setRotation(this.kind === 'hound' ? rig.head.rotation : headRot);
    this.inner.rotation += lean;

    // telegraph: warm pulse on the body + a glint star
    const telegraph = cmd.telegraph;
    if (telegraph) {
      this.star.setVisible(true).setScale((0.8 + k * 0.9 + Math.sin(this.t * 30) * 0.1) / RES).setAlpha(0.6 + 0.4 * k);
      this.star.y = rig.topY - 6;
    } else {
      this.star.setVisible(false);
    }
    const hurt = now < this.hurtUntil;
    const tint = hurt ? TINT.hurt : telegraph && Math.sin(this.t * 24) > 0 ? TINT.telegraph : null;
    for (const o of [rig.body, rig.head, rig.extra]) {
      if (!o) continue;
      if (tint) o.setTint(tint);
      else o.clearTint();
    }

    this.drawArea(b);

    // small health bar for regular enemies once damaged
    this.hpBar.clear();
    const def = b.def;
    if (!this.isBoss && !this.isElite && b.hp < def.hp && b.hp > 0) {
      const w = 34;
      const y = rig.topY - 14;
      this.hpBar.fillStyle(0x000000, 0.6).fillRect(-w / 2 - 1, y - 1, w + 2, 5);
      this.hpBar.fillStyle(Phaser.Display.Color.HexStringToColor(PALETTE.blood).color, 1).fillRect(-w / 2, y, (w * b.hp) / def.hp, 3);
    }
  }

  private drawArea(b: EnemyBrain): void {
    const g = this.areaGfx.clear();
    const a = b.currentAttack;
    if (this.isBoss || !a || a.projectile || a.summon || a.shape.kind !== 'circle' || a.shape.radius < 60) return;
    const r = a.shape.radius;
    const { x, y } = this.pos;
    const ember = Phaser.Display.Color.HexStringToColor(PALETTE.ember).color;
    if (b.state === 'windup') {
      const k = Math.min(1, b.stateTime / a.windupMs);
      g.lineStyle(2, ember, 0.35 + 0.45 * k).strokeCircle(x, y, r);
      g.fillStyle(ember, 0.08 + 0.12 * k).fillCircle(x, y, r * k);
    } else if (b.state === 'active') {
      const flicker = 0.32 + 0.08 * Math.sin(this.t * 40);
      g.fillStyle(ember, flicker).fillCircle(x, y, r);
      g.lineStyle(3, Phaser.Display.Color.HexStringToColor(PALETTE.emberLight).color, 0.8).strokeCircle(x, y, r);
    }
  }

  destroy(): void {
    this.areaGfx.destroy();
    this.root.destroy();
  }
}

function easeOut(k: number): number {
  return 1 - (1 - k) * (1 - k);
}
