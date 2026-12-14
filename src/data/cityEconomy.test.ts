import assert from 'node:assert/strict';
import test from 'node:test';
import {
  BASE_OFFLINE_CAP_HOURS,
  collectCityRent,
  computePendingRent,
  computeRunSubsidy,
  computeTechModifiers,
  createDefaultTechLevels,
  getOfflineCapHours,
  getRentRatePerMinute,
  getTechUpgradeCost,
  grantCityCoins,
  readCityEconomy,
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

test('getRentRatePerMinute scales with population, enforces 12/min floor, and applies commerce_bureau +25%/lv', () => {
  assert.equal(getRentRatePerMinute(0, 0), 0);
  assert.equal(getRentRatePerMinute(-100, 3), 0);

  // Small population uses 12/min floor
  assert.equal(getRentRatePerMinute(50, 0), 12);
  assert.equal(getRentRatePerMinute(50, 2), 18); // 12 * 1.5

  // Larger population uses floor(pop * 0.08)
  assert.equal(getRentRatePerMinute(1000, 0), 80);
  assert.equal(getRentRatePerMinute(1000, 4), 160); // 80 * 2.0
  assert.equal(getRentRatePerMinute(1000, 5), 180); // 80 * 2.25
});

test('computePendingRent handles normal accumulation, 8h..18h offline caps, and clock rollback protection', () => {
  const t0 = 1_700_000_000_000;
  const baseState: CityEconomyState = {
    coins: 0,
    lastRentCollectAt: t0,
    techLevels: createDefaultTechLevels()
  };

  // 30 minutes at 1000 pop (80/min) -> 2400 coins
  const r30 = computePendingRent(1000, baseState, t0 + 30 * 60_000);
  assert.equal(r30.ratePerMinute, 80);
  assert.equal(r30.capHours, BASE_OFFLINE_CAP_HOURS);
  assert.equal(r30.pendingCoins, 2400);
  assert.equal(r30.isCapped, false);

  // 20 hours offline capped at 8h (480 min * 80 = 38,400)
  const rCapBase = computePendingRent(1000, baseState, t0 + 20 * 3600_000);
  assert.equal(rCapBase.cappedMinutes, 8 * 60);
  assert.equal(rCapBase.pendingCoins, 8 * 60 * 80);
  assert.equal(rCapBase.isCapped, true);

  // commerce_bureau Lv.5 expands cap to 18h and rate to 180/min
  const maxCommerceState: CityEconomyState = {
    coins: 0,
    lastRentCollectAt: t0,
    techLevels: {
      ...createDefaultTechLevels(),
      commerce_bureau: 5
    }
  };
  assert.equal(getOfflineCapHours(5), 18);
  const rCapMax = computePendingRent(1000, maxCommerceState, t0 + 24 * 3600_000);
  assert.equal(rCapMax.capHours, 18);
  assert.equal(rCapMax.cappedMinutes, 18 * 60);
  assert.equal(rCapMax.pendingCoins, 18 * 60 * 180);
  assert.equal(rCapMax.isCapped, true);

  // Clock rollback protection: nowMs < lastRentCollectAt must yield 0 coins, never negative
  const rRollback = computePendingRent(1000, baseState, t0 - 3600_000);
  assert.equal(rRollback.pendingCoins, 0);
  assert.equal(rRollback.elapsedMinutes, 0);
  assert.equal(rRollback.isCapped, false);
});

test('collectCityRent supports 1x and 2x multiplier and resets lastRentCollectAt', () => {
  setupMockStorage();
  const t0 = 1_700_000_000_000;
  writeCityEconomy({
    coins: 100,
    lastRentCollectAt: t0,
    techLevels: createDefaultTechLevels()
  });

  // 10 minutes at 1000 pop (80/min) = 800 base, 2x = 1600
  const res = collectCityRent(1000, 2, t0 + 10 * 60_000);
  assert.equal(res.collected, 1600);
  assert.equal(res.totalCoins, 1700);
  assert.equal(res.state.lastRentCollectAt, t0 + 10 * 60_000);

  // Immediately checking pending rent at the same timestamp gives 0
  const after = computePendingRent(1000, readCityEconomy(t0 + 10 * 60_000), t0 + 10 * 60_000);
  assert.equal(after.pendingCoins, 0);
});

test('upgradeTech validates coin balance, deducts exact cost tier, and caps at Lv.5', () => {
  setupMockStorage();
  const t0 = 1_700_000_000_000;
  writeCityEconomy({
    coins: 100,
    lastRentCollectAt: t0,
    techLevels: createDefaultTechLevels()
  });

  // Insufficient funds (need 150)
  const fail = upgradeTech('cable_stabilizer', t0);
  assert.equal(fail.ok, false);
  assert.equal(fail.newLevel, 0);
  assert.equal(fail.cost, 150);
  assert.equal(fail.remainingCoins, 100);

  // Grant enough coins for all 5 levels: sum(150, 360, 750, 1450, 2600) = 5310
  const totalNeeded = TECH_UPGRADE_COSTS.reduce((a, b) => a + b, 0);
  grantCityCoins(totalNeeded, t0);

  for (let lv = 0; lv < TECH_MAX_LEVEL; lv++) {
    assert.equal(getTechUpgradeCost(lv), TECH_UPGRADE_COSTS[lv]);
    const up = upgradeTech('cable_stabilizer', t0);
    assert.equal(up.ok, true);
    assert.equal(up.newLevel, lv + 1);
    assert.equal(up.cost, TECH_UPGRADE_COSTS[lv]);
  }

  assert.equal(readCityEconomy(t0).coins, 100);
  assert.equal(getTechUpgradeCost(TECH_MAX_LEVEL), null);

  // Attempting 6th upgrade must fail safely without deducting coins
  const over = upgradeTech('cable_stabilizer', t0);
  assert.equal(over.ok, false);
  assert.equal(over.newLevel, TECH_MAX_LEVEL);
  assert.equal(over.remainingCoins, 100);
});

test('computeTechModifiers & computeRunSubsidy output exact bonuses', () => {
  const modsZero = computeTechModifiers(createDefaultTechLevels());
  assert.deepEqual(modsZero, {
    swayReduction: 0,
    perfectToleranceBonus: 0,
    rareBlueprintWeightBonus: 0
  });

  const modsMax = computeTechModifiers({
    cable_stabilizer: 5,
    laser_calibrator: 5,
    commerce_bureau: 5,
    blueprint_vault: 5
  });
  assert.ok(Math.abs(modsMax.swayReduction - 0.25) < 1e-6);
  assert.ok(Math.abs(modsMax.perfectToleranceBonus - 0.04) < 1e-6);
  assert.ok(Math.abs(modsMax.rareBlueprintWeightBonus - 0.6) < 1e-6);

  assert.equal(computeRunSubsidy(0, 0, false), 0);
  assert.equal(computeRunSubsidy(10, 4, false), 190); // 150 + 40
  assert.equal(computeRunSubsidy(10, 4, true), 250); // 150 + 40 + 60
});
