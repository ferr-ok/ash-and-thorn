import Phaser from 'phaser';
import { ORIGINS } from '../art/canvas';
import { RES } from '../art/palette';
import type { InventoryState } from '../../core/inventory';
import type { PlayerFsm } from '../../core/playerFsm';
import { BALANCE } from '../../core/balance';

const HERO_SCALE = 0.95;

function part(scene: Phaser.Scene, key: string, x: number, y: number): Phaser.GameObjects.Image {
  const img = scene.add.image(x, y, key).setScale(1 / RES);
  const o = ORIGINS[key];
  if (o) img.setOrigin(o[0], o[1]);
  return img;
}

/** Paper-cut rig driven by PlayerFsm. The container sits at the hero's feet. */
export class PlayerView {
  readonly root: Phaser.GameObjects.Container;
  private spin: Phaser.GameObjects.Container;
  private body: Phaser.GameObjects.Image;
  private head: Phaser.GameObjects.Image;
  private legL: Phaser.GameObjects.Image;
  private legR: Phaser.GameObjects.Image;
  private armBack: Phaser.GameObjects.Container;
  private armFront: Phaser.GameObjects.Container;
  private armBackImg: Phaser.GameObjects.Image;
  private armFrontImg: Phaser.GameObjects.Image;
  private weapon: Phaser.GameObjects.Image;
  private t = 0;
  private side = 1;
  private deathTween?: Phaser.Tweens.Tween;

  constructor(private scene: Phaser.Scene, private fsm: PlayerFsm, inv: InventoryState) {
    this.root = scene.add.container(0, 0);
    const shadow = scene.add.image(0, 0, 'fx_shadow').setScale(0.7 / RES);
    this.spin = scene.add.container(0, -30);
    const Y = 30; // children are placed relative to the feet, offset by the spin pivot
    this.legL = part(scene, 'p_leg', -4.5, -17 + Y);
    this.legR = part(scene, 'p_leg', 4.5, -17 + Y);
    this.armBack = scene.add.container(-8, -43 + Y);
    this.armBackImg = part(scene, 'p_arm_cloak', 0, 0);
    this.armBack.add(this.armBackImg);
    this.body = part(scene, 'p_body_cloak', 0, -45 + Y);
    this.armFront = scene.add.container(8, -43 + Y);
    this.armFrontImg = part(scene, 'p_arm_cloak', 0, 0);
    this.weapon = part(scene, 'w_sword', 0, 16).setRotation(Math.PI);
    this.armFront.add([this.weapon, this.armFrontImg]);
    this.head = part(scene, 'p_head', 1, -40 + Y);
    this.spin.add([this.armBack, this.legL, this.legR, this.body, this.armFront, this.head]);
    this.root.add([shadow, this.spin]);
    this.root.setScale(HERO_SCALE);
    this.refreshEquipment(inv);
  }

  /** Whether the quick item is thrown (knife, fire flask) rather than consumed (herb). */
  throwing = false;

  refreshEquipment(inv: InventoryState): void {
    this.throwing = inv.equipped.quick === 'throwingKnife' || inv.equipped.quick === 'fireFlask';
    const armor = inv.equipped.armor;
    this.body.setTexture(`p_body_${armor}`);
    const ob = ORIGINS[`p_body_${armor}`];
    if (ob) this.body.setOrigin(ob[0], ob[1]);
    this.armBackImg.setTexture(`p_arm_${armor}`);
    this.armFrontImg.setTexture(`p_arm_${armor}`);
    const wk = `w_${inv.equipped.weapon}`;
    this.weapon.setTexture(wk);
    const ow = ORIGINS[wk];
    if (ow) this.weapon.setOrigin(ow[0], ow[1]);
  }

  setPosition(x: number, y: number): void {
    this.root.setPosition(x, y);
    this.root.setDepth(y);
  }

  flash(color: number): void {
    for (const o of [this.body, this.head, this.armFrontImg, this.armBackImg, this.legL, this.legR]) o.setTint(color);
    this.scene.time.delayedCall(90, () => {
      for (const o of [this.body, this.head, this.armFrontImg, this.armBackImg, this.legL, this.legR]) o.clearTint();
    });
  }

  /** Weapon tip in world coordinates (for effects). */
  facingSide(): number {
    return this.side;
  }

  sync(dtMs: number): void {
    const f = this.fsm;
    this.t += dtMs / 1000;
    const cos = Math.cos(f.facing);
    if (Math.abs(cos) > 0.2) this.side = cos > 0 ? 1 : -1;
    this.root.scaleX = HERO_SCALE * this.side;

    if (f.action === 'dead') {
      if (!this.deathTween) {
        this.deathTween = this.scene.tweens.add({ targets: this.spin, rotation: Math.PI / 2, y: -8, duration: 500, ease: 'Quad.easeIn' });
      }
      return;
    }
    if (this.deathTween) {
      this.deathTween.stop();
      this.deathTween = undefined;
      this.spin.setY(-30);
    }

    let bob = 0;
    let legSwing = 0;
    let armF = -0.25;
    let armB = 0.2;
    let tilt = 0;
    let spinRot = 0;
    let squash = 1;

    const moving = f.action === 'move' || f.action === 'sprint' || f.action === 'block';
    const speed = Math.hypot(f.velocity.x, f.velocity.y);
    if (moving && speed > 1) {
      const freq = f.action === 'sprint' ? 15 : 10;
      legSwing = Math.sin(this.t * freq) * 0.55;
      bob = Math.abs(Math.sin(this.t * freq)) * -2.2;
      armB = 0.2 - legSwing * 0.6;
      tilt = f.action === 'sprint' ? 0.12 : 0.05;
    } else {
      bob = Math.sin(this.t * 2.5) * 0.7;
      armB = 0.2 + Math.sin(this.t * 2.5) * 0.05;
    }

    const atk = f.currentAttack();
    if (atk && f.phase) {
      const at = f.actionTimeMs;
      const heavy = f.action === 'heavy';
      const raise = heavy ? 2.9 : 2.4;
      const strike = -1.7;
      if (f.phase === 'windup') {
        const k = Math.min(1, at / atk.windupMs);
        armF = -0.25 + (raise + 0.25) * easeOut(k);
        tilt = -0.12 * k;
      } else if (f.phase === 'active') {
        const k = Math.min(1, (at - atk.windupMs) / atk.activeMs);
        armF = raise + (strike - raise) * easeOut(k);
        tilt = 0.18;
      } else {
        const k = Math.min(1, (at - atk.windupMs - atk.activeMs) / atk.recoveryMs);
        armF = strike + (-0.25 - strike) * k;
        tilt = 0.18 * (1 - k);
      }
      legSwing = 0.3;
    } else if (f.action === 'roll') {
      const k = Math.min(1, f.actionTimeMs / f.armor.rollMs);
      spinRot = k * Math.PI * 2;
      squash = 1 - Math.sin(k * Math.PI) * 0.25;
      armF = 1.2;
      armB = -1.2;
    } else if (f.action === 'block') {
      armF = -1.55;
      armB = -1.1;
    } else if (f.action === 'parry') {
      const k = Math.min(1, f.actionTimeMs / BALANCE.player.parryWindowMs);
      armF = -2.4 + k * 0.8;
    } else if (f.action === 'item' && this.throwing) {
      // overhand throw with the off hand
      const k = Math.min(1, f.actionTimeMs / BALANCE.player.itemUseMs);
      armB = k < 0.35 ? -2.8 * (k / 0.35) : -2.8 + 4.0 * easeOut((k - 0.35) / 0.65);
      tilt = k < 0.35 ? -0.12 * (k / 0.35) : 0.12;
    } else if (f.action === 'flask' || f.action === 'item') {
      const total = f.action === 'flask' ? BALANCE.flask.drinkMs : BALANCE.player.itemUseMs;
      const k = Math.min(1, f.actionTimeMs / total);
      armB = -2.6 * Math.sin(k * Math.PI);
      tilt = -0.15 * Math.sin(k * Math.PI);
    } else if (f.action === 'stagger') {
      tilt = -0.35;
      armF = 1.0;
      armB = 1.3;
    }

    this.spin.setRotation(spinRot + tilt);
    this.spin.setScale(1, squash);
    this.spin.y = -30 + bob;
    this.legL.setRotation(legSwing);
    this.legR.setRotation(-legSwing);
    this.armFront.setRotation(armF);
    this.armBack.setRotation(armB);
    this.head.setRotation(tilt * 0.5);
  }

  destroy(): void {
    this.root.destroy();
  }
}

function easeOut(k: number): number {
  return 1 - (1 - k) * (1 - k);
}
