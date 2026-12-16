import Phaser from 'phaser';

class PlaceholderScene extends Phaser.Scene {
  constructor() {
    super('placeholder');
  }
  create(): void {
    const { width, height } = this.scale;
    this.add.circle(width / 2, height / 2, 40, 0xe8742a);
  }
}

new Phaser.Game({
  type: Phaser.AUTO,
  parent: 'game',
  backgroundColor: '#0d0b0a',
  scale: { mode: Phaser.Scale.RESIZE, width: window.innerWidth, height: window.innerHeight },
  physics: { default: 'arcade', arcade: { gravity: { x: 0, y: 0 } } },
  input: { activePointers: 4 },
  scene: [PlaceholderScene],
});
