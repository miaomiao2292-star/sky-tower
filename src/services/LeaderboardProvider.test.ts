import assert from 'node:assert/strict';
import test from 'node:test';
import { getDailyChallengeForDate } from '../data/dailyChallenge.ts';
import {
  computeBeatPercent,
  computeLiveDailyRank,
  computeNextSurpassTarget,
  computeReviveUrgency,
  DAILY_LEADERBOARD_RIVAL_COUNT,
  generateDailyRivals,
  SeededTierLeaderboardProvider
} from './LeaderboardProvider.ts';

function setupMockStorage(): Map<string, string> {
  const store = new Map<string, string>();
  const mockLocalStorage = {
    getItem: (k: string) => store.get(k) ?? null,
    setItem: (k: string, v: string) => {
      store.set(k, String(v));
    },
    removeItem: (k: string) => {
      store.delete(k);
    },
    clear: () => {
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

test('SeededTierLeaderboardProvider generates 30 deterministic sorted rivals per date', () => {
  const r1 = generateDailyRivals('2026-12-20');
  const r2 = generateDailyRivals('2026-12-20');
  const rOther = generateDailyRivals('2026-12-21');

  assert.equal(r1.length, DAILY_LEADERBOARD_RIVAL_COUNT);
  assert.deepEqual(r1, r2);
  assert.notDeepEqual(
    r1.map((e) => e.name),
    rOther.map((e) => e.name)
  );

  // Strictly sorted descending by floors (then score) with 1..30 ranks
  for (let i = 0; i < r1.length; i++) {
    assert.equal(r1[i].rank, i + 1);
    if (i > 0) {
      assert.ok(
        r1[i - 1].floors > r1[i].floors ||
          (r1[i - 1].floors === r1[i].floors && r1[i - 1].score >= r1[i].score)
      );
    }
  }
});

test('submitScore inserts player best, computes rank & beatPercent, and preserves higher scores', () => {
  setupMockStorage();
  const provider = new SeededTierLeaderboardProvider();
  const dateKey = '2026-12-20';

  const initial = provider.getDailyLeaderboard(dateKey);
  assert.equal(initial.playerEntry, null);
  assert.equal(initial.playerRank, null);
  assert.equal(initial.entries.length, 30);

  // Submit a mid-pack run (20F, 950 score)
  const mid = provider.submitScore(dateKey, 950, 20);
  assert.equal(mid.entries.length, 31);
  assert.ok(mid.playerEntry && mid.playerEntry.isPlayer);
  assert.ok(mid.playerRank !== null && mid.playerRank >= 1 && mid.playerRank <= 31);
  assert.equal(mid.beatPercent, computeBeatPercent(mid.playerRank, 31));
  if (mid.playerRank > 1) {
    assert.equal(mid.aboveEntry?.rank, mid.playerRank - 1);
  }
  if (mid.playerRank < 31) {
    assert.equal(mid.belowEntry?.rank, mid.playerRank + 1);
  }

  // Submitting a lower score must NOT overwrite the player's daily best
  const lower = provider.submitScore(dateKey, 200, 5);
  assert.equal(lower.playerEntry?.floors, 20);
  assert.equal(lower.playerEntry?.score, 950);

  // Submitting a champion run climbs to Rank #1 (beatPercent 99%)
  const top = provider.submitScore(dateKey, 99999, 99);
  assert.equal(top.playerRank, 1);
  assert.equal(top.beatPercent, 99);
  assert.equal(top.aboveEntry, null);
});

test('computeNextSurpassTarget advances smoothly rival-by-rival up to Rank #1', () => {
  const rivals = generateDailyRivals('2026-12-20');
  const weakest = rivals[rivals.length - 1];
  const strongest = rivals[0];

  const firstTarget = computeNextSurpassTarget(rivals, 0);
  assert.ok(firstTarget);
  assert.equal(firstTarget.rival.id, weakest.id);
  assert.equal(firstTarget.floorsRemaining, weakest.floors + 1);

  // Once strictly past weakest.floors, target advances upward
  const nextTarget = computeNextSurpassTarget(rivals, weakest.floors + 1);
  assert.ok(nextTarget);
  assert.ok(nextTarget.rival.floors >= weakest.floors + 1);
  assert.ok(computeLiveDailyRank(rivals, weakest.floors + 1, 9999) <= 30);

  // Strictly past Rank #1 returns null (player is #1!)
  const pastTop = computeNextSurpassTarget(rivals, strongest.floors + 1);
  assert.equal(pastTop, null);
  assert.equal(computeLiveDailyRank(rivals, strongest.floors + 1, 9999), 1);
});

test('computeReviveUrgency produces high-emotion urgency copy for rival, personal record, and daily tier', () => {
  const daily = getDailyChallengeForDate('2026-12-20');
  const rivals = generateDailyRivals('2026-12-20');
  const rival = rivals[11]; // rank 12

  // 1. Daily rival within 5 floors
  const uRival = computeReviveUrgency({
    mode: 'daily',
    floorsBuilt: rival.floors - 2,
    daily,
    nextRival: { rival, floorsRemaining: 3, targetRank: 12 }
  });
  assert.equal(uRival.isUrgent, true);
  assert.equal(uRival.kind, 'rival');
  assert.equal(uRival.headline, `仅差 3 层超越【${rival.name}】！`);

  // 2. Classic personal record within 5 floors
  const uRecord = computeReviveUrgency({
    mode: 'quick',
    floorsBuilt: 18,
    personalBestFloors: 20
  });
  assert.equal(uRecord.isUrgent, true);
  assert.equal(uRecord.kind, 'record');
  assert.equal(uRecord.headline, '仅差 3 层刷新个人纪录！');

  // 3. Daily challenge next tier within 5 floors (when no close rival)
  const goldTier = daily.tiers[2];
  const uTier = computeReviveUrgency({
    mode: 'daily',
    floorsBuilt: goldTier.floors - 2,
    daily,
    nextRival: { rival, floorsRemaining: 8, targetRank: 12 }
  });
  assert.equal(uTier.isUrgent, true);
  assert.equal(uTier.kind, 'tier');
  assert.equal(uTier.headline, `仅差 2 层达成【${goldTier.name}】段位！`);
});
