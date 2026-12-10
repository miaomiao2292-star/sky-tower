import test from 'node:test';
import assert from 'node:assert/strict';
import {
  ACHIEVEMENTS,
  evaluateGameplayAchievements,
  getAchievementProgress,
  readUnlockedAchievements,
  unlockAchievements
} from './achievements.ts';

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

test('achievement catalog defines all 8 curated achievements with unique IDs', () => {
  assert.equal(ACHIEVEMENTS.length, 8);
  const ids = new Set(ACHIEVEMENTS.map((a) => a.id));
  assert.equal(ids.size, 8);
  assert.deepEqual(
    ACHIEVEMENTS.map((a) => a.name),
    [
      '初入云端',
      '平流层征服者',
      '精准大师',
      '狂热建筑师',
      '狂风舞者',
      '绝地翻盘',
      '地标缔造者',
      '都市大亨'
    ]
  );
});

test('evaluateGameplayAchievements unlocks matching medals once and persists progress', () => {
  installMockWindowStorage();

  const p0 = getAchievementProgress();
  assert.equal(p0.unlocked, 0);
  assert.equal(p0.total, 8);

  // Reaching 20F + combo x5 unlocks 初入云端 & 精准大师
  const firstBatch = evaluateGameplayAchievements({
    floorsBuilt: 20,
    maxCombo: 5
  });
  assert.deepEqual(
    firstBatch.map((a) => a.id),
    ['cloud_20', 'precision_5']
  );
  const p1 = getAchievementProgress();
  assert.equal(p1.unlocked, 2);
  assert.equal(p1.total, 8);

  // Re-evaluating the same milestones returns empty (no duplicate notifications)
  const repeatBatch = evaluateGameplayAchievements({
    floorsBuilt: 25,
    maxCombo: 6
  });
  assert.equal(repeatBatch.length, 0);

  // Unlocking remaining 6 achievements
  const secondBatch = evaluateGameplayAchievements({
    floorsBuilt: 50,
    maxCombo: 10,
    perfectInWind: true,
    bonusHealed: true,
    toppedYellowLandmark: true,
    cityTotalPopulation: 10_000
  });
  assert.deepEqual(
    secondBatch.map((a) => a.id),
    [
      'stratosphere_50',
      'fever_10',
      'wind_dancer',
      'comeback_heal',
      'landmark_yellow',
      'city_tycoon'
    ]
  );

  const p2 = getAchievementProgress();
  assert.equal(p2.unlocked, 8);
  assert.equal(p2.total, 8);
  assert.equal(readUnlockedAchievements().size, 8);
});

test('unlockAchievements deduplicates and persists via unified storage', () => {
  installMockWindowStorage();
  const newly = unlockAchievements(['cloud_20', 'cloud_20', 'wind_dancer']);
  assert.deepEqual(
    newly.map((a) => a.id),
    ['cloud_20', 'wind_dancer']
  );
  const prog = getAchievementProgress();
  assert.equal(prog.unlocked, 2);
  assert.equal(prog.total, 8);
});
