import Phaser from 'phaser';
import { t } from '../../core/i18n';
import { textStyle } from '../ui/style';
import { TextButton, blocker } from '../ui/widgets';
import type { GameScene } from './GameScene';

const SAVE_WAIT_MS = 1500;

/** System menu (≡ button / Esc): resume, controls, back to title. Pauses the world — it is outside the game. */
export class MenuScene extends Phaser.Scene {
  private gs!: GameScene;
  private content!: Phaser.GameObjects.Container;
  private showControls = false;
  private wasPaused = false;

  constructor() {
    super('menu');
  }

  create(): void {
    this.gs = this.scene.get('game') as GameScene;
    this.showControls = false;
    this.wasPaused = this.gs.paused;
    this.gs.paused = true;
    this.gs.collector.reset();
    blocker(this, 0.7);
    this.content = this.add.container(0, 0);
    this.render();
    this.scale.on('resize', this.render, this);
    this.events.once('shutdown', () => this.scale.off('resize', this.render, this));
    this.input.keyboard!.on('keydown-ESC', () => this.resume());
  }

  private resume(): void {
    this.gs.paused = this.wasPaused;
    this.gs.collector.reset();
    this.scene.stop();
  }

  private async toTitle(): Promise<void> {
    // wait for the save, but never let a stuck cloud write trap the player in the menu
    await Promise.race([this.gs.saveNow(), new Promise((r) => setTimeout(r, SAVE_WAIT_MS))]);
    this.registry.set('savedWorld', this.gs.world);
    for (const key of ['inventory', 'worldmap', 'bonfire', 'credits', 'hud', 'game']) this.scene.stop(key);
    this.scene.start('title');
  }

  private render(): void {
    this.content.removeAll(true);
    const W = this.scale.width;
    const H = this.scale.height;
    const s = Math.min(1.25, Math.max(0.8, Math.min(W, H) / 390));
    const bw = Math.min(340, W - 40);
    const bh = 50 * s;
    let y = Math.max(110 * s, H * 0.3);
    const out: Phaser.GameObjects.GameObject[] = [];
    const button = (label: string, fn: () => void) => {
      out.push(new TextButton(this, W / 2, y, bw, bh, label, fn, { size: 18 * s }));
      y += bh + 10 * s;
    };
    button(t('menu.resume'), () => this.resume());
    button(t('menu.controls'), () => {
      this.showControls = !this.showControls;
      this.render();
    });
    button(t('menu.toTitle'), () => void this.toTitle());
    if (this.showControls) {
      const txt = this.gs.layout.touch ? t('controls.touch') : t('controls.keyboard');
      out.push(this.add.text(W / 2, y + 6, txt, textStyle(14 * s, '#c9b99b', { align: 'center', wordWrap: { width: Math.min(560, W - 32) }, lineSpacing: 6 })).setOrigin(0.5, 0));
    }
    this.content.add(out);
  }
}
