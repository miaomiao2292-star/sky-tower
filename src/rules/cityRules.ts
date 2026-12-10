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
    toppingBonus: 100,
    accentHex: '#4da3ff',
    accentColor: 0x4da3ff,
    cardBg: 0x13345e,
    requires: [],
    requirementText: '可建于任意空地',
    starThresholds: [280, 520, 820]
  },
  red: {
    id: 'red',
    name: '商务大厦',
    shortName: '红楼',
    targetFloors: 20,
    toppingBonus: 300,
    accentHex: '#ff6b6b',
    accentColor: 0xff6b6b,
    cardBg: 0x5c1b22,
    requires: ['blue'],
    requirementText: '需相邻蓝楼',
    starThresholds: [680, 1250, 2100]
  },
  green: {
    id: 'green',
    name: '生态中心',
    shortName: '绿楼',
    targetFloors: 30,
    toppingBonus: 800,
    accentHex: '#46d68f',
    accentColor: 0x46d68f,
    cardBg: 0x124c35,
    requires: ['blue', 'red'],
    requirementText: '需相邻蓝楼 + 红楼',
    starThresholds: [1400, 2500, 4200]
  },
  yellow: {
    id: 'yellow',
    name: '地标金塔',
    shortName: '黄楼',
    targetFloors: 40,
    toppingBonus: 2000,
    accentHex: '#ffd454',
    accentColor: 0xffd454,
    cardBg: 0x5c420c,
    requires: ['blue', 'red', 'green'],
    requirementText: '需相邻蓝 + 红 + 绿楼',
    starThresholds: [2800, 5000, 8000]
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

export function computeToppingBonus(
  tier: BuildingTier,
  preBonusTotalPop: number
): { bonus: number; stars: 1 | 2 | 3; multiplier: number } {
  const baseBonus = BUILDING_DEFS[tier].toppingBonus;
  const stars = computeBuildingStars(tier, preBonusTotalPop + baseBonus);
  const multiplier = stars === 3 ? 1.5 : stars === 2 ? 1.25 : 1.0;
  return {
    bonus: Math.round(baseBonus * multiplier),
    stars,
    multiplier
  };
}

export function getHighestUnlockedTierAt(
  board: CityBoardState,
  row: number,
  col: number
): BuildingTier | null {
  if (
    row < 0 ||
    row >= CITY_GRID_SIZE ||
    col < 0 ||
    col >= CITY_GRID_SIZE ||
    board.grid[row]?.[col]?.building !== null
  ) {
    return null;
  }
  const order: readonly BuildingTier[] = ['yellow', 'green', 'red', 'blue'];
  for (const tier of order) {
    if (canBuildTierAt(board, row, col, tier).allowed) {
      return tier;
    }
  }
  return null;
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

export const TWIN_TOWERS_BONUS_PCT = 20;
export const ECO_CORE_BONUS_PCT = 15;

export interface TileSynergyInfo {
  hasTwinTowers: boolean;
  hasEcoCore: boolean;
  twinBonusPct: number;
  ecoBonusPct: number;
  totalBonusPct: number;
  basePopulation: number;
  bonusPopulation: number;
  effectivePopulation: number;
}

export interface TwinTowerLink {
  r1: number;
  c1: number;
  r2: number;
  c2: number;
}

export function getTileSynergy(
  board: CityBoardState,
  row: number,
  col: number
): TileSynergyInfo {
  const building = board.grid[row]?.[col]?.building ?? null;
  if (!building) {
    return {
      hasTwinTowers: false,
      hasEcoCore: false,
      twinBonusPct: 0,
      ecoBonusPct: 0,
      totalBonusPct: 0,
      basePopulation: 0,
      bonusPopulation: 0,
      effectivePopulation: 0
    };
  }

  const basePopulation = building.population;
  if (building.tier !== 'yellow') {
    return {
      hasTwinTowers: false,
      hasEcoCore: false,
      twinBonusPct: 0,
      ecoBonusPct: 0,
      totalBonusPct: 0,
      basePopulation,
      bonusPopulation: 0,
      effectivePopulation: basePopulation
    };
  }

  let adjacentYellows = 0;
  let adjacentGreens = 0;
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
    if (!neighbor) continue;
    if (neighbor.tier === 'yellow') adjacentYellows++;
    if (neighbor.tier === 'green') adjacentGreens++;
  }

  const hasTwinTowers = adjacentYellows >= 1;
  const hasEcoCore = adjacentGreens >= 2;
  const twinBonusPct = hasTwinTowers ? TWIN_TOWERS_BONUS_PCT : 0;
  const ecoBonusPct = hasEcoCore ? ECO_CORE_BONUS_PCT : 0;
  const totalBonusPct = twinBonusPct + ecoBonusPct;
  const bonusPopulation = Math.round((basePopulation * totalBonusPct) / 100);

  return {
    hasTwinTowers,
    hasEcoCore,
    twinBonusPct,
    ecoBonusPct,
    totalBonusPct,
    basePopulation,
    bonusPopulation,
    effectivePopulation: basePopulation + bonusPopulation
  };
}

export function getTwinTowerLinks(board: CityBoardState): TwinTowerLink[] {
  const links: TwinTowerLink[] = [];
  for (let r = 0; r < CITY_GRID_SIZE; r++) {
    for (let c = 0; c < CITY_GRID_SIZE; c++) {
      const b = board.grid[r]?.[c]?.building;
      if (!b || b.tier !== 'yellow') continue;
      if (c + 1 < CITY_GRID_SIZE && board.grid[r]?.[c + 1]?.building?.tier === 'yellow') {
        links.push({ r1: r, c1: c, r2: r, c2: c + 1 });
      }
      if (r + 1 < CITY_GRID_SIZE && board.grid[r + 1]?.[c]?.building?.tier === 'yellow') {
        links.push({ r1: r, c1: c, r2: r + 1, c2: c });
      }
    }
  }
  return links;
}

export function getCityTotalPopulation(board: CityBoardState): number {
  let sum = 0;
  for (let r = 0; r < CITY_GRID_SIZE; r++) {
    for (let c = 0; c < CITY_GRID_SIZE; c++) {
      if (board.grid[r]?.[c]?.building) {
        sum += getTileSynergy(board, r, c).effectivePopulation;
      }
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

export function getCityThreeStarCount(board: CityBoardState): number {
  let count = 0;
  for (const row of board.grid) {
    for (const tile of row) {
      if (tile.building && tile.building.stars === 3) count++;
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
  { level: 2, minPop: 2500, title: '活力小镇', colorHex: '#6ef2b4', colorInt: 0x6ef2b4 },
  { level: 3, minPop: 8000, title: '现代新城', colorHex: '#5ecbff', colorInt: 0x5ecbff },
  { level: 4, minPop: 18000, title: '繁华都市', colorHex: '#9aa8ff', colorInt: 0x9aa8ff },
  { level: 5, minPop: 35000, title: '国际大都会', colorHex: '#ffad5c', colorInt: 0xffad5c },
  { level: 6, minPop: 60000, title: '云端天空之城', colorHex: '#ffe066', colorInt: 0xffe066 },
  { level: 7, minPop: 100000, title: '传奇未来之都', colorHex: '#ff85d8', colorInt: 0xff85d8 }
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

export function getCityRankProgress(totalPopulation: number): {
  current: CityRank;
  next: CityRank | null;
  ratio: number;
  remainingPop: number;
} {
  const current = getCityRank(totalPopulation);
  const next = CITY_RANK_TIERS.find((t) => t.level === current.level + 1) ?? null;
  if (!next) {
    return { current, next: null, ratio: 1, remainingPop: 0 };
  }
  const span = Math.max(1, next.minPop - current.minPop);
  const ratio = Math.max(0, Math.min(1, (totalPopulation - current.minPop) / span));
  return {
    current,
    next,
    ratio,
    remainingPop: Math.max(0, next.minPop - totalPopulation)
  };
}
