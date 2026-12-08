export const CITY_GRID_SIZE = 5;

export type BuildingTier = 'blue' | 'red' | 'green' | 'yellow';

export const BUILDING_TIERS: readonly BuildingTier[] = ['blue', 'red', 'green', 'yellow'];

export interface BuildingDef {
  id: BuildingTier;
  name: string;
  shortName: string;
  targetFloors: number;
  toppingBonus: number;
  accentHex: string;
  accentColor: number;
  cardBg: number;
  requires: readonly BuildingTier[];
  requirementText: string;
  starThresholds: readonly [number, number, number];
}

export const BUILDING_DEFS: Record<BuildingTier, BuildingDef> = {
  blue: {
    id: 'blue',
    name: '现代公寓',
    shortName: '蓝楼',
    targetFloors: 10,
    toppingBonus: 40,
    accentHex: '#4da3ff',
    accentColor: 0x4da3ff,
    cardBg: 0x13345e,
    requires: [],
    requirementText: '可建于任意空地',
    starThresholds: [220, 380, 560]
  },
  red: {
    id: 'red',
    name: '商务大厦',
    shortName: '红楼',
    targetFloors: 20,
    toppingBonus: 80,
    accentHex: '#ff6b6b',
    accentColor: 0xff6b6b,
    cardBg: 0x5c1b22,
    requires: ['blue'],
    requirementText: '需相邻蓝楼',
    starThresholds: [500, 880, 1300]
  },
  green: {
    id: 'green',
    name: '生态中心',
    shortName: '绿楼',
    targetFloors: 30,
    toppingBonus: 120,
    accentHex: '#46d68f',
    accentColor: 0x46d68f,
    cardBg: 0x124c35,
    requires: ['blue', 'red'],
    requirementText: '需相邻蓝楼 + 红楼',
    starThresholds: [850, 1450, 2150]
  },
  yellow: {
    id: 'yellow',
    name: '地标金塔',
    shortName: '黄楼',
    targetFloors: 40,
    toppingBonus: 160,
    accentHex: '#ffd454',
    accentColor: 0xffd454,
    cardBg: 0x5c420c,
    requires: ['blue', 'red', 'green'],
    requirementText: '需相邻蓝 + 红 + 绿楼',
    starThresholds: [1300, 2200, 3200]
  }
};

export interface PlacedBuilding {
  tier: BuildingTier;
  population: number;
  stars: 1 | 2 | 3;
  maxCombo: number;
}

export interface CityTile {
  building: PlacedBuilding | null;
}

export interface CityBoardState {
  grid: CityTile[][];
}

export function createEmptyCityBoard(): CityBoardState {
  const grid: CityTile[][] = [];
  for (let r = 0; r < CITY_GRID_SIZE; r++) {
    const row: CityTile[] = [];
    for (let c = 0; c < CITY_GRID_SIZE; c++) {
      row.push({ building: null });
    }
    grid.push(row);
  }
  return { grid };
}

function cloneBoard(board: CityBoardState): CityBoardState {
  return {
    grid: board.grid.map((row) =>
      row.map((tile) => ({
        building: tile.building ? { ...tile.building } : null
      }))
    )
  };
}

export function getOrthogonalNeighborTiers(
  board: CityBoardState,
  row: number,
  col: number
): Set<BuildingTier> {
  const result = new Set<BuildingTier>();
  const dirs = [
    [-1, 0],
    [1, 0],
    [0, -1],
    [0, 1]
  ];
  for (const [dr, dc] of dirs) {
    const nr = row + dr;
    const nc = col + dc;
    if (nr < 0 || nr >= CITY_GRID_SIZE || nc < 0 || nc >= CITY_GRID_SIZE) continue;
    const neighbor = board.grid[nr]?.[nc]?.building;
    if (neighbor) {
      result.add(neighbor.tier);
    }
  }
  return result;
}

export function canBuildTierAt(
  board: CityBoardState,
  row: number,
  col: number,
  tier: BuildingTier
): { allowed: boolean; missing: BuildingTier[] } {
  if (
    row < 0 ||
    row >= CITY_GRID_SIZE ||
    col < 0 ||
    col >= CITY_GRID_SIZE ||
    board.grid[row]?.[col]?.building !== null
  ) {
    return { allowed: false, missing: [] };
  }

  const def = BUILDING_DEFS[tier];
  const neighbors = getOrthogonalNeighborTiers(board, row, col);
  const missing = def.requires.filter((req) => !neighbors.has(req));
  return {
    allowed: missing.length === 0,
    missing
  };
}

export function computeBuildingStars(tier: BuildingTier, population: number): 1 | 2 | 3 {
  const [, twoStar, threeStar] = BUILDING_DEFS[tier].starThresholds;
  if (population >= threeStar) return 3;
  if (population >= twoStar) return 2;
  return 1;
}

export function placeBuilding(
  board: CityBoardState,
  row: number,
  col: number,
  tier: BuildingTier,
  population: number,
  maxCombo: number
): CityBoardState {
  const next = cloneBoard(board);
  if (row < 0 || row >= CITY_GRID_SIZE || col < 0 || col >= CITY_GRID_SIZE) return next;
  next.grid[row][col] = {
    building: {
      tier,
      population,
      stars: computeBuildingStars(tier, population),
      maxCombo
    }
  };
  return next;
}

export function demolishBuilding(
  board: CityBoardState,
  row: number,
  col: number
): CityBoardState {
  const next = cloneBoard(board);
  if (row < 0 || row >= CITY_GRID_SIZE || col < 0 || col >= CITY_GRID_SIZE) return next;
  next.grid[row][col] = { building: null };
  return next;
}

export function getCityTotalPopulation(board: CityBoardState): number {
  let sum = 0;
  for (const row of board.grid) {
    for (const tile of row) {
      if (tile.building) sum += tile.building.population;
    }
  }
  return sum;
}

export function getCityBuildingCount(board: CityBoardState): number {
  let count = 0;
  for (const row of board.grid) {
    for (const tile of row) {
      if (tile.building) count++;
    }
  }
  return count;
}

export interface CityRank {
  level: number;
  minPop: number;
  title: string;
  colorHex: string;
  colorInt: number;
}

export const CITY_RANK_TIERS: readonly CityRank[] = [
  { level: 1, minPop: 0, title: '规划新区', colorHex: '#94c5f8', colorInt: 0x94c5f8 },
  { level: 2, minPop: 500, title: '活力小镇', colorHex: '#6ef2b4', colorInt: 0x6ef2b4 },
  { level: 3, minPop: 1500, title: '现代都市', colorHex: '#63b8ff', colorInt: 0x63b8ff },
  { level: 4, minPop: 3500, title: '国际大都会', colorHex: '#ffad5c', colorInt: 0xffad5c },
  { level: 5, minPop: 6000, title: '云端天空之城', colorHex: '#ffe066', colorInt: 0xffe066 }
];

export function getCityRank(totalPopulation: number): CityRank {
  let matched = CITY_RANK_TIERS[0];
  for (const tier of CITY_RANK_TIERS) {
    if (totalPopulation >= tier.minPop) {
      matched = tier;
    }
  }
  return matched;
}
