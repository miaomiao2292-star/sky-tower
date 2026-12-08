import Phaser from 'phaser';
export { getTopSafeInset } from '../platform/wxAdapter.ts';

export const FONT_FAMILY =
  "-apple-system, 'PingFang SC', 'Hiragino Sans GB', 'Microsoft YaHei', 'Helvetica Neue', sans-serif";

export function getTextResolution(): number {
  return 2;
}

export function createCrispText(
  scene: Phaser.Scene,
  x: number,
  y: number,
  text: string | string[],
  style: Phaser.Types.GameObjects.Text.TextStyle = {}
): Phaser.GameObjects.Text {
  return scene.add.text(x, y, text, {
    fontFamily: FONT_FAMILY,
    resolution: getTextResolution(),
    ...style
  });
}
