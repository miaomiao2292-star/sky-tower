import Phaser from 'phaser';
import { GAME_HEIGHT, GAME_WIDTH } from './config/constants.ts';
import {
  getPrimaryCanvas,
  getWxViewportMetrics,
  initWxShare,
  isWeChatMiniGame
} from './platform/wxAdapter.ts';
import BootScene from './scenes/BootScene.ts';
import CityScene from './scenes/CityScene.ts';
import HudScene from './scenes/HudScene.ts';
import MenuScene from './scenes/MenuScene.ts';
import PlayScene from './scenes/PlayScene.ts';
import { readBestRecord } from './utils/storage.ts';

const isWx = isWeChatMiniGame();
const primaryCanvas = isWx ? getPrimaryCanvas() : null;
const wxMetrics = isWx ? getWxViewportMetrics() : null;
const canvasW = primaryCanvas?.width || wxMetrics?.physicalWidth || GAME_WIDTH;
const canvasH = primaryCanvas?.height || wxMetrics?.physicalHeight || GAME_HEIGHT;

const config: Phaser.Types.Core.GameConfig = {
  type: isWx ? Phaser.WEBGL : Phaser.AUTO,
  ...(isWx
    ? {
        customEnvironment: true,
        canvas: primaryCanvas ?? undefined,
        autoFocus: false,
        audio: { noAudio: true },
        input: {
          touch: true,
          mouse: false
        }
      }
    : {
        parent: 'game'
      }),
  width: isWx ? canvasW : GAME_WIDTH,
  height: isWx ? canvasH : GAME_HEIGHT,
  backgroundColor: '#080e1a',
  render: {
    antialias: true,
    pixelArt: false,
    roundPixels: false
  },
  scale: isWx
    ? {
        mode: Phaser.Scale.NONE,
        width: canvasW,
        height: canvasH,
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
