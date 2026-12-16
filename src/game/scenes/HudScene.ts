import Phaser from 'phaser';
import type { Layout } from '../layout';
import type { GameScene } from './GameScene';

/** Screen-space layer above the world: vignette, fog, bars. Filled in further by later tasks. */
export class HudScene extends Phaser.Scene {
  private game_!: GameScene;
  private vignette!: Phaser.GameObjects.Image;
  private fog!: Phaser.GameObjects.TileSprite;

  constructor() {
    super('hud');
  }

  create(): void {
    this.game_ = this.scene.get('game') as GameScene;
    this.fog = this.add.tileSprite(0, 0, 10, 10, 'fog').setOrigin(0).setAlpha(0.8);
    this.vignette = this.add.image(0, 0, 'vignette').setOrigin(0);
    this.game_.events.on('layout', this.onLayout, this);
    this.events.once('shutdown', () => this.game_.events.off('layout', this.onLayout, this));
    this.onLayout(this.game_.layout);
  }

  private onLayout(L: Layout): void {
    this.fog.setSize(L.width, L.height);
    this.vignette.setDisplaySize(L.width, L.height);
  }

  update(time: number): void {
    const cam = this.game_.cameras.main;
    this.fog.tilePositionX = cam.scrollX * 0.35 + time * 0.008;
    this.fog.tilePositionY = cam.scrollY * 0.35 + time * 0.003;
  }
}
