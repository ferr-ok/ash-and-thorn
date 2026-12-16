import Phaser from 'phaser';
import { BootScene } from './game/scenes/BootScene';
import { ArtPreviewScene } from './game/scenes/ArtPreviewScene';

const params = new URLSearchParams(location.search);
const scenes: Phaser.Types.Scenes.SceneType[] = [BootScene];
if (import.meta.env.DEV && params.get('preview') === 'art') scenes.push(ArtPreviewScene);

const game = new Phaser.Game({
  type: Phaser.AUTO,
  parent: 'game',
  backgroundColor: '#0d0b0a',
  scale: { mode: Phaser.Scale.RESIZE, width: window.innerWidth, height: window.innerHeight },
  physics: { default: 'arcade', arcade: { gravity: { x: 0, y: 0 } } },
  input: { activePointers: 4 },
  render: { antialias: true },
  scene: scenes,
});

if (params.get('preview') === 'art') game.registry.set('nextScene', 'artPreview');
