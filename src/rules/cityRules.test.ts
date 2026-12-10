import test from 'node:test';
import assert from 'node:assert/strict';
import {
  canBuildTierAt,
  computeBuildingStars,
  computeToppingBonus,
  createEmptyCityBoard,
  demolishBuilding,
  getCityBuildingCount,
  getCityRank,
  getCityRankProgress,
  getCityThreeStarCount,
  getCityTotalPopulation,
  getHighestUnlockedTierAt,
  getTileSynergy,
  getTwinTowerLinks,
  placeBuilding
} from './cityRules.ts';

test('empty 5x5 city board allows only blue and lists missing requirements for higher tiers', () => {
  const board = createEmptyCityBoard();
  assert.equal(canBuildTierAt(board, 2, 2, 'blue').allowed, true);

  const red = canBuildTierAt(board, 2, 2, 'red');
  assert.equal(red.allowed, false);
  assert.deepEqual(red.missing, ['blue']);

  const green = canBuildTierAt(board, 2, 2, 'green');
  assert.equal(green.allowed, false);
  assert.deepEqual(green.missing, ['blue', 'red']);

  const yellow = canBuildTierAt(board, 2, 2, 'yellow');
  assert.equal(yellow.allowed, false);
  assert.deepEqual(yellow.missing, ['blue', 'red', 'green']);
});

test('orthogonal adjacency unlocks red, green, and yellow; diagonal alone does not unlock', () => {
  let board = createEmptyCityBoard();
  board = placeBuilding(board, 1, 1, 'blue', 320, 2);

  // Diagonal (2,2) does NOT unlock red
  assert.equal(canBuildTierAt(board, 2, 2, 'red').allowed, false);

  // Orthogonal (1,2) unlocks red
  assert.equal(canBuildTierAt(board, 1, 2, 'red').allowed, true);
  board = placeBuilding(board, 2, 2, 'blue', 410, 3);
  board = placeBuilding(board, 1, 2, 'red', 920, 4);

  // Cell (2,1) has orthogonal neighbors (1,1)=blue and (2,2)=blue -> still missing red
  assert.equal(canBuildTierAt(board, 2, 1, 'green').allowed, false);

  // Cell (2,3) has orthogonal (2,2)=blue and (1,3)=empty -> add red at (2,3)
  // Cell (1,3) has orthogonal (1,2)=red; place blue at (0,3) so (1,3) has blue + red!
  board = placeBuilding(board, 0, 3, 'blue', 250, 1);
  assert.equal(canBuildTierAt(board, 1, 3, 'green').allowed, true);

  board = placeBuilding(board, 1, 3, 'green', 1500, 5);
  // Now check (0,2): orthogonal neighbors are (0,3)=blue, (1,2)=red -> green is diagonal at (1,3), not orthogonal!
  assert.equal(canBuildTierAt(board, 0, 2, 'yellow').allowed, false);

  // Place green at (0,1), blue at (0,3), red at (1,2) -> (0,2) has blue + red + green orthogonally!
  board = placeBuilding(board, 0, 1, 'green', 1600, 5);
  assert.equal(canBuildTierAt(board, 0, 2, 'yellow').allowed, true);
});

test('placeBuilding, demolishBuilding, stars, total population, and building count', () => {
  let board = createEmptyCityBoard();
  board = placeBuilding(board, 0, 0, 'blue', 850, 4);
  board = placeBuilding(board, 0, 1, 'red', 1300, 3);

  assert.equal(computeBuildingStars('blue', 850), 3);
  assert.equal(computeBuildingStars('red', 1300), 2);
  assert.equal(computeBuildingStars('green', 100), 1);

  assert.equal(getCityTotalPopulation(board), 2150);
  assert.equal(getCityBuildingCount(board), 2);
  assert.equal(getCityThreeStarCount(board), 1);

  board = demolishBuilding(board, 0, 0);
  assert.equal(board.grid[0][0].building, null);
  assert.equal(getCityTotalPopulation(board), 1300);
  assert.equal(getCityBuildingCount(board), 1);
  assert.equal(getCityThreeStarCount(board), 0);
});

test('getCityRank and getCityRankProgress map 7-tier thresholds accurately', () => {
  assert.equal(getCityRank(0).title, '规划新区');
  assert.equal(getCityRank(2499).level, 1);
  assert.equal(getCityRank(2500).title, '活力小镇');
  assert.equal(getCityRank(8000).title, '现代新城');
  assert.equal(getCityRank(18000).title, '繁华都市');
  assert.equal(getCityRank(35000).title, '国际大都会');
  assert.equal(getCityRank(60000).title, '云端天空之城');
  assert.equal(getCityRank(100000).title, '传奇未来之都');
  assert.equal(getCityRank(150000).level, 7);

  const prog = getCityRankProgress(1250);
  assert.equal(prog.current.level, 1);
  assert.equal(prog.next?.level, 2);
  assert.equal(prog.ratio, 0.5);
  assert.equal(prog.remainingPop, 1250);

  const maxProg = getCityRankProgress(120000);
  assert.equal(maxProg.next, null);
  assert.equal(maxProg.ratio, 1);
});

test('computeToppingBonus scales with stars and getHighestUnlockedTierAt identifies golden lots', () => {
  assert.deepEqual(computeToppingBonus('blue', 100), { bonus: 100, stars: 1, multiplier: 1.0 });
  assert.deepEqual(computeToppingBonus('blue', 440), { bonus: 125, stars: 2, multiplier: 1.25 });
  assert.deepEqual(computeToppingBonus('blue', 750), { bonus: 150, stars: 3, multiplier: 1.5 });
  assert.deepEqual(computeToppingBonus('yellow', 6500), { bonus: 3000, stars: 3, multiplier: 1.5 });

  let board = createEmptyCityBoard();
  assert.equal(getHighestUnlockedTierAt(board, 2, 2), 'blue');
  board = placeBuilding(board, 1, 2, 'blue', 300, 1);
  assert.equal(getHighestUnlockedTierAt(board, 2, 2), 'red');
  board = placeBuilding(board, 2, 1, 'red', 700, 1);
  assert.equal(getHighestUnlockedTierAt(board, 2, 2), 'green');
  board = placeBuilding(board, 2, 3, 'green', 1500, 1);
  assert.equal(getHighestUnlockedTierAt(board, 2, 2), 'yellow');
  board = placeBuilding(board, 2, 2, 'yellow', 3000, 1);
  assert.equal(getHighestUnlockedTierAt(board, 2, 2), null);
});

test('city wonder synergies award +20% Twin Towers, +15% Eco Core, stack to +35%, and update total population', () => {
  let board = createEmptyCityBoard();

  // Single yellow landmark without synergies
  board = placeBuilding(board, 2, 2, 'yellow', 5000, 5);
  assert.equal(getTileSynergy(board, 2, 2).totalBonusPct, 0);
  assert.equal(getTwinTowerLinks(board).length, 0);
  assert.equal(getCityTotalPopulation(board), 5000);

  // Add second orthogonally adjacent yellow landmark -> both get +20% Twin Towers
  board = placeBuilding(board, 2, 3, 'yellow', 4000, 4);
  const synA = getTileSynergy(board, 2, 2);
  const synB = getTileSynergy(board, 2, 3);
  assert.equal(synA.hasTwinTowers, true);
  assert.equal(synA.twinBonusPct, 20);
  assert.equal(synA.effectivePopulation, 6000);
  assert.equal(synB.hasTwinTowers, true);
  assert.equal(synB.effectivePopulation, 4800);
  assert.equal(getTwinTowerLinks(board).length, 1);
  assert.equal(getCityTotalPopulation(board), 10800);

  // Add 1 green neighbor to (2,2) -> not yet Eco Core (needs >=2 greens)
  board = placeBuilding(board, 1, 2, 'green', 2000, 2);
  assert.equal(getTileSynergy(board, 2, 2).hasEcoCore, false);

  // Add 2nd green neighbor to (2,2) -> Eco Core (+15%) stacks with Twin Towers (+20%) => +35%
  board = placeBuilding(board, 3, 2, 'green', 2000, 2);
  const stacked = getTileSynergy(board, 2, 2);
  assert.equal(stacked.hasTwinTowers, true);
  assert.equal(stacked.hasEcoCore, true);
  assert.equal(stacked.totalBonusPct, 35);
  assert.equal(stacked.bonusPopulation, 1750);
  assert.equal(stacked.effectivePopulation, 6750);

  // Total city pop = 6750 (yellow A) + 4800 (yellow B) + 2000 (green 1) + 2000 (green 2) = 15550
  assert.equal(getCityTotalPopulation(board), 15550);

  // Diagonal yellow alone does NOT trigger Twin Towers
  let diagBoard = createEmptyCityBoard();
  diagBoard = placeBuilding(diagBoard, 0, 0, 'yellow', 5000, 3);
  diagBoard = placeBuilding(diagBoard, 1, 1, 'yellow', 5000, 3);
  assert.equal(getTileSynergy(diagBoard, 0, 0).hasTwinTowers, false);
  assert.equal(getTwinTowerLinks(diagBoard).length, 0);
  assert.equal(getCityTotalPopulation(diagBoard), 10000);
});
