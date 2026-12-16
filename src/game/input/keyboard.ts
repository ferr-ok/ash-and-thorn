import Phaser from 'phaser';
import type { Button, InputCollector } from '../../core/input';

export interface KeyboardHandlers {
  onInventory(): void;
  onMenu(): void;
  onKeyboardUsed(): void;
}

/** Keyboard + mouse → InputCollector. Call update() every frame. */
export class KeyboardInput {
  private keys: Record<string, Phaser.Input.Keyboard.Key>;
  private active = false;
  private moving = false;

  constructor(private scene: Phaser.Scene, private collector: InputCollector, private handlers: KeyboardHandlers) {
    const kb = scene.input.keyboard!;
    kb.addCapture('SPACE,TAB,UP,DOWN,LEFT,RIGHT');
    this.keys = kb.addKeys('W,A,S,D,UP,DOWN,LEFT,RIGHT,SPACE,SHIFT,R,Q,E,TAB,ESC') as Record<string, Phaser.Input.Keyboard.Key>;
    scene.input.mouse?.disableContextMenu();

    const bind = (key: string, button: Button) => {
      this.keys[key].on('down', () => this.press(button));
      this.keys[key].on('up', () => collector.release(button, scene.time.now));
    };
    bind('SPACE', 'roll');
    bind('R', 'flask');
    bind('Q', 'item');
    bind('E', 'interact');
    this.keys.TAB.on('down', () => handlers.onInventory());
    this.keys.ESC.on('down', () => handlers.onMenu());

    scene.input.on('pointerdown', (p: Phaser.Input.Pointer) => {
      if (p.wasTouch) return;
      this.mark();
      if (p.rightButtonDown()) collector.press('block', scene.time.now);
      else if (p.leftButtonDown()) collector.press('attack', scene.time.now);
    });
    scene.input.on('pointerup', (p: Phaser.Input.Pointer) => {
      if (p.wasTouch) return;
      if (p.rightButtonReleased()) collector.release('block', scene.time.now);
      if (p.leftButtonReleased()) collector.release('attack', scene.time.now);
    });
  }

  private mark(): void {
    if (!this.active) {
      this.active = true;
      this.handlers.onKeyboardUsed();
    }
  }

  private press(b: Button): void {
    this.mark();
    this.collector.press(b, this.scene.time.now);
  }

  /** Returns true if the keyboard is driving movement this frame. */
  update(): boolean {
    const k = this.keys;
    const x = (k.D.isDown || k.RIGHT.isDown ? 1 : 0) - (k.A.isDown || k.LEFT.isDown ? 1 : 0);
    const y = (k.S.isDown || k.DOWN.isDown ? 1 : 0) - (k.W.isDown || k.UP.isDown ? 1 : 0);
    this.collector.setSprintHeld(k.SHIFT.isDown);
    if (x !== 0 || y !== 0) {
      this.mark();
      const len = Math.hypot(x, y);
      this.collector.setMove({ x: x / len, y: y / len });
      this.moving = true;
      return true;
    }
    if (this.moving) {
      this.collector.setMove({ x: 0, y: 0 });
      this.moving = false;
    }
    return false;
  }

  setActive(v: boolean): void {
    this.active = v;
  }
}
