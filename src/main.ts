import Phaser from 'phaser';
import { GAME_HEIGHT, GAME_WIDTH } from './config/constants.ts';
import BootScene from './scenes/BootScene.ts';
import CityScene from './scenes/CityScene.ts';
import HudScene from './scenes/HudScene.ts';
import MenuScene from './scenes/MenuScene.ts';
import PlayScene from './scenes/PlayScene.ts';

const config: Phaser.Types.Core.GameConfig = {
  type: Phaser.AUTO,
  parent: 'game',
  width: GAME_WIDTH,
  height: GAME_HEIGHT,
  backgroundColor: '#080e1a',
  render: {
    antialias: true,
    pixelArt: false,
    roundPixels: false
  },
  scale: {
    mode: Phaser.Scale.FIT,
    autoCenter: Phaser.Scale.CENTER_BOTH
  },
  scene: [BootScene, MenuScene, CityScene, PlayScene, HudScene]
};

const game = new Phaser.Game(config);
Object.assign(window, { game });
