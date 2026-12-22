import Phaser from 'phaser';
import { bgmEngine } from '../audio/bgmEngine.ts';
import { soundEngine } from '../audio/soundEngine.ts';
import {
  BASE_X,
  BLOCK_HEIGHT,
  BLOCK_WIDTH,
  DANGER_SWAY_THRESHOLD,
  GAME_HEIGHT,
  GAME_WIDTH,
  GROUND_Y,
  HIT_STOP_DURATION,
  LANDMARK_MILESTONES,
  LOBBY_HEIGHT,
  LOBBY_WIDTH,
  MAX_LIVES,
  PLINTH_HEIGHT
} from '../config/constants.ts';
import {
  evaluateGameplayAchievements,
  getAchievementProgress,
  type AchievementEvalContext
} from '../data/achievements.ts';
import {
  type BlueprintDef,
  type BlueprintId,
  drawBlueprintChoices,
  formatBlueprintBuildSummary,
  shouldTriggerBlueprint
} from '../data/blueprints.ts';
import {
  computeRunSubsidy,
  getCurrentTechModifiers,
  grantCityCoins
} from '../data/cityEconomy.ts';
import {
  type DailyChallengeDef,
  type DailyTierId,
  getDailyChallengeForDate,
  recordDailyChallengeRun
} from '../data/dailyChallenge.ts';
import {
  computeInspectionStatsFromBlocks,
  generateInspectionReport,
  type InspectionReport
} from '../data/inspectionReport.ts';
import {
  pickResidentQuote,
  type ResidentQuoteContext
} from '../data/residentQuotes.ts';
import {
  type BuildingThemeDef,
  clearTrialTheme,
  evaluateThemeUnlocks,
  getEffectiveTheme,
  getSelectedTheme,
  getThemeBlockTextureKey,
  getThemeLobbyTextureKey,
  getThemeSkyLobbyTextureKey,
  getTrialThemeId
} from '../data/themes.ts';
import {
  BUILDING_DEFS,
  type BuildingTier,
  computeBuildingStars,
  getCityTotalPopulation,
  placeBuilding
} from '../rules/cityRules.ts';
import {
  activateLaser,
  activateStabilizer,
  applyBlueprintToSim,
  createSimState,
  declineRevive,
  type GameMode,
  getBlockWorldRotation,
  getBlockWorldX,
  getCraneGeometry,
  getEffectiveCarriedWidth,
  getEffectiveInstability,
  getTopSurfaceY,
  isCraneInPerfectZone,
  MAX_PROP_AD_REFILLS_PER_RUN,
  refillLaserFromAd,
  refillStabilizerFromAd,
  releaseBlock,
  reviveFromAd,
  type SimEvent,
  stepSim,
  type TowerSimState
} from '../rules/towerSim.ts';
import { setShareFloors } from '../platform/wxAdapter.ts';
import { adManager } from '../services/AdManager.ts';
import {
  computeLiveDailyRank,
  computeNextSurpassTarget,
  computeReviveUrgency,
  generateDailyRivals,
  type LeaderboardEntry,
  leaderboardProvider,
  type SurpassTarget
} from '../services/LeaderboardProvider.ts';
import { haptics } from '../utils/haptics.ts';
import {
  readBestRecord,
  readCityBoard,
  readTotalRoundsPlayed,
  writeBestRecord,
  writeCityBoard
} from '../utils/storage.ts';
import { createCrispText, getTopSafeInset } from '../utils/ui.ts';
import {
  applySceneViewport,
  canvasToLogicalPoint,
  type LogicalViewport
} from '../utils/viewport.ts';
import { BackgroundRenderer } from '../visuals/backgroundRenderer.ts';
import { ParachuteManager } from '../visuals/parachuteResidents.ts';

export interface PlaySceneData {
  mode?: GameMode;
  row?: number;
  col?: number;
  buildingTier?: BuildingTier;
  targetFloors?: number;
  dailyChallenge?: DailyChallengeDef;
}

interface TumblingVisual {
  sprite: Phaser.GameObjects.Image;
}

export default class PlayScene extends Phaser.Scene {
  private sceneData: PlaySceneData = {};
  private sim!: TowerSimState;
  private activeTheme!: BuildingThemeDef;
  private usingTrialTheme = false;
  private dailyChallenge: DailyChallengeDef | null = null;
  private bg!: BackgroundRenderer;
  private parachutes!: ParachuteManager;

  private blockSprites: Phaser.GameObjects.Image[] = [];
  private carriedSprite!: Phaser.GameObjects.Image;
  private fallingSprite: Phaser.GameObjects.Image | null = null;
  private tumblingSprites: TumblingVisual[] = [];

  private craneGraphics!: Phaser.GameObjects.Graphics;
  private hookSprite!: Phaser.GameObjects.Image;
  private windTrailGraphics!: Phaser.GameObjects.Graphics;
  private windStreaksGraphics!: Phaser.GameObjects.Graphics;
  private laserGraphics!: Phaser.GameObjects.Graphics;
  private goldFlashGraphics!: Phaser.GameObjects.Graphics;
  private shockwaveGraphics!: Phaser.GameObjects.Graphics;
  private skyPillarGraphics!: Phaser.GameObjects.Graphics;
  private stabilizeWaveGraphics!: Phaser.GameObjects.Graphics;
  private shieldGraphics!: Phaser.GameObjects.Graphics;
  private shieldShatterGraphics!: Phaser.GameObjects.Graphics;
  private bulletTimeGraphics!: Phaser.GameObjects.Graphics;
  private dangerSwayGraphics!: Phaser.GameObjects.Graphics;
  private goldenCritGraphics!: Phaser.GameObjects.Graphics;
  private goldenCritTag!: Phaser.GameObjects.Container;
  private perfectFlashGraphics!: Phaser.GameObjects.Graphics;
  private recordRibbonGraphics!: Phaser.GameObjects.Graphics;

  private goldEmitter!: Phaser.GameObjects.Particles.ParticleEmitter;
  private dustEmitter!: Phaser.GameObjects.Particles.ParticleEmitter;
  private confettiEmitter!: Phaser.GameObjects.Particles.ParticleEmitter;
  private sparkEmitter!: Phaser.GameObjects.Particles.ParticleEmitter;
  private shardEmitter!: Phaser.GameObjects.Particles.ParticleEmitter;

  private recordLineGraphics: Phaser.GameObjects.Graphics | null = null;
  private recordLabelContainer: Phaser.GameObjects.Container | null = null;
  private recordLabelBg: Phaser.GameObjects.Graphics | null = null;
  private recordLabelText: Phaser.GameObjects.Text | null = null;
  private recordLineY = 0;
  private initialBestFloors = 0;
  private recordBroken = false;
  private dailyRivals: LeaderboardEntry[] = [];
  private currentSurpassTarget: SurpassTarget | null = null;
  private crossedDailyTiers = new Set<DailyTierId>();
  private isFirstRun = false;
  private firstRunCritBannerShown = false;

  private windTrailDirty = false;
  private windStreaksDirty = false;
  private laserDirty = false;
  private shieldDirty = false;
  private bulletTimeDirty = false;
  private dangerSwayDirty = false;
  private goldenCritDirty = false;
  private lastDangerSent = -1;
  private victorySlowMoTimer = 0;
  private pendingVictoryExplosion: (() => void) | null = null;

  private blueprintModalOpen = false;
  private blueprintPending = false;
  private blueprintTimer: Phaser.Time.TimerEvent | null = null;
  private blueprintOfferFloor = 0;
  private blueprintOfferChoices: BlueprintDef[] = [];
  private blueprintRerollUsed = false;
  private dropGuardUntil = 0;

  private residentBubbles: Phaser.GameObjects.Container[] = [];
  private lastResidentQuote = '';

  private triggeredMilestones = new Set<number>();
  private roofBannerShown = false;
  private lastWindDir: -1 | 0 | 1 = 0;

  private trauma = 0;
  private shakeTime = 0;
  private slingRecoil = 0;
  private slingSnapAmp = 0;
  private slingSnapTime = 0;
  private carriedEntryOffsetY = 0;
  private hitStopTimer = 0;
  private pendingImpactBurst: (() => void) | null = null;
  private bgmStarted = false;
  private adBusy = false;
  private userPaused = false;
  private isShutDown = false;
  private topBarGuardY = 156;

  private flyoverActive = false;
  private flyoverTween: Phaser.Tweens.Tween | null = null;
  private flyoverTimer: Phaser.Time.TimerEvent | null = null;
  private flyoverFinishCb: (() => void) | null = null;
  private vp!: LogicalViewport;

  constructor() {
    super('play');
  }

  public init(data: PlaySceneData = {}): void {
    this.sceneData = { ...data };
    const mode: GameMode =
      data.mode === 'city' ? 'city' : data.mode === 'daily' ? 'daily' : 'quick';
    const tier: BuildingTier | null =
      mode === 'city' ? (data.buildingTier ?? 'blue') : null;
    this.dailyChallenge =
      mode === 'daily' ? (data.dailyChallenge ?? getDailyChallengeForDate()) : null;
    const targetFloors =
      mode === 'city'
        ? (data.targetFloors ?? (tier ? BUILDING_DEFS[tier].targetFloors : 10))
        : mode === 'daily'
        ? (data.targetFloors ?? null)
        : null;

    this.isFirstRun = readTotalRoundsPlayed() === 0;
    this.sim = createSimState({
      mode,
      targetFloors,
      buildingTier: tier,
      dailyModifiers: this.dailyChallenge?.modifiers ?? null,
      dailySeed: this.dailyChallenge?.seed ?? null,
      techModifiers: getCurrentTechModifiers(),
      isFirstRun: this.isFirstRun
    });
    adManager.hideCustomAd(undefined, { destroy: true });
    adManager.markRoundStarted();
    this.usingTrialTheme = (mode === 'quick' || mode === 'daily') && getTrialThemeId() !== null;
    this.activeTheme =
      mode === 'quick' || mode === 'daily' ? getEffectiveTheme() : getSelectedTheme();

    this.blockSprites = [];
    this.fallingSprite = null;
    this.tumblingSprites = [];
    this.recordLineGraphics = null;
    this.recordLabelContainer = null;
    this.recordLabelBg = null;
    this.recordLabelText = null;
    this.recordLineY = 0;
    this.initialBestFloors = 0;
    this.recordBroken = false;
    this.dailyRivals = [];
    this.currentSurpassTarget = null;
    this.crossedDailyTiers = new Set<DailyTierId>();
    this.firstRunCritBannerShown = false;
    this.triggeredMilestones = new Set<number>();
    this.roofBannerShown = false;
    this.lastWindDir = 0;
    this.trauma = 0;
    this.shakeTime = 0;
    this.slingRecoil = 0;
    this.slingSnapAmp = 0;
    this.slingSnapTime = 0;
    this.carriedEntryOffsetY = 0;
    this.hitStopTimer = 0;
    this.pendingImpactBurst = null;
    this.bgmStarted = false;
    this.adBusy = false;
    this.userPaused = false;
    this.isShutDown = false;
    this.flyoverActive = false;
    this.flyoverTween = null;
    this.flyoverTimer = null;
    this.flyoverFinishCb = null;
    this.windTrailDirty = false;
    this.windStreaksDirty = false;
    this.laserDirty = false;
    this.shieldDirty = false;
    this.bulletTimeDirty = false;
    this.dangerSwayDirty = false;
    this.goldenCritDirty = false;
    this.lastDangerSent = -1;
    this.victorySlowMoTimer = 0;
    this.pendingVictoryExplosion = null;
    this.resetTimeScale();
    this.blueprintModalOpen = false;
    this.blueprintPending = false;
    this.blueprintTimer = null;
    this.blueprintOfferFloor = 0;
    this.blueprintOfferChoices = [];
    this.blueprintRerollUsed = false;
    const postAdGuard =
      (this.registry.get('postInterstitialGuardUntil') as number | undefined) ?? 0;
    this.dropGuardUntil = Math.max(0, postAdGuard);
    if (postAdGuard > 0) {
      this.registry.set('postInterstitialGuardUntil', 0);
    }
    this.residentBubbles = [];
    this.lastResidentQuote = '';
  }

  private getBlockTextureKey(block: {
    themeIndex: number;
    isGold: boolean;
    isRoof: boolean;
    isSkyLobby: boolean;
    isBonus: boolean;
  }): string {
    if (block.isRoof && this.sim.buildingTier) {
      return `roof-${this.sim.buildingTier}`;
    }
    if (block.isBonus) {
      return 'block-bonus';
    }
    if (block.isGold) {
      return 'block-gold';
    }
    if (block.isSkyLobby) {
      return this.sim.mode === 'city' && this.sim.buildingTier
        ? `city-skylobby-${this.sim.buildingTier}`
        : getThemeSkyLobbyTextureKey(this.activeTheme.id);
    }
    if (this.sim.mode === 'city' && this.sim.buildingTier) {
      return `city-block-${this.sim.buildingTier}`;
    }
    return getThemeBlockTextureKey(this.activeTheme.id, block.themeIndex);
  }

  public create(): void {
    adManager.hideCustomAd(undefined, { destroy: true });
    this.vp = applySceneViewport(this);
    this.bg = new BackgroundRenderer(this);
    this.parachutes = new ParachuteManager(this);

    // Urban plaza foundation at ground level (oversized to stay covered during flyover zoom-out)
    const ground = this.add.graphics().setDepth(2);
    ground.fillStyle(0x25303f, 1);
    ground.fillRect(-2600, GROUND_Y, GAME_WIDTH + 5200, 3200);
    ground.fillStyle(0x6d7d90, 1);
    ground.fillRect(BASE_X - 270, GROUND_Y - PLINTH_HEIGHT, 540, PLINTH_HEIGHT);
    ground.fillStyle(0xc4d3e3, 0.55);
    ground.fillRect(BASE_X - 270, GROUND_Y - PLINTH_HEIGHT, 540, 6);
    ground.fillStyle(0x0e141f, 0.75);
    ground.fillRect(-2600, GROUND_Y, GAME_WIDTH + 5200, 10);

    if (this.sim.mode === 'quick') {
      this.initialBestFloors = readBestRecord().bestFloors;
      if (this.initialBestFloors > 0) {
        this.createRecordLine(this.initialBestFloors);
      }
    } else if (this.sim.mode === 'daily' && this.dailyChallenge) {
      this.dailyRivals = generateDailyRivals(this.dailyChallenge.dateKey);
      this.currentSurpassTarget = computeNextSurpassTarget(this.dailyRivals, 0);
      if (this.currentSurpassTarget) {
        this.createSurpassLineForRival(this.currentSurpassTarget);
      }
    }

    // Ground lobby block (index 0)
    const lobbyData = this.sim.blocks[0];
    const lobbyTexKey =
      this.sim.mode !== 'city' ? getThemeLobbyTextureKey(this.activeTheme.id) : 'lobby-base';
    const lobbySprite = this.add
      .image(BASE_X, lobbyData.y, lobbyTexKey)
      .setDisplaySize(LOBBY_WIDTH, LOBBY_HEIGHT)
      .setDepth(10);
    this.blockSprites.push(lobbySprite);

    // FX layers
    this.windStreaksGraphics = this.add
      .graphics()
      .setPosition(-this.vp.baseScrollX, -this.vp.baseScrollY)
      .setScrollFactor(0)
      .setDepth(17);
    this.windTrailGraphics = this.add.graphics().setDepth(18);
    this.laserGraphics = this.add.graphics().setDepth(23);
    this.skyPillarGraphics = this.add.graphics().setDepth(24);
    this.goldFlashGraphics = this.add.graphics().setDepth(24);
    this.shieldGraphics = this.add.graphics().setDepth(24);
    this.dangerSwayGraphics = this.add.graphics().setDepth(24);
    this.goldenCritGraphics = this.add.graphics().setDepth(24);
    this.perfectFlashGraphics = this.add.graphics().setDepth(26);
    this.recordRibbonGraphics = this.add.graphics().setDepth(26);
    this.bulletTimeGraphics = this.add.graphics().setDepth(22);
    this.shockwaveGraphics = this.add.graphics().setDepth(25);
    this.stabilizeWaveGraphics = this.add.graphics().setDepth(27);
    this.shieldShatterGraphics = this.add.graphics().setDepth(28);

    // Floating micro-badge for Golden Crit Block ("暴击 ×2.5")
    this.goldenCritTag = this.add.container(BASE_X, 0).setDepth(29).setVisible(false);
    const critBg = this.add.graphics();
    critBg.fillStyle(0x2e1c02, 0.92);
    critBg.fillRoundedRect(-64, -18, 128, 36, 18);
    critBg.lineStyle(2.2, 0xffe46b, 0.96);
    critBg.strokeRoundedRect(-64, -18, 128, 36, 18);
    const critTxt = createCrispText(this, 0, 0, '暴击 ×2.5', {
      fontSize: '20px',
      fontStyle: 'bold',
      color: '#ffef8c'
    }).setOrigin(0.5);
    this.goldenCritTag.add([critBg, critTxt]);

    // Crane cables, hook, and carried floor block
    this.craneGraphics = this.add.graphics().setDepth(21);
    this.hookSprite = this.add
      .image(BASE_X, 280, 'crane-hook')
      .setDisplaySize(120, 96)
      .setDepth(22);

    const startCarriedTex = this.getBlockTextureKey({
      themeIndex: this.sim.carriedThemeIndex,
      isGold: this.sim.carriedIsGold,
      isRoof: this.sim.carriedIsRoof,
      isSkyLobby: this.sim.carriedIsSkyLobby,
      isBonus: this.sim.carriedIsBonus
    });
    this.carriedSprite = this.add
      .image(BASE_X, 420, startCarriedTex)
      .setDisplaySize(getEffectiveCarriedWidth(this.sim), BLOCK_HEIGHT)
      .setDepth(20);

    // Particle emitters (tinted to equipped theme palette in Quick & Daily Modes)
    const useThemeTint = this.sim.mode !== 'city' && this.activeTheme.id !== 'modern';
    const themeTintList = useThemeTint ? [...this.activeTheme.particleColors] : undefined;

    this.goldEmitter = this.add.particles(0, 0, 'particle-gold', {
      emitting: false,
      speed: { min: 140, max: 480 },
      angle: { min: 195, max: 345 },
      ...(themeTintList ? { tint: themeTintList } : {}),
      scale: { start: 1.0, end: 0 },
      alpha: { start: 1, end: 0 },
      gravityY: 520,
      lifespan: { min: 360, max: 620 },
      blendMode: 'ADD'
    });
    this.goldEmitter.setDepth(26);

    this.dustEmitter = this.add.particles(0, 0, 'particle-dust', {
      emitting: false,
      speed: { min: 70, max: 230 },
      angle: { min: 170, max: 370 },
      ...(themeTintList ? { tint: themeTintList } : {}),
      scale: { start: 0.65, end: 1.55 },
      alpha: { start: 0.68, end: 0 },
      gravityY: 80,
      lifespan: { min: 300, max: 520 }
    });
    this.dustEmitter.setDepth(23);

    this.confettiEmitter = this.add.particles(0, 0, 'particle-confetti', {
      emitting: false,
      speed: { min: 180, max: 540 },
      angle: { min: 210, max: 330 },
      rotate: { min: 0, max: 360 },
      tint: [0xffd84d, 0x52c4ff, 0xff6b8b, 0x7ee6b8, 0xffffff],
      scale: { start: 0.95, end: 0.4 },
      alpha: { start: 1, end: 0 },
      gravityY: 420,
      lifespan: { min: 700, max: 1300 }
    });
    this.confettiEmitter.setDepth(32);

    this.sparkEmitter = this.add.particles(0, 0, 'particle-spark', {
      emitting: false,
      speed: { min: 240, max: 620 },
      angle: { min: 175, max: 365 },
      rotate: { onEmit: (p) => Phaser.Math.RadToDeg(Math.atan2(p?.velocityY ?? 0, p?.velocityX ?? 1)) },
      scale: { start: 1.0, end: 0.1 },
      alpha: { start: 1, end: 0 },
      gravityY: 780,
      lifespan: { min: 240, max: 460 },
      blendMode: 'ADD'
    });
    this.sparkEmitter.setDepth(28);

    this.shardEmitter = this.add.particles(0, 0, 'particle-shard', {
      emitting: false,
      speed: { min: 140, max: 380 },
      angle: { min: 185, max: 355 },
      rotate: { min: 0, max: 360 },
      scale: { start: 0.9, end: 0.2 },
      alpha: { start: 0.95, end: 0 },
      gravityY: 960,
      lifespan: { min: 320, max: 620 }
    });
    this.shardEmitter.setDepth(28);

    // Launch or reset HUD scene on top
    this.topBarGuardY = getTopSafeInset(GAME_HEIGHT) + 126;
    if (!this.scene.isActive('hud')) {
      this.scene.launch('hud');
    }
    this.scene.bringToTop('hud');
    const hud = this.scene.get('hud');
    hud.events.emit('hud:reset', {
      mode: this.sim.mode,
      floors: this.sim.floorsBuilt,
      targetFloors: this.sim.targetFloors,
      population: this.sim.population,
      lives: this.sim.lives,
      maxLives: this.dailyChallenge ? this.dailyChallenge.modifiers.initialLives : MAX_LIVES,
      combo: this.sim.combo,
      hasShield: this.sim.hasShield,
      dailyBadge: this.dailyChallenge ? this.dailyChallenge.shortBadge : null,
      dailyAccent: this.dailyChallenge ? this.dailyChallenge.accentColor : null,
      dailyTitle: this.dailyChallenge ? this.dailyChallenge.name : null
    });
    this.emitPowerupsToHud();
    this.syncWindHud();

    if (this.sim.mode === 'city' && this.sim.buildingTier) {
      const def = BUILDING_DEFS[this.sim.buildingTier];
      hud.events.emit('hud:banner', {
        kind: 'milestone',
        title: `${def.shortName} · ${def.name}`,
        subtitle: `施工目标 ${def.targetFloors} 层 · 封顶奖励 +${def.toppingBonus} 人口`
      });
    } else if (this.sim.mode === 'daily' && this.dailyChallenge) {
      const bronze = this.dailyChallenge.tiers[0];
      const diamond = this.dailyChallenge.tiers[3];
      hud.events.emit('hud:banner', {
        kind: 'milestone',
        title: `⚡ 每日挑战：${this.dailyChallenge.name}`,
        subtitle: `${this.dailyChallenge.shortDesc} · 青铜${bronze.floors}F ~ 钻石${diamond.floors}F`
      });
    }

    this.ensureBgmStarted();

    const onPointerDown = (pointer: Phaser.Input.Pointer) => {
      if (
        this.userPaused ||
        this.blueprintModalOpen ||
        this.blueprintPending ||
        performance.now() < this.dropGuardUntil
      ) {
        return;
      }
      if (this.flyoverActive) {
        this.skipFlyover();
        return;
      }
      soundEngine.unlock();
      this.ensureBgmStarted();
      if (this.adBusy) return;
      const pt = canvasToLogicalPoint(this.vp, pointer.x, pointer.y);
      if (pt.y <= this.topBarGuardY) return;
      if (pt.y >= 1370 && (pt.x <= 216 || pt.x >= GAME_WIDTH - 216)) return;
      const consumedAt = (this.registry.get('uiPointerConsumedAt') as number | undefined) ?? 0;
      if (performance.now() - consumedAt < 140) return;
      this.handleDropInput();
    };

    const onSpaceDown = () => {
      if (
        this.userPaused ||
        this.blueprintModalOpen ||
        this.blueprintPending ||
        performance.now() < this.dropGuardUntil
      ) {
        return;
      }
      if (this.flyoverActive) {
        this.skipFlyover();
        return;
      }
      if (this.adBusy) return;
      soundEngine.unlock();
      this.ensureBgmStarted();
      this.handleDropInput();
    };

    this.input.on('pointerdown', onPointerDown);
    this.input.keyboard?.on('keydown-SPACE', onSpaceDown);

    const onUsePowerup = (payload: { kind: 'stabilize' | 'laser' }) => {
      void this.handlePowerupRequest(payload.kind);
    };
    const onReviveAccept = () => {
      this.adBusy = false;
      this.userPaused = false;
      this.flyoverActive = false;
      this.hitStopTimer = 0;
      this.pendingImpactBurst = null;
      this.dropGuardUntil = performance.now() + 350;
      this.hookSprite.setVisible(true);
      this.tweens.resumeAll();
      bgmEngine.setUserPaused(false);
      bgmEngine.setAdPaused(false);
      if (reviveFromAd(this.sim)) {
        soundEngine.playReviveSuccess();
        this.spawnStabilizeSweepWave();
        for (let i = 0; i < this.blockSprites.length; i++) {
          this.blockSprites[i].x = getBlockWorldX(this.sim, i);
          this.blockSprites[i].rotation = 0;
        }
        this.syncWindHud();
        this.emitPowerupsToHud();
        hud.events.emit('hud:update', {
          mode: this.sim.mode,
          floors: this.sim.floorsBuilt,
          targetFloors: this.sim.targetFloors,
          population: this.sim.population,
          lives: this.sim.lives,
          combo: this.sim.combo,
          hasShield: this.sim.hasShield
        });
        hud.events.emit('hud:banner', {
          kind: 'record',
          title: '救援成功！塔身已回正',
          subtitle: '已获 3 层防塌稳定护盾 + 能量护盾，继续冲榜！'
        });
      }
    };
    const onReviveDecline = () => {
      const evs = declineRevive(this.sim);
      if (evs.length > 0) this.processSimEvents(evs);
    };

    const onPause = () => {
      this.userPaused = true;
      bgmEngine.setUserPaused(true);
      this.tweens.pauseAll();
    };
    const onResume = () => {
      this.userPaused = false;
      bgmEngine.setUserPaused(false);
      this.tweens.resumeAll();
    };
    const onRestart = () => {
      if (this.usingTrialTheme) {
        clearTrialTheme();
        this.usingTrialTheme = false;
      }
      this.resetTimeScale();
      this.victorySlowMoTimer = 0;
      this.pendingVictoryExplosion = null;
      this.userPaused = false;
      bgmEngine.setUserPaused(false);
      this.tweens.resumeAll();
      this.scene.restart(this.sceneData);
    };
    const onMenu = () => {
      if (this.usingTrialTheme) {
        clearTrialTheme();
        this.usingTrialTheme = false;
      }
      this.resetTimeScale();
      this.victorySlowMoTimer = 0;
      this.pendingVictoryExplosion = null;
      this.userPaused = false;
      bgmEngine.setUserPaused(false);
      this.tweens.resumeAll();
      bgmEngine.fadeOut(0.35);
      this.scene.stop('hud');
      this.scene.start('menu');
    };
    const onCity = () => {
      if (this.usingTrialTheme) {
        clearTrialTheme();
        this.usingTrialTheme = false;
      }
      this.resetTimeScale();
      this.victorySlowMoTimer = 0;
      this.pendingVictoryExplosion = null;
      this.userPaused = false;
      bgmEngine.setUserPaused(false);
      this.tweens.resumeAll();
      bgmEngine.fadeOut(0.35);
      this.scene.stop('hud');
      this.scene.start('city');
    };

    const onBlueprintPick = (payload: { id: BlueprintId }) => {
      this.handleBlueprintPick(payload.id);
    };
    const onBlueprintReroll = () => {
      this.handleBlueprintReroll();
    };

    hud.events.on('play:use_powerup', onUsePowerup);
    hud.events.on('play:revive_accept', onReviveAccept);
    hud.events.on('play:revive_decline', onReviveDecline);
    hud.events.on('play:pause', onPause);
    hud.events.on('play:resume', onResume);
    hud.events.on('play:restart', onRestart);
    hud.events.on('play:menu', onMenu);
    hud.events.on('play:city', onCity);
    hud.events.on('play:blueprint_pick', onBlueprintPick);
    hud.events.on('play:blueprint_reroll', onBlueprintReroll);

    this.events.once('shutdown', () => {
      this.isShutDown = true;
      this.resetTimeScale();
      this.victorySlowMoTimer = 0;
      this.pendingVictoryExplosion = null;
      this.userPaused = false;
      this.blueprintModalOpen = false;
      this.blueprintPending = false;
      this.blueprintTimer?.remove(false);
      this.blueprintTimer = null;
      bgmEngine.setUserPaused(false);
      this.tweens.resumeAll();
      this.input.off('pointerdown', onPointerDown);
      this.input.keyboard?.off('keydown-SPACE', onSpaceDown);
      hud.events.off('play:use_powerup', onUsePowerup);
      hud.events.off('play:revive_accept', onReviveAccept);
      hud.events.off('play:revive_decline', onReviveDecline);
      hud.events.off('play:pause', onPause);
      hud.events.off('play:resume', onResume);
      hud.events.off('play:restart', onRestart);
      hud.events.off('play:menu', onMenu);
      hud.events.off('play:city', onCity);
      hud.events.off('play:blueprint_pick', onBlueprintPick);
      hud.events.off('play:blueprint_reroll', onBlueprintReroll);
      this.flyoverTimer?.remove(false);
      this.clearResidentBubbles();
      this.parachutes.clear();
    });
  }

  private emitPowerupsToHud(): void {
    const hud = this.scene.get('hud');
    hud.events.emit('hud:powerups', {
      stabilizeCharges: this.sim.stabilizeCharges,
      stabilizeAdUsed: this.sim.stabilizeAdRefillCount >= MAX_PROP_AD_REFILLS_PER_RUN,
      stabilizeDropsLeft: this.sim.stabilizeDropsLeft,
      laserCharges: this.sim.laserCharges,
      laserAdUsed: this.sim.laserAdRefillCount >= MAX_PROP_AD_REFILLS_PER_RUN,
      laserDropsLeft: this.sim.laserDropsLeft
    });
  }

  private syncWindHud(): void {
    if (this.sim.windDirection === this.lastWindDir) return;
    this.lastWindDir = this.sim.windDirection;
    this.scene.get('hud').events.emit('hud:wind', { direction: this.sim.windDirection });
  }

  private async handlePowerupRequest(kind: 'stabilize' | 'laser'): Promise<void> {
    if (this.adBusy || this.flyoverActive) return;
    if (
      this.sim.phase !== 'swinging' &&
      this.sim.phase !== 'reloading' &&
      this.sim.phase !== 'falling'
    ) {
      return;
    }

    if (kind === 'stabilize') {
      if (this.sim.stabilizeDropsLeft > 0) return;
      if (this.sim.stabilizeCharges === 0) {
        if (this.sim.stabilizeAdRefillCount >= MAX_PROP_AD_REFILLS_PER_RUN) return;
        this.adBusy = true;
        this.tweens.pauseAll();
        let ok = false;
        try {
          ok = await adManager.showRewardedVideo('prop_refill', {
            floorsBuilt: this.sim.floorsBuilt
          });
        } catch {
          ok = false;
        } finally {
          this.adBusy = false;
          this.dropGuardUntil = performance.now() + 350;
          if (!this.isShutDown && !this.userPaused) {
            this.tweens.resumeAll();
          }
        }
        if (this.isShutDown || !ok) return;
        refillStabilizerFromAd(this.sim);
      }
      if (activateStabilizer(this.sim)) {
        soundEngine.playStabilizeLock();
        this.spawnStabilizeSweepWave();
        this.syncWindHud();
        this.emitPowerupsToHud();
      }
    } else {
      if (this.sim.laserDropsLeft > 0) return;
      if (this.sim.laserCharges === 0) {
        if (this.sim.laserAdRefillCount >= MAX_PROP_AD_REFILLS_PER_RUN) return;
        this.adBusy = true;
        this.tweens.pauseAll();
        let ok = false;
        try {
          ok = await adManager.showRewardedVideo('prop_refill', {
            floorsBuilt: this.sim.floorsBuilt
          });
        } catch {
          ok = false;
        } finally {
          this.adBusy = false;
          this.dropGuardUntil = performance.now() + 350;
          if (!this.isShutDown && !this.userPaused) {
            this.tweens.resumeAll();
          }
        }
        if (this.isShutDown || !ok) return;
        refillLaserFromAd(this.sim);
      }
      if (activateLaser(this.sim)) {
        soundEngine.playLaserActivate();
        this.emitPowerupsToHud();
      }
    }
  }

  private spawnStabilizeSweepWave(): void {
    const topY = getTopSurfaceY(this.sim);
    const botY = GROUND_Y - PLINTH_HEIGHT;
    const proxy = { progress: 0 };

    this.tweens.add({
      targets: proxy,
      progress: 1,
      duration: 540,
      ease: 'Cubic.easeOut',
      onUpdate: () => {
        const p = proxy.progress;
        const sweepY = topY + (botY - topY) * p;
        const alpha = (1 - p) * 0.9;
        this.stabilizeWaveGraphics.clear();
        this.stabilizeWaveGraphics.fillGradientStyle(
          0x62ebff,
          0x62ebff,
          0x1ca3c7,
          0x1ca3c7,
          0,
          0,
          alpha * 0.45,
          alpha * 0.45
        );
        this.stabilizeWaveGraphics.fillRect(BASE_X - 240, sweepY - 70, 480, 70);
        this.stabilizeWaveGraphics.lineStyle(6, 0xb8f9ff, alpha);
        this.stabilizeWaveGraphics.lineBetween(BASE_X - 260, sweepY, BASE_X + 260, sweepY);
      },
      onComplete: () => {
        this.stabilizeWaveGraphics.clear();
      }
    });
  }

  private spawnSkyLightPillars(x: number, bottomY: number): void {
    const proxy = { progress: 0 };
    const pillarW = 24;
    const maxRise = 920;

    this.tweens.add({
      targets: proxy,
      progress: 1,
      duration: 540,
      ease: 'Cubic.easeOut',
      onUpdate: () => {
        const p = proxy.progress;
        const h = 140 + maxRise * p;
        const alpha = (1 - p) * 0.62;
        const leftX = x - BLOCK_WIDTH / 2 - pillarW * 0.5;
        const rightX = x + BLOCK_WIDTH / 2 - pillarW * 0.5;

        this.skyPillarGraphics.clear();
        if (alpha <= 0.01) return;

        this.skyPillarGraphics.fillGradientStyle(
          0xfff6bd,
          0xfff6bd,
          0xffd84d,
          0xffd84d,
          0,
          0,
          alpha,
          alpha
        );
        this.skyPillarGraphics.fillRect(leftX, bottomY - h, pillarW, h);
        this.skyPillarGraphics.fillRect(rightX, bottomY - h, pillarW, h);
      },
      onComplete: () => {
        this.skyPillarGraphics.clear();
      }
    });
  }

  private evaluateAndNotifyAchievements(ctx: AchievementEvalContext): void {
    const newlyUnlocked = evaluateGameplayAchievements(ctx);
    const achCount = getAchievementProgress().unlocked;
    const newlyUnlockedThemes = evaluateThemeUnlocks({
      floorsBuilt: ctx.floorsBuilt,
      maxCombo: ctx.maxCombo,
      cityTotalPopulation: ctx.cityTotalPopulation,
      unlockedAchievementsCount: achCount
    });

    if (newlyUnlocked.length === 0 && newlyUnlockedThemes.length === 0) return;
    soundEngine.playAchievementUnlock();
    const hud = this.scene.get('hud');
    for (const ach of newlyUnlocked) {
      hud.events.emit('hud:banner', {
        kind: 'achievement',
        title: `🏆 成就解锁：${ach.name}`,
        subtitle: ach.desc
      });
    }
    for (const theme of newlyUnlockedThemes) {
      hud.events.emit('hud:banner', {
        kind: 'theme',
        title: `✨ 解锁新主题：${theme.name}`,
        subtitle: `${theme.subtitle} · 首页可立即切换`
      });
    }
  }

  private spawnShieldShatter(x: number, y: number): void {
    this.shardEmitter.explode(16, x, y);
    this.sparkEmitter.explode(10, x, y);

    const proxy = { progress: 0 };
    const halfW = BLOCK_WIDTH / 2 + 12;
    const halfH = BLOCK_HEIGHT / 2 + 10;

    this.tweens.add({
      targets: proxy,
      progress: 1,
      duration: 380,
      ease: 'Cubic.easeOut',
      onUpdate: () => {
        const p = proxy.progress;
        const alpha = (1 - p) * 0.95;
        const expand = p * 54;
        this.shieldShatterGraphics.clear();
        this.shieldShatterGraphics.lineStyle(6 * (1 - p * 0.5), 0x62f2ff, alpha);
        this.shieldShatterGraphics.strokeRoundedRect(
          x - halfW - expand,
          y - halfH - expand * 0.6,
          (halfW + expand) * 2,
          (halfH + expand * 0.6) * 2,
          20
        );
        this.shieldShatterGraphics.lineStyle(3, 0xd4fcff, alpha * 0.85);
        this.shieldShatterGraphics.strokeCircle(x, y, 42 + p * 140);
      },
      onComplete: () => {
        this.shieldShatterGraphics.clear();
      }
    });
  }

  private maybeTriggerBlueprintOffer(floorsBuilt: number): void {
    if (this.sim.mode !== 'quick') return;
    if (!shouldTriggerBlueprint(floorsBuilt)) return;

    const choices = drawBlueprintChoices(
      this.sim.blueprintStacks,
      this.sim.lives,
      3,
      [],
      Math.random,
      0
    );
    if (choices.length === 0) return;

    this.blueprintPending = true;
    this.blueprintOfferFloor = floorsBuilt;
    this.blueprintOfferChoices = choices;
    this.blueprintRerollUsed = false;

    this.blueprintTimer?.remove(false);
    // Smooth 420ms beat so landing feedback plays cleanly before opening blueprint selection
    this.blueprintTimer = this.time.delayedCall(420, () => {
      if (this.isShutDown || this.flyoverActive) {
        this.blueprintPending = false;
        return;
      }
      this.blueprintPending = false;
      this.blueprintModalOpen = true;
      soundEngine.playBlueprintOpen();
      this.scene.get('hud').events.emit('hud:blueprint_offer', {
        floorMilestone: this.blueprintOfferFloor,
        choices: this.blueprintOfferChoices,
        stacks: { ...this.sim.blueprintStacks },
        rerollUsed: this.blueprintRerollUsed
      });
    });
  }

  private handleBlueprintPick(id: BlueprintId): void {
    const res = applyBlueprintToSim(this.sim, id);
    this.blueprintModalOpen = false;
    this.blueprintPending = false;
    // Strict 350ms post-selection input guard to prevent accidental block drops
    this.dropGuardUntil = performance.now() + 350;

    if (res.widthChanged) {
      this.carriedSprite.setDisplaySize(this.sim.carriedWidth, BLOCK_HEIGHT);
    }

    const hud = this.scene.get('hud');

    if (res.straightenedFloors.length > 0) {
      soundEngine.playHydraulicPress();
      this.spawnStabilizeSweepWave();
      this.addTrauma(0.2);
      const topIdx = this.sim.blocks.length - 1;
      const topX = getBlockWorldX(this.sim, topIdx);
      const topY = this.sim.blocks[topIdx].y;
      hud.events.emit('hud:feedback', {
        kind: 'jack_straighten',
        combo: this.sim.combo,
        residentsDelta: 0,
        screenX: topX - this.sim.cameraScrollX,
        screenY: topY - this.sim.cameraScrollY - 125
      });
      this.spawnResidentBubble(topX, topY, this.sim.blocks[topIdx]?.width ?? BLOCK_WIDTH, {
        event: 'jack_straighten',
        floorsBuilt: this.sim.floorsBuilt
      });
    }

    if (res.grantedShield) {
      soundEngine.playShieldGain();
    } else if (res.grantedStabilize) {
      soundEngine.playStabilizeLock();
    }

    if (res.lockedFeverActivated) {
      soundEngine.playFeverActivate();
      this.carriedSprite.setTexture('block-gold');
      bgmEngine.setState(this.sim.floorsBuilt, true);
      hud.events.emit('hud:fever', { active: true });
    }

    this.syncWindHud();
    this.emitPowerupsToHud();
    hud.events.emit('hud:update', {
      mode: this.sim.mode,
      floors: this.sim.floorsBuilt,
      targetFloors: this.sim.targetFloors,
      population: this.sim.population,
      lives: this.sim.lives,
      combo: this.sim.combo,
      hasShield: this.sim.hasShield
    });

    const summary = formatBlueprintBuildSummary(this.sim.blueprintStacks);
    hud.events.emit('hud:blueprints_summary', { line: summary.line });
  }

  private handleBlueprintReroll(): void {
    if (!this.blueprintModalOpen || this.blueprintRerollUsed) return;
    this.blueprintRerollUsed = true;
    const excludeIds = this.blueprintOfferChoices.map((c) => c.id);
    this.blueprintOfferChoices = drawBlueprintChoices(
      this.sim.blueprintStacks,
      this.sim.lives,
      3,
      excludeIds,
      Math.random,
      0
    );
    soundEngine.playBlueprintOpen();
    this.scene.get('hud').events.emit('hud:blueprint_offer', {
      floorMilestone: this.blueprintOfferFloor,
      choices: this.blueprintOfferChoices,
      stacks: { ...this.sim.blueprintStacks },
      rerollUsed: true
    });
  }

  private clearResidentBubbles(): void {
    for (const b of this.residentBubbles) {
      this.tweens.killTweensOf(b);
      b.destroy();
    }
    this.residentBubbles = [];
  }

  private spawnResidentBubble(
    worldX: number,
    worldY: number,
    blockWidth: number,
    ctx: Omit<ResidentQuoteContext, 'lastQuote'>
  ): void {
    if (this.flyoverActive) return;
    const quote = pickResidentQuote({
      ...ctx,
      isSlimTower: this.sim.blueprintMods.blockWidthScale < 1,
      lastQuote: this.lastResidentQuote
    });
    if (!quote || !quote.text) return;
    this.lastResidentQuote = quote.text;

    // Enforce max 2 bubbles on screen to keep sightlines clean
    while (this.residentBubbles.length >= 2) {
      const oldest = this.residentBubbles.shift();
      if (oldest) {
        this.tweens.killTweensOf(oldest);
        this.tweens.add({
          targets: oldest,
          alpha: 0,
          duration: 120,
          onComplete: () => oldest.destroy()
        });
      }
    }

    const txt = createCrispText(this, 0, 0, quote.text, {
      fontSize: '21px',
      fontStyle: 'bold',
      color: quote.textColor
    }).setOrigin(0.5);

    const padX = 20;
    const bubbleW = Math.min(286, Math.max(150, Math.ceil(txt.width) + padX * 2));
    const bubbleH = 48;

    // Place bubble on whichever side of the landed block has more open horizontal space
    const screenCenterX = worldX - this.sim.cameraScrollX;
    const placeRight = screenCenterX <= BASE_X;
    const rawWorldX = placeRight
      ? worldX + blockWidth * 0.5 + bubbleW * 0.5 + 16
      : worldX - blockWidth * 0.5 - bubbleW * 0.5 - 16;
    const minWorldX = this.sim.cameraScrollX + bubbleW * 0.5 + 18;
    const maxWorldX = this.sim.cameraScrollX + GAME_WIDTH - bubbleW * 0.5 - 18;
    const clampedX = Phaser.Math.Clamp(rawWorldX, minWorldX, maxWorldX);

    // Keep strictly below HUD and crane swing band
    const minWorldY = this.sim.cameraScrollY + this.topBarGuardY + 260;
    const startY = Math.max(minWorldY, worldY - 12);

    const container = this.add.container(clampedX, startY).setDepth(30).setScale(0.45).setAlpha(0);
    const bg = this.add.graphics();
    bg.fillStyle(0x0b182c, 0.9);
    bg.fillRoundedRect(-bubbleW / 2, -bubbleH / 2, bubbleW, bubbleH, 20);
    bg.lineStyle(2.2, quote.borderColor, 0.88);
    bg.strokeRoundedRect(-bubbleW / 2, -bubbleH / 2, bubbleW, bubbleH, 20);

    // Small triangular speech tail pointing toward the floor block
    const tailDir = placeRight ? -1 : 1;
    const tx = tailDir * (bubbleW / 2 - 2);
    bg.fillStyle(0x0b182c, 0.92);
    bg.beginPath();
    bg.moveTo(tx, -7);
    bg.lineTo(tx + tailDir * 11, 2);
    bg.lineTo(tx, 9);
    bg.closePath();
    bg.fillPath();
    bg.lineStyle(2, quote.borderColor, 0.88);
    bg.beginPath();
    bg.moveTo(tx, -7);
    bg.lineTo(tx + tailDir * 11, 2);
    bg.lineTo(tx, 9);
    bg.strokePath();

    container.add([bg, txt]);
    this.residentBubbles.push(container);

    this.tweens.add({
      targets: container,
      scale: 1,
      alpha: 1,
      duration: 180,
      ease: 'Back.easeOut'
    });
    this.tweens.add({
      targets: container,
      y: startY - 36,
      duration: 1500,
      ease: 'Sine.easeOut'
    });
    this.tweens.add({
      targets: container,
      alpha: 0,
      delay: 1180,
      duration: 320,
      ease: 'Cubic.easeIn',
      onComplete: () => {
        const idx = this.residentBubbles.indexOf(container);
        if (idx >= 0) this.residentBubbles.splice(idx, 1);
        container.destroy();
      }
    });
  }

  private buildInspectionReport(isVictory: boolean): InspectionReport {
    const stats = computeInspectionStatsFromBlocks(
      this.sim.blocks,
      this.sim.perfectCount,
      this.sim.closeCallCount,
      this.sim.maxCombo,
      isVictory
    );
    return generateInspectionReport(stats);
  }

  private startAerialFlyover(
    onComplete: () => void,
    options: { durationMs?: number; holdMs?: number; label?: string } = {}
  ): void {
    this.flyoverActive = true;
    this.flyoverFinishCb = onComplete;
    this.clearResidentBubbles();
    this.carriedSprite.setVisible(false);
    this.craneGraphics.clear();
    this.hookSprite.setVisible(false);
    this.windStreaksGraphics.clear();
    this.laserGraphics.clear();
    this.shieldGraphics.clear();
    this.shieldDirty = false;
    this.dangerSwayGraphics.clear();
    this.dangerSwayDirty = false;
    this.goldenCritGraphics.clear();
    this.goldenCritTag.setVisible(false);
    this.goldenCritDirty = false;
    this.lastDangerSent = 0;
    this.resetTimeScale();
    this.bulletTimeGraphics.clear();
    this.bulletTimeDirty = false;
    this.recordLabelContainer?.setVisible(false);

    const hud = this.scene.get('hud');
    hud.events.emit('hud:danger_sway', { intensity: 0 });
    hud.events.emit('hud:flyover', {
      active: true,
      label: options.label
    });

    const topY = getTopSurfaceY(this.sim);
    const botY = GROUND_Y;
    const towerHeight = Math.max(BLOCK_HEIGHT, botY - topY);
    const midY = (topY + botY) * 0.5 - 30;
    const topBlock = this.sim.blocks[this.sim.blocks.length - 1];
    const centerX = BASE_X + topBlock.relOffsetX * 0.35;

    const targetZoom = Phaser.Math.Clamp(1280 / Math.max(840, towerHeight + 300), 0.25, 0.84);
    const targetScrollX = this.vp.baseScrollX + centerX - GAME_WIDTH / 2;
    const targetScrollY = this.vp.baseScrollY + midY - GAME_HEIGHT / 2;

    const durationMs = options.durationMs ?? 1320;
    const holdMs = options.holdMs ?? 260;

    const cam = this.cameras.main;
    this.flyoverTween = this.tweens.add({
      targets: cam,
      zoom: targetZoom * this.vp.zoom,
      scrollX: targetScrollX,
      scrollY: targetScrollY,
      duration: durationMs,
      ease: 'Cubic.easeInOut',
      onComplete: () => {
        if (!this.flyoverActive) return;
        if (holdMs <= 0) {
          this.skipFlyover();
          return;
        }
        this.flyoverTimer = this.time.delayedCall(holdMs, () => {
          this.skipFlyover();
        });
      }
    });
  }

  private skipFlyover(): void {
    if (!this.flyoverActive) return;
    this.flyoverActive = false;
    this.flyoverTween?.stop();
    this.flyoverTween = null;
    this.flyoverTimer?.remove(false);
    this.flyoverTimer = null;

    this.scene.get('hud').events.emit('hud:flyover', { active: false });
    const cb = this.flyoverFinishCb;
    this.flyoverFinishCb = null;
    if (cb) cb();
  }

  private ensureBgmStarted(): void {
    if (this.bgmStarted && bgmEngine.isRunning()) return;
    bgmEngine.start(this.sim.floorsBuilt);
    bgmEngine.setState(this.sim.floorsBuilt, this.sim.isFever);
    this.bgmStarted = bgmEngine.isRunning();
  }

  private createRecordLine(bestFloors: number): void {
    const lobbyTopY = GROUND_Y - PLINTH_HEIGHT - LOBBY_HEIGHT;
    this.recordLineY = lobbyTopY - bestFloors * BLOCK_HEIGHT;

    this.recordLineGraphics = this.add.graphics().setDepth(8);
    this.drawRecordDashedLine(false);

    this.recordLabelContainer = this.add
      .container(GAME_WIDTH - 24, this.recordLineY - 26)
      .setDepth(9);
    this.recordLabelBg = this.add.graphics();
    const remain = Math.max(1, bestFloors + 1 - this.sim.floorsBuilt);
    this.recordLabelText = createCrispText(
      this,
      -18,
      0,
      `▲ 距离个人纪录(${bestFloors}F)还差 ${remain} 层`,
      {
        fontSize: '20px',
        fontStyle: 'bold',
        color: '#ffe074'
      }
    ).setOrigin(1, 0.5);

    this.drawRecordPill(false);
    this.recordLabelContainer.add([this.recordLabelBg, this.recordLabelText]);
  }

  private createSurpassLineForRival(target: SurpassTarget): void {
    const lobbyTopY = GROUND_Y - PLINTH_HEIGHT - LOBBY_HEIGHT;
    this.recordLineY = lobbyTopY - target.rival.floors * BLOCK_HEIGHT;

    if (!this.recordLineGraphics) {
      this.recordLineGraphics = this.add.graphics().setDepth(8);
    }
    this.drawRecordDashedLine(false);

    if (!this.recordLabelContainer) {
      this.recordLabelContainer = this.add
        .container(GAME_WIDTH - 24, this.recordLineY - 26)
        .setDepth(9);
      this.recordLabelBg = this.add.graphics();
      this.recordLabelText = createCrispText(this, -18, 0, '', {
        fontSize: '20px',
        fontStyle: 'bold',
        color: '#ffe074'
      }).setOrigin(1, 0.5);
      this.recordLabelContainer.add([this.recordLabelBg, this.recordLabelText]);
    }
    this.updateSurpassLineVisual(target, false);
  }

  private updateSurpassLineVisual(target: SurpassTarget | null, achievedTop: boolean): void {
    if (!this.recordLabelContainer || !this.recordLabelText) return;
    if (!target) {
      this.drawRecordDashedLine(true);
      this.recordLabelText.setText('👑 已登顶今日全服第 1 名！');
      this.drawRecordPill(true);
      return;
    }
    const lobbyTopY = GROUND_Y - PLINTH_HEIGHT - LOBBY_HEIGHT;
    this.recordLineY = lobbyTopY - target.rival.floors * BLOCK_HEIGHT;
    this.recordLabelContainer.y = this.recordLineY - 26;
    this.drawRecordDashedLine(achievedTop);
    const rem = Math.max(1, target.rival.floors + 1 - this.sim.floorsBuilt);
    this.recordLabelText.setText(
      `▲ 距离第${target.targetRank}名【${target.rival.name}】还差 ${rem} 层`
    );
    this.drawRecordPill(achievedTop);
  }

  private drawRecordDashedLine(achieved: boolean): void {
    if (!this.recordLineGraphics) return;
    const g = this.recordLineGraphics;
    g.clear();
    const color = achieved ? 0x6ef2b4 : 0xffd85c;
    const alpha = achieved ? 0.72 : 0.65;
    g.lineStyle(3, color, alpha);

    const startX = -1400;
    const endX = GAME_WIDTH + 1400;
    for (let x = startX; x < endX; x += 36) {
      g.lineBetween(x, this.recordLineY, x + 20, this.recordLineY);
    }
  }

  private drawRecordPill(achieved: boolean): void {
    if (!this.recordLabelBg || !this.recordLabelText) return;
    const w = Math.max(246, Math.ceil(this.recordLabelText.width) + 38);
    const h = 40;
    this.recordLabelBg.clear();
    this.recordLabelBg.fillStyle(achieved ? 0x0b3626 : 0x291d05, 0.84);
    this.recordLabelBg.fillRoundedRect(-w, -h / 2, w, h, 20);
    this.recordLabelBg.lineStyle(2, achieved ? 0x7cf5bd : 0xffe074, 0.86);
    this.recordLabelBg.strokeRoundedRect(-w, -h / 2, w, h, 20);
    this.recordLabelText.setColor(achieved ? '#92ffcb' : '#ffe074');
  }

  private handleDropInput(): void {
    if (this.sim.phase !== 'swinging') return;
    const events = releaseBlock(this.sim);
    this.processSimEvents(events);
  }

  private resetTimeScale(): void {
    if (this.time) {
      this.time.timeScale = 1.0;
    }
    if (this.tweens) {
      this.tweens.timeScale = 1.0;
    }
  }

  private addTrauma(amount: number): void {
    this.trauma = Math.min(1.0, this.trauma + amount);
  }

  private spawnPerfectHorizontalFlash(x: number, seamY: number, blockWidth: number): void {
    const proxy = { p: 0 };
    const maxLen = Math.max(blockWidth * 2.45, GAME_WIDTH * 0.72);
    this.tweens.add({
      targets: proxy,
      p: 1,
      duration: 210,
      ease: 'Cubic.easeOut',
      onUpdate: () => {
        const p = proxy.p;
        const alpha = (1 - p) * 0.95;
        const halfLen = (blockWidth * 0.45 + (maxLen * 0.5 - blockWidth * 0.45) * p);
        const h = Math.max(2, 11 * (1 - p * 0.75));
        this.perfectFlashGraphics.clear();
        this.perfectFlashGraphics.fillStyle(0xffe880, alpha * 0.52);
        this.perfectFlashGraphics.fillRect(x - halfLen, seamY - h, halfLen * 2, h * 2);
        this.perfectFlashGraphics.fillStyle(0xffffff, alpha);
        this.perfectFlashGraphics.fillRect(x - halfLen * 0.85, seamY - h * 0.36, halfLen * 1.7, h * 0.72);
      },
      onComplete: () => {
        this.perfectFlashGraphics.clear();
      }
    });
  }

  private spawnRecordRibbonBurst(worldY: number): void {
    const proxy = { p: 0 };
    const cx = BASE_X + this.sim.cameraScrollX;
    this.tweens.add({
      targets: proxy,
      p: 1,
      duration: 720,
      ease: 'Cubic.easeOut',
      onUpdate: () => {
        const p = proxy.p;
        const alpha = Math.sin(Math.min(1, p / 0.2) * Math.PI * 0.5) * (1 - Math.max(0, (p - 0.55) / 0.45));
        const halfW = GAME_WIDTH * 0.65 * Math.min(1, p * 1.7);
        const bandH = 32 * (1 - p * 0.45);
        this.recordRibbonGraphics.clear();
        this.recordRibbonGraphics.fillStyle(0xffd84d, alpha * 0.42);
        this.recordRibbonGraphics.fillRect(cx - halfW, worldY - bandH, halfW * 2, bandH * 2);
        this.recordRibbonGraphics.fillStyle(0xfff7c2, alpha * 0.85);
        this.recordRibbonGraphics.fillRect(cx - halfW * 0.92, worldY - bandH * 0.3, halfW * 1.84, bandH * 0.6);
      },
      onComplete: () => {
        this.recordRibbonGraphics.clear();
      }
    });
  }

  private spawnVictoryLightPillar(x: number, baseY: number): void {
    const proxy = { p: 0 };
    this.tweens.add({
      targets: proxy,
      p: 1,
      duration: 920,
      ease: 'Cubic.easeOut',
      onUpdate: () => {
        const p = proxy.p;
        const alpha = (1 - p * p) * 0.9;
        const beamW = 86 + p * 210;
        const topY = this.sim.cameraScrollY - 120;
        const beamH = Math.max(240, baseY - topY);
        this.skyPillarGraphics.clear();
        this.skyPillarGraphics.fillStyle(0xffd84d, alpha * 0.28);
        this.skyPillarGraphics.fillRect(x - beamW * 0.5, topY, beamW, beamH);
        this.skyPillarGraphics.fillStyle(0xfff5bd, alpha * 0.58);
        this.skyPillarGraphics.fillRect(x - beamW * 0.24, topY, beamW * 0.48, beamH);
        this.skyPillarGraphics.fillStyle(0xffffff, alpha * 0.85);
        this.skyPillarGraphics.fillRect(x - beamW * 0.08, topY, beamW * 0.16, beamH);
      },
      onComplete: () => {
        this.skyPillarGraphics.clear();
      }
    });
  }

  private triggerVictoryClimaxBurst(x: number, y: number): void {
    // 260ms dramatic slow-mo freeze -> guaranteed restore to 1.0x + explosion!
    this.victorySlowMoTimer = 0.26;
    this.time.timeScale = 0.25;
    this.tweens.timeScale = 0.25;

    this.pendingVictoryExplosion = () => {
      this.resetTimeScale();
      this.addTrauma(0.68);
      haptics.perfect();
      soundEngine.playGrandVictorySymphony();
      this.spawnVictoryLightPillar(x, y + BLOCK_HEIGHT * 0.48);
      this.spawnHorizontalShockwave(x, y + BLOCK_HEIGHT * 0.48, true);

      const fireWave = (dxA: number, dxB: number, dyOffset: number, count: number) => {
        if (this.isShutDown) return;
        const camY = this.sim.cameraScrollY;
        const camX = this.sim.cameraScrollX;
        this.confettiEmitter.explode(count, x, y - 40 - dyOffset);
        this.confettiEmitter.explode(Math.round(count * 0.8), BASE_X + dxA + camX, camY + 380 + dyOffset);
        this.confettiEmitter.explode(Math.round(count * 0.8), BASE_X + dxB + camX, camY + 380 + dyOffset);
        this.goldEmitter.explode(22, x, y - 20);
      };

      // Wave 1 immediate, Waves 2 & 3 staggered fireworks
      fireWave(-210, 210, 0, 48);
      this.time.delayedCall(210, () => fireWave(-260, 260, 90, 40));
      this.time.delayedCall(430, () => fireWave(-160, 160, 150, 36));
    };
  }

  private applyGroundedSquash(
    sprite: Phaser.GameObjects.Image,
    restY: number,
    scaleXMult: number,
    scaleYMult: number,
    duration: number
  ): void {
    const baseScaleX = sprite.scaleX;
    const baseScaleY = sprite.scaleY;
    sprite.setScale(baseScaleX * scaleXMult, baseScaleY * scaleYMult);

    this.tweens.add({
      targets: sprite,
      scaleX: baseScaleX,
      scaleY: baseScaleY,
      duration,
      ease: 'Back.easeOut',
      onUpdate: () => {
        const compressRatio = 1 - sprite.scaleY / baseScaleY;
        sprite.y = restY + compressRatio * BLOCK_HEIGHT * 0.5;
      },
      onComplete: () => {
        sprite.y = restY;
      }
    });
  }

  private spawnHorizontalShockwave(x: number, seamY: number, isFever: boolean): void {
    const proxy = { progress: 0 };
    const startW = BLOCK_WIDTH * 0.9;
    const endW = BLOCK_WIDTH * (isFever ? 3.1 : 2.5);

    this.tweens.add({
      targets: proxy,
      progress: 1,
      duration: 280,
      ease: 'Cubic.easeOut',
      onUpdate: () => {
        const p = proxy.progress;
        const alpha = (1 - p) * (isFever ? 0.95 : 0.78);
        const w = startW + (endW - startW) * p;
        const h = 16 * (1 - p * 0.65);

        const ringColor = isFever
          ? 0xfff0a0
          : this.sim.mode !== 'city'
          ? this.activeTheme.shockwaveColor
          : 0xffe074;
        this.shockwaveGraphics.clear();
        this.shockwaveGraphics.lineStyle(5 * (1 - p * 0.5), ringColor, alpha);
        this.shockwaveGraphics.strokeEllipse(x, seamY, w, Math.max(4, h * 2.2));
        this.shockwaveGraphics.fillStyle(isFever ? 0xfff7cc : ringColor, alpha * 0.42);
        this.shockwaveGraphics.fillEllipse(x, seamY, w * 0.82, Math.max(2, h));
      },
      onComplete: () => {
        this.shockwaveGraphics.clear();
      }
    });
  }

  private checkMilestonesAndRecord(floorsBuilt: number, worldY: number): void {
    const hud = this.scene.get('hud');

    if (this.sim.mode === 'city') {
      if (this.sim.carriedIsRoof && !this.roofBannerShown) {
        this.roofBannerShown = true;
        soundEngine.playMilestone();
        hud.events.emit('hud:banner', {
          kind: 'record',
          title: '最终封顶！',
          subtitle: '稳稳放下专属楼顶即可竣工'
        });
      }
      return;
    }

    if (this.sim.mode === 'daily' && this.dailyChallenge) {
      // 1. Check Daily Challenge Tier achievements (青铜 / 白银 / 黄金 / 钻石)
      for (const tier of this.dailyChallenge.tiers) {
        if (floorsBuilt >= tier.floors && !this.crossedDailyTiers.has(tier.id)) {
          this.crossedDailyTiers.add(tier.id);
          soundEngine.playMilestone();
          hud.events.emit('hud:banner', {
            kind: 'record',
            title: `★ 达成【${tier.name}】段位！`,
            subtitle: `结算额外奖励 +${tier.coinReward} 金币 · +${tier.blueprintShards} 蓝图碎片`
          });
        }
      }

      // 2. Check Live Leaderboard Rival Surpass
      if (this.currentSurpassTarget) {
        if (floorsBuilt > this.currentSurpassTarget.rival.floors) {
          const surpassedName = this.currentSurpassTarget.rival.name;
          const newRank = computeLiveDailyRank(
            this.dailyRivals,
            floorsBuilt,
            this.sim.population
          );
          this.currentSurpassTarget = computeNextSurpassTarget(this.dailyRivals, floorsBuilt);
          soundEngine.playSurpassChime();
          this.addTrauma(0.22);
          this.spawnRecordRibbonBurst(worldY - 24);
          this.goldEmitter.explode(22, BASE_X + this.sim.cameraScrollX, worldY - 30);
          hud.events.emit('hud:record_break');
          hud.events.emit('hud:banner', {
            kind: 'record',
            title: `★ 超越成功！当前第 ${newRank} 名`,
            subtitle: this.currentSurpassTarget
              ? `已超越【${surpassedName}】· 下一目标第${this.currentSurpassTarget.targetRank}名【${this.currentSurpassTarget.rival.name}】`
              : `已超越【${surpassedName}】· 登顶今日全服第 1 名！`
          });
          this.updateSurpassLineVisual(this.currentSurpassTarget, this.currentSurpassTarget === null);
        } else {
          this.updateSurpassLineVisual(this.currentSurpassTarget, false);
        }
      }
      return;
    }

    if (this.initialBestFloors > 0 && !this.recordBroken) {
      if (floorsBuilt > this.initialBestFloors) {
        this.recordBroken = true;
        this.drawRecordDashedLine(true);
        this.recordLabelText?.setText(`★ 已刷新个人纪录 ${floorsBuilt}F！`);
        this.drawRecordPill(true);
        soundEngine.playRecordBreak();
        this.addTrauma(0.32);
        this.spawnRecordRibbonBurst(worldY - 24);
        this.spawnSkyLightPillars(BASE_X + this.sim.cameraScrollX, worldY);

        const camY = this.sim.cameraScrollY;
        this.confettiEmitter.explode(42, BASE_X - 200 + this.sim.cameraScrollX, camY + 320);
        this.confettiEmitter.explode(42, BASE_X + 200 + this.sim.cameraScrollX, camY + 320);
        this.confettiEmitter.explode(36, BASE_X + this.sim.cameraScrollX, worldY - 80);
        this.goldEmitter.explode(28, BASE_X + this.sim.cameraScrollX, worldY - 40);

        hud.events.emit('hud:record_break');
        hud.events.emit('hud:banner', {
          kind: 'record',
          title: '★ 新纪录突破！',
          subtitle: `刷新个人最高 ${floorsBuilt}F · 继续冲向天际！`
        });
      } else {
        const remain = Math.max(1, this.initialBestFloors + 1 - floorsBuilt);
        this.recordLabelText?.setText(
          `▲ 距离个人纪录(${this.initialBestFloors}F)还差 ${remain} 层`
        );
        this.drawRecordPill(false);
      }
    }

    const milestone = LANDMARK_MILESTONES.find((m) => m.floor === floorsBuilt);
    if (milestone && !this.triggeredMilestones.has(milestone.floor)) {
      this.triggeredMilestones.add(milestone.floor);
      soundEngine.playMilestone();
      hud.events.emit('hud:banner', {
        kind: 'milestone',
        title: `${milestone.floor}F · ${milestone.title}`,
        subtitle: `高度达成 ${milestone.meters}m`
      });
    }
  }

  private processSimEvents(events: SimEvent[]): void {
    const hud = this.scene.get('hud');

    for (const ev of events) {
      switch (ev.type) {
        case 'release': {
          soundEngine.playRelease();
          this.slingRecoil = 1.0;
          this.slingSnapAmp = 1.0;
          this.slingSnapTime = 0;

          if (this.sim.falling) {
            this.carriedSprite.setVisible(false);
            const texKey = this.getBlockTextureKey(this.sim.falling);
            this.fallingSprite = this.add
              .image(this.sim.falling.x, this.sim.falling.y, texKey)
              .setDisplaySize(this.sim.falling.width, BLOCK_HEIGHT)
              .setRotation(this.sim.falling.rotation)
              .setDepth(19);
          }
          break;
        }

        case 'land_perfect': {
          const block = this.sim.blocks[ev.floorIndex];
          const texKey = this.getBlockTextureKey(block);
          const sprite = this.fallingSprite
            ? this.fallingSprite
            : this.add.image(ev.x, ev.y, texKey);
          this.fallingSprite = null;

          sprite
            .setTexture(texKey)
            .setPosition(ev.x, ev.y)
            .setRotation(0)
            .setDisplaySize(block.width, BLOCK_HEIGHT)
            .setDepth(10 + ev.floorIndex);
          this.blockSprites.push(sprite);

          soundEngine.playPerfectLand(ev.combo);
          if (ev.isGoldenCrit) {
            soundEngine.playGoldenCritLand(true);
          }
          haptics.perfect();

          if (ev.shieldGained) {
            soundEngine.playShieldGain();
          }

          if (ev.feverActivated) {
            soundEngine.playFeverActivate();
            hud.events.emit('hud:fever', { active: true });
          }
          bgmEngine.setState(ev.floorsBuilt, ev.isFever);
          setShareFloors(ev.floorsBuilt);

          this.spawnPerfectRimGlow(ev.x, ev.y, block.width);
          this.spawnPerfectHorizontalFlash(ev.x, ev.y + BLOCK_HEIGHT * 0.48, block.width);
          this.hitStopTimer = ev.isToppedOut ? 0 : HIT_STOP_DURATION;
          const runImpactBurst = () => {
            this.applyGroundedSquash(sprite, ev.y, 1.12, 0.88, 175);
            this.spawnHorizontalShockwave(
              ev.x,
              ev.y + BLOCK_HEIGHT * 0.48,
              ev.isFever || ev.isGoldenCrit
            );
            if (ev.combo >= 5 || ev.isGoldenCrit) {
              this.spawnSkyLightPillars(ev.x, ev.y + BLOCK_HEIGHT * 0.48);
            }
            const goldCount = ev.isGoldenCrit ? 28 : 14;
            this.goldEmitter.explode(goldCount, ev.x, ev.y + BLOCK_HEIGHT * 0.48);
            this.goldEmitter.explode(10, ev.x - block.width * 0.44, ev.y + BLOCK_HEIGHT * 0.48);
            this.goldEmitter.explode(10, ev.x + block.width * 0.44, ev.y + BLOCK_HEIGHT * 0.48);
            if (ev.isGoldenCrit) {
              this.sparkEmitter.explode(22, ev.x, ev.y);
              this.confettiEmitter.explode(24, ev.x, ev.y - 24);
            }
            this.dustEmitter.explode(6, ev.x - block.width * 0.42, ev.y + BLOCK_HEIGHT * 0.48);
            this.dustEmitter.explode(6, ev.x + block.width * 0.42, ev.y + BLOCK_HEIGHT * 0.48);
            this.addTrauma((ev.isGoldenCrit ? 0.34 : 0.26) + Math.min(0.18, ev.combo * 0.02));
          };
          if (ev.isToppedOut) {
            runImpactBurst();
            this.triggerVictoryClimaxBurst(ev.x, ev.y);
          } else {
            this.pendingImpactBurst = runImpactBurst;
          }

          if (ev.isBonus) {
            this.confettiEmitter.explode(18, ev.x, ev.y - 24);
            this.confettiEmitter.explode(10, ev.x - 140, ev.y - 60);
            this.confettiEmitter.explode(10, ev.x + 140, ev.y - 60);
          }
          if (ev.healedLife) {
            soundEngine.playHealChime();
            haptics.heal();
            hud.events.emit('hud:heal_heart', {
              screenX: ev.x - this.sim.cameraScrollX,
              screenY: ev.y - this.sim.cameraScrollY,
              lifeIndex: Math.max(0, this.sim.lives - 1)
            });
          }

          if (ev.enteredFinalSprint) {
            soundEngine.playSprintAlarm();
            hud.events.emit('hud:banner', {
              kind: 'sprint',
              title: '⚡ 最后 3 层 · 封顶冲刺！',
              subtitle: '摆速 +10% · 顶住高空阵风稳稳封顶！'
            });
          }

          this.parachutes.spawnForLanding(ev.floorIndex, ev.y, ev.residentsDelta, true, ev.combo);
          this.checkMilestonesAndRecord(ev.floorsBuilt, ev.y);
          this.emitPowerupsToHud();
          this.syncWindHud();

          hud.events.emit('hud:update', {
            mode: this.sim.mode,
            floors: ev.floorsBuilt,
            targetFloors: this.sim.targetFloors,
            population: ev.population,
            lives: this.sim.lives,
            combo: ev.combo,
            hasShield: this.sim.hasShield,
            isFinalSprint: this.sim.isFinalSprint
          });
          hud.events.emit('hud:feedback', {
            kind: 'perfect',
            combo: ev.combo,
            residentsDelta: ev.residentsDelta,
            isFever: ev.isFever,
            isBonus: ev.isBonus,
            isGoldenCrit: ev.isGoldenCrit,
            healedLife: ev.healedLife,
            shieldGained: ev.shieldGained,
            screenX: ev.x - this.sim.cameraScrollX,
            screenY: ev.y - this.sim.cameraScrollY - 135
          });
          this.evaluateAndNotifyAchievements({
            floorsBuilt: ev.floorsBuilt,
            maxCombo: this.sim.maxCombo,
            perfectInWind: ev.inWind,
            bonusHealed: ev.healedLife
          });
          this.spawnResidentBubble(ev.x, ev.y, block.width, {
            event: 'perfect',
            floorsBuilt: ev.floorsBuilt,
            isFever: ev.isFever,
            isGoldenCrit: ev.isGoldenCrit,
            highDangerSway: getEffectiveInstability(this.sim) >= DANGER_SWAY_THRESHOLD
          });
          this.maybeTriggerBlueprintOffer(ev.floorsBuilt);
          break;
        }

        case 'land_normal': {
          const block = this.sim.blocks[ev.floorIndex];
          const texKey = this.getBlockTextureKey(block);
          const sprite = this.fallingSprite
            ? this.fallingSprite
            : this.add.image(ev.x, ev.y, texKey);
          this.fallingSprite = null;

          sprite
            .setTexture(texKey)
            .setPosition(ev.x, ev.y)
            .setRotation(0)
            .setDisplaySize(block.width, BLOCK_HEIGHT)
            .setDepth(10 + ev.floorIndex);
          this.blockSprites.push(sprite);

          if (ev.feverEnded) {
            hud.events.emit('hud:fever', { active: false });
          }
          bgmEngine.setState(ev.floorsBuilt, false);
          setShareFloors(ev.floorsBuilt);
          haptics.light();

          this.applyGroundedSquash(sprite, ev.y, 1.05, 0.92, 165);

          if (ev.isCloseCall) {
            soundEngine.playCloseCall();
            const dir = ev.dx >= 0 ? 1 : -1;
            const tiltProxy = { angle: 0 };
            this.tweens.add({
              targets: tiltProxy,
              angle: dir * 0.21,
              duration: 110,
              ease: 'Cubic.easeOut',
              onUpdate: () => sprite.setData('extraTilt', tiltProxy.angle),
              onComplete: () => {
                this.tweens.add({
                  targets: tiltProxy,
                  angle: 0,
                  duration: 150,
                  ease: 'Back.easeOut',
                  onUpdate: () => sprite.setData('extraTilt', tiltProxy.angle),
                  onComplete: () => sprite.setData('extraTilt', 0)
                });
              }
            });
            this.addTrauma(0.24);
          } else {
            soundEngine.playNormalLand();
            this.addTrauma(0.15);
          }

          if (ev.isGoldenCrit) {
            soundEngine.playGoldenCritLand(false);
            this.goldEmitter.explode(18, ev.x, ev.y + BLOCK_HEIGHT * 0.42);
            this.sparkEmitter.explode(12, ev.x, ev.y);
          }

          if (ev.isToppedOut) {
            this.triggerVictoryClimaxBurst(ev.x, ev.y);
          } else if (ev.enteredFinalSprint) {
            soundEngine.playSprintAlarm();
            hud.events.emit('hud:banner', {
              kind: 'sprint',
              title: '⚡ 最后 3 层 · 封顶冲刺！',
              subtitle: '摆速 +10% · 顶住高空阵风稳稳封顶！'
            });
          }

          this.dustEmitter.explode(10, ev.x - block.width * 0.42, ev.y + BLOCK_HEIGHT * 0.48);
          this.dustEmitter.explode(10, ev.x + block.width * 0.42, ev.y + BLOCK_HEIGHT * 0.48);

          this.parachutes.spawnForLanding(ev.floorIndex, ev.y, ev.residentsDelta, false, 0);
          this.checkMilestonesAndRecord(ev.floorsBuilt, ev.y);
          this.emitPowerupsToHud();
          this.syncWindHud();

          hud.events.emit('hud:update', {
            mode: this.sim.mode,
            floors: ev.floorsBuilt,
            targetFloors: this.sim.targetFloors,
            population: ev.population,
            lives: this.sim.lives,
            combo: 0,
            hasShield: this.sim.hasShield,
            isFinalSprint: this.sim.isFinalSprint
          });
          hud.events.emit('hud:feedback', {
            kind: ev.isCloseCall ? 'close_call' : 'normal',
            combo: 0,
            residentsDelta: ev.residentsDelta,
            isGoldenCrit: ev.isGoldenCrit,
            screenX: ev.x - this.sim.cameraScrollX,
            screenY: ev.y - this.sim.cameraScrollY - 135
          });
          this.evaluateAndNotifyAchievements({
            floorsBuilt: ev.floorsBuilt
          });
          this.spawnResidentBubble(ev.x, ev.y, block.width, {
            event: ev.isCloseCall ? 'close_call' : 'normal',
            floorsBuilt: ev.floorsBuilt,
            isGoldenCrit: ev.isGoldenCrit,
            highDangerSway: getEffectiveInstability(this.sim) >= DANGER_SWAY_THRESHOLD
          });
          this.maybeTriggerBlueprintOffer(ev.floorsBuilt);
          break;
        }

        case 'miss': {
          if (this.fallingSprite) {
            this.fallingSprite.setDepth(16);
            this.tumblingSprites.push({ sprite: this.fallingSprite });
            this.fallingSprite = null;
          }

          if (ev.feverEnded) {
            hud.events.emit('hud:fever', { active: false });
          }
          bgmEngine.setState(this.sim.floorsBuilt, false);

          if (ev.shieldBroken) {
            const topIdx = this.sim.blocks.length - 1;
            const topX = getBlockWorldX(this.sim, topIdx);
            const topY = this.sim.blocks[topIdx].y;
            soundEngine.playShieldBreak();
            haptics.perfect();
            this.spawnShieldShatter(topX, topY);
            this.addTrauma(0.22);
            this.emitPowerupsToHud();
            this.syncWindHud();

            hud.events.emit('hud:update', {
              mode: this.sim.mode,
              floors: this.sim.floorsBuilt,
              targetFloors: this.sim.targetFloors,
              population: this.sim.population,
              lives: ev.livesRemaining,
              combo: 0,
              hasShield: false
            });
            hud.events.emit('hud:feedback', {
              kind: 'shield_block',
              combo: 0,
              residentsDelta: 0,
              screenX: topX - this.sim.cameraScrollX,
              screenY: topY - this.sim.cameraScrollY - 125
            });
            this.spawnResidentBubble(topX, topY, this.sim.blocks[topIdx]?.width ?? BLOCK_WIDTH, {
              event: 'shield_block',
              floorsBuilt: this.sim.floorsBuilt
            });
            break;
          }

          haptics.miss();

          if (ev.grazed) {
            const dir = ev.dx >= 0 ? 1 : -1;
            const cornerX = ev.x - dir * BLOCK_WIDTH * 0.42;
            const cornerY = ev.y + BLOCK_HEIGHT * 0.46;
            this.dustEmitter.explode(12, cornerX, cornerY);
            this.sparkEmitter.explode(16, cornerX, cornerY);
            this.shardEmitter.explode(12, cornerX, cornerY);
            soundEngine.playSparkScrape();
          }

          this.addTrauma(0.38);
          soundEngine.playMissFall(ev.grazed);
          this.emitPowerupsToHud();
          this.syncWindHud();

          hud.events.emit('hud:update', {
            mode: this.sim.mode,
            floors: this.sim.floorsBuilt,
            targetFloors: this.sim.targetFloors,
            population: this.sim.population,
            lives: ev.livesRemaining,
            combo: 0,
            hasShield: this.sim.hasShield
          });
          hud.events.emit('hud:feedback', {
            kind: 'miss',
            combo: 0,
            residentsDelta: 0,
            screenX: BASE_X,
            screenY: ev.y - this.sim.cameraScrollY - 120
          });
          break;
        }

        case 'next_ready': {
          const nextTex = this.getBlockTextureKey({
            themeIndex: this.sim.carriedThemeIndex,
            isGold: this.sim.carriedIsGold || this.sim.carriedIsGoldenCrit,
            isRoof: this.sim.carriedIsRoof,
            isSkyLobby: this.sim.carriedIsSkyLobby,
            isBonus: this.sim.carriedIsBonus
          });
          const nextWidth = getEffectiveCarriedWidth(this.sim);
          this.carriedSprite
            .setTexture(nextTex)
            .setDisplaySize(nextWidth, BLOCK_HEIGHT)
            .setVisible(true)
            .setAlpha(0);

          const fastFlow = this.sim.isFever || this.sim.combo >= 2;
          const entryDur = fastFlow ? 105 : 155;
          const fadeDur = fastFlow ? 90 : 130;
          this.carriedEntryOffsetY = fastFlow ? -145 : -180;
          const entryProxy = { y: this.carriedEntryOffsetY };
          this.tweens.add({
            targets: entryProxy,
            y: 0,
            duration: entryDur,
            ease: 'Cubic.easeOut',
            onUpdate: () => {
              this.carriedEntryOffsetY = entryProxy.y;
            },
            onComplete: () => {
              this.carriedEntryOffsetY = 0;
            }
          });
          this.tweens.add({
            targets: this.carriedSprite,
            alpha: 1,
            duration: fadeDur,
            ease: 'Sine.easeOut'
          });

          if (this.sim.carriedIsBonus) {
            hud.events.emit('hud:banner', {
              kind: 'record',
              title: '★ 彩蛋层：完美对齐可回血！',
              subtitle: '空中花园 VIP 景观层 · 完美对齐人口翻倍'
            });
          } else if (
            this.isFirstRun &&
            this.sim.carriedIsGoldenCrit &&
            !this.firstRunCritBannerShown
          ) {
            this.firstRunCritBannerShown = true;
            hud.events.emit('hud:banner', {
              kind: 'record',
              title: '✨ 黄金暴击块来袭！',
              subtitle: '稳稳接住立得 ×2.5 人口与额外金币奖励！'
            });
          }
          break;
        }

        case 'revive_offer': {
          const urgency = computeReviveUrgency({
            mode: ev.mode,
            floorsBuilt: ev.floorsBuilt,
            targetFloors: ev.targetFloors,
            personalBestFloors: this.initialBestFloors,
            daily: this.dailyChallenge,
            nextRival: this.currentSurpassTarget
          });
          hud.events.emit('hud:revive_offer', {
            mode: ev.mode,
            floorsBuilt: ev.floorsBuilt,
            targetFloors: ev.targetFloors,
            population: ev.population,
            maxCombo: ev.maxCombo,
            buildingTier: ev.buildingTier,
            reviveCount: ev.reviveCount,
            maxRevives: ev.maxRevives,
            urgencyHeadline: urgency.headline,
            isUrgent: urgency.isUrgent
          });
          break;
        }

        case 'victory': {
          adManager.recordRoundCompleted();
          const trialBonusActive = this.usingTrialTheme;
          if (this.usingTrialTheme) {
            clearTrialTheme();
            this.usingTrialTheme = false;
          }
          bgmEngine.fadeOut(1.0);
          soundEngine.playCityVictory();

          const camY = this.sim.cameraScrollY;
          this.confettiEmitter.explode(42, BASE_X + this.sim.cameraScrollX, camY + 340);
          this.confettiEmitter.explode(32, BASE_X - 220 + this.sim.cameraScrollX, camY + 480);
          this.confettiEmitter.explode(32, BASE_X + 220 + this.sim.cameraScrollX, camY + 480);

          const victoryCoinsEarned = computeRunSubsidy(
            ev.floorsBuilt,
            this.sim.perfectCount,
            true,
            {
              goldenCritCount: this.sim.goldenCritLandedCount,
              techMods: this.sim.techMods,
              coinMult: this.dailyChallenge?.modifiers.coinMult ?? 1,
              skinTrialBonus: trialBonusActive
            }
          );
          const coinsDeferred = victoryCoinsEarned >= 20;
          if (!coinsDeferred && victoryCoinsEarned > 0) {
            grantCityCoins(victoryCoinsEarned);
          }

          if (this.sim.mode === 'daily' && this.dailyChallenge) {
            const dailySettle = recordDailyChallengeRun(
              this.dailyChallenge,
              ev.floorsBuilt,
              ev.population
            );
            if (dailySettle.bonusCoins > 0) {
              grantCityCoins(dailySettle.bonusCoins);
            }
            const lbSnap = leaderboardProvider.submitScore(
              this.dailyChallenge.dateKey,
              ev.population,
              ev.floorsBuilt
            );
            this.evaluateAndNotifyAchievements({
              floorsBuilt: ev.floorsBuilt,
              maxCombo: this.sim.maxCombo
            });
            const dailyStars: 1 | 2 | 3 =
              this.sim.maxCombo >= 5 || this.sim.lives >= this.dailyChallenge.modifiers.initialLives
                ? 3
                : this.sim.maxCombo >= 3
                ? 2
                : 1;
            const towerBlocks = this.snapshotTowerBlocks();
            const inspectionReport = this.buildInspectionReport(true);
            const showDailyVictoryModal = () => {
              hud.events.emit('hud:victory', {
                isDaily: true,
                dailyName: this.dailyChallenge!.name,
                dailyDateKey: this.dailyChallenge!.dateKey,
                totalCompletedDays: dailySettle.progress.totalCompletedDays,
                currentStreak: dailySettle.progress.currentStreak,
                dailyTierName: dailySettle.achievedTier?.name ?? null,
                dailyBonusCoins: dailySettle.bonusCoins,
                dailyBonusShards: dailySettle.bonusShards,
                dailyRank: lbSnap.playerRank,
                dailyBeatPercent: lbSnap.beatPercent,
                buildingThemeId: this.activeTheme.id,
                name: this.dailyChallenge!.name,
                floorsBuilt: ev.floorsBuilt,
                targetFloors: ev.targetFloors,
                population: ev.population,
                stars: dailyStars,
                maxCombo: ev.maxCombo,
                coinsEarned: victoryCoinsEarned,
                coinsDeferred,
                skinTrialBonus: trialBonusActive,
                isFirstRun: this.isFirstRun,
                inspectionReport,
                towerBlocks
              });
            };
            this.startAerialFlyover(showDailyVictoryModal);
            break;
          }

          const tier: BuildingTier = ev.buildingTier ?? 'blue';
          const def = BUILDING_DEFS[tier];
          let cityPop: number | undefined;
          if (this.sceneData.row !== undefined && this.sceneData.col !== undefined) {
            const board = readCityBoard();
            const updated = placeBuilding(
              board,
              this.sceneData.row,
              this.sceneData.col,
              tier,
              ev.population,
              ev.maxCombo
            );
            writeCityBoard(updated);
            cityPop = getCityTotalPopulation(updated);
          }

          this.evaluateAndNotifyAchievements({
            floorsBuilt: ev.floorsBuilt,
            maxCombo: this.sim.maxCombo,
            toppedYellowLandmark: tier === 'yellow',
            cityTotalPopulation: cityPop
          });

          const towerBlocks = this.snapshotTowerBlocks();
          const inspectionReport = this.buildInspectionReport(true);
          const showVictoryModal = () => {
            hud.events.emit('hud:victory', {
              tier,
              name: def.name,
              floorsBuilt: ev.floorsBuilt,
              targetFloors: ev.targetFloors,
              population: ev.population,
              stars: computeBuildingStars(tier, ev.population),
              maxCombo: ev.maxCombo,
              coinsEarned: victoryCoinsEarned,
              coinsDeferred,
              skinTrialBonus: trialBonusActive,
              isFirstRun: this.isFirstRun,
              inspectionReport,
              towerBlocks
            });
          };
          this.startAerialFlyover(showVictoryModal);
          break;
        }

        case 'gameover': {
          adManager.recordRoundCompleted();
          const trialBonusActive = this.usingTrialTheme;
          if (this.usingTrialTheme) {
            // Consume the 1-round trial now; this.activeTheme remains valid for settlement poster
            clearTrialTheme();
            this.usingTrialTheme = false;
          }
          bgmEngine.fadeOut(0.85);
          soundEngine.playGameOver();
          const towerBlocks = this.snapshotTowerBlocks();
          const inspectionReport = this.buildInspectionReport(false);
          const coinsEarned = computeRunSubsidy(
            ev.floorsBuilt,
            this.sim.perfectCount,
            false,
            {
              goldenCritCount: this.sim.goldenCritLandedCount,
              techMods: this.sim.techMods,
              coinMult: this.dailyChallenge?.modifiers.coinMult ?? 1,
              skinTrialBonus: trialBonusActive
            }
          );
          const coinsDeferred = coinsEarned >= 20;
          if (!coinsDeferred && coinsEarned > 0) {
            grantCityCoins(coinsEarned);
          }

          const runFailureSequence = (showModal: () => void) => {
            // Preserve the built tower intact and do a brief 0.65s panoramic zoom-out
            if (this.blockSprites.length >= 2) {
              this.startAerialFlyover(showModal, {
                durationMs: 650,
                holdMs: 80,
                label: '✦ 全楼纵览 · 点击任意处直接结算'
              });
            } else {
              showModal();
            }
          };

          if (this.sim.mode === 'daily' && this.dailyChallenge) {
            const dailySettle = recordDailyChallengeRun(
              this.dailyChallenge,
              ev.floorsBuilt,
              ev.population
            );
            if (dailySettle.bonusCoins > 0) {
              grantCityCoins(dailySettle.bonusCoins);
            }
            const lbSnap = leaderboardProvider.submitScore(
              this.dailyChallenge.dateKey,
              ev.population,
              ev.floorsBuilt
            );
            const showDailySettlementModal = () => {
              hud.events.emit('hud:gameover', {
                mode: 'daily',
                buildingThemeId: this.activeTheme.id,
                buildingName: `每日挑战 · ${this.dailyChallenge!.name}`,
                dailyDateKey: this.dailyChallenge!.dateKey,
                dailyTierName: dailySettle.achievedTier?.name ?? null,
                dailyTierColorHex: dailySettle.achievedTier?.colorHex ?? '#9dbbe0',
                dailyBonusCoins: dailySettle.bonusCoins,
                dailyBonusShards: dailySettle.bonusShards,
                dailyRank: lbSnap.playerRank,
                dailyBeatPercent: lbSnap.beatPercent,
                dailyAboveName: lbSnap.aboveEntry?.name ?? null,
                dailyAboveGap:
                  lbSnap.aboveEntry && lbSnap.playerEntry
                    ? Math.max(1, lbSnap.aboveEntry.floors + 1 - lbSnap.playerEntry.floors)
                    : null,
                floorsBuilt: ev.floorsBuilt,
                targetFloors: this.sim.targetFloors,
                population: ev.population,
                maxCombo: ev.maxCombo,
                bestFloors: dailySettle.dayRecord.bestFloors,
                bestPopulation: dailySettle.dayRecord.bestScore,
                isNewBest: false,
                coinsEarned,
                coinsDeferred,
                skinTrialBonus: trialBonusActive,
                isFirstRun: this.isFirstRun,
                inspectionReport,
                towerBlocks
              });
            };
            runFailureSequence(showDailySettlementModal);
          } else if (this.sim.mode === 'city') {
            const tier = this.sim.buildingTier ?? 'blue';
            const def = BUILDING_DEFS[tier];
            const showCityFailModal = () => {
              hud.events.emit('hud:gameover', {
                mode: 'city',
                buildingTier: tier,
                buildingName: `${def.shortName} · ${def.name}`,
                floorsBuilt: ev.floorsBuilt,
                targetFloors: this.sim.targetFloors,
                population: ev.population,
                maxCombo: ev.maxCombo,
                bestFloors: 0,
                bestPopulation: 0,
                isNewBest: false,
                coinsEarned,
                coinsDeferred,
                skinTrialBonus: trialBonusActive,
                isFirstRun: this.isFirstRun,
                inspectionReport,
                towerBlocks
              });
            };
            runFailureSequence(showCityFailModal);
          } else {
            const prevBest = readBestRecord();
            const bestFloors = Math.max(prevBest.bestFloors, ev.floorsBuilt);
            const bestPopulation = Math.max(prevBest.bestPopulation, ev.population);
            const isNewBest =
              ev.floorsBuilt > prevBest.bestFloors || ev.population > prevBest.bestPopulation;

            if (isNewBest) {
              writeBestRecord({ bestFloors, bestPopulation });
            }

            const bpSummary = formatBlueprintBuildSummary(this.sim.blueprintStacks).line;
            const showGameOverModal = () => {
              hud.events.emit('hud:gameover', {
                mode: 'quick',
                buildingThemeId: this.activeTheme.id,
                floorsBuilt: ev.floorsBuilt,
                population: ev.population,
                maxCombo: ev.maxCombo,
                bestFloors,
                bestPopulation,
                isNewBest,
                coinsEarned,
                coinsDeferred,
                skinTrialBonus: trialBonusActive,
                isFirstRun: this.isFirstRun,
                blueprintSummary: bpSummary,
                inspectionReport,
                towerBlocks
              });
            };

            runFailureSequence(showGameOverModal);
          }
          break;
        }
      }
    }
  }

  private snapshotTowerBlocks() {
    return this.sim.blocks.map((b) => ({
      floorIndex: b.floorIndex,
      relOffsetX: b.relOffsetX,
      width: b.width,
      height: b.height,
      themeIndex: b.themeIndex,
      isGold: b.isGold,
      isRoof: b.isRoof,
      isSkyLobby: b.isSkyLobby,
      isBonus: b.isBonus
    }));
  }

  private spawnPerfectRimGlow(x: number, y: number, blockWidth: number = BLOCK_WIDTH): void {
    const proxy = { alpha: 1, expand: 0 };
    const halfW = blockWidth / 2;
    const halfH = BLOCK_HEIGHT / 2;

    this.tweens.add({
      targets: proxy,
      alpha: 0,
      expand: 24,
      duration: 340,
      ease: 'Cubic.easeOut',
      onUpdate: () => {
        this.goldFlashGraphics.clear();
        this.goldFlashGraphics.lineStyle(6, 0xffe074, proxy.alpha);
        this.goldFlashGraphics.strokeRect(
          x - halfW - proxy.expand * 0.5,
          y - halfH - proxy.expand * 0.25,
          blockWidth + proxy.expand,
          BLOCK_HEIGHT + proxy.expand * 0.5
        );
        this.goldFlashGraphics.fillStyle(0xfff5c0, proxy.alpha * 0.24);
        this.goldFlashGraphics.fillRect(x - halfW, y - halfH, blockWidth, BLOCK_HEIGHT);
      },
      onComplete: () => {
        this.goldFlashGraphics.clear();
      }
    });
  }

  public update(time: number, delta: number): void {
    if (this.userPaused || this.blueprintModalOpen) return;
    const rawDt = Math.min(delta / 1000, 0.05);
    let dt = rawDt;

    // 260ms victory climax slow-motion driven by unscaled real delta -> guaranteed 1.0x restore!
    if (this.victorySlowMoTimer > 0) {
      this.victorySlowMoTimer -= rawDt;
      dt = rawDt * 0.25;
      if (this.victorySlowMoTimer <= 0) {
        this.victorySlowMoTimer = 0;
        const boom = this.pendingVictoryExplosion;
        this.pendingVictoryExplosion = null;
        this.resetTimeScale();
        if (boom) boom();
      }
    }

    if (this.hitStopTimer > 0) {
      this.hitStopTimer -= dt;
      if (this.hitStopTimer <= 0) {
        this.hitStopTimer = 0;
        const burst = this.pendingImpactBurst;
        this.pendingImpactBurst = null;
        if (burst) burst();
      }
    } else if (!this.adBusy && !this.flyoverActive) {
      const events = stepSim(this.sim, dt);
      if (events.length > 0) {
        this.processSimEvents(events);
      }
    }

    for (let i = 0; i < this.blockSprites.length; i++) {
      const sprite = this.blockSprites[i];
      sprite.x = getBlockWorldX(this.sim, i);
      const extraTilt = (sprite.getData('extraTilt') as number | undefined) ?? 0;
      sprite.rotation = getBlockWorldRotation(this.sim, i) + extraTilt;
    }

    if (this.recordLabelContainer) {
      this.recordLabelContainer.x = this.sim.cameraScrollX + GAME_WIDTH - 24;
    }

    if (this.sim.falling && this.fallingSprite) {
      this.windTrailGraphics.clear();
      this.windTrailDirty = true;
      const f = this.sim.falling;
      this.fallingSprite.setPosition(f.x, f.y).setRotation(f.rotation);

      const speedRatio = Math.min(1, Math.max(0, (f.vy - 240) / 1800));
      if (speedRatio > 0.05) {
        const streakLen = 56 + speedRatio * 148;
        const leftX = f.x - BLOCK_WIDTH * 0.44;
        const rightX = f.x + BLOCK_WIDTH * 0.44;
        const topY = f.y - BLOCK_HEIGHT * 0.45;
        this.windTrailGraphics.lineStyle(4, 0xe8f4ff, 0.28 * speedRatio);
        this.windTrailGraphics.lineBetween(leftX, topY, leftX, topY - streakLen);
        this.windTrailGraphics.lineBetween(rightX, topY, rightX, topY - streakLen);
        this.windTrailGraphics.lineStyle(3, 0xffffff, 0.16 * speedRatio);
        this.windTrailGraphics.lineBetween(f.x, topY - 20, f.x, topY - streakLen * 0.72);
      }
    } else if (this.windTrailDirty) {
      this.windTrailGraphics.clear();
      this.windTrailDirty = false;
    }

    for (let i = this.tumblingSprites.length - 1; i >= 0; i--) {
      const simT = this.sim.tumbling[i];
      const visT = this.tumblingSprites[i];
      if (!simT) {
        visT.sprite.destroy();
        this.tumblingSprites.splice(i, 1);
      } else {
        visT.sprite.setPosition(simT.x, simT.y).setRotation(simT.rotation);
      }
    }

    this.parachutes.update(dt, this.sim);

    if (!this.flyoverActive) {
      // Elastic sling recoil & crane rendering
      this.slingRecoil = Math.max(0, this.slingRecoil - dt * 4.5);
      this.slingSnapAmp = Math.max(0, this.slingSnapAmp - dt * 3.8);
      this.slingSnapTime += dt * 34;

      const crane = getCraneGeometry(this.sim);
      const hookRecoilY = -this.slingRecoil * 16;
      const hookY = crane.hookY + hookRecoilY;

      this.hookSprite.setPosition(crane.hookX, hookY).setRotation(-crane.theta * 0.28);

      this.craneGraphics.clear();
      this.craneGraphics.lineStyle(7, 0x1a212b, 0.95);
      this.craneGraphics.lineBetween(crane.pivotX, crane.pivotY, crane.hookX, hookY - 28);
      this.craneGraphics.lineStyle(3, 0x9eb0c4, 0.85);
      this.craneGraphics.lineBetween(crane.pivotX - 1, crane.pivotY, crane.hookX - 1, hookY - 28);

      if (this.sim.phase === 'swinging') {
        const carriedY = crane.blockY + this.carriedEntryOffsetY;
        const activeWidth = getEffectiveCarriedWidth(this.sim);
        this.carriedSprite
          .setPosition(crane.blockX, carriedY)
          .setRotation(crane.theta * 0.12);

        const slingTopY = hookY + 36;
        const attachY = carriedY - BLOCK_HEIGHT / 2 + 4;
        const attachLeftX = crane.blockX - activeWidth * 0.36;
        const attachRightX = crane.blockX + activeWidth * 0.36;

        this.craneGraphics.lineStyle(5, 0x202833, 0.92);
        this.craneGraphics.lineBetween(crane.hookX, slingTopY, attachLeftX, attachY);
        this.craneGraphics.lineBetween(crane.hookX, slingTopY, attachRightX, attachY);

        this.craneGraphics.lineStyle(2, 0xb8c8da, 0.78);
        this.craneGraphics.lineBetween(crane.hookX, slingTopY, attachLeftX, attachY);
        this.craneGraphics.lineBetween(crane.hookX, slingTopY, attachRightX, attachY);

        // Golden Crit Block radiant shimmer + floating micro-tag "暴击 ×2.5"
        if (this.sim.carriedIsGoldenCrit) {
          const pulse = 0.7 + 0.3 * Math.sin(time * 0.014);
          this.goldenCritGraphics.clear();
          this.goldenCritGraphics.lineStyle(4.5, 0xffe46b, 0.85 * pulse);
          this.goldenCritGraphics.strokeRoundedRect(
            crane.blockX - activeWidth / 2 - 5,
            carriedY - BLOCK_HEIGHT / 2 - 5,
            activeWidth + 10,
            BLOCK_HEIGHT + 10,
            8
          );
          // 4 orbiting starlight sparkles around the golden block
          for (let s = 0; s < 4; s++) {
            const ang = time * 0.004 + (s * Math.PI) / 2;
            const sx = crane.blockX + Math.cos(ang) * (activeWidth * 0.56);
            const sy = carriedY + Math.sin(ang) * (BLOCK_HEIGHT * 0.54);
            const r = 5 + 2.5 * Math.sin(time * 0.018 + s * 1.4);
            this.goldenCritGraphics.fillStyle(0xfff9cc, 0.95);
            this.goldenCritGraphics.fillRect(sx - r, sy - 1.5, r * 2, 3);
            this.goldenCritGraphics.fillRect(sx - 1.5, sy - r, 3, r * 2);
          }
          this.goldenCritTag
            .setVisible(true)
            .setPosition(crane.blockX, carriedY - BLOCK_HEIGHT / 2 - 30)
            .setScale(0.96 + 0.06 * pulse);
          this.goldenCritDirty = true;
        } else if (this.goldenCritDirty) {
          this.goldenCritGraphics.clear();
          this.goldenCritTag.setVisible(false);
          this.goldenCritDirty = false;
        }

        // Subtle cyan highlight when Bullet Time slows pendulum over alignment zone
        if (this.sim.bulletTimeActive) {
          const bw = activeWidth;
          const btPulse = 0.55 + 0.35 * Math.sin(time * 0.016);
          this.bulletTimeGraphics.clear();
          this.bulletTimeGraphics.lineStyle(4, 0x62f5ff, 0.52 * btPulse);
          this.bulletTimeGraphics.strokeRoundedRect(
            crane.blockX - bw / 2 - 6,
            carriedY - BLOCK_HEIGHT / 2 - 5,
            bw + 12,
            BLOCK_HEIGHT + 10,
            10
          );
          this.bulletTimeGraphics.lineStyle(2, 0xc8fbff, 0.35 * btPulse);
          this.bulletTimeGraphics.lineBetween(
            crane.blockX,
            carriedY + BLOCK_HEIGHT / 2 + 6,
            crane.blockX,
            getTopSurfaceY(this.sim) - 8
          );
          this.bulletTimeDirty = true;
        } else if (this.bulletTimeDirty) {
          this.bulletTimeGraphics.clear();
          this.bulletTimeDirty = false;
        }
      } else {
        if (this.goldenCritDirty) {
          this.goldenCritGraphics.clear();
          this.goldenCritTag.setVisible(false);
          this.goldenCritDirty = false;
        }
        if (this.bulletTimeDirty) {
          this.bulletTimeGraphics.clear();
          this.bulletTimeDirty = false;
        }
        if (this.sim.phase === 'reloading' || this.sim.phase === 'falling') {
          // Elastic damped spring recoil on loose twin slings
          const slingTopY = hookY + 36;
          const springY = 26 - Math.sin(this.slingSnapTime) * this.slingSnapAmp * 16;
          const swayTail = -crane.theta * 28 + Math.cos(this.slingSnapTime) * this.slingSnapAmp * 18;
          this.craneGraphics.lineStyle(4, 0x27313d, 0.82);
          this.craneGraphics.lineBetween(
            crane.hookX,
            slingTopY,
            crane.hookX - 18 + swayTail,
            slingTopY + Math.max(8, springY)
          );
          this.craneGraphics.lineBetween(
            crane.hookX,
            slingTopY,
            crane.hookX + 18 + swayTail,
            slingTopY + Math.max(8, springY)
          );
        }
      }

      // Crosswind flowing streaks in screen space
      if (this.sim.windDirection !== 0) {
        this.windStreaksGraphics.clear();
        this.windStreaksDirty = true;
        const tSec = time * 0.001;
        this.windStreaksGraphics.lineStyle(3, 0xbef2ff, 0.24);
        for (let i = 0; i < 5; i++) {
          const speed = 440 + (i % 3) * 140;
          const rawX = (tSec * speed * this.sim.windDirection + i * 240) % (GAME_WIDTH + 320);
          const wx = rawX < -160 ? rawX + GAME_WIDTH + 320 : rawX;
          const wy = 240 + ((i * 195) % 860);
          const len = 110 + (i % 3) * 45;
          this.windStreaksGraphics.lineBetween(wx, wy, wx + len * this.sim.windDirection, wy + 10);
        }
      } else if (this.windStreaksDirty) {
        this.windStreaksGraphics.clear();
        this.windStreaksDirty = false;
      }

      // Laser Guide & Stabilizer Anchor Brackets
      const stabilizerActive = this.sim.stabilizeDropsLeft > 0;
      const laserActive = this.sim.laserDropsLeft > 0 && this.sim.phase === 'swinging';
      if (stabilizerActive || laserActive) {
        this.laserGraphics.clear();
        this.laserDirty = true;
      } else if (this.laserDirty) {
        this.laserGraphics.clear();
        this.laserDirty = false;
      }

      if (stabilizerActive) {
        const topIdx = this.sim.blocks.length - 1;
        const topX = getBlockWorldX(this.sim, topIdx);
        const topY = getTopSurfaceY(this.sim);
        const topW = this.sim.blocks[topIdx]?.width ?? BLOCK_WIDTH;
        this.laserGraphics.lineStyle(4, 0x62ebff, 0.72);
        const lx = topX - topW / 2 - 14;
        const rx = topX + topW / 2 + 14;
        this.laserGraphics.lineBetween(lx, topY + 14, lx, topY + 72);
        this.laserGraphics.lineBetween(lx, topY + 14, lx + 12, topY + 14);
        this.laserGraphics.lineBetween(rx, topY + 14, rx, topY + 72);
        this.laserGraphics.lineBetween(rx, topY + 14, rx - 12, topY + 14);
      }

      if (this.sim.laserDropsLeft > 0 && this.sim.phase === 'swinging') {
        const guide = isCraneInPerfectZone(this.sim);
        const flicker = 0.78 + 0.22 * Math.sin(time * 0.025);
        const beamColor = guide.inPerfect ? 0xffe45c : 0x62ebff;
        const beamAlpha = (guide.inPerfect ? 0.96 : 0.68) * flicker;
        const beamWidth = guide.inPerfect ? 5.5 : 3;

        const startX = guide.craneBlockX;
        const endX = guide.predictedLandingX;
        const startY = guide.craneBlockBottomY + 8;
        const endY = guide.topSurfaceY - 6;
        const totalY = Math.max(1, endY - startY);

        this.laserGraphics.lineStyle(beamWidth, beamColor, beamAlpha);
        for (let y = startY; y < endY; y += 26) {
          const segEnd = Math.min(y + 15, endY);
          const p0 = (y - startY) / totalY;
          const p1 = (segEnd - startY) / totalY;
          this.laserGraphics.lineBetween(
            startX + (endX - startX) * p0,
            y,
            startX + (endX - startX) * p1,
            segEnd
          );
        }

        if (guide.inPerfect) {
          this.laserGraphics.fillStyle(0xffe45c, 0.35 * flicker);
          this.laserGraphics.fillCircle(endX, guide.topSurfaceY, 24);
          this.laserGraphics.fillStyle(0xfff7bd, 1);
          this.laserGraphics.fillCircle(endX, guide.topSurfaceY, 9);
        } else {
          this.laserGraphics.fillStyle(0x62ebff, 0.8);
          this.laserGraphics.fillCircle(endX, guide.topSurfaceY, 6);
        }
      }

      // Energy Shield aura around topmost stacked block
      if (this.sim.hasShield && this.blockSprites.length > 0) {
        const topSprite = this.blockSprites[this.blockSprites.length - 1];
        const pulse = 0.72 + 0.28 * Math.sin(time * 0.008);
        const halfW = topSprite.displayWidth * 0.5 + 10;
        const halfH = topSprite.displayHeight * 0.5 + 8;
        const cos = Math.cos(topSprite.rotation);
        const sin = Math.sin(topSprite.rotation);
        const toWorld = (lx: number, ly: number) => ({
          x: topSprite.x + lx * cos - ly * sin,
          y: topSprite.y + lx * sin + ly * cos
        });

        const p0 = toWorld(-halfW, -halfH);
        const p1 = toWorld(halfW, -halfH);
        const p2 = toWorld(halfW, halfH);
        const p3 = toWorld(-halfW, halfH);

        this.shieldGraphics.clear();
        // Outer soft cyan glow
        this.shieldGraphics.lineStyle(11, 0x35d8ff, 0.22 * pulse);
        this.shieldGraphics.beginPath();
        this.shieldGraphics.moveTo(p0.x, p0.y);
        this.shieldGraphics.lineTo(p1.x, p1.y);
        this.shieldGraphics.lineTo(p2.x, p2.y);
        this.shieldGraphics.lineTo(p3.x, p3.y);
        this.shieldGraphics.closePath();
        this.shieldGraphics.strokePath();

        // Crisp inner tech-cyan outline
        this.shieldGraphics.lineStyle(3.8, 0x8ef9ff, 0.92 * pulse);
        this.shieldGraphics.beginPath();
        this.shieldGraphics.moveTo(p0.x, p0.y);
        this.shieldGraphics.lineTo(p1.x, p1.y);
        this.shieldGraphics.lineTo(p2.x, p2.y);
        this.shieldGraphics.lineTo(p3.x, p3.y);
        this.shieldGraphics.closePath();
        this.shieldGraphics.strokePath();

        // Subtle tech corner accents
        const cLen = 22;
        const corners: [number, number, number, number][] = [
          [-halfW, -halfH, 1, 1],
          [halfW, -halfH, -1, 1],
          [halfW, halfH, -1, -1],
          [-halfW, halfH, 1, -1]
        ];
        this.shieldGraphics.lineStyle(5, 0xdbfdff, 0.95);
        for (const [cx, cy, dx, dy] of corners) {
          const a = toWorld(cx, cy + dy * cLen);
          const b = toWorld(cx, cy);
          const c = toWorld(cx + dx * cLen, cy);
          this.shieldGraphics.beginPath();
          this.shieldGraphics.moveTo(a.x, a.y);
          this.shieldGraphics.lineTo(b.x, b.y);
          this.shieldGraphics.lineTo(c.x, c.y);
          this.shieldGraphics.strokePath();
        }
        this.shieldDirty = true;
      } else if (this.shieldDirty) {
        this.shieldGraphics.clear();
        this.shieldDirty = false;
      }

      // High-Danger Sway Warning (instability >= 70%): pulsing soft red warning outline on top block + HUD edge pulse
      const effInst = getEffectiveInstability(this.sim);
      const isDangerSway =
        effInst >= DANGER_SWAY_THRESHOLD &&
        this.blockSprites.length >= 2 &&
        (this.sim.phase === 'swinging' ||
          this.sim.phase === 'falling' ||
          this.sim.phase === 'reloading');
      const dangerIntensity = isDangerSway
        ? Phaser.Math.Clamp((effInst - DANGER_SWAY_THRESHOLD) / (1 - DANGER_SWAY_THRESHOLD) * 0.65 + 0.35, 0, 1)
        : 0;
      if (Math.abs(dangerIntensity - this.lastDangerSent) > 0.06 || (dangerIntensity === 0 && this.lastDangerSent !== 0)) {
        this.lastDangerSent = dangerIntensity;
        this.scene.get('hud').events.emit('hud:danger_sway', { intensity: dangerIntensity });
      }
      if (isDangerSway) {
        const topSprite = this.blockSprites[this.blockSprites.length - 1];
        const pulse = 0.55 + 0.45 * Math.sin(time * 0.015);
        const halfW = topSprite.displayWidth * 0.5 + 8;
        const halfH = topSprite.displayHeight * 0.5 + 7;
        const cos = Math.cos(topSprite.rotation);
        const sin = Math.sin(topSprite.rotation);
        const toW = (lx: number, ly: number) => ({
          x: topSprite.x + lx * cos - ly * sin,
          y: topSprite.y + lx * sin + ly * cos
        });
        const r0 = toW(-halfW, -halfH);
        const r1 = toW(halfW, -halfH);
        const r2 = toW(halfW, halfH);
        const r3 = toW(-halfW, halfH);
        this.dangerSwayGraphics.clear();
        this.dangerSwayGraphics.lineStyle(12, 0xff3856, 0.22 * dangerIntensity * pulse);
        this.dangerSwayGraphics.beginPath();
        this.dangerSwayGraphics.moveTo(r0.x, r0.y);
        this.dangerSwayGraphics.lineTo(r1.x, r1.y);
        this.dangerSwayGraphics.lineTo(r2.x, r2.y);
        this.dangerSwayGraphics.lineTo(r3.x, r3.y);
        this.dangerSwayGraphics.closePath();
        this.dangerSwayGraphics.strokePath();
        this.dangerSwayGraphics.lineStyle(3.5, 0xff6b82, 0.85 * dangerIntensity * pulse);
        this.dangerSwayGraphics.beginPath();
        this.dangerSwayGraphics.moveTo(r0.x, r0.y);
        this.dangerSwayGraphics.lineTo(r1.x, r1.y);
        this.dangerSwayGraphics.lineTo(r2.x, r2.y);
        this.dangerSwayGraphics.lineTo(r3.x, r3.y);
        this.dangerSwayGraphics.closePath();
        this.dangerSwayGraphics.strokePath();
        this.dangerSwayDirty = true;
      } else if (this.dangerSwayDirty) {
        this.dangerSwayGraphics.clear();
        this.dangerSwayDirty = false;
      }

      let shakeX = 0;
      let shakeY = 0;
      if (this.trauma > 0) {
        this.trauma = Math.max(0, this.trauma - 1.65 * dt);
        const shake = this.trauma * this.trauma;
        this.shakeTime += dt * 36;
        shakeX = 20 * shake * Math.sin(this.shakeTime * 1.7);
        shakeY = 14 * shake * Math.sin(this.shakeTime * 2.3);
      }

      this.cameras.main.scrollX = this.vp.baseScrollX + this.sim.cameraScrollX + shakeX;
      this.cameras.main.scrollY = this.vp.baseScrollY + this.sim.cameraScrollY + shakeY;
    }

    const logicalScrollX = this.cameras.main.scrollX - this.vp.baseScrollX;
    const logicalScrollY = this.cameras.main.scrollY - this.vp.baseScrollY;
    const altitude = Math.max(0, -logicalScrollY);
    this.bg.update(altitude, logicalScrollX, time, this.cameras.main.zoom / this.vp.zoom);
  }
}
