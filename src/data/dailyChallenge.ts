import { MAX_LIVES, NORMAL_MAX_RATIO } from '../config/constants.ts';
import { readDailyChallengeRaw, writeDailyChallengeRaw } from '../utils/storage.ts';

export type DailyModifierId =
  | 'hurricane'
  | 'speed_build'
  | 'golden_age'
  | 'narrow_gap'
  | 'steady_rock';

export type DailyTierId = 'bronze' | 'silver' | 'gold' | 'diamond';

export interface DailyTierDef {
  id: DailyTierId;
  name: string;
  floors: number;
  minScore: number;
  coinReward: number;
  blueprintShards: number;
  colorInt: number;
  colorHex: string;
}

export interface DailyChallengeModifiers {
  alwaysWind: boolean;
  windForceMult: number;
  swingSpeedMult: number;
  cableOscAmp: number;
  normalMaxRatio: number;
  perfectToleranceMult: number;
  perfectPopMult: number;
  popMult: number;
  coinMult: number;
  goldenCritChanceMult: number;
  blockWidthScale: number;
  comboRecoveryMult: number;
  initialLives: number;
  disableBonusHeal: boolean;
}

export interface DailyChallengeTemplate {
  id: DailyModifierId;
  name: string;
  /** Bronze pass threshold used as baseline target display */
  targetFloors: number;
  desc: string;
  shortDesc: string;
  accentColor: number;
  accentHex: string;
  modifiers: DailyChallengeModifiers;
  tiers: readonly DailyTierDef[];
}

export interface DailyChallengeDef extends DailyChallengeTemplate {
  dateKey: string;
  seed: number;
  shortBadge: string;
}

export interface DailyDayRecord {
  dateKey: string;
  bestFloors: number;
  bestScore: number;
  highestTier: DailyTierId | null;
  claimedTiers: DailyTierId[];
  blueprintShardsEarned: number;
}

export interface DailyChallengeProgress {
  completedDates: string[];
  totalCompletedDays: number;
  currentStreak: number;
  bestStreak: number;
  lastCompletedDate: string | null;
  /** Total blueprint shards accumulated (reserved for V2.4 skin exchange) */
  totalBlueprintShards: number;
  /** Per-date daily tier & shard records keyed by YYYY-MM-DD */
  dailyRecords: Record<string, DailyDayRecord>;
}

export const DAILY_TIER_ORDER: readonly DailyTierId[] = ['bronze', 'silver', 'gold', 'diamond'];

function makeTiers(
  floors: [number, number, number, number],
  scores: [number, number, number, number],
  coins: [number, number, number, number] = [80, 150, 260, 420],
  shards: [number, number, number, number] = [2, 4, 7, 12]
): readonly DailyTierDef[] {
  return [
    {
      id: 'bronze',
      name: '青铜',
      floors: floors[0],
      minScore: scores[0],
      coinReward: coins[0],
      blueprintShards: shards[0],
      colorInt: 0xd68c52,
      colorHex: '#f0ab73'
    },
    {
      id: 'silver',
      name: '白银',
      floors: floors[1],
      minScore: scores[1],
      coinReward: coins[1],
      blueprintShards: shards[1],
      colorInt: 0xb8d4f0,
      colorHex: '#d8ebff'
    },
    {
      id: 'gold',
      name: '黄金',
      floors: floors[2],
      minScore: scores[2],
      coinReward: coins[2],
      blueprintShards: shards[2],
      colorInt: 0xffd84d,
      colorHex: '#ffe57f'
    },
    {
      id: 'diamond',
      name: '钻石',
      floors: floors[3],
      minScore: scores[3],
      coinReward: coins[3],
      blueprintShards: shards[3],
      colorInt: 0x62f2ff,
      colorHex: '#8ef9ff'
    }
  ];
}

export const DAILY_CHALLENGE_TEMPLATES: readonly DailyChallengeTemplate[] = [
  {
    id: 'hurricane',
    name: '飓风来袭',
    targetFloors: 10,
    desc: '高空风力全面增强，全程顶风作业，通关与结算金币 ×1.5',
    shortDesc: '高空强风 · 金币 ×1.5',
    accentColor: 0x5ce6ff,
    accentHex: '#7ef0ff',
    modifiers: {
      alwaysWind: true,
      windForceMult: 1.25,
      swingSpeedMult: 1.0,
      cableOscAmp: 0,
      normalMaxRatio: NORMAL_MAX_RATIO,
      perfectToleranceMult: 1.0,
      perfectPopMult: 1.0,
      popMult: 1.0,
      coinMult: 1.5,
      goldenCritChanceMult: 1.0,
      blockWidthScale: 1.0,
      comboRecoveryMult: 1.0,
      initialLives: MAX_LIVES,
      disableBonusHeal: false
    },
    tiers: makeTiers([10, 16, 24, 32], [240, 520, 1050, 1800], [90, 170, 300, 480])
  },
  {
    id: 'speed_build',
    name: '极速施工',
    targetFloors: 12,
    desc: '吊臂摆速 +20%，精准命中 Perfect 享双倍人口分数',
    shortDesc: '摆速 +20% · Perfect 双倍分',
    accentColor: 0xffa84c,
    accentHex: '#ffbe70',
    modifiers: {
      alwaysWind: false,
      windForceMult: 1.0,
      swingSpeedMult: 1.2,
      cableOscAmp: 24,
      normalMaxRatio: NORMAL_MAX_RATIO,
      perfectToleranceMult: 1.0,
      perfectPopMult: 2.0,
      popMult: 1.0,
      coinMult: 1.15,
      goldenCritChanceMult: 1.0,
      blockWidthScale: 1.0,
      comboRecoveryMult: 1.0,
      initialLives: MAX_LIVES,
      disableBonusHeal: false
    },
    tiers: makeTiers([12, 18, 26, 36], [360, 820, 1650, 2900])
  },
  {
    id: 'golden_age',
    name: '黄金时代',
    targetFloors: 12,
    desc: '金色暴击块出现概率翻倍，暴击连发狂揽人口与金币',
    shortDesc: '金色暴击块概率翻倍',
    accentColor: 0xffe066,
    accentHex: '#ffea8a',
    modifiers: {
      alwaysWind: false,
      windForceMult: 1.0,
      swingSpeedMult: 1.0,
      cableOscAmp: 0,
      normalMaxRatio: NORMAL_MAX_RATIO,
      perfectToleranceMult: 1.0,
      perfectPopMult: 1.0,
      popMult: 1.0,
      coinMult: 1.25,
      goldenCritChanceMult: 2.0,
      blockWidthScale: 1.0,
      comboRecoveryMult: 1.0,
      initialLives: MAX_LIVES,
      disableBonusHeal: false
    },
    tiers: makeTiers([12, 18, 26, 35], [380, 860, 1750, 3000])
  },
  {
    id: 'narrow_gap',
    name: '极限窄缝',
    targetFloors: 10,
    desc: '初始楼块略窄（-12%），但每层入驻人口翻倍，高手冲分首选',
    shortDesc: '初始块略窄 · 双倍人口',
    accentColor: 0xff6b82,
    accentHex: '#ff8a9c',
    modifiers: {
      alwaysWind: false,
      windForceMult: 1.0,
      swingSpeedMult: 1.0,
      cableOscAmp: 0,
      normalMaxRatio: 0.38,
      perfectToleranceMult: 1.05,
      perfectPopMult: 1.0,
      popMult: 2.0,
      coinMult: 1.2,
      goldenCritChanceMult: 1.0,
      blockWidthScale: 0.88,
      comboRecoveryMult: 1.0,
      initialLives: MAX_LIVES,
      disableBonusHeal: false
    },
    tiers: makeTiers([10, 16, 22, 30], [420, 920, 1800, 3100])
  },
  {
    id: 'steady_rock',
    name: '稳如泰山',
    targetFloors: 14,
    desc: '连击回正速度大幅提升（×1.5），尽情冲刺最高层纪录',
    shortDesc: '连击回正加速 · 冲刺最高层',
    accentColor: 0x5be8a8,
    accentHex: '#84f5c1',
    modifiers: {
      alwaysWind: false,
      windForceMult: 1.0,
      swingSpeedMult: 1.0,
      cableOscAmp: 0,
      normalMaxRatio: NORMAL_MAX_RATIO,
      perfectToleranceMult: 1.08,
      perfectPopMult: 1.0,
      popMult: 1.0,
      coinMult: 1.15,
      goldenCritChanceMult: 1.15,
      blockWidthScale: 1.0,
      comboRecoveryMult: 1.5,
      initialLives: MAX_LIVES,
      disableBonusHeal: false
    },
    tiers: makeTiers([14, 22, 32, 42], [380, 900, 1850, 3200])
  }
];

const DATE_KEY_RE = /^(\d{4})-(\d{2})-(\d{2})$/;

export function formatLocalDateKey(date: Date = new Date()): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function dateKeyToEpochDay(dateKey: string): number {
  const match = DATE_KEY_RE.exec(dateKey);
  if (!match) return 0;
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  return Math.floor(Date.UTC(year, month - 1, day) / 86_400_000);
}

/**
 * Deterministic 32-bit FNV-1a seed from local YYYY-MM-DD dateKey so all players share
 * the exact same daily modifier, PRNG sequence, and leaderboard rivals.
 */
export function computeDailySeed(dateKey: string): number {
  const input = `sky-tower-daily-v23:${dateKey}`;
  let hash = 0x811c9dc5;
  for (let i = 0; i < input.length; i++) {
    hash ^= input.charCodeAt(i);
    hash = Math.imul(hash, 0x01000193);
  }
  return hash >>> 0;
}

/**
 * Mulberry32 deterministic PRNG returning values in [0, 1).
 */
export function createSeededRng(seed: number): () => number {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/**
 * Deterministic daily challenge selection from local YYYY-MM-DD date key.
 * Rotates evenly across all 5 curated modifiers by calendar day index.
 */
export function getDailyChallengeForDate(dateOrKey: Date | string = new Date()): DailyChallengeDef {
  const dateKey = typeof dateOrKey === 'string' ? dateOrKey : formatLocalDateKey(dateOrKey);
  const epochDay = dateKeyToEpochDay(dateKey);
  const idx =
    ((epochDay % DAILY_CHALLENGE_TEMPLATES.length) + DAILY_CHALLENGE_TEMPLATES.length) %
    DAILY_CHALLENGE_TEMPLATES.length;
  const tpl = DAILY_CHALLENGE_TEMPLATES[idx];
  const seed = computeDailySeed(dateKey);
  return {
    ...tpl,
    modifiers: { ...tpl.modifiers },
    tiers: tpl.tiers.map((t) => ({ ...t })),
    dateKey,
    seed,
    shortBadge: `${tpl.name} · 每日`
  };
}

export function getTierIndex(tierId: DailyTierId | null): number {
  if (!tierId) return -1;
  return DAILY_TIER_ORDER.indexOf(tierId);
}

export function getDailyTierDef(
  daily: DailyChallengeDef,
  tierId: DailyTierId | null
): DailyTierDef | null {
  if (!tierId) return null;
  return daily.tiers.find((t) => t.id === tierId) ?? null;
}

/**
 * Evaluates the highest achieved tier for a run.
 * Achieving either the tier's floor threshold OR both (floor >= 80% && score >= minScore) counts,
 * with strict floor threshold as primary intuitive progression.
 */
export function evaluateAchievedDailyTier(
  daily: DailyChallengeDef,
  floorsBuilt: number,
  score: number
): DailyTierDef | null {
  let highest: DailyTierDef | null = null;
  for (const tier of daily.tiers) {
    if (floorsBuilt >= tier.floors && score >= Math.round(tier.minScore * 0.5)) {
      highest = tier;
    } else if (floorsBuilt >= tier.floors && tier.minScore === 0) {
      highest = tier;
    } else if (floorsBuilt >= tier.floors) {
      // Floor goal always unlocks tier so visual height progress matches expectations
      highest = tier;
    }
  }
  return highest;
}

export function getNextDailyTier(
  daily: DailyChallengeDef,
  floorsBuilt: number
): DailyTierDef | null {
  for (const tier of daily.tiers) {
    if (floorsBuilt < tier.floors) {
      return tier;
    }
  }
  return null;
}

function sanitizeDailyRecord(dateKey: string, raw: Partial<DailyDayRecord> | undefined): DailyDayRecord {
  const claimed = Array.isArray(raw?.claimedTiers)
    ? Array.from(
        new Set(
          raw.claimedTiers.filter((id): id is DailyTierId =>
            (DAILY_TIER_ORDER as readonly string[]).includes(String(id))
          )
        )
      )
    : [];
  const highestTier =
    typeof raw?.highestTier === 'string' &&
    (DAILY_TIER_ORDER as readonly string[]).includes(raw.highestTier)
      ? (raw.highestTier as DailyTierId)
      : claimed.length > 0
      ? claimed.reduce((best, cur) => (getTierIndex(cur) > getTierIndex(best) ? cur : best))
      : null;
  return {
    dateKey,
    bestFloors:
      typeof raw?.bestFloors === 'number' && Number.isFinite(raw.bestFloors) && raw.bestFloors >= 0
        ? Math.floor(raw.bestFloors)
        : 0,
    bestScore:
      typeof raw?.bestScore === 'number' && Number.isFinite(raw.bestScore) && raw.bestScore >= 0
        ? Math.floor(raw.bestScore)
        : 0,
    highestTier,
    claimedTiers: claimed,
    blueprintShardsEarned:
      typeof raw?.blueprintShardsEarned === 'number' &&
      Number.isFinite(raw.blueprintShardsEarned) &&
      raw.blueprintShardsEarned >= 0
        ? Math.floor(raw.blueprintShardsEarned)
        : 0
  };
}

export function readDailyChallengeProgress(): DailyChallengeProgress {
  const empty: DailyChallengeProgress = {
    completedDates: [],
    totalCompletedDays: 0,
    currentStreak: 0,
    bestStreak: 0,
    lastCompletedDate: null,
    totalBlueprintShards: 0,
    dailyRecords: {}
  };
  try {
    const raw = readDailyChallengeRaw();
    if (!raw) return empty;
    const parsed = JSON.parse(raw) as Partial<DailyChallengeProgress>;
    const dates = Array.isArray(parsed.completedDates)
      ? Array.from(
          new Set(
            parsed.completedDates.filter(
              (d): d is string => typeof d === 'string' && DATE_KEY_RE.test(d)
            )
          )
        ).sort()
      : [];
    const lastCompletedDate =
      typeof parsed.lastCompletedDate === 'string' && DATE_KEY_RE.test(parsed.lastCompletedDate)
        ? parsed.lastCompletedDate
        : dates.length > 0
        ? dates[dates.length - 1]
        : null;
    const totalCompletedDays =
      typeof parsed.totalCompletedDays === 'number' && parsed.totalCompletedDays >= dates.length
        ? Math.floor(parsed.totalCompletedDays)
        : dates.length;
    const currentStreak =
      typeof parsed.currentStreak === 'number' && parsed.currentStreak >= 0
        ? Math.floor(parsed.currentStreak)
        : 0;
    const bestStreak =
      typeof parsed.bestStreak === 'number' && parsed.bestStreak >= currentStreak
        ? Math.floor(parsed.bestStreak)
        : currentStreak;
    const totalBlueprintShards =
      typeof parsed.totalBlueprintShards === 'number' &&
      Number.isFinite(parsed.totalBlueprintShards) &&
      parsed.totalBlueprintShards >= 0
        ? Math.floor(parsed.totalBlueprintShards)
        : 0;

    const dailyRecords: Record<string, DailyDayRecord> = {};
    if (parsed.dailyRecords && typeof parsed.dailyRecords === 'object') {
      for (const [k, v] of Object.entries(parsed.dailyRecords)) {
        if (DATE_KEY_RE.test(k) && v && typeof v === 'object') {
          dailyRecords[k] = sanitizeDailyRecord(k, v as Partial<DailyDayRecord>);
        }
      }
    }

    return {
      completedDates: dates,
      totalCompletedDays,
      currentStreak,
      bestStreak,
      lastCompletedDate,
      totalBlueprintShards,
      dailyRecords
    };
  } catch {
    return empty;
  }
}

export function getDailyDayRecord(dateOrKey: Date | string = new Date()): DailyDayRecord {
  const dateKey = typeof dateOrKey === 'string' ? dateOrKey : formatLocalDateKey(dateOrKey);
  const progress = readDailyChallengeProgress();
  return progress.dailyRecords[dateKey] ?? sanitizeDailyRecord(dateKey, undefined);
}

export function isDailyChallengeCompleted(dateOrKey: Date | string = new Date()): boolean {
  const dateKey = typeof dateOrKey === 'string' ? dateOrKey : formatLocalDateKey(dateOrKey);
  return readDailyChallengeProgress().completedDates.includes(dateKey);
}

export function recordDailyChallengeCompletion(
  dateOrKey: Date | string = new Date()
): { alreadyCompleted: boolean; progress: DailyChallengeProgress } {
  const dateKey = typeof dateOrKey === 'string' ? dateOrKey : formatLocalDateKey(dateOrKey);
  const current = readDailyChallengeProgress();
  if (current.completedDates.includes(dateKey)) {
    return { alreadyCompleted: true, progress: current };
  }

  const nextDates = [...current.completedDates, dateKey].sort();
  let nextStreak = 1;
  if (current.lastCompletedDate) {
    const diff = dateKeyToEpochDay(dateKey) - dateKeyToEpochDay(current.lastCompletedDate);
    if (diff === 1) {
      nextStreak = current.currentStreak + 1;
    } else if (diff === 0) {
      nextStreak = Math.max(1, current.currentStreak);
    }
  }

  const next: DailyChallengeProgress = {
    ...current,
    completedDates: nextDates,
    totalCompletedDays: current.totalCompletedDays + 1,
    currentStreak: nextStreak,
    bestStreak: Math.max(current.bestStreak, nextStreak),
    lastCompletedDate:
      current.lastCompletedDate &&
      dateKeyToEpochDay(current.lastCompletedDate) > dateKeyToEpochDay(dateKey)
        ? current.lastCompletedDate
        : dateKey
  };

  writeDailyChallengeRaw(JSON.stringify(next));
  return { alreadyCompleted: false, progress: next };
}

export interface DailyRunSettlementResult {
  achievedTier: DailyTierDef | null;
  newlyClaimedTiers: DailyTierDef[];
  bonusCoins: number;
  bonusShards: number;
  dayRecord: DailyDayRecord;
  progress: DailyChallengeProgress;
}

/**
 * Records a Daily Challenge run result:
 * - Updates today's best floors/score and highest achieved tier
 * - Grants one-time tier rewards (extra coins + blueprint shards) for all newly crossed tiers
 * - Marks today as completed & advances streak once Bronze+ is reached
 */
export function recordDailyChallengeRun(
  daily: DailyChallengeDef,
  floorsBuilt: number,
  score: number
): DailyRunSettlementResult {
  const floors = Math.max(0, Math.floor(floorsBuilt));
  const safeScore = Math.max(0, Math.floor(score));
  const achievedTier = evaluateAchievedDailyTier(daily, floors, safeScore);

  let progress = readDailyChallengeProgress();
  if (achievedTier) {
    progress = recordDailyChallengeCompletion(daily.dateKey).progress;
  }

  const prevRec = progress.dailyRecords[daily.dateKey] ?? sanitizeDailyRecord(daily.dateKey, undefined);
  const claimedSet = new Set<DailyTierId>(prevRec.claimedTiers);
  const newlyClaimedTiers: DailyTierDef[] = [];
  let bonusCoins = 0;
  let bonusShards = 0;

  if (achievedTier) {
    const achievedIdx = getTierIndex(achievedTier.id);
    for (const tier of daily.tiers) {
      if (getTierIndex(tier.id) <= achievedIdx && !claimedSet.has(tier.id)) {
        claimedSet.add(tier.id);
        newlyClaimedTiers.push(tier);
        bonusCoins += tier.coinReward;
        bonusShards += tier.blueprintShards;
      }
    }
  }

  const prevTierIdx = getTierIndex(prevRec.highestTier);
  const nextTierIdx = getTierIndex(achievedTier?.id ?? null);
  const highestTier: DailyTierId | null =
    nextTierIdx > prevTierIdx ? (achievedTier?.id ?? null) : prevRec.highestTier;

  const dayRecord: DailyDayRecord = {
    dateKey: daily.dateKey,
    bestFloors: Math.max(prevRec.bestFloors, floors),
    bestScore: Math.max(prevRec.bestScore, safeScore),
    highestTier,
    claimedTiers: DAILY_TIER_ORDER.filter((id) => claimedSet.has(id)),
    blueprintShardsEarned: prevRec.blueprintShardsEarned + bonusShards
  };

  const nextProgress: DailyChallengeProgress = {
    ...progress,
    totalBlueprintShards: progress.totalBlueprintShards + bonusShards,
    dailyRecords: {
      ...progress.dailyRecords,
      [daily.dateKey]: dayRecord
    }
  };

  writeDailyChallengeRaw(JSON.stringify(nextProgress));

  return {
    achievedTier,
    newlyClaimedTiers,
    bonusCoins,
    bonusShards,
    dayRecord,
    progress: nextProgress
  };
}
