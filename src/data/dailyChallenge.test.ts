import test from 'node:test';
import assert from 'node:assert/strict';
import {
  DAILY_CHALLENGE_TEMPLATES,
  formatLocalDateKey,
  getDailyChallengeForDate,
  isDailyChallengeCompleted,
  readDailyChallengeProgress,
  recordDailyChallengeCompletion
} from './dailyChallenge.ts';
import { BLOCK_HEIGHT, BLOCK_WIDTH } from '../config/constants.ts';
import {
  createSimState,
  getBlockWorldX,
  getCraneParams,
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

test('daily challenge selection is deterministic by YYYY-MM-DD and rotates all 4 rules', () => {
  const d1 = getDailyChallengeForDate('2026-12-09');
  const d1Again = getDailyChallengeForDate('2026-12-09');
  assert.deepEqual(d1, d1Again);

  const fourDays = [
    getDailyChallengeForDate('2026-12-09'),
    getDailyChallengeForDate('2026-12-10'),
    getDailyChallengeForDate('2026-12-11'),
    getDailyChallengeForDate('2026-12-12')
  ];
  const uniqueIds = new Set(fourDays.map((d) => d.id));
  assert.equal(uniqueIds.size, 4);
  assert.equal(formatLocalDateKey(new Date(2026, 0, 5)), '2026-01-05');
});

test('daily challenge check-in persists completed dates, total days, and streaks idempotently', () => {
  installMockWindowStorage();

  assert.equal(isDailyChallengeCompleted('2026-12-09'), false);
  assert.equal(readDailyChallengeProgress().totalCompletedDays, 0);

  // Day 1 completion
  const r1 = recordDailyChallengeCompletion('2026-12-09');
  assert.equal(r1.alreadyCompleted, false);
  assert.equal(r1.progress.totalCompletedDays, 1);
  assert.equal(r1.progress.currentStreak, 1);
  assert.equal(isDailyChallengeCompleted('2026-12-09'), true);

  // Duplicate completion on same day is idempotent
  const r1Dup = recordDailyChallengeCompletion('2026-12-09');
  assert.equal(r1Dup.alreadyCompleted, true);
  assert.equal(r1Dup.progress.totalCompletedDays, 1);
  assert.equal(r1Dup.progress.currentStreak, 1);

  // Consecutive next day increments streak
  const r2 = recordDailyChallengeCompletion('2026-12-10');
  assert.equal(r2.alreadyCompleted, false);
  assert.equal(r2.progress.totalCompletedDays, 2);
  assert.equal(r2.progress.currentStreak, 2);
  assert.equal(r2.progress.bestStreak, 2);

  // Skipped day resets currentStreak to 1 while preserving bestStreak and totalCompletedDays
  const r3 = recordDailyChallengeCompletion('2026-12-13');
  assert.equal(r3.progress.totalCompletedDays, 3);
  assert.equal(r3.progress.currentStreak, 1);
  assert.equal(r3.progress.bestStreak, 2);
});

test('daily challenge modifiers apply cleanly in towerSim (wind, speed, precision, one-life)', () => {
  const byId = new Map(DAILY_CHALLENGE_TEMPLATES.map((t) => [t.id, t]));

  // 1. 狂风之日 starts with immediate wind from floor 1
  const gale = byId.get('gale_day')!;
  const galeSim = createSimState({
    mode: 'daily',
    targetFloors: gale.targetFloors,
    dailyModifiers: gale.modifiers
  });
  assert.notEqual(galeSim.windDirection, 0);
  assert.equal(galeSim.targetFloors, 18);

  // 2. 极速施工 increases pendulum omega by 25%
  const speed = byId.get('speed_build')!;
  const normalOmega = getCraneParams(0, 1).omega;
  const speedOmega = getCraneParams(0, speed.modifiers.swingSpeedMult).omega;
  assert.ok(Math.abs(speedOmega / normalOmega - 1.25) < 1e-6);

  // 3. 精准大师 tightens edge miss threshold to 32% while widening PERFECT slightly
  const precision = byId.get('precision_master')!;
  const precSim = createSimState({
    mode: 'daily',
    targetFloors: precision.targetFloors,
    dailyModifiers: precision.modifiers
  });
  releaseBlock(precSim);
  assert.ok(precSim.falling);
  // 36% offset (normal in standard mode <=48%, miss in precision_master >32%)
  precSim.falling.x = getBlockWorldX(precSim, 0) + BLOCK_WIDTH * 0.36;
  precSim.falling.y = getTopSurfaceY(precSim) - BLOCK_HEIGHT / 2 - 2;
  precSim.falling.vy = 500;
  const missEv = stepSim(precSim, 0.016).find((e) => e.type === 'miss');
  assert.ok(missEv, '36% offset should register MISS under 32% precision_master rule');

  // 4. 单命绝境 starts with 1 life, disables bonus floor, and keeps shield active at 5x PERFECT
  const oneLife = byId.get('one_life')!;
  const oneSim = createSimState({
    mode: 'daily',
    targetFloors: oneLife.targetFloors,
    dailyModifiers: oneLife.modifiers
  });
  assert.equal(oneSim.lives, 1);
  assert.equal(oneSim.targetFloors, 12);
  for (let i = 1; i <= 5; i++) {
    oneSim.phase = 'swinging';
    releaseBlock(oneSim);
    assert.ok(oneSim.falling);
    oneSim.falling.x = getBlockWorldX(oneSim, oneSim.blocks.length - 1);
    oneSim.falling.y = getTopSurfaceY(oneSim) - BLOCK_HEIGHT / 2 - 2;
    oneSim.falling.vy = 500;
    stepSim(oneSim, 0.016);
  }
  assert.equal(oneSim.hasShield, true);
});
