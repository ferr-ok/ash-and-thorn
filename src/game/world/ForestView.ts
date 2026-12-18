import Phaser from 'phaser';
import { mulberry32 } from '../art/canvas';
import { RES } from '../art/palette';
import { TILE, isBlocked, tileAt, tileCenter, type MapData } from '../../core/map';

const TILESET = ['tile_ground_0', 'tile_ground_1', 'tile_ground_2', 'tile_ground_3', 'tile_canopy', 'tile_water', 'tile_thicket'];
const IDX_CANOPY = 4;
const IDX_WATER = 5;
const IDX_THICKET = 6;

interface TreeSprite {
  img: Phaser.GameObjects.Image;
  x: number;
  y: number;
}

/** Renders the static forest: tilemap ground, trees on the edges, decorations, gates. */
export class ForestView {
  private trees: TreeSprite[] = [];
  readonly gates: Phaser.GameObjects.Image[] = [];

  constructor(private scene: Phaser.Scene, private map: MapData) {
    this.buildTileset();
    this.buildGround();
    this.buildTrees();
    this.buildDecor();
    this.buildGates();
    this.buildFarm();
  }

  /** Huts stand over each 'H' block; every 'P' tile gets a row of stakes. */
  private buildFarm(): void {
    const seen = new Set<string>();
    for (let y = 0; y < this.map.height; y++)
      for (let x = 0; x < this.map.width; x++) {
        const c = this.map.tiles[y][x];
        if (c === 'P') {
          const t = tileCenter({ x, y });
          this.scene.add.image(t.x, t.y + 22, 'palisade').setScale(1 / RES).setDepth(t.y + 22);
        }
        if (c !== 'H' || seen.has(`${x},${y}`)) continue;
        // the hut's block: extend right and down while still 'H'
        let w = 0;
        while (tileAt(this.map, { x: x + w, y }) === 'H') w++;
        let h = 0;
        while (tileAt(this.map, { x, y: y + h }) === 'H') h++;
        for (let dy = 0; dy < h; dy++) for (let dx = 0; dx < w; dx++) seen.add(`${x + dx},${y + dy}`);
        const cx = (x + w / 2) * TILE;
        const bottom = (y + h) * TILE;
        const img = this.scene.add.image(cx, bottom, 'hut').setOrigin(0.5, 0.97).setDepth(bottom);
        img.setScale(((w * TILE) / 196) / RES * 1.02, ((h * TILE + 20) / 196) / RES);
      }
  }

  private buildTileset(): void {
    if (this.scene.textures.exists('tileset')) return;
    const size = TILE * RES;
    const canvas = document.createElement('canvas');
    canvas.width = size * TILESET.length;
    canvas.height = size;
    const ctx = canvas.getContext('2d')!;
    TILESET.forEach((key, i) => {
      if (i === IDX_THICKET) ctx.drawImage(this.scene.textures.get('tile_ground_1').getSourceImage() as CanvasImageSource, i * size, 0);
      ctx.drawImage(this.scene.textures.get(key).getSourceImage() as CanvasImageSource, i * size, 0);
    });
    this.scene.textures.addCanvas('tileset', canvas);
  }

  private buildGround(): void {
    const rnd = mulberry32(7);
    const data: number[][] = this.map.tiles.map((row) =>
      [...row].map((c) => {
        if (c === '#') return IDX_CANOPY;
        if (c === '~') return IDX_WATER;
        if (c === ',') return IDX_THICKET;
        return Math.floor(rnd() * 4);
      }),
    );
    const size = TILE * RES;
    const tm = this.scene.make.tilemap({ data, tileWidth: size, tileHeight: size });
    const ts = tm.addTilesetImage('tileset', 'tileset', size, size, 0, 0)!;
    const layer = tm.createLayer(0, ts, 0, 0)!;
    layer.setScale(1 / RES).setDepth(-100000);
  }

  private nearWalkable(x: number, y: number, d: number): boolean {
    for (let dy = -d; dy <= d; dy++)
      for (let dx = -d; dx <= d; dx++) {
        const c = tileAt(this.map, { x: x + dx, y: y + dy });
        if (c === '.' || c === ',' || c === 'G') return true;
      }
    return false;
  }

  private buildTrees(): void {
    const rnd = mulberry32(11);
    for (let y = 0; y < this.map.height; y++)
      for (let x = 0; x < this.map.width; x++) {
        if (this.map.tiles[y][x] !== '#') continue;
        const edge = this.nearWalkable(x, y, 1);
        const near = edge || this.nearWalkable(x, y, 2);
        if (!near || (!edge && rnd() > 0.45) || (edge && rnd() > 0.85)) continue;
        const c = tileCenter({ x, y });
        const px = c.x + (rnd() - 0.5) * 24;
        const py = c.y + (rnd() - 0.5) * 16;
        const isFir = rnd() < 0.4;
        const key = isFir ? `fir_${Math.floor(rnd() * 2)}` : `tree_${Math.floor(rnd() * 3)}`;
        const img = this.scene.add.image(px, py, key).setOrigin(0.5, isFir ? 0.97 : 0.96);
        const s = (0.85 + rnd() * 0.35) / RES;
        img.setScale(rnd() < 0.5 ? s : -s, s).setDepth(py);
        this.trees.push({ img, x: px, y: py });
      }
    // a few lone pillars in the boss arena
    const a = this.map.bossArena.rect;
    for (let y = a.y; y < a.y + a.h; y++)
      for (let x = a.x; x < a.x + a.w; x++)
        if (this.map.tiles[y][x] === '#') {
          const c = tileCenter({ x, y });
          this.scene.add.image(c.x, c.y + 24, 'pillar').setScale(1 / RES).setOrigin(0.5, 0.95).setDepth(c.y + 24);
        }
  }

  private buildDecor(): void {
    const rnd = mulberry32(23);
    const reserved = new Set(
      [...this.map.items, ...this.map.enemies, ...this.map.bonfires, ...this.map.chests, ...this.map.fragments].map((p) => `${p.tile.x},${p.tile.y}`),
    );
    reserved.add(`${this.map.playerStart.x},${this.map.playerStart.y}`);
    for (let y = 0; y < this.map.height; y++)
      for (let x = 0; x < this.map.width; x++) {
        if (this.map.tiles[y][x] !== '.' || reserved.has(`${x},${y}`)) continue;
        const roll = rnd();
        if (roll > 0.07) continue;
        const c = tileCenter({ x, y });
        const px = c.x + (rnd() - 0.5) * 40;
        const py = c.y + (rnd() - 0.5) * 40;
        const key = roll < 0.045 ? `bush_${Math.floor(rnd() * 3)}` : `rock_${Math.floor(rnd() * 3)}`;
        this.scene.add.image(px, py, key).setScale(1 / RES).setOrigin(0.5, 0.9).setDepth(py);
      }
  }

  private buildGates(): void {
    for (let y = 0; y < this.map.height; y++)
      for (let x = 0; x < this.map.width; x++)
        if (this.map.tiles[y][x] === 'G') {
          const c = tileCenter({ x, y });
          const img = this.scene.add.image(c.x, c.y + 30, 'gate').setScale(1 / RES).setOrigin(0.5, 0.95).setDepth(c.y + 30);
          img.setVisible(false);
          this.gates.push(img);
        }
  }

  setGateClosed(closed: boolean): void {
    for (const g of this.gates) {
      if (closed && !g.visible) {
        g.setVisible(true).setAlpha(0).setScale(1 / RES, 0.2 / RES);
        this.scene.tweens.add({ targets: g, alpha: 1, scaleY: 1 / RES, duration: 350, ease: 'Back.easeOut' });
      } else if (!closed) g.setVisible(false);
    }
  }

  /** Trees between the camera and the hero turn see-through. */
  fadeTreesNear(px: number, py: number): void {
    for (const t of this.trees) {
      const behind = py < t.y && py > t.y - 150 && Math.abs(px - t.x) < 56;
      const target = behind ? 0.4 : 1;
      if (t.img.alpha !== target) t.img.setAlpha(t.img.alpha + (target - t.img.alpha) * 0.25);
      if (Math.abs(t.img.alpha - target) < 0.02) t.img.setAlpha(target);
    }
  }
}

export function isBlockedTile(map: MapData, gateClosed: boolean) {
  return (tx: number, ty: number): boolean => {
    return isBlocked(map, { x: tx, y: ty }, gateClosed);
  };
}
