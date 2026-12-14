import test from 'node:test';
import assert from 'node:assert/strict';
import {
  computeInspectionStatsFromBlocks,
  generateInspectionReport
} from './inspectionReport.ts';

test('generateInspectionReport covers all 6 distinct architectural grades & stamps', () => {
  // 1. C · 烂尾楼预警 (< 5F failure)
  const failLow = generateInspectionReport({
    floorsBuilt: 3,
    avgDriftRatio: 0.05,
    maxDriftRatio: 0.1,
    closeCallCount: 0,
    perfectCount: 1,
    maxCombo: 1,
    isVictory: false
  });
  assert.equal(failLow.grade, 'C');
  assert.equal(failLow.title, 'C · 烂尾楼预警');
  assert.equal(failLow.stampText, '停工整顿');

  // 2. SSS · 鲁班转世 (20F+ and super straight)
  const luban = generateInspectionReport({
    floorsBuilt: 26,
    avgDriftRatio: 0.03,
    maxDriftRatio: 0.12,
    closeCallCount: 0,
    perfectCount: 22,
    maxCombo: 12
  });
  assert.equal(luban.grade, 'SSS');
  assert.equal(luban.title, 'SSS · 鲁班转世');
  assert.equal(luban.stampText, '通天奇迹');

  // 3. S · 魔幻危楼奇迹 (15F+ and wild crookedness / close calls)
  const miracle = generateInspectionReport({
    floorsBuilt: 18,
    avgDriftRatio: 0.22,
    maxDriftRatio: 0.56,
    closeCallCount: 4,
    perfectCount: 2,
    maxCombo: 2
  });
  assert.equal(miracle.grade, 'S');
  assert.equal(miracle.title, 'S · 魔幻危楼奇迹');
  assert.equal(miracle.stampText, '神迹封顶');

  // 4. S+ · 连击建筑宗师 (high combo / high perfect rate)
  const comboMaster = generateInspectionReport({
    floorsBuilt: 12,
    avgDriftRatio: 0.09,
    maxDriftRatio: 0.2,
    closeCallCount: 0,
    perfectCount: 10,
    maxCombo: 9
  });
  assert.equal(comboMaster.grade, 'S+');
  assert.equal(comboMaster.title, 'S+ · 连击建筑宗师');
  assert.equal(comboMaster.stampText, '强迫症福音');

  // 5. B- · 比萨斜塔分塔 (crooked mid-height tower)
  const pisa = generateInspectionReport({
    floorsBuilt: 10,
    avgDriftRatio: 0.19,
    maxDriftRatio: 0.38,
    closeCallCount: 2,
    perfectCount: 1,
    maxCombo: 1
  });
  assert.equal(pisa.grade, 'B-');
  assert.equal(pisa.title, 'B- · 比萨斜塔分塔');
  assert.equal(pisa.stampText, '极度危楼');

  // 6. A+ · 精品样板房 (steady balanced build)
  const sampleHome = generateInspectionReport({
    floorsBuilt: 11,
    avgDriftRatio: 0.1,
    maxDriftRatio: 0.2,
    closeCallCount: 0,
    perfectCount: 5,
    maxCombo: 3
  });
  assert.equal(sampleHome.grade, 'A+');
  assert.equal(sampleHome.title, 'A+ · 精品样板房');
  assert.equal(sampleHome.stampText, '准予入住');
});

test('computeInspectionStatsFromBlocks accurately derives avgDriftRatio and maxDriftRatio', () => {
  const blocks = [
    { floorIndex: 0, relOffsetX: 0, width: 272 },
    { floorIndex: 1, relOffsetX: 27.2, width: 272 }, // step 10%, cum 10%
    { floorIndex: 2, relOffsetX: 81.6, width: 272 } // step 20%, cum 30%
  ];
  const stats = computeInspectionStatsFromBlocks(blocks, 0, 1, 0, false);
  assert.equal(stats.floorsBuilt, 2);
  assert.ok(Math.abs(stats.avgDriftRatio - 0.15) < 1e-6);
  assert.ok(Math.abs(stats.maxDriftRatio - 0.3) < 1e-6);
  assert.equal(stats.closeCallCount, 1);
});
