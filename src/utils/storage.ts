import { getWx } from '../platform/wxAdapter.ts';
import {
  BUILDING_TIERS,
  type BuildingTier,
  CITY_GRID_SIZE,
  type CityBoardState,
  computeBuildingStars,
  createEmptyCityBoard
} from '../rules/cityRules.ts';

export interface BestRecord {
  bestFloors: number;
  bestPopulation: number;
}

const STORAGE_KEY = 'sky_tower_best_v1';
const CITY_STORAGE_KEY = 'sky_tower_city_v1';
const CITY_RANK_KEY = 'sky_tower_city_rank_v1';
const SELECTED_THEME_KEY = 'sky_tower_selected_theme_v1';
const UNLOCKED_THEMES_KEY = 'sky_tower_unlocked_themes_v1';
const DAILY_CHALLENGE_KEY = 'sky_tower_daily_v1';
const DAILY_LEADERBOARD_KEY = 'sky_tower_daily_lb_v1';
const CITY_ECONOMY_KEY = 'sky_tower_economy_v1';
const PLAYER_STATS_KEY = 'sky_tower_player_stats_v1';

function getStorageItem(key: string): string | null {
  try {
    const wxApi = getWx();
    if (wxApi && typeof wxApi.getStorageSync === 'function') {
      const val = wxApi.getStorageSync(key);
      if (val === undefined || val === null || val === '') return null;
      return typeof val === 'string' ? val : JSON.stringify(val);
    }
    if (typeof window !== 'undefined' && window.localStorage) {
      return window.localStorage.getItem(key);
    }
    return null;
  } catch {
    return null;
  }
}

function setStorageItem(key: string, value: string): void {
  try {
    const wxApi = getWx();
    if (wxApi && typeof wxApi.setStorageSync === 'function') {
      wxApi.setStorageSync(key, value);
      return;
    }
    if (typeof window !== 'undefined' && window.localStorage) {
      window.localStorage.setItem(key, value);
    }
  } catch {
    // Ignore storage quota or private mode restrictions
  }
}

export function readStorageRaw(key: string): string | null {
  return getStorageItem(key);
}

export function writeStorageRaw(key: string, value: string): void {
  setStorageItem(key, value);
}

export function readSelectedThemeIdRaw(): string | null {
  return getStorageItem(SELECTED_THEME_KEY);
}

export function writeSelectedThemeIdRaw(themeId: string): void {
  setStorageItem(SELECTED_THEME_KEY, themeId);
}

export function readUnlockedThemeIdsRaw(): string[] {
  try {
    const raw = getStorageItem(UNLOCKED_THEMES_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed.filter((x): x is string => typeof x === 'string') : [];
  } catch {
    return [];
  }
}

export function writeUnlockedThemeIdsRaw(ids: readonly string[]): void {
  setStorageItem(UNLOCKED_THEMES_KEY, JSON.stringify(ids));
}

export function readDailyChallengeRaw(): string | null {
  return getStorageItem(DAILY_CHALLENGE_KEY);
}

export function writeDailyChallengeRaw(value: string): void {
  setStorageItem(DAILY_CHALLENGE_KEY, value);
}

export function readDailyLeaderboardRaw(): string | null {
  return getStorageItem(DAILY_LEADERBOARD_KEY);
}

export function writeDailyLeaderboardRaw(value: string): void {
  setStorageItem(DAILY_LEADERBOARD_KEY, value);
}

export function readCityEconomyRaw(): string | null {
  return getStorageItem(CITY_ECONOMY_KEY);
}

export function writeCityEconomyRaw(value: string): void {
  setStorageItem(CITY_ECONOMY_KEY, value);
}

export interface PlayerStatsRecord {
  totalRoundsPlayed: number;
}

export function readPlayerStats(): PlayerStatsRecord {
  try {
    const raw = getStorageItem(PLAYER_STATS_KEY);
    if (!raw) return { totalRoundsPlayed: 0 };
    const parsed = JSON.parse(raw) as Partial<PlayerStatsRecord>;
    return {
      totalRoundsPlayed:
        typeof parsed.totalRoundsPlayed === 'number' &&
        Number.isFinite(parsed.totalRoundsPlayed) &&
        parsed.totalRoundsPlayed >= 0
          ? Math.floor(parsed.totalRoundsPlayed)
          : 0
    };
  } catch {
    return { totalRoundsPlayed: 0 };
  }
}

export function writePlayerStats(stats: PlayerStatsRecord): void {
  setStorageItem(
    PLAYER_STATS_KEY,
    JSON.stringify({
      totalRoundsPlayed: Math.max(0, Math.floor(stats.totalRoundsPlayed))
    })
  );
}

export function readTotalRoundsPlayed(): number {
  return readPlayerStats().totalRoundsPlayed;
}

export function incrementTotalRoundsPlayed(): number {
  const current = readPlayerStats();
  const next = current.totalRoundsPlayed + 1;
  writePlayerStats({ totalRoundsPlayed: next });
  return next;
}

export function readBestRecord(): BestRecord {
  try {
    const raw = getStorageItem(STORAGE_KEY);
    if (!raw) return { bestFloors: 0, bestPopulation: 0 };
    const parsed = JSON.parse(raw) as Partial<BestRecord>;
    return {
      bestFloors: typeof parsed.bestFloors === 'number' ? parsed.bestFloors : 0,
      bestPopulation: typeof parsed.bestPopulation === 'number' ? parsed.bestPopulation : 0
    };
  } catch {
    return { bestFloors: 0, bestPopulation: 0 };
  }
}

export function writeBestRecord(record: BestRecord): void {
  setStorageItem(STORAGE_KEY, JSON.stringify(record));
}

function isValidTier(value: unknown): value is BuildingTier {
  return typeof value === 'string' && (BUILDING_TIERS as readonly string[]).includes(value);
}

export function readCityBoard(): CityBoardState {
  try {
    const raw = getStorageItem(CITY_STORAGE_KEY);
    if (!raw) return createEmptyCityBoard();
    const parsed = JSON.parse(raw) as Partial<CityBoardState>;
    if (!Array.isArray(parsed.grid) || parsed.grid.length !== CITY_GRID_SIZE) {
      return createEmptyCityBoard();
    }

    const fallback = createEmptyCityBoard();
    for (let r = 0; r < CITY_GRID_SIZE; r++) {
      const row = parsed.grid[r];
      if (!Array.isArray(row) || row.length !== CITY_GRID_SIZE) continue;
      for (let c = 0; c < CITY_GRID_SIZE; c++) {
        const b = row[c]?.building;
        if (b && isValidTier(b.tier) && typeof b.population === 'number') {
          fallback.grid[r][c] = {
            building: {
              tier: b.tier,
              population: Math.max(0, Math.round(b.population)),
              stars: computeBuildingStars(b.tier, b.population),
              maxCombo: typeof b.maxCombo === 'number' ? Math.max(0, b.maxCombo) : 0
            }
          };
        }
      }
    }
    return fallback;
  } catch {
    return createEmptyCityBoard();
  }
}

export function writeCityBoard(board: CityBoardState): void {
  setStorageItem(CITY_STORAGE_KEY, JSON.stringify(board));
}

export function readLastCityRankLevel(): number {
  try {
    const raw = getStorageItem(CITY_RANK_KEY);
    if (!raw) return 1;
    const parsed = Number(raw);
    return Number.isFinite(parsed) && parsed >= 1 ? Math.floor(parsed) : 1;
  } catch {
    return 1;
  }
}

export function writeLastCityRankLevel(level: number): void {
  setStorageItem(CITY_RANK_KEY, String(Math.floor(level)));
}
