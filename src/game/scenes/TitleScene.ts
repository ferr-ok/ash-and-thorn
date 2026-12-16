import Phaser from 'phaser';
import { getLang, setLang, t } from '../../core/i18n';
import { FOREST } from '../../core/map';
import { AutosaveScheduler } from '../../core/save/autosave';
import { newWorld, type WorldState } from '../../core/world';
import { RES } from '../art/palette';
import { textStyle } from '../ui/style';
import { TextButton } from '../ui/widgets';
import type { Stores } from './BootScene';

/** Continue / New game / language. Builds its own little bonfire clearing as a backdrop. */
export class TitleScene extends Phaser.Scene {
  private saved: WorldState | null = null;
  private ui!: Phaser.GameObjects.Container;
  private backdrop!: Phaser.GameObjects.Container;
  private confirming = false;

  constructor() {
    super('title');
  }

  create(): void {
    this.saved = (this.registry.get('savedWorld') as WorldState | null) ?? null;
    this.confirming = false;
    this.backdrop = this.add.container(0, 0);
    this.ui = this.add.container(0, 0);
    this.build();
    this.scale.on('resize', this.build, this);
    this.events.once('shutdown', () => this.scale.off('resize', this.build, this));
  }

  private build(): void {
    this.backdrop.removeAll(true);
    this.ui.removeAll(true);
    this.tweens.killAll();
    const W = this.scale.width;
    const H = this.scale.height;
    const s = Math.min(1.3, Math.max(0.8, Math.min(W, H) / 390));
    document.title = t('game.title');

    // backdrop: trees on both sides, a lit bonfire, fog, vignette
    const b: Phaser.GameObjects.GameObject[] = [];
    b.push(this.add.rectangle(0, 0, W, H, 0x12160f).setOrigin(0));
    const fy = H * 0.78;
    for (let i = 0; i < 9; i++) {
      const side = i % 2 === 0 ? -1 : 1;
      const x = W / 2 + side * (W * 0.22 + (i * 37) % (W * 0.3));
      const key = i % 3 === 0 ? 'fir_0' : i % 3 === 1 ? 'tree_1' : 'fir_1';
      b.push(this.add.image(x, fy - 40 + (i * 23) % 120, key).setScale((1.1 + (i % 3) * 0.2) / RES).setOrigin(0.5, 0.95).setTint(0x5a6450));
    }
    b.push(this.add.image(W / 2, fy, 'light').setScale(3.2 / RES).setBlendMode(Phaser.BlendModes.ADD).setAlpha(0.9));
    b.push(this.add.image(W / 2, fy, 'bonfire').setScale(1.4 / RES).setOrigin(0.5, 0.8));
    for (const dx of [-9, 0, 9]) {
      const f = this.add.image(W / 2 + dx, fy - 5, 'fx_flame').setScale((dx === 0 ? 1.8 : 1.2) / RES).setOrigin(0.5, 0.9);
      this.tweens.add({ targets: f, scaleY: f.scaleY * 1.25, scaleX: f.scaleX * 0.85, duration: 200 + Math.abs(dx) * 8, yoyo: true, repeat: -1 });
      b.push(f);
    }
    b.push(
      this.add.particles(W / 2, fy - 14, 'fx_ember', {
        speedY: { min: -50, max: -20 },
        speedX: { min: -12, max: 12 },
        lifespan: 2200,
        frequency: 160,
        alpha: { start: 1, end: 0 },
        scale: { start: 1 / RES, end: 0.2 / RES },
      }),
    );
    const fog = this.add.tileSprite(0, 0, W, H, 'fog').setOrigin(0).setAlpha(0.6);
    this.tweens.add({ targets: fog, tilePositionX: 400, duration: 60000, repeat: -1 });
    b.push(fog, this.add.image(0, 0, 'vignette').setOrigin(0).setDisplaySize(W, H));
    this.backdrop.add(b);

    // title + buttons
    const u: Phaser.GameObjects.GameObject[] = [];
    const title = this.add.text(W / 2, H * 0.17, t('game.title'), textStyle(46 * s, '#e8b07a', { letterSpacing: 3 })).setOrigin(0.5);
    title.setScale(Math.min(1, (W * 0.9) / title.width));
    u.push(title);
    const sub = this.add.text(W / 2, H * 0.17 + 40 * s, t('game.subtitle'), textStyle(15 * s, '#b8ab94', { align: 'center', wordWrap: { width: W - 40 } })).setOrigin(0.5, 0);
    u.push(sub);

    const bw = Math.min(320, W - 48);
    const bh = 50 * s;
    let y = H * 0.36;
    const button = (label: string, fn: () => void) => {
      u.push(new TextButton(this, W / 2, y, bw, bh, label, fn, { size: 19 * s }));
      y += bh + 12 * s;
    };

    if (this.confirming) {
      const q = this.add.text(W / 2, sub.y + sub.height + 18 * s, t('menu.confirmNewGame'), textStyle(16 * s, '#e8dcc4', { align: 'center', wordWrap: { width: bw } })).setOrigin(0.5, 0);
      u.push(q);
      y = Math.max(y, q.y + q.height + 14 * s + bh / 2);
      button(t('menu.yes'), () => this.startNew());
      button(t('menu.no'), () => {
        this.confirming = false;
        this.build();
      });
    } else {
      if (this.saved) button(t('menu.continue'), () => this.startGame(this.saved!));
      button(t('menu.newGame'), () => {
        if (this.saved) {
          this.confirming = true;
          this.build();
        } else this.startNew();
      });
      button(t('menu.language'), () => this.toggleLang());
    }
    this.ui.add(u);
  }

  private toggleLang(): void {
    const lang = getLang() === 'ru' ? 'en' : 'ru';
    setLang(lang);
    if (this.saved) {
      this.saved = { ...this.saved, lang };
      this.registry.set('savedWorld', this.saved);
      void this.persist(this.saved);
    }
    this.build();
  }

  /** Writes a world right away (language change before continuing, a new game). */
  private async persist(w: WorldState): Promise<void> {
    const stores = this.registry.get('stores') as Stores | undefined;
    if (!stores) return;
    const list = [stores.local, ...(stores.cloud ? [stores.cloud] : [])];
    const sch = new AutosaveScheduler({ stores: list.map((store) => ({ store, minIntervalMs: 0 })), getWorld: () => w, now: Date.now });
    sch.markDirty();
    await sch.flush();
  }

  private startNew(): void {
    const w: WorldState = { ...newWorld(FOREST), lang: getLang() };
    this.saved = w;
    void this.persist(w);
    this.startGame(w);
  }

  private startGame(w: WorldState): void {
    this.registry.set('world', w);
    this.scene.start('game');
  }
}
