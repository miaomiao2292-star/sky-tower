import {
  AMP_PER_FLOOR,
  BASE_SWING_AMP,
  BASE_SWING_OMEGA,
  BASE_X,
  BLOCK_HEIGHT,
  BLOCK_WIDTH,
  CABLE_LENGTH,
  CAMERA_LERP_SPEED,
  CLOSE_CALL_MIN_RATIO,
  DANGER_SWAY_THRESHOLD,
  DROP_GRAVITY,
  FACADE_THEMES,
  FEVER_COMBO_THRESHOLD,
  FINAL_SPRINT_FLOORS,
  FINAL_SPRINT_SPEED_MULT,
  GAME_HEIGHT,
  GAMEOVER_DELAY,
  GOLDEN_CRIT_POP_MULT,
  GOLDEN_CRIT_WIDTH_SCALE,
  GRAZE_MAX_RATIO,
  GROUND_Y,
  HIGH_ALT_SWAY_MIN_FLOOR,
  HOOK_HEIGHT,
  INITIAL_INSTABILITY,
  LOBBY_HEIGHT,
  LOBBY_WIDTH,
  MAX_CAMERA_X_OFFSET,
  MAX_INSTABILITY,
  MAX_LIVES,
  MAX_SWAY_PX,
  MAX_SWING_AMP,
  MAX_SWING_OMEGA,
  MIN_INSTABILITY,
  MIN_NORMAL_MAX_RATIO,
  MISS_SETTLE_DELAY,
  NORMAL_MAX_RATIO,
  OMEGA_PER_FLOOR,
  PERFECT_SHIELD_COMBO,
  PERFECT_TOLERANCE,
  PIVOT_OFFSET_Y,
  PLINTH_HEIGHT,
  RELOAD_DELAY,
  RELOAD_DELAY_COMBO,
  RELOAD_DELAY_FEVER,
  SKY_LOBBY_INTERVAL,
  SLING_LENGTH,
  SWAY_FREQ,
  SWAY_FREQ_INSTABILITY_BOOST,
  TARGET_TOP_SCREEN_Y,
  WARMUP_FLOORS,
  WIND_ACCEL,
  WIND_ACCEL_LIGHT,
  WIND_DURATION_DROPS,
  WIND_MIN_FLOOR,
  WIND_STRONG_MIN_FLOOR
} from '../config/constants.ts';
import {
  type BlueprintId,
  type BlueprintModifiers,
  computeBlueprintModifiers,
  createDefaultBlueprintModifiers
} from '../data/blueprints.ts';
import {
  createDefaultTechModifiers,
  type TechModifiers
} from '../data/cityEconomy.ts';
import {
  createSeededRng,
  type DailyChallengeModifiers
} from '../data/dailyChallenge.ts';
import { type BuildingTier, computeToppingBonus } from './cityRules.ts';

export type GameMode = 'quick' | 'city' | 'daily';
export type SimPhase =
  | 'swinging'
  | 'falling'
  | 'reloading'
  | 'gameover_delay'
  | 'revive_prompt'
  | 'gameover'
  | 'victory_delay'
  | 'victory';
export type PlacementResult = 'perfect' | 'normal' | 'miss';

export interface SimOptions {
  mode?: GameMode;
  targetFloors?: number | null;
  buildingTier?: BuildingTier | null;
  dailyModifiers?: DailyChallengeModifiers | null;
  dailySeed?: number | null;
  techModifiers?: TechModifiers | null;
  isFirstRun?: boolean;
  rng?: () => number;
}

export interface TowerBlock {
  floorIndex: number;
  relOffsetX: number;
  y: number;
  width: number;
  height: number;
  themeIndex: number;
  isGold: boolean;
  isRoof: boolean;
  isSkyLobby: boolean;
  isBonus: boolean;
  isGoldenCrit?: boolean;
}

export interface FallingBlock {
  x: number;
  y: number;
  vx: number;
  vy: number;
  width: number;
  rotation: number;
  themeIndex: number;
  isGold: boolean;
  isRoof: boolean;
  isSkyLobby: boolean;
  isBonus: boolean;
  isGoldenCrit?: boolean;
}

export interface TumblingBlock {
  x: number;
  y: number;
  vx: number;
  vy: number;
  width: number;
  rotation: number;
  vRot: number;
  themeIndex: number;
  grazed: boolean;
  isGold: boolean;
  isRoof: boolean;
  isSkyLobby: boolean;
  isBonus: boolean;
  isGoldenCrit?: boolean;
}

export interface CraneGeometry {
  pivotX: number;
  pivotY: number;
  theta: number;
  omega: number;
  amp: number;
  hookX: number;
  hookY: number;
  blockX: number;
  blockY: number;
}

export type SimEvent =
  | { type: 'release'; x: number; y: number }
  | {
      type: 'land_perfect';
      floorIndex: number;
      x: number;
      y: number;
      combo: number;
      residentsDelta: number;
      population: number;
      floorsBuilt: number;
      isFever: boolean;
      feverActivated: boolean;
      isRoof: boolean;
      isBonus: boolean;
      isGoldenCrit: boolean;
      isToppedOut: boolean;
      enteredFinalSprint: boolean;
      healedLife: boolean;
      shieldGained: boolean;
      inWind: boolean;
    }
  | {
      type: 'land_normal';
      floorIndex: number;
      x: number;
      y: number;
      dx: number;
      residentsDelta: number;
      population: number;
      floorsBuilt: number;
      isCloseCall: boolean;
      feverEnded: boolean;
      isRoof: boolean;
      isBonus: boolean;
      isGoldenCrit: boolean;
      isToppedOut: boolean;
      enteredFinalSprint: boolean;
    }
  | {
      type: 'miss';
      x: number;
      y: number;
      dx: number;
      grazed: boolean;
      livesRemaining: number;
      feverEnded: boolean;
      shieldBroken: boolean;
    }
  | { type: 'next_ready' }
  | {
      type: 'revive_offer';
      mode: GameMode;
      floorsBuilt: number;
      targetFloors: number | null;
      population: number;
      maxCombo: number;
      buildingTier: BuildingTier | null;
      reviveCount: number;
      maxRevives: number;
    }
  | {
      type: 'gameover';
      floorsBuilt: number;
      population: number;
      maxCombo: number;
    }
  | {
      type: 'victory';
      floorsBuilt: number;
      targetFloors: number;
      population: number;
      maxCombo: number;
      buildingTier: BuildingTier | null;
    };

export interface TowerSimState {
  mode: GameMode;
  targetFloors: number | null;
  buildingTier: BuildingTier | null;
  dailyModifiers: DailyChallengeModifiers | null;
  blocks: TowerBlock[];
  falling: FallingBlock | null;
  tumbling: TumblingBlock[];
  phase: SimPhase;
  phaseTimer: number;
  lives: number;
  combo: number;
  maxCombo: number;
  population: number;
  floorsBuilt: number;
  perfectCount: number;
  closeCallCount: number;
  goldenCritLandedCount: number;
  instability: number;
  swingPhase: number;
  swayPhase: number;
  cameraScrollX: number;
  cameraScrollY: number;
  carriedThemeIndex: number;
  isFever: boolean;
  carriedIsGold: boolean;
  carriedIsRoof: boolean;
  carriedIsSkyLobby: boolean;
  carriedIsBonus: boolean;
  carriedIsGoldenCrit: boolean;
  nextBonusFloor: number;
  nextGoldenCritFloor: number;
  isFinalSprint: boolean;
  windDirection: -1 | 0 | 1;
  windStrength: 'none' | 'light' | 'strong';
  windDropsLeft: number;
  nextWindFloor: number;
  windSuppressDrops: number;
  stabilizeCharges: number;
  stabilizeAdUsed: boolean;
  stabilizeAdRefillCount: number;
  stabilizeDropsLeft: number;
  laserCharges: number;
  laserAdUsed: boolean;
  laserAdRefillCount: number;
  laserDropsLeft: number;
  reviveUsed: boolean;
  reviveCount: number;
  maxRevives: number;
  hasShield: boolean;
  blueprintStacks: Partial<Record<BlueprintId, number>>;
  blueprintMods: BlueprintModifiers;
  techMods: TechModifiers;
  carriedWidth: number;
  lockedFeverDropsLeft: number;
  bulletTimeActive: boolean;
  isFirstRun: boolean;
  rng: () => number;
}

export interface BlueprintApplyResult {
  id: BlueprintId;
  straightenedFloors: number[];
  grantedShield: boolean;
  grantedStabilize: boolean;
  lockedFeverActivated: boolean;
  widthChanged: boolean;
}

function clamp(v: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, v));
}

export function pickThemeForFloor(nextFloorIndex: number): number {
  const tier = Math.floor((nextFloorIndex - 1) / 4) % FACADE_THEMES.length;
  return (tier + (nextFloorIndex % 2 === 0 ? 0 : 1)) % FACADE_THEMES.length;
}

export function computeNextBonusFloor(
  currentFloorsBuilt: number,
  targetFloors: number | null
): number {
  const step = 8 + (currentFloorsBuilt % 3); // 8, 9, or 10 floors apart
  let candidate = currentFloorsBuilt === 0 ? 8 : currentFloorsBuilt + step;
  if (targetFloors !== null && candidate === targetFloors) {
    candidate += 1; // avoid colliding with final roof floor
  }
  return candidate;
}

export function computeNextGoldenCritFloor(
  currentFloorsBuilt: number,
  mode: GameMode,
  targetFloors: number | null,
  nextBonusFloor: number,
  isFirstRun = false
): number {
  const minFloor = isFirstRun ? 6 : mode === 'quick' || mode === 'daily' ? 6 : 8;
  const step = 6 + (currentFloorsBuilt % 3); // 6, 7, or 8 floors apart
  let candidate =
    currentFloorsBuilt === 0 ? minFloor : Math.max(minFloor, currentFloorsBuilt + step);
  if (candidate === nextBonusFloor) {
    candidate += 1;
  }
  if (targetFloors !== null && candidate >= targetFloors) {
    return 9999; // never collide with final roof floor
  }
  return candidate;
}

export const BASE_GOLDEN_CRIT_EXTRA_CHANCE = 0.06;

/**
 * Computes effective per-floor probability of spawning a Golden Crit Block on non-scheduled floors.
 * Incorporates Gold Rush tech (+1.5%/lv) and Daily Challenge Golden Age multiplier (x2).
 */
export function computeEffectiveGoldenCritChance(
  techMods: TechModifiers,
  dailyMods: DailyChallengeModifiers | null
): number {
  const mult = dailyMods?.goldenCritChanceMult ?? 1;
  const raw = (BASE_GOLDEN_CRIT_EXTRA_CHANCE + techMods.goldenCritChanceBonus) * mult;
  return Math.max(0, Math.min(0.55, raw));
}

export function isFinalSprintActive(state: TowerSimState): boolean {
  if ((state.mode !== 'city' && state.mode !== 'daily') || state.targetFloors === null) {
    return false;
  }
  if (state.targetFloors < 4) return false;
  const remaining = state.targetFloors - state.floorsBuilt;
  return remaining >= 1 && remaining <= FINAL_SPRINT_FLOORS;
}

export function getAltitudeBaseInstability(floorsBuilt: number): number {
  if (floorsBuilt < HIGH_ALT_SWAY_MIN_FLOOR) return 0;
  return Math.min(0.46, 0.16 + (floorsBuilt - HIGH_ALT_SWAY_MIN_FLOOR) * 0.012);
}

export function getEffectiveInstability(state: TowerSimState): number {
  if (state.stabilizeDropsLeft > 0 || state.lockedFeverDropsLeft > 0) return 0;
  return Math.max(state.instability, getAltitudeBaseInstability(state.floorsBuilt));
}

export function getEffectiveNormalMaxRatio(state: TowerSimState): number {
  const base = state.dailyModifiers?.normalMaxRatio ?? NORMAL_MAX_RATIO;
  const altTighten = Math.min(0.09, state.floorsBuilt * 0.0025);
  const floorCap = Math.min(MIN_NORMAL_MAX_RATIO, base);
  return Math.max(floorCap, base - altTighten) + state.blueprintMods.edgeExtraRatio;
}

export function getEffectiveCarriedWidth(state: TowerSimState): number {
  return state.carriedIsGoldenCrit
    ? Math.round(state.carriedWidth * GOLDEN_CRIT_WIDTH_SCALE)
    : state.carriedWidth;
}

export function computeReloadDelay(state: TowerSimState): number {
  let base = RELOAD_DELAY;
  if (state.isFever) base = RELOAD_DELAY_FEVER;
  else if (state.combo >= 2) base = RELOAD_DELAY_COMBO;
  if (state.isFirstRun && state.floorsBuilt < 8) {
    return Math.min(base, 0.14);
  }
  return base;
}

function getWindMinFloor(state: TowerSimState): number {
  if (state.mode === 'daily') return 7;
  if (state.mode === 'city') {
    if (state.buildingTier === 'yellow') return 5;
    if (state.buildingTier === 'red' || state.buildingTier === 'green') return 6;
    return 8;
  }
  return WIND_MIN_FLOOR;
}

export function getEffectiveWindAccel(state: TowerSimState): number {
  if (
    state.blueprintMods.windImmune ||
    state.windDirection === 0 ||
    state.stabilizeDropsLeft > 0 ||
    state.windSuppressDrops > 0
  ) {
    return 0;
  }
  const base = state.windStrength === 'strong' ? WIND_ACCEL : WIND_ACCEL_LIGHT;
  return base * (state.dailyModifiers?.windForceMult ?? 1);
}

function refreshCarriedFloorFlags(state: TowerSimState): void {
  const nextFloor = state.floorsBuilt + 1;
  state.isFinalSprint = isFinalSprintActive(state);
  state.carriedIsRoof =
    state.mode === 'city' && state.targetFloors !== null && nextFloor === state.targetFloors;
  const disableBonus = Boolean(state.dailyModifiers?.disableBonusHeal);
  state.carriedIsBonus =
    !disableBonus && !state.carriedIsRoof && nextFloor === state.nextBonusFloor;
  const isFinalTargetFloor = state.targetFloors !== null && nextFloor === state.targetFloors;
  const canBeGoldenCrit = !state.carriedIsRoof && !state.carriedIsBonus && !isFinalTargetFloor;
  let isCrit = canBeGoldenCrit && nextFloor === state.nextGoldenCritFloor;
  if (
    !isCrit &&
    canBeGoldenCrit &&
    nextFloor >= 4 &&
    (state.techMods.goldenCritChanceBonus > 0 ||
      (state.dailyModifiers?.goldenCritChanceMult ?? 1) > 1)
  ) {
    const chance = computeEffectiveGoldenCritChance(state.techMods, state.dailyModifiers);
    const extraRollChance = Math.max(0, chance - BASE_GOLDEN_CRIT_EXTRA_CHANCE);
    if (extraRollChance > 0 && state.rng() < extraRollChance) {
      isCrit = true;
    }
  }
  state.carriedIsGoldenCrit = isCrit;
  state.carriedIsSkyLobby =
    !state.carriedIsRoof &&
    !state.carriedIsBonus &&
    !state.carriedIsGoldenCrit &&
    nextFloor % SKY_LOBBY_INTERVAL === 0;
}

function updateWindForNextDrop(state: TowerSimState): void {
  if (state.blueprintMods.windImmune || state.stabilizeDropsLeft > 0 || state.windSuppressDrops > 0) {
    state.windDirection = 0;
    state.windStrength = 'none';
    state.windDropsLeft = 0;
    return;
  }
  if (state.dailyModifiers?.alwaysWind) {
    if (state.windDropsLeft > 0 && state.windDirection !== 0) {
      state.windStrength = state.floorsBuilt >= WIND_STRONG_MIN_FLOOR ? 'strong' : 'light';
      return;
    }
    state.windDropsLeft = WIND_DURATION_DROPS;
    state.windDirection = state.floorsBuilt % 2 === 0 ? 1 : -1;
    state.windStrength = state.floorsBuilt >= WIND_STRONG_MIN_FLOOR ? 'strong' : 'light';
    return;
  }
  // Guarantee a dramatic strong-gust surge when entering 15F+
  if (state.floorsBuilt === WIND_STRONG_MIN_FLOOR && state.windDropsLeft === 0) {
    state.windDropsLeft = WIND_DURATION_DROPS;
    state.windDirection = 1;
    state.windStrength = 'strong';
    state.nextWindFloor = state.floorsBuilt + 5;
    return;
  }
  if (state.windDropsLeft > 0) {
    state.windStrength = state.floorsBuilt >= WIND_STRONG_MIN_FLOOR ? 'strong' : 'light';
    return;
  }
  const minFloor = getWindMinFloor(state);
  if (state.floorsBuilt >= minFloor && state.floorsBuilt >= state.nextWindFloor) {
    state.windDropsLeft = WIND_DURATION_DROPS;
    state.windDirection = state.floorsBuilt % 2 === 0 ? 1 : -1;
    state.windStrength = state.floorsBuilt >= WIND_STRONG_MIN_FLOOR ? 'strong' : 'light';
    state.nextWindFloor = state.floorsBuilt + 5 + (state.floorsBuilt % 2); // every 5..6 floors
    return;
  }
  // Final 3-floor sprint adds mild gust perturbation for thrilling climax
  if (state.isFinalSprint) {
    state.windDirection = state.floorsBuilt % 2 === 0 ? 1 : -1;
    state.windStrength = state.floorsBuilt >= WIND_STRONG_MIN_FLOOR ? 'strong' : 'light';
    state.windDropsLeft = 1;
    return;
  }
  state.windDirection = 0;
  state.windStrength = 'none';
}

export function createSimState(options: SimOptions = {}): TowerSimState {
  const mode: GameMode = options.mode ?? 'quick';
  const dailyModifiers = mode === 'daily' ? (options.dailyModifiers ?? null) : null;
  const techMods: TechModifiers = options.techModifiers
    ? { ...options.techModifiers }
    : createDefaultTechModifiers();
  const targetFloors =
    mode === 'city'
      ? (options.targetFloors ?? 10)
      : mode === 'daily'
      ? (options.targetFloors ?? null)
      : null;
  const buildingTier = mode === 'city' ? (options.buildingTier ?? 'blue') : null;
  const initialLives = dailyModifiers ? Math.max(1, dailyModifiers.initialLives) : MAX_LIVES;
  const isFirstRun = Boolean(options.isFirstRun);
  const rng =
    options.rng ??
    (typeof options.dailySeed === 'number' ? createSeededRng(options.dailySeed) : Math.random);
  const lobbyY = GROUND_Y - PLINTH_HEIGHT - LOBBY_HEIGHT / 2;
  const nextBonusFloor = computeNextBonusFloor(0, targetFloors);
  const nextGoldenCritFloor = computeNextGoldenCritFloor(
    0,
    mode,
    targetFloors,
    nextBonusFloor,
    isFirstRun
  );
  const initialWindFloor =
    mode === 'daily'
      ? 7
      : mode === 'city'
      ? buildingTier === 'yellow'
        ? 5
        : buildingTier === 'red' || buildingTier === 'green'
        ? 6
        : 8
      : WIND_MIN_FLOOR;
  const dailyWidthScale = dailyModifiers?.blockWidthScale ?? 1;
  const maxRevives = mode === 'daily' ? 2 : 1;
  const state: TowerSimState = {
    mode,
    targetFloors,
    buildingTier,
    dailyModifiers,
    blocks: [
      {
        floorIndex: 0,
        relOffsetX: 0,
        y: lobbyY,
        width: LOBBY_WIDTH,
        height: LOBBY_HEIGHT,
        themeIndex: 0,
        isGold: false,
        isRoof: false,
        isSkyLobby: false,
        isBonus: false,
        isGoldenCrit: false
      }
    ],
    falling: null,
    tumbling: [],
    phase: 'swinging',
    phaseTimer: 0,
    lives: initialLives,
    combo: 0,
    maxCombo: 0,
    population: 0,
    floorsBuilt: 0,
    perfectCount: 0,
    closeCallCount: 0,
    goldenCritLandedCount: 0,
    instability: INITIAL_INSTABILITY,
    swingPhase: 0,
    swayPhase: 0,
    cameraScrollX: 0,
    cameraScrollY: 0,
    carriedThemeIndex: pickThemeForFloor(1),
    isFever: false,
    carriedIsGold: false,
    carriedIsRoof: false,
    carriedIsSkyLobby: false,
    carriedIsBonus: false,
    carriedIsGoldenCrit: false,
    nextBonusFloor,
    nextGoldenCritFloor,
    isFinalSprint: false,
    windDirection: 0,
    windStrength: 'none',
    windDropsLeft: 0,
    nextWindFloor: initialWindFloor,
    windSuppressDrops: 0,
    stabilizeCharges: 1,
    stabilizeAdUsed: false,
    stabilizeAdRefillCount: 0,
    stabilizeDropsLeft: 0,
    laserCharges: 1,
    laserAdUsed: false,
    laserAdRefillCount: 0,
    laserDropsLeft: 0,
    reviveUsed: false,
    reviveCount: 0,
    maxRevives,
    hasShield: false,
    blueprintStacks: {},
    blueprintMods: createDefaultBlueprintModifiers(),
    techMods,
    carriedWidth: Math.round(BLOCK_WIDTH * dailyWidthScale),
    lockedFeverDropsLeft: 0,
    bulletTimeActive: false,
    isFirstRun,
    rng
  };
  refreshCarriedFloorFlags(state);
  updateWindForNextDrop(state);
  return state;
}

export function getBlueprintPopMultiplier(state: TowerSimState): number {
  const heightTiers = Math.floor(state.floorsBuilt / 10);
  const goldmineMult = 1 + heightTiers * state.blueprintMods.goldminePer10FBonus;
  return state.blueprintMods.basePopMult * goldmineMult * state.blueprintMods.slimPopMult;
}

export function applyBlueprintToSim(
  state: TowerSimState,
  id: BlueprintId
): BlueprintApplyResult {
  const prevWidth = state.carriedWidth;
  state.blueprintStacks[id] = (state.blueprintStacks[id] ?? 0) + 1;
  state.blueprintMods = computeBlueprintModifiers(state.blueprintStacks);
  const dailyWidthScale = state.dailyModifiers?.blockWidthScale ?? 1;
  state.carriedWidth = Math.round(
    BLOCK_WIDTH * dailyWidthScale * state.blueprintMods.blockWidthScale
  );

  const result: BlueprintApplyResult = {
    id,
    straightenedFloors: [],
    grantedShield: false,
    grantedStabilize: false,
    lockedFeverActivated: false,
    widthChanged: state.carriedWidth !== prevWidth
  };

  if (id === 'hydraulic_jack') {
    state.instability = 0;
    const total = state.blocks.length;
    if (total > 1) {
      const startIdx = Math.max(1, total - 3);
      const anchorOffset = state.blocks[startIdx - 1]?.relOffsetX ?? 0;
      for (let i = startIdx; i < total; i++) {
        state.blocks[i].relOffsetX = anchorOffset;
        result.straightenedFloors.push(i);
      }
    }
  } else if (id === 'weather_tower') {
    state.windDirection = 0;
    state.windStrength = 'none';
    state.windDropsLeft = 0;
  } else if (id === 'emergency_shield') {
    if (!state.hasShield) {
      state.hasShield = true;
      result.grantedShield = true;
    } else {
      state.stabilizeCharges += 1;
      result.grantedStabilize = true;
    }
  } else if (id === 'burn_bridges') {
    if (state.lives >= 2) {
      state.lives -= 1;
    }
    state.lockedFeverDropsLeft = 8;
    state.isFever = true;
    state.carriedIsGold = true;
    state.instability = 0;
    result.lockedFeverActivated = true;
  }

  return result;
}

export function getSwayWeight(floorIndex: number): number {
  if (floorIndex < 2) return 0;
  return 1 - Math.exp(-(floorIndex - 1) * 0.14);
}

export function getBlockWorldX(state: TowerSimState, floorIndex: number): number {
  const block = state.blocks[floorIndex];
  if (!block) return BASE_X;
  const effInstability = getEffectiveInstability(state);
  if (effInstability <= 0) return BASE_X + block.relOffsetX;
  const swayOffset =
    Math.sin(state.swayPhase) * effInstability * MAX_SWAY_PX * getSwayWeight(floorIndex);
  return BASE_X + block.relOffsetX + swayOffset;
}

export function getBlockWorldRotation(state: TowerSimState, floorIndex: number): number {
  const effInstability = getEffectiveInstability(state);
  if (effInstability <= 0) return 0;
  return Math.sin(state.swayPhase) * effInstability * 0.048 * getSwayWeight(floorIndex);
}

export function getTopSurfaceY(state: TowerSimState): number {
  const topBlock = state.blocks[state.blocks.length - 1];
  return topBlock.y - topBlock.height / 2;
}

export function getCraneParams(
  floorsBuilt: number,
  speedMult = 1
): { omega: number; amp: number } {
  const warmupEnd = WARMUP_FLOORS - 1;
  const warmupSlope = 0.035;
  const baseOmega =
    floorsBuilt <= warmupEnd
      ? BASE_SWING_OMEGA + floorsBuilt * warmupSlope
      : Math.min(
          MAX_SWING_OMEGA,
          BASE_SWING_OMEGA + warmupEnd * warmupSlope + (floorsBuilt - warmupEnd) * OMEGA_PER_FLOOR
        );
  const omega = baseOmega * speedMult;
  const amp = Math.min(MAX_SWING_AMP, BASE_SWING_AMP + floorsBuilt * AMP_PER_FLOOR);
  return { omega, amp };
}

export function getCraneGeometry(state: TowerSimState): CraneGeometry {
  const firstRunBoost = state.isFirstRun && state.floorsBuilt < 8 ? 1.12 : 1;
  const baseSpeedMult =
    (state.dailyModifiers?.swingSpeedMult ?? 1) *
    (state.isFinalSprint ? FINAL_SPRINT_SPEED_MULT : 1) *
    firstRunBoost;
  const { omega, amp } = getCraneParams(state.floorsBuilt, baseSpeedMult);
  const pivotX = BASE_X + state.cameraScrollX;
  const pivotY = state.cameraScrollY + PIVOT_OFFSET_Y;
  const theta = amp * Math.sin(state.swingPhase);
  const altCableOsc =
    state.floorsBuilt >= 10
      ? Math.sin(state.swingPhase * 0.65) * Math.min(36, 18 + (state.floorsBuilt - 10) * 1.2)
      : 0;
  const dailyCableOsc = state.dailyModifiers?.cableOscAmp
    ? Math.sin(state.swingPhase * 0.75) * state.dailyModifiers.cableOscAmp
    : 0;
  const cableLen = CABLE_LENGTH + altCableOsc + dailyCableOsc;
  const hookX = pivotX + Math.sin(theta) * cableLen;
  const hookY = pivotY + Math.cos(theta) * cableLen;
  const blockX = hookX;
  const blockY = hookY + HOOK_HEIGHT * 0.5 + SLING_LENGTH + BLOCK_HEIGHT / 2;

  return {
    pivotX,
    pivotY,
    theta,
    omega,
    amp,
    hookX,
    hookY,
    blockX,
    blockY
  };
}

export function releaseBlock(state: TowerSimState): SimEvent[] {
  if (state.phase !== 'swinging') return [];

  const crane = getCraneGeometry(state);
  const width = getEffectiveCarriedWidth(state);
  state.falling = {
    x: crane.blockX,
    y: crane.blockY,
    vx: 0,
    vy: 0,
    width,
    rotation: crane.theta * 0.12,
    themeIndex: state.carriedThemeIndex,
    isGold: state.carriedIsGold || state.carriedIsGoldenCrit,
    isRoof: state.carriedIsRoof,
    isSkyLobby: state.carriedIsSkyLobby,
    isBonus: state.carriedIsBonus,
    isGoldenCrit: state.carriedIsGoldenCrit
  };
  state.bulletTimeActive = false;
  state.phase = 'falling';

  return [{ type: 'release', x: crane.blockX, y: crane.blockY }];
}

export function classifyOffset(
  absDx: number,
  blockWidth: number = BLOCK_WIDTH,
  perfectTolerance: number = PERFECT_TOLERANCE,
  normalMaxRatio: number = NORMAL_MAX_RATIO
): PlacementResult {
  if (absDx <= perfectTolerance) return 'perfect';
  if (absDx <= blockWidth * normalMaxRatio) return 'normal';
  return 'miss';
}

export function activateStabilizer(state: TowerSimState): boolean {
  if (state.stabilizeCharges <= 0 || state.stabilizeDropsLeft > 0) return false;
  if (state.phase !== 'swinging' && state.phase !== 'reloading' && state.phase !== 'falling') {
    return false;
  }
  state.stabilizeCharges -= 1;
  state.instability = 0;
  state.stabilizeDropsLeft = 3;
  state.windDirection = 0;
  state.windStrength = 'none';
  state.windDropsLeft = 0;
  return true;
}

export const PROP_AD_REFILL_CHARGES = 2;
export const MAX_PROP_AD_REFILLS_PER_RUN = 5;

export function refillStabilizerFromAd(state: TowerSimState): boolean {
  if (state.stabilizeCharges > 0 || state.stabilizeAdRefillCount >= MAX_PROP_AD_REFILLS_PER_RUN) {
    return false;
  }
  state.stabilizeAdUsed = true;
  state.stabilizeAdRefillCount += 1;
  state.stabilizeCharges += PROP_AD_REFILL_CHARGES;
  return true;
}

export function activateLaser(state: TowerSimState): boolean {
  if (state.laserCharges <= 0 || state.laserDropsLeft > 0) return false;
  if (state.phase !== 'swinging' && state.phase !== 'reloading' && state.phase !== 'falling') {
    return false;
  }
  state.laserCharges -= 1;
  state.laserDropsLeft = 3;
  return true;
}

export function refillLaserFromAd(state: TowerSimState): boolean {
  if (state.laserCharges > 0 || state.laserAdRefillCount >= MAX_PROP_AD_REFILLS_PER_RUN) {
    return false;
  }
  state.laserAdUsed = true;
  state.laserAdRefillCount += 1;
  state.laserCharges += PROP_AD_REFILL_CHARGES;
  return true;
}

export function canOfferRevive(state: TowerSimState): boolean {
  return !state.reviveUsed && state.reviveCount < state.maxRevives;
}

export function reviveFromAd(state: TowerSimState): boolean {
  if (state.phase !== 'revive_prompt' || !canOfferRevive(state)) return false;
  state.reviveCount += 1;
  state.reviveUsed = state.reviveCount >= state.maxRevives;
  state.lives = 1;
  state.instability = 0;
  state.combo = 0;
  state.windDirection = 0;
  state.windStrength = 'none';
  state.windDropsLeft = 0;
  // V2.3 upgraded revive perks: immediately straighten top 3 blocks + 3-floor stability shield!
  const total = state.blocks.length;
  if (total > 1) {
    const startIdx = Math.max(1, total - 3);
    const anchorOffset = state.blocks[startIdx - 1]?.relOffsetX ?? 0;
    for (let i = startIdx; i < total; i++) {
      state.blocks[i].relOffsetX = anchorOffset;
    }
  }
  state.stabilizeDropsLeft = Math.max(state.stabilizeDropsLeft, 3);
  state.windSuppressDrops = Math.max(state.windSuppressDrops, 3);
  state.hasShield = true;
  state.phase = 'reloading';
  state.phaseTimer = 1.0;
  refreshCarriedFloorFlags(state);
  return true;
}

export function declineRevive(state: TowerSimState): SimEvent[] {
  if (state.phase !== 'revive_prompt') return [];
  state.phase = 'gameover';
  state.phaseTimer = 0;
  return [
    {
      type: 'gameover',
      floorsBuilt: state.floorsBuilt,
      population: state.population,
      maxCombo: state.maxCombo
    }
  ];
}

export function isCraneInPerfectZone(state: TowerSimState): {
  inPerfect: boolean;
  topRealX: number;
  topSurfaceY: number;
  craneBlockX: number;
  craneBlockBottomY: number;
  predictedLandingX: number;
} {
  const crane = getCraneGeometry(state);
  const topIndex = state.blocks.length - 1;
  const topRealX = getBlockWorldX(state, topIndex);
  const topSurfaceY = getTopSurfaceY(state);
  const craneBottomY = crane.blockY + BLOCK_HEIGHT / 2;
  const dropDist = Math.max(0, topSurfaceY - craneBottomY);
  const estDropTime = Math.sqrt((2 * dropDist) / DROP_GRAVITY);
  const windAccel = getEffectiveWindAccel(state);
  const windDrift =
    windAccel > 0 ? 0.5 * state.windDirection * windAccel * estDropTime * estDropTime : 0;
  const predictedLandingX = crane.blockX + windDrift;
  const activeWidth = getEffectiveCarriedWidth(state);
  const perfectTol =
    PERFECT_TOLERANCE *
      (state.dailyModifiers?.perfectToleranceMult ?? 1) *
      (1 + state.techMods.perfectToleranceBonusRatio) +
    activeWidth * state.blueprintMods.perfectExtraRatio;
  const inPerfect = Math.abs(predictedLandingX - topRealX) <= perfectTol;
  return {
    inPerfect,
    topRealX,
    topSurfaceY,
    craneBlockX: crane.blockX,
    craneBlockBottomY: craneBottomY,
    predictedLandingX
  };
}

export function stepSim(state: TowerSimState, rawDt: number): SimEvent[] {
  const dt = clamp(rawDt, 0, 0.05);
  const events: SimEvent[] = [];

  const firstRunBoost = state.isFirstRun && state.floorsBuilt < 8 ? 1.12 : 1;
  let effectiveSpeedMult =
    (state.dailyModifiers?.swingSpeedMult ?? 1) *
    (state.isFinalSprint ? FINAL_SPRINT_SPEED_MULT : 1) *
    firstRunBoost;
  if (state.floorsBuilt >= 12) {
    const waveAmp = Math.min(0.13, 0.06 + (state.floorsBuilt - 12) * 0.004);
    effectiveSpeedMult *= 1 + Math.sin(state.swingPhase * 0.5) * waveAmp;
  }
  if (state.phase === 'swinging' && state.blueprintMods.bulletTimeEnabled) {
    const cranePre = getCraneGeometry(state);
    const topRealXPre = getBlockWorldX(state, state.blocks.length - 1);
    const inBulletZone =
      Math.abs(cranePre.blockX - topRealXPre) <=
      getEffectiveCarriedWidth(state) * state.blueprintMods.bulletTimeZoneRatio;
    state.bulletTimeActive = inBulletZone;
    if (inBulletZone) {
      effectiveSpeedMult *= state.blueprintMods.bulletTimeSpeedMult;
    }
  } else {
    state.bulletTimeActive = false;
  }

  const { omega } = getCraneParams(state.floorsBuilt, effectiveSpeedMult);
  state.swingPhase += omega * dt;
  // Hydraulic Damping tech passively decays excess tower sway toward altitude floor
  if (
    state.techMods.dampingRecoveryMult > 1 &&
    state.stabilizeDropsLeft === 0 &&
    state.lockedFeverDropsLeft === 0
  ) {
    const minFloor = Math.max(MIN_INSTABILITY, getAltitudeBaseInstability(state.floorsBuilt));
    if (state.instability > minFloor) {
      const passiveDecay = (state.techMods.dampingRecoveryMult - 1) * 0.08 * dt;
      state.instability = Math.max(minFloor, state.instability - passiveDecay);
    }
  }
  const effInstability = getEffectiveInstability(state);
  const swayFreq = SWAY_FREQ * (1 + effInstability * SWAY_FREQ_INSTABILITY_BOOST);
  state.swayPhase += swayFreq * dt;

  // Smoothly track top surface vertically and horizontal tower drift
  const topBlock = state.blocks[state.blocks.length - 1];
  const topSurfaceY = getTopSurfaceY(state);
  const targetScrollY = Math.min(0, topSurfaceY - TARGET_TOP_SCREEN_Y);
  const targetScrollX = clamp(topBlock.relOffsetX * 0.45, -MAX_CAMERA_X_OFFSET, MAX_CAMERA_X_OFFSET);
  const camAlpha = 1 - Math.exp(-CAMERA_LERP_SPEED * dt);
  state.cameraScrollY += (targetScrollY - state.cameraScrollY) * camAlpha;
  state.cameraScrollX += (targetScrollX - state.cameraScrollX) * camAlpha;

  // Update tumbling miss blocks
  for (let i = state.tumbling.length - 1; i >= 0; i--) {
    const t = state.tumbling[i];
    t.vy += DROP_GRAVITY * dt;
    t.x += t.vx * dt;
    t.y += t.vy * dt;
    t.rotation += t.vRot * dt;
    if (t.y > state.cameraScrollY + GAME_HEIGHT + 360) {
      state.tumbling.splice(i, 1);
    }
  }

  // Step falling block
  if (state.phase === 'falling' && state.falling) {
    const f = state.falling;
    f.vy += DROP_GRAVITY * dt;
    f.y += f.vy * dt;
    const windAccel = getEffectiveWindAccel(state);
    if (windAccel > 0) {
      f.vx += state.windDirection * windAccel * dt;
      f.x += f.vx * dt;
    }
    // Straighten carried tilt quickly during freefall
    f.rotation *= Math.exp(-10 * dt);

    const blockBottom = f.y + BLOCK_HEIGHT / 2;
    if (blockBottom >= topSurfaceY) {
      const topIndex = state.blocks.length - 1;
      const topRealX = getBlockWorldX(state, topIndex);
      const dx = f.x - topRealX;
      const absDx = Math.abs(dx);
      const refWidth = f.width;
      const perfectTol =
        PERFECT_TOLERANCE *
          (state.dailyModifiers?.perfectToleranceMult ?? 1) *
          (1 + state.techMods.perfectToleranceBonusRatio) +
        refWidth * state.blueprintMods.perfectExtraRatio;
      const normalMaxRatio = getEffectiveNormalMaxRatio(state);
      const result = classifyOffset(absDx, refWidth, perfectTol, normalMaxRatio);
      const wasFinalSprint = state.isFinalSprint;

      if (result === 'perfect') {
        const newIndex = state.blocks.length;
        state.floorsBuilt += 1;
        state.perfectCount += 1;
        state.combo += 1;
        state.maxCombo = Math.max(state.maxCombo, state.combo);

        const wasFever = state.isFever;
        const wasLockedFever = state.lockedFeverDropsLeft > 0;
        if (wasLockedFever) {
          state.lockedFeverDropsLeft -= 1;
        }
        const feverActivated =
          !wasFever && state.combo >= state.blueprintMods.feverThreshold;
        if (feverActivated) {
          state.isFever = true;
          state.instability = Math.max(MIN_INSTABILITY, state.instability * 0.42);
        } else if (wasLockedFever) {
          state.isFever = true;
        }

        const inWind =
          !state.blueprintMods.windImmune &&
          state.windDirection !== 0 &&
          state.stabilizeDropsLeft === 0 &&
          state.windSuppressDrops === 0;

        let shieldGained = false;
        if (state.combo >= PERFECT_SHIELD_COMBO && !state.hasShield) {
          state.hasShield = true;
          shieldGained = true;
        }

        const isGoldenCrit = Boolean(f.isGoldenCrit);
        if (isGoldenCrit) {
          state.goldenCritLandedCount += 1;
        }
        const blockIsGold = f.isGold || state.isFever || isGoldenCrit;
        const newBlock: TowerBlock = {
          floorIndex: newIndex,
          relOffsetX: topBlock.relOffsetX,
          y: topSurfaceY - BLOCK_HEIGHT / 2,
          width: f.width,
          height: BLOCK_HEIGHT,
          themeIndex: f.themeIndex,
          isGold: blockIsGold,
          isRoof: f.isRoof,
          isSkyLobby: f.isSkyLobby,
          isBonus: f.isBonus,
          isGoldenCrit
        };
        state.blocks.push(newBlock);

        const toppedOut =
          (state.mode === 'city' || state.mode === 'daily') &&
          state.targetFloors !== null &&
          state.floorsBuilt >= state.targetFloors;
        const comboStep = 10 * state.blueprintMods.comboGrowthMult;
        const baseResidents = 25 + (state.combo - 1) * comboStep;
        const dailyPopMult =
          (state.dailyModifiers?.popMult ?? 1) * (state.dailyModifiers?.perfectPopMult ?? 1);
        let floorResidents = Math.round(
          baseResidents *
            getBlueprintPopMultiplier(state) *
            state.techMods.dividendMult *
            dailyPopMult
        );
        if (state.isFever) {
          floorResidents *= 2;
        }
        if (f.isBonus) {
          floorResidents *= 2;
        }
        if (isGoldenCrit) {
          floorResidents = Math.round(floorResidents * GOLDEN_CRIT_POP_MULT);
        }

        let healedLife = false;
        const maxLivesCap = state.dailyModifiers
          ? Math.max(1, state.dailyModifiers.initialLives)
          : MAX_LIVES;
        if (f.isBonus && !state.dailyModifiers?.disableBonusHeal && state.lives < maxLivesCap) {
          state.lives += 1;
          healedLife = true;
        }
        if (f.isBonus) {
          state.nextBonusFloor = computeNextBonusFloor(state.floorsBuilt, state.targetFloors);
        }
        if (isGoldenCrit) {
          state.nextGoldenCritFloor = computeNextGoldenCritFloor(
            state.floorsBuilt,
            state.mode,
            state.targetFloors,
            state.nextBonusFloor,
            state.isFirstRun
          );
        }

        const toppingBonus =
          toppedOut && state.buildingTier
            ? computeToppingBonus(state.buildingTier, state.population + floorResidents).bonus
            : 0;

        const residentsDelta = floorResidents + toppingBonus;
        state.population += residentsDelta;
        if (state.stabilizeDropsLeft > 0) {
          state.stabilizeDropsLeft -= 1;
          state.instability = 0;
        } else if (wasLockedFever || state.lockedFeverDropsLeft > 0) {
          state.instability = 0;
        } else {
          const baseDrop = 0.24 + Math.min(0.14, state.combo * 0.02);
          const dangerRelief = state.instability >= DANGER_SWAY_THRESHOLD ? 0.1 : 0;
          const critRelief = isGoldenCrit ? 0.14 : 0;
          const dampingMult =
            state.techMods.dampingRecoveryMult * (state.dailyModifiers?.comboRecoveryMult ?? 1);
          const minFloor = Math.max(MIN_INSTABILITY, getAltitudeBaseInstability(state.floorsBuilt));
          state.instability = Math.max(
            minFloor,
            state.instability - (baseDrop + dangerRelief + critRelief) * dampingMult
          );
        }
        if (state.laserDropsLeft > 0) {
          state.laserDropsLeft -= 1;
        }
        if (state.windSuppressDrops > 0) {
          state.windSuppressDrops -= 1;
        }
        if (state.windDropsLeft > 0) {
          state.windDropsLeft -= 1;
        }

        if (wasLockedFever && state.lockedFeverDropsLeft === 0 && state.combo < state.blueprintMods.feverThreshold) {
          state.isFever = false;
        }

        state.falling = null;
        state.carriedThemeIndex = pickThemeForFloor(state.floorsBuilt + 1);
        state.carriedIsGold = toppedOut ? false : state.isFever;
        if (toppedOut) {
          state.carriedIsRoof = false;
          state.carriedIsBonus = false;
          state.carriedIsSkyLobby = false;
          state.carriedIsGoldenCrit = false;
          state.isFinalSprint = false;
          state.windDirection = 0;
          state.windStrength = 'none';
          state.windDropsLeft = 0;
          state.phase = 'victory_delay';
          state.phaseTimer = 1.05;
        } else {
          refreshCarriedFloorFlags(state);
          updateWindForNextDrop(state);
          state.phase = 'reloading';
          state.phaseTimer = computeReloadDelay(state);
        }
        const enteredFinalSprint = !toppedOut && !wasFinalSprint && state.isFinalSprint;

        events.push({
          type: 'land_perfect',
          floorIndex: newIndex,
          x: getBlockWorldX(state, newIndex),
          y: newBlock.y,
          combo: state.combo,
          residentsDelta,
          population: state.population,
          floorsBuilt: state.floorsBuilt,
          isFever: state.isFever,
          feverActivated,
          isRoof: f.isRoof,
          isBonus: f.isBonus,
          isGoldenCrit,
          isToppedOut: toppedOut,
          enteredFinalSprint,
          healedLife,
          shieldGained,
          inWind
        });
      } else if (result === 'normal') {
        const newIndex = state.blocks.length;
        const wasLockedFever = state.lockedFeverDropsLeft > 0;
        const wasFever = state.isFever;
        const isGoldenCrit = Boolean(f.isGoldenCrit);
        if (isGoldenCrit) {
          state.goldenCritLandedCount += 1;
        }
        if (wasLockedFever) {
          state.lockedFeverDropsLeft -= 1;
        }
        const newBlock: TowerBlock = {
          floorIndex: newIndex,
          relOffsetX: topBlock.relOffsetX + dx,
          y: topSurfaceY - BLOCK_HEIGHT / 2,
          width: f.width,
          height: BLOCK_HEIGHT,
          themeIndex: f.themeIndex,
          isGold: f.isGold || wasLockedFever || isGoldenCrit,
          isRoof: f.isRoof,
          isSkyLobby: f.isSkyLobby,
          isBonus: f.isBonus,
          isGoldenCrit
        };
        state.blocks.push(newBlock);
        state.floorsBuilt += 1;
        state.combo = 0;

        if (f.isBonus) {
          state.nextBonusFloor = computeNextBonusFloor(state.floorsBuilt, state.targetFloors);
        }
        if (isGoldenCrit) {
          state.nextGoldenCritFloor = computeNextGoldenCritFloor(
            state.floorsBuilt,
            state.mode,
            state.targetFloors,
            state.nextBonusFloor,
            state.isFirstRun
          );
        }

        const stillLockedFever = state.lockedFeverDropsLeft > 0;
        state.isFever = stillLockedFever;
        const feverEnded = wasFever && !state.isFever;
        state.carriedIsGold = stillLockedFever;

        const toppedOut =
          (state.mode === 'city' || state.mode === 'daily') &&
          state.targetFloors !== null &&
          state.floorsBuilt >= state.targetFloors;

        const isCloseCall = absDx / refWidth >= Math.min(CLOSE_CALL_MIN_RATIO, normalMaxRatio * 0.78);
        if (isCloseCall) {
          state.closeCallCount += 1;
        }
        const accuracy = Math.max(0, 1 - absDx / (refWidth * 0.5));
        const baseNormal = Math.max(6, Math.round(18 * accuracy));
        const dailyPopMult = state.dailyModifiers?.popMult ?? 1;
        let floorResidents = Math.round(
          baseNormal *
            getBlueprintPopMultiplier(state) *
            state.techMods.dividendMult *
            dailyPopMult
        );
        if (wasLockedFever) {
          floorResidents *= 2;
        }
        if (isGoldenCrit) {
          floorResidents = Math.round(floorResidents * GOLDEN_CRIT_POP_MULT);
        }
        const toppingBonus =
          toppedOut && state.buildingTier
            ? computeToppingBonus(state.buildingTier, state.population + floorResidents).bonus
            : 0;
        const residentsDelta = floorResidents + toppingBonus;
        state.population += residentsDelta;
        if (state.stabilizeDropsLeft > 0) {
          state.stabilizeDropsLeft -= 1;
          state.instability = 0;
        } else if (wasLockedFever || stillLockedFever) {
          state.instability = 0;
        } else {
          // Quadratic non-linear crooked penalty: mild for small error, surges +65~80% above 20% offset
          const offsetRatio = absDx / refWidth;
          const normRatio = Math.min(1.2, absDx / (refWidth * normalMaxRatio));
          const rawGain =
            offsetRatio > 0.2
              ? 0.14 + normRatio * normRatio * 0.56
              : 0.08 + normRatio * normRatio * 0.28;
          // Hydraulic damping also gently cushions sway buildup (up to -37.5% at Lv.10 via 1 / dampingRecoveryMult)
          const techSwayMult = 1 / Math.max(1, state.techMods.dampingRecoveryMult);
          const minFloor = Math.max(MIN_INSTABILITY, getAltitudeBaseInstability(state.floorsBuilt));
          state.instability = Math.max(
            minFloor,
            Math.min(
              MAX_INSTABILITY,
              state.instability + rawGain * state.blueprintMods.normalInstabilityMult * techSwayMult
            )
          );
        }
        if (state.laserDropsLeft > 0) {
          state.laserDropsLeft -= 1;
        }
        if (state.windSuppressDrops > 0) {
          state.windSuppressDrops -= 1;
        }
        if (state.windDropsLeft > 0) {
          state.windDropsLeft -= 1;
        }

        state.falling = null;
        state.carriedThemeIndex = pickThemeForFloor(state.floorsBuilt + 1);
        if (toppedOut) {
          state.carriedIsRoof = false;
          state.carriedIsBonus = false;
          state.carriedIsSkyLobby = false;
          state.carriedIsGoldenCrit = false;
          state.isFinalSprint = false;
          state.windDirection = 0;
          state.windStrength = 'none';
          state.windDropsLeft = 0;
          state.phase = 'victory_delay';
          state.phaseTimer = 1.05;
        } else {
          refreshCarriedFloorFlags(state);
          updateWindForNextDrop(state);
          state.phase = 'reloading';
          state.phaseTimer = computeReloadDelay(state);
        }
        const enteredFinalSprint = !toppedOut && !wasFinalSprint && state.isFinalSprint;

        events.push({
          type: 'land_normal',
          floorIndex: newIndex,
          x: getBlockWorldX(state, newIndex),
          y: newBlock.y,
          dx,
          residentsDelta,
          population: state.population,
          floorsBuilt: state.floorsBuilt,
          isCloseCall,
          feverEnded,
          isRoof: f.isRoof,
          isBonus: f.isBonus,
          isGoldenCrit,
          isToppedOut: toppedOut,
          enteredFinalSprint
        });
      } else {
        const dir = dx >= 0 ? 1 : -1;
        const grazed = absDx <= refWidth * GRAZE_MAX_RATIO;
        state.tumbling.push({
          x: f.x,
          y: grazed ? topSurfaceY - BLOCK_HEIGHT / 2 : f.y,
          vx: grazed ? dir * (190 + absDx * 0.65) : dir * 70,
          vy: grazed ? -270 : f.vy * 0.85,
          width: f.width,
          rotation: f.rotation,
          vRot: grazed ? dir * 4.2 : dir * 1.9,
          themeIndex: f.themeIndex,
          grazed,
          isGold: f.isGold,
          isRoof: f.isRoof,
          isSkyLobby: f.isSkyLobby,
          isBonus: f.isBonus,
          isGoldenCrit: Boolean(f.isGoldenCrit)
        });

        state.falling = null;
        const shieldBroken = state.hasShield;
        if (shieldBroken) {
          state.hasShield = false;
          // Retain 50% residual sway instead of wiping to zero (preserves survival tension!)
          state.instability = state.instability * 0.5;
        } else {
          state.lives = Math.max(0, state.lives - 1);
        }
        state.combo = 0;
        if (state.stabilizeDropsLeft > 0) {
          state.stabilizeDropsLeft -= 1;
          state.instability = 0;
        }
        if (state.laserDropsLeft > 0) {
          state.laserDropsLeft -= 1;
        }
        if (state.windSuppressDrops > 0) {
          state.windSuppressDrops -= 1;
        }
        if (state.windDropsLeft > 0) {
          state.windDropsLeft -= 1;
        }

        const keepLockedFever = state.lockedFeverDropsLeft > 0;
        const feverEnded = state.isFever && !keepLockedFever;
        state.isFever = keepLockedFever;
        state.carriedIsGold = keepLockedFever;

        if (!shieldBroken && state.lives === 0) {
          state.phase = 'gameover_delay';
          state.phaseTimer = GAMEOVER_DELAY;
        } else {
          state.phase = 'reloading';
          state.phaseTimer = MISS_SETTLE_DELAY;
          refreshCarriedFloorFlags(state);
          updateWindForNextDrop(state);
        }

        events.push({
          type: 'miss',
          x: f.x,
          y: topSurfaceY - BLOCK_HEIGHT / 2,
          dx,
          grazed,
          livesRemaining: state.lives,
          feverEnded,
          shieldBroken
        });
      }
    }
  } else if (state.phase === 'reloading') {
    state.phaseTimer -= dt;
    if (state.phaseTimer <= 0) {
      state.phase = 'swinging';
      state.phaseTimer = 0;
      events.push({ type: 'next_ready' });
    }
  } else if (state.phase === 'gameover_delay') {
    state.phaseTimer -= dt;
    if (state.phaseTimer <= 0) {
      state.phaseTimer = 0;
      if (canOfferRevive(state)) {
        state.phase = 'revive_prompt';
        events.push({
          type: 'revive_offer',
          mode: state.mode,
          floorsBuilt: state.floorsBuilt,
          targetFloors: state.targetFloors,
          population: state.population,
          maxCombo: state.maxCombo,
          buildingTier: state.buildingTier,
          reviveCount: state.reviveCount,
          maxRevives: state.maxRevives
        });
      } else {
        state.phase = 'gameover';
        events.push({
          type: 'gameover',
          floorsBuilt: state.floorsBuilt,
          population: state.population,
          maxCombo: state.maxCombo
        });
      }
    }
  } else if (state.phase === 'victory_delay') {
    state.phaseTimer -= dt;
    if (state.phaseTimer <= 0) {
      state.phase = 'victory';
      state.phaseTimer = 0;
      events.push({
        type: 'victory',
        floorsBuilt: state.floorsBuilt,
        targetFloors: state.targetFloors ?? state.floorsBuilt,
        population: state.population,
        maxCombo: state.maxCombo,
        buildingTier: state.buildingTier
      });
    }
  }

  return events;
}
