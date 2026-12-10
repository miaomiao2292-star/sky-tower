import { readStorageRaw, writeStorageRaw } from '../utils/storage.ts';

export type AchievementId =
  | 'cloud_20'
  | 'stratosphere_50'
  | 'precision_5'
  | 'fever_10'
  | 'wind_dancer'
  | 'comeback_heal'
  | 'landmark_yellow'
  | 'city_tycoon';

export interface AchievementDef {
  id: AchievementId;
  name: string;
  desc: string;
  badgeColor: number;
  badgeHex: string;
}

export interface AchievementEvalContext {
  floorsBuilt?: number;
  maxCombo?: number;
  perfectInWind?: boolean;
  bonusHealed?: boolean;
  toppedYellowLandmark?: boolean;
  cityTotalPopulation?: number;
}

const ACHIEVEMENTS_STORAGE_KEY = 'sky_tower_achievements_v1';

export const ACHIEVEMENTS: readonly AchievementDef[] = [
  {
    id: 'cloud_20',
    name: '初入云端',
    desc: '单局达到 20 层',
    badgeColor: 0x5cc4ff,
    badgeHex: '#5cc4ff'
  },
  {
    id: 'stratosphere_50',
    name: '平流层征服者',
    desc: '单局达到 50 层',
    badgeColor: 0x9b8cff,
    badgeHex: '#a99cff'
  },
  {
    id: 'precision_5',
    name: '精准大师',
    desc: '单局最高连击达到 x5',
    badgeColor: 0x46e6ff,
    badgeHex: '#46e6ff'
  },
  {
    id: 'fever_10',
    name: '狂热建筑师',
    desc: '单局最高连击达到 x10',
    badgeColor: 0xffd84d,
    badgeHex: '#ffd84d'
  },
  {
    id: 'wind_dancer',
    name: '狂风舞者',
    desc: '在高空侧风状态下打出 1 次 PERFECT',
    badgeColor: 0x7ae5ff,
    badgeHex: '#7ae5ff'
  },
  {
    id: 'comeback_heal',
    name: '绝地翻盘',
    desc: '使用 1 次彩蛋层成功回血',
    badgeColor: 0x5be8a8,
    badgeHex: '#5be8a8'
  },
  {
    id: 'landmark_yellow',
    name: '地标缔造者',
    desc: '在 5×5 城市模式中成功封顶 1 栋黄楼（40F）',
    badgeColor: 0xffc83b,
    badgeHex: '#ffc83b'
  },
  {
    id: 'city_tycoon',
    name: '都市大亨',
    desc: '城市总人口突破 10,000',
    badgeColor: 0xff9a5c,
    badgeHex: '#ff9a5c'
  }
];

const VALID_IDS = new Set<string>(ACHIEVEMENTS.map((a) => a.id));
const ACHIEVEMENT_MAP = new Map<AchievementId, AchievementDef>(
  ACHIEVEMENTS.map((a) => [a.id, a])
);

export function readUnlockedAchievements(): Set<AchievementId> {
  const result = new Set<AchievementId>();
  try {
    const raw = readStorageRaw(ACHIEVEMENTS_STORAGE_KEY);
    if (!raw) return result;
    const parsed = JSON.parse(raw);
    if (Array.isArray(parsed)) {
      for (const item of parsed) {
        if (typeof item === 'string' && VALID_IDS.has(item)) {
          result.add(item as AchievementId);
        }
      }
    }
  } catch {
    // Ignore malformed storage payload
  }
  return result;
}

function writeUnlockedAchievements(unlocked: Set<AchievementId>): void {
  writeStorageRaw(ACHIEVEMENTS_STORAGE_KEY, JSON.stringify(Array.from(unlocked)));
}

export function getAchievementProgress(): {
  unlocked: number;
  total: number;
  ids: Set<AchievementId>;
} {
  const ids = readUnlockedAchievements();
  return {
    unlocked: ids.size,
    total: ACHIEVEMENTS.length,
    ids
  };
}

export function unlockAchievements(candidates: readonly AchievementId[]): AchievementDef[] {
  if (candidates.length === 0) return [];
  const current = readUnlockedAchievements();
  const newlyUnlocked: AchievementDef[] = [];

  for (const id of candidates) {
    if (!VALID_IDS.has(id) || current.has(id)) continue;
    current.add(id);
    const def = ACHIEVEMENT_MAP.get(id);
    if (def) newlyUnlocked.push(def);
  }

  if (newlyUnlocked.length > 0) {
    writeUnlockedAchievements(current);
  }
  return newlyUnlocked;
}

export function evaluateGameplayAchievements(ctx: AchievementEvalContext): AchievementDef[] {
  const hits: AchievementId[] = [];
  if (typeof ctx.floorsBuilt === 'number') {
    if (ctx.floorsBuilt >= 20) hits.push('cloud_20');
    if (ctx.floorsBuilt >= 50) hits.push('stratosphere_50');
  }
  if (typeof ctx.maxCombo === 'number') {
    if (ctx.maxCombo >= 5) hits.push('precision_5');
    if (ctx.maxCombo >= 10) hits.push('fever_10');
  }
  if (ctx.perfectInWind) {
    hits.push('wind_dancer');
  }
  if (ctx.bonusHealed) {
    hits.push('comeback_heal');
  }
  if (ctx.toppedYellowLandmark) {
    hits.push('landmark_yellow');
  }
  if (typeof ctx.cityTotalPopulation === 'number' && ctx.cityTotalPopulation >= 10000) {
    hits.push('city_tycoon');
  }
  return unlockAchievements(hits);
}
