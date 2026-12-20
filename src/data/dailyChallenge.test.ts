import test from 'node:test';
import assert from 'node:assert/strict';
import {
  computeDailySeed,
  createSeededRng,
  DAILY_CHALLENGE_TEMPLATES,
  evaluateAchievedDailyTier,
  formatLocalDateKey,
  getDailyChallengeForDate,
  getDailyDayRecord,
  getNextDailyTier,
  isDailyChallengeCompleted,
  readDailyChallengeProgress,
  recordDailyChallengeCompletion,
  recordDailyChallengeRun
} from './dailyChallenge.ts';
import { BLOCK_HEIGHT, BLOCK_WIDTH } from '../config/constants.ts';
import {
  createSimState,
  getBlockWorldX,
  getCraneParams,
  getEffectiveWindAccel,
  getTopSurfaceY,
  releaseBlock,
  stepSim
} from '../rules/towerSim.ts';

function installMockWindowStorage(): Map<string, string> {
  const store = new Map<string, string>();
  const mockLocalStorage = {
    getItem(key: string) {
      return store.has(key) ? (store.get(key) ?? null) : null;
    },
    setItem(key: string, val: string) {
      store.set(key, String(val));
    },
    removeItem(key: string) {
      store.delete(key);
    },
    clear() {
      store.clear();
    }
  };
  Object.defineProperty(globalThis, 'window', {
    value: { localStorage: mockLocalStorage },
    configurable: true,
    writable: true
  });
  return store;
}

test('daily challenge seed & selection are deterministic by YYYY-MM-DD and rotate all 5 modifiers', () => {
  const d1 = getDailyChallengeForDate('2026-12-09');
  const d1Again = getDailyChallengeForDate('2026-12-09');
  assert.deepEqual(d1, d1Again);
  assert.equal(computeDailySeed('2026-12-09'), d1.seed);
  assert.notEqual(computeDailySeed('2026-12-09'), computeDailySeed('2026-12-10'));

  const rngA = createSeededRng(d1.seed);
  const rngB = createSeededRng(d1.seed);
  assert.deepEqual(
    [rngA(), rngA(), rngA()],
    [rngB(), rngB(), rngB()],
    'Seeded PRNG must produce identical sequences for the same date'
  );

  const fiveDays = [
    getDailyChallengeForDate('2026-12-09'),
    getDailyChallengeForDate('2026-12-10'),
    getDailyChallengeForDate('2026-12-11'),
    getDailyChallengeForDate('2026-12-12'),
    getDailyChallengeForDate('2026-12-13')
  ];
  const uniqueIds = new Set(fiveDays.map((d) => d.id));
  assert.equal(uniqueIds.size, 5);
  assert.equal(formatLocalDateKey(new Date(2026, 0, 5)), '2026-01-05');
});

test('daily challenge 4-tier progression grants idempotent tier coins & reserved blueprint shards', () => {
  installMockWindowStorage();
  const daily = getDailyChallengeForDate('2026-12-20');
  assert.equal(daily.tiers.length, 4);
  assert.deepEqual(
    daily.tiers.map((t) => t.name),
    ['青铜', '白银', '黄金', '钻石']
  );

  // Below Bronze -> no tier, no shards
  assert.equal(evaluateAchievedDailyTier(daily, 3, 90), null);
  assert.equal(getNextDailyTier(daily, 3)?.id, 'bronze');

  // Run 1 reaches Silver -> claims Bronze + Silver once
  const silverFloor = daily.tiers[1].floors;
  const r1 = recordDailyChallengeRun(daily, silverFloor, 900);
  assert.equal(r1.achievedTier?.id, 'silver');
  assert.deepEqual(
    r1.newlyClaimedTiers.map((t) => t.id),
    ['bronze', 'silver']
  );
  assert.equal(r1.bonusCoins, daily.tiers[0].coinReward + daily.tiers[1].coinReward);
  assert.equal(r1.bonusShards, daily.tiers[0].blueprintShards + daily.tiers[1].blueprintShards);
  assert.equal(isDailyChallengeCompleted(daily.dateKey), true);
  assert.equal(readDailyChallengeProgress().totalBlueprintShards, r1.bonusShards);

  // Run 2 repeats Silver -> idempotent, zero duplicate rewards
  const r2 = recordDailyChallengeRun(daily, silverFloor, 950);
  assert.equal(r2.newlyClaimedTiers.length, 0);
  assert.equal(r2.bonusCoins, 0);
  assert.equal(r2.bonusShards, 0);

  // Run 3 climbs to Diamond -> claims Gold + Diamond only
  const diamondFloor = daily.tiers[3].floors;
  const r3 = recordDailyChallengeRun(daily, diamondFloor, 3500);
  assert.equal(r3.achievedTier?.id, 'diamond');
  assert.deepEqual(
    r3.newlyClaimedTiers.map((t) => t.id),
    ['gold', 'diamond']
  );
  assert.equal(getDailyDayRecord(daily.dateKey).highestTier, 'diamond');
  assert.equal(
    readDailyChallengeProgress().totalBlueprintShards,
    daily.tiers.reduce((sum, t) => sum + t.blueprintShards, 0)
  );
});

test('daily challenge streak persists cleanly across consecutive and skipped days', () => {
  installMockWindowStorage();
  const r1 = recordDailyChallengeCompletion('2026-12-09');
  assert.equal(r1.progress.currentStreak, 1);
  const r2 = recordDailyChallengeCompletion('2026-12-10');
  assert.equal(r2.progress.currentStreak, 2);
  assert.equal(r2.progress.bestStreak, 2);
  const r3 = recordDailyChallengeCompletion('2026-12-13');
  assert.equal(r3.progress.currentStreak, 1);
  assert.equal(r3.progress.bestStreak, 2);
  assert.equal(r3.progress.totalCompletedDays, 3);
});

test('all 5 daily challenge modifiers apply cleanly inside towerSim', () => {
  const byId = new Map(DAILY_CHALLENGE_TEMPLATES.map((t) => [t.id, t]));

  // 1. 飓风来袭: immediate wind with 1.25x wind force & 1.5x coins
  const hurricane = byId.get('hurricane')!;
  const hurSim = createSimState({
    mode: 'daily',
    dailyModifiers: hurricane.modifiers
  });
  assert.notEqual(hurSim.windDirection, 0);
  assert.ok(getEffectiveWindAccel(hurSim) > 200);
  assert.equal(hurricane.modifiers.coinMult, 1.5);

  // 2. 极速施工: +20% swing speed & 2x PERFECT score
  const speed = byId.get('speed_build')!;
  const normalOmega = getCraneParams(0, 1).omega;
  const speedOmega = getCraneParams(0, speed.modifiers.swingSpeedMult).omega;
  assert.ok(Math.abs(speedOmega / normalOmega - 1.2) < 1e-6);
  const speedSim = createSimState({ mode: 'daily', dailyModifiers: speed.modifiers });
  releaseBlock(speedSim);
  speedSim.falling!.x = getBlockWorldX(speedSim, 0);
  speedSim.falling!.y = getTopSurfaceY(speedSim) - BLOCK_HEIGHT / 2 - 2;
  speedSim.falling!.vy = 500;
  const speedEv = stepSim(speedSim, 0.016).find((e) => e.type === 'land_perfect');
  assert.ok(speedEv && speedEv.type === 'land_perfect');
  assert.equal(speedEv.residentsDelta, 50); // 25 * 2

  // 3. 极限窄缝: 0.88x initial block width & 2x population
  const narrow = byId.get('narrow_gap')!;
  const narrowSim = createSimState({ mode: 'daily', dailyModifiers: narrow.modifiers });
  assert.equal(narrowSim.carriedWidth, Math.round(BLOCK_WIDTH * 0.88));
  releaseBlock(narrowSim);
  narrowSim.falling!.x = getBlockWorldX(narrowSim, 0);
  narrowSim.falling!.y = getTopSurfaceY(narrowSim) - BLOCK_HEIGHT / 2 - 2;
  narrowSim.falling!.vy = 500;
  const narrowEv = stepSim(narrowSim, 0.016).find((e) => e.type === 'land_perfect');
  assert.ok(narrowEv && narrowEv.type === 'land_perfect');
  assert.equal(narrowEv.residentsDelta, 50);

  // 4. 稳如泰山: faster combo instability recovery (1.5x)
  const steady = byId.get('steady_rock')!;
  const baseSim = createSimState({ mode: 'quick' });
  const steadySim = createSimState({ mode: 'daily', dailyModifiers: steady.modifiers });
  baseSim.instability = 0.8;
  steadySim.instability = 0.8;
  for (const s of [baseSim, steadySim]) {
    releaseBlock(s);
    s.falling!.x = getBlockWorldX(s, 0);
    s.falling!.y = getTopSurfaceY(s) - BLOCK_HEIGHT / 2 - 2;
    s.falling!.vy = 500;
    stepSim(s, 0.016);
  }
  assert.ok(steadySim.instability < baseSim.instability);

  // 5. 黄金时代: goldenCritChanceMult === 2.0
  const golden = byId.get('golden_age')!;
  assert.equal(golden.modifiers.goldenCritChanceMult, 2.0);
});
