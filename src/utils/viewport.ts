import Phaser from 'phaser';
import { GAME_HEIGHT, GAME_WIDTH } from '../config/constants.ts';
import { getWxViewportMetrics, isWeChatMiniGame } from '../platform/wxAdapter.ts';

export interface LogicalViewport {
  active: boolean;
  physicalWidth: number;
  physicalHeight: number;
  viewX: number;
  viewY: number;
  viewW: number;
  viewH: number;
  zoom: number;
  baseScrollX: number;
  baseScrollY: number;
}

export function computeLogicalViewport(
  physicalWidth: number,
  physicalHeight: number,
  isWx: boolean
): LogicalViewport {
  if (!isWx) {
    return {
      active: false,
      physicalWidth: GAME_WIDTH,
      physicalHeight: GAME_HEIGHT,
      viewX: 0,
      viewY: 0,
      viewW: GAME_WIDTH,
      viewH: GAME_HEIGHT,
      zoom: 1,
      baseScrollX: 0,
      baseScrollY: 0
    };
  }

  const w = Math.max(1, physicalWidth);
  const h = Math.max(1, physicalHeight);
  const zoom = Math.min(w / GAME_WIDTH, h / GAME_HEIGHT);
  const viewW = Math.round(GAME_WIDTH * zoom);
  const viewH = Math.round(GAME_HEIGHT * zoom);
  const viewX = Math.round((w - viewW) / 2);
  const viewY = Math.round((h - viewH) / 2);
  const baseScrollX = (GAME_WIDTH - viewW) / 2;
  const baseScrollY = (GAME_HEIGHT - viewH) / 2;

  return {
    active: true,
    physicalWidth: w,
    physicalHeight: h,
    viewX,
    viewY,
    viewW,
    viewH,
    zoom,
    baseScrollX,
    baseScrollY
  };
}

export function applySceneViewport(scene: Phaser.Scene): LogicalViewport {
  const isWx = isWeChatMiniGame();
  const wxMetrics = getWxViewportMetrics();
  const physicalW = scene.scale.width || wxMetrics?.physicalWidth || GAME_WIDTH;
  const physicalH = scene.scale.height || wxMetrics?.physicalHeight || GAME_HEIGHT;
  const vp = computeLogicalViewport(physicalW, physicalH, isWx);

  if (vp.active) {
    const cam = scene.cameras.main;
    cam.setViewport(vp.viewX, vp.viewY, vp.viewW, vp.viewH);
    cam.setZoom(vp.zoom);
    cam.setScroll(vp.baseScrollX, vp.baseScrollY);
  }

  return vp;
}

export function canvasToLogicalPoint(
  vp: LogicalViewport,
  canvasX: number,
  canvasY: number
): { x: number; y: number } {
  if (!vp.active) {
    return { x: canvasX, y: canvasY };
  }
  return {
    x: (canvasX - vp.viewX) / vp.zoom,
    y: (canvasY - vp.viewY) / vp.zoom
  };
}
