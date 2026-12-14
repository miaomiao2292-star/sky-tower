import test from 'node:test';
import assert from 'node:assert/strict';
import {
  BLUEPRINTS,
  computeBlueprintModifiers,
  drawBlueprintChoices,
  formatBlueprintBuildSummary,
  getEligibleBlueprints,
  shouldTriggerBlueprint
} from './blueprints.ts';

test('blueprint catalog defines 12 unique perks across common, rare, and legendary rarities', () => {
  assert.equal(BLUEPRINTS.length, 12);
  const ids = new Set(BLUEPRINTS.map((b) => b.id));
  assert.equal(ids.size, 12);
  assert.deepEqual(
    BLUEPRINTS.map((b) => b.name),
    [
      '学区房溢价',
      '连击复利',
      '狂热引擎',
      '摩天金矿',
      '强磁吸附',
      '子弹时间',
      '千斤顶压直',
      '气象控制塔',
      '应急护盾仓',
      '违章瘦身楼',
      '破釜沉舟',
      '地基加固'
    ]
  );
});

test('getEligibleBlueprints filters out capped stacks and requires >= 2 lives for burn_bridges', () => {
  // With 1 life, burn_bridges must NOT be offered
  const eligibleOneLife = getEligibleBlueprints({}, 1);
  assert.equal(eligibleOneLife.some((b) => b.id === 'burn_bridges'), false);
  assert.equal(eligibleOneLife.length, 11);

  // With 2 lives, all 12 are eligible
  const eligibleTwoLives = getEligibleBlueprints({}, 2);
  assert.equal(eligibleTwoLives.some((b) => b.id === 'burn_bridges'), true);
  assert.equal(eligibleTwoLives.length, 12);

  // Max-stacked perks are excluded, while unlimited instant perks remain eligible
  const capped = getEligibleBlueprints(
    {
      school_district: 3,
      fever_engine: 1,
      hydraulic_jack: 5,
      emergency_shield: 4
    },
    3
  );
  assert.equal(capped.some((b) => b.id === 'school_district'), false);
  assert.equal(capped.some((b) => b.id === 'fever_engine'), false);
  assert.equal(capped.some((b) => b.id === 'hydraulic_jack'), true);
  assert.equal(capped.some((b) => b.id === 'emergency_shield'), true);
});

test('drawBlueprintChoices returns 3 unique cards and respects reroll exclusion', () => {
  let seed = 0.17;
  const rng = () => {
    seed = (seed * 9301 + 49297) % 233280;
    return seed / 233280;
  };

  const first = drawBlueprintChoices({}, 3, 3, [], rng);
  assert.equal(first.length, 3);
  assert.equal(new Set(first.map((b) => b.id)).size, 3);

  const rerolled = drawBlueprintChoices(
    {},
    3,
    3,
    first.map((b) => b.id),
    rng
  );
  assert.equal(rerolled.length, 3);
  assert.equal(new Set(rerolled.map((b) => b.id)).size, 3);
  for (const item of rerolled) {
    assert.equal(
      first.some((f) => f.id === item.id),
      false,
      `Reroll should avoid duplicate card ${item.id}`
    );
  }
});

test('computeBlueprintModifiers accurately aggregates multi-stack attributes', () => {
  const mods = computeBlueprintModifiers({
    school_district: 2,
    combo_compound: 3,
    fever_engine: 1,
    sky_goldmine: 2,
    magnetic_snap: 2,
    bullet_time: 1,
    weather_tower: 1,
    slim_tower: 1,
    foundation_brace: 2
  });

  assert.ok(Math.abs(mods.basePopMult - 1.7) < 1e-6);
  assert.ok(Math.abs(mods.comboGrowthMult - 2.2) < 1e-6);
  assert.equal(mods.feverThreshold, 2);
  assert.ok(Math.abs(mods.goldminePer10FBonus - 0.5) < 1e-6);
  assert.ok(Math.abs(mods.perfectExtraRatio - 0.06) < 1e-6);
  assert.equal(mods.bulletTimeEnabled, true);
  assert.equal(mods.bulletTimeSpeedMult, 0.62);
  assert.equal(mods.windImmune, true);
  assert.equal(mods.blockWidthScale, 0.85);
  assert.equal(mods.slimPopMult, 2.2);
  assert.ok(Math.abs(mods.edgeExtraRatio - 0.08) < 1e-6);
  assert.ok(Math.abs(mods.normalInstabilityMult - 0.5) < 1e-6);

  const summary = formatBlueprintBuildSummary({
    school_district: 2,
    bullet_time: 1,
    slim_tower: 1
  });
  assert.equal(summary.totalPicks, 4);
  assert.ok(summary.line.includes('学区房溢价×2'));
  assert.ok(summary.line.includes('子弹时间'));
});

test('drawBlueprintChoices increases rare/legendary draw rate when blueprint_vault weight bonus is active', () => {
  const makePrng = (seed: number) => {
    let s = seed >>> 0;
    return () => {
      s = (s * 1664525 + 1013904223) >>> 0;
      return s / 0x100000000;
    };
  };

  let baseRareOrLeg = 0;
  let boostedRareOrLeg = 0;
  const trials = 400;
  const rngBase = makePrng(42);
  const rngBoost = makePrng(42);

  for (let i = 0; i < trials; i++) {
    const baseDraw = drawBlueprintChoices({}, 3, 3, [], rngBase, 0);
    const boostDraw = drawBlueprintChoices({}, 3, 3, [], rngBoost, 0.6);
    baseRareOrLeg += baseDraw.filter((b) => b.rarity !== 'common').length;
    boostedRareOrLeg += boostDraw.filter((b) => b.rarity !== 'common').length;
  }

  assert.ok(
    boostedRareOrLeg > baseRareOrLeg,
    `Expected boosted rare/legendary count (${boostedRareOrLeg}) > base (${baseRareOrLeg})`
  );
});

test('shouldTriggerBlueprint follows low-frequency milestone cadence: 10F, 20F, 35F, 50F, 65F, 80F...', () => {
  const triggered: number[] = [];
  for (let f = 0; f <= 95; f++) {
    if (shouldTriggerBlueprint(f)) triggered.push(f);
  }
  assert.deepEqual(triggered, [10, 20, 35, 50, 65, 80, 95]);

  // Explicit boundary checks
  assert.equal(shouldTriggerBlueprint(-10), false);
  assert.equal(shouldTriggerBlueprint(0), false);
  assert.equal(shouldTriggerBlueprint(5), false);
  assert.equal(shouldTriggerBlueprint(15), false);
  assert.equal(shouldTriggerBlueprint(25), false);
  assert.equal(shouldTriggerBlueprint(30), false);
  assert.equal(shouldTriggerBlueprint(10.5), false);
});
