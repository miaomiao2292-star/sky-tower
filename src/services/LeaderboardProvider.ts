import {
  computeDailySeed,
  createSeededRng,
  evaluateAchievedDailyTier,
  getDailyChallengeForDate,
  getNextDailyTier,
  type DailyChallengeDef,
  type DailyTierId
} from '../data/dailyChallenge.ts';
import { readDailyLeaderboardRaw, writeDailyLeaderboardRaw } from '../utils/storage.ts';

export interface LeaderboardEntry {
  id: string;
  name: string;
  floors: number;
  score: number;
  isPlayer: boolean;
  rank: number; // 1-based rank
  tierId: DailyTierId | null;
}

export interface DailyLeaderboardSnapshot {
  dateKey: string;
  entries: LeaderboardEntry[];
  playerEntry: LeaderboardEntry | null;
  playerRank: number | null;
  totalParticipants: number;
  beatPercent: number;
  aboveEntry: LeaderboardEntry | null;
  belowEntry: LeaderboardEntry | null;
}

export interface LeaderboardProvider {
  getDailyLeaderboard(dateKey: string): DailyLeaderboardSnapshot;
  submitScore(dateKey: string, score: number, floors: number): DailyLeaderboardSnapshot;
}

export interface SurpassTarget {
  rival: LeaderboardEntry;
  /** Floors needed to strictly surpass this rival (rival.floors + 1 - currentFloors) */
  floorsRemaining: number;
  /** The rank the player will immediately reach upon surpassing this rival */
  targetRank: number;
}

export interface ReviveUrgencyInfo {
  headline: string;
  isUrgent: boolean;
  kind: 'rival' | 'record' | 'tier' | 'city' | 'default';
}

interface StoredDailyPlayerScore {
  floors: number;
  score: number;
}

const ARCHITECT_NAMES: readonly string[] = [
  '云端工匠',
  '天际线狂人',
  '平流层筑梦师',
  '黄金焊工',
  '塔吊老炮',
  '钢索舞者',
  '云海测绘员',
  '摩天总师',
  '稳楼奇才',
  '霓虹设计院',
  '高空飞侠',
  '重力驯服者',
  '风口建筑师',
  '千尺吊车手',
  '苍穹地基王',
  '星河建造师',
  '笔直强迫症',
  '混凝土诗人',
  '绝壁起高楼',
  '极速起吊机',
  '玻璃幕墙侠',
  '城市天际眼',
  '楼顶守望者',
  '连击大师兄',
  '重心平衡仪',
  '风暴逆行者',
  '精工校准师',
  '高空艺术家',
  '百层逐梦人',
  '云顶规划局',
  '蓝图收藏家',
  '铁塔指挥官',
  '落日建筑迷',
  '地标缔造者',
  '钢骨传奇',
  '云霄先锋'
];

export const DAILY_LEADERBOARD_RIVAL_COUNT = 30;

function readPlayerDailyScores(): Record<string, StoredDailyPlayerScore> {
  try {
    const raw = readDailyLeaderboardRaw();
    if (!raw) return {};
    const parsed = JSON.parse(raw) as Record<string, Partial<StoredDailyPlayerScore>>;
    const out: Record<string, StoredDailyPlayerScore> = {};
    for (const [k, v] of Object.entries(parsed)) {
      if (
        v &&
        typeof v.floors === 'number' &&
        Number.isFinite(v.floors) &&
        typeof v.score === 'number' &&
        Number.isFinite(v.score)
      ) {
        out[k] = {
          floors: Math.max(0, Math.floor(v.floors)),
          score: Math.max(0, Math.floor(v.score))
        };
      }
    }
    return out;
  } catch {
    return {};
  }
}

function writePlayerDailyScores(records: Record<string, StoredDailyPlayerScore>): void {
  writeDailyLeaderboardRaw(JSON.stringify(records));
}

export function computeBeatPercent(rank: number | null, total: number): number {
  if (rank === null || total <= 1) return 0;
  if (rank <= 1) return 99;
  const pct = Math.round(((total - rank) / (total - 1)) * 98);
  return Math.max(1, Math.min(99, pct));
}

/**
 * Generates 30 deterministic seeded rivals for a given YYYY-MM-DD date with a smooth,
 * realistic floor & score gradient spanning from below Bronze up above Diamond.
 */
export function generateDailyRivals(dateKey: string): LeaderboardEntry[] {
  const daily = getDailyChallengeForDate(dateKey);
  const seed = computeDailySeed(`${dateKey}:leaderboard`);
  const rng = createSeededRng(seed);

  // Deterministic Fisher-Yates shuffle of architect codenames
  const names = [...ARCHITECT_NAMES];
  for (let i = names.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    const tmp = names[i];
    names[i] = names[j];
    names[j] = tmp;
  }

  const bronzeFloor = daily.tiers[0]?.floors ?? 10;
  const diamondFloor = daily.tiers[3]?.floors ?? 35;
  const minFloor = Math.max(4, bronzeFloor - 5);
  const maxFloor = diamondFloor + 8;

  const popScale =
    (daily.modifiers.popMult ?? 1) * (daily.modifiers.perfectPopMult > 1 ? 1.35 : 1);

  const rawEntries: Array<Omit<LeaderboardEntry, 'rank'>> = [];
  for (let i = 0; i < DAILY_LEADERBOARD_RIVAL_COUNT; i++) {
    // t = 0 (rank 30 weakest) -> t = 1 (rank 1 strongest), slightly curved for tighter mid-ladder
    const t = i / (DAILY_LEADERBOARD_RIVAL_COUNT - 1);
    const curved = Math.pow(t, 1.08);
    const jitter = Math.round((rng() - 0.5) * 1.4);
    const floors = Math.max(
      minFloor,
      Math.min(maxFloor + 2, Math.round(minFloor + (maxFloor - minFloor) * curved) + jitter)
    );
    const avgPerFloor = (28 + t * 44 + rng() * 14) * popScale;
    const score = Math.max(floors * 18, Math.round(floors * avgPerFloor));
    const tier = evaluateAchievedDailyTier(daily, floors, score);

    rawEntries.push({
      id: `rival-${dateKey}-${i + 1}`,
      name: names[i % names.length],
      floors,
      score,
      isPlayer: false,
      tierId: tier?.id ?? null
    });
  }

  return sortAndRankEntries(rawEntries);
}

function sortAndRankEntries(items: Array<Omit<LeaderboardEntry, 'rank'>>): LeaderboardEntry[] {
  const sorted = [...items].sort((a, b) => {
    if (b.floors !== a.floors) return b.floors - a.floors;
    if (b.score !== a.score) return b.score - a.score;
    if (a.isPlayer !== b.isPlayer) return a.isPlayer ? -1 : 1;
    return a.id.localeCompare(b.id);
  });

  return sorted.map((item, idx) => ({
    ...item,
    rank: idx + 1
  }));
}

/**
 * Given the sorted rivals list (excluding the player) and the player's current live floors,
 * returns the next rival immediately ahead of the player to surpass.
 * Crossing `floorsBuilt > rival.floors` strictly surpasses that rival.
 */
export function computeNextSurpassTarget(
  rivalsOnly: readonly LeaderboardEntry[],
  currentFloors: number
): SurpassTarget | null {
  // Rivals are sorted best-first (rank 1 at index 0, rank 30 at index 29).
  // Walk from bottom (weakest) up to find the first rival with rival.floors >= currentFloors.
  const sorted = [...rivalsOnly].sort((a, b) => b.floors - a.floors || b.score - a.score);
  for (let i = sorted.length - 1; i >= 0; i--) {
    const rival = sorted[i];
    if (rival.floors >= currentFloors) {
      return {
        rival: { ...rival, rank: i + 1 },
        floorsRemaining: rival.floors + 1 - currentFloors,
        targetRank: i + 1
      };
    }
  }
  return null;
}

/**
 * Computes the player's live rank among the 30 daily rivals at the given height & score.
 */
export function computeLiveDailyRank(
  rivalsOnly: readonly LeaderboardEntry[],
  currentFloors: number,
  currentScore: number
): number {
  let ahead = 0;
  for (const r of rivalsOnly) {
    if (r.floors > currentFloors || (r.floors === currentFloors && r.score > currentScore)) {
      ahead += 1;
    }
  }
  return ahead + 1;
}

/**
 * Computes high-emotion revive prompt copy based on live distance to rival / record / tier.
 */
export function computeReviveUrgency(opts: {
  mode: 'quick' | 'city' | 'daily';
  floorsBuilt: number;
  targetFloors?: number | null;
  personalBestFloors?: number;
  daily?: DailyChallengeDef | null;
  nextRival?: SurpassTarget | null;
}): ReviveUrgencyInfo {
  const { mode, floorsBuilt, targetFloors, personalBestFloors = 0, daily, nextRival } = opts;

  // Priority 1: Daily rival within 5 floors
  if (mode === 'daily' && nextRival && nextRival.floorsRemaining > 0 && nextRival.floorsRemaining <= 5) {
    return {
      headline: `仅差 ${nextRival.floorsRemaining} 层超越【${nextRival.rival.name}】！`,
      isUrgent: true,
      kind: 'rival'
    };
  }

  // Priority 2: Classic personal record within 5 floors
  if (mode === 'quick' && personalBestFloors > 0) {
    const distToRecord = personalBestFloors + 1 - floorsBuilt;
    if (distToRecord > 0 && distToRecord <= 5) {
      return {
        headline: `仅差 ${distToRecord} 层刷新个人纪录！`,
        isUrgent: true,
        kind: 'record'
      };
    }
  }

  // Priority 3: Daily challenge next tier within 5 floors
  if (mode === 'daily' && daily) {
    const nextTier = getNextDailyTier(daily, floorsBuilt);
    if (nextTier) {
      const distToTier = nextTier.floors - floorsBuilt;
      if (distToTier > 0 && distToTier <= 5) {
        return {
          headline: `仅差 ${distToTier} 层达成【${nextTier.name}】段位！`,
          isUrgent: true,
          kind: 'tier'
        };
      }
    }
  }

  // Priority 4: City mode topping out
  if (mode === 'city' && targetFloors !== null && targetFloors !== undefined) {
    const remain = Math.max(1, targetFloors - floorsBuilt);
    return {
      headline: `距离封顶仅差 ${remain} 层！立即挽救大楼`,
      isUrgent: remain <= 5,
      kind: 'city'
    };
  }

  return {
    headline: `已盖至 ${floorsBuilt} 层 · 再冲一波更高纪录！`,
    isUrgent: false,
    kind: 'default'
  };
}

export class SeededTierLeaderboardProvider implements LeaderboardProvider {
  public getDailyLeaderboard(dateKey: string): DailyLeaderboardSnapshot {
    const daily = getDailyChallengeForDate(dateKey);
    const rivals = generateDailyRivals(dateKey);
    const saved = readPlayerDailyScores()[dateKey];

    const combined: Array<Omit<LeaderboardEntry, 'rank'>> = rivals.map(({ rank: _r, ...rest }) => rest);
    if (saved && (saved.floors > 0 || saved.score > 0)) {
      const playerTier = evaluateAchievedDailyTier(daily, saved.floors, saved.score);
      combined.push({
        id: 'player',
        name: '我（今日最佳）',
        floors: saved.floors,
        score: saved.score,
        isPlayer: true,
        tierId: playerTier?.id ?? null
      });
    }

    const entries = sortAndRankEntries(combined);
    const playerIdx = entries.findIndex((e) => e.isPlayer);
    const playerEntry = playerIdx >= 0 ? entries[playerIdx] : null;
    const playerRank = playerEntry ? playerEntry.rank : null;
    const totalParticipants = entries.length;

    return {
      dateKey,
      entries,
      playerEntry,
      playerRank,
      totalParticipants,
      beatPercent: computeBeatPercent(playerRank, totalParticipants),
      aboveEntry: playerIdx > 0 ? entries[playerIdx - 1] : null,
      belowEntry: playerIdx >= 0 && playerIdx < entries.length - 1 ? entries[playerIdx + 1] : null
    };
  }

  public submitScore(dateKey: string, score: number, floors: number): DailyLeaderboardSnapshot {
    const safeFloors = Math.max(0, Math.floor(floors));
    const safeScore = Math.max(0, Math.floor(score));
    const records = readPlayerDailyScores();
    const prev = records[dateKey];

    const shouldUpdate =
      !prev ||
      safeFloors > prev.floors ||
      (safeFloors === prev.floors && safeScore > prev.score);

    if (shouldUpdate && (safeFloors > 0 || safeScore > 0)) {
      records[dateKey] = {
        floors: safeFloors,
        score: safeScore
      };
      writePlayerDailyScores(records);
    }

    return this.getDailyLeaderboard(dateKey);
  }
}

export const leaderboardProvider: LeaderboardProvider = new SeededTierLeaderboardProvider();
