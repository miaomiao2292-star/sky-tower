import Phaser from 'phaser';
import { soundEngine } from '../audio/soundEngine.ts';
import { BASE_X, GAME_HEIGHT, GAME_WIDTH, MAX_LIVES } from '../config/constants.ts';
import {
  BLUEPRINT_RARITY_STYLES,
  type BlueprintDef,
  type BlueprintId
} from '../data/blueprints.ts';
import {
  grantCityCoins,
  hasAffordableTechUpgrade,
  readCityEconomy
} from '../data/cityEconomy.ts';
import {
  computeInspectionStatsFromBlocks,
  generateInspectionReport,
  type InspectionReport
} from '../data/inspectionReport.ts';
import { type BuildingThemeId } from '../data/themes.ts';
import { isWeChatMiniGame, sharePosterCanvas } from '../platform/wxAdapter.ts';
import { BUILDING_DEFS, type BuildingTier } from '../rules/cityRules.ts';
import { type GameMode } from '../rules/towerSim.ts';
import { adManager } from '../services/AdManager.ts';
import { refreshCanvasTexture } from '../utils/canvasTexture.ts';
import { createCrispText, getTopSafeInset } from '../utils/ui.ts';
import { applySceneViewport } from '../utils/viewport.ts';
import {
  analyzeTowerStraightness,
  POSTER_HEIGHT,
  POSTER_WIDTH,
  PREVIEW_HEIGHT,
  PREVIEW_WIDTH,
  type PosterBlockSnapshot,
  renderTowerPoster,
  renderTowerPreview,
  type TowerPosterInput,
  type TowerStraightnessAnalysis
} from '../visuals/towerPoster.ts';
import { DailyLeaderboardModal } from '../visuals/leaderboardModal.ts';
import { TechTreeModal } from '../visuals/techTreeModal.ts';

interface HudUpdatePayload {
  mode?: GameMode;
  floors: number;
  targetFloors?: number | null;
  population: number;
  lives: number;
  maxLives?: number;
  combo: number;
  hasShield?: boolean;
  isFinalSprint?: boolean;
  dailyBadge?: string | null;
  dailyAccent?: number | null;
  dailyTitle?: string | null;
}

interface HudPowerupsPayload {
  stabilizeCharges: number;
  stabilizeAdUsed: boolean;
  stabilizeDropsLeft: number;
  laserCharges: number;
  laserAdUsed: boolean;
  laserDropsLeft: number;
}

interface HudFeedbackPayload {
  kind: 'perfect' | 'normal' | 'close_call' | 'miss' | 'shield_block' | 'jack_straighten';
  combo: number;
  residentsDelta: number;
  isFever?: boolean;
  isBonus?: boolean;
  isGoldenCrit?: boolean;
  healedLife?: boolean;
  shieldGained?: boolean;
  screenX?: number;
  screenY?: number;
}

interface BlueprintOfferPayload {
  floorMilestone: number;
  choices: BlueprintDef[];
  stacks: Partial<Record<BlueprintId, number>>;
  rerollUsed: boolean;
}

interface HudBannerPayload {
  kind: 'milestone' | 'record' | 'achievement' | 'theme' | 'sprint';
  title: string;
  subtitle: string;
}

interface ReviveOfferPayload {
  mode: GameMode;
  floorsBuilt: number;
  targetFloors: number | null;
  population: number;
  maxCombo: number;
  buildingTier: BuildingTier | null;
  reviveCount?: number;
  maxRevives?: number;
  urgencyHeadline?: string;
  isUrgent?: boolean;
}

interface GameOverPayload {
  mode?: GameMode;
  buildingTier?: BuildingTier | null;
  buildingThemeId?: BuildingThemeId;
  buildingName?: string;
  dailyDateKey?: string;
  dailyTierName?: string | null;
  dailyTierColorHex?: string;
  dailyBonusCoins?: number;
  dailyBonusShards?: number;
  dailyRank?: number | null;
  dailyBeatPercent?: number;
  dailyAboveName?: string | null;
  dailyAboveGap?: number | null;
  floorsBuilt: number;
  targetFloors?: number | null;
  population: number;
  maxCombo: number;
  bestFloors: number;
  bestPopulation: number;
  isNewBest: boolean;
  coinsEarned?: number;
  coinsDeferred?: boolean;
  skinTrialBonus?: boolean;
  isFirstRun?: boolean;
  blueprintSummary?: string;
  inspectionReport?: InspectionReport;
  towerBlocks?: PosterBlockSnapshot[];
}

interface CityVictoryPayload {
  isDaily?: boolean;
  dailyName?: string;
  dailyDateKey?: string;
  totalCompletedDays?: number;
  currentStreak?: number;
  dailyTierName?: string | null;
  dailyBonusCoins?: number;
  dailyBonusShards?: number;
  dailyRank?: number | null;
  dailyBeatPercent?: number;
  buildingThemeId?: BuildingThemeId;
  tier?: BuildingTier;
  name: string;
  floorsBuilt: number;
  targetFloors: number;
  population: number;
  stars: 1 | 2 | 3;
  maxCombo: number;
  coinsEarned?: number;
  coinsDeferred?: boolean;
  skinTrialBonus?: boolean;
  isFirstRun?: boolean;
  inspectionReport?: InspectionReport;
  towerBlocks?: PosterBlockSnapshot[];
}

function getArchitectTitle(floors: number): string {
  if (floors >= 100) return '太空天际线传奇';
  if (floors >= 60) return '星际天际线大师';
  if (floors >= 40) return '云端摩天宗师';
  if (floors >= 25) return '都市地标建筑师';
  if (floors >= 12) return '新锐超高层设计师';
  if (floors >= 5) return '城市建设者';
  return '见习塔吊工程师';
}

export default class HudScene extends Phaser.Scene {
  private floorText!: Phaser.GameObjects.Text;
  private popText!: Phaser.GameObjects.Text;
  private muteIcon!: Phaser.GameObjects.Graphics;
  private heartGraphics: Phaser.GameObjects.Graphics[] = [];

  private edgeGlowGraphics!: Phaser.GameObjects.Graphics;
  private edgeGlowTween: Phaser.Tweens.Tween | null = null;
  private dangerSwayGraphics!: Phaser.GameObjects.Graphics;
  private dangerSwayTarget = 0;
  private dangerSwayAlpha = 0;
  private topProgressGraphics!: Phaser.GameObjects.Graphics;
  private currentFloors = 0;
  private currentIsFinalSprint = false;
  private vicShimmerGraphics: Phaser.GameObjects.Graphics | null = null;
  private vicShimmerTween: Phaser.Tweens.Tween | null = null;
  private activeRollTweens: Phaser.Tweens.Tween[] = [];

  private feverAuraGraphics!: Phaser.GameObjects.Graphics;
  private feverLinesGraphics!: Phaser.GameObjects.Graphics;
  private feverBadge!: Phaser.GameObjects.Container;
  private feverBadgeTween: Phaser.Tweens.Tween | null = null;
  private feverActive = false;
  private feverAlpha = 0;

  // High-Altitude Wind Badge & Panoramic Flyover Pill
  private windBadge!: Phaser.GameObjects.Container;
  private windBadgeText!: Phaser.GameObjects.Text;
  private windActive = false;
  private flyoverBadge!: Phaser.GameObjects.Container;
  private flyoverBadgeLabel!: Phaser.GameObjects.Text;

  private bannerContainer!: Phaser.GameObjects.Container;
  private bannerBg!: Phaser.GameObjects.Graphics;
  private bannerTitle!: Phaser.GameObjects.Text;
  private bannerSub!: Phaser.GameObjects.Text;
  private bannerQueue: HudBannerPayload[] = [];
  private bannerShowing = false;

  private feedbackContainer!: Phaser.GameObjects.Container;
  private feedbackTitle!: Phaser.GameObjects.Text;
  private feedbackSub!: Phaser.GameObjects.Text;
  private feedbackTween: Phaser.Tweens.Tween | null = null;

  // Bottom Dual Tactical Power-Up Buttons
  private powerupBarContainer!: Phaser.GameObjects.Container;
  private stabBtn!: Phaser.GameObjects.Container;
  private stabBg!: Phaser.GameObjects.Graphics;
  private stabBadgeBg!: Phaser.GameObjects.Graphics;
  private stabBadgeText!: Phaser.GameObjects.Text;
  private laserBtn!: Phaser.GameObjects.Container;
  private laserBg!: Phaser.GameObjects.Graphics;
  private laserBadgeBg!: Phaser.GameObjects.Graphics;
  private laserBadgeText!: Phaser.GameObjects.Text;

  // High-Altitude Rescue Revive Modal (5s Countdown)
  private reviveContainer!: Phaser.GameObjects.Container;
  private reviveSubtitleText!: Phaser.GameObjects.Text;
  private reviveQuotaText!: Phaser.GameObjects.Text;
  private reviveRingGraphics!: Phaser.GameObjects.Graphics;
  private reviveTimerText!: Phaser.GameObjects.Text;
  private reviveAcceptBtn!: Phaser.GameObjects.Container;
  private reviveAcceptBg!: Phaser.GameObjects.Graphics;
  private reviveAcceptLabel!: Phaser.GameObjects.Text;
  private currentReviveFloors = 0;
  private isShutDown = false;
  private reviveVisible = false;
  private reviveCountdown = 5.0;
  private reviveAdPending = false;
  private settlementNavBusy = false;

  // V2.3 Settlement 3x Coin Claim, Tech Guide & Daily Leaderboard
  private settlementBaseCoins = 0;
  private settlementCoinsClaimed = true;
  private settlementTripleBusy = false;
  private settlementIsFirstRun = false;
  private settlementDailyDateKey = '';
  private techModal!: TechTreeModal;
  private leaderboardModal!: DailyLeaderboardModal;

  // Game Over / Failure modal
  private gameOverContainer!: Phaser.GameObjects.Container;
  private goTitleText!: Phaser.GameObjects.Text;
  private goRankText!: Phaser.GameObjects.Text;
  private goHeightText!: Phaser.GameObjects.Text;
  private goPopText!: Phaser.GameObjects.Text;
  private goComboText!: Phaser.GameObjects.Text;
  private goRecordText!: Phaser.GameObjects.Text;
  private goCoinsText!: Phaser.GameObjects.Text;
  private goBlueprintText!: Phaser.GameObjects.Text;
  private goInspectTitle!: Phaser.GameObjects.Text;
  private goInspectComment!: Phaser.GameObjects.Text;
  private goStampContainer!: Phaser.GameObjects.Container;
  private goTripleBtn!: Phaser.GameObjects.Container;
  private goTripleBg!: Phaser.GameObjects.Graphics;
  private goTripleLabel!: Phaser.GameObjects.Text;
  private goDirectClaimBtn!: Phaser.GameObjects.Container;
  private goDirectClaimLabel!: Phaser.GameObjects.Text;
  private goTechGuideBtn!: Phaser.GameObjects.Container;
  private goTechGuideBg!: Phaser.GameObjects.Graphics;
  private goTechGuideLabel!: Phaser.GameObjects.Text;
  private goLeaderboardBtn!: Phaser.GameObjects.Container;
  private goRetryLabel!: Phaser.GameObjects.Text;
  private goSecondaryLabel!: Phaser.GameObjects.Text;
  private goMode: GameMode = 'quick';
  private gameOverVisible = false;
  private gameOverShownAt = 0;

  // City / Daily Victory modal
  private victoryContainer!: Phaser.GameObjects.Container;
  private vicTitleText!: Phaser.GameObjects.Text;
  private vicBadgeText!: Phaser.GameObjects.Text;
  private vicStarsText!: Phaser.GameObjects.Text;
  private vicHeightText!: Phaser.GameObjects.Text;
  private vicPopText!: Phaser.GameObjects.Text;
  private vicComboText!: Phaser.GameObjects.Text;
  private vicSavedHint!: Phaser.GameObjects.Text;
  private vicInspectTitle!: Phaser.GameObjects.Text;
  private vicInspectText!: Phaser.GameObjects.Text;
  private vicCoinsText!: Phaser.GameObjects.Text;
  private vicStampContainer!: Phaser.GameObjects.Container;
  private vicTripleBtn!: Phaser.GameObjects.Container;
  private vicTripleBg!: Phaser.GameObjects.Graphics;
  private vicTripleLabel!: Phaser.GameObjects.Text;
  private vicDirectClaimBtn!: Phaser.GameObjects.Container;
  private vicDirectClaimLabel!: Phaser.GameObjects.Text;
  private vicTechGuideBtn!: Phaser.GameObjects.Container;
  private vicTechGuideLabel!: Phaser.GameObjects.Text;
  private vicPrimaryLabel!: Phaser.GameObjects.Text;
  private victoryIsDaily = false;
  private victoryVisible = false;
  private victoryShownAt = 0;

  private currentLives = MAX_LIVES;
  private currentMaxLives = MAX_LIVES;
  private currentHasShield = false;
  private shieldIcon!: Phaser.GameObjects.Graphics;
  private dailyBadge!: Phaser.GameObjects.Container;
  private dailyBadgeBg!: Phaser.GameObjects.Graphics;
  private dailyBadgeText!: Phaser.GameObjects.Text;
  private currentDailyTitle = '';
  private currentMode: GameMode = 'quick';
  private currentTargetFloors: number | null = null;
  private topBarY = 16;
  private flyoverActive = false;

  // Pause modal
  private pauseContainer!: Phaser.GameObjects.Container;
  private pauseModeLabel!: Phaser.GameObjects.Text;
  private pauseBlueprintText!: Phaser.GameObjects.Text;
  private pauseExitLabel!: Phaser.GameObjects.Text;
  private pauseVisible = false;

  // Roguelike 3-Choice Blueprint modal (Quick Mode milestones)
  private blueprintContainer!: Phaser.GameObjects.Container;
  private blueprintVisible = false;
  private blueprintRerollPending = false;
  private currentBlueprintSummary = '';

  // Full-tower share poster modal & embedded settlement preview texture
  private posterContainer!: Phaser.GameObjects.Container;
  private posterPreviewImg!: Phaser.GameObjects.Image;
  private posterToastText!: Phaser.GameObjects.Text;
  private posterToastTween: Phaser.Tweens.Tween | null = null;
  private posterCanvasTexture: Phaser.Textures.CanvasTexture | null = null;
  private previewCanvasTexture: Phaser.Textures.CanvasTexture | null = null;
  private posterVisible = false;
  private lastPosterInput: TowerPosterInput | null = null;
  private lastPosterAnalysis: TowerStraightnessAnalysis | null = null;

  constructor() {
    super('hud');
  }

  public init(): void {
    adManager.hideCustomAd(undefined, { destroy: true });
    this.heartGraphics = [];
    this.edgeGlowTween = null;
    this.feverBadgeTween = null;
    this.feverActive = false;
    this.feverAlpha = 0;
    this.windActive = false;
    this.bannerQueue = [];
    this.bannerShowing = false;
    this.feedbackTween = null;
    this.reviveVisible = false;
    this.reviveCountdown = 5.0;
    this.reviveAdPending = false;
    this.settlementNavBusy = false;
    this.settlementBaseCoins = 0;
    this.settlementCoinsClaimed = true;
    this.settlementTripleBusy = false;
    this.settlementIsFirstRun = false;
    this.settlementDailyDateKey = '';
    this.currentReviveFloors = 0;
    this.isShutDown = false;
    this.gameOverVisible = false;
    this.victoryVisible = false;
    this.victoryIsDaily = false;
    this.pauseVisible = false;
    this.blueprintVisible = false;
    this.blueprintRerollPending = false;
    this.currentBlueprintSummary = '';
    this.posterVisible = false;
    this.posterCanvasTexture = null;
    this.previewCanvasTexture = null;
    this.lastPosterInput = null;
    this.lastPosterAnalysis = null;
    this.flyoverActive = false;
    this.currentLives = MAX_LIVES;
    this.currentMaxLives = MAX_LIVES;
    this.currentHasShield = false;
    this.currentDailyTitle = '';
    this.currentMode = 'quick';
    this.currentTargetFloors = null;
  }

  public create(): void {
    applySceneViewport(this);
    this.topBarY = getTopSafeInset(GAME_HEIGHT);
    this.feverAuraGraphics = this.add.graphics().setDepth(4).setAlpha(0).setVisible(false);
    const borderW = 34;
    this.feverAuraGraphics.fillGradientStyle(0xffe178, 0xffe178, 0xffb830, 0xffb830, 1, 0, 1, 0);
    this.feverAuraGraphics.fillRect(0, 0, borderW, GAME_HEIGHT);
    this.feverAuraGraphics.fillGradientStyle(0xffe178, 0xffe178, 0xffb830, 0xffb830, 0, 1, 0, 1);
    this.feverAuraGraphics.fillRect(GAME_WIDTH - borderW, 0, borderW, GAME_HEIGHT);
    this.feverAuraGraphics.fillGradientStyle(
      0xffe178,
      0xffe178,
      0xffb830,
      0xffb830,
      0.85,
      0.85,
      0,
      0
    );
    this.feverAuraGraphics.fillRect(0, 0, GAME_WIDTH, 26);
    this.feverAuraGraphics.fillGradientStyle(
      0xffe178,
      0xffe178,
      0xffb830,
      0xffb830,
      0,
      0,
      0.85,
      0.85
    );
    this.feverAuraGraphics.fillRect(0, GAME_HEIGHT - 26, GAME_WIDTH, 26);
    this.feverLinesGraphics = this.add.graphics().setDepth(4).setVisible(false);
    this.dangerSwayGraphics = this.add.graphics().setDepth(4).setVisible(false);
    this.dangerSwayGraphics.fillGradientStyle(0xff2e4d, 0xff2e4d, 0xff2e4d, 0xff2e4d, 0.85, 0, 0.85, 0);
    this.dangerSwayGraphics.fillRect(0, 0, 56, GAME_HEIGHT);
    this.dangerSwayGraphics.fillGradientStyle(0xff2e4d, 0xff2e4d, 0xff2e4d, 0xff2e4d, 0, 0.85, 0, 0.85);
    this.dangerSwayGraphics.fillRect(GAME_WIDTH - 56, 0, 56, GAME_HEIGHT);
    this.edgeGlowGraphics = this.add.graphics().setDepth(5);
    this.createTopBar();
    this.createPowerupButtons();
    this.createFeverBadge();
    this.createWindBadge();
    this.createDailyBadge();
    this.createFlyoverBadge();
    this.createSlideBanner();
    this.createFeedbackBanner();
    this.createPauseModal();
    this.createBlueprintModal();
    this.createReviveModal();
    this.createGameOverModal();
    this.createVictoryModal();
    this.createPosterModal();
    this.techModal = new TechTreeModal(this, {
      depth: 62,
      onUpgraded: () => {
        this.refreshSettlementTechGuide();
      },
      onClose: () => {
        if (
          !this.isShutDown &&
          !this.settlementNavBusy &&
          (this.gameOverVisible || this.victoryVisible) &&
          !this.posterVisible &&
          !this.leaderboardModal.isOpen()
        ) {
          void adManager.showCustomAd('result');
        }
      }
    });
    this.leaderboardModal = new DailyLeaderboardModal(this, {
      depth: 62,
      onClose: () => {
        if (
          !this.isShutDown &&
          !this.settlementNavBusy &&
          (this.gameOverVisible || this.victoryVisible) &&
          !this.posterVisible &&
          !this.techModal.isOpen()
        ) {
          void adManager.showCustomAd('result');
        }
      }
    });

    const onReset = (payload: HudUpdatePayload) => {
      this.currentMode = payload.mode ?? 'quick';
      this.currentTargetFloors = payload.targetFloors ?? null;
      this.currentMaxLives = Math.max(1, Math.min(MAX_LIVES, payload.maxLives ?? MAX_LIVES));
      this.currentDailyTitle = payload.dailyTitle ?? '';
      this.setDailyBadge(payload.dailyBadge ?? null, payload.dailyAccent ?? 0xffe066);
      this.flyoverActive = false;
      this.lastPosterInput = null;
      this.lastPosterAnalysis = null;
      this.hideGameOver();
      this.hideVictory();
      this.hidePosterModal(false);
      this.hidePauseModal();
      this.hideBlueprintModal();
      this.hideReviveModal();
      adManager.hideCustomAd(undefined, { destroy: true });
      this.currentBlueprintSummary = '';
      this.powerupBarContainer.setVisible(true);
      this.setFeverActive(false);
      this.dangerSwayTarget = 0;
      this.dangerSwayAlpha = 0;
      this.dangerSwayGraphics.setVisible(false);
      this.currentFloors = payload.floors ?? 0;
      this.currentIsFinalSprint = Boolean(payload.isFinalSprint);
      this.stopRollUpTweens();
      this.windActive = false;
      this.setWindDirection(0);
      this.flyoverBadge.setVisible(false);
      this.bannerQueue = [];
      this.bannerShowing = false;
      this.tweens.killTweensOf(this.bannerContainer);
      this.bannerContainer.setPosition(BASE_X, -110).setAlpha(0);
      this.applyHudValues(payload, false);
    };
    const onUpdate = (payload: HudUpdatePayload) => {
      this.applyHudValues(payload, true);
    };
    const onPowerups = (payload: HudPowerupsPayload) => {
      this.renderPowerupStates(payload);
    };
    const onFeedback = (payload: HudFeedbackPayload) => {
      this.showFloatingFeedback(payload);
      if (payload.kind === 'perfect') {
        this.pulseEdgeGoldGlow(payload.combo);
      }
    };
    const onFever = (payload: { active: boolean }) => {
      this.setFeverActive(payload.active);
    };
    const onDangerSway = (payload: { intensity: number }) => {
      this.dangerSwayTarget = Phaser.Math.Clamp(payload.intensity ?? 0, 0, 1);
    };
    const onRecordBreak = () => {
      this.pulseEdgeGoldGlow(8);
    };
    const onWind = (payload: { direction: -1 | 0 | 1 }) => {
      this.setWindDirection(payload.direction);
    };
    const onHealHeart = (payload: { screenX: number; screenY: number; lifeIndex: number }) => {
      this.playHealHeartFlight(payload.screenX, payload.screenY, payload.lifeIndex);
    };
    const onFlyover = (payload: { active: boolean; label?: string }) => {
      this.flyoverActive = payload.active;
      if (payload.label) {
        this.flyoverBadgeLabel.setText(payload.label);
      } else {
        this.flyoverBadgeLabel.setText('✦ 航拍全景展示中 · 点击任意处跳过');
      }
      this.flyoverBadge.setVisible(payload.active);
      if (payload.active) {
        this.hidePauseModal();
        this.powerupBarContainer.setVisible(false);
        this.setFeverActive(false);
        this.setWindDirection(0);
      }
    };
    const onBanner = (payload: HudBannerPayload) => {
      this.enqueueBanner(payload);
    };
    const onReviveOffer = (payload: ReviveOfferPayload) => {
      this.hidePauseModal();
      this.hideBlueprintModal();
      this.setFeverActive(false);
      this.dangerSwayTarget = 0;
      this.dangerSwayAlpha = 0;
      this.dangerSwayGraphics.setVisible(false);
      this.windActive = false;
      this.setWindDirection(0);
      this.powerupBarContainer.setVisible(false);
      this.showReviveModal(payload);
    };
    const onBlueprintOffer = (payload: BlueprintOfferPayload) => {
      this.hidePauseModal();
      this.showBlueprintModal(payload);
    };
    const onBlueprintSummary = (payload: { line: string }) => {
      this.currentBlueprintSummary = payload.line ?? '';
    };
    const onGameOver = (payload: GameOverPayload) => {
      this.hidePauseModal();
      this.hideBlueprintModal();
      this.setFeverActive(false);
      this.dangerSwayTarget = 0;
      this.dangerSwayAlpha = 0;
      this.dangerSwayGraphics.setVisible(false);
      this.windActive = false;
      this.setWindDirection(0);
      this.flyoverBadge.setVisible(false);
      this.hideReviveModal();
      this.powerupBarContainer.setVisible(false);
      this.showGameOver(payload);
    };
    const onVictory = (payload: CityVictoryPayload) => {
      this.hidePauseModal();
      this.hideBlueprintModal();
      this.setFeverActive(false);
      this.dangerSwayTarget = 0;
      this.dangerSwayAlpha = 0;
      this.dangerSwayGraphics.setVisible(false);
      this.windActive = false;
      this.setWindDirection(0);
      this.flyoverBadge.setVisible(false);
      this.hideReviveModal();
      this.powerupBarContainer.setVisible(false);
      this.showVictory(payload);
    };

    this.events.on('hud:reset', onReset);
    this.events.on('hud:update', onUpdate);
    this.events.on('hud:powerups', onPowerups);
    this.events.on('hud:feedback', onFeedback);
    this.events.on('hud:fever', onFever);
    this.events.on('hud:danger_sway', onDangerSway);
    this.events.on('hud:record_break', onRecordBreak);
    this.events.on('hud:wind', onWind);
    this.events.on('hud:heal_heart', onHealHeart);
    this.events.on('hud:flyover', onFlyover);
    this.events.on('hud:banner', onBanner);
    this.events.on('hud:revive_offer', onReviveOffer);
    this.events.on('hud:blueprint_offer', onBlueprintOffer);
    this.events.on('hud:blueprints_summary', onBlueprintSummary);
    this.events.on('hud:gameover', onGameOver);
    this.events.on('hud:victory', onVictory);

    const onSpaceModalAction = () => {
      if (
        this.posterVisible ||
        this.blueprintVisible ||
        this.techModal.isOpen() ||
        this.leaderboardModal.isOpen()
      ) {
        return;
      }
      if (this.victoryVisible && this.time.now - this.victoryShownAt >= 450) {
        if (this.victoryIsDaily) {
          void this.triggerReturnToMenu();
        } else {
          this.triggerReturnToCity();
        }
        return;
      }
      if (this.gameOverVisible && this.time.now - this.gameOverShownAt >= 400) {
        void this.triggerRestart();
      }
    };
    const onEscPause = () => {
      if (this.techModal.isOpen()) {
        this.techModal.close();
        return;
      }
      if (this.leaderboardModal.isOpen()) {
        this.leaderboardModal.close();
        return;
      }
      if (this.posterVisible) {
        this.hidePosterModal();
        return;
      }
      if (
        this.blueprintVisible ||
        this.reviveVisible ||
        this.gameOverVisible ||
        this.victoryVisible ||
        this.flyoverActive
      ) {
        return;
      }
      if (this.pauseVisible) {
        this.closePauseModal(true);
      } else {
        this.openPauseModal();
      }
    };
    this.input.keyboard?.on('keydown-SPACE', onSpaceModalAction);
    this.input.keyboard?.on('keydown-ENTER', onSpaceModalAction);
    this.input.keyboard?.on('keydown-ESC', onEscPause);

    this.events.once('shutdown', () => {
      this.isShutDown = true;
      this.ensureBaseCoinsClaimed();
      adManager.hideCustomAd(undefined, { destroy: true });
      this.events.off('hud:reset', onReset);
      this.events.off('hud:update', onUpdate);
      this.events.off('hud:powerups', onPowerups);
      this.events.off('hud:feedback', onFeedback);
      this.events.off('hud:fever', onFever);
      this.events.off('hud:danger_sway', onDangerSway);
      this.events.off('hud:record_break', onRecordBreak);
      this.events.off('hud:wind', onWind);
      this.stopRollUpTweens();
      this.vicShimmerTween?.stop();
      this.vicShimmerTween = null;
      this.events.off('hud:heal_heart', onHealHeart);
      this.events.off('hud:flyover', onFlyover);
      this.events.off('hud:banner', onBanner);
      this.events.off('hud:revive_offer', onReviveOffer);
      this.events.off('hud:blueprint_offer', onBlueprintOffer);
      this.events.off('hud:blueprints_summary', onBlueprintSummary);
      this.events.off('hud:gameover', onGameOver);
      this.events.off('hud:victory', onVictory);
      this.input.keyboard?.off('keydown-SPACE', onSpaceModalAction);
      this.input.keyboard?.off('keydown-ENTER', onSpaceModalAction);
      this.input.keyboard?.off('keydown-ESC', onEscPause);
    });
  }

  private createTopBar(): void {
    const barX = 28;
    const barY = this.topBarY;
    const barW = GAME_WIDTH - 56; // 844
    const barH = 104;
    const centerY = barY + barH / 2;

    const glassBar = this.add.graphics().setDepth(10);
    glassBar.fillStyle(0x0a1426, 0.62);
    glassBar.fillRoundedRect(barX, barY, barW, barH, 30);
    glassBar.lineStyle(2.5, 0xd8ebff, 0.32);
    glassBar.strokeRoundedRect(barX, barY, barW, barH, 30);
    glassBar.fillStyle(0xffffff, 0.08);
    glassBar.fillRoundedRect(barX + 8, barY + 4, barW - 16, 36, 22);

    glassBar.lineStyle(2, 0xffffff, 0.14);
    glassBar.lineBetween(228, barY + 22, 228, barY + barH - 22);
    glassBar.lineBetween(468, barY + 22, 468, barY + barH - 22);

    this.topProgressGraphics = this.add.graphics().setDepth(12);

    createCrispText(this, 52, barY + 18, '楼层', {
      fontSize: '22px',
      color: '#9dbbe0'
    }).setDepth(11);

    this.floorText = createCrispText(this, 52, barY + 46, '0F', {
      fontSize: '38px',
      fontStyle: 'bold',
      color: '#ffffff'
    }).setDepth(11);

    createCrispText(this, 250, barY + 18, '入驻人口', {
      fontSize: '22px',
      color: '#9dbbe0'
    }).setDepth(11);

    this.popText = createCrispText(this, 250, barY + 46, '0', {
      fontSize: '40px',
      fontStyle: 'bold',
      color: '#ffd875'
    }).setDepth(11);

    for (let i = 0; i < MAX_LIVES; i++) {
      const hg = this.add
        .graphics()
        .setPosition(514 + i * 56, centerY)
        .setDepth(11);
      this.drawHeart(hg, true);
      this.heartGraphics.push(hg);
    }

    this.shieldIcon = this.add
      .graphics()
      .setPosition(674, centerY)
      .setDepth(11)
      .setVisible(false);
    this.drawShieldIcon(this.shieldIcon);

    const muteCenterX = 736;
    const muteBtn = this.add.container(muteCenterX, centerY).setDepth(14);

    const muteBg = this.add.graphics();
    muteBg.fillStyle(0xffffff, 0.12);
    muteBg.fillCircle(0, 0, 32);
    muteBg.lineStyle(2, 0xd8ebff, 0.28);
    muteBg.strokeCircle(0, 0, 32);

    this.muteIcon = this.add.graphics();
    this.drawSpeakerIcon(this.muteIcon, soundEngine.isMuted());

    muteBtn.add([muteBg, this.muteIcon]);
    muteBtn.setSize(70, 70);
    muteBtn.setInteractive({ useHandCursor: true });

    muteBtn.on(
      'pointerdown',
      (
        _pointer: Phaser.Input.Pointer,
        _localX: number,
        _localY: number,
        event: Phaser.Types.Input.EventData
      ) => {
        event.stopPropagation();
        this.registry.set('uiPointerConsumedAt', performance.now());
        soundEngine.unlock();
        const muted = soundEngine.toggleMute();
        this.drawSpeakerIcon(this.muteIcon, muted);
        this.tweens.killTweensOf(muteBtn);
        muteBtn.setScale(1);
        this.tweens.add({ targets: muteBtn, scale: 0.88, duration: 70, yoyo: true });
        if (!muted) soundEngine.playClick();
      }
    );

    const pauseCenterX = 816;
    const pauseBtn = this.add.container(pauseCenterX, centerY).setDepth(14);

    const pauseBg = this.add.graphics();
    pauseBg.fillStyle(0xffffff, 0.12);
    pauseBg.fillCircle(0, 0, 32);
    pauseBg.lineStyle(2, 0xd8ebff, 0.28);
    pauseBg.strokeCircle(0, 0, 32);

    const pauseIcon = this.add.graphics();
    pauseIcon.fillStyle(0xf4f8ff, 1);
    pauseIcon.fillRoundedRect(-11, -13, 7.5, 26, 3);
    pauseIcon.fillRoundedRect(3.5, -13, 7.5, 26, 3);

    pauseBtn.add([pauseBg, pauseIcon]);
    pauseBtn.setSize(70, 70);
    pauseBtn.setInteractive({ useHandCursor: true });

    pauseBtn.on(
      'pointerdown',
      (
        _pointer: Phaser.Input.Pointer,
        _localX: number,
        _localY: number,
        event: Phaser.Types.Input.EventData
      ) => {
        event.stopPropagation();
        this.registry.set('uiPointerConsumedAt', performance.now());
        soundEngine.unlock();
        if (
          this.blueprintVisible ||
          this.reviveVisible ||
          this.gameOverVisible ||
          this.victoryVisible ||
          this.flyoverActive
        ) {
          return;
        }
        soundEngine.playClick();
        this.tweens.killTweensOf(pauseBtn);
        pauseBtn.setScale(1);
        this.tweens.add({ targets: pauseBtn, scale: 0.88, duration: 70, yoyo: true });
        if (this.pauseVisible) {
          this.closePauseModal(true);
        } else {
          this.openPauseModal();
        }
      }
    );
  }

  private createPowerupButtons(): void {
    this.powerupBarContainer = this.add.container(0, 0).setDepth(22);

    // Left: 一键稳楼 (Stabilizer)
    this.stabBtn = this.add.container(108, 1480);
    this.stabBg = this.add.graphics();
    const stabIcon = this.add.graphics();
    this.drawStabilizerIcon(stabIcon);
    const stabLbl = createCrispText(this, 0, 74, '一键稳楼', {
      fontSize: '21px',
      fontStyle: 'bold',
      color: '#d8f6ff'
    })
      .setOrigin(0.5)
      .setShadow(0, 2, 'rgba(0,0,0,0.75)', 5);

    this.stabBadgeBg = this.add.graphics();
    this.stabBadgeText = createCrispText(this, 40, -44, '1', {
      fontSize: '19px',
      fontStyle: 'bold',
      color: '#ffffff'
    }).setOrigin(0.5);

    this.stabBtn.add([this.stabBg, stabIcon, stabLbl, this.stabBadgeBg, this.stabBadgeText]);
    this.stabBtn.setSize(160, 168);
    this.stabBtn.setInteractive({ useHandCursor: true });
    this.stabBtn.on(
      'pointerdown',
      (
        _pointer: Phaser.Input.Pointer,
        _lx: number,
        _ly: number,
        event: Phaser.Types.Input.EventData
      ) => {
        event.stopPropagation();
        this.registry.set('uiPointerConsumedAt', performance.now());
        soundEngine.unlock();
        this.tweens.killTweensOf(this.stabBtn);
        this.stabBtn.setScale(1);
        this.tweens.add({ targets: this.stabBtn, scale: 0.9, duration: 65, yoyo: true });
        this.events.emit('play:use_powerup', { kind: 'stabilize' });
      }
    );

    // Right: 激光瞄准 (Laser Guide)
    this.laserBtn = this.add.container(GAME_WIDTH - 108, 1480);
    this.laserBg = this.add.graphics();
    const laserIcon = this.add.graphics();
    this.drawLaserIcon(laserIcon);
    const laserLbl = createCrispText(this, 0, 74, '激光瞄准', {
      fontSize: '21px',
      fontStyle: 'bold',
      color: '#fff1c2'
    })
      .setOrigin(0.5)
      .setShadow(0, 2, 'rgba(0,0,0,0.75)', 5);

    this.laserBadgeBg = this.add.graphics();
    this.laserBadgeText = createCrispText(this, 40, -44, '1', {
      fontSize: '19px',
      fontStyle: 'bold',
      color: '#ffffff'
    }).setOrigin(0.5);

    this.laserBtn.add([this.laserBg, laserIcon, laserLbl, this.laserBadgeBg, this.laserBadgeText]);
    this.laserBtn.setSize(160, 168);
    this.laserBtn.setInteractive({ useHandCursor: true });
    this.laserBtn.on(
      'pointerdown',
      (
        _pointer: Phaser.Input.Pointer,
        _lx: number,
        _ly: number,
        event: Phaser.Types.Input.EventData
      ) => {
        event.stopPropagation();
        this.registry.set('uiPointerConsumedAt', performance.now());
        soundEngine.unlock();
        this.tweens.killTweensOf(this.laserBtn);
        this.laserBtn.setScale(1);
        this.tweens.add({ targets: this.laserBtn, scale: 0.9, duration: 65, yoyo: true });
        this.events.emit('play:use_powerup', { kind: 'laser' });
      }
    );

    this.powerupBarContainer.add([this.stabBtn, this.laserBtn]);
    this.renderPowerupStates({
      stabilizeCharges: 1,
      stabilizeAdUsed: false,
      stabilizeDropsLeft: 0,
      laserCharges: 1,
      laserAdUsed: false,
      laserDropsLeft: 0
    });
  }

  private drawStabilizerIcon(g: Phaser.GameObjects.Graphics): void {
    g.clear();
    // Cyan gyro-lock reticle & horizontal stabilizer bars
    g.lineStyle(4.2, 0x62ebff, 1);
    g.strokeCircle(0, 0, 22);
    g.lineStyle(4, 0xd4fbff, 0.95);
    g.lineBetween(-32, 0, -14, 0);
    g.lineBetween(14, 0, 32, 0);
    g.lineBetween(0, -30, 0, -14);
    g.lineBetween(0, 14, 0, 30);
    g.fillStyle(0x62ebff, 1);
    g.fillCircle(0, 0, 7);
  }

  private drawLaserIcon(g: Phaser.GameObjects.Graphics): void {
    g.clear();
    // Vertical precision laser crosshair + target dot
    g.lineStyle(3.5, 0xffe066, 0.95);
    g.lineBetween(0, -30, 0, -10);
    g.lineBetween(0, 10, 0, 30);
    g.lineStyle(3, 0x7fd8ff, 0.9);
    g.strokeCircle(0, 0, 20);
    g.lineBetween(-26, 16, 26, 16);
    g.fillStyle(0xffe066, 1);
    g.fillCircle(0, 0, 6);
  }

  private drawVideoPlayBadge(
    g: Phaser.GameObjects.Graphics,
    cx: number,
    cy: number,
    w = 34,
    h = 26
  ): void {
    g.fillStyle(0xffffff, 0.22);
    g.fillRoundedRect(cx - w / 2, cy - h / 2, w, h, 7);
    g.lineStyle(1.6, 0xffffff, 0.72);
    g.strokeRoundedRect(cx - w / 2, cy - h / 2, w, h, 7);
    g.fillStyle(0xffffff, 0.98);
    g.beginPath();
    g.moveTo(cx - 5, cy - 7);
    g.lineTo(cx + 7, cy);
    g.lineTo(cx - 5, cy + 7);
    g.closePath();
    g.fillPath();
  }

  private renderPowerupButtonState(
    _kind: 'stabilize' | 'laser',
    btn: Phaser.GameObjects.Container,
    bg: Phaser.GameObjects.Graphics,
    badgeBg: Phaser.GameObjects.Graphics,
    badgeText: Phaser.GameObjects.Text,
    charges: number,
    adUsed: boolean,
    dropsLeft: number,
    activeColor: number
  ): void {
    const isActive = dropsLeft > 0;
    const isAdRefill = !isActive && charges === 0 && !adUsed;
    const isExhausted = !isActive && charges === 0 && adUsed;
    const freeFallback = isAdRefill && adManager.isFreeFallbackMode('prop_refill');

    bg.clear();
    bg.fillStyle(0x081322, isExhausted ? 0.45 : 0.72);
    bg.fillCircle(0, 0, 56);
    bg.fillStyle(0xffffff, isActive ? 0.16 : 0.08);
    bg.fillCircle(0, -10, 40);

    if (isActive) {
      bg.lineStyle(4.5, activeColor, 1);
      bg.strokeCircle(0, 0, 56);
    } else if (isAdRefill) {
      bg.lineStyle(3.2, freeFallback ? 0x6ce8b8 : 0xffcc4d, 0.88);
      bg.strokeCircle(0, 0, 56);
    } else if (isExhausted) {
      bg.lineStyle(2.5, 0x4d5e73, 0.45);
      bg.strokeCircle(0, 0, 56);
    } else {
      bg.lineStyle(3, 0xd8ebff, 0.45);
      bg.strokeCircle(0, 0, 56);
    }

    btn.setAlpha(isExhausted ? 0.48 : 1);

    badgeBg.clear();
    if (isActive) {
      badgeBg.fillStyle(0x0c8f65, 1);
      badgeBg.fillRoundedRect(14, -60, 52, 32, 16);
      badgeBg.lineStyle(2, 0x9effdb, 0.9);
      badgeBg.strokeRoundedRect(14, -60, 52, 32, 16);
      badgeText.setFontSize('19px').setText(`×${dropsLeft}`).setPosition(40, -44).setColor('#ffffff');
    } else if (charges > 0) {
      badgeBg.fillStyle(0x1f6fd4, 1);
      badgeBg.fillCircle(40, -44, 17);
      badgeBg.lineStyle(2, 0xd8ecff, 0.85);
      badgeBg.strokeCircle(40, -44, 17);
      badgeText.setFontSize('19px').setText(`${charges}`).setPosition(40, -44).setColor('#ffffff');
    } else if (isAdRefill) {
      if (freeFallback) {
        badgeBg.fillStyle(0x168f7a, 1);
        badgeBg.fillRoundedRect(-48, -72, 96, 32, 16);
        badgeBg.lineStyle(2, 0x9effdb, 0.9);
        badgeBg.strokeRoundedRect(-48, -72, 96, 32, 16);
        badgeText.setFontSize('18px').setText('免费+2').setPosition(0, -56).setColor('#ffffff');
      } else {
        badgeBg.fillStyle(0xd98614, 1);
        badgeBg.fillRoundedRect(-58, -72, 116, 32, 16);
        badgeBg.lineStyle(2, 0xffe8a3, 0.94);
        badgeBg.strokeRoundedRect(-58, -72, 116, 32, 16);
        // Crisp mini video play icon inside badge
        badgeBg.fillStyle(0xffffff, 0.98);
        badgeBg.beginPath();
        badgeBg.moveTo(-44, -62);
        badgeBg.lineTo(-33, -56);
        badgeBg.lineTo(-44, -50);
        badgeBg.closePath();
        badgeBg.fillPath();
        badgeText.setFontSize('17px').setText('免费+2').setPosition(11, -56).setColor('#ffffff');
      }
    } else {
      badgeBg.fillStyle(0x2c3847, 1);
      badgeBg.fillRoundedRect(8, -60, 64, 30, 15);
      badgeText.setFontSize('19px').setText('已用').setPosition(40, -45).setColor('#8c9db0');
    }
  }

  private renderPowerupStates(payload: HudPowerupsPayload): void {
    this.renderPowerupButtonState(
      'stabilize',
      this.stabBtn,
      this.stabBg,
      this.stabBadgeBg,
      this.stabBadgeText,
      payload.stabilizeCharges,
      payload.stabilizeAdUsed,
      payload.stabilizeDropsLeft,
      0x5ceeff
    );
    this.renderPowerupButtonState(
      'laser',
      this.laserBtn,
      this.laserBg,
      this.laserBadgeBg,
      this.laserBadgeText,
      payload.laserCharges,
      payload.laserAdUsed,
      payload.laserDropsLeft,
      0xffe066
    );
  }

  private createReviveModal(): void {
    this.reviveContainer = this.add.container(0, 0).setDepth(45).setVisible(false);

    const backdrop = this.add.graphics();
    backdrop.fillStyle(0x050b16, 0.76);
    backdrop.fillRect(0, 0, GAME_WIDTH, GAME_HEIGHT);
    backdrop.setInteractive(
      new Phaser.Geom.Rectangle(0, 0, GAME_WIDTH, GAME_HEIGHT),
      Phaser.Geom.Rectangle.Contains
    );
    backdrop.on(
      'pointerdown',
      (
        _p: Phaser.Input.Pointer,
        _lx: number,
        _ly: number,
        event: Phaser.Types.Input.EventData
      ) => {
        event.stopPropagation();
        this.registry.set('uiPointerConsumedAt', performance.now());
      }
    );

    const cardX = 76;
    const cardY = 390;
    const cardW = GAME_WIDTH - 152; // 748
    const cardH = 770;

    const card = this.add.graphics();
    card.fillStyle(0x0f1d33, 0.95);
    card.fillRoundedRect(cardX, cardY, cardW, cardH, 48);
    card.lineStyle(3.5, 0x6ce8ff, 0.72);
    card.strokeRoundedRect(cardX, cardY, cardW, cardH, 48);
    card.fillStyle(0x6ce8ff, 0.08);
    card.fillRoundedRect(cardX + 12, cardY + 12, cardW - 24, 168, 36);

    const title = createCrispText(this, BASE_X, cardY + 86, '高空救援 · 复活续命', {
      fontSize: '48px',
      fontStyle: 'bold',
      color: '#ffffff'
    }).setOrigin(0.5);

    this.reviveSubtitleText = createCrispText(this, BASE_X, cardY + 148, '', {
      fontSize: '30px',
      fontStyle: 'bold',
      color: '#ffe074',
      align: 'center',
      wordWrap: { width: cardW - 64, useAdvancedWrap: true }
    }).setOrigin(0.5);

    // 5-second countdown ring
    this.reviveRingGraphics = this.add.graphics();
    this.reviveTimerText = createCrispText(this, BASE_X, cardY + 322, '5', {
      fontSize: '74px',
      fontStyle: 'bold',
      color: '#6ce8ff'
    }).setOrigin(0.5);

    const perkBox = this.add.graphics();
    perkBox.fillStyle(0x0c2c38, 0.9);
    perkBox.fillRoundedRect(cardX + 42, cardY + 426, cardW - 84, 78, 22);
    perkBox.lineStyle(2, 0x6ce8ff, 0.6);
    perkBox.strokeRoundedRect(cardX + 42, cardY + 426, cardW - 84, 78, 22);

    const rescueTip = createCrispText(
      this,
      BASE_X,
      cardY + 452,
      '★ 原位复活 + 塔身立即回正 + 赠送 3 层防塌稳定护盾',
      {
        fontSize: '22px',
        fontStyle: 'bold',
        color: '#9cfce8'
      }
    ).setOrigin(0.5);

    this.reviveQuotaText = createCrispText(
      this,
      BASE_X,
      cardY + 484,
      '杜绝复活秒塌 · 留足 1 秒缓冲稳步起飞！',
      {
        fontSize: '19px',
        color: '#b6d2f0'
      }
    ).setOrigin(0.5);

    // Primary CTA: 看视频复活 / 限时免费复活
    this.reviveAcceptBtn = this.add.container(BASE_X, cardY + 574);
    this.reviveAcceptBg = this.add.graphics();
    this.reviveAcceptLabel = createCrispText(this, 0, 0, '看视频复活', {
      fontSize: '36px',
      fontStyle: 'bold',
      color: '#ffffff',
      letterSpacing: 2
    }).setOrigin(0.5);
    this.reviveAcceptBtn.add([this.reviveAcceptBg, this.reviveAcceptLabel]);
    this.refreshReviveAcceptButton(false);
    this.reviveAcceptBtn.setSize(540, 108);
    this.reviveAcceptBtn.setInteractive({ useHandCursor: true });
    this.reviveAcceptBtn.on(
      'pointerdown',
      (
        _pointer: Phaser.Input.Pointer,
        _lx: number,
        _ly: number,
        event: Phaser.Types.Input.EventData
      ) => {
        event.stopPropagation();
        this.registry.set('uiPointerConsumedAt', performance.now());
        if (!this.reviveVisible || this.reviveAdPending) return;
        soundEngine.unlock();
        soundEngine.playClick();
        this.tweens.killTweensOf(this.reviveAcceptBtn);
        this.reviveAcceptBtn.setScale(1);
        this.tweens.add({ targets: this.reviveAcceptBtn, scale: 0.95, duration: 60, yoyo: true });
        void this.handleReviveAcceptTap();
      }
    );

    // Secondary CTA: 放弃并结算
    const declineBtn = this.add.container(BASE_X, cardY + 696);
    const decLbl = createCrispText(this, 0, 0, '放弃并结算', {
      fontSize: '28px',
      color: '#9dbbe0'
    }).setOrigin(0.5);
    declineBtn.add(decLbl);
    declineBtn.setSize(280, 64);
    declineBtn.setInteractive({ useHandCursor: true });
    declineBtn.on(
      'pointerdown',
      (
        _pointer: Phaser.Input.Pointer,
        _lx: number,
        _ly: number,
        event: Phaser.Types.Input.EventData
      ) => {
        event.stopPropagation();
        this.registry.set('uiPointerConsumedAt', performance.now());
        if (!this.reviveVisible || this.reviveAdPending) return;
        soundEngine.playClick();
        this.declineReviveOffer();
      }
    );

    this.reviveContainer.add([
      backdrop,
      card,
      title,
      this.reviveSubtitleText,
      this.reviveRingGraphics,
      this.reviveTimerText,
      perkBox,
      rescueTip,
      this.reviveQuotaText,
      this.reviveAcceptBtn,
      declineBtn
    ]);
  }

  private drawReviveCountdownRing(): void {
    const cx = BASE_X;
    const cy = 390 + 322;
    const radius = 84;
    const g = this.reviveRingGraphics;
    g.clear();

    g.lineStyle(12, 0x1c314f, 0.9);
    g.strokeCircle(cx, cy, radius);

    const ratio = Math.max(0, Math.min(1, this.reviveCountdown / 5));
    const startAngle = -Math.PI / 2;
    const endAngle = startAngle + ratio * Math.PI * 2;
    const ringColor = this.reviveCountdown <= 2 ? 0xff7080 : 0x6ce8ff;

    g.lineStyle(12, ringColor, 1);
    g.beginPath();
    g.arc(cx, cy, radius, startAngle, endAngle, false);
    g.strokePath();

    const secs = Math.max(1, Math.ceil(this.reviveCountdown));
    this.reviveTimerText.setText(`${secs}`).setColor(this.reviveCountdown <= 2 ? '#ff8593' : '#6ce8ff');
  }

  private refreshReviveAcceptButton(loading: boolean): void {
    const freeFallback = adManager.isFreeFallbackMode('revive');
    const g = this.reviveAcceptBg;
    g.clear();
    g.fillStyle(0x13996b, 1);
    g.fillRoundedRect(-270, -54, 540, 108, 54);
    g.lineStyle(3, 0x9effdb, 0.82);
    g.strokeRoundedRect(-270, -54, 540, 108, 54);

    if (loading) {
      this.reviveAcceptLabel.setPosition(0, 0).setText(freeFallback ? '正在复活...' : '加载视频中...');
      return;
    }

    if (freeFallback) {
      this.reviveAcceptLabel.setPosition(0, 0).setText('限时免费复活');
    } else {
      this.drawVideoPlayBadge(g, -118, 0, 38, 28);
      this.reviveAcceptLabel.setPosition(24, 0).setText('看视频复活');
    }
  }

  private showReviveModal(payload: ReviveOfferPayload): void {
    this.reviveVisible = true;
    this.reviveCountdown = 5.0;
    this.reviveAdPending = false;
    this.currentReviveFloors = payload.floorsBuilt;
    this.refreshReviveAcceptButton(false);

    if (payload.urgencyHeadline) {
      this.reviveSubtitleText
        .setText(payload.urgencyHeadline)
        .setColor(payload.isUrgent ? '#ff9f6b' : '#ffe074');
    } else if (payload.mode === 'city' && payload.targetFloors !== null) {
      const remain = Math.max(1, payload.targetFloors - payload.floorsBuilt);
      this.reviveSubtitleText.setText(`距离封顶仅差 ${remain} 层！继续挽救建筑？`).setColor('#ffe074');
    } else {
      this.reviveSubtitleText
        .setText(`已盖至 ${payload.floorsBuilt} 层 · 再冲一波更高纪录！`)
        .setColor('#ffe074');
    }

    const maxRev = payload.maxRevives ?? (payload.mode === 'daily' ? 2 : 1);
    const usedRev = payload.reviveCount ?? 0;
    const remRev = Math.max(1, maxRev - usedRev);
    if (payload.mode === 'daily') {
      this.reviveQuotaText.setText(`每日挑战专属：本局剩余复活次数 ${remRev}/${maxRev} 次`);
    } else {
      this.reviveQuotaText.setText('杜绝复活秒塌 · 留足 1 秒缓冲稳步起飞！');
    }

    this.drawReviveCountdownRing();
    this.reviveContainer.setVisible(true).setAlpha(0);
    this.tweens.add({
      targets: this.reviveContainer,
      alpha: 1,
      duration: 200,
      ease: 'Sine.easeOut'
    });
  }

  private async handleReviveAcceptTap(): Promise<void> {
    if (!this.reviveVisible || this.reviveAdPending) return;
    this.reviveAdPending = true;
    this.refreshReviveAcceptButton(true);
    let rewarded = false;
    try {
      rewarded = await adManager.showRewardedVideo('revive', {
        floorsBuilt: this.currentReviveFloors
      });
    } catch {
      rewarded = false;
    } finally {
      this.reviveAdPending = false;
    }

    // Check shutdown flag instead of scene.isActive('hud') so WeChat onHide doesn't drop callback
    if (this.isShutDown || !this.reviveVisible) return;

    if (rewarded) {
      this.hideReviveModal();
      this.powerupBarContainer.setVisible(true);
      this.events.emit('play:revive_accept');
    } else {
      // Keep revive modal open on early close / load failure so player can retry or decline cleanly
      this.reviveCountdown = Math.max(this.reviveCountdown, 3.0);
      this.refreshReviveAcceptButton(false);
      this.drawReviveCountdownRing();
    }
  }

  private hideReviveModal(): void {
    this.reviveVisible = false;
    this.reviveAdPending = false;
    this.reviveContainer.setVisible(false);
  }

  private declineReviveOffer(): void {
    this.hideReviveModal();
    this.events.emit('play:revive_decline');
  }

  private createFeverBadge(): void {
    this.feverBadge = this.add.container(BASE_X, this.topBarY + 138).setDepth(15).setAlpha(0).setScale(0.75);

    const bg = this.add.graphics();
    bg.fillStyle(0x6b4506, 0.84);
    bg.fillRoundedRect(-124, -24, 248, 48, 24);
    bg.lineStyle(2.5, 0xffe47a, 0.92);
    bg.strokeRoundedRect(-124, -24, 248, 48, 24);
    bg.fillStyle(0xffe78c, 0.16);
    bg.fillRoundedRect(-118, -20, 236, 18, 14);

    const label = createCrispText(this, 0, 0, '★ FEVER ×2 ★', {
      fontSize: '24px',
      fontStyle: 'bold',
      color: '#ffeb99',
      letterSpacing: 2
    }).setOrigin(0.5);

    this.feverBadge.add([bg, label]);
  }

  private createWindBadge(): void {
    this.windBadge = this.add.container(148, this.topBarY + 138).setDepth(15).setAlpha(0);
    const bg = this.add.graphics();
    bg.fillStyle(0x0b2a45, 0.78);
    bg.fillRoundedRect(-114, -22, 228, 44, 22);
    bg.lineStyle(2, 0x7fdcff, 0.75);
    bg.strokeRoundedRect(-114, -22, 228, 44, 22);

    this.windBadgeText = createCrispText(this, 0, 0, '', {
      fontSize: '21px',
      fontStyle: 'bold',
      color: '#b8f2ff'
    }).setOrigin(0.5);

    this.windBadge.add([bg, this.windBadgeText]);
  }

  private createDailyBadge(): void {
    this.dailyBadge = this.add
      .container(GAME_WIDTH - 156, this.topBarY + 138)
      .setDepth(15)
      .setVisible(false);
    this.dailyBadgeBg = this.add.graphics();
    this.dailyBadgeText = createCrispText(this, 0, 0, '', {
      fontSize: '20px',
      fontStyle: 'bold',
      color: '#ffeb99'
    }).setOrigin(0.5);
    this.dailyBadge.add([this.dailyBadgeBg, this.dailyBadgeText]);
  }

  private setDailyBadge(label: string | null, accentColor: number): void {
    if (!label) {
      this.dailyBadge.setVisible(false);
      return;
    }
    this.dailyBadgeBg.clear();
    this.dailyBadgeBg.fillStyle(0x1b1507, 0.84);
    this.dailyBadgeBg.fillRoundedRect(-124, -22, 248, 44, 22);
    this.dailyBadgeBg.lineStyle(2, accentColor, 0.85);
    this.dailyBadgeBg.strokeRoundedRect(-124, -22, 248, 44, 22);
    this.dailyBadgeText.setText(`⚡ ${label}`);
    this.dailyBadge.setVisible(true);
  }

  private setWindDirection(direction: -1 | 0 | 1): void {
    this.windActive = direction !== 0;
    this.tweens.killTweensOf(this.windBadge);
    if (direction === 0) {
      this.tweens.add({
        targets: this.windBadge,
        alpha: 0,
        duration: 180,
        ease: 'Sine.easeOut'
      });
      return;
    }

    this.windBadgeText.setText(direction < 0 ? '← 高空微风' : '高空微风 →');
    this.tweens.add({
      targets: this.windBadge,
      alpha: 1,
      duration: 220,
      ease: 'Sine.easeOut'
    });
  }

  private createFlyoverBadge(): void {
    this.flyoverBadge = this.add.container(BASE_X, GAME_HEIGHT - 86).setDepth(35).setVisible(false);
    const bg = this.add.graphics();
    bg.fillStyle(0x081322, 0.74);
    bg.fillRoundedRect(-240, -28, 480, 56, 28);
    bg.lineStyle(2, 0xcbe3ff, 0.42);
    bg.strokeRoundedRect(-240, -28, 480, 56, 28);

    this.flyoverBadgeLabel = createCrispText(this, 0, 0, '✦ 航拍全景展示中 · 点击任意处跳过', {
      fontSize: '22px',
      fontStyle: 'bold',
      color: '#e8f4ff'
    }).setOrigin(0.5);

    this.flyoverBadge.add([bg, this.flyoverBadgeLabel]);
  }

  private playHealHeartFlight(screenX: number, screenY: number, lifeIndex: number): void {
    const targetHeart = this.heartGraphics[Math.max(0, Math.min(MAX_LIVES - 1, lifeIndex))];
    if (!targetHeart) return;

    const flyHeart = this.add.graphics().setPosition(screenX, screenY).setDepth(38).setScale(1.4);
    this.drawHeart(flyHeart, true);

    this.tweens.add({
      targets: flyHeart,
      x: targetHeart.x,
      y: targetHeart.y,
      scale: 1.0,
      duration: 540,
      ease: 'Cubic.easeInOut',
      onComplete: () => {
        flyHeart.destroy();
        targetHeart.setScale(1.45);
        this.tweens.add({
          targets: targetHeart,
          scale: 1,
          duration: 220,
          ease: 'Back.easeOut'
        });
      }
    });
  }

  private setFeverActive(active: boolean): void {
    if (this.feverActive === active) return;
    this.feverActive = active;

    if (this.feverBadgeTween) {
      this.feverBadgeTween.stop();
      this.feverBadgeTween = null;
    }
    this.tweens.killTweensOf(this.feverBadge);

    if (active) {
      this.feverBadge.setAlpha(0).setScale(0.7);
      this.tweens.add({
        targets: this.feverBadge,
        alpha: 1,
        scale: 1,
        duration: 240,
        ease: 'Back.easeOut',
        onComplete: () => {
          if (!this.feverActive) return;
          this.feverBadgeTween = this.tweens.add({
            targets: this.feverBadge,
            scale: 1.06,
            alpha: 0.86,
            duration: 380,
            yoyo: true,
            repeat: -1,
            ease: 'Sine.easeInOut'
          });
        }
      });
    } else {
      this.tweens.add({
        targets: this.feverBadge,
        alpha: 0,
        scale: 0.82,
        duration: 220,
        ease: 'Sine.easeOut'
      });
    }
  }

  private createSlideBanner(): void {
    this.bannerContainer = this.add.container(BASE_X, -110).setDepth(18).setAlpha(0);
    this.bannerBg = this.add.graphics();
    this.bannerTitle = createCrispText(this, 0, -14, '', {
      fontSize: '30px',
      fontStyle: 'bold',
      color: '#ffffff'
    }).setOrigin(0.5);
    this.bannerSub = createCrispText(this, 0, 20, '', {
      fontSize: '21px',
      color: '#d8ecff'
    }).setOrigin(0.5);

    this.bannerContainer.add([this.bannerBg, this.bannerTitle, this.bannerSub]);
  }

  private enqueueBanner(payload: HudBannerPayload): void {
    this.bannerQueue.push(payload);
    if (!this.bannerShowing) {
      this.showNextBanner();
    }
  }

  private showNextBanner(): void {
    const next = this.bannerQueue.shift();
    if (!next) {
      this.bannerShowing = false;
      return;
    }
    this.bannerShowing = true;

    const isAchievement = next.kind === 'achievement';
    const isTheme = next.kind === 'theme';
    const isRecord = next.kind === 'record';
    const isSprint = next.kind === 'sprint';
    const w = 596;
    const h = 92;
    this.bannerBg.clear();
    this.bannerBg.fillStyle(
      isSprint
        ? 0x3a0e1a
        : isTheme
        ? 0x0b2238
        : isAchievement
        ? 0x221805
        : isRecord
        ? 0x2c1b04
        : 0x0b1c36,
      0.94
    );
    this.bannerBg.fillRoundedRect(-w / 2, -h / 2, w, h, 26);
    this.bannerBg.lineStyle(
      2.8,
      isSprint
        ? 0xff526b
        : isTheme
        ? 0x62f2ff
        : isAchievement
        ? 0xffdf6b
        : isRecord
        ? 0xffe066
        : 0x7fd0ff,
      isSprint || isTheme || isAchievement ? 0.96 : 0.82
    );
    this.bannerBg.strokeRoundedRect(-w / 2, -h / 2, w, h, 26);
    this.bannerBg.fillStyle(0xffffff, 0.09);
    this.bannerBg.fillRoundedRect(-w / 2 + 8, -h / 2 + 4, w - 16, 28, 18);

    this.bannerTitle
      .setText(next.title)
      .setColor(
        isSprint
          ? '#ffd86b'
          : isTheme
          ? '#8cf8ff'
          : isAchievement
          ? '#ffe87c'
          : isRecord
          ? '#ffe678'
          : '#f2f8ff'
      );
    this.bannerSub
      .setText(next.subtitle)
      .setColor(
        isSprint
          ? '#ffd4dc'
          : isTheme
          ? '#d9f8ff'
          : isAchievement
          ? '#fff3c4'
          : isRecord
          ? '#fff2bd'
          : '#9ad4ff'
      );

    const targetY =
      this.feverActive || this.windActive ? this.topBarY + 214 : this.topBarY + 158;
    this.bannerContainer.setPosition(BASE_X, -100).setAlpha(0);
    this.tweens.killTweensOf(this.bannerContainer);

    this.tweens.add({
      targets: this.bannerContainer,
      y: targetY,
      alpha: 1,
      duration: 320,
      ease: 'Back.easeOut',
      onComplete: () => {
        this.tweens.add({
          targets: this.bannerContainer,
          y: -100,
          alpha: 0,
          delay: isAchievement || isTheme ? 2500 : 2050,
          duration: 280,
          ease: 'Cubic.easeIn',
          onComplete: () => this.showNextBanner()
        });
      }
    });
  }

  private drawSpeakerIcon(g: Phaser.GameObjects.Graphics, muted: boolean): void {
    g.clear();
    const bodyColor = muted ? 0x8ea2ba : 0xf4f8ff;

    g.fillStyle(bodyColor, 1);
    g.fillRoundedRect(-18, -7, 9, 14, 2);
    g.beginPath();
    g.moveTo(-10, -7);
    g.lineTo(-1, -14);
    g.lineTo(1, -14);
    g.lineTo(1, 14);
    g.lineTo(-1, 14);
    g.lineTo(-10, 7);
    g.closePath();
    g.fillPath();

    if (muted) {
      g.lineStyle(3.5, 0xff6b7a, 1);
      g.beginPath();
      g.moveTo(6, -8);
      g.lineTo(18, 8);
      g.moveTo(18, -8);
      g.lineTo(6, 8);
      g.strokePath();
    } else {
      g.lineStyle(3.2, 0x8fd0ff, 0.95);
      g.beginPath();
      g.arc(2, 0, 9, -Math.PI * 0.34, Math.PI * 0.34, false);
      g.strokePath();

      g.lineStyle(3.2, 0xc8e8ff, 0.82);
      g.beginPath();
      g.arc(2, 0, 16, -Math.PI * 0.38, Math.PI * 0.38, false);
      g.strokePath();
    }
  }

  private drawShieldIcon(g: Phaser.GameObjects.Graphics): void {
    g.clear();
    // Outer soft glow ring
    g.fillStyle(0x4ef0ff, 0.2);
    g.fillCircle(0, 0, 23);

    // Classic tech shield silhouette
    g.fillStyle(0x168bb8, 0.96);
    g.beginPath();
    g.moveTo(0, -19);
    g.lineTo(15, -13);
    g.lineTo(14, 1);
    g.lineTo(8, 12);
    g.lineTo(0, 19);
    g.lineTo(-8, 12);
    g.lineTo(-14, 1);
    g.lineTo(-15, -13);
    g.closePath();
    g.fillPath();

    // Bright cyan inner facet
    g.fillStyle(0x6bf5ff, 0.55);
    g.beginPath();
    g.moveTo(0, -15);
    g.lineTo(11, -10);
    g.lineTo(10, 0);
    g.lineTo(0, 14);
    g.closePath();
    g.fillPath();

    // Crisp luminous rim
    g.lineStyle(2.6, 0xc2fbff, 1);
    g.beginPath();
    g.moveTo(0, -19);
    g.lineTo(15, -13);
    g.lineTo(14, 1);
    g.lineTo(8, 12);
    g.lineTo(0, 19);
    g.lineTo(-8, 12);
    g.lineTo(-14, 1);
    g.lineTo(-15, -13);
    g.closePath();
    g.strokePath();
  }

  private drawHeart(g: Phaser.GameObjects.Graphics, alive: boolean): void {
    g.clear();
    const fill = alive ? 0xff5a6e : 0x3b485c;
    const stroke = alive ? 0xffb3be : 0x5c6a80;
    const alpha = alive ? 1 : 0.45;

    g.fillStyle(fill, alpha);
    g.lineStyle(2.6, stroke, alpha);
    g.beginPath();
    g.moveTo(0, 14);
    g.lineTo(-18, -4);
    g.arc(-9, -11, 10.4, Math.PI, 0, false);
    g.arc(9, -11, 10.4, Math.PI, 0, false);
    g.lineTo(0, 14);
    g.closePath();
    g.fillPath();
    g.strokePath();
  }

  private pulseEdgeGoldGlow(combo: number): void {
    if (this.edgeGlowTween) {
      this.edgeGlowTween.stop();
      this.edgeGlowTween = null;
    }

    const proxy = { alpha: Math.min(0.65, 0.32 + combo * 0.06) };
    const stripW = 36 + Math.min(28, combo * 6);

    const drawStrips = () => {
      this.edgeGlowGraphics.clear();
      if (proxy.alpha <= 0.01) return;

      this.edgeGlowGraphics.fillGradientStyle(
        0xffe178,
        0xffe178,
        0xffc845,
        0xffc845,
        proxy.alpha,
        0,
        proxy.alpha,
        0
      );
      this.edgeGlowGraphics.fillRect(0, 0, stripW, GAME_HEIGHT);

      this.edgeGlowGraphics.fillGradientStyle(
        0xffe178,
        0xffe178,
        0xffc845,
        0xffc845,
        0,
        proxy.alpha,
        0,
        proxy.alpha
      );
      this.edgeGlowGraphics.fillRect(GAME_WIDTH - stripW, 0, stripW, GAME_HEIGHT);
    };

    drawStrips();
    this.edgeGlowTween = this.tweens.add({
      targets: proxy,
      alpha: 0,
      duration: 420,
      ease: 'Cubic.easeOut',
      onUpdate: drawStrips,
      onComplete: () => {
        this.edgeGlowGraphics.clear();
      }
    });
  }

  private createFeedbackBanner(): void {
    this.feedbackContainer = this.add.container(BASE_X, 860).setDepth(20).setAlpha(0);

    this.feedbackTitle = createCrispText(this, 0, 0, '', {
      fontSize: '56px',
      fontStyle: 'bold',
      color: '#ffe074'
    })
      .setOrigin(0.5)
      .setShadow(0, 6, 'rgba(0, 0, 0, 0.6)', 12);

    this.feedbackSub = createCrispText(this, 0, 52, '', {
      fontSize: '28px',
      fontStyle: 'bold',
      color: '#ffffff'
    })
      .setOrigin(0.5)
      .setShadow(0, 4, 'rgba(0, 0, 0, 0.55)', 8);

    this.feedbackContainer.add([this.feedbackTitle, this.feedbackSub]);
  }

  private showFloatingFeedback(payload: HudFeedbackPayload): void {
    if (payload.kind === 'normal' && !payload.isGoldenCrit) return;

    if (this.feedbackTween) {
      this.feedbackTween.stop();
      this.feedbackTween = null;
    }

    const posX = Phaser.Math.Clamp(payload.screenX ?? BASE_X, 210, GAME_WIDTH - 210);
    const posY = Phaser.Math.Clamp(payload.screenY ?? 880, 640, 1080);

    if (payload.kind === 'perfect') {
      if (payload.isGoldenCrit) {
        this.feedbackTitle
          .setText('暴击完美！')
          .setFontSize(66)
          .setColor('#ffed7a');
        this.feedbackSub
          .setText(
            payload.shieldGained
              ? '暴击 ×2.5 · 获得能量护盾！'
              : `暴击 ×2.5 · +${payload.residentsDelta} 人口 · 晃动大幅平息`
          )
          .setColor('#fff5c4');
      } else {
        const prefix = payload.isFever ? 'FEVER ×2 · ' : '';
        const label = payload.combo > 1 ? `${prefix}PERFECT x${payload.combo}!` : `${prefix}PERFECT!`;
        this.feedbackTitle
          .setText(label)
          .setFontSize(payload.isFever ? 54 : payload.combo > 1 ? 62 : 54)
          .setColor(payload.healedLife ? '#80ffcb' : payload.isFever ? '#ffeb78' : '#ffe270');
        const subText =
          payload.healedLife && payload.shieldGained
            ? '彩蛋层回血 + 能量护盾已充能！'
            : payload.shieldGained
            ? '连击 x7 · 获得能量护盾！'
            : payload.healedLife
            ? '彩蛋层回血！恢复 1 颗红心 · 人口翻倍'
            : payload.isBonus
            ? '空中花园完美入驻 · 人口翻倍'
            : payload.isFever
            ? '流金狂热 · 人口翻倍入驻'
            : '完美对齐 · 楼体稳固';
        this.feedbackSub.setText(subText).setColor(payload.shieldGained ? '#8cf8ff' : '#e6f5ff');
      }
    } else if (payload.kind === 'normal' && payload.isGoldenCrit) {
      this.feedbackTitle.setText('黄金暴击 ×2.5!').setFontSize(54).setColor('#ffe56e');
      this.feedbackSub.setText(`高危窄块接住！+${payload.residentsDelta} 人口`).setColor('#fff3bd');
    } else if (payload.kind === 'shield_block') {
      this.feedbackTitle.setText('护盾抵消！').setFontSize(58).setColor('#72f5ff');
      this.feedbackSub.setText('未扣除红心 · 晃动减半，稳住！').setColor('#d8fbff');
    } else if (payload.kind === 'jack_straighten') {
      this.feedbackTitle.setText('结构压直！').setFontSize(58).setColor('#72f5ff');
      this.feedbackSub.setText('楼体晃动清零 · 顶层 3 层强行归中').setColor('#d8fbff');
    } else if (payload.kind === 'close_call') {
      this.feedbackTitle.setText('惊险稳住!').setFontSize(54).setColor('#ff7b3b');
      this.feedbackSub
        .setText(payload.isGoldenCrit ? '极限接住黄金暴击 ×2.5!' : '差一点就掉下去了!')
        .setColor('#ffe0c2');
    } else {
      this.feedbackTitle.setText('失误! -1 ♥').setFontSize(52).setColor('#ff7080');
      this.feedbackSub.setText('注意观察楼顶晃动节奏').setColor('#ffd4d9');
    }

    this.feedbackContainer.setPosition(posX, posY).setScale(0.75).setAlpha(1);
    this.tweens.killTweensOf(this.feedbackContainer);
    this.tweens.add({
      targets: this.feedbackContainer,
      scale: 1.0,
      duration: 180,
      ease: 'Back.easeOut'
    });

    this.feedbackTween = this.tweens.add({
      targets: this.feedbackContainer,
      y: posY - 76,
      alpha: 0,
      delay: 460,
      duration: 500,
      ease: 'Cubic.easeOut'
    });
  }

  private drawTopProgressBar(pulsePhase = 0): void {
    if (!this.topProgressGraphics) return;
    this.topProgressGraphics.clear();
    if (
      (this.currentMode !== 'city' && this.currentMode !== 'daily') ||
      this.currentTargetFloors === null ||
      this.currentTargetFloors <= 0
    ) {
      return;
    }

    const barX = 56;
    const barY = this.topBarY + 95;
    const barW = GAME_WIDTH - 112;
    const barH = 6;
    const ratio = Phaser.Math.Clamp(this.currentFloors / this.currentTargetFloors, 0, 1);

    this.topProgressGraphics.fillStyle(0xffffff, 0.14);
    this.topProgressGraphics.fillRoundedRect(barX, barY, barW, barH, 3);

    const fillW = Math.max(ratio > 0 ? 12 : 0, Math.round(barW * ratio));
    if (fillW <= 0) return;

    if (this.currentIsFinalSprint) {
      const p = 0.65 + 0.35 * Math.sin(pulsePhase);
      this.topProgressGraphics.fillGradientStyle(0xff425c, 0xffd84d, 0xff425c, 0xffd84d, p, 1, p, 1);
      this.topProgressGraphics.fillRoundedRect(barX, barY - 1, fillW, barH + 2, 4);
    } else {
      this.topProgressGraphics.fillGradientStyle(0x4de8ff, 0xffe074, 0x4de8ff, 0xffe074, 0.9, 0.95, 0.9, 0.95);
      this.topProgressGraphics.fillRoundedRect(barX, barY, fillW, barH, 3);
    }
  }

  private applyHudValues(payload: HudUpdatePayload, animate: boolean): void {
    const mode = payload.mode ?? this.currentMode;
    const target = payload.targetFloors ?? this.currentTargetFloors;
    this.currentFloors = payload.floors;
    if (typeof payload.isFinalSprint === 'boolean') {
      this.currentIsFinalSprint = payload.isFinalSprint;
    } else if ((mode === 'city' || mode === 'daily') && target !== null && target >= 4) {
      const rem = target - payload.floors;
      this.currentIsFinalSprint = rem >= 1 && rem <= 3;
    } else {
      this.currentIsFinalSprint = false;
    }

    if ((mode === 'city' || mode === 'daily') && target !== null) {
      this.floorText.setText(`${payload.floors}/${target}F`);
      this.floorText.setFontSize(target >= 10 ? 32 : 36);
      this.floorText.setColor(
        this.currentIsFinalSprint ? '#ff7a6b' : payload.floors >= target - 1 ? '#ffe074' : '#ffffff'
      );
    } else {
      this.floorText.setText(`${payload.floors}F`);
      this.floorText.setFontSize(38);
      this.floorText.setColor('#ffffff');
    }
    this.drawTopProgressBar(0);

    this.popText.setText(payload.population.toLocaleString());

    if (animate) {
      this.tweens.killTweensOf(this.floorText);
      this.floorText.setScale(1.16);
      this.tweens.add({ targets: this.floorText, scale: 1, duration: 180, ease: 'Back.easeOut' });
    }

    for (let i = 0; i < MAX_LIVES; i++) {
      const hg = this.heartGraphics[i];
      const slotActive = i < this.currentMaxLives;
      hg.setVisible(slotActive);
      if (!slotActive) continue;
      const alive = i < payload.lives;
      this.drawHeart(hg, alive);
      if (animate && !alive && i < this.currentLives) {
        hg.setScale(1.35);
        this.tweens.add({ targets: hg, scale: 1, duration: 240, ease: 'Cubic.easeOut' });
      }
    }
    this.currentLives = payload.lives;

    const nextShield = Boolean(payload.hasShield);
    this.shieldIcon.setVisible(nextShield);
    if (animate && nextShield && !this.currentHasShield) {
      this.tweens.killTweensOf(this.shieldIcon);
      this.shieldIcon.setScale(0.35);
      this.tweens.add({
        targets: this.shieldIcon,
        scale: 1,
        duration: 280,
        ease: 'Back.easeOut'
      });
    } else if (!nextShield) {
      this.tweens.killTweensOf(this.shieldIcon);
      this.shieldIcon.setScale(1);
    }
    this.currentHasShield = nextShield;
  }

  private renderRedStamp(
    container: Phaser.GameObjects.Container,
    stampText: string,
    colorInt: number,
    colorHex: string
  ): void {
    container.removeAll(true);
    const g = this.add.graphics();
    const outerR = 64;
    const innerR = 54;

    // Translucent vermilion ink pad wash
    g.fillStyle(colorInt, 0.14);
    g.fillCircle(0, 0, outerR);

    // Classic double-ring red inspection seal
    g.lineStyle(5, colorInt, 0.94);
    g.strokeCircle(0, 0, outerR);
    g.lineStyle(2, colorInt, 0.85);
    g.strokeCircle(0, 0, innerR);

    // Inner ribbon separator lines
    g.lineStyle(1.8, colorInt, 0.72);
    g.lineBetween(-44, -18, 44, -18);
    g.lineBetween(-44, 18, 44, 18);

    const topLbl = createCrispText(this, 0, -32, '建筑质检', {
      fontSize: '15px',
      fontStyle: 'bold',
      color: colorHex
    }).setOrigin(0.5);

    const mainSize = stampText.length >= 5 ? '20px' : '24px';
    const centerLbl = createCrispText(this, 0, 0, stampText, {
      fontSize: mainSize,
      fontStyle: 'bold',
      color: colorHex
    }).setOrigin(0.5);

    const starsLbl = createCrispText(this, 0, 32, '★ ★ ★', {
      fontSize: '14px',
      fontStyle: 'bold',
      color: colorHex
    }).setOrigin(0.5);

    container.add([g, topLbl, centerLbl, starsLbl]);
    container.setRotation(Phaser.Math.DegToRad(-14));
  }

  private playStampSlam(container: Phaser.GameObjects.Container): void {
    this.tweens.killTweensOf(container);
    container.setVisible(true).setAlpha(0).setScale(2.35);
    this.tweens.add({
      targets: container,
      alpha: 1,
      scale: 0.94,
      delay: 140,
      duration: 200,
      ease: 'Cubic.easeIn',
      onComplete: () => {
        soundEngine.playStampThud();
        this.tweens.add({
          targets: container,
          scale: 1.0,
          duration: 140,
          ease: 'Back.easeOut'
        });
      }
    });
  }

  private ensureSettlementPreviewTexture(): string {
    const texKey = 'tower-settlement-preview';
    if (this.textures.exists(texKey)) {
      this.previewCanvasTexture = this.textures.get(texKey) as Phaser.Textures.CanvasTexture;
    } else {
      this.previewCanvasTexture = this.textures.createCanvas(texKey, PREVIEW_WIDTH, PREVIEW_HEIGHT);
    }
    return texKey;
  }

  private refreshSettlementPreview(input: TowerPosterInput): void {
    this.ensureSettlementPreviewTexture();
    if (!this.previewCanvasTexture) return;
    const ctx = this.previewCanvasTexture.getContext();
    renderTowerPreview(ctx, {
      ...input,
      getTextureSource: (key) => {
        if (!this.textures.exists(key)) return null;
        return this.textures.get(key).getSourceImage() as CanvasImageSource;
      }
    });
    refreshCanvasTexture(this.previewCanvasTexture);
  }

  private createGameOverModal(): void {
    this.gameOverContainer = this.add.container(0, 0).setDepth(40).setVisible(false);

    const backdrop = this.add.graphics();
    backdrop.fillStyle(0x050b16, 0.78);
    backdrop.fillRect(0, 0, GAME_WIDTH, GAME_HEIGHT);
    backdrop.setInteractive(
      new Phaser.Geom.Rectangle(0, 0, GAME_WIDTH, GAME_HEIGHT),
      Phaser.Geom.Rectangle.Contains
    );
    backdrop.on(
      'pointerdown',
      (
        _p: Phaser.Input.Pointer,
        _lx: number,
        _ly: number,
        event: Phaser.Types.Input.EventData
      ) => {
        event.stopPropagation();
        this.registry.set('uiPointerConsumedAt', performance.now());
      }
    );

    const cardX = 56;
    const cardW = GAME_WIDTH - 112; // 788
    const cardH = 1124;
    const cardY = Math.min(
      GAME_HEIGHT - cardH - 220,
      Math.max(this.topBarY + 6, Math.floor((GAME_HEIGHT - cardH - 220) / 2))
    );

    const card = this.add.graphics();
    card.fillStyle(0x0d1a2e, 0.96);
    card.fillRoundedRect(cardX, cardY, cardW, cardH, 42);
    card.lineStyle(3, 0xcbe3ff, 0.36);
    card.strokeRoundedRect(cardX, cardY, cardW, cardH, 42);
    card.fillStyle(0xffffff, 0.05);
    card.fillRoundedRect(cardX + 12, cardY + 10, cardW - 24, 94, 32);

    this.goTitleText = createCrispText(this, BASE_X, cardY + 42, '建造竣工结算', {
      fontSize: '40px',
      fontStyle: 'bold',
      color: '#ffffff'
    }).setOrigin(0.5);

    this.goRankText = createCrispText(this, BASE_X, cardY + 80, '', {
      fontSize: '20px',
      color: '#8ec4ff'
    }).setOrigin(0.5);

    // Embedded Full-Tower Panorama Preview (tap to open full poster!)
    const previewW = 716;
    const previewH = 344;
    const previewCenterY = cardY + 112 + previewH / 2;
    const previewTexKey = this.ensureSettlementPreviewTexture();

    const previewFrame = this.add.graphics();
    previewFrame.fillStyle(0x071224, 0.9);
    previewFrame.fillRoundedRect(
      BASE_X - previewW / 2 - 4,
      previewCenterY - previewH / 2 - 4,
      previewW + 8,
      previewH + 8,
      26
    );
    previewFrame.lineStyle(2, 0x8cc6ff, 0.42);
    previewFrame.strokeRoundedRect(
      BASE_X - previewW / 2 - 4,
      previewCenterY - previewH / 2 - 4,
      previewW + 8,
      previewH + 8,
      26
    );

    const previewImg = this.add
      .image(BASE_X, previewCenterY, previewTexKey)
      .setDisplaySize(previewW, previewH)
      .setInteractive({ useHandCursor: true });
    previewImg.on(
      'pointerdown',
      (
        _pointer: Phaser.Input.Pointer,
        _lx: number,
        _ly: number,
        event: Phaser.Types.Input.EventData
      ) => {
        event.stopPropagation();
        this.registry.set('uiPointerConsumedAt', performance.now());
        soundEngine.unlock();
        soundEngine.playClick();
        this.openPosterModal();
      }
    );

    // Compact corner hint pill on preview for saving/sharing poster
    const posterHintPill = this.add.container(
      BASE_X + previewW / 2 - 118,
      previewCenterY + previewH / 2 - 26
    );
    const posterHintBg = this.add.graphics();
    posterHintBg.fillStyle(0x0b2a36, 0.88);
    posterHintBg.fillRoundedRect(-106, -18, 212, 36, 18);
    posterHintBg.lineStyle(1.8, 0x7ef7de, 0.8);
    posterHintBg.strokeRoundedRect(-106, -18, 212, 36, 18);
    const posterHintLbl = createCrispText(this, 0, 0, '✦ 保存 / 分享全览图', {
      fontSize: '17px',
      fontStyle: 'bold',
      color: '#b8ffef'
    }).setOrigin(0.5);
    posterHintPill.add([posterHintBg, posterHintLbl]);

    // Compact Architectural Quality Inspection Certificate Strip
    const inspBoxY = cardY + 468;
    const inspBoxH = 72;
    card.fillStyle(0x1f1422, 0.88);
    card.fillRoundedRect(cardX + 36, inspBoxY, cardW - 72, inspBoxH, 18);
    card.lineStyle(2, 0xff6b7a, 0.46);
    card.strokeRoundedRect(cardX + 36, inspBoxY, cardW - 72, inspBoxH, 18);

    this.goInspectTitle = createCrispText(this, BASE_X, inspBoxY + 21, '', {
      fontSize: '21px',
      fontStyle: 'bold',
      color: '#ffe678'
    }).setOrigin(0.5);

    this.goInspectComment = createCrispText(this, BASE_X, inspBoxY + 50, '', {
      fontSize: '17px',
      color: '#e8d8e0',
      align: 'center',
      wordWrap: { width: cardW - 104, useAdvancedWrap: true }
    }).setOrigin(0.5);

    // Compact 3-Column Metrics Row
    const statRowY = cardY + 552;
    const statRowH = 92;
    const statGap = 16;
    const statW = Math.floor((previewW - statGap * 2) / 3);
    const statStartX = BASE_X - previewW / 2;

    for (let i = 0; i < 3; i++) {
      const sx = statStartX + i * (statW + statGap);
      card.fillStyle(0x142640, 0.88);
      card.fillRoundedRect(sx, statRowY, statW, statRowH, 20);
      card.lineStyle(1.8, 0x99c4f2, 0.2);
      card.strokeRoundedRect(sx, statRowY, statW, statRowH, 20);
    }

    const colLabelStyle: Phaser.Types.GameObjects.Text.TextStyle = {
      fontSize: '19px',
      color: '#9fc0e6'
    };
    const colValStyle: Phaser.Types.GameObjects.Text.TextStyle = {
      fontSize: '32px',
      fontStyle: 'bold',
      color: '#ffffff'
    };

    const col0X = statStartX + statW * 0.5;
    const col1X = statStartX + statW + statGap + statW * 0.5;
    const col2X = statStartX + (statW + statGap) * 2 + statW * 0.5;

    const lblHeight = createCrispText(this, col0X, statRowY + 24, '最终高度', colLabelStyle).setOrigin(0.5);
    this.goHeightText = createCrispText(this, col0X, statRowY + 60, '0 层', colValStyle).setOrigin(0.5);

    const lblPop = createCrispText(this, col1X, statRowY + 24, '入驻人口', colLabelStyle).setOrigin(0.5);
    this.goPopText = createCrispText(this, col1X, statRowY + 60, '0', {
      ...colValStyle,
      color: '#ffd875'
    }).setOrigin(0.5);

    const lblCombo = createCrispText(this, col2X, statRowY + 24, '最高连击', colLabelStyle).setOrigin(0.5);
    this.goComboText = createCrispText(this, col2X, statRowY + 60, 'x0', {
      ...colValStyle,
      color: '#7ee6b8'
    }).setOrigin(0.5);

    // Record / Daily Rank, Coins & Meta Summary Lines
    this.goRecordText = createCrispText(this, BASE_X, cardY + 668, '', {
      fontSize: '20px',
      fontStyle: 'bold',
      color: '#ffd875'
    }).setOrigin(0.5);

    this.goCoinsText = createCrispText(this, BASE_X, cardY + 700, '', {
      fontSize: '22px',
      fontStyle: 'bold',
      color: '#ffe37c'
    })
      .setOrigin(0.5)
      .setVisible(false);

    this.goBlueprintText = createCrispText(this, BASE_X, cardY + 732, '', {
      fontSize: '18px',
      fontStyle: 'bold',
      color: '#8ce6ff',
      align: 'center',
      wordWrap: { width: cardW - 84, useAdvancedWrap: true }
    })
      .setOrigin(0.5)
      .setVisible(false);

    // Tilted Red Inspection Stamp slams right over upper-right corner of tower preview
    this.goStampContainer = this.add
      .container(BASE_X + previewW / 2 - 74, previewCenterY - previewH / 2 + 74)
      .setVisible(false);

    // V2.3 Primary Highlighted CTA: 看视频 3 倍领取 (+XXX 金币)
    this.goTripleBtn = this.add.container(BASE_X, cardY + 808);
    this.goTripleBg = this.add.graphics();
    this.goTripleLabel = createCrispText(this, 18, 0, '看视频 3 倍领取', {
      fontSize: '30px',
      fontStyle: 'bold',
      color: '#ffffff',
      letterSpacing: 1
    }).setOrigin(0.5);
    this.goTripleBtn.add([this.goTripleBg, this.goTripleLabel]);
    this.goTripleBtn.setSize(636, 84);
    this.goTripleBtn.setInteractive({ useHandCursor: true });
    this.goTripleBtn.on(
      'pointerdown',
      (
        _pointer: Phaser.Input.Pointer,
        _lx: number,
        _ly: number,
        event: Phaser.Types.Input.EventData
      ) => {
        event.stopPropagation();
        this.registry.set('uiPointerConsumedAt', performance.now());
        if (this.settlementCoinsClaimed) {
          soundEngine.playClick();
          this.openPosterModal();
          return;
        }
        soundEngine.unlock();
        soundEngine.playClick();
        this.tweens.add({ targets: this.goTripleBtn, scale: 0.96, duration: 60, yoyo: true });
        void this.handleTripleCoinClaim('gameover');
      }
    );

    // Secondary text button below 3x CTA: 直接领取
    this.goDirectClaimBtn = this.add.container(BASE_X, cardY + 874);
    this.goDirectClaimLabel = createCrispText(this, 0, 0, '直接领取', {
      fontSize: '22px',
      color: '#9fc0e6'
    }).setOrigin(0.5);
    this.goDirectClaimBtn.add(this.goDirectClaimLabel);
    this.goDirectClaimBtn.setSize(320, 44);
    this.goDirectClaimBtn.setInteractive({ useHandCursor: true });
    this.goDirectClaimBtn.on(
      'pointerdown',
      (
        _pointer: Phaser.Input.Pointer,
        _lx: number,
        _ly: number,
        event: Phaser.Types.Input.EventData
      ) => {
        event.stopPropagation();
        this.registry.set('uiPointerConsumedAt', performance.now());
        if (this.settlementCoinsClaimed || this.settlementTripleBusy) return;
        soundEngine.unlock();
        soundEngine.playCoinCollect();
        this.claimSettlementCoins(1, 'gameover');
      }
    );

    // V2.3 Retention Strip: Tech Upgrade Guide & Daily Leaderboard Button
    const utilRowY = cardY + 936;
    this.goTechGuideBtn = this.add.container(BASE_X, utilRowY).setVisible(false);
    this.goTechGuideBg = this.add.graphics();
    this.goTechGuideLabel = createCrispText(this, 0, 0, '⚡ 去升级科技（可提升手感）', {
      fontSize: '22px',
      fontStyle: 'bold',
      color: '#ffffff'
    }).setOrigin(0.5);
    this.goTechGuideBtn.add([this.goTechGuideBg, this.goTechGuideLabel]);
    this.goTechGuideBtn.setSize(420, 56);
    this.goTechGuideBtn.setInteractive({ useHandCursor: true });
    this.goTechGuideBtn.on(
      'pointerdown',
      (
        _pointer: Phaser.Input.Pointer,
        _lx: number,
        _ly: number,
        event: Phaser.Types.Input.EventData
      ) => {
        event.stopPropagation();
        this.registry.set('uiPointerConsumedAt', performance.now());
        soundEngine.unlock();
        soundEngine.playClick();
        this.ensureBaseCoinsClaimed();
        adManager.hideCustomAd(undefined, { destroy: true });
        this.techModal.open();
      }
    );

    this.goLeaderboardBtn = this.add.container(BASE_X, utilRowY).setVisible(false);
    const lbBtnBg = this.add.graphics();
    lbBtnBg.fillStyle(0x1b3a63, 0.96);
    lbBtnBg.fillRoundedRect(-126, -28, 252, 56, 28);
    lbBtnBg.lineStyle(2.2, 0xffe074, 0.9);
    lbBtnBg.strokeRoundedRect(-126, -28, 252, 56, 28);
    const lbBtnLbl = createCrispText(this, 0, 0, '🏆 查看今日榜单', {
      fontSize: '22px',
      fontStyle: 'bold',
      color: '#ffe885'
    }).setOrigin(0.5);
    this.goLeaderboardBtn.add([lbBtnBg, lbBtnLbl]);
    this.goLeaderboardBtn.setSize(252, 56);
    this.goLeaderboardBtn.setInteractive({ useHandCursor: true });
    this.goLeaderboardBtn.on(
      'pointerdown',
      (
        _pointer: Phaser.Input.Pointer,
        _lx: number,
        _ly: number,
        event: Phaser.Types.Input.EventData
      ) => {
        event.stopPropagation();
        this.registry.set('uiPointerConsumedAt', performance.now());
        soundEngine.unlock();
        soundEngine.playClick();
        adManager.hideCustomAd(undefined, { destroy: true });
        this.leaderboardModal.open(this.settlementDailyDateKey || undefined);
      }
    );

    // Side-by-side Action Row: 再来一局 & 返回首页
    const subBtnY = cardY + 1044;
    const subBtnW = 306;
    const subBtnH = 80;

    const retryBtn = this.add.container(BASE_X - 165, subBtnY);
    const retryBg = this.add.graphics();
    retryBg.fillStyle(0x2771d4, 1);
    retryBg.fillRoundedRect(-subBtnW / 2, -subBtnH / 2, subBtnW, subBtnH, 40);
    retryBg.lineStyle(2.5, 0xd8ecff, 0.68);
    retryBg.strokeRoundedRect(-subBtnW / 2, -subBtnH / 2, subBtnW, subBtnH, 40);
    this.goRetryLabel = createCrispText(this, 0, 0, '再来一局', {
      fontSize: '30px',
      fontStyle: 'bold',
      color: '#ffffff',
      letterSpacing: 2
    }).setOrigin(0.5);
    retryBtn.add([retryBg, this.goRetryLabel]);
    retryBtn.setSize(subBtnW, subBtnH);
    retryBtn.setInteractive({ useHandCursor: true });
    retryBtn.on(
      'pointerdown',
      (
        _pointer: Phaser.Input.Pointer,
        _lx: number,
        _ly: number,
        event: Phaser.Types.Input.EventData
      ) => {
        event.stopPropagation();
        this.registry.set('uiPointerConsumedAt', performance.now());
        this.tweens.add({ targets: retryBtn, scale: 0.95, duration: 60, yoyo: true });
        void this.triggerRestart();
      }
    );

    const secondaryBtn = this.add.container(BASE_X + 165, subBtnY);
    const secondaryBg = this.add.graphics();
    secondaryBg.fillStyle(0x1a2c47, 0.95);
    secondaryBg.fillRoundedRect(-subBtnW / 2, -subBtnH / 2, subBtnW, subBtnH, 40);
    secondaryBg.lineStyle(2.2, 0x8bb6e6, 0.55);
    secondaryBg.strokeRoundedRect(-subBtnW / 2, -subBtnH / 2, subBtnW, subBtnH, 40);
    this.goSecondaryLabel = createCrispText(this, 0, 0, '返回首页', {
      fontSize: '29px',
      fontStyle: 'bold',
      color: '#d4e8ff',
      letterSpacing: 2
    }).setOrigin(0.5);
    secondaryBtn.add([secondaryBg, this.goSecondaryLabel]);
    secondaryBtn.setSize(subBtnW, subBtnH);
    secondaryBtn.setInteractive({ useHandCursor: true });
    secondaryBtn.on(
      'pointerdown',
      (
        _pointer: Phaser.Input.Pointer,
        _lx: number,
        _ly: number,
        event: Phaser.Types.Input.EventData
      ) => {
        event.stopPropagation();
        this.registry.set('uiPointerConsumedAt', performance.now());
        if (this.goMode === 'city') {
          this.triggerReturnToCity();
        } else {
          void this.triggerReturnToMenu();
        }
      }
    );

    this.gameOverContainer.add([
      backdrop,
      card,
      this.goTitleText,
      this.goRankText,
      previewFrame,
      previewImg,
      posterHintPill,
      this.goInspectTitle,
      this.goInspectComment,
      lblHeight,
      this.goHeightText,
      lblPop,
      this.goPopText,
      lblCombo,
      this.goComboText,
      this.goRecordText,
      this.goCoinsText,
      this.goBlueprintText,
      this.goTripleBtn,
      this.goDirectClaimBtn,
      this.goTechGuideBtn,
      this.goLeaderboardBtn,
      retryBtn,
      secondaryBtn,
      this.goStampContainer
    ]);
  }

  private createVictoryModal(): void {
    this.victoryContainer = this.add.container(0, 0).setDepth(42).setVisible(false);

    const backdrop = this.add.graphics();
    backdrop.fillStyle(0x050b16, 0.8);
    backdrop.fillRect(0, 0, GAME_WIDTH, GAME_HEIGHT);
    backdrop.setInteractive(
      new Phaser.Geom.Rectangle(0, 0, GAME_WIDTH, GAME_HEIGHT),
      Phaser.Geom.Rectangle.Contains
    );
    backdrop.on(
      'pointerdown',
      (
        _p: Phaser.Input.Pointer,
        _lx: number,
        _ly: number,
        event: Phaser.Types.Input.EventData
      ) => {
        event.stopPropagation();
        this.registry.set('uiPointerConsumedAt', performance.now());
      }
    );

    const cardX = 56;
    const cardW = GAME_WIDTH - 112; // 788
    const cardH = 1136;
    const cardY = Math.min(
      GAME_HEIGHT - cardH - 220,
      Math.max(this.topBarY + 6, Math.floor((GAME_HEIGHT - cardH - 220) / 2))
    );

    const card = this.add.graphics();
    card.fillStyle(0x101c30, 0.96);
    card.fillRoundedRect(cardX, cardY, cardW, cardH, 42);
    card.lineStyle(3.5, 0xffe074, 0.86);
    card.strokeRoundedRect(cardX, cardY, cardW, cardH, 42);
    card.fillStyle(0xffe074, 0.11);
    card.fillRoundedRect(cardX + 12, cardY + 10, cardW - 24, 126, 32);

    // Subtle animated gold shimmer overlay across victory header
    this.vicShimmerGraphics = this.add.graphics();
    this.vicShimmerGraphics.fillStyle(0xfff5c0, 0.18);
    this.vicShimmerGraphics.fillRoundedRect(cardX + 24, cardY + 14, 160, 118, 24);
    this.vicShimmerGraphics.setAlpha(0);

    this.vicTitleText = createCrispText(this, BASE_X, cardY + 42, '封顶竣工！', {
      fontSize: '42px',
      fontStyle: 'bold',
      color: '#ffe680'
    }).setOrigin(0.5);

    this.vicStarsText = createCrispText(this, BASE_X, cardY + 84, '★★★', {
      fontSize: '36px',
      color: '#ffd84d'
    })
      .setOrigin(0.5)
      .setShadow(0, 4, 'rgba(255, 200, 40, 0.45)', 10);

    this.vicBadgeText = createCrispText(this, BASE_X, cardY + 120, '', {
      fontSize: '20px',
      fontStyle: 'bold',
      color: '#ffffff'
    }).setOrigin(0.5);

    // Embedded Full-Tower Panorama Preview
    const previewW = 716;
    const previewH = 330;
    const previewCenterY = cardY + 144 + previewH / 2;
    const previewTexKey = this.ensureSettlementPreviewTexture();

    const previewFrame = this.add.graphics();
    previewFrame.fillStyle(0x071224, 0.9);
    previewFrame.fillRoundedRect(
      BASE_X - previewW / 2 - 4,
      previewCenterY - previewH / 2 - 4,
      previewW + 8,
      previewH + 8,
      26
    );
    previewFrame.lineStyle(2.2, 0xffe074, 0.55);
    previewFrame.strokeRoundedRect(
      BASE_X - previewW / 2 - 4,
      previewCenterY - previewH / 2 - 4,
      previewW + 8,
      previewH + 8,
      26
    );

    const previewImg = this.add
      .image(BASE_X, previewCenterY, previewTexKey)
      .setDisplaySize(previewW, previewH)
      .setInteractive({ useHandCursor: true });
    previewImg.on(
      'pointerdown',
      (
        _pointer: Phaser.Input.Pointer,
        _lx: number,
        _ly: number,
        event: Phaser.Types.Input.EventData
      ) => {
        event.stopPropagation();
        this.registry.set('uiPointerConsumedAt', performance.now());
        soundEngine.unlock();
        soundEngine.playClick();
        this.openPosterModal();
      }
    );

    const vicPosterHint = this.add.container(
      BASE_X + previewW / 2 - 118,
      previewCenterY + previewH / 2 - 26
    );
    const vicPosterBg = this.add.graphics();
    vicPosterBg.fillStyle(0x0b2a36, 0.88);
    vicPosterBg.fillRoundedRect(-106, -18, 212, 36, 18);
    vicPosterBg.lineStyle(1.8, 0x7ef7de, 0.8);
    vicPosterBg.strokeRoundedRect(-106, -18, 212, 36, 18);
    const vicPosterLbl = createCrispText(this, 0, 0, '✦ 保存 / 分享全览图', {
      fontSize: '17px',
      fontStyle: 'bold',
      color: '#b8ffef'
    }).setOrigin(0.5);
    vicPosterHint.add([vicPosterBg, vicPosterLbl]);

    // Inspection Certificate Strip
    const inspBoxY = cardY + 486;
    const inspBoxH = 72;
    card.fillStyle(0x211920, 0.88);
    card.fillRoundedRect(cardX + 36, inspBoxY, cardW - 72, inspBoxH, 18);
    card.lineStyle(2, 0xffe074, 0.45);
    card.strokeRoundedRect(cardX + 36, inspBoxY, cardW - 72, inspBoxH, 18);

    this.vicInspectTitle = createCrispText(this, BASE_X, inspBoxY + 21, '', {
      fontSize: '21px',
      fontStyle: 'bold',
      color: '#ffe678'
    }).setOrigin(0.5);

    this.vicInspectText = createCrispText(this, BASE_X, inspBoxY + 50, '', {
      fontSize: '17px',
      color: '#f2e4cc',
      align: 'center',
      wordWrap: { width: cardW - 104, useAdvancedWrap: true }
    }).setOrigin(0.5);

    // Compact 3-Column Metrics Row
    const statRowY = cardY + 570;
    const statRowH = 92;
    const statGap = 16;
    const statW = Math.floor((previewW - statGap * 2) / 3);
    const statStartX = BASE_X - previewW / 2;

    for (let i = 0; i < 3; i++) {
      const sx = statStartX + i * (statW + statGap);
      card.fillStyle(0x182b47, 0.9);
      card.fillRoundedRect(sx, statRowY, statW, statRowH, 20);
      card.lineStyle(1.8, 0xffe074, 0.25);
      card.strokeRoundedRect(sx, statRowY, statW, statRowH, 20);
    }

    const labelStyle: Phaser.Types.GameObjects.Text.TextStyle = {
      fontSize: '19px',
      color: '#b0cae8'
    };
    const valStyle: Phaser.Types.GameObjects.Text.TextStyle = {
      fontSize: '31px',
      fontStyle: 'bold',
      color: '#ffffff'
    };

    const col0X = statStartX + statW * 0.5;
    const col1X = statStartX + statW + statGap + statW * 0.5;
    const col2X = statStartX + (statW + statGap) * 2 + statW * 0.5;

    const lblHeight = createCrispText(this, col0X, statRowY + 24, '竣工高度', labelStyle).setOrigin(0.5);
    this.vicHeightText = createCrispText(this, col0X, statRowY + 60, '10/10 层', valStyle).setOrigin(0.5);

    const lblPop = createCrispText(this, col1X, statRowY + 24, '入驻人口', labelStyle).setOrigin(0.5);
    this.vicPopText = createCrispText(this, col1X, statRowY + 60, '0', {
      ...valStyle,
      color: '#ffd875'
    }).setOrigin(0.5);

    const lblCombo = createCrispText(this, col2X, statRowY + 24, '最高连击', labelStyle).setOrigin(0.5);
    this.vicComboText = createCrispText(this, col2X, statRowY + 60, 'x0', {
      ...valStyle,
      color: '#7ee6b8'
    }).setOrigin(0.5);

    this.vicSavedHint = createCrispText(this, BASE_X, cardY + 688, '新大楼已正式入驻 5×5 都市棋盘', {
      fontSize: '20px',
      color: '#8ce6b8'
    }).setOrigin(0.5);

    this.vicCoinsText = createCrispText(this, BASE_X, cardY + 722, '', {
      fontSize: '22px',
      fontStyle: 'bold',
      color: '#ffe37c'
    })
      .setOrigin(0.5)
      .setVisible(false);

    // Tilted Red Inspection Stamp slams over upper-right corner of preview
    this.vicStampContainer = this.add
      .container(BASE_X + previewW / 2 - 74, previewCenterY - previewH / 2 + 72)
      .setVisible(false);

    // V2.3 Primary Highlighted 3x Coins CTA on Victory
    this.vicTripleBtn = this.add.container(BASE_X, cardY + 802);
    this.vicTripleBg = this.add.graphics();
    this.vicTripleLabel = createCrispText(this, 18, 0, '看视频 3 倍领取', {
      fontSize: '30px',
      fontStyle: 'bold',
      color: '#ffffff',
      letterSpacing: 1
    }).setOrigin(0.5);
    this.vicTripleBtn.add([this.vicTripleBg, this.vicTripleLabel]);
    this.vicTripleBtn.setSize(636, 84);
    this.vicTripleBtn.setInteractive({ useHandCursor: true });
    this.vicTripleBtn.on(
      'pointerdown',
      (
        _pointer: Phaser.Input.Pointer,
        _lx: number,
        _ly: number,
        event: Phaser.Types.Input.EventData
      ) => {
        event.stopPropagation();
        this.registry.set('uiPointerConsumedAt', performance.now());
        if (this.settlementCoinsClaimed) {
          soundEngine.playClick();
          this.openPosterModal();
          return;
        }
        soundEngine.unlock();
        soundEngine.playClick();
        this.tweens.add({ targets: this.vicTripleBtn, scale: 0.96, duration: 60, yoyo: true });
        void this.handleTripleCoinClaim('victory');
      }
    );

    this.vicDirectClaimBtn = this.add.container(BASE_X, cardY + 868);
    this.vicDirectClaimLabel = createCrispText(this, 0, 0, '直接领取', {
      fontSize: '22px',
      color: '#9fc0e6'
    }).setOrigin(0.5);
    this.vicDirectClaimBtn.add(this.vicDirectClaimLabel);
    this.vicDirectClaimBtn.setSize(320, 44);
    this.vicDirectClaimBtn.setInteractive({ useHandCursor: true });
    this.vicDirectClaimBtn.on(
      'pointerdown',
      (
        _pointer: Phaser.Input.Pointer,
        _lx: number,
        _ly: number,
        event: Phaser.Types.Input.EventData
      ) => {
        event.stopPropagation();
        this.registry.set('uiPointerConsumedAt', performance.now());
        if (this.settlementCoinsClaimed || this.settlementTripleBusy) return;
        soundEngine.unlock();
        soundEngine.playCoinCollect();
        this.claimSettlementCoins(1, 'victory');
      }
    );

    this.vicTechGuideBtn = this.add.container(BASE_X, cardY + 932).setVisible(false);
    const vicTechBg = this.add.graphics();
    vicTechBg.fillStyle(0x115c4a, 0.96);
    vicTechBg.fillRoundedRect(-230, -28, 460, 56, 28);
    vicTechBg.lineStyle(2.2, 0x7effc2, 0.92);
    vicTechBg.strokeRoundedRect(-230, -28, 460, 56, 28);
    this.vicTechGuideLabel = createCrispText(this, 0, 0, '⚙ 工程科技（可升级！）', {
      fontSize: '22px',
      fontStyle: 'bold',
      color: '#ffffff'
    }).setOrigin(0.5);
    this.vicTechGuideBtn.add([vicTechBg, this.vicTechGuideLabel]);
    this.vicTechGuideBtn.setSize(460, 56);
    this.vicTechGuideBtn.setInteractive({ useHandCursor: true });
    this.vicTechGuideBtn.on(
      'pointerdown',
      (
        _pointer: Phaser.Input.Pointer,
        _lx: number,
        _ly: number,
        event: Phaser.Types.Input.EventData
      ) => {
        event.stopPropagation();
        this.registry.set('uiPointerConsumedAt', performance.now());
        soundEngine.unlock();
        soundEngine.playClick();
        this.ensureBaseCoinsClaimed();
        adManager.hideCustomAd(undefined, { destroy: true });
        this.techModal.open();
      }
    );

    const cityBtn = this.add.container(BASE_X, cardY + 1044);
    const cityBg = this.add.graphics();
    cityBg.fillStyle(0xd9961c, 1);
    cityBg.fillRoundedRect(-318, -42, 636, 84, 42);
    cityBg.lineStyle(3, 0xfff3ba, 0.85);
    cityBg.strokeRoundedRect(-318, -42, 636, 84, 42);
    this.vicPrimaryLabel = createCrispText(this, 0, 0, '返回城市', {
      fontSize: '32px',
      fontStyle: 'bold',
      color: '#ffffff',
      letterSpacing: 4
    }).setOrigin(0.5);
    cityBtn.add([cityBg, this.vicPrimaryLabel]);
    cityBtn.setSize(636, 84);
    cityBtn.setInteractive({ useHandCursor: true });
    cityBtn.on(
      'pointerdown',
      (
        _pointer: Phaser.Input.Pointer,
        _lx: number,
        _ly: number,
        event: Phaser.Types.Input.EventData
      ) => {
        event.stopPropagation();
        this.registry.set('uiPointerConsumedAt', performance.now());
        this.tweens.add({ targets: cityBtn, scale: 0.95, duration: 60, yoyo: true });
        if (this.victoryIsDaily) {
          void this.triggerReturnToMenu();
        } else {
          this.triggerReturnToCity();
        }
      }
    );

    this.victoryContainer.add([
      backdrop,
      card,
      ...(this.vicShimmerGraphics ? [this.vicShimmerGraphics] : []),
      this.vicTitleText,
      this.vicStarsText,
      this.vicBadgeText,
      previewFrame,
      previewImg,
      vicPosterHint,
      this.vicInspectTitle,
      this.vicInspectText,
      lblHeight,
      this.vicHeightText,
      lblPop,
      this.vicPopText,
      lblCombo,
      this.vicComboText,
      this.vicSavedHint,
      this.vicCoinsText,
      this.vicTripleBtn,
      this.vicDirectClaimBtn,
      this.vicTechGuideBtn,
      cityBtn,
      this.vicStampContainer
    ]);
  }

  private createPauseModal(): void {
    this.pauseContainer = this.add.container(0, 0).setDepth(46).setVisible(false);

    const backdrop = this.add.graphics();
    backdrop.fillStyle(0x050b16, 0.74);
    backdrop.fillRect(0, 0, GAME_WIDTH, GAME_HEIGHT);
    backdrop.setInteractive(
      new Phaser.Geom.Rectangle(0, 0, GAME_WIDTH, GAME_HEIGHT),
      Phaser.Geom.Rectangle.Contains
    );
    backdrop.on(
      'pointerdown',
      (
        _p: Phaser.Input.Pointer,
        _lx: number,
        _ly: number,
        event: Phaser.Types.Input.EventData
      ) => {
        event.stopPropagation();
        this.registry.set('uiPointerConsumedAt', performance.now());
      }
    );

    const cardW = 680;
    const cardH = 664;
    const cardX = (GAME_WIDTH - cardW) / 2;
    const cardY = 430;

    const card = this.add.graphics();
    card.fillStyle(0x0f1d33, 0.96);
    card.fillRoundedRect(cardX, cardY, cardW, cardH, 44);
    card.lineStyle(3, 0xcbe3ff, 0.42);
    card.strokeRoundedRect(cardX, cardY, cardW, cardH, 44);
    card.fillStyle(0xffffff, 0.06);
    card.fillRoundedRect(cardX + 12, cardY + 12, cardW - 24, 174, 34);

    const title = createCrispText(this, BASE_X, cardY + 68, '游戏已暂停', {
      fontSize: '46px',
      fontStyle: 'bold',
      color: '#ffffff'
    }).setOrigin(0.5);

    this.pauseModeLabel = createCrispText(this, BASE_X, cardY + 118, '', {
      fontSize: '24px',
      color: '#9dbbe0'
    }).setOrigin(0.5);

    this.pauseBlueprintText = createCrispText(this, BASE_X, cardY + 160, '', {
      fontSize: '19px',
      fontStyle: 'bold',
      color: '#8cf0ff',
      align: 'center',
      wordWrap: { width: cardW - 68, useAdvancedWrap: true }
    })
      .setOrigin(0.5)
      .setVisible(false);

    const buildBtn = (
      yOffset: number,
      fillColor: number,
      strokeColor: number,
      labelStr: string,
      onTap: () => void
    ): { container: Phaser.GameObjects.Container; label: Phaser.GameObjects.Text } => {
      const btn = this.add.container(BASE_X, cardY + yOffset);
      const bg = this.add.graphics();
      bg.fillStyle(fillColor, 1);
      bg.fillRoundedRect(-230, -48, 460, 96, 48);
      bg.lineStyle(2.5, strokeColor, 0.72);
      bg.strokeRoundedRect(-230, -48, 460, 96, 48);
      const lbl = createCrispText(this, 0, 0, labelStr, {
        fontSize: '34px',
        fontStyle: 'bold',
        color: '#ffffff',
        letterSpacing: 3
      }).setOrigin(0.5);
      btn.add([bg, lbl]);
      btn.setSize(460, 96);
      btn.setInteractive({ useHandCursor: true });
      btn.on(
        'pointerdown',
        (
          _p: Phaser.Input.Pointer,
          _lx: number,
          _ly: number,
          event: Phaser.Types.Input.EventData
        ) => {
          event.stopPropagation();
          this.registry.set('uiPointerConsumedAt', performance.now());
          soundEngine.unlock();
          soundEngine.playClick();
          onTap();
        }
      );
      return { container: btn, label: lbl };
    };

    const resumeBtn = buildBtn(266, 0x2574db, 0xcbe3ff, '继续游戏', () => {
      this.closePauseModal(true);
    });
    const restartBtn = buildBtn(392, 0x1a3559, 0x9ec8f5, '重新开始', () => {
      this.hidePauseModal();
      this.events.emit('play:restart');
    });
    const exitBtn = buildBtn(518, 0x232d40, 0x7c93b3, '返回首页', () => {
      this.hidePauseModal();
      this.events.emit(this.currentMode === 'city' ? 'play:city' : 'play:menu');
    });
    this.pauseExitLabel = exitBtn.label;

    this.pauseContainer.add([
      backdrop,
      card,
      title,
      this.pauseModeLabel,
      this.pauseBlueprintText,
      resumeBtn.container,
      restartBtn.container,
      exitBtn.container
    ]);
  }

  private createBlueprintModal(): void {
    this.blueprintContainer = this.add.container(0, 0).setDepth(46).setVisible(false);
  }

  private drawBlueprintIcon(
    g: Phaser.GameObjects.Graphics,
    bp: BlueprintDef,
    accent: number
  ): void {
    g.clear();
    g.fillStyle(accent, 0.16);
    g.fillCircle(0, 0, 42);
    g.lineStyle(2.5, accent, 0.88);
    g.strokeCircle(0, 0, 42);

    if (bp.archetype === 'burst') {
      // Rising skyscraper + gold upward arrow
      g.fillStyle(accent, 0.95);
      g.fillRoundedRect(-20, 4, 10, 18, 2);
      g.fillRoundedRect(-5, -8, 10, 30, 2);
      g.fillRoundedRect(10, -20, 10, 42, 2);
      g.lineStyle(3, 0xffffff, 0.95);
      g.beginPath();
      g.moveTo(-18, -4);
      g.lineTo(-4, -18);
      g.lineTo(4, -10);
      g.lineTo(17, -24);
      g.strokePath();
    } else if (bp.archetype === 'tech') {
      // High-tech precision reticle / shield gear
      g.lineStyle(3.2, accent, 0.98);
      g.strokeCircle(0, 0, 21);
      g.lineStyle(2.5, 0xffffff, 0.92);
      g.lineBetween(-27, 0, -14, 0);
      g.lineBetween(14, 0, 27, 0);
      g.lineBetween(0, -27, 0, -14);
      g.lineBetween(0, 14, 0, 27);
      g.fillStyle(0xffffff, 0.95);
      g.fillCircle(0, 0, 6);
    } else {
      // High-stakes diamond / flame crown
      g.fillStyle(accent, 0.95);
      g.beginPath();
      g.moveTo(0, -24);
      g.lineTo(22, 0);
      g.lineTo(0, 24);
      g.lineTo(-22, 0);
      g.closePath();
      g.fillPath();
      g.lineStyle(2.5, 0xffffff, 0.9);
      g.beginPath();
      g.moveTo(0, -13);
      g.lineTo(11, 0);
      g.lineTo(0, 13);
      g.lineTo(-11, 0);
      g.closePath();
      g.strokePath();
    }
  }

  private showBlueprintModal(payload: BlueprintOfferPayload): void {
    this.blueprintVisible = true;
    this.blueprintRerollPending = false;
    this.blueprintContainer.removeAll(true);

    const backdrop = this.add
      .rectangle(BASE_X, GAME_HEIGHT / 2, GAME_WIDTH, GAME_HEIGHT, 0x050b16, 0.84)
      .setInteractive();
    backdrop.on(
      'pointerdown',
      (
        _p: Phaser.Input.Pointer,
        _lx: number,
        _ly: number,
        event: Phaser.Types.Input.EventData
      ) => {
        event.stopPropagation();
        this.registry.set('uiPointerConsumedAt', performance.now());
      }
    );

    const safeTop = Math.max(46, this.topBarY + 14);
    const headerY = safeTop + 46;

    const headerTitle = createCrispText(
      this,
      BASE_X,
      headerY,
      `✦ ${payload.floorMilestone}F 里程碑 · 选择建筑蓝图`,
      {
        fontSize: '38px',
        fontStyle: 'bold',
        color: '#ffe994',
        letterSpacing: 2
      }
    )
      .setOrigin(0.5)
      .setShadow(0, 6, 'rgba(0,0,0,0.6)', 12);

    const headerSub = createCrispText(
      this,
      BASE_X,
      headerY + 50,
      '阶段构筑升级 · 三选一打造专属摩天流派',
      {
        fontSize: '22px',
        color: '#b4d4f5'
      }
    ).setOrigin(0.5);

    const children: Phaser.GameObjects.GameObject[] = [backdrop, headerTitle, headerSub];

    // Vertical stack of 3 wide horizontal cards for crisp mobile readability
    const cardW = 804;
    const cardGap = 22;
    const cardsStartY = headerY + 106;
    const bottomFooterReserve = 170;
    const availH = GAME_HEIGHT - cardsStartY - bottomFooterReserve;
    const cardH = Math.min(238, Math.max(198, Math.floor((availH - cardGap * 2) / 3)));

    payload.choices.forEach((bp, idx) => {
      const style = BLUEPRINT_RARITY_STYLES[bp.rarity];
      const cy = cardsStartY + idx * (cardH + cardGap) + cardH / 2;
      const card = this.add.container(BASE_X, cy);
      const hw = cardW / 2;
      const hh = cardH / 2;

      const bg = this.add.graphics();
      const drawCardBg = (hovered: boolean) => {
        bg.clear();
        bg.fillStyle(0x040812, 0.52);
        bg.fillRoundedRect(-hw - 3, -hh + 7, cardW + 6, cardH, 30);
        bg.fillStyle(style.cardFill, hovered ? 0.98 : 0.94);
        bg.fillRoundedRect(-hw, -hh, cardW, cardH, 28);
        bg.lineStyle(hovered ? 3.8 : 2.8, style.borderColor, hovered ? 1 : 0.85);
        bg.strokeRoundedRect(-hw, -hh, cardW, cardH, 28);
        bg.fillStyle(0xffffff, 0.08);
        bg.fillRoundedRect(-hw + 12, -hh + 6, cardW - 24, 46, 18);
      };
      drawCardBg(false);

      // Left vector icon emblem
      const iconG = this.add.graphics().setPosition(-hw + 68, 0);
      this.drawBlueprintIcon(iconG, bp, style.borderColor);

      // Top-left rarity pill + title + level badge
      const textLeft = -hw + 130;
      const topRowY = -hh + 50;

      const rarityPill = this.add.graphics();
      rarityPill.fillStyle(style.badgeFill, 0.95);
      rarityPill.fillRoundedRect(textLeft, topRowY - 17, 104, 34, 17);
      rarityPill.lineStyle(1.6, style.borderColor, 0.85);
      rarityPill.strokeRoundedRect(textLeft, topRowY - 17, 104, 34, 17);

      const rarityTxt = createCrispText(this, textLeft + 52, topRowY, style.label, {
        fontSize: '18px',
        fontStyle: 'bold',
        color: style.tagHex
      }).setOrigin(0.5);

      const owned = payload.stacks[bp.id] ?? 0;
      const lvStr = bp.instant
        ? '即时'
        : owned > 0
        ? `Lv.${owned} → Lv.${owned + 1}`
        : bp.maxStacks === 1
        ? '唯一'
        : 'Lv.1';

      const nameTxt = createCrispText(this, textLeft + 118, topRowY, bp.name, {
        fontSize: '33px',
        fontStyle: 'bold',
        color: style.titleHex
      }).setOrigin(0, 0.5);

      const lvTxt = createCrispText(this, textLeft + 118 + nameTxt.width + 12, topRowY + 2, lvStr, {
        fontSize: '20px',
        fontStyle: 'bold',
        color: '#9ad8ff'
      }).setOrigin(0, 0.5);

      // Top-right highlighted stat tag
      const tagW = Math.max(158, bp.highlightTag.length * 16 + 34);
      const tagX = hw - 22 - tagW;
      const tagBg = this.add.graphics();
      tagBg.fillStyle(style.borderColor, 0.18);
      tagBg.fillRoundedRect(tagX, topRowY - 19, tagW, 38, 19);
      tagBg.lineStyle(1.8, style.borderColor, 0.8);
      tagBg.strokeRoundedRect(tagX, topRowY - 19, tagW, 38, 19);

      const tagTxt = createCrispText(this, tagX + tagW / 2, topRowY, bp.highlightTag, {
        fontSize: '20px',
        fontStyle: 'bold',
        color: style.tagHex
      }).setOrigin(0.5);

      // Clear description text
      const descTxt = createCrispText(this, textLeft, 24, bp.desc, {
        fontSize: '23px',
        color: '#e2f0ff',
        lineSpacing: 8,
        wordWrap: { width: cardW - 160, useAdvancedWrap: true }
      }).setOrigin(0, 0.5);

      card.add([bg, iconG, rarityPill, rarityTxt, nameTxt, lvTxt, tagBg, tagTxt, descTxt]);
      card.setSize(cardW, cardH);
      card.setInteractive({ useHandCursor: true });

      card.on('pointerover', () => {
        drawCardBg(true);
        this.tweens.add({ targets: card, scale: 1.018, duration: 100, ease: 'Sine.easeOut' });
      });
      card.on('pointerout', () => {
        drawCardBg(false);
        this.tweens.add({ targets: card, scale: 1.0, duration: 100, ease: 'Sine.easeOut' });
      });
      card.on(
        'pointerdown',
        (
          _p: Phaser.Input.Pointer,
          _lx: number,
          _ly: number,
          event: Phaser.Types.Input.EventData
        ) => {
          event.stopPropagation();
          this.registry.set('uiPointerConsumedAt', performance.now());
          if (!this.blueprintVisible || this.blueprintRerollPending) return;
          soundEngine.unlock();
          soundEngine.playBlueprintSelect();
          this.hideBlueprintModal();
          this.events.emit('play:blueprint_pick', { id: bp.id });
        }
      );

      children.push(card);
    });

    // Bottom "换一批蓝图" Reroll Button (1 reroll per offer, AdManager compliant)
    const rerollY = cardsStartY + payload.choices.length * (cardH + cardGap) + 46;
    const rerollBtnW = 480;
    const rerollBtnH = 82;
    const rerollBtn = this.add.container(BASE_X, Math.min(GAME_HEIGHT - 84, rerollY));
    const rerollBg = this.add.graphics();
    const freeMode = adManager.isFreeFallbackMode('reroll');
    const canReroll = !payload.rerollUsed;

    rerollBg.fillStyle(canReroll ? 0x173e69 : 0x1c2536, 0.94);
    rerollBg.fillRoundedRect(-rerollBtnW / 2, -rerollBtnH / 2, rerollBtnW, rerollBtnH, 41);
    rerollBg.lineStyle(2.4, canReroll ? 0x80d8ff : 0x526780, canReroll ? 0.85 : 0.45);
    rerollBg.strokeRoundedRect(-rerollBtnW / 2, -rerollBtnH / 2, rerollBtnW, rerollBtnH, 41);

    const rerollLabelStr = !canReroll
      ? '本轮已刷新蓝图 (0/1)'
      : freeMode
      ? '↻ 限时免费刷新蓝图 (1/1)'
      : '看视频换一批 (1/1)';

    if (canReroll && !freeMode) {
      this.drawVideoPlayBadge(rerollBg, -148, 0, 34, 24);
    }

    const rerollLbl = createCrispText(
      this,
      canReroll && !freeMode ? 22 : 0,
      0,
      rerollLabelStr,
      {
        fontSize: '26px',
        fontStyle: 'bold',
        color: canReroll ? '#e8f7ff' : '#7a90ab'
      }
    ).setOrigin(0.5);

    rerollBtn.add([rerollBg, rerollLbl]);
    if (canReroll) {
      rerollBtn.setSize(rerollBtnW, rerollBtnH);
      rerollBtn.setInteractive({ useHandCursor: true });
      rerollBtn.on(
        'pointerdown',
        async (
          _p: Phaser.Input.Pointer,
          _lx: number,
          _ly: number,
          event: Phaser.Types.Input.EventData
        ) => {
          event.stopPropagation();
          this.registry.set('uiPointerConsumedAt', performance.now());
          if (!this.blueprintVisible || this.blueprintRerollPending) return;
          this.blueprintRerollPending = true;
          soundEngine.unlock();
          soundEngine.playClick();
          rerollLbl.setText(freeMode ? '正在刷新蓝图...' : '加载视频中...');

          let ok = false;
          try {
            ok = await adManager.showRewardedVideo('reroll', {
              floorsBuilt: payload.floorMilestone
            });
          } catch {
            ok = false;
          } finally {
            this.blueprintRerollPending = false;
          }

          if (this.isShutDown || !this.blueprintVisible) return;
          if (ok) {
            this.events.emit('play:blueprint_reroll');
          } else {
            rerollLbl.setText(rerollLabelStr);
          }
        }
      );
    }
    children.push(rerollBtn);

    this.blueprintContainer.add(children);
    this.blueprintContainer.setVisible(true).setAlpha(0);
    this.tweens.killTweensOf(this.blueprintContainer);
    this.tweens.add({
      targets: this.blueprintContainer,
      alpha: 1,
      duration: 210,
      ease: 'Sine.easeOut'
    });
  }

  private hideBlueprintModal(): void {
    this.blueprintVisible = false;
    this.blueprintRerollPending = false;
    this.blueprintContainer.setVisible(false);
    this.blueprintContainer.removeAll(true);
  }

  private openPauseModal(): void {
    if (this.pauseVisible) return;
    this.pauseVisible = true;
    this.pauseModeLabel.setText(
      this.currentMode === 'city'
        ? '5×5 城市建造模式'
        : this.currentMode === 'daily'
        ? `每日挑战 · ${this.currentDailyTitle || '限时特训'}`
        : '快速无尽盖楼模式'
    );
    this.pauseExitLabel.setText(this.currentMode === 'city' ? '返回城市' : '返回首页');
    if (this.currentMode === 'quick' && this.currentBlueprintSummary) {
      this.pauseBlueprintText.setText(this.currentBlueprintSummary).setVisible(true);
    } else {
      this.pauseBlueprintText.setVisible(false);
    }
    this.events.emit('play:pause');
    this.pauseContainer.setVisible(true).setAlpha(0);
    this.tweens.add({
      targets: this.pauseContainer,
      alpha: 1,
      duration: 180,
      ease: 'Sine.easeOut'
    });
  }

  private closePauseModal(emitResume: boolean): void {
    if (!this.pauseVisible) return;
    this.hidePauseModal();
    if (emitResume) {
      this.events.emit('play:resume');
    }
  }

  private hidePauseModal(): void {
    this.pauseVisible = false;
    this.pauseContainer.setVisible(false);
  }

  private ensureBaseCoinsClaimed(): void {
    if (this.settlementCoinsClaimed || this.settlementBaseCoins <= 0) return;
    this.settlementCoinsClaimed = true;
    grantCityCoins(this.settlementBaseCoins);
  }

  private drawTripleCtaButton(
    kind: 'gameover' | 'victory',
    state: 'offer' | 'loading' | 'claimed'
  ): void {
    const bg = kind === 'gameover' ? this.goTripleBg : this.vicTripleBg;
    const lbl = kind === 'gameover' ? this.goTripleLabel : this.vicTripleLabel;
    const directBtn = kind === 'gameover' ? this.goDirectClaimBtn : this.vicDirectClaimBtn;
    const directLbl = kind === 'gameover' ? this.goDirectClaimLabel : this.vicDirectClaimLabel;
    const freeMode = adManager.isFreeFallbackMode('double_rent');
    const tripleAmt = this.settlementBaseCoins * 3;

    bg.clear();
    if (state === 'claimed') {
      bg.fillStyle(0x149980, 1);
      bg.fillRoundedRect(-318, -42, 636, 84, 42);
      bg.lineStyle(3, 0xa2ffec, 0.86);
      bg.strokeRoundedRect(-318, -42, 636, 84, 42);
      lbl.setPosition(0, 0).setText('✦ 保存 / 分享大楼全览图');
      directBtn.setVisible(false);
      return;
    }

    bg.fillStyle(0xd98212, 1);
    bg.fillRoundedRect(-318, -42, 636, 84, 42);
    bg.lineStyle(3, 0xfff0a3, 0.94);
    bg.strokeRoundedRect(-318, -42, 636, 84, 42);
    bg.fillStyle(0xffffff, 0.14);
    bg.fillRoundedRect(-302, -36, 604, 28, 14);

    if (state === 'loading') {
      lbl.setPosition(0, 0).setText(freeMode ? '正在领取 3 倍金币...' : '加载激励视频中...');
    } else if (freeMode) {
      lbl.setPosition(0, 0).setText(`★ 3 倍领取 (+${tripleAmt.toLocaleString()} 金币)`);
    } else {
      this.drawVideoPlayBadge(bg, -252, 0, 36, 26);
      lbl.setPosition(18, 0).setText(`看视频 3 倍领取 (+${tripleAmt.toLocaleString()} 金币)`);
    }

    directLbl.setText(`直接领取 (+${this.settlementBaseCoins.toLocaleString()} 金币)`);
    directBtn.setVisible(true);
  }

  private claimSettlementCoins(multiplier: 1 | 3, kind: 'gameover' | 'victory'): void {
    if (this.settlementCoinsClaimed) return;
    this.settlementCoinsClaimed = true;
    const finalCoins = this.settlementBaseCoins * multiplier;
    if (finalCoins > 0) {
      grantCityCoins(finalCoins);
    }
    const targetTxt = kind === 'gameover' ? this.goCoinsText : this.vicCoinsText;
    const tag = multiplier === 3 ? '（已 3 倍领取 ✓）' : '（已领取 ✓）';
    targetTxt.setVisible(true);
    this.animateCounterRollUp(
      targetTxt,
      finalCoins,
      (v) => `💰 本局金币：+${v.toLocaleString()} ${tag}`,
      multiplier === 3 ? 520 : 280,
      multiplier === 3
    );
    this.drawTripleCtaButton(kind, 'claimed');
    this.refreshSettlementTechGuide();
  }

  private async handleTripleCoinClaim(kind: 'gameover' | 'victory'): Promise<void> {
    if (this.settlementCoinsClaimed || this.settlementTripleBusy) return;
    this.settlementTripleBusy = true;
    this.drawTripleCtaButton(kind, 'loading');
    let ok = false;
    try {
      ok = await adManager.showRewardedVideo('double_rent');
    } catch {
      ok = false;
    } finally {
      this.settlementTripleBusy = false;
    }

    if (this.isShutDown || this.settlementCoinsClaimed) return;
    if (ok) {
      soundEngine.playCoinCollect();
      this.claimSettlementCoins(3, kind);
    } else {
      this.drawTripleCtaButton(kind, 'offer');
    }
  }

  private refreshSettlementTechGuide(): void {
    const unclaimed = this.settlementCoinsClaimed ? 0 : this.settlementBaseCoins;
    const canUpgrade = hasAffordableTechUpgrade(readCityEconomy(), unclaimed);

    // GameOver modal utility row layout (Tech Guide + optional Daily Leaderboard button)
    const showLb = this.goMode === 'daily';
    this.goLeaderboardBtn.setVisible(showLb);

    if (canUpgrade) {
      this.goTechGuideBtn.setVisible(true);
      const isRound1 = this.settlementIsFirstRun;
      const w = showLb ? 396 : isRound1 ? 470 : 396;
      this.goTechGuideBg.clear();
      this.goTechGuideBg.fillStyle(isRound1 ? 0x0d7a64 : 0x115c4a, 0.98);
      this.goTechGuideBg.fillRoundedRect(-w / 2, -28, w, 56, 28);
      this.goTechGuideBg.lineStyle(2.6, isRound1 ? 0xffe678 : 0x7effc2, 0.96);
      this.goTechGuideBg.strokeRoundedRect(-w / 2, -28, w, 56, 28);
      // Red notification dot on top-right corner
      this.goTechGuideBg.fillStyle(0xff3b52, 1);
      this.goTechGuideBg.fillCircle(w / 2 - 14, -22, 9);
      this.goTechGuideBg.lineStyle(2, 0xffffff, 0.95);
      this.goTechGuideBg.strokeCircle(w / 2 - 14, -22, 9);

      this.goTechGuideLabel.setText(
        isRound1 ? '⚡ 去升级科技（可提升手感）' : '⚙ 工程科技（可升级！）'
      );
      this.goTechGuideBtn.setSize(w, 56);
      if (showLb) {
        this.goTechGuideBtn.setX(BASE_X - 134);
        this.goLeaderboardBtn.setX(BASE_X + 206);
      } else {
        this.goTechGuideBtn.setX(BASE_X);
      }
    } else {
      this.goTechGuideBtn.setVisible(false);
      if (showLb) {
        this.goLeaderboardBtn.setX(BASE_X);
      }
    }

    // Victory modal Tech Guide button
    if (canUpgrade) {
      this.vicTechGuideBtn.setVisible(true);
      this.vicTechGuideLabel.setText(
        this.settlementIsFirstRun ? '⚡ 去升级科技（可提升手感）' : '⚙ 工程科技（可升级！）'
      );
    } else {
      this.vicTechGuideBtn.setVisible(false);
    }
  }

  private async triggerRestart(): Promise<void> {
    if (this.settlementNavBusy) return;
    this.ensureBaseCoinsClaimed();
    adManager.hideCustomAd(undefined, { destroy: true });
    this.settlementNavBusy = true;
    soundEngine.unlock();
    soundEngine.playClick();

    try {
      const shown = await adManager.tryShowInterstitial({
        completedRounds: adManager.getCompletedRounds(),
        watchedRewardedThisRound: adManager.hasWatchedRewardedThisRound()
      });
      if (shown) {
        this.registry.set('postInterstitialGuardUntil', performance.now() + 350);
      }
    } finally {
      this.settlementNavBusy = false;
    }

    if (this.isShutDown) return;
    this.hideGameOver();
    this.events.emit('play:restart');
  }

  private triggerReturnToCity(): void {
    if (this.settlementNavBusy) return;
    this.ensureBaseCoinsClaimed();
    adManager.hideCustomAd(undefined, { destroy: true });
    soundEngine.unlock();
    soundEngine.playClick();
    this.hideVictory();
    this.hideGameOver();
    this.events.emit('play:city');
  }

  private async triggerReturnToMenu(): Promise<void> {
    if (this.settlementNavBusy) return;
    this.ensureBaseCoinsClaimed();
    adManager.hideCustomAd(undefined, { destroy: true });
    this.settlementNavBusy = true;
    soundEngine.unlock();
    soundEngine.playClick();

    try {
      await adManager.tryShowInterstitial({
        completedRounds: adManager.getCompletedRounds(),
        watchedRewardedThisRound: adManager.hasWatchedRewardedThisRound()
      });
    } finally {
      this.settlementNavBusy = false;
    }

    if (this.isShutDown) return;
    this.hideVictory();
    this.hideGameOver();
    this.events.emit('play:menu');
  }

  private hideGameOver(): void {
    this.gameOverVisible = false;
    this.gameOverContainer.setVisible(false);
    adManager.hideCustomAd('result', { destroy: true });
  }

  private hideVictory(): void {
    this.victoryVisible = false;
    this.victoryContainer.setVisible(false);
    adManager.hideCustomAd('result', { destroy: true });
  }

  private stopRollUpTweens(): void {
    for (const tw of this.activeRollTweens) {
      tw.stop();
    }
    this.activeRollTweens = [];
  }

  private animateCounterRollUp(
    target: Phaser.GameObjects.Text,
    finalValue: number,
    format: (v: number) => string,
    durationMs: number,
    withAudio: boolean
  ): void {
    const safeFinal = Math.max(0, Math.round(finalValue));
    if (safeFinal <= 0) {
      target.setText(format(0));
      return;
    }
    const proxy = { v: 0 };
    let lastTickAt = 0;
    target.setText(format(0));
    const tw = this.tweens.add({
      targets: proxy,
      v: safeFinal,
      duration: durationMs,
      ease: 'Cubic.easeOut',
      onUpdate: () => {
        const cur = Math.round(proxy.v);
        target.setText(format(cur));
        if (withAudio && this.time.now - lastTickAt >= 68) {
          lastTickAt = this.time.now;
          soundEngine.playRollTick(cur / safeFinal);
        }
      },
      onComplete: () => {
        target.setText(format(safeFinal));
        if (withAudio) {
          soundEngine.playRollFinish();
        }
        this.tweens.killTweensOf(target);
        target.setScale(1.18);
        this.tweens.add({
          targets: target,
          scale: 1,
          duration: 210,
          ease: 'Back.easeOut'
        });
      }
    });
    this.activeRollTweens.push(tw);
  }

  private showGameOver(payload: GameOverPayload): void {
    this.stopRollUpTweens();
    this.gameOverVisible = true;
    this.gameOverShownAt = this.time.now;
    this.goMode = payload.mode ?? 'quick';

    const blocks = payload.towerBlocks ?? [];
    const report =
      payload.inspectionReport ??
      generateInspectionReport(
        computeInspectionStatsFromBlocks(blocks, 0, 0, payload.maxCombo, false)
      );
    this.lastPosterInput = {
      mode: this.goMode,
      buildingTier: payload.buildingTier ?? null,
      buildingThemeId: payload.buildingThemeId,
      buildingName: payload.buildingName,
      floorsBuilt: payload.floorsBuilt,
      targetFloors: payload.targetFloors ?? null,
      population: payload.population,
      maxCombo: payload.maxCombo,
      inspectionReport: report,
      blocks
    };
    const analysis = analyzeTowerStraightness(blocks);
    this.lastPosterAnalysis = analysis;
    this.refreshSettlementPreview(this.lastPosterInput);

    this.goInspectTitle.setText(`《质量鉴定》 ${report.title}`).setColor(report.titleColorHex);
    this.goInspectComment.setText(`“${report.comment}”`);
    this.renderRedStamp(
      this.goStampContainer,
      report.stampText,
      report.stampColorInt,
      report.stampColorHex
    );

    if (this.goMode === 'daily') {
      const tierTag = payload.dailyTierName ? `【${payload.dailyTierName}】段位达成` : '每日挑战结算';
      this.goTitleText
        .setText(payload.dailyTierName ? `★ ${tierTag}` : '每日挑战结算')
        .setColor(payload.dailyTierColorHex ?? '#ffe680');
      this.goRankText.setText(
        `${payload.buildingName ?? '每日挑战'} · 笔直度 ${analysis.straightnessScore}%「${analysis.verdictTag}」`
      );
      this.goHeightText.setText(`${payload.floorsBuilt} 层`);
      this.goPopText.setText(payload.population.toLocaleString());
      this.goComboText.setText(`x${payload.maxCombo}`);
      if (payload.dailyRank) {
        const beat = payload.dailyBeatPercent ?? 0;
        const gapStr =
          payload.dailyAboveName && payload.dailyAboveGap
            ? ` · 距【${payload.dailyAboveName}】差 ${payload.dailyAboveGap} 层`
            : ' · 👑 全服第 1 名！';
        this.goRecordText.setText(`今日第 ${payload.dailyRank} 名 · 超越全服 ${beat}% 建筑师${gapStr}`);
      } else {
        this.goRecordText.setText('今日挑战已记录 · 点击下方查看今日 30 人榜单！');
      }
      this.goRetryLabel.setText('再次冲榜');
      this.goSecondaryLabel.setText('返回首页');
    } else if (this.goMode === 'city') {
      this.goTitleText.setText('建造失败').setColor('#ff8a96');
      this.goRankText.setText(
        `${payload.buildingName ?? '大楼'} · 笔直度 ${analysis.straightnessScore}%「${analysis.verdictTag}」`
      );
      this.goHeightText.setText(`${payload.floorsBuilt}/${payload.targetFloors ?? '?'} 层`);
      this.goPopText.setText(payload.population.toLocaleString());
      this.goComboText.setText(`x${payload.maxCombo}`);
      this.goRecordText.setText('提示：稳住最后一层楼顶即可完成封顶！');
      this.goRetryLabel.setText('立即重试');
      this.goSecondaryLabel.setText('返回城市');
    } else {
      this.goTitleText.setText('建造竣工结算').setColor('#ffffff');
      this.goRankText.setText(
        `${getArchitectTitle(payload.floorsBuilt)} · 笔直度 ${analysis.straightnessScore}%「${analysis.verdictTag}」`
      );
      this.goHeightText.setText(`${payload.floorsBuilt} 层`);
      this.goPopText.setText(payload.population.toLocaleString());
      this.goComboText.setText(`x${payload.maxCombo}`);
      this.goRecordText.setText(
        payload.isNewBest
          ? '★ 创造全新个人纪录！'
          : `历史最佳：${payload.bestFloors} 层 · ${payload.bestPopulation.toLocaleString()} 人口`
      );
      this.goRetryLabel.setText('再来一局');
      this.goSecondaryLabel.setText('返回首页');
    }

    const coinsEarned = Math.max(0, Math.floor(payload.coinsEarned ?? 0));
    this.settlementBaseCoins = coinsEarned;
    this.settlementCoinsClaimed = !(payload.coinsDeferred && coinsEarned >= 20);
    this.settlementTripleBusy = false;
    this.settlementIsFirstRun = Boolean(payload.isFirstRun);
    this.settlementDailyDateKey = payload.dailyDateKey ?? '';

    const trialSuffix = payload.skinTrialBonus ? '（含皮肤试用+30%）' : '';
    const dailyBonusSuffix =
      (payload.dailyBonusCoins ?? 0) > 0 ? ` + 段位奖 ${payload.dailyBonusCoins}` : '';
    if (coinsEarned > 0) {
      this.goCoinsText
        .setText(
          `💰 本局金币：+${coinsEarned.toLocaleString()}${dailyBonusSuffix}${trialSuffix}`
        )
        .setVisible(true);
    } else {
      this.goCoinsText.setVisible(false);
    }

    this.drawTripleCtaButton('gameover', this.settlementCoinsClaimed ? 'claimed' : 'offer');

    // New record in endless mode gets exciting 0.6s counter roll-up climax!
    if (this.goMode === 'quick' && payload.isNewBest) {
      this.goTitleText.setText('★ 新纪录竣工！').setColor('#ffe878');
      this.animateCounterRollUp(
        this.goPopText,
        payload.population,
        (v) => v.toLocaleString(),
        600,
        true
      );
    }

    const bpLine = payload.blueprintSummary ?? this.currentBlueprintSummary;
    if (this.goMode === 'daily' && (payload.dailyBonusShards ?? 0) > 0) {
      this.goBlueprintText
        .setText(`◆ 今日段位奖励已到账：+${payload.dailyBonusShards} 蓝图碎片（V2.4 兑换皮肤）`)
        .setVisible(true);
    } else if (this.goMode === 'quick' && bpLine) {
      this.goBlueprintText.setText(bpLine).setVisible(true);
    } else {
      this.goBlueprintText.setVisible(false);
    }

    this.refreshSettlementTechGuide();

    this.gameOverContainer.setVisible(true).setAlpha(0);
    this.tweens.add({
      targets: this.gameOverContainer,
      alpha: 1,
      duration: 240,
      ease: 'Sine.easeOut'
    });
    this.playStampSlam(this.goStampContainer);
    if (
      !this.posterVisible &&
      !this.settlementNavBusy &&
      !this.techModal.isOpen() &&
      !this.leaderboardModal.isOpen()
    ) {
      void adManager.showCustomAd('result');
    }
  }

  private showVictory(payload: CityVictoryPayload): void {
    this.stopRollUpTweens();
    this.victoryVisible = true;
    this.victoryShownAt = this.time.now;
    this.victoryIsDaily = Boolean(payload.isDaily);

    const blocks = payload.towerBlocks ?? [];
    const report =
      payload.inspectionReport ??
      generateInspectionReport(
        computeInspectionStatsFromBlocks(blocks, 0, 0, payload.maxCombo, true)
      );
    this.lastPosterInput = {
      mode: payload.isDaily ? 'daily' : 'city',
      buildingTier: payload.tier ?? null,
      buildingThemeId: payload.buildingThemeId,
      buildingName: payload.isDaily ? `每日挑战 · ${payload.dailyName ?? payload.name}` : payload.name,
      floorsBuilt: payload.floorsBuilt,
      targetFloors: payload.targetFloors,
      population: payload.population,
      maxCombo: payload.maxCombo,
      stars: payload.stars,
      inspectionReport: report,
      blocks
    };
    const analysis = analyzeTowerStraightness(blocks);
    this.lastPosterAnalysis = analysis;
    this.refreshSettlementPreview(this.lastPosterInput);

    this.vicInspectTitle.setText(`《质量鉴定》 ${report.title}`).setColor(report.titleColorHex);
    this.vicInspectText.setText(`“${report.comment}”`);
    this.renderRedStamp(
      this.vicStampContainer,
      report.stampText,
      report.stampColorInt,
      report.stampColorHex
    );

    if (payload.isDaily) {
      this.vicTitleText.setText('每日挑战达成！').setColor('#ffe680');
      this.vicBadgeText
        .setText(
          `⚡ ${payload.dailyName ?? payload.name} · 笔直度 ${analysis.straightnessScore}%「${analysis.verdictTag}」`
        )
        .setColor('#8ef8ff');
      const totalDays = payload.totalCompletedDays ?? 1;
      const streak = payload.currentStreak ?? 1;
      this.vicSavedHint
        .setText(`今日打卡成功 · 累计通关 ${totalDays} 天 · 连续打卡 ${streak} 天`)
        .setColor('#ffe680');
      this.vicPrimaryLabel.setText('返回首页');
    } else {
      const def = BUILDING_DEFS[payload.tier ?? 'blue'];
      this.vicTitleText.setText('封顶竣工！').setColor('#ffe680');
      this.vicBadgeText
        .setText(`${def.shortName} · ${payload.name} · 笔直度 ${analysis.straightnessScore}%「${analysis.verdictTag}」`)
        .setColor(def.accentHex);
      this.vicSavedHint.setText('新大楼已正式入驻 5×5 都市棋盘').setColor('#8ce6b8');
      this.vicPrimaryLabel.setText('返回城市');
    }
    this.vicStarsText.setText('★'.repeat(payload.stars) + '☆'.repeat(3 - payload.stars));
    this.vicHeightText.setText(`${payload.floorsBuilt}/${payload.targetFloors} 层`);
    this.vicPopText.setText(payload.population.toLocaleString());
    this.vicComboText.setText(`x${payload.maxCombo}`);

    const vicCoins = Math.max(0, Math.floor(payload.coinsEarned ?? 0));
    this.settlementBaseCoins = vicCoins;
    this.settlementCoinsClaimed = !(payload.coinsDeferred && vicCoins >= 20);
    this.settlementTripleBusy = false;
    this.settlementIsFirstRun = Boolean(payload.isFirstRun);
    this.settlementDailyDateKey = payload.dailyDateKey ?? '';
    const trialSuffix = payload.skinTrialBonus ? '（含皮肤试用+30%）' : '';

    if (vicCoins > 0) {
      this.vicCoinsText.setVisible(true);
    } else {
      this.vicCoinsText.setVisible(false);
    }

    this.drawTripleCtaButton('victory', this.settlementCoinsClaimed ? 'claimed' : 'offer');
    this.refreshSettlementTechGuide();

    this.victoryContainer.setVisible(true).setAlpha(0);
    this.tweens.add({
      targets: this.victoryContainer,
      alpha: 1,
      duration: 260,
      ease: 'Sine.easeOut'
    });
    this.playStampSlam(this.vicStampContainer);
    if (
      !this.posterVisible &&
      !this.settlementNavBusy &&
      !this.techModal.isOpen() &&
      !this.leaderboardModal.isOpen()
    ) {
      void adManager.showCustomAd('result');
    }

    // 0.6s high-dopamine counter roll-up for Victory population & coins!
    this.animateCounterRollUp(
      this.vicPopText,
      payload.population,
      (v) => v.toLocaleString(),
      600,
      true
    );
    if (vicCoins > 0) {
      this.animateCounterRollUp(
        this.vicCoinsText,
        vicCoins,
        (v) => `💰 竣工金币：+${v.toLocaleString()}${trialSuffix}`,
        620,
        false
      );
    }

    // Animated golden sheen sweep across Victory header
    if (this.vicShimmerGraphics) {
      this.vicShimmerTween?.stop();
      this.vicShimmerGraphics.setX(-40).setAlpha(0.95);
      this.vicShimmerTween = this.tweens.add({
        targets: this.vicShimmerGraphics,
        x: 560,
        alpha: 0,
        duration: 1150,
        ease: 'Cubic.easeInOut',
        repeat: 2,
        repeatDelay: 900
      });
    }
  }

  private createPosterModal(): void {
    this.posterContainer = this.add.container(0, 0).setDepth(52).setVisible(false);

    const backdrop = this.add.graphics();
    backdrop.fillStyle(0x040914, 0.92);
    backdrop.fillRect(0, 0, GAME_WIDTH, GAME_HEIGHT);
    backdrop.setInteractive(
      new Phaser.Geom.Rectangle(0, 0, GAME_WIDTH, GAME_HEIGHT),
      Phaser.Geom.Rectangle.Contains
    );
    backdrop.on(
      'pointerdown',
      (
        _p: Phaser.Input.Pointer,
        _lx: number,
        _ly: number,
        event: Phaser.Types.Input.EventData
      ) => {
        event.stopPropagation();
        this.registry.set('uiPointerConsumedAt', performance.now());
      }
    );

    const topPad = Math.max(24, this.topBarY + 6);
    const botReserve = 282;
    const availH = GAME_HEIGHT - topPad - botReserve;
    const posterH = Math.min(1060, availH);
    const posterW = Math.round(posterH * (POSTER_WIDTH / POSTER_HEIGHT));
    const posterY = topPad + availH * 0.5;

    const frame = this.add.graphics();
    frame.fillStyle(0x0e1c33, 0.95);
    frame.fillRoundedRect(BASE_X - posterW / 2 - 8, posterY - posterH / 2 - 8, posterW + 16, posterH + 16, 26);
    frame.lineStyle(2.5, 0xd8ecff, 0.55);
    frame.strokeRoundedRect(
      BASE_X - posterW / 2 - 8,
      posterY - posterH / 2 - 8,
      posterW + 16,
      posterH + 16,
      26
    );

    const texKey = 'tower-share-poster';
    if (this.textures.exists(texKey)) {
      this.posterCanvasTexture = this.textures.get(texKey) as Phaser.Textures.CanvasTexture;
    } else {
      this.posterCanvasTexture = this.textures.createCanvas(texKey, POSTER_WIDTH, POSTER_HEIGHT);
    }

    this.posterPreviewImg = this.add
      .image(BASE_X, posterY, texKey)
      .setDisplaySize(posterW, posterH);

    this.posterToastText = createCrispText(this, BASE_X, GAME_HEIGHT - 264, '', {
      fontSize: '23px',
      fontStyle: 'bold',
      color: '#9cfce8'
    })
      .setOrigin(0.5)
      .setAlpha(0);

    const makeActionBtn = (
      x: number,
      y: number,
      w: number,
      h: number,
      fill: number,
      stroke: number,
      label: string,
      onTap: () => void
    ) => {
      const btn = this.add.container(x, y);
      const bg = this.add.graphics();
      bg.fillStyle(fill, 1);
      bg.fillRoundedRect(-w / 2, -h / 2, w, h, h / 2);
      bg.lineStyle(2.5, stroke, 0.78);
      bg.strokeRoundedRect(-w / 2, -h / 2, w, h, h / 2);
      const txt = createCrispText(this, 0, 0, label, {
        fontSize: w < 380 ? '28px' : '34px',
        fontStyle: 'bold',
        color: '#ffffff',
        letterSpacing: 1
      }).setOrigin(0.5);
      btn.add([bg, txt]);
      btn.setSize(w, h);
      btn.setInteractive({ useHandCursor: true });
      btn.on(
        'pointerdown',
        (
          _p: Phaser.Input.Pointer,
          _lx: number,
          _ly: number,
          event: Phaser.Types.Input.EventData
        ) => {
          event.stopPropagation();
          this.registry.set('uiPointerConsumedAt', performance.now());
          soundEngine.unlock();
          soundEngine.playClick();
          this.tweens.add({ targets: btn, scale: 0.95, duration: 60, yoyo: true });
          onTap();
        }
      );
      return btn;
    };

    const actionButtons: Phaser.GameObjects.Container[] = [];
    if (isWeChatMiniGame()) {
      actionButtons.push(
        makeActionBtn(BASE_X - 172, GAME_HEIGHT - 190, 324, 88, 0x168f7a, 0x9cfce8, '保存 / 分享大图', () => {
          void this.triggerPosterExport('image');
        }),
        makeActionBtn(BASE_X + 172, GAME_HEIGHT - 190, 324, 88, 0x2574db, 0xcbe3ff, '转发给好友', () => {
          void this.triggerPosterExport('card');
        })
      );
    } else {
      actionButtons.push(
        makeActionBtn(BASE_X, GAME_HEIGHT - 190, 520, 90, 0x168f7a, 0x9cfce8, '保存 / 分享大楼全览图', () => {
          void this.triggerPosterExport('image');
        })
      );
    }

    const closeBtn = this.add.container(BASE_X, GAME_HEIGHT - 84);
    const closeLbl = createCrispText(this, 0, 0, '返回结算面板', {
      fontSize: '28px',
      color: '#a8c6e8'
    }).setOrigin(0.5);
    closeBtn.add(closeLbl);
    closeBtn.setSize(300, 66);
    closeBtn.setInteractive({ useHandCursor: true });
    closeBtn.on(
      'pointerdown',
      (
        _p: Phaser.Input.Pointer,
        _lx: number,
        _ly: number,
        event: Phaser.Types.Input.EventData
      ) => {
        event.stopPropagation();
        this.registry.set('uiPointerConsumedAt', performance.now());
        soundEngine.playClick();
        this.hidePosterModal();
      }
    );

    this.posterContainer.add([
      backdrop,
      frame,
      this.posterPreviewImg,
      this.posterToastText,
      ...actionButtons,
      closeBtn
    ]);
  }

  private openPosterModal(): void {
    if (!this.lastPosterInput || !this.posterCanvasTexture) return;
    adManager.hideCustomAd(undefined, { destroy: true });
    const ctx = this.posterCanvasTexture.getContext();
    this.lastPosterAnalysis = renderTowerPoster(ctx, {
      ...this.lastPosterInput,
      getTextureSource: (key) => {
        if (!this.textures.exists(key)) return null;
        return this.textures.get(key).getSourceImage() as CanvasImageSource;
      }
    });
    refreshCanvasTexture(this.posterCanvasTexture);

    this.posterVisible = true;
    this.posterContainer.setVisible(true).setAlpha(0);
    this.tweens.add({
      targets: this.posterContainer,
      alpha: 1,
      duration: 200,
      ease: 'Sine.easeOut'
    });
  }

  private hidePosterModal(restoreResultAd = true): void {
    this.posterVisible = false;
    this.posterContainer.setVisible(false);
    if (
      restoreResultAd &&
      !this.isShutDown &&
      !this.settlementNavBusy &&
      (this.gameOverVisible || this.victoryVisible) &&
      !this.techModal.isOpen() &&
      !this.leaderboardModal.isOpen()
    ) {
      void adManager.showCustomAd('result');
    }
  }

  private showPosterToast(message: string): void {
    this.posterToastTween?.stop();
    this.posterToastText.setText(message).setAlpha(1);
    this.posterToastTween = this.tweens.add({
      targets: this.posterToastText,
      alpha: 0,
      delay: 1800,
      duration: 450,
      ease: 'Sine.easeOut'
    });
  }

  private async triggerPosterExport(mode: 'image' | 'card'): Promise<void> {
    if (!this.posterCanvasTexture) return;
    const canvas = this.posterCanvasTexture.getCanvas();
    const floors = this.lastPosterInput?.floorsBuilt ?? 0;
    const score = this.lastPosterAnalysis?.straightnessScore ?? 100;
    const title =
      this.lastPosterAnalysis?.shareTitle ??
      `我在《高空叠楼大师》盖了 ${floors} 层（笔直度 ${score}%）！快来挑战`;
    const filename = `sky-tower-${floors}F-${score}pct.png`;

    const result = await sharePosterCanvas(canvas, title, filename, mode);
    this.showPosterToast(result.message);
  }

  public update(time: number, delta: number): void {
    const dt = delta / 1000;

    // 5-second revive countdown (paused while ad overlay is showing)
    if (this.reviveVisible && !this.reviveAdPending) {
      this.reviveCountdown -= dt;
      if (this.reviveCountdown <= 0) {
        this.reviveCountdown = 0;
        this.declineReviveOffer();
      } else {
        this.drawReviveCountdownRing();
      }
    }

    const t = time * 0.001;
    if (this.currentIsFinalSprint && !this.flyoverActive) {
      this.drawTopProgressBar(t * 10.5);
    }

    // High-danger tower sway pulsing crimson screen-edge warning
    this.dangerSwayAlpha += (this.dangerSwayTarget - this.dangerSwayAlpha) * Math.min(1, dt * 7);
    if (this.dangerSwayAlpha > 0.015) {
      const dPulse = 0.55 + 0.45 * Math.sin(t * 12.5);
      this.dangerSwayGraphics.setVisible(true).setAlpha(0.46 * this.dangerSwayAlpha * dPulse);
    } else if (this.dangerSwayGraphics.visible) {
      this.dangerSwayAlpha = 0;
      this.dangerSwayGraphics.setVisible(false);
    }

    const targetAlpha = this.feverActive ? 1 : 0;
    this.feverAlpha += (targetAlpha - this.feverAlpha) * Math.min(1, dt * 8);

    if (this.feverAlpha > 0.01) {
      const pulse = 0.68 + 0.32 * Math.sin(t * 7.2);
      const a = 0.46 * this.feverAlpha * pulse;
      this.feverAuraGraphics.setVisible(true).setAlpha(a);

      this.feverLinesGraphics.setVisible(true).clear();
      this.feverLinesGraphics.lineStyle(2.5, 0xfff0a8, 0.36 * this.feverAlpha);
      for (let i = 0; i < 4; i++) {
        const isLeft = i % 2 === 0;
        const laneX = isLeft ? 18 + i * 16 : GAME_WIDTH - 18 - i * 16;
        const speed = 520 + (i % 2) * 180;
        const lineY = GAME_HEIGHT - (((t * speed + i * 380) % (GAME_HEIGHT + 240)) - 120);
        const len = 76 + (i % 2) * 36;
        this.feverLinesGraphics.lineBetween(laneX, lineY, laneX, lineY + len);
      }
    } else {
      if (!this.feverActive && this.feverAlpha < 0.005) {
        this.feverAlpha = 0;
      }
      if (this.feverAuraGraphics.visible) {
        this.feverAuraGraphics.setVisible(false);
        this.feverLinesGraphics.clear().setVisible(false);
      }
    }
  }
}
