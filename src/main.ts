import Phaser from 'phaser';
import { BootScene } from './game/scenes/BootScene';
import { ArtPreviewScene } from './game/scenes/ArtPreviewScene';
import { GameScene } from './game/scenes/GameScene';
import { BonfireScene } from './game/scenes/BonfireScene';
import { CreditsScene } from './game/scenes/CreditsScene';
import { HudScene } from './game/scenes/HudScene';
import { InventoryScene } from './game/scenes/InventoryScene';
import { MenuScene } from './game/scenes/MenuScene';
import { MapScene } from './game/scenes/MapScene';
import { TitleScene } from './game/scenes/TitleScene';

const params = new URLSearchParams(location.search);
const scenes: Phaser.Types.Scenes.SceneType[] = [BootScene, TitleScene, GameScene, HudScene, BonfireScene, InventoryScene, MapScene, CreditsScene, MenuScene];
if (import.meta.env.DEV && params.get('preview') === 'art') scenes.push(ArtPreviewScene);

const game = new Phaser.Game({
  type: Phaser.AUTO,
  parent: 'game',
  backgroundColor: '#0d0b0a',
  scale: { mode: Phaser.Scale.RESIZE, width: window.innerWidth, height: window.innerHeight },
  input: { activePointers: 4 },
  render: { antialias: true },
  scene: scenes,
});

game.registry.set('nextScene', params.get('preview') === 'art' ? 'artPreview' : 'title');

if (import.meta.env.DEV) (window as unknown as { __game: Phaser.Game }).__game = game;
