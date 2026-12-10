import test from 'node:test';
import assert from 'node:assert/strict';
import { unlockAchievements } from './achievements.ts';
import {
  BUILDING_THEMES,
  evaluateThemeUnlocks,
  getSelectedTheme,
  getSelectedThemeId,
  getThemeBlockTextureKey,
  getThemeLobbyTextureKey,
  getThemeProgress,
  getThemeSkyLobbyTextureKey,
  getUnlockedThemeIds,
  setSelectedThemeId
} from './themes.ts';
import { writeBestRecord } from '../utils/storage.ts';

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

test('theme catalog defines 4 architectural skins with 5 facades each', () => {
  assert.equal(BUILDING_THEMES.length, 4);
  assert.deepEqual(
    BUILDING_THEMES.map((t) => t.name),
    ['现代幕墙', '日落琥珀', '赛博霓虹', '流金白玉']
  );
  for (const theme of BUILDING_THEMES) {
    assert.equal(theme.facades.length, 5);
    assert.ok(theme.particleColors.length >= 2);
  }
});

test('default state unlocks only modern theme and rejects equipping locked themes', () => {
  installMockWindowStorage();

  const progress = getThemeProgress();
  assert.equal(progress.unlocked, 1);
  assert.equal(progress.total, 4);
  assert.equal(progress.ids.has('modern'), true);
  assert.equal(getSelectedThemeId(), 'modern');
  assert.equal(getSelectedTheme().name, '现代幕墙');

  assert.equal(setSelectedThemeId('sunset_amber'), false);
  assert.equal(setSelectedThemeId('cyber_neon'), false);
  assert.equal(setSelectedThemeId('gilded_jade'), false);
  assert.equal(getSelectedThemeId(), 'modern');
});

test('evaluateThemeUnlocks unlocks sunset_amber at 20F, cyber_neon at combo x5, and gilded_jade at 10k city pop or 4 achievements without duplicates', () => {
  installMockWindowStorage();

  // 19F and combo x4 unlock nothing
  assert.equal(evaluateThemeUnlocks({ floorsBuilt: 19, maxCombo: 4 }).length, 0);

  // 20F unlocks 日落琥珀 once
  const u1 = evaluateThemeUnlocks({ floorsBuilt: 20 });
  assert.deepEqual(
    u1.map((t) => t.id),
    ['sunset_amber']
  );
  assert.equal(evaluateThemeUnlocks({ floorsBuilt: 25 }).length, 0);

  // Max combo x5 unlocks 赛博霓虹 once
  const u2 = evaluateThemeUnlocks({ maxCombo: 5 });
  assert.deepEqual(
    u2.map((t) => t.id),
    ['cyber_neon']
  );
  assert.equal(evaluateThemeUnlocks({ maxCombo: 8 }).length, 0);

  // City population >= 10,000 unlocks 流金白玉 once
  const u3 = evaluateThemeUnlocks({ cityTotalPopulation: 10_000 });
  assert.deepEqual(
    u3.map((t) => t.id),
    ['gilded_jade']
  );
  assert.equal(getThemeProgress().unlocked, 4);

  // Selecting and persisting unlocked themes works cleanly
  assert.equal(setSelectedThemeId('cyber_neon'), true);
  assert.equal(getSelectedThemeId(), 'cyber_neon');
  assert.equal(getSelectedTheme().name, '赛博霓虹');
});

test('existing saved records and 4 achievements automatically unlock corresponding themes', () => {
  installMockWindowStorage();
  writeBestRecord({ bestFloors: 24, bestPopulation: 1200 });
  unlockAchievements(['cloud_20', 'precision_5', 'wind_dancer', 'comeback_heal']);

  const unlocked = getUnlockedThemeIds();
  assert.equal(unlocked.has('modern'), true);
  assert.equal(unlocked.has('sunset_amber'), true);
  assert.equal(unlocked.has('cyber_neon'), true);
  assert.equal(unlocked.has('gilded_jade'), true);

  assert.equal(setSelectedThemeId('gilded_jade'), true);
  assert.equal(getSelectedThemeId(), 'gilded_jade');
});

test('texture key helpers preserve legacy keys for modern theme and prefix custom skins', () => {
  assert.equal(getThemeBlockTextureKey('modern', 2), 'block-2');
  assert.equal(getThemeSkyLobbyTextureKey('modern'), 'block-skylobby');
  assert.equal(getThemeLobbyTextureKey('modern'), 'lobby-base');

  assert.equal(getThemeBlockTextureKey('cyber_neon', 3), 'theme-cyber_neon-block-3');
  assert.equal(getThemeSkyLobbyTextureKey('cyber_neon'), 'theme-cyber_neon-skylobby');
  assert.equal(getThemeLobbyTextureKey('cyber_neon'), 'theme-cyber_neon-lobby');
});
