import Phaser from 'phaser';
export { getTopSafeInset } from '../platform/wxAdapter.ts';

export const FONT_FAMILY =
  "-apple-system, 'PingFang SC', 'Hiragino Sans GB', 'Microsoft YaHei', 'Helvetica Neue', sans-serif";

export function getTextResolution(): number {
  if (typeof window === 'undefined') return 2;
  return Math.min(Math.max(window.devicePixelRatio || 2, 2), 3);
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
