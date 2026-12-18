/** Pure screen layout: no Phaser imports so it can be unit-tested. */
export type ButtonId = 'attack' | 'roll' | 'block' | 'flask' | 'item' | 'interact' | 'menu' | 'bag' | 'map';

export interface ButtonSpec {
  id: ButtonId;
  x: number;
  y: number;
  r: number;
}

export interface Insets {
  top: number;
  bottom: number;
  left: number;
  right: number;
}

export interface Layout {
  width: number;
  height: number;
  zoom: number;
  touch: boolean;
  scale: number;
  joystickZone: { x: number; y: number; w: number; h: number };
  buttons: ButtonSpec[];
  hud: { x: number; y: number; barW: number };
  bossBar: { x: number; y: number; w: number };
  safe: Insets;
}

const NO_INSETS: Insets = { top: 0, bottom: 0, left: 0, right: 0 };
export const TILES_ON_SHORT_SIDE = 7.5;

export function computeLayout(width: number, height: number, touch: boolean, safe: Insets = NO_INSETS): Layout {
  const s = Math.min(1.3, Math.max(0.8, Math.min(width, height) / 390));
  const zoom = Math.min(width, height) / (TILES_ON_SHORT_SIDE * 64);
  const menu: ButtonSpec = { id: 'menu', x: width - safe.right - 28 * s, y: safe.top + 28 * s, r: 20 * s };
  const bag: ButtonSpec = { id: 'bag', x: menu.x - 50 * s, y: menu.y, r: 20 * s };
  // shown only once a map fragment is found (TouchControls decides visibility)
  const map: ButtonSpec = { id: 'map', x: bag.x - 50 * s, y: menu.y, r: 20 * s };
  const buttons: ButtonSpec[] = [menu, bag, map];
  if (touch) {
    const ax = width - safe.right - 62 * s;
    const ay = height - safe.bottom - 74 * s;
    buttons.push(
      { id: 'attack', x: ax, y: ay, r: 42 * s },
      { id: 'roll', x: ax - 100 * s, y: ay + 22 * s, r: 32 * s },
      { id: 'block', x: ax - 8 * s, y: ay - 100 * s, r: 30 * s },
      { id: 'flask', x: ax - 92 * s, y: ay - 72 * s, r: 24 * s },
      { id: 'item', x: ax - 78 * s, y: ay - 140 * s, r: 24 * s },
      { id: 'interact', x: ax - 10 * s, y: ay - 180 * s, r: 28 * s },
    );
  }
  const barW = Math.min(240, width * 0.5);
  return {
    width,
    height,
    zoom,
    touch,
    scale: s,
    joystickZone: { x: 0, y: height * 0.3, w: width * 0.45, h: height * 0.7 },
    buttons,
    hud: { x: 14 + safe.left, y: 14 + safe.top, barW },
    bossBar: { x: width / 2, y: touch ? height * 0.12 + safe.top : height - 60 - safe.bottom, w: Math.min(520, width * 0.8) },
    safe,
  };
}
