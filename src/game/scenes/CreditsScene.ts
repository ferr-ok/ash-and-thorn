import Phaser from 'phaser';
import { t } from '../../core/i18n';
import { textStyle } from '../ui/style';
import { TextButton, blocker } from '../ui/widgets';
import type { GameScene } from './GameScene';

/** "Demo complete": credits drift up, then the player may keep exploring. */
export class CreditsScene extends Phaser.Scene {
  constructor() {
    super('credits');
  }

  create(): void {
    const gs = this.scene.get('game') as GameScene;
    const W = this.scale.width;
    const H = this.scale.height;
    const s = Math.min(1.3, Math.max(0.8, Math.min(W, H) / 390));
    const bg = blocker(this, 0);
    this.tweens.add({ targets: bg, fillAlpha: 0.88, duration: 1200 });

    const wrap = { wordWrap: { width: Math.min(520, W - 40) }, align: 'center' as const };
    const col = this.add.container(W / 2, H + 20);
    let y = 0;
    const add = (txt: string, size: number, color: string, gap: number, extra = {}) => {
      const o = this.add.text(0, y, txt, textStyle(size * s, color, { ...wrap, ...extra })).setOrigin(0.5, 0);
      col.add(o);
      y += o.height + gap * s;
    };
    add(t('credits.title'), 34, '#e8b07a', 26, { letterSpacing: 3 });
    add(t('credits.line1'), 17, '#e8dcc4', 14);
    add(t('credits.line2'), 17, '#e8dcc4', 14);
    add(t('credits.line3'), 17, '#c9b99b', 40);
    add(t('game.title'), 26, '#b33a2e', 0, { letterSpacing: 4 });

    const target = Math.max(40, H / 2 - y / 2 - 40 * s);
    this.tweens.add({
      targets: col,
      y: target,
      duration: 6000,
      ease: 'Sine.easeOut',
      onComplete: () => {
        const btnY = Math.min(H - 50 * s, target + y + 60 * s);
        const btn = new TextButton(this, W / 2, btnY, Math.min(360, W - 40), 52 * s, t('credits.continue'), () => {
          gs.leaveCredits();
          this.scene.stop();
        }, { size: 18 * s });
        btn.setAlpha(0);
        this.tweens.add({ targets: btn, alpha: 1, duration: 600 });
      },
    });
  }
}
