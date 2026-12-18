import Phaser from 'phaser';
import { t } from '../../core/i18n';
import { edgeMarker, metersTo } from '../../core/marker';
import type { ConsumableId } from '../../core/items';
import { RES } from '../art/palette';
import { TouchControls } from '../input/touch';
import type { Layout } from '../layout';
import { textStyle } from '../ui/style';
import type { GameScene } from './GameScene';

const C = {
  ink: 0x0d0b0a,
  hp: 0x8f2323,
  hpLag: 0xd9a066,
  stamina: 0x7f9a5a,
  frame: 0xc9b99b,
};

const QUICK_TEX: Record<ConsumableId, string> = {
  throwingKnife: 'proj_knife',
  fireFlask: 'proj_fire',
  herb: 'item_glint',
};

/** Screen-space layer above the world: vignette, fog, bars, counters, death screen, toasts. */
export class HudScene extends Phaser.Scene {
  gs!: GameScene;
  private vignette!: Phaser.GameObjects.Image;
  private fog!: Phaser.GameObjects.TileSprite;
  private bars!: Phaser.GameObjects.Graphics;
  private flaskText!: Phaser.GameObjects.Text;
  private shardText!: Phaser.GameObjects.Text;
  private flaskIcon!: Phaser.GameObjects.Graphics;
  private deathLayer!: Phaser.GameObjects.Container;
  private toastText!: Phaser.GameObjects.Text;
  private quickBox!: Phaser.GameObjects.Graphics;
  private quickIcon!: Phaser.GameObjects.Image;
  private quickCount!: Phaser.GameObjects.Text;
  private bossName!: Phaser.GameObjects.Text;
  private bossGfx!: Phaser.GameObjects.Graphics;
  private bossLag = 1;
  /** Points to dropped shards when they are off screen. */
  private markerGfx!: Phaser.GameObjects.Graphics;
  private markerText!: Phaser.GameObjects.Text;
  touch!: TouchControls;
  private promptText!: Phaser.GameObjects.Text;
  private promptValue: string | null = null;
  private bannerText!: Phaser.GameObjects.Text;
  private hpLag = 1;
  private shownShards = 0;
  L!: Layout;

  constructor() {
    super('hud');
  }

  create(): void {
    this.gs = this.scene.get('game') as GameScene;
    this.fog = this.add.tileSprite(0, 0, 10, 10, 'fog').setOrigin(0).setAlpha(0.7);
    this.vignette = this.add.image(0, 0, 'vignette').setOrigin(0);
    this.bars = this.add.graphics();
    this.flaskIcon = this.add.graphics();
    this.flaskText = this.add.text(0, 0, '', textStyle(18));
    this.shardText = this.add.text(0, 0, '', textStyle(18, '#bfe3ef'));
    this.toastText = this.add.text(0, 0, '', textStyle(20)).setOrigin(0.5).setAlpha(0);
    this.quickBox = this.add.graphics();
    this.quickIcon = this.add.image(0, 0, 'item_glint').setVisible(false);
    this.quickCount = this.add.text(0, 0, '', textStyle(14)).setOrigin(1, 1);
    this.bossGfx = this.add.graphics();
    this.markerGfx = this.add.graphics();
    this.markerText = this.add.text(0, 0, '', textStyle(14, '#bfe3ef')).setOrigin(0.5);
    this.bossName = this.add.text(0, 0, '', textStyle(16, '#e8dcc4', { letterSpacing: 2 })).setOrigin(0.5, 1);
    this.promptText = this.add.text(0, 0, '', textStyle(17, '#e8dcc4')).setOrigin(0.5, 1).setVisible(false);
    this.bannerText = this.add.text(0, 0, '', textStyle(34, '#e8b07a', { letterSpacing: 4 })).setOrigin(0.5).setAlpha(0);
    this.buildDeathLayer();
    this.touch = new TouchControls(this, this.gs.collector, this.gs.layout, {
      onMenu: () => this.gs.events.emit('openMenu'),
      onInventory: () => this.gs.events.emit('openInventory'),
      onMap: () => this.gs.events.emit('openMap'),
      onTouchUsed: () => this.gs.setTouchMode(),
    });
    this.touch.setTouchMode(this.gs.layout.touch);
    this.touch.setMapVisible(this.gs.world.mapRegions.length > 0);
    this.events.once('shutdown', () => this.touch.destroy());
    this.shownShards = this.gs.world.player.shards;

    const ev = this.gs.events;
    const on = (name: string, fn: (...a: never[]) => void) => {
      ev.on(name, fn, this);
      this.events.once('shutdown', () => ev.off(name, fn, this));
    };
    on('layout', (L: Layout) => this.onLayout(L));
    on('playerDied', () => this.showDeath());
    on('respawned', () => this.hideDeath());
    on('shardsRecovered', (n: number) => this.toast(t('pickup.shards', { n })));
    on('toast', (s: string) => this.toast(s));
    on('shardsGained', (n: number) => this.popup(`+${n}`));
    on('interactAvailable', (v: boolean) => this.touch.setInteractVisible(v));
    on('prompt', (txt: string | null) => {
      this.promptValue = txt;
      this.placePrompt();
    });
    on('banner', (txt: string) => this.banner(txt));
    on('bossPhase2', () => this.pulseVignette());
    on('worldChanged', () => this.touch.setMapVisible(this.gs.world.mapRegions.length > 0));
    this.onLayout(this.gs.layout);
  }

  private buildDeathLayer(): void {
    const bg = this.add.rectangle(0, 0, 10, 10, 0x000000, 0.75).setOrigin(0);
    const title = this.add.text(0, 0, '', textStyle(44, '#b33a2e', { letterSpacing: 6 })).setOrigin(0.5);
    const hint = this.add.text(0, 0, '', textStyle(16, '#c9b99b')).setOrigin(0.5);
    this.deathLayer = this.add.container(0, 0, [bg, title, hint]).setAlpha(0).setVisible(false);
  }

  private onLayout(L: Layout): void {
    this.L = L;
    this.touch.relayout(L);
    this.touch.setTouchMode(L.touch);
    this.fog.setSize(L.width, L.height);
    this.vignette.setDisplaySize(L.width, L.height);
    const [bg, title, hint] = this.deathLayer.list as [Phaser.GameObjects.Rectangle, Phaser.GameObjects.Text, Phaser.GameObjects.Text];
    bg.setSize(L.width, L.height);
    title.setPosition(L.width / 2, L.height / 2 - 10).setFontSize(Math.round(Math.min(48, L.width / 9)));
    hint.setPosition(L.width / 2, L.height / 2 + 36);
    this.toastText.setPosition(L.width / 2, L.height * 0.22);
    this.placePrompt();
    const s = L.scale;
    this.flaskText.setFontSize(Math.round(17 * s));
    this.shardText.setFontSize(Math.round(17 * s));
  }

  private placePrompt(): void {
    const L = this.L;
    const txt = this.promptValue;
    if (!txt) {
      this.promptText.setVisible(false);
      return;
    }
    this.promptText.setFontSize(Math.round(17 * L.scale)).setVisible(true);
    const btn = L.buttons.find((b) => b.id === 'interact');
    if (L.touch && btn) {
      // label sits left of the interact button
      this.promptText.setText(txt).setOrigin(1, 0.5).setPosition(btn.x - btn.r - 10, btn.y);
    } else {
      this.promptText.setText(`[E]  ${txt}`).setOrigin(0.5, 1).setPosition(L.width / 2, L.height - 40 * L.scale - L.safe.bottom);
    }
  }

  /** Red pulse at the screen edges when the boss roars into phase 2. */
  private pulseVignette(): void {
    this.vignette.setTint(0xff3a2a);
    this.tweens.addCounter({
      from: 0,
      to: 1,
      duration: 1600,
      onUpdate: (tw) => {
        const k = tw.getValue() ?? 1;
        const a = Math.abs(Math.sin(k * Math.PI * 3)) * (1 - k);
        const c = Phaser.Display.Color.Interpolate.ColorWithColor(
          Phaser.Display.Color.ValueToColor(0xffffff),
          Phaser.Display.Color.ValueToColor(0xff3a2a),
          100,
          a * 100,
        );
        this.vignette.setTint(Phaser.Display.Color.GetColor(c.r, c.g, c.b));
      },
      onComplete: () => this.vignette.clearTint(),
    });
  }

  banner(text: string): void {
    const L = this.L;
    this.tweens.killTweensOf(this.bannerText);
    this.bannerText.setText(text).setFontSize(Math.round(Math.min(36, L.width / 12))).setScale(1);
    const fit = Math.min(1, (L.width * 0.86) / Math.max(1, this.bannerText.width));
    this.bannerText.setPosition(L.width / 2, L.height * 0.4).setAlpha(0).setScale(fit * 1.08);
    this.tweens.add({ targets: this.bannerText, alpha: 1, scale: fit, duration: 500, ease: 'Sine.easeOut' });
    this.tweens.add({ targets: this.bannerText, alpha: 0, duration: 800, delay: 2200 });
  }

  private showDeath(): void {
    const [, title, hint] = this.deathLayer.list as [unknown, Phaser.GameObjects.Text, Phaser.GameObjects.Text];
    title.setText(t('death.title')).setScale(1);
    hint.setText(this.gs.world.player.shards > 0 ? t('death.hint') : '').setScale(1);
    const fit = (o: Phaser.GameObjects.Text) => Math.min(1, (this.L.width * 0.78) / Math.max(1, o.width));
    const titleFit = fit(title);
    hint.setScale(fit(hint));
    this.deathLayer.setVisible(true).setAlpha(0);
    title.setScale(titleFit * 1.15);
    this.tweens.add({ targets: this.deathLayer, alpha: 1, duration: 900, delay: 300 });
    this.tweens.add({ targets: title, scale: titleFit, duration: 2200, delay: 300, ease: 'Sine.easeOut' });
  }

  private hideDeath(): void {
    this.tweens.add({ targets: this.deathLayer, alpha: 0, duration: 600, onComplete: () => this.deathLayer.setVisible(false) });
  }

  toast(text: string): void {
    this.tweens.killTweensOf(this.toastText);
    this.toastText.setText(text).setAlpha(0).setY(this.L.height * 0.22 + 10);
    this.tweens.add({ targets: this.toastText, alpha: 1, y: this.L.height * 0.22, duration: 250 });
    this.tweens.add({ targets: this.toastText, alpha: 0, duration: 600, delay: 2000 });
  }

  /** Small "+N" rising next to the shard counter. */
  popup(text: string): void {
    if (text === '+0') return;
    const s = this.L.scale;
    const p = this.add.text(this.L.hud.x + 60 * s, this.L.hud.y + 54 * s, text, textStyle(16 * s, '#bfe3ef'));
    this.tweens.add({ targets: p, y: p.y - 26 * s, alpha: 0, duration: 1200, ease: 'Sine.easeOut', onComplete: () => p.destroy() });
  }

  update(time: number): void {
    const cam = this.gs.cameras.main;
    this.fog.tilePositionX = cam.scrollX * 0.35 + time * 0.008;
    this.fog.tilePositionY = cam.scrollY * 0.35 + time * 0.003;
    this.drawBars();
    this.drawQuickSlot();
    this.drawBossBar();
    this.drawShardMarker();
  }

  /** An arrow at the screen edge toward dropped shards, with the distance in metres. */
  private drawShardMarker(): void {
    const g = this.markerGfx.clear();
    const d = this.gs.world.droppedShards;
    const cam = this.gs.cameras.main;
    const s = this.L.scale;
    const v = cam.worldView;
    const m = d && !this.gs.dying ? edgeMarker({ x: v.x, y: v.y, w: v.width, h: v.height }, d.pos, (34 * s) / cam.zoom) : null;
    if (!d || !m) {
      this.markerText.setVisible(false);
      return;
    }
    const x = (m.x - cam.worldView.x) * cam.zoom;
    const y = (m.y - cam.worldView.y) * cam.zoom;
    const r = 13 * s;
    const tip = (k: number, a: number) => ({ x: x + Math.cos(m.angle + a) * r * k, y: y + Math.sin(m.angle + a) * r * k });
    const p0 = tip(1, 0);
    const p1 = tip(0.8, 2.5);
    const p2 = tip(0.8, -2.5);
    g.fillStyle(0x0d0b0a, 0.55).fillCircle(x, y, r * 1.25);
    g.fillStyle(0xbfe3ef, 0.95).fillTriangle(p0.x, p0.y, p1.x, p1.y, p2.x, p2.y);
    // the distance sits on the inner side of the arrow
    const tx = x - Math.cos(m.angle) * r * 2.3;
    const ty = y - Math.sin(m.angle) * r * 2.3;
    this.markerText
      .setVisible(true)
      .setFontSize(Math.round(14 * s))
      .setPosition(tx, ty)
      .setText(t('hud.meters', { n: metersTo(this.gs.pos, d.pos) }));
  }

  private drawQuickSlot(): void {
    const L = this.L;
    const s = L.scale;
    const inv = this.gs.world.player.inv;
    const id = inv.equipped.quick;
    const n = id ? inv.consumables[id] ?? 0 : 0;
    const size = 34 * s;
    // touch: next to the item button is enough; place the slot under the counters on every layout
    const x = L.hud.x;
    const y = L.hud.y + 58 * s;
    const g = this.quickBox.clear();
    if (L.touch) {
      // on touch the ITEM button carries the icon and count
      this.touch.setQuickItem(id ? QUICK_TEX[id] : null, n);
      this.quickIcon.setVisible(false);
      this.quickCount.setText('');
      return;
    }
    g.fillStyle(C.ink, 0.7).fillRect(x, y, size, size);
    g.lineStyle(1.5, C.frame, id ? 0.8 : 0.35).strokeRect(x, y, size, size);
    if (!id) {
      this.quickIcon.setVisible(false);
      this.quickCount.setText('');
      return;
    }
    const tex = QUICK_TEX[id];
    this.quickIcon.setTexture(tex).setVisible(true).setPosition(x + size / 2, y + size / 2).setRotation(id === 'throwingKnife' ? -Math.PI / 4 : 0);
    const fit = (size * 0.8) / Math.max(this.quickIcon.width, this.quickIcon.height);
    this.quickIcon.setScale(Math.min(fit, (1.6 * s) / RES)).setAlpha(n > 0 ? 1 : 0.35);
    this.quickCount.setFontSize(Math.round(14 * s)).setPosition(x + size - 2, y + size + 2).setText(String(n));
  }

  private drawBossBar(): void {
    const g = this.bossGfx.clear();
    const boss = this.gs.namedFoe();
    if (!boss || this.gs.dying) {
      this.bossName.setText('');
      this.bossLag = 1;
      return;
    }
    const L = this.L;
    const b = L.bossBar;
    const h = 9 * L.scale;
    const k = Math.max(0, boss.brain.hp / boss.brain.def.hp);
    this.bossLag = this.bossLag > k ? Math.max(k, this.bossLag - 0.004) : k;
    const x = b.x - b.w / 2;
    g.fillStyle(C.ink, 0.85).fillRect(x - 2, b.y - 2, b.w + 4, h + 4);
    g.fillStyle(C.hpLag, 1).fillRect(x, b.y, b.w * this.bossLag, h);
    g.fillStyle(C.hp, 1).fillRect(x, b.y, b.w * k, h);
    g.lineStyle(1, C.frame, 0.7).strokeRect(x - 2, b.y - 2, b.w + 4, h + 4);
    this.bossName.setFontSize(Math.round(16 * L.scale)).setPosition(b.x, b.y - 4).setText(t(`enemy.${boss.kind}`));
  }

  private drawBars(): void {
    const L = this.L;
    const f = this.gs.fsm;
    const st = this.gs.stamina;
    const g = this.bars.clear();
    const s = L.scale;
    const x = L.hud.x;
    let y = L.hud.y;
    const hpW = L.hud.barW * Math.min(1.25, f.maxHp / 100) * 0.8;
    const stW = L.hud.barW * Math.min(1.25, st.max / 80) * 0.8;
    const hpK = Math.max(0, f.hp / f.maxHp);
    this.hpLag = this.hpLag > hpK ? Math.max(hpK, this.hpLag - 0.006) : hpK;
    const bar = (w: number, h: number, k: number, color: number, lag?: number) => {
      g.fillStyle(C.ink, 0.85).fillRect(x - 2, y - 2, w + 4, h + 4);
      if (lag !== undefined) g.fillStyle(C.hpLag, 1).fillRect(x, y, w * lag, h);
      g.fillStyle(color, 1).fillRect(x, y, w * k, h);
      g.lineStyle(1, C.frame, 0.6).strokeRect(x - 2, y - 2, w + 4, h + 4);
    };
    bar(hpW, 10 * s, hpK, C.hp, this.hpLag);
    y += 16 * s;
    bar(stW, 6 * s, Math.max(0, st.value / st.max), C.stamina);
    y += 16 * s;

    // flask icon + count
    const fi = this.flaskIcon.clear();
    const fx = x + 8 * s;
    const fy = y + 10 * s;
    fi.fillStyle(C.ink, 1).fillCircle(fx, fy + 3 * s, 7 * s).fillRect(fx - 3 * s, fy - 9 * s, 6 * s, 8 * s);
    fi.fillStyle(f.flasks > 0 ? 0xe8742a : 0x4a4743, 1).fillCircle(fx, fy + 3 * s, 5.5 * s);
    fi.fillStyle(0xc9b99b, 1).fillRect(fx - 2 * s, fy - 10 * s, 4 * s, 3 * s);
    this.flaskText.setPosition(x + 20 * s, y).setText(t('hud.flasks', { n: f.flasks }));

    // shards (counting animation)
    const target = this.gs.world.player.shards;
    if (this.shownShards !== target) {
      const d = target - this.shownShards;
      this.shownShards += Math.sign(d) * Math.max(1, Math.ceil(Math.abs(d) * 0.12));
    }
    this.shardText.setPosition(x + 60 * s, y).setText(`◆ ${this.shownShards}`);
  }
}
