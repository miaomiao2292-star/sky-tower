import { FEVER_COMBO_THRESHOLD } from '../config/constants.ts';

export type BlueprintRarity = 'common' | 'rare' | 'legendary';
export type BlueprintArchetype = 'burst' | 'tech' | 'gamble';

export type BlueprintId =
  | 'school_district'
  | 'combo_compound'
  | 'fever_engine'
  | 'sky_goldmine'
  | 'magnetic_snap'
  | 'bullet_time'
  | 'hydraulic_jack'
  | 'weather_tower'
  | 'emergency_shield'
  | 'slim_tower'
  | 'burn_bridges'
  | 'foundation_brace';

export interface BlueprintDef {
  id: BlueprintId;
  name: string;
  rarity: BlueprintRarity;
  archetype: BlueprintArchetype;
  maxStacks: number | null; // null = unlimited instant effect
  instant?: boolean;
  requiresMinLives?: number;
  desc: string;
  highlightTag: string;
}

export interface BlueprintModifiers {
  basePopMult: number;
  comboGrowthMult: number;
  feverThreshold: number;
  goldminePer10FBonus: number;
  perfectExtraRatio: number;
  bulletTimeEnabled: boolean;
  bulletTimeZoneRatio: number;
  bulletTimeSpeedMult: number;
  windImmune: boolean;
  blockWidthScale: number;
  slimPopMult: number;
  edgeExtraRatio: number;
  normalInstabilityMult: number;
}

export interface BlueprintRarityStyle {
  label: string;
  weight: number;
  borderColor: number;
  borderHex: string;
  cardFill: number;
  badgeFill: number;
  titleHex: string;
  tagHex: string;
}

export const BLUEPRINT_RARITY_STYLES: Record<BlueprintRarity, BlueprintRarityStyle> = {
  common: {
    label: '普通蓝图',
    weight: 100,
    borderColor: 0x5cb8ff,
    borderHex: '#66c2ff',
    cardFill: 0x10223a,
    badgeFill: 0x1c4b7a,
    titleHex: '#e6f5ff',
    tagHex: '#80d4ff'
  },
  rare: {
    label: '稀有蓝图',
    weight: 62,
    borderColor: 0xb97dff,
    borderHex: '#c792ff',
    cardFill: 0x1d1636,
    badgeFill: 0x4b2878,
    titleHex: '#f1e4ff',
    tagHex: '#d8adff'
  },
  legendary: {
    label: '传说蓝图',
    weight: 34,
    borderColor: 0xffdc5e,
    borderHex: '#ffe378',
    cardFill: 0x291f0a,
    badgeFill: 0x6b4b0a,
    titleHex: '#fff3ba',
    tagHex: '#ffe26a'
  }
};

export const BLUEPRINTS: readonly BlueprintDef[] = [
  // 【数值爆发流】
  {
    id: 'school_district',
    name: '学区房溢价',
    rarity: 'common',
    archetype: 'burst',
    maxStacks: 3,
    desc: '每层基础入驻人口永久 +35%（可叠 3 层）',
    highlightTag: '基础人口 +35%'
  },
  {
    id: 'combo_compound',
    name: '连击复利',
    rarity: 'rare',
    archetype: 'burst',
    maxStacks: 3,
    desc: 'PERFECT 连击带来的人口成长额外 +40%（可叠 3 层）',
    highlightTag: '连击成长 +40%'
  },
  {
    id: 'fever_engine',
    name: '狂热引擎',
    rarity: 'rare',
    archetype: 'burst',
    maxStacks: 1,
    desc: '只需连续 2 次 PERFECT 即可激活 FEVER 狂热（原需 3 次）',
    highlightTag: '2 连击进 FEVER'
  },
  {
    id: 'sky_goldmine',
    name: '摩天金矿',
    rarity: 'legendary',
    archetype: 'burst',
    maxStacks: 2,
    desc: '高度红利：每升高 10 层，全局人口收益额外叠加 +25%',
    highlightTag: '每10层 +25%'
  },

  // 【黑科技操作流】
  {
    id: 'magnetic_snap',
    name: '强磁吸附',
    rarity: 'rare',
    archetype: 'tech',
    maxStacks: 2,
    desc: 'PERFECT 精准对齐判定容差额外放宽 +3%（可叠 2 层）',
    highlightTag: 'PERFECT +3%'
  },
  {
    id: 'bullet_time',
    name: '子弹时间',
    rarity: 'legendary',
    archetype: 'tech',
    maxStacks: 1,
    desc: '吊钩经过楼顶对齐区（偏移 ≤22%）时，摆速自动放缓至 0.62 倍',
    highlightTag: '对齐区 0.62× 慢放'
  },
  {
    id: 'hydraulic_jack',
    name: '千斤顶压直',
    rarity: 'common',
    archetype: 'tech',
    maxStacks: null,
    instant: true,
    desc: '立刻清空楼体晃动，并将楼顶最近 3 层偏斜楼块强行拉回中心对齐',
    highlightTag: '即时压直 3 层'
  },
  {
    id: 'weather_tower',
    name: '气象控制塔',
    rarity: 'rare',
    archetype: 'tech',
    maxStacks: 1,
    desc: '永久免疫高空侧风的水平吹偏效果，高空落位稳如磐石',
    highlightTag: '永久免疫侧风'
  },
  {
    id: 'emergency_shield',
    name: '应急护盾仓',
    rarity: 'common',
    archetype: 'tech',
    maxStacks: null,
    instant: true,
    desc: '立刻获得 1 层能量护盾；若已持有护盾，改为补充 1 次一键稳楼',
    highlightTag: '即时护盾 / 稳楼'
  },

  // 【贪心对赌流】
  {
    id: 'slim_tower',
    name: '违章瘦身楼',
    rarity: 'legendary',
    archetype: 'gamble',
    maxStacks: 1,
    desc: '后续新楼块物理与视觉宽度缩窄 15%，但所有入驻人口收益直接 ×2.2！',
    highlightTag: '宽-15% · 人口×2.2'
  },
  {
    id: 'burn_bridges',
    name: '破釜沉舟',
    rarity: 'legendary',
    archetype: 'gamble',
    maxStacks: 1,
    requiresMinLives: 2,
    desc: '立刻扣除 1 颗红心，换取接下来 8 层永久锁定 FEVER 狂热且无晃动',
    highlightTag: '-1♥ · 8层锁定狂热'
  },
  {
    id: 'foundation_brace',
    name: '地基加固',
    rarity: 'common',
    archetype: 'gamble',
    maxStacks: 2,
    desc: '边缘防坠容错放宽 +4%，且每次普通落位增加的晃动幅度降低 25%',
    highlightTag: '防坠+4% · 晃动-25%'
  }
];

const BLUEPRINT_MAP = new Map<BlueprintId, BlueprintDef>(BLUEPRINTS.map((b) => [b.id, b]));

export function getBlueprintById(id: BlueprintId): BlueprintDef | undefined {
  return BLUEPRINT_MAP.get(id);
}

/**
 * Low-frequency milestone cadence for Quick Endless Mode roguelike blueprints:
 * 10F -> 20F -> 35F -> 50F -> every 15F thereafter (65F, 80F, 95F...).
 */
export function shouldTriggerBlueprint(floor: number): boolean {
  if (!Number.isInteger(floor) || floor < 10) return false;
  if (floor === 10 || floor === 20) return true;
  if (floor >= 35 && (floor - 35) % 15 === 0) return true;
  return false;
}

export function createDefaultBlueprintModifiers(): BlueprintModifiers {
  return {
    basePopMult: 1,
    comboGrowthMult: 1,
    feverThreshold: FEVER_COMBO_THRESHOLD,
    goldminePer10FBonus: 0,
    perfectExtraRatio: 0,
    bulletTimeEnabled: false,
    bulletTimeZoneRatio: 0.22,
    bulletTimeSpeedMult: 0.62,
    windImmune: false,
    blockWidthScale: 1,
    slimPopMult: 1,
    edgeExtraRatio: 0,
    normalInstabilityMult: 1
  };
}

export function computeBlueprintModifiers(
  stacks: Partial<Record<BlueprintId, number>>
): BlueprintModifiers {
  const count = (id: BlueprintId) => Math.max(0, Math.floor(stacks[id] ?? 0));
  const school = Math.min(3, count('school_district'));
  const compound = Math.min(3, count('combo_compound'));
  const feverEngine = Math.min(1, count('fever_engine'));
  const goldmine = Math.min(2, count('sky_goldmine'));
  const magnetic = Math.min(2, count('magnetic_snap'));
  const bulletTime = Math.min(1, count('bullet_time'));
  const weather = Math.min(1, count('weather_tower'));
  const slim = Math.min(1, count('slim_tower'));
  const brace = Math.min(2, count('foundation_brace'));

  return {
    basePopMult: 1 + school * 0.35,
    comboGrowthMult: 1 + compound * 0.4,
    feverThreshold: feverEngine > 0 ? 2 : FEVER_COMBO_THRESHOLD,
    goldminePer10FBonus: goldmine * 0.25,
    perfectExtraRatio: magnetic * 0.03,
    bulletTimeEnabled: bulletTime > 0,
    bulletTimeZoneRatio: 0.22,
    bulletTimeSpeedMult: 0.62,
    windImmune: weather > 0,
    blockWidthScale: slim > 0 ? 0.85 : 1,
    slimPopMult: slim > 0 ? 2.2 : 1,
    edgeExtraRatio: brace * 0.04,
    normalInstabilityMult: Math.max(0.5, 1 - brace * 0.25)
  };
}

export function getEligibleBlueprints(
  stacks: Partial<Record<BlueprintId, number>>,
  currentLives: number
): BlueprintDef[] {
  return BLUEPRINTS.filter((bp) => {
    const owned = stacks[bp.id] ?? 0;
    if (bp.maxStacks !== null && owned >= bp.maxStacks) {
      return false;
    }
    if (bp.requiresMinLives !== undefined && currentLives < bp.requiresMinLives) {
      return false;
    }
    return true;
  });
}

function getBlueprintWeight(bp: BlueprintDef, rareWeightBonus = 0): number {
  const base = BLUEPRINT_RARITY_STYLES[bp.rarity].weight;
  if (bp.rarity === 'rare' || bp.rarity === 'legendary') {
    return base * (1 + Math.max(0, rareWeightBonus));
  }
  return base;
}

function pickWeightedOne(
  pool: readonly BlueprintDef[],
  rng: () => number,
  rareWeightBonus = 0
): BlueprintDef {
  let totalWeight = 0;
  for (const item of pool) {
    totalWeight += getBlueprintWeight(item, rareWeightBonus);
  }
  let roll = rng() * totalWeight;
  for (const item of pool) {
    roll -= getBlueprintWeight(item, rareWeightBonus);
    if (roll <= 0) return item;
  }
  return pool[pool.length - 1];
}

/**
 * Draws `count` unique weighted blueprints, respecting stack caps and life prerequisites.
 * When `excludeIds` is passed (e.g., on reroll), prefers fresh cards not in `excludeIds`
 * and only falls back to excluded eligible cards if fewer than `count` fresh cards exist.
 */
export function drawBlueprintChoices(
  stacks: Partial<Record<BlueprintId, number>>,
  currentLives: number,
  count = 3,
  excludeIds: readonly BlueprintId[] = [],
  rng: () => number = Math.random,
  rareWeightBonus = 0
): BlueprintDef[] {
  const eligible = getEligibleBlueprints(stacks, currentLives);
  if (eligible.length === 0) return [];

  const excludeSet = new Set<BlueprintId>(excludeIds);
  const preferredPool = eligible.filter((bp) => !excludeSet.has(bp.id));
  const fallbackPool = eligible.filter((bp) => excludeSet.has(bp.id));

  const chosen: BlueprintDef[] = [];
  const workingPrimary = [...preferredPool];
  const workingFallback = [...fallbackPool];

  while (chosen.length < count && workingPrimary.length > 0) {
    const pick = pickWeightedOne(workingPrimary, rng, rareWeightBonus);
    chosen.push(pick);
    const idx = workingPrimary.indexOf(pick);
    if (idx >= 0) workingPrimary.splice(idx, 1);
  }

  while (chosen.length < count && workingFallback.length > 0) {
    const pick = pickWeightedOne(workingFallback, rng, rareWeightBonus);
    chosen.push(pick);
    const idx = workingFallback.indexOf(pick);
    if (idx >= 0) workingFallback.splice(idx, 1);
  }

  return chosen;
}

export function formatBlueprintBuildSummary(
  stacks: Partial<Record<BlueprintId, number>>
): { totalPicks: number; uniqueCount: number; names: string[]; line: string } {
  let totalPicks = 0;
  const names: string[] = [];

  for (const bp of BLUEPRINTS) {
    const n = stacks[bp.id] ?? 0;
    if (n > 0) {
      totalPicks += n;
      names.push(n > 1 ? `${bp.name}×${n}` : bp.name);
    }
  }

  if (totalPicks === 0) {
    return { totalPicks: 0, uniqueCount: 0, names: [], line: '' };
  }

  const shown = names.slice(0, 4).join(' · ');
  const suffix = names.length > 4 ? ` 等${names.length}项` : '';
  return {
    totalPicks,
    uniqueCount: names.length,
    names,
    line: `本局蓝图(${totalPicks})：${shown}${suffix}`
  };
}
