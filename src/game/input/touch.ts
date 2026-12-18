import Phaser from 'phaser';
import type { Button, InputCollector } from '../../core/input';
import type { ButtonId, ButtonSpec, Layout } from '../layout';

const JOY_RADIUS = 60;
const INK = 0x0d0b0a;
const PAPER = 0xe8dcc4;
const MAX_TOUCHES = 4;

export interface TouchHandlers {
  onMenu(): void;
  onInventory(): void;
  onMap(): void;
  /** First touch of a session (or after keyboard use): switch the game into touch mode. */
  onTouchUsed(): void;
}

const ACTION: Partial<Record<ButtonId, Button>> = {
  attack: 'attack',
  roll: 'roll',
  block: 'block',
  flask: 'flask',
  item: 'item',
  interact: 'interact',
};

/** Always-on corner buttons that also take mouse clicks (the map one once a fragment is found). */
const CORNER = new Set<ButtonId>(['menu', 'bag', 'map']);

interface ButtonView {
  spec: ButtonSpec;
  gfx: Phaser.GameObjects.Graphics;
  icon: Phaser.GameObjects.Graphics;
  zone?: Phaser.GameObjects.Zone;
}

/**
 * Floating joystick on the left, action buttons on the right. Each button tracks
 * its own pointer, so moving, attacking and rolling can happen at the same time.
 * Menu and bag buttons are always shown and also take mouse clicks.
 */
export class TouchControls {
  private buttons = new Map<ButtonId, ButtonView>();
  /** pointer id → the button it is holding */
  private held = new Map<number, ButtonId>();
  private joyId: number | null = null;
  private joyOrigin = { x: 0, y: 0 };
  private joyBase: Phaser.GameObjects.Graphics;
  private joyKnob: Phaser.GameObjects.Graphics;
  private interactVisible = false;
  private mapVisible = false;
  private touchMode = false;
  private itemIcon: Phaser.GameObjects.Image;
  private itemCount: Phaser.GameObjects.Text;

  constructor(
    private scene: Phaser.Scene,
    private collector: InputCollector,
    private layout: Layout,
    private handlers: TouchHandlers,
  ) {
    // pointer 0 is the mouse; make sure there are MAX_TOUCHES touch pointers in total
    const missing = MAX_TOUCHES - (scene.input.manager.pointersTotal - 1);
    if (missing > 0) scene.input.addPointer(missing);
    this.joyBase = scene.add.graphics().setVisible(false);
    this.joyKnob = scene.add.graphics().setVisible(false);
    this.itemIcon = scene.add.image(0, 0, 'item_glint').setVisible(false);
    this.itemCount = scene.add.text(0, 0, '', { fontFamily: 'serif', fontSize: '13px', color: '#e8dcc4', stroke: '#0d0b0a', strokeThickness: 3 }).setOrigin(0.5, 0);
    scene.input.on('pointerdown', this.onDown, this);
    scene.input.on('pointermove', this.onMove, this);
    scene.input.on('pointerup', this.onUp, this);
    scene.input.on('pointerupoutside', this.onUp, this);
    scene.game.events.on('blur', this.releaseAll, this);
    this.relayout(layout);
  }

  get active(): boolean {
    return this.touchMode;
  }

  /** Touch buttons shown (true) or only menu/bag (false). */
  setTouchMode(on: boolean): void {
    if (this.touchMode === on) return;
    this.touchMode = on;
    if (!on) this.releaseAll();
    this.redraw();
  }

  relayout(layout: Layout): void {
    this.layout = layout;
    for (const b of this.buttons.values()) {
      b.gfx.destroy();
      b.icon.destroy();
      b.zone?.destroy();
    }
    this.buttons.clear();
    for (const spec of layout.buttons) {
      const gfx = this.scene.add.graphics();
      const icon = this.scene.add.graphics();
      let zone: Phaser.GameObjects.Zone | undefined;
      if (CORNER.has(spec.id)) {
        // a real interactive object so mouse clicks don't fall through to the game scene as attacks
        zone = this.scene.add.zone(spec.x, spec.y, spec.r * 2, spec.r * 2).setInteractive(
          new Phaser.Geom.Circle(spec.r, spec.r, spec.r),
          Phaser.Geom.Circle.Contains,
        );
        zone.on('pointerup', (p: Phaser.Input.Pointer) => {
          if (p.wasTouch || !this.visible(spec.id)) return;
          this.corner(spec.id);
        });
      }
      this.buttons.set(spec.id, { spec, gfx, icon, zone });
    }
    this.syncMapZone();
    this.itemIcon.setDepth(10);
    this.itemCount.setDepth(10).setFontSize(Math.round(13 * layout.scale));
    this.redraw();
  }

  setMapVisible(v: boolean): void {
    if (this.mapVisible === v) return;
    this.mapVisible = v;
    this.syncMapZone();
    this.redraw();
  }

  /** A hidden map button must not swallow clicks meant as attacks. */
  private syncMapZone(): void {
    const z = this.buttons.get('map')?.zone;
    if (z?.input) z.input.enabled = this.mapVisible;
  }

  private corner(id: ButtonId): void {
    if (id === 'menu') this.handlers.onMenu();
    else if (id === 'bag') this.handlers.onInventory();
    else if (id === 'map') this.handlers.onMap();
  }

  setInteractVisible(v: boolean): void {
    if (this.interactVisible === v) return;
    this.interactVisible = v;
    this.redraw();
  }

  /** Quick-slot icon and count shown on the ITEM button. */
  setQuickItem(texture: string | null, count: number): void {
    const b = this.buttons.get('item');
    if (!b || !texture || !this.touchMode) {
      this.itemIcon.setVisible(false);
      this.itemCount.setText('');
      return;
    }
    const { x, y, r } = b.spec;
    this.itemIcon.setTexture(texture).setVisible(true).setPosition(x, y).setAlpha(count > 0 ? 1 : 0.35);
    this.itemIcon.setScale((r * 1.1) / Math.max(this.itemIcon.width, this.itemIcon.height));
    this.itemCount.setPosition(x, y + r * 0.45).setText(String(count));
  }

  private visible(id: ButtonId): boolean {
    if (id === 'map') return this.mapVisible;
    if (CORNER.has(id)) return true;
    if (!this.touchMode) return false;
    if (id === 'interact') return this.interactVisible;
    return true;
  }

  private redraw(): void {
    for (const [id, b] of this.buttons) {
      const show = this.visible(id);
      b.gfx.setVisible(show);
      b.icon.setVisible(show);
      if (!show) continue;
      this.drawButton(b, [...this.held.values()].includes(id));
    }
    if (!this.touchMode) {
      this.itemIcon.setVisible(false);
      this.itemCount.setText('');
    }
  }

  private drawButton(b: ButtonView, pressed: boolean): void {
    const { x, y, r, id } = b.spec;
    const g = b.gfx.clear();
    g.fillStyle(INK, pressed ? 0.75 : 0.45).fillCircle(x, y, r);
    g.lineStyle(Math.max(1.5, r * 0.06), PAPER, pressed ? 0.95 : 0.55).strokeCircle(x, y, r);
    drawIcon(b.icon.clear(), id, x, y, r, pressed ? 1 : 0.8);
  }

  private hitButton(x: number, y: number): ButtonId | null {
    let best: ButtonId | null = null;
    let bestD = Infinity;
    for (const [id, b] of this.buttons) {
      if (!this.visible(id)) continue;
      const d = Math.hypot(x - b.spec.x, y - b.spec.y);
      // a little slack around each button: thumbs are imprecise
      if (d <= b.spec.r * 1.2 && d < bestD) {
        best = id;
        bestD = d;
      }
    }
    return best;
  }

  private inJoyZone(x: number, y: number): boolean {
    const z = this.layout.joystickZone;
    return x >= z.x && x <= z.x + z.w && y >= z.y && y <= z.y + z.h;
  }

  private onDown(p: Phaser.Input.Pointer): void {
    if (!p.wasTouch) return;
    if (!this.touchMode) {
      this.setTouchMode(true);
      this.handlers.onTouchUsed();
    }
    const now = this.scene.time.now;
    const id = this.hitButton(p.x, p.y);
    if (id) {
      if (CORNER.has(id)) {
        this.held.set(p.id, id);
        this.redraw();
        return;
      }
      const action = ACTION[id];
      if (action) {
        this.held.set(p.id, id);
        this.collector.press(action, now);
        this.redraw();
      }
      return;
    }
    if (this.joyId === null && this.inJoyZone(p.x, p.y)) {
      this.joyId = p.id;
      this.joyOrigin = { x: p.x, y: p.y };
      this.drawJoystick(p.x, p.y);
    }
  }

  private onMove(p: Phaser.Input.Pointer): void {
    if (p.id !== this.joyId) return;
    const R = JOY_RADIUS * this.layout.scale;
    let dx = p.x - this.joyOrigin.x;
    let dy = p.y - this.joyOrigin.y;
    const d = Math.hypot(dx, dy);
    if (d > R) {
      dx = (dx / d) * R;
      dy = (dy / d) * R;
    }
    this.collector.setMove({ x: dx / R, y: dy / R });
    this.drawJoystick(this.joyOrigin.x + dx, this.joyOrigin.y + dy);
  }

  private onUp(p: Phaser.Input.Pointer): void {
    if (p.id === this.joyId) {
      this.joyId = null;
      this.collector.setMove({ x: 0, y: 0 });
      this.joyBase.setVisible(false);
      this.joyKnob.setVisible(false);
      return;
    }
    const id = this.held.get(p.id);
    if (!id) return;
    this.held.delete(p.id);
    if (CORNER.has(id)) this.corner(id);
    else {
      const action = ACTION[id];
      if (action) this.collector.release(action, this.scene.time.now);
    }
    this.redraw();
  }

  private drawJoystick(kx: number, ky: number): void {
    const R = JOY_RADIUS * this.layout.scale;
    const o = this.joyOrigin;
    this.joyBase.clear().setVisible(true)
      .fillStyle(INK, 0.35).fillCircle(o.x, o.y, R)
      .lineStyle(2, PAPER, 0.4).strokeCircle(o.x, o.y, R);
    this.joyKnob.clear().setVisible(true)
      .fillStyle(PAPER, 0.55).fillCircle(kx, ky, R * 0.42)
      .lineStyle(2, INK, 0.7).strokeCircle(kx, ky, R * 0.42);
  }

  releaseAll(): void {
    const now = this.scene.time.now;
    for (const id of this.held.values()) {
      const action = ACTION[id];
      if (action) this.collector.release(action, now);
    }
    this.held.clear();
    if (this.joyId !== null) {
      this.joyId = null;
      this.collector.setMove({ x: 0, y: 0 });
    }
    this.joyBase.setVisible(false);
    this.joyKnob.setVisible(false);
  }

  destroy(): void {
    this.releaseAll();
    this.scene.input.off('pointerdown', this.onDown, this);
    this.scene.input.off('pointermove', this.onMove, this);
    this.scene.input.off('pointerup', this.onUp, this);
    this.scene.input.off('pointerupoutside', this.onUp, this);
    this.scene.game.events.off('blur', this.releaseAll, this);
    for (const b of this.buttons.values()) {
      b.gfx.destroy();
      b.icon.destroy();
      b.zone?.destroy();
    }
    this.joyBase.destroy();
    this.joyKnob.destroy();
    this.itemIcon.destroy();
    this.itemCount.destroy();
  }
}

/** Simple ink-line icons, so no icon font or emoji is needed. */
function drawIcon(g: Phaser.GameObjects.Graphics, id: ButtonId, x: number, y: number, r: number, alpha: number): void {
  const s = r / 30;
  g.lineStyle(Math.max(2, 3 * s), PAPER, alpha);
  switch (id) {
    case 'attack': {
      // sword
      g.lineBetween(x - 13 * s, y + 13 * s, x + 12 * s, y - 12 * s);
      g.lineBetween(x - 15 * s, y + 4 * s, x - 4 * s, y + 15 * s);
      g.fillStyle(PAPER, alpha).fillTriangle(x + 12 * s, y - 12 * s, x + 16 * s, y - 16 * s, x + 9 * s, y - 15 * s);
      break;
    }
    case 'roll': {
      g.beginPath();
      g.arc(x, y, 12 * s, Phaser.Math.DegToRad(200), Phaser.Math.DegToRad(500), false);
      g.strokePath();
      g.fillStyle(PAPER, alpha).fillTriangle(x + 4 * s, y + 8 * s, x + 14 * s, y + 14 * s, x + 4 * s, y + 18 * s);
      break;
    }
    case 'block': {
      g.beginPath();
      g.moveTo(x - 11 * s, y - 12 * s);
      g.lineTo(x + 11 * s, y - 12 * s);
      g.lineTo(x + 10 * s, y + 2 * s);
      g.lineTo(x, y + 14 * s);
      g.lineTo(x - 10 * s, y + 2 * s);
      g.closePath();
      g.strokePath();
      break;
    }
    case 'flask': {
      g.fillStyle(0xe8742a, alpha).fillCircle(x, y + 4 * s, 9 * s);
      g.strokeCircle(x, y + 4 * s, 9 * s);
      g.strokeRect(x - 3.5 * s, y - 12 * s, 7 * s, 8 * s);
      break;
    }
    case 'item':
      // the quick-slot icon is drawn on top by setQuickItem
      g.strokeRect(x - 9 * s, y - 9 * s, 18 * s, 18 * s);
      break;
    case 'interact': {
      g.strokeCircle(x, y, 11 * s);
      g.fillStyle(PAPER, alpha).fillCircle(x, y, 4 * s);
      break;
    }
    case 'menu': {
      for (const dy of [-7, 0, 7]) g.lineBetween(x - 10 * s, y + dy * s, x + 10 * s, y + dy * s);
      break;
    }
    case 'map': {
      // a folded sheet: three panels with a route line
      g.strokeRect(x - 11 * s, y - 8 * s, 22 * s, 16 * s);
      g.lineBetween(x - 4 * s, y - 8 * s, x - 4 * s, y + 8 * s);
      g.lineBetween(x + 4 * s, y - 8 * s, x + 4 * s, y + 8 * s);
      g.lineBetween(x - 8 * s, y + 3 * s, x + 8 * s, y - 3 * s);
      break;
    }
    case 'bag': {
      g.strokeRect(x - 10 * s, y - 5 * s, 20 * s, 15 * s);
      g.beginPath();
      g.arc(x, y - 5 * s, 6 * s, Math.PI, 0, false);
      g.strokePath();
      break;
    }
  }
}
