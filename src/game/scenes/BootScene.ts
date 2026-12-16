import Phaser from 'phaser';
import { generateEnvironmentTextures } from '../art/environment';
import { generatePaperTextures } from '../art/paper';

export class BootScene extends Phaser.Scene {
  constructor() {
    super('boot');
  }

  create(): void {
    generatePaperTextures(this);
    generateEnvironmentTextures(this);
    const next = (this.registry.get('nextScene') as string | undefined) ?? 'title';
    this.scene.start(next);
  }
}
