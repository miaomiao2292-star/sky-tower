import test from 'node:test';
import assert from 'node:assert/strict';
import {
  BASE_X,
  BLOCK_HEIGHT,
  BLOCK_WIDTH,
  GOLDEN_CRIT_POP_MULT,
  GOLDEN_CRIT_WIDTH_SCALE,
  MAX_SWING_AMP,
  MAX_SWING_OMEGA,
  MIN_INSTABILITY,
  MIN_NORMAL_MAX_RATIO,
  NORMAL_MAX_RATIO,
  PERFECT_SHIELD_COMBO,
  PERFECT_TOLERANCE,
  RELOAD_DELAY,
  RELOAD_DELAY_COMBO,
  RELOAD_DELAY_FEVER
} from '../config/constants.ts';
import { shouldTriggerBlueprint } from '../data/blueprints.ts';
import {
  activateLaser,
  activateStabilizer,
  applyBlueprintToSim,
  computeReloadDelay,
  createSimState,
  declineRevive,
  getAltitudeBaseInstability,
  getBlockWorldRotation,
  getBlockWorldX,
  getCraneGeometry,
  getCraneParams,
  getEffectiveCarriedWidth,
  getEffectiveInstability,
  getEffectiveNormalMaxRatio,
  getSwayWeight,
  getTopSurfaceY,
  isCraneInPerfectZone,
  refillLaserFromAd,
  refillStabilizerFromAd,
  releaseBlock,
  reviveFromAd,
  stepSim
} from './towerSim.ts';

test('pendulum difficulty increases smoothly and respects upper bounds', () => {
  const low = getCraneParams(0);
  const mid = getCraneParams(15);
  const high = getCraneParams(500);

  assert.ok(mid.omega > low.omega);
  assert.ok(mid.amp > low.amp);
  assert.equal(high.omega, MAX_SWING_OMEGA);
  assert.equal(high.amp, MAX_SWING_AMP);

  const state = createSimState();
  const c0 = getCraneGeometry(state);
  stepSim(state, 0.05);
  const c1 = getCraneGeometry(state);
  assert.notEqual(c1.hookX, c0.hookX);
});

test('tower sway is zero on floor 0 and 1 and grows monotonically from floor 2+', () => {
  assert.equal(getSwayWeight(0), 0);
  assert.equal(getSwayWeight(1), 0);
  assert.ok(getSwayWeight(2) > 0);
  assert.ok(getSwayWeight(5) > getSwayWeight(2));
  assert.ok(getSwayWeight(20) > getSwayWeight(5));
  assert.ok(getSwayWeight(100) <= 1);
});

test('perfect placement snaps aligned, increments combo & population, and lowers instability', () => {
  const state = createSimState();
  state.instability = 0.5;
  state.swingPhase = 0; // centered crane

  const releaseEvents = releaseBlock(state);
  assert.equal(releaseEvents[0]?.type, 'release');
  assert.equal(state.phase, 'falling');
  assert.ok(state.falling);

  // Align falling block within PERFECT_TOLERANCE of live top block
  const topX = getBlockWorldX(state, 0);
  state.falling.x = topX + PERFECT_TOLERANCE - 1;

  let landed = null;
  for (let i = 0; i < 60; i++) {
    const events = stepSim(state, 0.016);
    const hit = events.find((e) => e.type === 'land_perfect');
    if (hit) {
      landed = hit;
      break;
    }
  }

  assert.ok(landed && landed.type === 'land_perfect');
  assert.equal(state.floorsBuilt, 1);
  assert.equal(state.combo, 1);
  assert.equal(state.population, 25);
  assert.ok(state.instability < 0.5);
  assert.ok(state.instability >= MIN_INSTABILITY);
  assert.equal(state.blocks[1].relOffsetX, state.blocks[0].relOffsetX);
});

test('normal placement preserves offset, increases instability, and resets combo', () => {
  const state = createSimState();
  state.combo = 4;
  const startInstability = state.instability;

  releaseBlock(state);
  assert.ok(state.falling);
  const dx = 64;
  state.falling.x = getBlockWorldX(state, 0) + dx;

  let landed = null;
  for (let i = 0; i < 60; i++) {
    const events = stepSim(state, 0.016);
    const hit = events.find((e) => e.type === 'land_normal');
    if (hit) {
      landed = hit;
      break;
    }
  }

  assert.ok(landed && landed.type === 'land_normal');
  assert.equal(state.floorsBuilt, 1);
  assert.equal(state.combo, 0);
  assert.ok(state.instability > startInstability);
  assert.equal(state.blocks[1].relOffsetX, dx);
});

test('miss placement tumbles block, reduces lives, and triggers revive_offer then gameover at 0 lives', () => {
  const state = createSimState();
  state.lives = 1;
  state.combo = 3;

  releaseBlock(state);
  assert.ok(state.falling);
  state.falling.x = getBlockWorldX(state, 0) + BLOCK_WIDTH * (NORMAL_MAX_RATIO + 0.25);

  let missed = false;
  let reviveOffered = false;
  for (let i = 0; i < 120; i++) {
    const events = stepSim(state, 0.02);
    if (events.some((e) => e.type === 'miss')) missed = true;
    if (events.some((e) => e.type === 'revive_offer')) {
      reviveOffered = true;
      break;
    }
  }

  assert.ok(missed);
  assert.ok(reviveOffered);
  assert.equal(state.lives, 0);
  assert.equal(state.combo, 0);
  assert.equal(state.phase, 'revive_prompt');

  const declineEvents = declineRevive(state);
  assert.equal(declineEvents[0]?.type, 'gameover');
  assert.equal(state.phase, 'gameover');
});

test('placement accuracy evaluates against live swayed top block position', () => {
  const state = createSimState();
  // Add floor 1 and floor 2 so floor 2 actively sways
  const y0 = getTopSurfaceY(state);
  state.blocks.push({
    floorIndex: 1,
    relOffsetX: 0,
    y: y0 - BLOCK_HEIGHT / 2,
    width: BLOCK_WIDTH,
    height: BLOCK_HEIGHT,
    themeIndex: 1,
    isGold: false,
    isRoof: false,
    isSkyLobby: false,
    isBonus: false
  });
  const y1 = getTopSurfaceY(state);
  state.blocks.push({
    floorIndex: 2,
    relOffsetX: 0,
    y: y1 - BLOCK_HEIGHT / 2,
    width: BLOCK_WIDTH,
    height: BLOCK_HEIGHT,
    themeIndex: 2,
    isGold: false,
    isRoof: false,
    isSkyLobby: false,
    isBonus: false
  });
  state.floorsBuilt = 2;
  state.instability = 0.85;
  state.swayPhase = Math.PI / 2; // maximum rightward sway

  const swayedTopX = getBlockWorldX(state, 2);
  assert.ok(swayedTopX > BASE_X + 10, 'Expected floor 2 to be swayed right of center');

  releaseBlock(state);
  assert.ok(state.falling);
  // Place directly at the swayed top X right before impact
  state.falling.x = swayedTopX;
  state.falling.y = getTopSurfaceY(state) - BLOCK_HEIGHT / 2 - 2;
  state.falling.vy = 400;

  const events = stepSim(state, 0.016);
  const perfect = events.find((e) => e.type === 'land_perfect');
  assert.ok(perfect, 'Matching live swayed top position should register PERFECT');
});

test('PERFECT tolerance is tuned to 7.5%-9% of block width for crisp skill expression', () => {
  const ratio = PERFECT_TOLERANCE / BLOCK_WIDTH;
  assert.ok(ratio >= 0.075 && ratio <= 0.09, `Expected ratio 7.5%-9%, got ${ratio}`);

  // 20px offset (~7.35% of 272px width) should register PERFECT
  const statePass = createSimState();
  releaseBlock(statePass);
  assert.ok(statePass.falling);
  statePass.falling.x = getBlockWorldX(statePass, 0) + 20;

  let perfectHit = null;
  for (let i = 0; i < 60; i++) {
    const events = stepSim(statePass, 0.016);
    const hit = events.find((e) => e.type === 'land_perfect');
    if (hit) {
      perfectHit = hit;
      break;
    }
  }
  assert.ok(perfectHit, '20px offset (~7.4% of block width) should register PERFECT');

  // 28px offset (~10.3% of 272px width) should now register NORMAL instead of PERFECT
  const stateNormal = createSimState();
  releaseBlock(stateNormal);
  assert.ok(stateNormal.falling);
  stateNormal.falling.x = getBlockWorldX(stateNormal, 0) + 28;

  let normalHit = null;
  for (let i = 0; i < 60; i++) {
    const events = stepSim(stateNormal, 0.016);
    const hit = events.find((e) => e.type === 'land_normal');
    if (hit) {
      normalHit = hit;
      break;
    }
  }
  assert.ok(normalHit, '28px offset (~10.3% of block width) should register NORMAL');
});

test('3 consecutive PERFECT landings activate FEVER mode with x2 population, gold blocks, and exit on normal', () => {
  const state = createSimState();
  state.instability = 0.8;

  const landPerfectOnce = () => {
    state.phase = 'swinging';
    releaseBlock(state);
    assert.ok(state.falling);
    const topIdx = state.blocks.length - 1;
    state.falling.x = getBlockWorldX(state, topIdx);
    state.falling.y = getTopSurfaceY(state) - BLOCK_HEIGHT / 2 - 2;
    state.falling.vy = 500;
    return stepSim(state, 0.016).find((e) => e.type === 'land_perfect');
  };

  const p1 = landPerfectOnce();
  assert.ok(p1 && p1.type === 'land_perfect');
  assert.equal(p1.isFever, false);

  const p2 = landPerfectOnce();
  assert.ok(p2 && p2.type === 'land_perfect');
  assert.equal(p2.isFever, false);

  const preFeverInstability = state.instability;
  const p3 = landPerfectOnce();
  assert.ok(p3 && p3.type === 'land_perfect');
  assert.equal(p3.feverActivated, true);
  assert.equal(p3.isFever, true);
  assert.equal(p3.residentsDelta, (25 + 20) * 2); // 90 doubled!
  assert.equal(state.isFever, true);
  assert.equal(state.carriedIsGold, true);
  assert.equal(state.blocks[3].isGold, true);
  assert.ok(state.instability < preFeverInstability * 0.6);

  // Normal landing exits FEVER
  state.phase = 'swinging';
  releaseBlock(state);
  assert.ok(state.falling);
  state.falling.x = getBlockWorldX(state, state.blocks.length - 1) + 64;
  state.falling.y = getTopSurfaceY(state) - BLOCK_HEIGHT / 2 - 2;
  state.falling.vy = 500;
  const normalEv = stepSim(state, 0.016).find((e) => e.type === 'land_normal');
  assert.ok(normalEv && normalEv.type === 'land_normal');
  assert.equal(normalEv.feverEnded, true);
  assert.equal(normalEv.isCloseCall, false);
  assert.equal(state.isFever, false);
  assert.equal(state.carriedIsGold, false);
});

test('tightened overhang tolerance triggers CLOSE CALL at 36%, rejects 43% as MISS, and shrinks to 33% at high altitude', () => {
  const stateClose = createSimState();
  releaseBlock(stateClose);
  assert.ok(stateClose.falling);
  // 36% of 272px (~98px) is inside [31%, 42%] -> CLOSE CALL
  stateClose.falling.x = getBlockWorldX(stateClose, 0) + Math.round(BLOCK_WIDTH * 0.36);
  stateClose.falling.y = getTopSurfaceY(stateClose) - BLOCK_HEIGHT / 2 - 2;
  stateClose.falling.vy = 500;

  const ev = stepSim(stateClose, 0.016).find((e) => e.type === 'land_normal');
  assert.ok(ev && ev.type === 'land_normal');
  assert.equal(ev.isCloseCall, true);

  // 43% offset now exceeds tightened 42% base cap -> MISS!
  const stateMiss = createSimState();
  releaseBlock(stateMiss);
  assert.ok(stateMiss.falling);
  stateMiss.falling.x = getBlockWorldX(stateMiss, 0) + Math.round(BLOCK_WIDTH * 0.43);
  stateMiss.falling.y = getTopSurfaceY(stateMiss) - BLOCK_HEIGHT / 2 - 2;
  stateMiss.falling.vy = 500;
  const missEv = stepSim(stateMiss, 0.016).find((e) => e.type === 'miss');
  assert.ok(missEv, '43% overhang must register MISS under tightened V2.2 tolerance');

  // At 36F+, edge overhang tolerance tightens all the way down to MIN_NORMAL_MAX_RATIO (0.33)
  const highState = createSimState();
  highState.floorsBuilt = 36;
  assert.equal(getEffectiveNormalMaxRatio(highState), MIN_NORMAL_MAX_RATIO);
});

test('city mode loads exclusive roof on final floor, adds topping bonus, and emits victory', () => {
  const state = createSimState({ mode: 'city', targetFloors: 2, buildingTier: 'blue' });
  assert.equal(state.carriedIsRoof, false);

  // Land floor 1 of 2
  releaseBlock(state);
  assert.ok(state.falling);
  state.falling.x = getBlockWorldX(state, 0);
  state.falling.y = getTopSurfaceY(state) - BLOCK_HEIGHT / 2 - 2;
  state.falling.vy = 500;
  const land1 = stepSim(state, 0.016).find((e) => e.type === 'land_perfect');
  assert.ok(land1 && land1.type === 'land_perfect');
  assert.equal(land1.isRoof, false);
  assert.equal(state.carriedIsRoof, true);

  // Miss on the roof floor with lives remaining -> carriedIsRoof stays true for retry
  state.phase = 'swinging';
  releaseBlock(state);
  assert.ok(state.falling);
  state.falling.x = getBlockWorldX(state, 1) + BLOCK_WIDTH * 0.8;
  state.falling.y = getTopSurfaceY(state) - BLOCK_HEIGHT / 2 - 2;
  state.falling.vy = 500;
  const missEv = stepSim(state, 0.016).find((e) => e.type === 'miss');
  assert.ok(missEv);
  assert.equal(state.lives, 2);
  assert.equal(state.carriedIsRoof, true);

  // Land roof floor 2 of 2
  state.phase = 'swinging';
  releaseBlock(state);
  assert.ok(state.falling);
  state.falling.x = getBlockWorldX(state, 1);
  state.falling.y = getTopSurfaceY(state) - BLOCK_HEIGHT / 2 - 2;
  state.falling.vy = 500;
  const land2 = stepSim(state, 0.016).find((e) => e.type === 'land_perfect');
  assert.ok(land2 && land2.type === 'land_perfect');
  assert.equal(land2.isRoof, true);
  assert.ok(land2.residentsDelta >= 25 + 100); // includes updated blue toppingBonus (100+)
  assert.equal(state.phase, 'victory_delay');

  let victory = null;
  for (let i = 0; i < 60; i++) {
    const evs = stepSim(state, 0.02);
    const v = evs.find((e) => e.type === 'victory');
    if (v) {
      victory = v;
      break;
    }
  }
  assert.ok(victory && victory.type === 'victory');
  assert.equal(victory.floorsBuilt, 2);
  assert.equal(victory.targetFloors, 2);
  assert.equal(state.phase, 'victory');
});

test('stabilizer zeroes tower sway for 3 drops and ad refill works once', () => {
  const state = createSimState();
  const y0 = getTopSurfaceY(state);
  state.blocks.push(
    {
      floorIndex: 1,
      relOffsetX: 0,
      y: y0 - BLOCK_HEIGHT / 2,
      width: BLOCK_WIDTH,
      height: BLOCK_HEIGHT,
      themeIndex: 1,
      isGold: false,
      isRoof: false,
      isSkyLobby: false,
      isBonus: false
    },
    {
      floorIndex: 2,
      relOffsetX: 0,
      y: y0 - BLOCK_HEIGHT * 1.5,
      width: BLOCK_WIDTH,
      height: BLOCK_HEIGHT,
      themeIndex: 2,
      isGold: false,
      isRoof: false,
      isSkyLobby: false,
      isBonus: false
    }
  );
  state.floorsBuilt = 2;
  state.instability = 0.9;
  state.swayPhase = Math.PI / 2;

  assert.ok(getBlockWorldX(state, 2) > BASE_X + 10);
  assert.equal(activateStabilizer(state), true);
  assert.equal(state.stabilizeCharges, 0);
  assert.equal(state.stabilizeDropsLeft, 3);
  assert.equal(state.instability, 0);
  assert.equal(getBlockWorldX(state, 2), BASE_X);
  assert.equal(getBlockWorldRotation(state, 2), 0);

  // Consumes 1 drop per placement and keeps instability 0
  for (let d = 0; d < 3; d++) {
    state.phase = 'swinging';
    releaseBlock(state);
    assert.ok(state.falling);
    state.falling.x = getBlockWorldX(state, state.blocks.length - 1) + 45;
    state.falling.y = getTopSurfaceY(state) - BLOCK_HEIGHT / 2 - 2;
    state.falling.vy = 500;
    stepSim(state, 0.016);
    assert.equal(state.stabilizeDropsLeft, 2 - d);
    assert.equal(state.instability, 0);
  }

  assert.equal(refillStabilizerFromAd(state), true);
  assert.equal(state.stabilizeCharges, 2);
  assert.equal(refillStabilizerFromAd(state), false);
});

test('laser guide lasts 3 drops, detects PERFECT zone, and ad refill grants +2 charges when empty', () => {
  const state = createSimState();
  state.swingPhase = 0; // centered
  assert.equal(activateLaser(state), true);
  assert.equal(state.laserDropsLeft, 3);
  assert.equal(isCraneInPerfectZone(state).inPerfect, true);

  state.swingPhase = Math.PI / 2; // swung away
  assert.equal(isCraneInPerfectZone(state).inPerfect, false);

  for (let d = 0; d < 3; d++) {
    state.phase = 'swinging';
    releaseBlock(state);
    assert.ok(state.falling);
    state.falling.x = getBlockWorldX(state, state.blocks.length - 1);
    state.falling.y = getTopSurfaceY(state) - BLOCK_HEIGHT / 2 - 2;
    state.falling.vy = 500;
    stepSim(state, 0.016);
  }
  assert.equal(state.laserDropsLeft, 0);
  assert.equal(refillLaserFromAd(state), true);
  assert.equal(state.laserCharges, 2);
  assert.equal(refillLaserFromAd(state), false);
});

test('reviveFromAd restores 1 life with 1s buffer and second 0-life triggers gameover directly', () => {
  const state = createSimState({ mode: 'city', targetFloors: 5, buildingTier: 'blue' });
  state.lives = 1;

  releaseBlock(state);
  assert.ok(state.falling);
  state.falling.x = getBlockWorldX(state, 0) + BLOCK_WIDTH * 0.8;
  for (let i = 0; i < 100; i++) {
    if (stepSim(state, 0.02).some((e) => e.type === 'revive_offer')) break;
  }
  assert.equal(state.phase, 'revive_prompt');

  assert.equal(reviveFromAd(state), true);
  assert.equal(state.lives, 1);
  assert.equal(state.instability, 0);
  assert.equal(state.stabilizeDropsLeft, 3);
  assert.equal(state.hasShield, true);
  assert.equal(state.reviveUsed, true);
  assert.equal(state.phase, 'reloading');
  assert.equal(state.phaseTimer, 1.0);

  // Advance past 1.0s buffer -> swinging
  for (let i = 0; i < 60; i++) {
    stepSim(state, 0.02);
  }
  assert.equal(state.phase, 'swinging');

  // After revive shield is spent, second 0-life failure goes straight to gameover without another revive_offer
  state.hasShield = false;
  releaseBlock(state);
  assert.ok(state.falling);
  state.falling.x = getBlockWorldX(state, 0) + BLOCK_WIDTH * 0.8;
  let sawGameover = false;
  let sawSecondRevive = false;
  for (let i = 0; i < 120; i++) {
    const evs = stepSim(state, 0.02);
    if (evs.some((e) => e.type === 'revive_offer')) sawSecondRevive = true;
    if (evs.some((e) => e.type === 'gameover')) {
      sawGameover = true;
      break;
    }
  }
  assert.equal(sawSecondRevive, false);
  assert.equal(sawGameover, true);
  assert.equal(state.phase, 'gameover');
});

test('every 5th floor marks sky lobby and 8th floor bonus heals 1 heart + doubles residents on PERFECT', () => {
  const state = createSimState();
  state.lives = 2;

  for (let floor = 1; floor <= 8; floor++) {
    state.phase = 'swinging';
    releaseBlock(state);
    assert.ok(state.falling);
    state.falling.x = getBlockWorldX(state, state.blocks.length - 1);
    state.falling.y = getTopSurfaceY(state) - BLOCK_HEIGHT / 2 - 2;
    state.falling.vy = 500;
    const ev = stepSim(state, 0.016).find((e) => e.type === 'land_perfect');
    assert.ok(ev && ev.type === 'land_perfect');

    if (floor === 5) {
      assert.equal(state.blocks[5].isSkyLobby, true);
      assert.equal(state.blocks[5].isBonus, false);
    }
    if (floor === 8) {
      assert.equal(ev.isBonus, true);
      assert.equal(ev.healedLife, true);
      assert.equal(state.lives, 3);
      assert.ok(state.nextBonusFloor >= 16);
    }
  }
});

test('crosswind starts early at 8F (light) and surges at 15F+ (strong), drifting 12%-18%, cleared by stabilizer', () => {
  const state = createSimState();
  for (let i = 1; i <= 8; i++) {
    state.phase = 'swinging';
    releaseBlock(state);
    assert.ok(state.falling);
    state.falling.x = getBlockWorldX(state, state.blocks.length - 1);
    state.falling.y = getTopSurfaceY(state) - BLOCK_HEIGHT / 2 - 2;
    state.falling.vy = 500;
    stepSim(state, 0.016);
  }
  assert.notEqual(state.windDirection, 0, 'Expected early gust wind at 8F');
  assert.equal(state.windStrength, 'light');

  // Climb to 15F where strong gusts surge
  for (let i = 9; i <= 15; i++) {
    state.phase = 'swinging';
    releaseBlock(state);
    assert.ok(state.falling);
    state.falling.x = getBlockWorldX(state, state.blocks.length - 1);
    state.falling.y = getTopSurfaceY(state) - BLOCK_HEIGHT / 2 - 2;
    state.falling.vy = 500;
    stepSim(state, 0.016);
  }

  assert.notEqual(state.windDirection, 0);
  assert.equal(state.windStrength, 'strong');
  assert.equal(state.windDropsLeft, 2);

  // Let camera track up to top of floor 15 as in real gameplay
  for (let i = 0; i < 60; i++) {
    stepSim(state, 0.05);
  }
  state.phase = 'swinging';
  state.swingPhase = 0;
  const startX = getCraneGeometry(state).blockX;
  releaseBlock(state);
  assert.ok(state.falling);

  // Step full freefall and track pure horizontal crosswind drift on the falling block
  let lastFallingX = state.falling.x;
  for (let i = 0; i < 100; i++) {
    if (!state.falling) break;
    lastFallingX = state.falling.x;
    stepSim(state, 0.016);
  }
  assert.equal(state.falling, null);
  const driftRatio = Math.abs(lastFallingX - startX) / BLOCK_WIDTH;
  assert.ok(
    driftRatio >= 0.12 && driftRatio <= 0.18,
    `Expected strong wind drift in 12%-18%, got ${(driftRatio * 100).toFixed(1)}%`
  );

  // Stabilizer clears active wind immediately
  state.phase = 'swinging';
  assert.equal(activateStabilizer(state), true);
  assert.equal(state.windDirection, 0);
  assert.equal(state.windDropsLeft, 0);
});

test('7 consecutive PERFECT landings grant 1 non-stacking Energy Shield that absorbs 1 MISS and halves instability', () => {
  assert.equal(PERFECT_SHIELD_COMBO, 7);
  const state = createSimState();
  state.lives = 2;
  state.instability = 0.72;

  const landPerfect = () => {
    state.phase = 'swinging';
    releaseBlock(state);
    assert.ok(state.falling);
    state.falling.x = getBlockWorldX(state, state.blocks.length - 1);
    state.falling.y = getTopSurfaceY(state) - BLOCK_HEIGHT / 2 - 2;
    state.falling.vy = 500;
    const ev = stepSim(state, 0.016).find((e) => e.type === 'land_perfect');
    assert.ok(ev && ev.type === 'land_perfect');
    return ev;
  };

  for (let i = 1; i <= 6; i++) {
    const ev = landPerfect();
    assert.equal(ev.shieldGained, false);
    assert.equal(state.hasShield, false);
  }

  // 7th consecutive PERFECT grants Energy Shield
  const p7 = landPerfect();
  assert.equal(p7.combo, 7);
  assert.equal(p7.shieldGained, true);
  assert.equal(state.hasShield, true);

  // 8th consecutive PERFECT does not grant a second shield stack (also heals bonus floor)
  const p8 = landPerfect();
  assert.equal(p8.combo, 8);
  assert.equal(p8.shieldGained, false);
  assert.equal(state.hasShield, true);

  // Introduce tower sway instability, set lives=2, then trigger a MISS -> shield halves instability!
  state.lives = 2;
  state.instability = 0.68;
  state.phase = 'swinging';
  releaseBlock(state);
  assert.ok(state.falling);
  state.falling.x = getBlockWorldX(state, state.blocks.length - 1) + BLOCK_WIDTH * 1.4;
  state.falling.y = getTopSurfaceY(state) - BLOCK_HEIGHT / 2 - 2;
  state.falling.vy = 500;

  const missEvents = stepSim(state, 0.016);
  const shieldedMiss = missEvents.find((e) => e.type === 'miss');
  assert.ok(shieldedMiss && shieldedMiss.type === 'miss');
  assert.equal(shieldedMiss.shieldBroken, true);
  assert.equal(shieldedMiss.livesRemaining, 2);
  assert.equal(state.lives, 2);
  assert.equal(state.hasShield, false);
  assert.ok(
    Math.abs(state.instability - 0.34) < 1e-6,
    `Expected shield break to halve instability to 0.34, got ${state.instability}`
  );
  assert.equal(state.phase, 'reloading');

  // Subsequent MISS without shield deducts 1 life normally
  state.phase = 'swinging';
  releaseBlock(state);
  assert.ok(state.falling);
  state.falling.x = getBlockWorldX(state, state.blocks.length - 1) + BLOCK_WIDTH * 1.4;
  state.falling.y = getTopSurfaceY(state) - BLOCK_HEIGHT / 2 - 2;
  state.falling.vy = 500;

  const normalMiss = stepSim(state, 0.016).find((e) => e.type === 'miss');
  assert.ok(normalMiss && normalMiss.type === 'miss');
  assert.equal(normalMiss.shieldBroken, false);
  assert.equal(normalMiss.livesRemaining, 1);
  assert.equal(state.lives, 1);
});

test('bullet_time blueprint slows swing angular velocity to 0.62x in center alignment zone', () => {
  const normal = createSimState({ mode: 'quick' });
  const slowed = createSimState({ mode: 'quick' });
  applyBlueprintToSim(slowed, 'bullet_time');

  // Centered over lobby (offset = 0 <= 22% width) -> slowed by 0.62x
  normal.swingPhase = 0;
  slowed.swingPhase = 0;
  stepSim(normal, 0.02);
  stepSim(slowed, 0.02);
  assert.equal(slowed.bulletTimeActive, true);
  assert.ok(Math.abs(slowed.swingPhase / normal.swingPhase - 0.62) < 1e-6);

  // Far out at pendulum peak (offset >> 22% width) -> full normal speed
  normal.swingPhase = Math.PI / 2;
  slowed.swingPhase = Math.PI / 2;
  const beforeNormal = normal.swingPhase;
  const beforeSlowed = slowed.swingPhase;
  stepSim(normal, 0.02);
  stepSim(slowed, 0.02);
  assert.equal(slowed.bulletTimeActive, false);
  assert.ok(Math.abs((slowed.swingPhase - beforeSlowed) - (normal.swingPhase - beforeNormal)) < 1e-6);
});

test('slim_tower narrows new block width by 15% and multiplies population by 2.2x', () => {
  const state = createSimState({ mode: 'quick' });
  const res = applyBlueprintToSim(state, 'slim_tower');
  assert.equal(res.widthChanged, true);
  assert.equal(state.carriedWidth, Math.round(BLOCK_WIDTH * 0.85));

  releaseBlock(state);
  assert.ok(state.falling);
  assert.equal(state.falling.width, Math.round(BLOCK_WIDTH * 0.85));
  state.falling.x = getBlockWorldX(state, 0);
  state.falling.y = getTopSurfaceY(state) - BLOCK_HEIGHT / 2 - 2;
  state.falling.vy = 500;
  const ev = stepSim(state, 0.016).find((e) => e.type === 'land_perfect');
  assert.ok(ev && ev.type === 'land_perfect');
  assert.equal(state.blocks[1].width, Math.round(BLOCK_WIDTH * 0.85));
  assert.equal(ev.residentsDelta, Math.round(25 * 2.2)); // 55
});

test('fever_engine activates FEVER on 2nd PERFECT and hydraulic_jack straightens top 3 blocks', () => {
  const state = createSimState({ mode: 'quick' });
  applyBlueprintToSim(state, 'fever_engine');

  const landOffset = (dx: number) => {
    state.phase = 'swinging';
    releaseBlock(state);
    assert.ok(state.falling);
    state.falling.x = getBlockWorldX(state, state.blocks.length - 1) + dx;
    state.falling.y = getTopSurfaceY(state) - BLOCK_HEIGHT / 2 - 2;
    state.falling.vy = 500;
    return stepSim(state, 0.016);
  };

  // 2 consecutive PERFECTs activate FEVER immediately
  landOffset(0);
  assert.equal(state.isFever, false);
  const ev2 = landOffset(0).find((e) => e.type === 'land_perfect');
  assert.ok(ev2 && ev2.type === 'land_perfect');
  assert.equal(ev2.feverActivated, true);
  assert.equal(state.isFever, true);

  // Build 3 crooked normal floors, then fire hydraulic_jack
  landOffset(60);
  landOffset(50);
  landOffset(-40);
  assert.ok(state.instability > 0);
  const anchorOffset = state.blocks[2].relOffsetX;
  const jackRes = applyBlueprintToSim(state, 'hydraulic_jack');
  assert.deepEqual(jackRes.straightenedFloors, [3, 4, 5]);
  assert.equal(state.instability, 0);
  assert.equal(state.blocks[3].relOffsetX, anchorOffset);
  assert.equal(state.blocks[4].relOffsetX, anchorOffset);
  assert.equal(state.blocks[5].relOffsetX, anchorOffset);

  // emergency_shield grants shield first, then stabilizer charge if shield already held
  const s1 = applyBlueprintToSim(state, 'emergency_shield');
  assert.equal(s1.grantedShield, true);
  assert.equal(state.hasShield, true);
  const chargesBefore = state.stabilizeCharges;
  const s2 = applyBlueprintToSim(state, 'emergency_shield');
  assert.equal(s2.grantedStabilize, true);
  assert.equal(state.stabilizeCharges, chargesBefore + 1);

  // burn_bridges sacrifices 1 heart and locks FEVER with zero sway for 8 drops
  const livesBefore = state.lives;
  const bb = applyBlueprintToSim(state, 'burn_bridges');
  assert.equal(bb.lockedFeverActivated, true);
  assert.equal(state.lives, livesBefore - 1);
  assert.equal(state.lockedFeverDropsLeft, 8);
  assert.equal(state.isFever, true);
  // Even a normal landing keeps FEVER active and instability 0 while lockedFeverDropsLeft > 0
  landOffset(60);
  assert.equal(state.lockedFeverDropsLeft, 7);
  assert.equal(state.isFever, true);
  assert.equal(state.instability, 0);
});

test('V2.3 engineering tech modifiers widen PERFECT tolerance (+15%), speed damping (+60%), and boost dividend (+120%)', () => {
  // 1) Precision Lv.10 (+15% PERFECT tolerance): 24px misses PERFECT at Lv.0 (tol=22px), hits PERFECT at Lv.10 (tol=25.3px)
  const dx = 24;
  const baseSim = createSimState({ mode: 'quick' });
  releaseBlock(baseSim);
  assert.ok(baseSim.falling);
  baseSim.falling.x = getBlockWorldX(baseSim, 0) + dx;
  baseSim.falling.y = getTopSurfaceY(baseSim) - BLOCK_HEIGHT / 2 - 2;
  baseSim.falling.vy = 500;
  const baseEvents = stepSim(baseSim, 0.016);
  assert.equal(
    baseEvents.some((e) => e.type === 'land_normal'),
    true,
    'Without Precision tech, 24px offset should be normal landing'
  );

  const techSim = createSimState({
    mode: 'quick',
    techModifiers: {
      perfectToleranceBonusRatio: 0.15,
      dampingRecoveryMult: 1.6,
      goldenCritChanceBonus: 0.15,
      goldenCritCoinMult: 2.0,
      dividendMult: 2.2
    }
  });
  releaseBlock(techSim);
  assert.ok(techSim.falling);
  techSim.falling.x = getBlockWorldX(techSim, 0) + dx;
  techSim.falling.y = getTopSurfaceY(techSim) - BLOCK_HEIGHT / 2 - 2;
  techSim.falling.vy = 500;
  const techEvents = stepSim(techSim, 0.016);
  const perf = techEvents.find((e) => e.type === 'land_perfect');
  assert.ok(perf && perf.type === 'land_perfect', 'With Lv.10 Precision (+15%), 24px should score PERFECT');
  // Skyline Dividend Lv.10 (+120% population): 25 * 2.2 = 55
  assert.equal(perf.residentsDelta, Math.round(25 * 2.2));

  // 2) Hydraulic Damping Lv.10 (+60% recovery speed on PERFECT + passive decay)
  const baseRec = createSimState({ mode: 'quick' });
  const dampRec = createSimState({
    mode: 'quick',
    techModifiers: {
      perfectToleranceBonusRatio: 0,
      dampingRecoveryMult: 1.6,
      goldenCritChanceBonus: 0,
      goldenCritCoinMult: 1,
      dividendMult: 1
    }
  });
  baseRec.instability = 0.85;
  dampRec.instability = 0.85;
  for (const s of [baseRec, dampRec]) {
    releaseBlock(s);
    assert.ok(s.falling);
    s.falling.x = getBlockWorldX(s, 0);
    s.falling.y = getTopSurfaceY(s) - BLOCK_HEIGHT / 2 - 2;
    s.falling.vy = 500;
    stepSim(s, 0.016);
  }
  assert.ok(
    dampRec.instability < baseRec.instability,
    `Expected Hydraulic Damping instability (${dampRec.instability}) < base (${baseRec.instability})`
  );
});

test('V2.3 revive straightens tower + grants 3-floor stability shield, and Daily Challenge allows 2 revives', () => {
  const daily = createSimState({ mode: 'daily' });
  assert.equal(daily.maxRevives, 2);

  // Trigger 1st zero-life -> revive_offer #1
  daily.lives = 1;
  daily.instability = 0.9;
  releaseBlock(daily);
  daily.falling!.x = getBlockWorldX(daily, 0) + BLOCK_WIDTH * 0.9;
  for (let i = 0; i < 100; i++) {
    if (stepSim(daily, 0.02).some((e) => e.type === 'revive_offer')) break;
  }
  assert.equal(daily.phase, 'revive_prompt');
  assert.equal(reviveFromAd(daily), true);
  assert.equal(daily.reviveCount, 1);
  assert.equal(daily.reviveUsed, false);
  assert.equal(daily.instability, 0);
  assert.equal(daily.stabilizeDropsLeft, 3);
  assert.equal(daily.hasShield, true);

  // Break shield, then trigger 2nd zero-life -> revive_offer #2!
  daily.hasShield = false;
  daily.lives = 1;
  daily.phase = 'swinging';
  releaseBlock(daily);
  daily.falling!.x = getBlockWorldX(daily, 0) + BLOCK_WIDTH * 0.9;
  for (let i = 0; i < 100; i++) {
    if (stepSim(daily, 0.02).some((e) => e.type === 'revive_offer')) break;
  }
  assert.equal(daily.phase, 'revive_prompt');
  assert.equal(reviveFromAd(daily), true);
  assert.equal(daily.reviveCount, 2);
  assert.equal(daily.reviveUsed, true);

  // 3rd zero-life triggers gameover directly
  daily.hasShield = false;
  daily.lives = 1;
  daily.phase = 'swinging';
  releaseBlock(daily);
  daily.falling!.x = getBlockWorldX(daily, 0) + BLOCK_WIDTH * 0.9;
  let gotGameOver = false;
  for (let i = 0; i < 120; i++) {
    if (stepSim(daily, 0.02).some((e) => e.type === 'gameover')) {
      gotGameOver = true;
      break;
    }
  }
  assert.equal(gotGameOver, true);
  assert.equal(daily.phase, 'gameover');
});

test('V2.3 first-run onboarding accelerates first 8 floors and guarantees Golden Crit at floor 6-8', () => {
  const firstRun = createSimState({ mode: 'quick', isFirstRun: true });
  const normalRun = createSimState({ mode: 'quick', isFirstRun: false });

  assert.ok(computeReloadDelay(firstRun) < computeReloadDelay(normalRun));
  assert.ok(getCraneGeometry(firstRun).omega > getCraneGeometry(normalRun).omega);
  assert.ok(firstRun.nextGoldenCritFloor >= 6 && firstRun.nextGoldenCritFloor <= 8);
});

test('quick mode milestone blueprint triggers match 10F/20F/35F/50F/65F cadence and gameover preserves built blocks', () => {
  const sim = createSimState({ mode: 'quick' });
  const triggeredAt: number[] = [];

  for (let floor = 1; floor <= 65; floor++) {
    sim.phase = 'swinging';
    releaseBlock(sim);
    assert.ok(sim.falling);
    sim.falling.x = getBlockWorldX(sim, sim.blocks.length - 1);
    sim.falling.y = getTopSurfaceY(sim) - BLOCK_HEIGHT / 2 - 2;
    sim.falling.vy = 500;
    stepSim(sim, 0.016);
    if (shouldTriggerBlueprint(sim.floorsBuilt)) {
      triggeredAt.push(sim.floorsBuilt);
    }
  }

  assert.deepEqual(triggeredAt, [10, 20, 35, 50, 65]);
  assert.equal(sim.blocks.length, 66); // lobby + 65 built floors

  // Final failure must preserve all 66 built blocks intact for the settlement panorama preview
  sim.lives = 1;
  sim.hasShield = false;
  sim.reviveUsed = true;
  sim.phase = 'swinging';
  releaseBlock(sim);
  assert.ok(sim.falling);
  sim.falling.x = getBlockWorldX(sim, sim.blocks.length - 1) + BLOCK_WIDTH * 0.9;
  for (let i = 0; i < 120; i++) {
    const evs = stepSim(sim, 0.02);
    if (evs.some((e) => e.type === 'gameover')) break;
  }
  assert.equal(sim.phase, 'gameover');
  assert.equal(sim.blocks.length, 66);
});

test('V2.2 non-linear crooked penalty surges above 20% offset and 10F+ enforces baseline high-altitude sway', () => {
  // Small crooked offset (12%) vs large crooked offset (30%) -> quadratic surge!
  const mild = createSimState({ mode: 'quick' });
  const initMild = mild.instability;
  releaseBlock(mild);
  assert.ok(mild.falling);
  mild.falling.x = getBlockWorldX(mild, 0) + BLOCK_WIDTH * 0.12;
  mild.falling.y = getTopSurfaceY(mild) - BLOCK_HEIGHT / 2 - 2;
  mild.falling.vy = 500;
  stepSim(mild, 0.016);
  const mildDelta = mild.instability - initMild;

  const severe = createSimState({ mode: 'quick' });
  const initSevere = severe.instability;
  releaseBlock(severe);
  assert.ok(severe.falling);
  severe.falling.x = getBlockWorldX(severe, 0) + BLOCK_WIDTH * 0.3;
  severe.falling.y = getTopSurfaceY(severe) - BLOCK_HEIGHT / 2 - 2;
  severe.falling.vy = 500;
  stepSim(severe, 0.016);
  const severeDelta = severe.instability - initSevere;

  assert.ok(severeDelta > mildDelta * 2.5, `Expected severe crooked delta (${severeDelta}) >> mild delta (${mildDelta})`);

  // 10F+ baseline wind sway never drops to 0 unless Stabilizer is active
  assert.equal(getAltitudeBaseInstability(9), 0);
  assert.ok(getAltitudeBaseInstability(10) >= 0.16);
  assert.ok(getAltitudeBaseInstability(25) > getAltitudeBaseInstability(10));

  const high = createSimState({ mode: 'quick' });
  high.floorsBuilt = 18;
  high.instability = 0.05;
  assert.equal(getEffectiveInstability(high), getAltitudeBaseInstability(18));
  activateStabilizer(high);
  assert.equal(getEffectiveInstability(high), 0);
});

test('V2.2 Golden Crit Block narrows width by 14%, multiplies population by 2.5x, and calms sway on PERFECT', () => {
  const sim = createSimState({ mode: 'quick' });
  for (let f = 1; f <= 5; f++) {
    sim.phase = 'swinging';
    releaseBlock(sim);
    assert.ok(sim.falling);
    sim.falling.x = getBlockWorldX(sim, sim.blocks.length - 1);
    sim.falling.y = getTopSurfaceY(sim) - BLOCK_HEIGHT / 2 - 2;
    sim.falling.vy = 500;
    stepSim(sim, 0.016);
  }

  // Floor 6 in quick mode is the first Golden Crit Block!
  assert.equal(sim.carriedIsGoldenCrit, true);
  assert.equal(getEffectiveCarriedWidth(sim), Math.round(BLOCK_WIDTH * GOLDEN_CRIT_WIDTH_SCALE));

  sim.instability = 0.85;
  sim.phase = 'swinging';
  releaseBlock(sim);
  assert.ok(sim.falling);
  assert.equal(sim.falling.isGoldenCrit, true);
  assert.equal(sim.falling.width, Math.round(BLOCK_WIDTH * GOLDEN_CRIT_WIDTH_SCALE));

  sim.falling.x = getBlockWorldX(sim, sim.blocks.length - 1);
  sim.falling.y = getTopSurfaceY(sim) - BLOCK_HEIGHT / 2 - 2;
  sim.falling.vy = 500;
  const ev = stepSim(sim, 0.016).find((e) => e.type === 'land_perfect');
  assert.ok(ev && ev.type === 'land_perfect');
  assert.equal(ev.isGoldenCrit, true);
  // Combo=6 -> base 75, FEVER x2 = 150, Golden Crit x2.5 = 375!
  assert.equal(ev.residentsDelta, Math.round((25 + 5 * 10) * 2 * GOLDEN_CRIT_POP_MULT));
  assert.ok(sim.instability < 0.45, 'Expected Golden Crit PERFECT to slash high sway sharply');
});

test('V2.2 Final 3-Floor Sprint activates +10% speed, sprint gust, and fast combo reload rhythm', () => {
  const sim = createSimState({ mode: 'city', targetFloors: 10, buildingTier: 'blue' });
  assert.equal(computeReloadDelay(sim), RELOAD_DELAY);

  // Land floors 1..7 (entering final 3 floors at floor 7!)
  let enteredSprintAt = -1;
  for (let f = 1; f <= 7; f++) {
    sim.phase = 'swinging';
    releaseBlock(sim);
    assert.ok(sim.falling);
    sim.falling.x = getBlockWorldX(sim, sim.blocks.length - 1);
    sim.falling.y = getTopSurfaceY(sim) - BLOCK_HEIGHT / 2 - 2;
    sim.falling.vy = 500;
    const ev = stepSim(sim, 0.016).find((e) => e.type === 'land_perfect');
    assert.ok(ev && ev.type === 'land_perfect');
    if (f === 2) assert.equal(computeReloadDelay(sim), RELOAD_DELAY_COMBO);
    if (f === 3) assert.equal(computeReloadDelay(sim), RELOAD_DELAY_FEVER);
    if (ev.enteredFinalSprint) enteredSprintAt = f;
  }

  assert.equal(enteredSprintAt, 7);
  assert.equal(sim.isFinalSprint, true);
  assert.notEqual(sim.windDirection, 0, 'Final sprint should introduce gust perturbation');

  // Crane omega during final sprint is boosted by +10%
  const sprintOmega = getCraneGeometry(sim).omega;
  const baseOmega = getCraneParams(sim.floorsBuilt, 1).omega;
  assert.ok(Math.abs(sprintOmega - baseOmega * 1.1) < 1e-6);

  // Land remaining 3 floors -> final floor emits isToppedOut: true!
  let toppedEv = null;
  for (let f = 8; f <= 10; f++) {
    sim.phase = 'swinging';
    releaseBlock(sim);
    assert.ok(sim.falling);
    sim.falling.x = getBlockWorldX(sim, sim.blocks.length - 1);
    sim.falling.y = getTopSurfaceY(sim) - BLOCK_HEIGHT / 2 - 2;
    sim.falling.vy = 500;
    const ev = stepSim(sim, 0.016).find((e) => e.type === 'land_perfect');
    if (f === 10) toppedEv = ev;
  }
  assert.ok(toppedEv && toppedEv.type === 'land_perfect');
  assert.equal(toppedEv.isToppedOut, true);
  assert.equal(sim.phase, 'victory_delay');
});
