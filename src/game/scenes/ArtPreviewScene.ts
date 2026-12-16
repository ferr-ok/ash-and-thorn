import Phaser from 'phaser';
import { ORIGINS } from '../art/canvas';
import { RES } from '../art/palette';

/** Dev-only: shows every generated texture with its key (open with ?preview=art). */
export class ArtPreviewScene extends Phaser.Scene {
  constructor() {
    super('artPreview');
  }

  create(): void {
    this.cameras.main.setBackgroundColor('#2b2620');
    const q = new URLSearchParams(location.search);
    const zoom = Number(q.get('zoom') ?? 1);
    const only = q.get('only');
    const keys = this.textures.getTextureKeys().filter((k) => !k.startsWith('__') && (!only || k.startsWith(only)));
    let x = 10;
    let y = 10;
    let rowH = 0;
    const maxW = this.scale.width - 10;
    for (const k of keys) {
      const img = this.add.image(0, 0, k).setScale(zoom / RES).setOrigin(0, 0);
      const w = Math.max(img.displayWidth, 60);
      if (x + w > maxW) {
        x = 10;
        y += rowH + 18;
        rowH = 0;
      }
      img.setPosition(x, y);
      const o = ORIGINS[k];
      if (o) this.add.circle(x + img.displayWidth * o[0], y + img.displayHeight * o[1], 1.5, 0xff00ff);
      this.add.text(x, y + img.displayHeight + 2, k, { fontSize: '9px', color: '#e8dcc4' });
      x += w + 12;
      rowH = Math.max(rowH, img.displayHeight);
    }
    this.input.on('wheel', (_p: unknown, _o: unknown, _dx: number, dy: number) => {
      this.cameras.main.scrollY = Math.max(0, this.cameras.main.scrollY + dy);
    });
  }
}
