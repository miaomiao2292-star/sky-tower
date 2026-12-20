import { readCityEconomyRaw, writeCityEconomyRaw } from '../utils/storage.ts';

export type TechId = 'precision' | 'damping' | 'gold_rush' | 'skyline_dividend';

export type LegacyTechId =
  | 'cable_stabilizer'
  | 'laser_calibrator'
  | 'commerce_bureau'
  | 'blueprint_vault';

export interface TechModifiers {
  /** Extra PERFECT tolerance multiplier bonus: 0 .. 0.15 (+1.5% per level -> 1.0 .. 1.15x) */
  perfectToleranceBonusRatio: number;
  /** Tower sway decay & recentering speed multiplier: 1.0 .. 1.60 (+6% per level) */
  dampingRecoveryMult: number;
  /** Extra probability of Golden Crit Block spawning: 0 .. 0.15 (+1.5% per level) */
  goldenCritChanceBonus: number;
  /** Extra coin multiplier for Golden Crit Blocks: 1.0 .. 2.0 (+10% per level) */
  goldenCritCoinMult: number;
  /** Per-floor base coins & population multiplier: 1.0 .. 2.20 (+12% per level) */
  dividendMult: number;
}

export interface CityEconomyState {
  schemaVersion: number;
  coins: number;
  lastRentCollectAt: number;
  techLevels: Record<TechId, number>;
}

export interface TechDef {
  id: TechId;
  name: string;
  desc: string;
  accentColor: number;
  accentHex: string;
  formatEffect: (level: number) => string;
}

export interface PendingRentInfo {
  pendingCoins: number;
  elapsedMinutes: number;
  cappedMinutes: number;
  ratePerMinute: number;
  capHours: number;
  isCapped: boolean;
}

export interface RunSubsidyOptions {
  goldenCritCount?: number;
  techMods?: TechModifiers;
  coinMult?: number;
  skinTrialBonus?: boolean;
}

export const ECONOMY_SCHEMA_VERSION = 2;
export const TECH_MAX_LEVEL = 10;
/** Smooth escalating cost curve (Lv.1 = 60 coins -> immediately affordable after Round 1!) */
export const TECH_UPGRADE_COSTS: readonly number[] = [
  60, 120, 210, 340, 520, 760, 1080, 1500, 2050, 2800
];
export const BASE_OFFLINE_CAP_HOURS = 8;
export const GOLDEN_CRIT_BASE_COINS = 18;
export const SKIN_TRIAL_COIN_MULT = 1.3;

export const TECH_IDS: readonly TechId[] = [
  'precision',
  'damping',
  'gold_rush',
  'skyline_dividend'
];

export const TECH_DEFS: readonly TechDef[] = [
  {
    id: 'precision',
    name: '精密校准',
    desc: '每级增加 Perfect 判定容差 +1.5%（满级 +15%），手感更顺滑',
    accentColor: 0xffe066,
    accentHex: '#ffea8a',
    formatEffect: (lv) => `PERFECT 容差 +${(lv * 1.5).toFixed(1)}%`
  },
  {
    id: 'damping',
    name: '液压阻尼',
    desc: '每级加快塔身摇摆衰减与回正速度 +6%（满级 +60%）',
    accentColor: 0x5cc8ff,
    accentHex: '#7ad4ff',
    formatEffect: (lv) => `摇摆衰减/回正 +${lv * 6}%`
  },
  {
    id: 'gold_rush',
    name: '黄金探矿',
    desc: '每级提升金色暴击块概率 +1.5%，且金色块额外金币 +10%',
    accentColor: 0xffb347,
    accentHex: '#ffcf7d',
    formatEffect: (lv) => `暴击率 +${(lv * 1.5).toFixed(1)}% · 金块金币 +${lv * 10}%`
  },
  {
    id: 'skyline_dividend',
    name: '摩天红利',
    desc: '每级提升每层基础金币与人口收益 +12%（满级 +120%）',
    accentColor: 0x5be8a8,
    accentHex: '#84f5c1',
    formatEffect: (lv) => `每层金币/人口 +${lv * 12}%`
  }
];

function clampLevel(val: unknown): number {
  if (typeof val !== 'number' || !Number.isFinite(val)) return 0;
  return Math.max(0, Math.min(TECH_MAX_LEVEL, Math.floor(val)));
}

export function createDefaultTechLevels(): Record<TechId, number> {
  return {
    precision: 0,
    damping: 0,
    gold_rush: 0,
    skyline_dividend: 0
  };
}

export function createDefaultTechModifiers(): TechModifiers {
  return {
    perfectToleranceBonusRatio: 0,
    dampingRecoveryMult: 1,
    goldenCritChanceBonus: 0,
    goldenCritCoinMult: 1,
    dividendMult: 1
  };
}

/**
 * Losslessly migrates legacy V2.2 crane tech levels into the V2.3 Engineering Tech Tree:
 * - laser_calibrator -> precision
 * - cable_stabilizer -> damping
 * - blueprint_vault -> gold_rush
 * - commerce_bureau -> skyline_dividend
 */
export function migrateTechLevels(
  raw: Record<string, unknown> | null | undefined
): { levels: Record<TechId, number>; migrated: boolean } {
  const levels = createDefaultTechLevels();
  if (!raw || typeof raw !== 'object') {
    return { levels, migrated: false };
  }

  const legacyPairs: ReadonlyArray<[TechId, LegacyTechId]> = [
    ['precision', 'laser_calibrator'],
    ['damping', 'cable_stabilizer'],
    ['gold_rush', 'blueprint_vault'],
    ['skyline_dividend', 'commerce_bureau']
  ];

  let migrated = false;
  for (const [newId, legacyId] of legacyPairs) {
    if (typeof raw[newId] === 'number' && Number.isFinite(raw[newId])) {
      levels[newId] = clampLevel(raw[newId]);
    } else if (typeof raw[legacyId] === 'number' && Number.isFinite(raw[legacyId])) {
      levels[newId] = clampLevel(raw[legacyId]);
      migrated = true;
    }
  }

  return { levels, migrated };
}

export function computeTechModifiers(
  techLevels: Partial<Record<TechId, number>>
): TechModifiers {
  const precision = clampLevel(techLevels.precision ?? 0);
  const damping = clampLevel(techLevels.damping ?? 0);
  const goldRush = clampLevel(techLevels.gold_rush ?? 0);
  const dividend = clampLevel(techLevels.skyline_dividend ?? 0);

  return {
    perfectToleranceBonusRatio: Number((precision * 0.015).toFixed(6)),
    dampingRecoveryMult: Number((1 + damping * 0.06).toFixed(6)),
    goldenCritChanceBonus: Number((goldRush * 0.015).toFixed(6)),
    goldenCritCoinMult: Number((1 + goldRush * 0.1).toFixed(6)),
    dividendMult: Number((1 + dividend * 0.12).toFixed(6))
  };
}

export function getTotalTechLevel(techLevels: Partial<Record<TechId, number>>): number {
  return TECH_IDS.reduce((sum, id) => sum + clampLevel(techLevels[id] ?? 0), 0);
}

export function getTechUpgradeCost(currentLevel: number): number | null {
  const lv = clampLevel(currentLevel);
  if (lv >= TECH_MAX_LEVEL) return null;
  return TECH_UPGRADE_COSTS[lv] ?? null;
}

export function getCheapestAffordableTech(
  state: CityEconomyState,
  extraCoins = 0
): { id: TechId; cost: number; level: number } | null {
  const budget = Math.max(0, Math.floor(state.coins + extraCoins));
  let best: { id: TechId; cost: number; level: number } | null = null;
  for (const id of TECH_IDS) {
    const level = clampLevel(state.techLevels[id]);
    const cost = getTechUpgradeCost(level);
    if (cost !== null && budget >= cost) {
      if (!best || cost < best.cost) {
        best = { id, cost, level };
      }
    }
  }
  return best;
}

export function hasAffordableTechUpgrade(state: CityEconomyState, extraCoins = 0): boolean {
  return getCheapestAffordableTech(state, extraCoins) !== null;
}

export function getOfflineCapHours(dividendLevel: number): number {
  return BASE_OFFLINE_CAP_HOURS + clampLevel(dividendLevel);
}

export function getRentRatePerMinute(totalPopulation: number, dividendLevel: number): number {
  if (!Number.isFinite(totalPopulation) || totalPopulation <= 0) return 0;
  const basePerMin = Math.max(12, Math.floor(totalPopulation * 0.08));
  const mult = 1 + clampLevel(dividendLevel) * 0.12;
  return Math.round(basePerMin * mult);
}

export function computePendingRent(
  totalPopulation: number,
  state: CityEconomyState,
  nowMs: number = Date.now()
): PendingRentInfo {
  const dividendLevel = clampLevel(state.techLevels.skyline_dividend);
  const capHours = getOfflineCapHours(dividendLevel);
  const ratePerMinute = getRentRatePerMinute(totalPopulation, dividendLevel);

  // Guard against device clock rollback
  const elapsedMs = Math.max(0, nowMs - state.lastRentCollectAt);
  const capMs = capHours * 3600 * 1000;
  const clampedMs = Math.min(elapsedMs, capMs);
  const elapsedMinutes = Math.floor(elapsedMs / 60000);
  const cappedMinutes = Math.floor(clampedMs / 60000);
  const pendingCoins =
    ratePerMinute > 0 ? Math.floor((clampedMs / 60000) * ratePerMinute) : 0;

  return {
    pendingCoins,
    elapsedMinutes,
    cappedMinutes,
    ratePerMinute,
    capHours,
    isCapped: elapsedMs >= capMs && ratePerMinute > 0
  };
}

export function computeRunSubsidy(
  floorsBuilt: number,
  perfectCount: number,
  isVictory = false,
  options: RunSubsidyOptions = {}
): number {
  const floors = Math.max(0, Math.floor(floorsBuilt));
  const perfects = Math.max(0, Math.floor(perfectCount));
  const goldenCrits = Math.max(0, Math.floor(options.goldenCritCount ?? 0));
  if (floors === 0 && perfects === 0 && goldenCrits === 0 && !isVictory) return 0;

  const dividendMult = options.techMods?.dividendMult ?? 1;
  const goldenCritCoinMult = options.techMods?.goldenCritCoinMult ?? 1;

  const baseFloorCoins = Math.round(floors * 15 * dividendMult);
  const perfectCoins = perfects * 10;
  const goldenCritCoins = Math.round(goldenCrits * GOLDEN_CRIT_BASE_COINS * goldenCritCoinMult);
  const victoryCoins = isVictory ? 60 : 0;

  const subtotal = baseFloorCoins + perfectCoins + goldenCritCoins + victoryCoins;
  const totalMult = (options.coinMult ?? 1) * (options.skinTrialBonus ? SKIN_TRIAL_COIN_MULT : 1);
  return Math.max(0, Math.round(subtotal * totalMult));
}

export function readCityEconomy(nowMs: number = Date.now()): CityEconomyState {
  const fallback: CityEconomyState = {
    schemaVersion: ECONOMY_SCHEMA_VERSION,
    coins: 0,
    lastRentCollectAt: nowMs,
    techLevels: createDefaultTechLevels()
  };
  try {
    const raw = readCityEconomyRaw();
    if (!raw) {
      // Persist initial timestamp on first read so offline rent begins ticking cleanly
      writeCityEconomyRaw(JSON.stringify(fallback));
      return fallback;
    }
    const parsed = JSON.parse(raw) as Partial<CityEconomyState> & {
      techLevels?: Record<string, unknown>;
    };
    const coins =
      typeof parsed.coins === 'number' && Number.isFinite(parsed.coins) && parsed.coins >= 0
        ? Math.floor(parsed.coins)
        : 0;
    const lastRentCollectAt =
      typeof parsed.lastRentCollectAt === 'number' &&
      Number.isFinite(parsed.lastRentCollectAt) &&
      parsed.lastRentCollectAt > 0
        ? parsed.lastRentCollectAt
        : nowMs;
    const { levels, migrated } = migrateTechLevels(parsed.techLevels);
    const state: CityEconomyState = {
      schemaVersion: ECONOMY_SCHEMA_VERSION,
      coins,
      lastRentCollectAt,
      techLevels: levels
    };
    if (migrated || parsed.schemaVersion !== ECONOMY_SCHEMA_VERSION) {
      writeCityEconomyRaw(JSON.stringify(state));
    }
    return state;
  } catch {
    return fallback;
  }
}

export function writeCityEconomy(state: CityEconomyState): void {
  writeCityEconomyRaw(
    JSON.stringify({
      ...state,
      schemaVersion: ECONOMY_SCHEMA_VERSION
    })
  );
}

export function getCurrentTechModifiers(nowMs: number = Date.now()): TechModifiers {
  return computeTechModifiers(readCityEconomy(nowMs).techLevels);
}

export function grantCityCoins(
  amount: number,
  nowMs: number = Date.now()
): { added: number; totalCoins: number; state: CityEconomyState } {
  const state = readCityEconomy(nowMs);
  const added = Math.max(0, Math.floor(amount));
  if (added > 0) {
    state.coins += added;
    writeCityEconomy(state);
  }
  return { added, totalCoins: state.coins, state };
}

export function collectCityRent(
  totalPopulation: number,
  multiplier: 1 | 2 = 1,
  nowMs: number = Date.now()
): { collected: number; totalCoins: number; state: CityEconomyState } {
  const state = readCityEconomy(nowMs);
  const info = computePendingRent(totalPopulation, state, nowMs);
  const collected = info.pendingCoins * multiplier;
  state.coins += collected;
  state.lastRentCollectAt = nowMs;
  writeCityEconomy(state);
  return { collected, totalCoins: state.coins, state };
}

export function upgradeTech(
  id: TechId,
  nowMs: number = Date.now()
): {
  ok: boolean;
  newLevel: number;
  cost: number;
  remainingCoins: number;
  state: CityEconomyState;
} {
  const state = readCityEconomy(nowMs);
  const currentLevel = clampLevel(state.techLevels[id]);
  const cost = getTechUpgradeCost(currentLevel);
  if (cost === null || state.coins < cost) {
    return {
      ok: false,
      newLevel: currentLevel,
      cost: cost ?? 0,
      remainingCoins: state.coins,
      state
    };
  }

  state.coins -= cost;
  state.techLevels[id] = currentLevel + 1;
  writeCityEconomy(state);
  return {
    ok: true,
    newLevel: state.techLevels[id],
    cost,
    remainingCoins: state.coins,
    state
  };
}
