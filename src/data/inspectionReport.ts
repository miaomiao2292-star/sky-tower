import { BLOCK_WIDTH } from '../config/constants.ts';

export type InspectionGrade = 'SSS' | 'S+' | 'S' | 'A+' | 'B-' | 'C';

export interface InspectionStats {
  floorsBuilt: number;
  avgDriftRatio: number; // average per-floor step drift / block width (0..1)
  maxDriftRatio: number; // max cumulative drift from center / block width (0..n)
  closeCallCount: number;
  perfectCount: number;
  maxCombo: number;
  isVictory?: boolean;
}

export interface InspectionReport {
  grade: InspectionGrade;
  title: string;
  stampText: string;
  comment: string;
  stampColorHex: string;
  stampColorInt: number;
  titleColorHex: string;
}

export interface BlockDriftSample {
  floorIndex: number;
  relOffsetX: number;
  width?: number;
}

/**
 * Computes average step drift ratio and maximum cumulative offset ratio from tower blocks.
 */
export function computeInspectionStatsFromBlocks(
  blocks: readonly BlockDriftSample[],
  perfectCount: number,
  closeCallCount: number,
  maxCombo: number,
  isVictory = false
): InspectionStats {
  const floorsBuilt = Math.max(0, blocks.length - 1);
  if (floorsBuilt === 0) {
    return {
      floorsBuilt: 0,
      avgDriftRatio: 0,
      maxDriftRatio: 0,
      closeCallCount,
      perfectCount,
      maxCombo,
      isVictory
    };
  }

  let stepRatioSum = 0;
  let maxDriftRatio = 0;

  for (let i = 1; i < blocks.length; i++) {
    const cur = blocks[i];
    const prev = blocks[i - 1];
    const w = Math.max(1, cur.width ?? BLOCK_WIDTH);
    const stepRatio = Math.abs(cur.relOffsetX - prev.relOffsetX) / w;
    const cumRatio = Math.abs(cur.relOffsetX) / w;
    stepRatioSum += stepRatio;
    if (cumRatio > maxDriftRatio) {
      maxDriftRatio = cumRatio;
    }
  }

  return {
    floorsBuilt,
    avgDriftRatio: stepRatioSum / floorsBuilt,
    maxDriftRatio,
    closeCallCount,
    perfectCount,
    maxCombo,
    isVictory
  };
}

/**
 * Generates a witty Architectural Quality Inspection Report across 6 distinct tiers.
 */
export function generateInspectionReport(stats: InspectionStats): InspectionReport {
  const floors = Math.max(0, stats.floorsBuilt);
  const perfectRate = floors > 0 ? stats.perfectCount / floors : 0;

  // 1. C · 烂尾楼预警 (< 5F failure)
  if (!stats.isVictory && floors < 5) {
    return {
      grade: 'C',
      title: 'C · 烂尾楼预警',
      stampText: '停工整顿',
      comment: '地基刚浇完水泥就散场，业主连售楼处门都没找到。',
      stampColorHex: '#ff5263',
      stampColorInt: 0xff5263,
      titleColorHex: '#ff96a1'
    };
  }

  // 2. SSS · 鲁班转世 (high tower + laser-straight precision)
  if (floors >= 20 && stats.avgDriftRatio <= 0.08 && stats.maxDriftRatio <= 0.25) {
    return {
      grade: 'SSS',
      title: 'SSS · 鲁班转世',
      stampText: '通天奇迹',
      comment: '激光校准级笔直地标，牛顿看了都得递烟点赞！',
      stampColorHex: '#e63946',
      stampColorInt: 0xe63946,
      titleColorHex: '#ffe678'
    };
  }

  // 3. S · 魔幻危楼奇迹 (tall tower yet twisted like a pretzel / many close calls)
  if (floors >= 15 && (stats.maxDriftRatio >= 0.45 || stats.closeCallCount >= 3)) {
    return {
      grade: 'S',
      title: 'S · 魔幻危楼奇迹',
      stampText: '神迹封顶',
      comment: '全靠信念和胶水撑住的高楼，质检员边抖边盖了章。',
      stampColorHex: '#f03e5a',
      stampColorInt: 0xf03e5a,
      titleColorHex: '#ffb86c'
    };
  }

  // 4. S+ · 连击建筑宗师 (high combo or high perfect ratio)
  if (stats.maxCombo >= 8 || (floors >= 10 && perfectRate >= 0.72)) {
    return {
      grade: 'S+',
      title: 'S+ · 连击建筑宗师',
      stampText: '强迫症福音',
      comment: `最高 x${stats.maxCombo} 丝滑连击，这手稳得像开了物理外挂！`,
      stampColorHex: '#e8384f',
      stampColorInt: 0xe8384f,
      titleColorHex: '#7ef5ff'
    };
  }

  // 5. B- · 比萨斜塔分塔 (severe tilt or repeated close calls)
  if (
    stats.maxDriftRatio >= 0.32 ||
    stats.avgDriftRatio >= 0.16 ||
    stats.closeCallCount >= 2
  ) {
    return {
      grade: 'B-',
      title: 'B- · 比萨斜塔分塔',
      stampText: '极度危楼',
      comment: '建议申报世界奇观，住户每天起床直接滑梯下楼。',
      stampColorHex: '#ff4757',
      stampColorInt: 0xff4757,
      titleColorHex: '#ff9e75'
    };
  }

  // 6. A+ · 精品样板房 (solid, steady construction)
  return {
    grade: 'A+',
    title: 'A+ · 精品样板房',
    stampText: '准予入住',
    comment: '结构稳健采光通透，业主群一致好评准备交物业费！',
    stampColorHex: '#e63946',
    stampColorInt: 0xe63946,
    titleColorHex: '#8cffc7'
  };
}
