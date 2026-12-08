import {
  BUILDING_TIERS,
  BuildingTier,
  CITY_GRID_SIZE,
  CityBoardState,
  computeBuildingStars,
  createEmptyCityBoard
} from '../rules/cityRules.ts';

export interface BestRecord {
  bestFloors: number;
  bestPopulation: number;
}

const STORAGE_KEY = 'sky_tower_best_v1';
const CITY_STORAGE_KEY = 'sky_tower_city_v1';

export function readBestRecord(): BestRecord {
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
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
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(record));
  } catch {
    // Ignore storage quota or private mode restrictions
  }
}

function isValidTier(value: unknown): value is BuildingTier {
  return typeof value === 'string' && (BUILDING_TIERS as readonly string[]).includes(value);
}

export function readCityBoard(): CityBoardState {
  try {
    const raw = window.localStorage.getItem(CITY_STORAGE_KEY);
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
  try {
    window.localStorage.setItem(CITY_STORAGE_KEY, JSON.stringify(board));
  } catch {
    // Ignore storage quota or private mode restrictions
  }
}
