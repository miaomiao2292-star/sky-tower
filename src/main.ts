import Phaser from 'phaser';
import { GAME_HEIGHT, GAME_WIDTH } from './config/constants.ts';
import { getPrimaryCanvas, initWxShare, isWeChatMiniGame } from './platform/wxAdapter.ts';
import BootScene from './scenes/BootScene.ts';
import CityScene from './scenes/CityScene.ts';
import HudScene from './scenes/HudScene.ts';
import MenuScene from './scenes/MenuScene.ts';
import PlayScene from './scenes/PlayScene.ts';
import { readBestRecord } from './utils/storage.ts';

const isWx = isWeChatMiniGame();

const config: Phaser.Types.Core.GameConfig = {
  type: isWx ? Phaser.WEBGL : Phaser.AUTO,
  ...(isWx
    ? {
        customEnvironment: true,
        canvas: getPrimaryCanvas() ?? undefined,
        audio: { noAudio: true }
      }
    : {
        parent: 'game'
      }),
  width: GAME_WIDTH,
  height: GAME_HEIGHT,
  backgroundColor: '#080e1a',
  render: {
    antialias: true,
    pixelArt: false,
    roundPixels: false
  },
  scale: isWx
    ? {
        mode: Phaser.Scale.NONE,
        autoCenter: Phaser.Scale.NO_CENTER
      }
    : {
        mode: Phaser.Scale.FIT,
        autoCenter: Phaser.Scale.CENTER_BOTH
      },
  scene: [BootScene, MenuScene, CityScene, PlayScene, HudScene]
};

const game = new Phaser.Game(config);
try {
  Object.assign(window, { game });
} catch {
  // Ignore if host Window is non-extensible
}
initWxShare(() => readBestRecord().bestFloors);
