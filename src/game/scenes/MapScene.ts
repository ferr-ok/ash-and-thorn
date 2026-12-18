import Phaser from 'phaser';
import { t } from '../../core/i18n';
import { tileAt } from '../../core/map';
import { mapMarkers, revealedTiles } from '../../core/mapView';
import { blocker } from '../ui/widgets';
import { textStyle } from '../ui/style';
import type { GameScene } from './GameScene';

const PAPER = 0xe8dcc4;
const PAPER_DARK = 0xc9b99b;
const FOG = 0x3a352d;
const COLORS: Record<string, number> = {
  '.': 0xd8c8a8,
  ',': 0xa8b48a,
  '~': 0x5f7f86,
  '#': 0x4a5a3e,
  H: 0x6b4a2e,
  P: 0x7a5a3a,
  G: 0x7a4a4a,
};

/**
 * The forest map, revealed region by region as fragments are found.
 * The world keeps running underneath, as with the bag. M, Esc or a tap closes it.
 */
export class MapScene extends Phaser.Scene {
  private gs!: GameScene;
  /** Paper and tiles: drawn on open, on resize and when a fragment is found. */
  private base!: Phaser.GameObjects.Graphics;
  /** Bonfires, shards and the hero: redrawn a few times a second. */
  private marks!: Phaser.GameObjects.Graphics;
  private title!: Phaser.GameObjects.Text;
  private hint!: Phaser.GameObjects.Text;
  private frame = { x0: 0, y0: 0, ts: 1 };

  constructor() {
    super('worldmap');
  }

  create(): void {
    this.gs = this.scene.get('game') as GameScene;
    const shade = blocker(this, 0.6);
    shade.on('pointerup', () => this.close());
    this.base = this.add.graphics();
    this.marks = this.add.graphics();
    this.title = this.add.text(0, 0, t('map.title'), textStyle(24, '#e8dcc4', { letterSpacing: 3 })).setOrigin(0.5);
    this.hint = this.add.text(0, 0, t('map.hint'), textStyle(14, '#c9b99b')).setOrigin(0.5, 0);
    this.drawBase();
    this.scale.on('resize', this.drawBase, this);
    this.gs.events.on('worldChanged', this.drawBase, this);
    this.events.once('shutdown', () => {
      this.scale.off('resize', this.drawBase, this);
      this.gs.events.off('worldChanged', this.drawBase, this);
    });
    // M is a toggle handled by the game scene; Esc is also caught there first, this is a fallback
    this.input.keyboard!.on('keydown-ESC', () => this.close());
  }

  update(): void {
    // the hero keeps moving underneath
    if (this.game.getFrame() % 10 === 0) this.drawMarks();
  }

  close(): void {
    this.scene.stop();
  }

  private drawBase(): void {
    const map = this.gs.map;
    const W = this.scale.width;
    const H = this.scale.height;
    const s = this.gs.layout.scale;
    // the title sits below the corner buttons (menu, bag, map) so they never overlap
    const head = 88 * s;
    const pad = 16 * s;
    const ts = Math.max(2, Math.floor(Math.min((W - 2 * pad) / map.width, (H - head - 2 * pad - 24 * s) / map.height)));
    const mw = ts * map.width;
    const mh = ts * map.height;
    const x0 = Math.round((W - mw) / 2);
    const y0 = Math.round(head + (H - head - mh - 24 * s) / 2);
    this.frame = { x0, y0, ts };

    const g = this.base.clear();
    g.fillStyle(PAPER, 1).fillRect(x0 - 8 * s, y0 - 8 * s, mw + 16 * s, mh + 16 * s);
    g.lineStyle(2 * s, PAPER_DARK, 1).strokeRect(x0 - 8 * s, y0 - 8 * s, mw + 16 * s, mh + 16 * s);
    const open = revealedTiles(map, this.gs.world.mapRegions);
    for (let y = 0; y < map.height; y++) {
      for (let x = 0; x < map.width; x++) {
        const c = open[y][x] ? (COLORS[tileAt(map, { x, y })] ?? COLORS['#']) : FOG;
        g.fillStyle(c, 1).fillRect(x0 + x * ts, y0 + y * ts, ts, ts);
      }
    }
    this.title.setPosition(W / 2, 66 * s).setFontSize(Math.round(24 * s));
    this.hint.setPosition(W / 2, y0 + mh + 12 * s).setFontSize(Math.round(14 * s));
    this.drawMarks();
  }

  private drawMarks(): void {
    const { x0, y0, ts } = this.frame;
    const g = this.marks.clear();
    for (const m of mapMarkers(this.gs.map, this.gs.world, this.gs.pos)) {
      const cx = x0 + (m.tile.x + 0.5) * ts;
      const cy = y0 + (m.tile.y + 0.5) * ts;
      const r = Math.max(4, ts * 0.9);
      if (m.kind === 'bonfireLit') g.fillStyle(0xe8742a, 1).fillCircle(cx, cy, r);
      if (m.kind === 'bonfire') g.lineStyle(2, 0x2b2620, 1).strokeCircle(cx, cy, r);
      if (m.kind === 'shards') {
        g.fillStyle(0xbfe3ef, 1).fillTriangle(cx, cy - r * 1.3, cx - r, cy + r * 0.7, cx + r, cy + r * 0.7);
        g.lineStyle(1.5, 0x14100e, 1).strokeTriangle(cx, cy - r * 1.3, cx - r, cy + r * 0.7, cx + r, cy + r * 0.7);
      }
      if (m.kind === 'player') {
        g.fillStyle(0x14100e, 1).fillCircle(cx, cy, r * 1.1);
        g.fillStyle(0xe8dcc4, 1).fillCircle(cx, cy, r * 0.55);
      }
    }
  }
}
