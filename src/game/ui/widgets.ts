import Phaser from 'phaser';
import { textStyle } from './style';

export const UI = {
  ink: 0x0d0b0a,
  panel: 0x171310,
  paper: 0xe8dcc4,
  frame: 0xc9b99b,
  ember: 0xe8742a,
  dim: 0x5a534b,
};

export interface ButtonOptions {
  size?: number;
  disabled?: boolean;
  selected?: boolean;
  align?: 'center' | 'left';
  sub?: string;
  /** Extra left padding for left-aligned buttons (room for an icon). */
  indent?: number;
}

/** A paper-framed button usable with mouse and touch. */
export class TextButton extends Phaser.GameObjects.Container {
  private bg: Phaser.GameObjects.Graphics;
  private label: Phaser.GameObjects.Text;
  private subLabel?: Phaser.GameObjects.Text;
  private zone: Phaser.GameObjects.Zone;
  private opts: ButtonOptions;
  private down = false;

  constructor(
    scene: Phaser.Scene,
    x: number,
    y: number,
    readonly w: number,
    readonly h: number,
    text: string,
    onClick: () => void,
    opts: ButtonOptions = {},
  ) {
    super(scene, x, y);
    this.opts = opts;
    this.bg = scene.add.graphics();
    const size = opts.size ?? 18;
    const left = opts.align === 'left';
    const lx = -w / 2 + 12 + (opts.indent ?? 0);
    this.label = scene.add
      .text(left ? lx : 0, opts.sub ? -size * 0.45 : 0, text, textStyle(size))
      .setOrigin(left ? 0 : 0.5, 0.5);
    this.add([this.bg, this.label]);
    if (opts.sub) {
      this.subLabel = scene.add
        .text(left ? lx : 0, size * 0.55, opts.sub, textStyle(size * 0.72, '#b8ab94'))
        .setOrigin(left ? 0 : 0.5, 0.5);
      this.add(this.subLabel);
    }
    this.zone = scene.add.zone(0, 0, w, h).setInteractive({ useHandCursor: true });
    this.add(this.zone);
    this.zone.on('pointerdown', () => {
      this.down = true;
      this.draw();
    });
    this.zone.on('pointerout', () => {
      this.down = false;
      this.draw();
    });
    this.zone.on('pointerup', () => {
      const was = this.down;
      this.down = false;
      this.draw();
      if (was && !this.opts.disabled) onClick();
    });
    this.draw();
    scene.add.existing(this);
  }

  setDisabled(v: boolean): this {
    this.opts.disabled = v;
    this.draw();
    return this;
  }

  setSelected(v: boolean): this {
    this.opts.selected = v;
    this.draw();
    return this;
  }

  setText(text: string, sub?: string): this {
    this.label.setText(text);
    if (sub !== undefined) this.subLabel?.setText(sub);
    return this;
  }

  private draw(): void {
    const { w, h } = this;
    const g = this.bg.clear();
    const dis = this.opts.disabled;
    g.fillStyle(this.down ? 0x2a221b : this.opts.selected ? 0x2d241c : UI.panel, 0.92).fillRect(-w / 2, -h / 2, w, h);
    g.lineStyle(this.opts.selected ? 2 : 1, this.opts.selected ? UI.ember : UI.frame, dis ? 0.25 : 0.7).strokeRect(-w / 2, -h / 2, w, h);
    this.label.setAlpha(dis ? 0.4 : 1);
    this.subLabel?.setAlpha(dis ? 0.4 : 1);
  }
}

/** Full-screen dim layer that swallows input so it never reaches scenes underneath. */
export function blocker(scene: Phaser.Scene, alpha = 0.72): Phaser.GameObjects.Rectangle {
  const r = scene.add.rectangle(0, 0, scene.scale.width, scene.scale.height, 0x000000, alpha).setOrigin(0).setInteractive();
  const onResize = (size: Phaser.Structs.Size) => r.setSize(size.width, size.height);
  scene.scale.on('resize', onResize);
  scene.events.once('shutdown', () => scene.scale.off('resize', onResize));
  return r;
}
