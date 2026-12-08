import assert from 'node:assert/strict';
import test from 'node:test';
import { BLOCK_HEIGHT, BLOCK_WIDTH } from '../config/constants.ts';
import {
  analyzeTowerStraightness,
  type PosterBlockSnapshot
} from './towerPoster.ts';

function makeBlock(floorIndex: number, relOffsetX: number): PosterBlockSnapshot {
  return {
    floorIndex,
    relOffsetX,
    width: BLOCK_WIDTH,
    height: floorIndex === 0 ? 152 : BLOCK_HEIGHT,
    themeIndex: floorIndex % 5,
    isGold: false,
    isRoof: false,
    isSkyLobby: floorIndex > 0 && floorIndex % 5 === 0,
    isBonus: false
  };
}

test('analyzeTowerStraightness awards 97-100% and laser verdict for dead-straight towers', () => {
  const blocks: PosterBlockSnapshot[] = [makeBlock(0, 0)];
  for (let i = 1; i <= 15; i++) {
    blocks.push(makeBlock(i, (i % 2 === 0 ? 1 : -1) * 1.5));
  }
  const res = analyzeTowerStraightness(blocks);
  assert.equal(res.floorsBuilt, 15);
  assert.ok(res.straightnessScore >= 97, `expected >= 97, got ${res.straightnessScore}`);
  assert.equal(res.verdictTag, '强迫症天花板');
  assert.ok(res.shareTitle.includes(`${res.straightnessScore}%`));
});

test('analyzeTowerStraightness detects leaning Pisa towers vs zig-zag pretzel towers', () => {
  const leaning: PosterBlockSnapshot[] = [makeBlock(0, 0)];
  for (let i = 1; i <= 12; i++) {
    leaning.push(makeBlock(i, i * 18));
  }
  const leanRes = analyzeTowerStraightness(leaning);
  assert.ok(leanRes.straightnessScore < 80, `expected < 80, got ${leanRes.straightnessScore}`);
  assert.equal(leanRes.maxDriftFloorIndex, 12);
  assert.equal(leanRes.maxDriftPx, 216);
  assert.equal(leanRes.reversals, 0);

  const zigzag: PosterBlockSnapshot[] = [makeBlock(0, 0)];
  const offsets = [0, 85, -75, 95, -90, 110, -105, 80, -85, 70];
  for (let i = 1; i < offsets.length; i++) {
    zigzag.push(makeBlock(i, offsets[i]));
  }
  const zigRes = analyzeTowerStraightness(zigzag);
  assert.ok(zigRes.straightnessScore < 52, `expected < 52, got ${zigRes.straightnessScore}`);
  assert.ok(zigRes.reversals >= 3, `expected >= 3 reversals, got ${zigRes.reversals}`);
  assert.equal(zigRes.verdictTag, '抽象派麻花大楼');
  assert.ok(zigRes.shareTitle.includes('没塌'));
});
