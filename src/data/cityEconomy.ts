import { readCityEconomyRaw, writeCityEconomyRaw } from '../utils/storage.ts';

export type TechId =
  | 'cable_stabilizer'
  | 'laser_calibrator'
  | 'commerce_bureau'
  | 'blueprint_vault';

export interface TechModifiers {
  swayReduction: number; // 0 .. 0.25 (-5% per level)
  perfectToleranceBonus: number; // 0 .. 0.04 (+0.8% blockWidth per level)
  rareBlueprintWeightBonus: number; // 0 .. 0.60 (+12% per level)
}

export interface CityEconomyState {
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

export const TECH_MAX_LEVEL = 5;
export const TECH_UPGRADE_COSTS: readonly number[] = [150, 360, 750, 1450, 2600];
export const BASE_OFFLINE_CAP_HOURS = 8;

export const TECH_IDS: readonly TechId[] = [
  'cable_stabilizer',
  'laser_calibrator',
  'commerce_bureau',
  'blueprint_vault'
];

export const TECH_DEFS: readonly TechDef[] = [
  {
    id: 'cable_stabilizer',
    name: '钢索稳压器',
    desc: '每级永久降低楼体基础晃动累积 -5%（满级 -25%）',
    accentColor: 0x5cc8ff,
    accentHex: '#7ad4ff',
    formatEffect: (lv) => `晃动累积 -${lv * 5}%`
  },
  {
    id: 'laser_calibrator',
    name: '激光校准仪',
    desc: '每级永久放宽 PERFECT 判定容差 +0.8%（满级 +4.0%）',
    accentColor: 0xffe066,
    accentHex: '#ffea8a',
    formatEffect: (lv) => `PERFECT 容差 +${(lv * 0.8).toFixed(1)}%`
  },
  {
    id: 'commerce_bureau',
    name: '市政招商局',
    desc: '每级提升城市收租效率 +25%，并延长离线上限 +2 小时',
    accentColor: 0x5be8a8,
    accentHex: '#84f5c1',
    formatEffect: (lv) => `收租 +${lv * 25}% · 上限 ${BASE_OFFLINE_CAP_HOURS + lv * 2}h`
  },
  {
    id: 'blueprint_vault',
    name: '高空蓝图库',
    desc: '每级提升无尽模式紫/金稀有蓝图抽取权重 +12%（满级 +60%）',
    accentColor: 0xc285ff,
    accentHex: '#d8adff',
    formatEffect: (lv) => `稀有蓝图权重 +${lv * 12}%`
  }
];

function clampLevel(val: unknown): number {
  if (typeof val !== 'number' || !Number.isFinite(val)) return 0;
  return Math.max(0, Math.min(TECH_MAX_LEVEL, Math.floor(val)));
}

export function createDefaultTechLevels(): Record<TechId, number> {
  return {
    cable_stabilizer: 0,
    laser_calibrator: 0,
    commerce_bureau: 0,
    blueprint_vault: 0
  };
}

export function createDefaultTechModifiers(): TechModifiers {
  return {
    swayReduction: 0,
    perfectToleranceBonus: 0,
    rareBlueprintWeightBonus: 0
  };
}

export function computeTechModifiers(
  techLevels: Partial<Record<TechId, number>>
): TechModifiers {
  const stab = clampLevel(techLevels.cable_stabilizer ?? 0);
  const laser = clampLevel(techLevels.laser_calibrator ?? 0);
  const vault = clampLevel(techLevels.blueprint_vault ?? 0);
  return {
    swayReduction: stab * 0.05,
    perfectToleranceBonus: laser * 0.008,
    rareBlueprintWeightBonus: vault * 0.12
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

export function getOfflineCapHours(commerceLevel: number): number {
  return BASE_OFFLINE_CAP_HOURS + clampLevel(commerceLevel) * 2;
}

export function getRentRatePerMinute(totalPopulation: number, commerceLevel: number): number {
  if (!Number.isFinite(totalPopulation) || totalPopulation <= 0) return 0;
  const basePerMin = Math.max(12, Math.floor(totalPopulation * 0.08));
  const mult = 1 + clampLevel(commerceLevel) * 0.25;
  return Math.round(basePerMin * mult);
}

export function computePendingRent(
  totalPopulation: number,
  state: CityEconomyState,
  nowMs: number = Date.now()
): PendingRentInfo {
  const commerceLevel = clampLevel(state.techLevels.commerce_bureau);
  const capHours = getOfflineCapHours(commerceLevel);
  const ratePerMinute = getRentRatePerMinute(totalPopulation, commerceLevel);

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
  isVictory = false
): number {
  const floors = Math.max(0, Math.floor(floorsBuilt));
  const perfects = Math.max(0, Math.floor(perfectCount));
  if (floors === 0 && perfects === 0 && !isVictory) return 0;
  return floors * 15 + perfects * 10 + (isVictory ? 60 : 0);
}

export function readCityEconomy(nowMs: number = Date.now()): CityEconomyState {
  const fallback: CityEconomyState = {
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
    const parsed = JSON.parse(raw) as Partial<CityEconomyState>;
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
    const levels = createDefaultTechLevels();
    if (parsed.techLevels && typeof parsed.techLevels === 'object') {
      for (const id of TECH_IDS) {
        levels[id] = clampLevel((parsed.techLevels as Partial<Record<TechId, number>>)[id]);
      }
    }
    return {
      coins,
      lastRentCollectAt,
      techLevels: levels
    };
  } catch {
    return fallback;
  }
}

export function writeCityEconomy(state: CityEconomyState): void {
  writeCityEconomyRaw(JSON.stringify(state));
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
