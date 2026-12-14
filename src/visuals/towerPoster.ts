import {
  BLOCK_HEIGHT,
  BLOCK_WIDTH,
  FACADE_THEMES,
  SKY_ALTITUDE_STOPS,
  type SkyAltitudeStop
} from '../config/constants.ts';
import {
  computeInspectionStatsFromBlocks,
  generateInspectionReport,
  type InspectionReport
} from '../data/inspectionReport.ts';
import {
  type BuildingThemeId,
  getThemeBlockTextureKey,
  getThemeLobbyTextureKey,
  getThemeSkyLobbyTextureKey
} from '../data/themes.ts';
import { type BuildingTier } from '../rules/cityRules.ts';
import { type GameMode } from '../rules/towerSim.ts';
import { roundedRectPath } from '../utils/canvas2d.ts';

export const POSTER_WIDTH = 750;
export const POSTER_HEIGHT = 1200;

export const PREVIEW_WIDTH = 716;
export const PREVIEW_HEIGHT = 408;

const POSTER_FONT =
  "-apple-system, 'PingFang SC', 'Hiragino Sans GB', 'Microsoft YaHei', 'Helvetica Neue', sans-serif";

export interface PosterBlockSnapshot {
  floorIndex: number;
  relOffsetX: number;
  width: number;
  height: number;
  themeIndex: number;
  isGold: boolean;
  isRoof: boolean;
  isSkyLobby: boolean;
  isBonus: boolean;
}

export interface TowerStraightnessAnalysis {
  floorsBuilt: number;
  straightnessScore: number;
  avgStepErrorPx: number;
  maxDriftPx: number;
  maxDriftFloorIndex: number;
  totalSpanPx: number;
  reversals: number;
  verdictTag: string;
  verdictSubtitle: string;
  accentColor: string;
  shareTitle: string;
}

export interface TowerPosterInput {
  mode: GameMode;
  buildingTier?: BuildingTier | null;
  buildingThemeId?: BuildingThemeId;
  buildingName?: string;
  floorsBuilt: number;
  targetFloors?: number | null;
  population: number;
  maxCombo: number;
  stars?: 1 | 2 | 3;
  inspectionReport?: InspectionReport;
  blocks: readonly PosterBlockSnapshot[];
  getTextureSource?: (texKey: string) => CanvasImageSource | null;
}

function clamp(v: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, v));
}

function samplePosterSky(altitude: number): SkyAltitudeStop {
  const stops = SKY_ALTITUDE_STOPS;
  for (let i = stops.length - 1; i >= 0; i--) {
    if (altitude >= stops[i].altitude) {
      return stops[i];
    }
  }
  return stops[0];
}

function resolveBlockTextureKey(
  block: PosterBlockSnapshot,
  mode: GameMode,
  buildingTier?: BuildingTier | null,
  buildingThemeId: BuildingThemeId = 'modern'
): string {
  if (block.floorIndex === 0) {
    return mode !== 'city' ? getThemeLobbyTextureKey(buildingThemeId) : 'lobby-base';
  }
  if (block.isRoof && buildingTier) return `roof-${buildingTier}`;
  if (block.isBonus) return 'block-bonus';
  if (block.isGold) return 'block-gold';
  if (block.isSkyLobby) {
    return mode === 'city' && buildingTier
      ? `city-skylobby-${buildingTier}`
      : getThemeSkyLobbyTextureKey(buildingThemeId);
  }
  if (mode === 'city' && buildingTier) {
    return `city-block-${buildingTier}`;
  }
  return getThemeBlockTextureKey(buildingThemeId, block.themeIndex % FACADE_THEMES.length);
}

export function analyzeTowerStraightness(
  blocks: readonly PosterBlockSnapshot[]
): TowerStraightnessAnalysis {
  const floorsBuilt = Math.max(0, blocks.length - 1);

  if (floorsBuilt === 0) {
    return {
      floorsBuilt: 0,
      straightnessScore: 100,
      avgStepErrorPx: 0,
      maxDriftPx: 0,
      maxDriftFloorIndex: 0,
      totalSpanPx: 0,
      reversals: 0,
      verdictTag: '初出茅庐小地基',
      verdictSubtitle: '「万丈高楼平地起，下次冲更高！」',
      accentColor: '#52c4ff',
      shareTitle: '我在《高空叠楼大师》打下了第一块地基，快来比比谁盖得更直！'
    };
  }

  let sumAbsStep = 0;
  let minX = blocks[0].relOffsetX;
  let maxX = blocks[0].relOffsetX;
  let maxDriftPx = 0;
  let maxDriftFloorIndex = 0;
  let prevSign = 0;
  let reversals = 0;

  for (let i = 1; i < blocks.length; i++) {
    const curX = blocks[i].relOffsetX;
    const prevX = blocks[i - 1].relOffsetX;
    const stepDx = curX - prevX;
    sumAbsStep += Math.abs(stepDx);

    if (curX < minX) minX = curX;
    if (curX > maxX) maxX = curX;

    const absDrift = Math.abs(curX);
    if (absDrift > maxDriftPx) {
      maxDriftPx = absDrift;
      maxDriftFloorIndex = blocks[i].floorIndex;
    }

    if (Math.abs(stepDx) >= 14) {
      const sign = stepDx > 0 ? 1 : -1;
      if (prevSign !== 0 && sign !== prevSign) {
        reversals += 1;
      }
      prevSign = sign;
    }
  }

  const avgStepErrorPx = sumAbsStep / floorsBuilt;
  const totalSpanPx = maxX - minX;
  const stepPenalty = Math.min(68, (avgStepErrorPx / (BLOCK_WIDTH * 0.34)) * 68);
  const spanPenalty = Math.min(32, (totalSpanPx / (BLOCK_WIDTH * 1.15)) * 32);
  const straightnessScore = Math.round(clamp(100 - stepPenalty - spanPenalty, 1, 100));

  let verdictTag = '';
  let verdictSubtitle = '';
  let accentColor = '#7ee6b8';

  if (floorsBuilt < 3) {
    verdictTag = '初出茅庐小地基';
    verdictSubtitle = '「万丈高楼平地起，下次冲更高！」';
    accentColor = '#52c4ff';
  } else if (straightnessScore >= 97) {
    verdictTag = '强迫症天花板';
    verdictSubtitle = '「拿尺子量着盖的？激光级绝对垂直！」';
    accentColor = '#ffe074';
  } else if (straightnessScore >= 88) {
    verdictTag = '天际线直男大师';
    verdictSubtitle = '「笔直如针，风吹不倒的摩天传奇！」';
    accentColor = '#7ee6b8';
  } else if (straightnessScore >= 72) {
    verdictTag = '微倾艺术地标';
    verdictSubtitle = '「恰到好处的建筑弧度，自成一派！」';
    accentColor = '#7cc7ff';
  } else if (straightnessScore >= 52) {
    if (reversals >= 2) {
      verdictTag = '蛇形走位建筑师';
      verdictSubtitle = '「九曲十八弯，这楼怎么还没塌？！」';
    } else {
      verdictTag = '东方比萨斜塔';
      verdictSubtitle = '「牛顿看了直摇头，全靠信仰在支撑！」';
    }
    accentColor = '#ff9a62';
  } else {
    if (reversals >= 3) {
      verdictTag = '抽象派麻花大楼';
      verdictSubtitle = '「弯弯扭扭冲云霄，力学奇迹本人！」';
    } else {
      verdictTag = '逆天斜塔奇迹';
      verdictSubtitle = '「歪到离谱居然立住了，不服来战！」';
    }
    accentColor = '#ff6b8b';
  }

  const shareTitle =
    straightnessScore >= 88
      ? `我在《高空叠楼大师》盖了 ${floorsBuilt} 层，笔直度 ${straightnessScore}%「${verdictTag}」！你能比我更直吗？`
      : straightnessScore >= 60
        ? `我在《高空叠楼大师》盖了 ${floorsBuilt} 层「${verdictTag}」（笔直度 ${straightnessScore}%），快来围观！`
        : `笑死！我在《高空叠楼大师》盖了 ${floorsBuilt} 层「${verdictTag}」（笔直度 ${straightnessScore}%）居然没塌，来比比谁更歪！`;

  return {
    floorsBuilt,
    straightnessScore,
    avgStepErrorPx,
    maxDriftPx,
    maxDriftFloorIndex,
    totalSpanPx,
    reversals,
    verdictTag,
    verdictSubtitle,
    accentColor,
    shareTitle
  };
}

function drawFallbackBlock(
  ctx: CanvasRenderingContext2D,
  block: PosterBlockSnapshot,
  x: number,
  y: number,
  w: number,
  h: number
): void {
  const theme = FACADE_THEMES[block.themeIndex % FACADE_THEMES.length];
  if (block.floorIndex === 0) {
    ctx.fillStyle = '#3f5368';
    ctx.fillRect(x, y, w, h);
    ctx.fillStyle = '#ffe194';
    ctx.fillRect(x + w * 0.14, y + h * 0.35, w * 0.72, h * 0.45);
    return;
  }

  ctx.fillStyle = block.isGold
    ? '#d9a42e'
    : block.isBonus
      ? '#16879c'
      : block.isSkyLobby
        ? '#2e6a9e'
        : theme.glassMid;
  ctx.fillRect(x, y, w, h);

  ctx.fillStyle = block.isGold ? '#fff5c2' : 'rgba(220, 240, 255, 0.32)';
  ctx.fillRect(x, y, w, Math.max(1.5, h * 0.08));

  ctx.fillStyle = 'rgba(255, 224, 152, 0.55)';
  const cols = 4;
  const pad = Math.max(1.5, w * 0.06);
  const cellW = (w - pad * 2) / cols;
  for (let c = 0; c < cols; c++) {
    if ((block.floorIndex + c) % 2 === 0 || block.isSkyLobby || block.isBonus) {
      ctx.fillRect(x + pad + c * cellW + 1, y + h * 0.28, Math.max(1.5, cellW - 2), h * 0.42);
    }
  }
}

export function renderTowerPoster(
  ctx: CanvasRenderingContext2D,
  input: TowerPosterInput
): TowerStraightnessAnalysis {
  const analysis = analyzeTowerStraightness(input.blocks);
  const altitude = input.floorsBuilt * BLOCK_HEIGHT;
  const sky = samplePosterSky(altitude);

  ctx.save();
  ctx.clearRect(0, 0, POSTER_WIDTH, POSTER_HEIGHT);

  // 1. Sky backdrop matching tower altitude
  const skyGrad = ctx.createLinearGradient(0, 0, 0, POSTER_HEIGHT);
  skyGrad.addColorStop(0, sky.topColor);
  skyGrad.addColorStop(0.55, sky.midColor);
  skyGrad.addColorStop(1, sky.bottomColor);
  ctx.fillStyle = skyGrad;
  ctx.fillRect(0, 0, POSTER_WIDTH, POSTER_HEIGHT);

  // Subtle decorative stars / atmospheric glow
  if (altitude >= 1800) {
    ctx.fillStyle = '#ffffff';
    for (let i = 0; i < 42; i++) {
      const sx = ((i * 197 + 43) % (POSTER_WIDTH - 40)) + 20;
      const sy = ((i * 131 + 29) % 720) + 18;
      ctx.globalAlpha = 0.25 + ((i * 7) % 5) * 0.12;
      ctx.beginPath();
      ctx.arc(sx, sy, (i % 3 === 0 ? 2.2 : 1.3), 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.globalAlpha = 1;
  }

  // Dark scrim behind header & footer for razor-sharp contrast regardless of sky color
  const scrimGrad = ctx.createLinearGradient(0, 0, 0, POSTER_HEIGHT);
  scrimGrad.addColorStop(0, 'rgba(6, 14, 28, 0.72)');
  scrimGrad.addColorStop(0.2, 'rgba(6, 14, 28, 0.24)');
  scrimGrad.addColorStop(0.74, 'rgba(6, 14, 28, 0.28)');
  scrimGrad.addColorStop(1, 'rgba(6, 14, 28, 0.86)');
  ctx.fillStyle = scrimGrad;
  ctx.fillRect(0, 0, POSTER_WIDTH, POSTER_HEIGHT);

  // Outer sleek frame border
  roundedRectPath(ctx, 14, 14, POSTER_WIDTH - 28, POSTER_HEIGHT - 28, 36);
  ctx.lineWidth = 2.5;
  ctx.strokeStyle = 'rgba(210, 234, 255, 0.28)';
  ctx.stroke();

  // 2. Top Header
  const modeBadge =
    input.mode === 'city' && input.buildingName
      ? `高空叠楼大师 · ${input.buildingName}`
      : '高空叠楼大师 SKY TOWER · 全览报告';

  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';

  roundedRectPath(ctx, POSTER_WIDTH / 2 - 200, 34, 400, 38, 19);
  ctx.fillStyle = 'rgba(13, 28, 52, 0.78)';
  ctx.fill();
  ctx.lineWidth = 1.5;
  ctx.strokeStyle = 'rgba(150, 200, 255, 0.35)';
  ctx.stroke();

  ctx.font = `600 18px ${POSTER_FONT}`;
  ctx.fillStyle = '#c4e0ff';
  ctx.fillText(modeBadge, POSTER_WIDTH / 2, 53);

  ctx.font = `800 46px ${POSTER_FONT}`;
  ctx.fillStyle = analysis.accentColor;
  ctx.fillText(`「${analysis.verdictTag}」`, POSTER_WIDTH / 2, 114);

  ctx.font = `500 22px ${POSTER_FONT}`;
  ctx.fillStyle = '#e5f1ff';
  ctx.fillText(analysis.verdictSubtitle, POSTER_WIDTH / 2, 162);

  // 3. Full-Tower Glass Showcase Panel
  const boxX = 40;
  const boxY = 196;
  const boxW = POSTER_WIDTH - 80; // 670
  const boxH = 682;
  const plinthY = boxY + boxH - 36;

  roundedRectPath(ctx, boxX, boxY, boxW, boxH, 32);
  ctx.fillStyle = 'rgba(9, 20, 38, 0.62)';
  ctx.fill();
  ctx.lineWidth = 2;
  ctx.strokeStyle = 'rgba(196, 224, 255, 0.28)';
  ctx.stroke();

  ctx.save();
  roundedRectPath(ctx, boxX, boxY, boxW, boxH, 32);
  ctx.clip();

  // Horizon silhouette inside showcase
  ctx.fillStyle = 'rgba(12, 26, 46, 0.55)';
  const silHeights = [72, 118, 86, 134, 92, 64, 108, 126, 78, 96];
  const silW = boxW / silHeights.length;
  for (let i = 0; i < silHeights.length; i++) {
    ctx.fillRect(boxX + i * silW, plinthY - silHeights[i], silW - 4, silHeights[i]);
  }

  // Urban plaza plinth
  ctx.fillStyle = '#1b283b';
  ctx.fillRect(boxX, plinthY, boxW, 44);
  ctx.fillStyle = 'rgba(190, 218, 248, 0.45)';
  ctx.fillRect(boxX, plinthY, boxW, 3);

  // Compute full-tower bounding box & scale
  const blocks = input.blocks;
  let minLeft = -BLOCK_WIDTH * 0.85;
  let maxRight = BLOCK_WIDTH * 0.85;
  let totalHeight = 0;
  for (const b of blocks) {
    const left = b.relOffsetX - b.width * 0.5;
    const right = b.relOffsetX + b.width * 0.5;
    if (left < minLeft) minLeft = left;
    if (right > maxRight) maxRight = right;
    totalHeight += b.height;
  }

  const worldSpanW = Math.max(BLOCK_WIDTH * 1.7, maxRight - minLeft);
  const availW = boxW - 140; // leave room for labels + straightness badge
  const availH = boxH - 120;
  const scale = clamp(
    Math.min(availW / worldSpanW, availH / Math.max(BLOCK_HEIGHT * 2.2, totalHeight)),
    0.04,
    0.76
  );

  const bboxMidX = (minLeft + maxRight) * 0.5;
  const originCenterX = boxX + boxW * 0.5 - bboxMidX * scale;

  // Vertical plumb reference line at ground lobby center
  ctx.save();
  ctx.setLineDash([8, 7]);
  ctx.lineWidth = 2;
  ctx.strokeStyle =
    analysis.straightnessScore >= 88
      ? 'rgba(255, 224, 116, 0.52)'
      : 'rgba(255, 138, 150, 0.52)';
  ctx.beginPath();
  ctx.moveTo(originCenterX, boxY + 34);
  ctx.lineTo(originCenterX, plinthY);
  ctx.stroke();
  ctx.restore();

  ctx.font = `600 16px ${POSTER_FONT}`;
  ctx.textAlign = 'left';
  ctx.fillStyle = 'rgba(220, 236, 255, 0.72)';
  ctx.fillText('垂直基准线', originCenterX + 8, boxY + 42);

  // Render every floor bottom-to-top preserving true crooked/straight geometry
  let cursorBottomY = plinthY;
  let maxDriftCoord: { x: number; y: number; dx: number; floor: number } | null = null;
  let topCoord: { x: number; y: number } = { x: originCenterX, y: plinthY };

  for (let i = 0; i < blocks.length; i++) {
    const b = blocks[i];
    const drawW = Math.max(6, b.width * scale);
    const drawH = Math.max(3, b.height * scale);
    const centerX = originCenterX + b.relOffsetX * scale;
    const drawX = centerX - drawW * 0.5;
    const drawY = cursorBottomY - drawH;

    const texKey = resolveBlockTextureKey(
      b,
      input.mode,
      input.buildingTier,
      input.buildingThemeId ?? 'modern'
    );
    const source = input.getTextureSource?.(texKey) ?? null;
    if (source) {
      ctx.drawImage(source, drawX, drawY, drawW, drawH);
    } else {
      drawFallbackBlock(ctx, b, drawX, drawY, drawW, drawH);
    }

    if (b.floorIndex === analysis.maxDriftFloorIndex && b.floorIndex > 0) {
      maxDriftCoord = {
        x: centerX,
        y: drawY + drawH * 0.5,
        dx: b.relOffsetX,
        floor: b.floorIndex
      };
    }
    if (i === blocks.length - 1) {
      topCoord = { x: centerX, y: drawY };
    }

    cursorBottomY = drawY;
  }

  // Callout annotation on the most-crooked floor (or laser badge if super straight)
  if (maxDriftCoord && analysis.maxDriftPx >= 24) {
    const pct = Math.round((analysis.maxDriftPx / BLOCK_WIDTH) * 100);
    const dir = maxDriftCoord.dx >= 0 ? 1 : -1;

    ctx.save();
    ctx.setLineDash([4, 4]);
    ctx.lineWidth = 2;
    ctx.strokeStyle = '#ff7b8e';
    ctx.beginPath();
    ctx.moveTo(originCenterX, maxDriftCoord.y);
    ctx.lineTo(maxDriftCoord.x, maxDriftCoord.y);
    ctx.stroke();
    ctx.restore();

    ctx.fillStyle = '#ff6b8b';
    ctx.beginPath();
    ctx.arc(maxDriftCoord.x, maxDriftCoord.y, 5.5, 0, Math.PI * 2);
    ctx.fill();
    ctx.lineWidth = 2;
    ctx.strokeStyle = '#ffffff';
    ctx.stroke();

    const pillW = 138;
    const pillH = 30;
    const preferredX = maxDriftCoord.x + dir * 16;
    const pillX = clamp(
      dir > 0 ? preferredX : preferredX - pillW,
      boxX + 12,
      boxX + boxW - pillW - 12
    );
    const pillY = clamp(maxDriftCoord.y - pillH * 0.5, boxY + 90, plinthY - 40);

    roundedRectPath(ctx, pillX, pillY, pillW, pillH, 15);
    ctx.fillStyle = 'rgba(255, 92, 128, 0.92)';
    ctx.fill();
    ctx.font = `700 15px ${POSTER_FONT}`;
    ctx.textAlign = 'center';
    ctx.fillStyle = '#ffffff';
    ctx.fillText(`${maxDriftCoord.floor}F 最歪 +${pct}%`, pillX + pillW / 2, pillY + pillH / 2);
  } else if (analysis.straightnessScore >= 96 && input.floorsBuilt >= 3) {
    const pillW = 148;
    const pillH = 32;
    const pillX = clamp(topCoord.x - pillW * 0.5, boxX + 16, boxX + boxW - pillW - 16);
    const pillY = clamp(topCoord.y - 44, boxY + 24, plinthY - 60);

    roundedRectPath(ctx, pillX, pillY, pillW, pillH, 16);
    ctx.fillStyle = 'rgba(217, 150, 28, 0.92)';
    ctx.fill();
    ctx.font = `700 16px ${POSTER_FONT}`;
    ctx.textAlign = 'center';
    ctx.fillStyle = '#ffffff';
    ctx.fillText('★ 激光级笔直', pillX + pillW / 2, pillY + pillH / 2);
  }

  // Straightness score meter pill in upper-right corner of showcase
  const meterW = 176;
  const meterH = 92;
  const meterX = boxX + boxW - meterW - 18;
  const meterY = boxY + 18;

  roundedRectPath(ctx, meterX, meterY, meterW, meterH, 22);
  ctx.fillStyle = 'rgba(13, 25, 45, 0.88)';
  ctx.fill();
  ctx.lineWidth = 2;
  ctx.strokeStyle = analysis.accentColor;
  ctx.stroke();

  ctx.textAlign = 'center';
  ctx.font = `600 16px ${POSTER_FONT}`;
  ctx.fillStyle = '#a8c8ec';
  ctx.fillText('全楼笔直度', meterX + meterW / 2, meterY + 22);

  ctx.font = `800 34px ${POSTER_FONT}`;
  ctx.fillStyle = analysis.accentColor;
  ctx.fillText(`${analysis.straightnessScore}%`, meterX + meterW / 2, meterY + 55);

  const barX = meterX + 20;
  const barY = meterY + 76;
  const barW = meterW - 40;
  roundedRectPath(ctx, barX, barY, barW, 6, 3);
  ctx.fillStyle = 'rgba(255, 255, 255, 0.16)';
  ctx.fill();
  roundedRectPath(ctx, barX, barY, Math.max(8, barW * (analysis.straightnessScore / 100)), 6, 3);
  ctx.fillStyle = analysis.accentColor;
  ctx.fill();

  // Official Red Architectural Quality Inspection Stamp in upper-left of showcase
  const report: InspectionReport =
    input.inspectionReport ??
    generateInspectionReport(
      computeInspectionStatsFromBlocks(
        blocks,
        0,
        0,
        input.maxCombo,
        Boolean(input.stars)
      )
    );
  const stampCx = boxX + 94;
  const stampCy = boxY + 90;
  const outerR = 60;
  const innerR = 50;
  ctx.save();
  ctx.translate(stampCx, stampCy);
  ctx.rotate((-14 * Math.PI) / 180);

  ctx.fillStyle = 'rgba(230, 57, 70, 0.16)';
  ctx.beginPath();
  ctx.arc(0, 0, outerR, 0, Math.PI * 2);
  ctx.fill();

  ctx.strokeStyle = report.stampColorHex;
  ctx.lineWidth = 4.5;
  ctx.beginPath();
  ctx.arc(0, 0, outerR, 0, Math.PI * 2);
  ctx.stroke();

  ctx.lineWidth = 1.8;
  ctx.beginPath();
  ctx.arc(0, 0, innerR, 0, Math.PI * 2);
  ctx.stroke();

  ctx.lineWidth = 1.6;
  ctx.beginPath();
  ctx.moveTo(-40, -17);
  ctx.lineTo(40, -17);
  ctx.moveTo(-40, 17);
  ctx.lineTo(40, 17);
  ctx.stroke();

  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillStyle = report.stampColorHex;
  ctx.font = `700 14px ${POSTER_FONT}`;
  ctx.fillText('建筑质检', 0, -30);

  ctx.font = `800 ${report.stampText.length >= 5 ? 18 : 22}px ${POSTER_FONT}`;
  ctx.fillText(report.stampText, 0, 1);

  ctx.font = `700 13px ${POSTER_FONT}`;
  ctx.fillText('★ ★ ★', 0, 30);
  ctx.restore();

  ctx.restore(); // end showcase clip

  // 4. Bottom 3-Column Metrics Row
  const statsY = 900;
  const gap = 18;
  const statW = (boxW - gap * 2) / 3;
  const statH = 112;
  const stats = [
    {
      label: '建筑高度',
      value: `${input.floorsBuilt}层`,
      sub: `${input.floorsBuilt * 4} 米`,
      color: '#ffffff'
    },
    {
      label: '入驻人口',
      value: input.population.toLocaleString(),
      sub: '居民总量',
      color: '#ffd875'
    },
    input.stars
      ? {
          label: '竣工星级',
          value: '★'.repeat(input.stars) + '☆'.repeat(3 - input.stars),
          sub: `最高连击 x${input.maxCombo}`,
          color: '#ffd84d'
        }
      : {
          label: '最高连击',
          value: `x${input.maxCombo}`,
          sub: `平均偏差 ${Math.round(analysis.avgStepErrorPx)}px`,
          color: '#7ee6b8'
        }
  ];

  for (let i = 0; i < stats.length; i++) {
    const sx = boxX + i * (statW + gap);
    const s = stats[i];
    roundedRectPath(ctx, sx, statsY, statW, statH, 24);
    ctx.fillStyle = 'rgba(15, 29, 51, 0.88)';
    ctx.fill();
    ctx.lineWidth = 1.5;
    ctx.strokeStyle = 'rgba(156, 200, 245, 0.24)';
    ctx.stroke();

    ctx.textAlign = 'center';
    ctx.font = `500 17px ${POSTER_FONT}`;
    ctx.fillStyle = '#9dbbe0';
    ctx.fillText(s.label, sx + statW / 2, statsY + 24);

    ctx.font = `800 32px ${POSTER_FONT}`;
    ctx.fillStyle = s.color;
    ctx.fillText(s.value, sx + statW / 2, statsY + 61);

    ctx.font = `500 15px ${POSTER_FONT}`;
    ctx.fillStyle = '#7ea2c9';
    ctx.fillText(s.sub, sx + statW / 2, statsY + 92);
  }

  // 5. Viral Callout Footer with Official Inspection Certificate Verdict
  const footerY = 1032;
  const footerH = 134;
  roundedRectPath(ctx, boxX, footerY, boxW, footerH, 26);
  ctx.fillStyle = 'rgba(14, 28, 52, 0.92)';
  ctx.fill();
  ctx.lineWidth = 1.5;
  ctx.strokeStyle = 'rgba(255, 118, 128, 0.42)';
  ctx.stroke();

  ctx.textAlign = 'center';
  ctx.font = `800 22px ${POSTER_FONT}`;
  ctx.fillStyle = report.titleColorHex;
  ctx.fillText(`《建筑质量鉴定》 ${report.title} · 印章「${report.stampText}」`, POSTER_WIDTH / 2, footerY + 36);

  ctx.font = `600 19px ${POSTER_FONT}`;
  ctx.fillStyle = '#fff2cc';
  ctx.fillText(`“${report.comment}”`, POSTER_WIDTH / 2, footerY + 74);

  ctx.font = `500 16px ${POSTER_FONT}`;
  ctx.fillStyle = '#8eb3dc';
  ctx.fillText(
    `高空叠楼大师 SKY TOWER · 长按或分享鉴定海报，看看好友能盖出啥危楼`,
    POSTER_WIDTH / 2,
    footerY + 108
  );

  ctx.restore();
  return analysis;
}

/**
 * Renders a compact, high-contrast full-tower panorama preview embedded directly
 * inside the GameOver / Victory settlement cards (with altitude ruler, crooked/straight
 * silhouette, straightness meter, and tap-to-share cue).
 */
export function renderTowerPreview(
  ctx: CanvasRenderingContext2D,
  input: TowerPosterInput
): TowerStraightnessAnalysis {
  const analysis = analyzeTowerStraightness(input.blocks);
  const altitude = input.floorsBuilt * BLOCK_HEIGHT;
  const sky = samplePosterSky(altitude);
  const w = PREVIEW_WIDTH;
  const h = PREVIEW_HEIGHT;
  const plinthY = h - 30;

  ctx.save();
  ctx.clearRect(0, 0, w, h);

  roundedRectPath(ctx, 0, 0, w, h, 26);
  ctx.clip();

  // 1. Altitude-matched sky backdrop
  const skyGrad = ctx.createLinearGradient(0, 0, 0, h);
  skyGrad.addColorStop(0, sky.topColor);
  skyGrad.addColorStop(0.58, sky.midColor);
  skyGrad.addColorStop(1, sky.bottomColor);
  ctx.fillStyle = skyGrad;
  ctx.fillRect(0, 0, w, h);

  // Subtle high-altitude stars
  if (altitude >= 1600) {
    ctx.fillStyle = '#ffffff';
    for (let i = 0; i < 28; i++) {
      const sx = ((i * 173 + 37) % (w - 32)) + 16;
      const sy = ((i * 97 + 19) % Math.floor(h * 0.65)) + 12;
      ctx.globalAlpha = 0.22 + ((i * 5) % 4) * 0.14;
      ctx.beginPath();
      ctx.arc(sx, sy, i % 3 === 0 ? 2 : 1.2, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.globalAlpha = 1;
  }

  // Subtle dark atmospheric veil for razor-sharp tower & ruler readability
  const veil = ctx.createLinearGradient(0, 0, 0, h);
  veil.addColorStop(0, 'rgba(6, 15, 30, 0.42)');
  veil.addColorStop(0.45, 'rgba(6, 15, 30, 0.18)');
  veil.addColorStop(1, 'rgba(6, 15, 30, 0.56)');
  ctx.fillStyle = veil;
  ctx.fillRect(0, 0, w, h);

  // Urban skyline silhouette along horizon
  ctx.fillStyle = 'rgba(11, 24, 44, 0.52)';
  const silHeights = [46, 78, 54, 88, 60, 42, 72, 84, 52, 66, 58];
  const silW = w / silHeights.length;
  for (let i = 0; i < silHeights.length; i++) {
    ctx.fillRect(i * silW, plinthY - silHeights[i], silW - 4, silHeights[i]);
  }

  // Ground plaza plinth
  ctx.fillStyle = '#1b283b';
  ctx.fillRect(0, plinthY, w, 34);
  ctx.fillStyle = 'rgba(196, 224, 255, 0.5)';
  ctx.fillRect(0, plinthY, w, 2.5);

  // 2. Compute full-tower bounding box & scale
  const blocks = input.blocks;
  let minLeft = -BLOCK_WIDTH * 0.85;
  let maxRight = BLOCK_WIDTH * 0.85;
  let totalHeight = 0;
  for (const b of blocks) {
    const left = b.relOffsetX - b.width * 0.5;
    const right = b.relOffsetX + b.width * 0.5;
    if (left < minLeft) minLeft = left;
    if (right > maxRight) maxRight = right;
    totalHeight += b.height;
  }

  const worldSpanW = Math.max(BLOCK_WIDTH * 1.7, maxRight - minLeft);
  const rulerLeftPad = 86;
  const rightStampPad = 148;
  const availW = w - rulerLeftPad - rightStampPad;
  const availH = h - 94;
  const scale = clamp(
    Math.min(availW / worldSpanW, availH / Math.max(BLOCK_HEIGHT * 2.2, totalHeight)),
    0.032,
    0.58
  );

  const bboxMidX = (minLeft + maxRight) * 0.5;
  const towerCenterSlotX = rulerLeftPad + availW * 0.52;
  const originCenterX = towerCenterSlotX - bboxMidX * scale;

  // 3. Left Architectural Height Ruler (0m -> mid -> top)
  const rulerX = 56;
  const topYEstimate = clamp(plinthY - totalHeight * scale, 48, plinthY - 40);
  ctx.save();
  ctx.strokeStyle = 'rgba(176, 214, 255, 0.42)';
  ctx.lineWidth = 1.6;
  ctx.beginPath();
  ctx.moveTo(rulerX, topYEstimate);
  ctx.lineTo(rulerX, plinthY);
  ctx.stroke();

  const totalMeters = input.floorsBuilt * 4;
  const ticks: Array<{ y: number; label: string; highlight?: boolean }> = [
    { y: plinthY, label: '0m' }
  ];
  if (input.floorsBuilt >= 4) {
    ticks.push({
      y: (plinthY + topYEstimate) * 0.5,
      label: `${Math.round(totalMeters * 0.5)}m`
    });
  }
  if (input.floorsBuilt >= 1) {
    ticks.push({
      y: topYEstimate,
      label: `${totalMeters}m`,
      highlight: true
    });
  }

  ctx.textAlign = 'right';
  ctx.textBaseline = 'middle';
  for (const t of ticks) {
    ctx.strokeStyle = t.highlight ? 'rgba(255, 224, 116, 0.85)' : 'rgba(176, 214, 255, 0.52)';
    ctx.lineWidth = t.highlight ? 2 : 1.5;
    ctx.beginPath();
    ctx.moveTo(rulerX - 8, t.y);
    ctx.lineTo(rulerX + 6, t.y);
    ctx.stroke();

    ctx.font = `${t.highlight ? '700 15px' : '600 13px'} ${POSTER_FONT}`;
    ctx.fillStyle = t.highlight ? '#ffe484' : 'rgba(196, 224, 255, 0.72)';
    ctx.fillText(t.label, rulerX - 12, t.y);
  }

  // Horizontal dashed ceiling reference at top floor
  if (input.floorsBuilt >= 1) {
    ctx.setLineDash([5, 5]);
    ctx.strokeStyle = 'rgba(255, 224, 116, 0.45)';
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.moveTo(rulerX + 8, topYEstimate);
    ctx.lineTo(w - 134, topYEstimate);
    ctx.stroke();
  }
  ctx.restore();

  // 4. Vertical plumb reference line
  ctx.save();
  ctx.setLineDash([7, 6]);
  ctx.lineWidth = 1.8;
  ctx.strokeStyle =
    analysis.straightnessScore >= 88
      ? 'rgba(255, 224, 116, 0.5)'
      : 'rgba(255, 138, 150, 0.52)';
  ctx.beginPath();
  ctx.moveTo(originCenterX, 28);
  ctx.lineTo(originCenterX, plinthY);
  ctx.stroke();
  ctx.restore();

  // 5. Render every stacked floor preserving real lean/curves
  let cursorBottomY = plinthY;
  let maxDriftCoord: { x: number; y: number; dx: number; floor: number } | null = null;
  let topCoord: { x: number; y: number } = { x: originCenterX, y: plinthY };

  for (let i = 0; i < blocks.length; i++) {
    const b = blocks[i];
    const drawW = Math.max(5, b.width * scale);
    const drawH = Math.max(2.5, b.height * scale);
    const centerX = originCenterX + b.relOffsetX * scale;
    const drawX = centerX - drawW * 0.5;
    const drawY = cursorBottomY - drawH;

    const texKey = resolveBlockTextureKey(
      b,
      input.mode,
      input.buildingTier,
      input.buildingThemeId ?? 'modern'
    );
    const source = input.getTextureSource?.(texKey) ?? null;
    if (source) {
      ctx.drawImage(source, drawX, drawY, drawW, drawH);
    } else {
      drawFallbackBlock(ctx, b, drawX, drawY, drawW, drawH);
    }

    if (b.floorIndex === analysis.maxDriftFloorIndex && b.floorIndex > 0) {
      maxDriftCoord = {
        x: centerX,
        y: drawY + drawH * 0.5,
        dx: b.relOffsetX,
        floor: b.floorIndex
      };
    }
    if (i === blocks.length - 1) {
      topCoord = { x: centerX, y: drawY };
    }
    cursorBottomY = drawY;
  }

  // 6. Crookedness / Laser-Straight Callout Pill
  if (maxDriftCoord && analysis.maxDriftPx >= 24) {
    const pct = Math.round((analysis.maxDriftPx / BLOCK_WIDTH) * 100);
    const dir = maxDriftCoord.dx >= 0 ? 1 : -1;

    ctx.fillStyle = '#ff6b8b';
    ctx.beginPath();
    ctx.arc(maxDriftCoord.x, maxDriftCoord.y, 4.5, 0, Math.PI * 2);
    ctx.fill();
    ctx.lineWidth = 1.6;
    ctx.strokeStyle = '#ffffff';
    ctx.stroke();

    const pillW = 126;
    const pillH = 26;
    const preferredX = maxDriftCoord.x + dir * 14;
    const pillX = clamp(
      dir > 0 ? preferredX : preferredX - pillW,
      rulerX + 12,
      w - pillW - 14
    );
    const pillY = clamp(maxDriftCoord.y - pillH * 0.5, 92, plinthY - 46);

    roundedRectPath(ctx, pillX, pillY, pillW, pillH, 13);
    ctx.fillStyle = 'rgba(255, 86, 122, 0.92)';
    ctx.fill();
    ctx.font = `700 14px ${POSTER_FONT}`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillStyle = '#ffffff';
    ctx.fillText(`${maxDriftCoord.floor}F 最歪 +${pct}%`, pillX + pillW / 2, pillY + pillH / 2);
  } else if (analysis.straightnessScore >= 96 && input.floorsBuilt >= 3) {
    const pillW = 132;
    const pillH = 28;
    const pillX = clamp(topCoord.x - pillW * 0.5, rulerX + 14, w - pillW - 134);
    const pillY = clamp(topCoord.y - 36, 18, plinthY - 52);

    roundedRectPath(ctx, pillX, pillY, pillW, pillH, 14);
    ctx.fillStyle = 'rgba(217, 150, 28, 0.94)';
    ctx.fill();
    ctx.font = `700 14px ${POSTER_FONT}`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillStyle = '#ffffff';
    ctx.fillText('★ 激光级笔直', pillX + pillW / 2, pillY + pillH / 2);
  }

  // 7. Upper-left Straightness Badge (leaves upper-right clean for the animated red stamp!)
  const meterW = 154;
  const meterH = 74;
  const meterX = 16;
  const meterY = 14;
  roundedRectPath(ctx, meterX, meterY, meterW, meterH, 18);
  ctx.fillStyle = 'rgba(11, 23, 42, 0.86)';
  ctx.fill();
  ctx.lineWidth = 1.8;
  ctx.strokeStyle = analysis.accentColor;
  ctx.stroke();

  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.font = `600 14px ${POSTER_FONT}`;
  ctx.fillStyle = '#b0cff0';
  ctx.fillText('全楼笔直度', meterX + meterW / 2, meterY + 19);

  ctx.font = `800 28px ${POSTER_FONT}`;
  ctx.fillStyle = analysis.accentColor;
  ctx.fillText(`${analysis.straightnessScore}%`, meterX + meterW / 2, meterY + 46);

  const barX = meterX + 16;
  const barY = meterY + 62;
  const barW = meterW - 32;
  roundedRectPath(ctx, barX, barY, barW, 5, 2.5);
  ctx.fillStyle = 'rgba(255, 255, 255, 0.16)';
  ctx.fill();
  roundedRectPath(ctx, barX, barY, Math.max(6, barW * (analysis.straightnessScore / 100)), 5, 2.5);
  ctx.fillStyle = analysis.accentColor;
  ctx.fill();

  // 8. Bottom-right interactive zoom/share hint pill
  const hintW = 186;
  const hintH = 30;
  const hintX = w - hintW - 14;
  const hintY = plinthY - hintH - 10;
  roundedRectPath(ctx, hintX, hintY, hintW, hintH, 15);
  ctx.fillStyle = 'rgba(10, 22, 40, 0.84)';
  ctx.fill();
  ctx.lineWidth = 1.4;
  ctx.strokeStyle = 'rgba(140, 238, 220, 0.6)';
  ctx.stroke();

  ctx.font = `700 14px ${POSTER_FONT}`;
  ctx.fillStyle = '#a8f8e8';
  ctx.fillText('✦ 点击放大 / 分享海报', hintX + hintW / 2, hintY + hintH / 2);

  // Subtle inner border frame
  roundedRectPath(ctx, 1, 1, w - 2, h - 2, 25);
  ctx.lineWidth = 2;
  ctx.strokeStyle = 'rgba(198, 226, 255, 0.34)';
  ctx.stroke();

  ctx.restore();
  return analysis;
}
