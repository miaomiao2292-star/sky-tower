import assert from 'node:assert/strict';
import test from 'node:test';
import {
  BASE_OFFLINE_CAP_HOURS,
  collectCityRent,
  computePendingRent,
  computeRunSubsidy,
  computeTechModifiers,
  createDefaultTechLevels,
  ECONOMY_SCHEMA_VERSION,
  getCheapestAffordableTech,
  getOfflineCapHours,
  getRentRatePerMinute,
  getTechUpgradeCost,
  GOLDEN_CRIT_BASE_COINS,
  grantCityCoins,
  hasAffordableTechUpgrade,
  migrateTechLevels,
  readCityEconomy,
  SKIN_TRIAL_COIN_MULT,
  TECH_DEFS,
  TECH_MAX_LEVEL,
  TECH_UPGRADE_COSTS,
  upgradeTech,
  writeCityEconomy,
  type CityEconomyState
} from './cityEconomy.ts';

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

test('V2.3 engineering tech tree defines 4 Lv.0..10 branches with Lv.1 affordable after Round 1', () => {
  assert.equal(TECH_MAX_LEVEL, 10);
  assert.equal(TECH_DEFS.length, 4);
  assert.equal(TECH_UPGRADE_COSTS.length, 10);
  // Lv.1 cost must be within 50..80 coins so a new player buys Lv.1 right after Round 1
  assert.ok(TECH_UPGRADE_COSTS[0] >= 50 && TECH_UPGRADE_COSTS[0] <= 80);
  for (let i = 1; i < TECH_UPGRADE_COSTS.length; i++) {
    assert.ok(TECH_UPGRADE_COSTS[i] > TECH_UPGRADE_COSTS[i - 1], 'Costs must increase smoothly');
  }

  // Round 1 with just 4 floors + 1 perfect earns >= Lv.1 cost
  const round1Coins = computeRunSubsidy(4, 1, false);
  assert.ok(round1Coins >= TECH_UPGRADE_COSTS[0]);
});

test('computeTechModifiers outputs exact V2.3 Lv.0 and Lv.10 bonuses across all 4 branches', () => {
  const modsZero = computeTechModifiers(createDefaultTechLevels());
  assert.deepEqual(modsZero, {
    perfectToleranceBonusRatio: 0,
    dampingRecoveryMult: 1,
    goldenCritChanceBonus: 0,
    goldenCritCoinMult: 1,
    dividendMult: 1
  });

  const modsMax = computeTechModifiers({
    precision: 10,
    damping: 10,
    gold_rush: 10,
    skyline_dividend: 10
  });
  assert.ok(Math.abs(modsMax.perfectToleranceBonusRatio - 0.15) < 1e-6); // +15%
  assert.ok(Math.abs(modsMax.dampingRecoveryMult - 1.6) < 1e-6); // +60%
  assert.ok(Math.abs(modsMax.goldenCritChanceBonus - 0.15) < 1e-6); // +15%
  assert.ok(Math.abs(modsMax.goldenCritCoinMult - 2.0) < 1e-6); // +100%
  assert.ok(Math.abs(modsMax.dividendMult - 2.2) < 1e-6); // +120%
});

test('legacy V2.2 crane tech saves migrate losslessly into V2.3 engineering tech tree', () => {
  const store = setupMockStorage();
  const t0 = 1_700_000_000_000;

  // Simulate an old V2.2 save payload stored in localStorage
  store.set(
    'sky_tower_economy_v1',
    JSON.stringify({
      coins: 420,
      lastRentCollectAt: t0,
      techLevels: {
        laser_calibrator: 3,
        cable_stabilizer: 4,
        blueprint_vault: 2,
        commerce_bureau: 5
      }
    })
  );

  const migrated = readCityEconomy(t0);
  assert.equal(migrated.schemaVersion, ECONOMY_SCHEMA_VERSION);
  assert.equal(migrated.coins, 420);
  assert.equal(migrated.techLevels.precision, 3);
  assert.equal(migrated.techLevels.damping, 4);
  assert.equal(migrated.techLevels.gold_rush, 2);
  assert.equal(migrated.techLevels.skyline_dividend, 5);

  // Direct helper test with mixed/out-of-range values
  const direct = migrateTechLevels({
    precision: 7,
    cable_stabilizer: 12,
    blueprint_vault: -3,
    commerce_bureau: 2
  });
  assert.equal(direct.migrated, true);
  assert.deepEqual(direct.levels, {
    precision: 7,
    damping: 10,
    gold_rush: 0,
    skyline_dividend: 2
  });
});

test('upgradeTech validates balance, deducts smooth tiers up to Lv.10, and affordability red-dot updates', () => {
  setupMockStorage();
  const t0 = 1_700_000_000_000;
  writeCityEconomy({
    schemaVersion: ECONOMY_SCHEMA_VERSION,
    coins: 40,
    lastRentCollectAt: t0,
    techLevels: createDefaultTechLevels()
  });

  // 40 < 60 -> cannot afford yet
  assert.equal(hasAffordableTechUpgrade(readCityEconomy(t0)), false);
  assert.equal(hasAffordableTechUpgrade(readCityEconomy(t0), 25), true); // with 25 pending coins
  const fail = upgradeTech('precision', t0);
  assert.equal(fail.ok, false);
  assert.equal(fail.cost, 60);
  assert.equal(fail.remainingCoins, 40);

  // Grant exact coins to max precision from Lv.0 -> Lv.10
  const totalNeeded = TECH_UPGRADE_COSTS.reduce((a, b) => a + b, 0);
  grantCityCoins(totalNeeded, t0);
  assert.equal(hasAffordableTechUpgrade(readCityEconomy(t0)), true);
  assert.equal(getCheapestAffordableTech(readCityEconomy(t0))?.cost, 60);

  for (let lv = 0; lv < TECH_MAX_LEVEL; lv++) {
    assert.equal(getTechUpgradeCost(lv), TECH_UPGRADE_COSTS[lv]);
    const up = upgradeTech('precision', t0);
    assert.equal(up.ok, true);
    assert.equal(up.newLevel, lv + 1);
    assert.equal(up.cost, TECH_UPGRADE_COSTS[lv]);
  }

  assert.equal(readCityEconomy(t0).coins, 40);
  assert.equal(getTechUpgradeCost(TECH_MAX_LEVEL), null);

  // Attempting Lv.11 fails safely without deducting coins
  const over = upgradeTech('precision', t0);
  assert.equal(over.ok, false);
  assert.equal(over.newLevel, TECH_MAX_LEVEL);
  assert.equal(over.remainingCoins, 40);
});

test('computeRunSubsidy applies dividend, golden crit coins, daily multiplier, and skin trial +30% bonus', () => {
  assert.equal(computeRunSubsidy(0, 0, false), 0);
  assert.equal(computeRunSubsidy(10, 4, false), 190); // 150 + 40
  assert.equal(computeRunSubsidy(10, 4, true), 250); // 150 + 40 + 60

  const maxMods = computeTechModifiers({
    precision: 0,
    damping: 0,
    gold_rush: 10, // goldenCritCoinMult = 2.0
    skyline_dividend: 10 // dividendMult = 2.2
  });
  const boosted = computeRunSubsidy(10, 2, false, {
    goldenCritCount: 2,
    techMods: maxMods,
    coinMult: 1.5,
    skinTrialBonus: true
  });
  // baseFloors = round(150 * 2.2) = 330; perfect = 20; crits = round(2 * 18 * 2.0) = 72 -> subtotal = 422
  // total = round(422 * 1.5 * 1.3) = round(822.9) = 823
  const expected = Math.round(
    (Math.round(150 * 2.2) + 20 + Math.round(2 * GOLDEN_CRIT_BASE_COINS * 2.0)) *
      1.5 *
      SKIN_TRIAL_COIN_MULT
  );
  assert.equal(boosted, expected);
});

test('offline city rent scales with skyline_dividend, enforces caps, and guards clock rollback', () => {
  setupMockStorage();
  const t0 = 1_700_000_000_000;
  assert.equal(getRentRatePerMinute(0, 0), 0);
  assert.equal(getRentRatePerMinute(1000, 0), 80);
  assert.equal(getRentRatePerMinute(1000, 10), Math.round(80 * 2.2));
  assert.equal(getOfflineCapHours(0), BASE_OFFLINE_CAP_HOURS);
  assert.equal(getOfflineCapHours(10), BASE_OFFLINE_CAP_HOURS + 10);

  const baseState: CityEconomyState = {
    schemaVersion: ECONOMY_SCHEMA_VERSION,
    coins: 100,
    lastRentCollectAt: t0,
    techLevels: createDefaultTechLevels()
  };
  writeCityEconomy(baseState);

  const rRollback = computePendingRent(1000, baseState, t0 - 3600_000);
  assert.equal(rRollback.pendingCoins, 0);

  const res = collectCityRent(1000, 2, t0 + 10 * 60_000);
  assert.equal(res.collected, 1600);
  assert.equal(res.totalCoins, 1700);
});
