import Phaser from 'phaser';
import { soundEngine } from '../audio/soundEngine.ts';
import { BASE_X, GAME_HEIGHT, GAME_WIDTH } from '../config/constants.ts';
import {
  type AchievementDef,
  evaluateGameplayAchievements,
  getAchievementProgress
} from '../data/achievements.ts';
import {
  collectCityRent,
  computePendingRent,
  getTotalTechLevel,
  hasAffordableTechUpgrade,
  type PendingRentInfo,
  readCityEconomy
} from '../data/cityEconomy.ts';
import { evaluateThemeUnlocks } from '../data/themes.ts';
import {
  BUILDING_DEFS,
  BUILDING_TIERS,
  type BuildingTier,
  canBuildTierAt,
  CITY_GRID_SIZE,
  type CityBoardState,
  type CityRank,
  demolishBuilding,
  getCityBuildingCount,
  getCityRank,
  getCityRankProgress,
  getCityTotalPopulation,
  getHighestUnlockedTierAt,
  getTileSynergy,
  getTwinTowerLinks,
  type PlacedBuilding
} from '../rules/cityRules.ts';
import { isWeChatMiniGame, shareCityToWeChat } from '../platform/wxAdapter.ts';
import { adManager } from '../services/AdManager.ts';
import {
  readCityBoard,
  readLastCityRankLevel,
  writeCityBoard,
  writeLastCityRankLevel
} from '../utils/storage.ts';
import { createCrispText, getTopSafeInset } from '../utils/ui.ts';
import { applySceneViewport } from '../utils/viewport.ts';
import { showCityPosterModal } from '../visuals/posterGenerator.ts';
import { TechTreeModal } from '../visuals/techTreeModal.ts';

const TIER_MINI_COLORS: Record<
  BuildingTier,
  { frontTop: number; frontBot: number; side: number; roof: number; glow: number }
> = {
  blue: {
    frontTop: 0x2a76c7,
    frontBot: 0x16447a,
    side: 0x0f2f54,
    roof: 0x9ecaff,
    glow: 0x4da3ff
  },
  red: {
    frontTop: 0xc2404d,
    frontBot: 0x73212a,
    side: 0x4f151b,
    roof: 0xffadb5,
    glow: 0xff6b6b
  },
  green: {
    frontTop: 0x26996f,
    frontBot: 0x14573e,
    side: 0x0d3d2b,
    roof: 0x9ef5cf,
    glow: 0x46d68f
  },
  yellow: {
    frontTop: 0xd9a12b,
    frontBot: 0x855c12,
    side: 0x5c3e09,
    roof: 0xfff0a8,
    glow: 0xffd454
  }
};

interface TrafficVehicle {
  pos: number; // 0..1 around perimeter
  speed: number;
  dir: 1 | -1;
  laneInset: number;
  color: number;
}

interface TwinkleWindow {
  x: number;
  y: number;
  seed: number;
}

interface ThreeStarRoof {
  x: number;
  y: number;
  seed: number;
}

interface HighlightCell {
  cx: number;
  cy: number;
  color: number;
}

export default class CityScene extends Phaser.Scene {
  private board!: CityBoardState;
  private selectedCell: { row: number; col: number } | null = null;

  private barY = 18;
  private barH = 104;
  private econBarY = 132;
  private econBarH = 52;
  private tileSize = 134;
  private tileGap = 12;
  private gridTotal = 718;
  private gridStartX = 91;
  private gridStartY = 222;
  private roadPad = 24;
  private panelY = 984;
  private panelH = 588;

  private totalPopText!: Phaser.GameObjects.Text;
  private countSubText!: Phaser.GameObjects.Text;
  private rankPillBg!: Phaser.GameObjects.Graphics;
  private rankText!: Phaser.GameObjects.Text;
  private progressGraphics!: Phaser.GameObjects.Graphics;
  private progressText!: Phaser.GameObjects.Text;

  private walletText!: Phaser.GameObjects.Text;
  private walletCenter = { x: 156, y: 158 };
  private rentBtnContainer!: Phaser.GameObjects.Container;
  private rentBtnBg!: Phaser.GameObjects.Graphics;
  private rentBtnLabel!: Phaser.GameObjects.Text;
  private techBtnLabel!: Phaser.GameObjects.Text;
  private techRedDot!: Phaser.GameObjects.Graphics;
  private rentModal!: Phaser.GameObjects.Container;
  private rentModalVisible = false;
  private rentDoubleBusy = false;
  private techModal!: TechTreeModal;
  private rentPollTimer: Phaser.Time.TimerEvent | null = null;
  private lastPendingRent: PendingRentInfo | null = null;
  private builtTileCenters: Array<{ cx: number; cy: number }> = [];
  private isShutDown = false;

  private trafficGraphics!: Phaser.GameObjects.Graphics;
  private cityFxGraphics!: Phaser.GameObjects.Graphics;
  private gridLayer!: Phaser.GameObjects.Container;
  private panelLayer!: Phaser.GameObjects.Container;
  private rulesModal!: Phaser.GameObjects.Container;

  private vehicles: TrafficVehicle[] = [];
  private roadLoopRect = { x: 0, y: 0, w: 0, h: 0 };
  private yellowLotDots: Array<{ x: number; y: number }> = [];
  private adjHighlights: HighlightCell[] = [];
  private twinkleWindows: TwinkleWindow[] = [];
  private threeStarRoofs: ThreeStarRoof[] = [];
  private twinLinks: Array<{ x1: number; y1: number; x2: number; y2: number }> = [];
  private ecoCoreTiles: Array<{ cx: number; cy: number }> = [];

  constructor() {
    super('city');
  }

  public init(): void {
    this.selectedCell = null;
    this.yellowLotDots = [];
    this.adjHighlights = [];
    this.twinkleWindows = [];
    this.threeStarRoofs = [];
    this.twinLinks = [];
    this.ecoCoreTiles = [];
    this.builtTileCenters = [];
    this.rentModalVisible = false;
    this.rentDoubleBusy = false;
    this.rentPollTimer = null;
    this.lastPendingRent = null;
    this.isShutDown = false;
    this.computeLayout();
  }

  private computeLayout(): void {
    const safeTop = getTopSafeInset(GAME_HEIGHT);
    const compact = safeTop > 40;
    this.barY = compact ? safeTop : 18;
    this.barH = compact ? 98 : 104;
    this.econBarY = this.barY + this.barH + 8;
    this.econBarH = compact ? 48 : 52;

    if (!compact) {
      this.tileSize = 134;
      this.tileGap = 12;
      this.roadPad = 24;
      this.gridTotal = CITY_GRID_SIZE * this.tileSize + (CITY_GRID_SIZE - 1) * this.tileGap;
      this.gridStartX = (GAME_WIDTH - this.gridTotal) / 2;
      this.gridStartY = this.econBarY + this.econBarH + this.roadPad + 14;
      this.panelY = this.gridStartY + this.gridTotal + this.roadPad + 18;
      this.panelH = GAME_HEIGHT - this.panelY - 22;
      return;
    }

    this.roadPad = 20;
    this.tileGap = 10;
    const available = GAME_HEIGHT - (this.econBarY + this.econBarH) - 16;
    const targetPanelH = Math.min(490, Math.max(430, Math.round(available * 0.37)));
    const maxGridTotal = available - targetPanelH - (this.roadPad + 12) * 2 - 10;
    this.tileSize = Math.min(134, Math.max(108, Math.floor((maxGridTotal - 4 * this.tileGap) / 5)));
    this.gridTotal = CITY_GRID_SIZE * this.tileSize + (CITY_GRID_SIZE - 1) * this.tileGap;
    this.gridStartX = (GAME_WIDTH - this.gridTotal) / 2;
    this.gridStartY = this.econBarY + this.econBarH + this.roadPad + 12;
    this.panelY = this.gridStartY + this.gridTotal + this.roadPad + 14;
    this.panelH = GAME_HEIGHT - this.panelY - 18;
  }

  public create(): void {
    adManager.hideCustomAd(undefined, { destroy: true });
    applySceneViewport(this);
    this.board = readCityBoard();

    this.drawBackdropAndStreets();
    this.initTrafficVehicles();
    this.createTopBar();
    this.createEconomyBar();

    this.trafficGraphics = this.add.graphics().setDepth(6);
    this.gridLayer = this.add.container(0, 0).setDepth(15);
    this.cityFxGraphics = this.add.graphics().setDepth(19);
    this.panelLayer = this.add.container(0, 0).setDepth(25);
    this.createRulesModal();
    this.createRentModal();
    this.techModal = new TechTreeModal(this, {
      depth: 58,
      onUpgraded: () => this.refreshEconomyBar()
    });

    this.renderBoard();
    this.renderBottomPanel();
    this.refreshEconomyBar();
    const promoted = this.checkRankPromotion();
    this.checkCityAchievements(promoted);

    this.rentPollTimer = this.time.addEvent({
      delay: 3000,
      loop: true,
      callback: () => this.refreshEconomyBar()
    });

    this.events.once('shutdown', () => {
      this.isShutDown = true;
      this.rentPollTimer?.remove(false);
      this.rentPollTimer = null;
      this.gridLayer.removeAll(true);
      this.panelLayer.removeAll(true);
    });
  }

  private drawBackdropAndStreets(): void {
    const bg = this.add.graphics().setDepth(0);
    bg.fillGradientStyle(0x10233d, 0x10233d, 0x1b3759, 0x1b3759, 1);
    bg.fillRect(0, 0, GAME_WIDTH, GAME_HEIGHT * 0.65);
    bg.fillGradientStyle(0x1b3759, 0x1b3759, 0x0b1524, 0x0b1524, 1);
    bg.fillRect(0, GAME_HEIGHT * 0.65, GAME_WIDTH, GAME_HEIGHT * 0.35);

    const pad = this.roadPad;
    const roadX = this.gridStartX - pad;
    const roadY = this.gridStartY - pad;
    const roadSize = this.gridTotal + pad * 2;
    this.roadLoopRect = { x: roadX, y: roadY, w: roadSize, h: roadSize };

    // Outer greenery park border
    bg.fillStyle(0x1f4f3f, 0.95);
    bg.fillRoundedRect(roadX - 16, roadY - 16, roadSize + 32, roadSize + 32, 34);

    // Asphalt avenue loop
    bg.fillStyle(0x232d3b, 1);
    bg.fillRoundedRect(roadX, roadY, roadSize, roadSize, 26);

    // Dashed avenue lane markings along perimeter
    bg.lineStyle(2.5, 0xf2c85b, 0.45);
    const laneOffset = 14;
    for (let x = roadX + 26; x < roadX + roadSize - 26; x += 30) {
      bg.lineBetween(x, roadY + laneOffset, x + 16, roadY + laneOffset);
      bg.lineBetween(x, roadY + roadSize - laneOffset, x + 16, roadY + roadSize - laneOffset);
    }
    for (let y = roadY + 26; y < roadY + roadSize - 26; y += 30) {
      bg.lineBetween(roadX + laneOffset, y, roadX + laneOffset, y + 16);
      bg.lineBetween(roadX + roadSize - laneOffset, y, roadX + roadSize - laneOffset, y + 16);
    }

    // Inner concrete city foundation slab
    bg.fillStyle(0x172436, 1);
    bg.fillRoundedRect(
      this.gridStartX - 12,
      this.gridStartY - 12,
      this.gridTotal + 24,
      this.gridTotal + 24,
      18
    );

    // Minimalist street trees
    const treePositions = [
      { x: roadX - 4, y: roadY + 70 },
      { x: roadX - 4, y: roadY + roadSize * 0.5 },
      { x: roadX - 4, y: roadY + roadSize - 70 },
      { x: roadX + roadSize + 4, y: roadY + 70 },
      { x: roadX + roadSize + 4, y: roadY + roadSize * 0.5 },
      { x: roadX + roadSize + 4, y: roadY + roadSize - 70 },
      { x: roadX + 120, y: roadY - 4 },
      { x: roadX + roadSize - 120, y: roadY - 4 },
      { x: roadX + 120, y: roadY + roadSize + 4 },
      { x: roadX + roadSize - 120, y: roadY + roadSize + 4 }
    ];
    for (const tp of treePositions) {
      bg.fillStyle(0x0c1a15, 0.45);
      bg.fillCircle(tp.x + 3, tp.y + 4, 12);
      bg.fillStyle(0x2d7a55, 1);
      bg.fillCircle(tp.x, tp.y, 12);
      bg.fillStyle(0x52bd84, 0.85);
      bg.fillCircle(tp.x - 3, tp.y - 3, 7);
    }
  }

  private initTrafficVehicles(): void {
    this.vehicles = [
      { pos: 0.05, speed: 0.036, dir: 1, laneInset: 10, color: 0xfff3cf },
      { pos: 0.31, speed: 0.042, dir: 1, laneInset: 10, color: 0xffeeb8 },
      { pos: 0.58, speed: 0.034, dir: 1, laneInset: 10, color: 0xfff7de },
      { pos: 0.82, speed: 0.039, dir: 1, laneInset: 10, color: 0xffe6a3 },
      { pos: 0.18, speed: 0.044, dir: -1, laneInset: 19, color: 0xff7070 },
      { pos: 0.67, speed: 0.038, dir: -1, laneInset: 19, color: 0xff8a7a }
    ];
  }

  private sampleRoadPoint(
    pos: number,
    inset: number
  ): { x: number; y: number; dx: number; dy: number } {
    const rx = this.roadLoopRect.x + inset;
    const ry = this.roadLoopRect.y + inset;
    const rw = this.roadLoopRect.w - inset * 2;
    const rh = this.roadLoopRect.h - inset * 2;
    const perimeter = 2 * (rw + rh);
    const d = (((pos % 1) + 1) % 1) * perimeter;

    if (d < rw) {
      return { x: rx + d, y: ry, dx: 1, dy: 0 };
    }
    if (d < rw + rh) {
      return { x: rx + rw, y: ry + (d - rw), dx: 0, dy: 1 };
    }
    if (d < rw * 2 + rh) {
      return { x: rx + rw - (d - rw - rh), y: ry + rh, dx: -1, dy: 0 };
    }
    return { x: rx, y: ry + rh - (d - rw * 2 - rh), dx: 0, dy: -1 };
  }

  private createTopBar(): void {
    const barX = 24;
    const barY = this.barY;
    const barW = GAME_WIDTH - 48; // 852
    const barH = this.barH;
    const centerY = barY + barH / 2;

    const glass = this.add.graphics().setDepth(20);
    glass.fillStyle(0x0a1426, 0.7);
    glass.fillRoundedRect(barX, barY, barW, barH, 30);
    glass.lineStyle(2.5, 0xd8ebff, 0.32);
    glass.strokeRoundedRect(barX, barY, barW, barH, 30);
    glass.fillStyle(0xffffff, 0.08);
    glass.fillRoundedRect(barX + 8, barY + 4, barW - 16, 36, 22);

    // Back to Home button
    const backBtn = this.add.container(98, centerY).setDepth(22);
    const backBg = this.add.graphics();
    backBg.fillStyle(0xffffff, 0.12);
    backBg.fillRoundedRect(-56, -28, 112, 56, 20);
    backBg.lineStyle(2, 0xd8ebff, 0.3);
    backBg.strokeRoundedRect(-56, -28, 112, 56, 20);
    const backLbl = createCrispText(this, 0, 0, '← 首页', {
      fontSize: '23px',
      fontStyle: 'bold',
      color: '#eaf4ff'
    }).setOrigin(0.5);
    backBtn.add([backBg, backLbl]);
    backBtn.setSize(112, 56);
    backBtn.setInteractive({ useHandCursor: true });
    backBtn.on('pointerdown', () => {
      soundEngine.unlock();
      soundEngine.playClick();
      this.scene.start('menu');
    });

    // City total population + tile count sub-label
    createCrispText(this, 174, barY + 14, '城市总人口', {
      fontSize: '20px',
      color: '#9dbbe0'
    }).setDepth(21);
    this.totalPopText = createCrispText(this, 174, barY + 38, '0', {
      fontSize: '36px',
      fontStyle: 'bold',
      color: '#ffd875'
    }).setDepth(21);
    this.countSubText = createCrispText(this, 174, barY + barH - 28, '规模 0 / 25', {
      fontSize: '18px',
      color: '#a8c6e6'
    }).setDepth(21);

    // Dynamic Rank Pill + ultra-thin Promotion Progress Bar
    this.rankPillBg = this.add.graphics().setDepth(21);
    this.rankText = createCrispText(this, 514, barY + 35, '', {
      fontSize: '23px',
      fontStyle: 'bold',
      color: '#ffffff'
    })
      .setOrigin(0.5)
      .setDepth(22);

    this.progressGraphics = this.add.graphics().setDepth(21);
    this.progressText = createCrispText(this, 514, barY + barH - 22, '', {
      fontSize: '17px',
      color: '#b6d2f0'
    })
      .setOrigin(0.5)
      .setDepth(22);

    // Share Poster Button (vector share icon)
    const shareBtn = this.add.container(726, centerY).setDepth(22);
    const shareBg = this.add.graphics();
    shareBg.fillStyle(0x2771d4, 0.36);
    shareBg.fillCircle(0, 0, 32);
    shareBg.lineStyle(2, 0x8cc8ff, 0.65);
    shareBg.strokeCircle(0, 0, 32);

    const shareIcon = this.add.graphics();
    shareIcon.lineStyle(3.2, 0xf2f8ff, 1);
    // Tray + upward share arrow
    shareIcon.beginPath();
    shareIcon.moveTo(-12, 2);
    shareIcon.lineTo(-12, 12);
    shareIcon.lineTo(12, 12);
    shareIcon.lineTo(12, 2);
    shareIcon.moveTo(0, 6);
    shareIcon.lineTo(0, -13);
    shareIcon.moveTo(-7, -6);
    shareIcon.lineTo(0, -13);
    shareIcon.lineTo(7, -6);
    shareIcon.strokePath();

    shareBtn.add([shareBg, shareIcon]);
    shareBtn.setSize(68, 68);
    shareBtn.setInteractive({ useHandCursor: true });
    shareBtn.on('pointerdown', () => {
      soundEngine.unlock();
      soundEngine.playClick();
      this.handleShareCity();
    });

    // Rules "?" Button
    const helpBtn = this.add.container(808, centerY).setDepth(22);
    const helpBg = this.add.graphics();
    helpBg.fillStyle(0xffffff, 0.12);
    helpBg.fillCircle(0, 0, 32);
    helpBg.lineStyle(2, 0xd8ebff, 0.42);
    helpBg.strokeCircle(0, 0, 32);
    const helpLbl = createCrispText(this, 0, 0, '?', {
      fontSize: '32px',
      fontStyle: 'bold',
      color: '#f2f8ff'
    }).setOrigin(0.5);
    helpBtn.add([helpBg, helpLbl]);
    helpBtn.setSize(68, 68);
    helpBtn.setInteractive({ useHandCursor: true });
    helpBtn.on('pointerdown', () => {
      soundEngine.unlock();
      soundEngine.playClick();
      this.openRulesModal();
    });

    this.refreshHeaderStats();
  }

  private createEconomyBar(): void {
    const y = this.econBarY;
    const h = this.econBarH;
    const cy = y + h / 2;

    // 1. Left: City Coins Wallet pill
    const walletX = 24;
    const walletW = 264;
    this.walletCenter = { x: walletX + walletW / 2, y: cy };
    const walletBg = this.add.graphics().setDepth(20);
    walletBg.fillStyle(0x241b07, 0.88);
    walletBg.fillRoundedRect(walletX, y, walletW, h, 24);
    walletBg.lineStyle(2, 0xffdf66, 0.72);
    walletBg.strokeRoundedRect(walletX, y, walletW, h, 24);

    // Crisp vector coin emblem
    walletBg.fillStyle(0xffd44d, 1);
    walletBg.fillCircle(walletX + 28, cy, 13);
    walletBg.lineStyle(2, 0xfff5bd, 0.9);
    walletBg.strokeCircle(walletX + 28, cy, 13);

    this.walletText = createCrispText(this, walletX + 50, cy, '资金 0', {
      fontSize: '22px',
      fontStyle: 'bold',
      color: '#ffe680'
    })
      .setOrigin(0, 0.5)
      .setDepth(21);

    // 2. Center: Floating One-Tap Collect Rent CTA button
    const rentW = 310;
    const rentCx = BASE_X;
    this.rentBtnContainer = this.add.container(rentCx, cy).setDepth(22);
    this.rentBtnBg = this.add.graphics();
    this.rentBtnLabel = createCrispText(this, 0, 0, '租金产出中...', {
      fontSize: '21px',
      fontStyle: 'bold',
      color: '#a8c6e6'
    }).setOrigin(0.5);
    this.rentBtnContainer.add([this.rentBtnBg, this.rentBtnLabel]);
    this.rentBtnContainer.setSize(rentW, h);
    this.rentBtnContainer.setInteractive({ useHandCursor: true });
    this.rentBtnContainer.on(
      'pointerdown',
      (
        _p: Phaser.Input.Pointer,
        _lx: number,
        _ly: number,
        event: Phaser.Types.Input.EventData
      ) => {
        event.stopPropagation();
        soundEngine.unlock();
        this.handleCollectRentTap();
      }
    );

    // 3. Right: Crane Tech Tree button
    const techW = 248;
    const techCx = GAME_WIDTH - 24 - techW / 2;
    const techBtn = this.add.container(techCx, cy).setDepth(22);
    const techBg = this.add.graphics();
    techBg.fillStyle(0x132b4a, 0.92);
    techBg.fillRoundedRect(-techW / 2, -h / 2, techW, h, 24);
    techBg.lineStyle(2, 0x7cd8ff, 0.78);
    techBg.strokeRoundedRect(-techW / 2, -h / 2, techW, h, 24);
    this.techBtnLabel = createCrispText(this, 0, 0, '⚙ 工程科技 · Lv.0', {
      fontSize: '21px',
      fontStyle: 'bold',
      color: '#d8f4ff'
    }).setOrigin(0.5);
    this.techRedDot = this.add.graphics();
    this.techRedDot.fillStyle(0xff3b52, 1);
    this.techRedDot.fillCircle(techW / 2 - 12, -h / 2 + 8, 8);
    this.techRedDot.lineStyle(2, 0xffffff, 0.95);
    this.techRedDot.strokeCircle(techW / 2 - 12, -h / 2 + 8, 8);
    this.techRedDot.setVisible(false);
    techBtn.add([techBg, this.techBtnLabel, this.techRedDot]);
    techBtn.setSize(techW, h);
    techBtn.setInteractive({ useHandCursor: true });
    techBtn.on(
      'pointerdown',
      (
        _p: Phaser.Input.Pointer,
        _lx: number,
        _ly: number,
        event: Phaser.Types.Input.EventData
      ) => {
        event.stopPropagation();
        soundEngine.unlock();
        soundEngine.playClick();
        this.tweens.add({ targets: techBtn, scale: 0.95, duration: 70, yoyo: true });
        this.techModal.open();
      }
    );
  }

  private refreshEconomyBar(): void {
    const economy = readCityEconomy();
    const pop = getCityTotalPopulation(this.board);
    const info = computePendingRent(pop, economy, Date.now());
    this.lastPendingRent = info;

    this.walletText.setText(`资金 ${economy.coins.toLocaleString()}`);
    this.techBtnLabel.setText(`⚙ 工程科技 · Lv.${getTotalTechLevel(economy.techLevels)}`);
    this.techRedDot.setVisible(hasAffordableTechUpgrade(economy));

    const rentW = 310;
    const h = this.econBarH;
    this.rentBtnBg.clear();

    if (info.pendingCoins >= 10) {
      this.rentBtnBg.fillStyle(0xc98412, 0.96);
      this.rentBtnBg.fillRoundedRect(-rentW / 2, -h / 2, rentW, h, 24);
      this.rentBtnBg.lineStyle(2.4, 0xfff0a3, 0.95);
      this.rentBtnBg.strokeRoundedRect(-rentW / 2, -h / 2, rentW, h, 24);
      this.rentBtnLabel
        .setText(`💰 一键收租 +${info.pendingCoins.toLocaleString()}`)
        .setColor('#ffffff');
    } else if (pop > 0) {
      this.rentBtnBg.fillStyle(0x122238, 0.85);
      this.rentBtnBg.fillRoundedRect(-rentW / 2, -h / 2, rentW, h, 24);
      this.rentBtnBg.lineStyle(1.8, 0x5d82ab, 0.52);
      this.rentBtnBg.strokeRoundedRect(-rentW / 2, -h / 2, rentW, h, 24);
      this.rentBtnLabel
        .setText(`产速 +${info.ratePerMinute}/分 · 待领 ${info.pendingCoins}`)
        .setColor('#a8c8e8');
    } else {
      this.rentBtnBg.fillStyle(0x101c2e, 0.78);
      this.rentBtnBg.fillRoundedRect(-rentW / 2, -h / 2, rentW, h, 24);
      this.rentBtnBg.lineStyle(1.6, 0x455c78, 0.45);
      this.rentBtnBg.strokeRoundedRect(-rentW / 2, -h / 2, rentW, h, 24);
      this.rentBtnLabel.setText('建楼即可离线收租').setColor('#86a2c2');
    }
  }

  private spawnCoinFlightToWallet(count: number): void {
    const sources =
      this.builtTileCenters.length > 0
        ? this.builtTileCenters
        : [{ cx: BASE_X, cy: this.gridStartY + this.gridTotal * 0.5 }];

    for (let i = 0; i < count; i++) {
      const src = sources[i % sources.length];
      const sx = src.cx + (Math.random() - 0.5) * 44;
      const sy = src.cy - 20 + (Math.random() - 0.5) * 32;
      const coin = this.add.graphics().setPosition(sx, sy).setDepth(65);
      coin.fillStyle(0xffd84d, 1);
      coin.fillCircle(0, 0, 11);
      coin.lineStyle(2, 0xfff8cc, 0.95);
      coin.strokeCircle(0, 0, 11);

      this.tweens.add({
        targets: coin,
        x: this.walletCenter.x,
        y: this.walletCenter.y,
        scale: 0.55,
        delay: i * 32,
        duration: 460 + (i % 3) * 50,
        ease: 'Cubic.easeIn',
        onComplete: () => {
          coin.destroy();
          if (i === count - 1) {
            this.tweens.killTweensOf(this.walletText);
            this.walletText.setScale(1.2);
            this.tweens.add({
              targets: this.walletText,
              scale: 1,
              duration: 200,
              ease: 'Back.easeOut'
            });
          }
        }
      });
    }
  }

  private handleCollectRentTap(): void {
    const pop = getCityTotalPopulation(this.board);
    const info = computePendingRent(pop, readCityEconomy(), Date.now());
    this.lastPendingRent = info;
    if (info.pendingCoins < 10) {
      soundEngine.playClick();
      return;
    }

    if (info.pendingCoins >= 80 || info.elapsedMinutes >= 10) {
      soundEngine.playClick();
      this.openRentModal(info);
      return;
    }

    const res = collectCityRent(pop, 1, Date.now());
    if (res.collected > 0) {
      soundEngine.playCoinCollect();
      this.spawnCoinFlightToWallet(12);
      this.refreshEconomyBar();
    }
  }

  private createRentModal(): void {
    this.rentModal = this.add.container(0, 0).setDepth(56).setVisible(false);
  }

  private openRentModal(info: PendingRentInfo): void {
    if (this.rentModalVisible) return;
    this.rentModalVisible = true;
    this.rentDoubleBusy = false;
    this.rentModal.removeAll(true);

    const backdrop = this.add
      .rectangle(BASE_X, GAME_HEIGHT / 2, GAME_WIDTH, GAME_HEIGHT, 0x050b16, 0.78)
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
        if (!this.rentDoubleBusy) {
          soundEngine.playClick();
          this.closeRentModal();
        }
      }
    );

    const cardW = 736;
    const cardH = 680;
    const cardX = (GAME_WIDTH - cardW) / 2;
    const cardY = Math.max(getTopSafeInset(GAME_HEIGHT) + 60, Math.round((GAME_HEIGHT - cardH) / 2));

    const hitPanel = this.add
      .rectangle(BASE_X, cardY + cardH / 2, cardW, cardH, 0x000000, 0)
      .setInteractive();
    hitPanel.on(
      'pointerdown',
      (
        _p: Phaser.Input.Pointer,
        _lx: number,
        _ly: number,
        event: Phaser.Types.Input.EventData
      ) => {
        event.stopPropagation();
      }
    );

    const card = this.add.graphics();
    card.fillStyle(0x0f1c30, 0.96);
    card.fillRoundedRect(cardX, cardY, cardW, cardH, 42);
    card.lineStyle(3, 0xffdf66, 0.78);
    card.strokeRoundedRect(cardX, cardY, cardW, cardH, 42);
    card.fillStyle(0xffe680, 0.08);
    card.fillRoundedRect(cardX + 12, cardY + 12, cardW - 24, 152, 32);

    const title = createCrispText(this, BASE_X, cardY + 72, '💰 城市租金收益', {
      fontSize: '44px',
      fontStyle: 'bold',
      color: '#ffe87c'
    }).setOrigin(0.5);

    const durHrs = Math.floor(info.cappedMinutes / 60);
    const durMins = info.cappedMinutes % 60;
    const durStr = durHrs > 0 ? `${durHrs} 小时 ${durMins} 分钟` : `${Math.max(1, durMins)} 分钟`;
    const sub = createCrispText(
      this,
      BASE_X,
      cardY + 126,
      `累计收益 ${durStr}${info.isCapped ? `（已达 ${info.capHours}h 上限）` : ''} · 产速 +${info.ratePerMinute}/分`,
      {
        fontSize: '21px',
        color: '#c8def5'
      }
    ).setOrigin(0.5);

    // Big golden amount box
    card.fillStyle(0x261d09, 0.92);
    card.fillRoundedRect(cardX + 54, cardY + 188, cardW - 108, 152, 28);
    card.lineStyle(2.4, 0xffd84d, 0.65);
    card.strokeRoundedRect(cardX + 54, cardY + 188, cardW - 108, 152, 28);

    const amtLbl = createCrispText(this, BASE_X, cardY + 230, '本次可领取城市资金', {
      fontSize: '22px',
      color: '#e8d8a8'
    }).setOrigin(0.5);

    const amtVal = createCrispText(
      this,
      BASE_X,
      cardY + 290,
      `+${info.pendingCoins.toLocaleString()}`,
      {
        fontSize: '62px',
        fontStyle: 'bold',
        color: '#ffe678'
      }
    ).setOrigin(0.5);

    // Double Collect CTA (AdManager compliant)
    const freeDouble = adManager.isFreeFallbackMode('double_rent');
    const doubleAmt = info.pendingCoins * 2;
    const doubleBtn = this.add.container(BASE_X, cardY + 436);
    const doubleBg = this.add.graphics();
    doubleBg.fillStyle(0xd98f14, 1);
    doubleBg.fillRoundedRect(-260, -48, 520, 96, 48);
    doubleBg.lineStyle(3, 0xfff2b2, 0.9);
    doubleBg.strokeRoundedRect(-260, -48, 520, 96, 48);
    if (!freeDouble) {
      // Crisp vector video play badge on left
      doubleBg.fillStyle(0xffffff, 0.22);
      doubleBg.fillRoundedRect(-232, -14, 36, 28, 7);
      doubleBg.lineStyle(1.6, 0xffffff, 0.75);
      doubleBg.strokeRoundedRect(-232, -14, 36, 28, 7);
      doubleBg.fillStyle(0xffffff, 0.98);
      doubleBg.beginPath();
      doubleBg.moveTo(-219, -7);
      doubleBg.lineTo(-207, 0);
      doubleBg.lineTo(-219, 7);
      doubleBg.closePath();
      doubleBg.fillPath();
    }
    const defaultDoubleText = freeDouble
      ? `★ 限时免费双倍领 +${doubleAmt.toLocaleString()}`
      : `看视频双倍领 +${doubleAmt.toLocaleString()}`;
    const doubleLbl = createCrispText(
      this,
      freeDouble ? 0 : 18,
      0,
      defaultDoubleText,
      {
        fontSize: '29px',
        fontStyle: 'bold',
        color: '#ffffff'
      }
    ).setOrigin(0.5);
    doubleBtn.add([doubleBg, doubleLbl]);
    doubleBtn.setSize(520, 96);
    doubleBtn.setInteractive({ useHandCursor: true });
    doubleBtn.on(
      'pointerdown',
      async (
        _p: Phaser.Input.Pointer,
        _lx: number,
        _ly: number,
        event: Phaser.Types.Input.EventData
      ) => {
        event.stopPropagation();
        if (this.rentDoubleBusy || !this.rentModalVisible) return;
        this.rentDoubleBusy = true;
        soundEngine.unlock();
        soundEngine.playClick();
        doubleLbl.setText(freeDouble ? '正在发放双倍资金...' : '加载视频中...');

        let ok = false;
        try {
          ok = await adManager.showRewardedVideo('double_rent');
        } catch {
          ok = false;
        } finally {
          this.rentDoubleBusy = false;
        }

        if (this.isShutDown || !this.rentModalVisible) return;
        if (ok) {
          const pop = getCityTotalPopulation(this.board);
          collectCityRent(pop, 2, Date.now());
          this.closeRentModal();
          soundEngine.playCoinCollect();
          this.spawnCoinFlightToWallet(18);
          this.refreshEconomyBar();
        } else {
          doubleLbl.setText(defaultDoubleText);
        }
      }
    );

    // Direct Collect CTA
    const directBtn = this.add.container(BASE_X, cardY + 564);
    const directBg = this.add.graphics();
    directBg.fillStyle(0x1f5ca8, 0.96);
    directBg.fillRoundedRect(-260, -44, 520, 88, 44);
    directBg.lineStyle(2.4, 0xa8d5ff, 0.72);
    directBg.strokeRoundedRect(-260, -44, 520, 88, 44);
    const directLbl = createCrispText(
      this,
      0,
      0,
      `直接领取 +${info.pendingCoins.toLocaleString()}`,
      {
        fontSize: '30px',
        fontStyle: 'bold',
        color: '#ffffff'
      }
    ).setOrigin(0.5);
    directBtn.add([directBg, directLbl]);
    directBtn.setSize(520, 88);
    directBtn.setInteractive({ useHandCursor: true });
    directBtn.on(
      'pointerdown',
      (
        _p: Phaser.Input.Pointer,
        _lx: number,
        _ly: number,
        event: Phaser.Types.Input.EventData
      ) => {
        event.stopPropagation();
        if (this.rentDoubleBusy) return;
        soundEngine.unlock();
        const pop = getCityTotalPopulation(this.board);
        collectCityRent(pop, 1, Date.now());
        this.closeRentModal();
        soundEngine.playCoinCollect();
        this.spawnCoinFlightToWallet(14);
        this.refreshEconomyBar();
      }
    );

    this.rentModal.add([backdrop, hitPanel, card, title, sub, amtLbl, amtVal, doubleBtn, directBtn]);
    this.rentModal.setVisible(true).setAlpha(0);
    this.tweens.add({
      targets: this.rentModal,
      alpha: 1,
      duration: 180,
      ease: 'Sine.easeOut'
    });
  }

  private closeRentModal(): void {
    this.rentModalVisible = false;
    this.rentDoubleBusy = false;
    this.rentModal.setVisible(false);
    this.rentModal.removeAll(true);
  }

  private handleShareCity(): void {
    if (isWeChatMiniGame()) {
      const pop = getCityTotalPopulation(this.board);
      const count = getCityBuildingCount(this.board);
      const rank = getCityRank(pop);
      if (shareCityToWeChat(rank.title, pop, count)) {
        return;
      }
    }
    showCityPosterModal(this.board);
  }

  private refreshHeaderStats(): void {
    const pop = getCityTotalPopulation(this.board);
    const count = getCityBuildingCount(this.board);
    const prog = getCityRankProgress(pop);
    const rank = prog.current;

    this.totalPopText.setText(pop.toLocaleString());
    this.countSubText.setText(`规模 ${count} / 25`);

    const pillX = 378;
    const pillY = this.barY + 13;
    const pillW = 272;
    const pillH = 44;

    this.rankPillBg.clear();
    this.rankPillBg.fillStyle(rank.colorInt, 0.16);
    this.rankPillBg.fillRoundedRect(pillX, pillY, pillW, pillH, 22);
    this.rankPillBg.lineStyle(2, rank.colorInt, 0.78);
    this.rankPillBg.strokeRoundedRect(pillX, pillY, pillW, pillH, 22);
    this.rankText.setText(rank.title).setColor(rank.colorHex);

    // Ultra-thin 7px promotion progress bar
    const trackX = 388;
    const trackY = this.barY + this.barH - 44;
    const trackW = 252;
    const trackH = 7;

    this.progressGraphics.clear();
    this.progressGraphics.fillStyle(0xffffff, 0.14);
    this.progressGraphics.fillRoundedRect(trackX, trackY, trackW, trackH, 4);
    if (prog.ratio > 0) {
      const fillW = Math.max(8, Math.round(trackW * prog.ratio));
      this.progressGraphics.fillStyle(rank.colorInt, 0.95);
      this.progressGraphics.fillRoundedRect(trackX, trackY, fillW, trackH, 4);
    }

    if (prog.next) {
      this.progressText.setText(
        `距「${prog.next.title}」差 ${prog.remainingPop.toLocaleString()}`
      );
    } else {
      this.progressText.setText('★ 已达成最高都市荣耀');
    }
  }

  private createRulesModal(): void {
    this.rulesModal = this.add.container(0, 0).setDepth(50).setVisible(false);

    const backdrop = this.add.graphics();
    backdrop.fillStyle(0x040914, 0.78);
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
        this.closeRulesModal();
      }
    );

    const safeTop = Math.max(118, getTopSafeInset(GAME_HEIGHT) + 26);
    const cardX = 68;
    const cardW = GAME_WIDTH - 136;
    const cardH = Math.min(984, GAME_HEIGHT - safeTop - 48);
    const cardY = safeTop;

    const card = this.add.graphics();
    card.fillStyle(0x0f1c30, 0.96);
    card.fillRoundedRect(cardX, cardY, cardW, cardH, 42);
    card.lineStyle(3, 0x8cc8ff, 0.48);
    card.strokeRoundedRect(cardX, cardY, cardW, cardH, 42);
    card.setInteractive(
      new Phaser.Geom.Rectangle(cardX, cardY, cardW, cardH),
      Phaser.Geom.Rectangle.Contains
    );
    card.on(
      'pointerdown',
      (
        _p: Phaser.Input.Pointer,
        _lx: number,
        _ly: number,
        event: Phaser.Types.Input.EventData
      ) => {
        event.stopPropagation();
      }
    );

    const title = createCrispText(this, BASE_X, cardY + 64, '都市规划规则指南', {
      fontSize: '40px',
      fontStyle: 'bold',
      color: '#ffffff'
    }).setOrigin(0.5);

    const rules = [
      {
        color: '#4da3ff',
        bg: 0x13345e,
        head: '1. 四级相连解锁（蓝 → 红 → 绿 → 黄）',
        body: '蓝楼(10F)可任意建造；红楼(20F)需上下左右相邻蓝楼；\n绿楼(30F)需相邻蓝+红楼；黄楼(40F)需同时相邻蓝+红+绿。'
      },
      {
        color: '#ffd454',
        bg: 0x45320a,
        head: '2. 空地角标一眼识别黄金地块',
        body: '空地右上角的红/绿/黄小圆点代表该格当前最高已解锁等级。\n看到闪烁的金黄圆点即可直接建造 40 层地标金塔！'
      },
      {
        color: '#46d68f',
        bg: 0x103d2b,
        head: '3. 满星封顶与人口翻倍技巧',
        body: '连续 3 次 PERFECT 触发 FEVER ×2 人口翻倍！封顶达成 3 星\n可获得 1.5 倍额外封顶奖励（黄楼最高 +3,000 人口）。'
      },
      {
        color: '#8cf8cb',
        bg: 0x1b362b,
        head: '4. 奇观地标连携加成（可叠加）',
        body: '双塔空中连廊：相邻两栋黄楼各享 +20% 人口并建起金色连廊；\n生态核心：黄楼四向相邻至少 2 栋绿楼额外再享 +15% 人口！'
      }
    ];

    const items: Phaser.GameObjects.GameObject[] = [backdrop, card, title];
    const boxH = Math.min(156, Math.floor((cardH - 252) / 4));
    const boxGap = 16;
    rules.forEach((r, idx) => {
      const boxY = cardY + 116 + idx * (boxH + boxGap);
      const box = this.add.graphics();
      box.fillStyle(r.bg, 0.6);
      box.fillRoundedRect(cardX + 34, boxY, cardW - 68, boxH, 22);
      box.lineStyle(2, Phaser.Display.Color.HexStringToColor(r.color).color, 0.55);
      box.strokeRoundedRect(cardX + 34, boxY, cardW - 68, boxH, 22);

      const hText = createCrispText(this, cardX + 58, boxY + 32, r.head, {
        fontSize: '24px',
        fontStyle: 'bold',
        color: r.color
      }).setOrigin(0, 0.5);

      const bText = createCrispText(this, cardX + 58, boxY + Math.round(boxH * 0.62), r.body, {
        fontSize: '20px',
        color: '#dcecff',
        lineSpacing: 6
      }).setOrigin(0, 0.5);

      items.push(box, hText, bText);
    });

    const okBtn = this.add.container(BASE_X, cardY + cardH - 68);
    const okBg = this.add.graphics();
    okBg.fillStyle(0x2771d4, 1);
    okBg.fillRoundedRect(-180, -40, 360, 80, 40);
    okBg.lineStyle(2.5, 0xd8ecff, 0.65);
    okBg.strokeRoundedRect(-180, -40, 360, 80, 40);
    const okLbl = createCrispText(this, 0, 0, '我知道了', {
      fontSize: '30px',
      fontStyle: 'bold',
      color: '#ffffff'
    }).setOrigin(0.5);
    okBtn.add([okBg, okLbl]);
    okBtn.setSize(360, 80);
    okBtn.setInteractive({ useHandCursor: true });
    okBtn.on(
      'pointerdown',
      (
        _p: Phaser.Input.Pointer,
        _lx: number,
        _ly: number,
        event: Phaser.Types.Input.EventData
      ) => {
        event.stopPropagation();
        soundEngine.playClick();
        this.closeRulesModal();
      }
    );
    items.push(okBtn);

    this.rulesModal.add(items);
  }

  private openRulesModal(): void {
    this.rulesModal.setVisible(true).setAlpha(0);
    this.tweens.add({
      targets: this.rulesModal,
      alpha: 1,
      duration: 180,
      ease: 'Sine.easeOut'
    });
  }

  private closeRulesModal(): void {
    this.rulesModal.setVisible(false);
  }

  private isOrthogonalNeighbor(r1: number, c1: number, r2: number, c2: number): boolean {
    return Math.abs(r1 - r2) + Math.abs(c1 - c2) === 1;
  }

  private renderBoard(): void {
    this.gridLayer.removeAll(true);
    this.yellowLotDots = [];
    this.adjHighlights = [];
    this.twinkleWindows = [];
    this.threeStarRoofs = [];
    this.twinLinks = [];
    this.ecoCoreTiles = [];
    this.builtTileCenters = [];
    this.refreshHeaderStats();

    const selectedIsEmpty =
      this.selectedCell !== null &&
      this.board.grid[this.selectedCell.row]?.[this.selectedCell.col]?.building === null;

    for (let r = 0; r < CITY_GRID_SIZE; r++) {
      for (let c = 0; c < CITY_GRID_SIZE; c++) {
        const cx = this.gridStartX + c * (this.tileSize + this.tileGap) + this.tileSize / 2;
        const cy = this.gridStartY + r * (this.tileSize + this.tileGap) + this.tileSize / 2;
        const tile = this.board.grid[r][c];
        const isSelected = this.selectedCell?.row === r && this.selectedCell?.col === c;
        const isAdj =
          this.selectedCell !== null &&
          this.isOrthogonalNeighbor(this.selectedCell.row, this.selectedCell.col, r, c);

        const cellContainer = this.add.container(cx, cy);
        const g = this.add.graphics();
        const half = this.tileSize / 2;

        if (!tile.building) {
          g.fillStyle(isSelected ? 0x264b75 : 0x22344a, 0.94);
          g.fillRoundedRect(-half, -half, this.tileSize, this.tileSize, 16);

          g.fillStyle(isSelected ? 0x2e5c8f : 0x293e57, 1);
          g.fillRoundedRect(-half + 10, -half + 10, this.tileSize - 20, this.tileSize - 20, 10);

          g.lineStyle(3, isSelected ? 0x99d6ff : 0x5b7899, isSelected ? 0.9 : 0.45);
          g.lineBetween(-14, 0, 14, 0);
          g.lineBetween(0, -14, 0, 14);

          if (isSelected) {
            g.lineStyle(4, 0x7fd2ff, 1);
            g.strokeRoundedRect(-half, -half, this.tileSize, this.tileSize, 16);
          } else {
            g.lineStyle(2, isAdj ? 0x7ee6b8 : 0x446080, isAdj ? 0.8 : 0.55);
            g.strokeRoundedRect(-half, -half, this.tileSize, this.tileSize, 16);
          }

          // Top-right corner unlock indicator dot for Red / Green / Yellow
          const highestTier = getHighestUnlockedTierAt(this.board, r, c);
          if (highestTier && highestTier !== 'blue') {
            const dotX = half - 20;
            const dotY = -half + 20;
            const dotColor = BUILDING_DEFS[highestTier].accentColor;
            g.fillStyle(0x0b1626, 0.8);
            g.fillCircle(dotX, dotY, 12);
            g.fillStyle(dotColor, 1);
            g.fillCircle(dotX, dotY, 8.5);
            g.fillStyle(0xffffff, 0.65);
            g.fillCircle(dotX - 2.5, dotY - 2.5, 2.5);

            if (highestTier === 'yellow') {
              this.yellowLotDots.push({ x: cx + dotX, y: cy + dotY });
            }
          }

          cellContainer.add(g);
        } else {
          const b = tile.building;
          this.builtTileCenters.push({ cx, cy });
          const syn = getTileSynergy(this.board, r, c);
          if (syn.hasEcoCore) {
            this.ecoCoreTiles.push({ cx, cy });
          }

          g.fillStyle(0x1a2a3d, 1);
          g.fillRoundedRect(-half, -half, this.tileSize, this.tileSize, 16);

          if (isSelected) {
            g.lineStyle(4, 0xffe074, 1);
            g.strokeRoundedRect(-half, -half, this.tileSize, this.tileSize, 16);
          } else if (isAdj && selectedIsEmpty) {
            // Remember orthogonal neighbor that contributes unlock power to selected empty plot
            this.adjHighlights.push({ cx, cy, color: TIER_MINI_COLORS[b.tier].glow });
            g.lineStyle(3, TIER_MINI_COLORS[b.tier].glow, 0.9);
            g.strokeRoundedRect(-half, -half, this.tileSize, this.tileSize, 16);
          } else {
            g.lineStyle(2, TIER_MINI_COLORS[b.tier].glow, 0.45);
            g.strokeRoundedRect(-half, -half, this.tileSize, this.tileSize, 16);
          }

          this.drawMiniatureSkyscraper(g, b, cx, cy, r * CITY_GRID_SIZE + c);
          cellContainer.add(g);

          const starsStr = '★'.repeat(b.stars);
          const starBadge = createCrispText(this, 0, half - 36, starsStr, {
            fontSize: '15px',
            color: '#ffd966'
          })
            .setOrigin(0.5)
            .setShadow(0, 2, 'rgba(0,0,0,0.9)', 4);

          const popBadge = createCrispText(
            this,
            0,
            half - 17,
            `${syn.effectivePopulation}`,
            {
              fontSize: '16px',
              fontStyle: 'bold',
              color: syn.totalBonusPct > 0 ? '#9affcb' : '#ffffff'
            }
          )
            .setOrigin(0.5)
            .setShadow(0, 2, 'rgba(0,0,0,0.9)', 4);

          cellContainer.add([starBadge, popBadge]);

          if (syn.totalBonusPct > 0) {
            const synTag = createCrispText(
              this,
              -half + 8,
              -half + 12,
              `+${syn.totalBonusPct}%`,
              {
                fontSize: '14px',
                fontStyle: 'bold',
                color: syn.hasEcoCore ? '#7effc2' : '#ffe47a'
              }
            )
              .setOrigin(0, 0.5)
              .setShadow(0, 2, 'rgba(0,0,0,0.95)', 4);
            cellContainer.add(synTag);
          }
        }

        cellContainer.setSize(this.tileSize, this.tileSize);
        cellContainer.setInteractive({ useHandCursor: true });
        cellContainer.on('pointerdown', () => {
          soundEngine.unlock();
          soundEngine.playClick();
          this.selectedCell = { row: r, col: c };
          this.renderBoard();
          this.renderBottomPanel();
        });

        this.gridLayer.add(cellContainer);
      }
    }

    // Compute glowing golden skybridge coordinates between adjacent Yellow Landmarks
    const cellCenter = (rr: number, cc: number) => ({
      x: this.gridStartX + cc * (this.tileSize + this.tileGap) + this.tileSize / 2,
      y: this.gridStartY + rr * (this.tileSize + this.tileGap) + this.tileSize / 2
    });
    for (const link of getTwinTowerLinks(this.board)) {
      const a = cellCenter(link.r1, link.c1);
      const b = cellCenter(link.r2, link.c2);
      this.twinLinks.push({
        x1: a.x,
        y1: a.y - 24,
        x2: b.x,
        y2: b.y - 24
      });
    }
  }

  private drawMiniatureSkyscraper(
    g: Phaser.GameObjects.Graphics,
    b: PlacedBuilding,
    worldCx: number,
    worldCy: number,
    seed: number
  ): void {
    const colors = TIER_MINI_COLORS[b.tier];
    const heightByTier: Record<BuildingTier, number> = {
      blue: 48,
      red: 64,
      green: 76,
      yellow: 90
    };

    const bodyH = heightByTier[b.tier];
    const frontW = 54;
    const sideW = 20;
    const baseY = 30;
    const leftX = -34;
    const topY = baseY - bodyH;

    g.fillStyle(0x09111c, 0.52);
    g.fillRoundedRect(leftX + 10, baseY - 4, frontW + sideW + 10, 12, 4);

    g.fillGradientStyle(colors.frontTop, colors.frontTop, colors.frontBot, colors.frontBot, 1);
    g.fillRect(leftX, topY, frontW, bodyH);

    g.fillStyle(colors.side, 1);
    g.beginPath();
    g.moveTo(leftX + frontW, topY);
    g.lineTo(leftX + frontW + sideW, topY - 10);
    g.lineTo(leftX + frontW + sideW, baseY - 10);
    g.lineTo(leftX + frontW, baseY);
    g.closePath();
    g.fillPath();

    g.fillStyle(colors.roof, 0.92);
    g.beginPath();
    g.moveTo(leftX, topY);
    g.lineTo(leftX + sideW, topY - 10);
    g.lineTo(leftX + frontW + sideW, topY - 10);
    g.lineTo(leftX + frontW, topY);
    g.closePath();
    g.fillPath();

    const rows = Math.floor(bodyH / 12);
    for (let r = 0; r < rows; r++) {
      for (let c = 0; c < 3; c++) {
        const lit = (r + c) % 2 === 0;
        const wx = leftX + 7 + c * 15;
        const wy = topY + 6 + r * 12;
        g.fillStyle(lit ? 0xffe49e : 0x0b1624, lit ? 0.72 : 0.35);
        g.fillRect(wx, wy, 10, 6);
        if ((r * 3 + c + seed) % 4 === 0) {
          this.twinkleWindows.push({
            x: worldCx + wx + 5,
            y: worldCy + wy + 3,
            seed: seed * 7 + r * 5 + c
          });
        }
      }
    }

    g.lineStyle(1.5, 0xffffff, 0.48);
    g.strokeRect(leftX, topY, frontW, bodyH);

    const midRoofX = leftX + frontW * 0.5 + 6;
    const roofTopY = topY - 6;
    if (b.tier === 'blue') {
      g.lineStyle(2, 0xffe066, 0.9);
      g.strokeEllipse(midRoofX, roofTopY, 22, 8);
    } else if (b.tier === 'red') {
      g.lineStyle(3, 0xe8f2ff, 0.95);
      g.lineBetween(midRoofX, roofTopY, midRoofX, roofTopY - 20);
      g.fillStyle(0xff4d5a, 1);
      g.fillCircle(midRoofX, roofTopY - 21, 3.5);
    } else if (b.tier === 'green') {
      g.fillStyle(0x69f0ae, 0.85);
      g.fillCircle(midRoofX, roofTopY - 4, 12);
      g.lineStyle(1.5, 0xffffff, 0.75);
      g.strokeCircle(midRoofX, roofTopY - 4, 12);
    } else {
      g.fillStyle(0xffe994, 1);
      g.fillRect(midRoofX - 12, roofTopY - 8, 24, 8);
      g.lineStyle(3, 0xfff8cc, 1);
      g.lineBetween(midRoofX, roofTopY - 8, midRoofX, roofTopY - 26);
      g.fillStyle(0xffffff, 1);
      g.fillCircle(midRoofX, roofTopY - 27, 3.5);
    }

    if (b.stars === 3) {
      this.threeStarRoofs.push({
        x: worldCx + midRoofX,
        y: worldCy + roofTopY - 22,
        seed
      });
    }
  }

  private renderBottomPanel(): void {
    this.panelLayer.removeAll(true);

    const panelX = 28;
    const panelY = this.panelY;
    const panelW = GAME_WIDTH - 56; // 844
    const panelH = this.panelH;

    const bg = this.add.graphics();
    bg.fillStyle(0x0b1629, 0.84);
    bg.fillRoundedRect(panelX, panelY, panelW, panelH, 34);
    bg.lineStyle(2.5, 0xcbe3ff, 0.28);
    bg.strokeRoundedRect(panelX, panelY, panelW, panelH, 34);
    this.panelLayer.add(bg);

    if (!this.selectedCell) {
      const title = createCrispText(this, panelX + 36, panelY + 48, '都市建造规划面板', {
        fontSize: '34px',
        fontStyle: 'bold',
        color: '#ffffff'
      }).setOrigin(0, 0.5);

      const hint = createCrispText(
        this,
        panelX + 36,
        panelY + 94,
        '空地角标圆点显示最高可建等级 · 点击棋盘开始规划',
        {
          fontSize: '22px',
          color: '#a8c6e6'
        }
      ).setOrigin(0, 0.5);

      // Share City Poster quick button on top-right of guide panel
      const shareBtn = this.add.container(panelX + panelW - 144, panelY + 68);
      const shareBg = this.add.graphics();
      shareBg.fillStyle(0x2771d4, 0.92);
      shareBg.fillRoundedRect(-116, -32, 232, 64, 32);
      shareBg.lineStyle(2, 0xb8deff, 0.65);
      shareBg.strokeRoundedRect(-116, -32, 232, 64, 32);
      const shareLbl = createCrispText(this, 0, 0, '分享城市海报', {
        fontSize: '23px',
        fontStyle: 'bold',
        color: '#ffffff'
      }).setOrigin(0.5);
      shareBtn.add([shareBg, shareLbl]);
      shareBtn.setSize(232, 64);
      shareBtn.setInteractive({ useHandCursor: true });
      shareBtn.on('pointerdown', () => {
        soundEngine.unlock();
        soundEngine.playClick();
        this.handleShareCity();
      });

      this.panelLayer.add([title, hint, shareBtn]);

      const cardW = 382;
      const cardGapY = 18;
      const cardH = Math.min(152, Math.floor((panelH - 180) / 2));
      const firstRowCy = panelY + 138 + cardH / 2;
      BUILDING_TIERS.forEach((tier, idx) => {
        const def = BUILDING_DEFS[tier];
        const col = idx % 2;
        const row = Math.floor(idx / 2);
        const cx = panelX + 28 + col * (cardW + 24) + cardW / 2;
        const cy = firstRowCy + row * (cardH + cardGapY);

        const cg = this.add.graphics();
        cg.fillStyle(def.cardBg, 0.55);
        cg.fillRoundedRect(cx - cardW / 2, cy - cardH / 2, cardW, cardH, 24);
        cg.lineStyle(2, def.accentColor, 0.55);
        cg.strokeRoundedRect(cx - cardW / 2, cy - cardH / 2, cardW, cardH, 24);
        this.panelLayer.add(cg);

        const tName = createCrispText(
          this,
          cx - cardW / 2 + 24,
          cy - 30,
          `${def.shortName} · ${def.name} (${def.targetFloors}F)`,
          {
            fontSize: '25px',
            fontStyle: 'bold',
            color: def.accentHex
          }
        ).setOrigin(0, 0.5);

        const tInfo = createCrispText(
          this,
          cx - cardW / 2 + 24,
          cy + 18,
          `${def.requirementText} · 封顶+${def.toppingBonus.toLocaleString()}`,
          {
            fontSize: '20px',
            color: '#d8e8fa'
          }
        ).setOrigin(0, 0.5);

        this.panelLayer.add([tName, tInfo]);
      });
      return;
    }

    const { row, col } = this.selectedCell;
    const tile = this.board.grid[row][col];

    if (!tile.building) {
      const header = createCrispText(
        this,
        panelX + 36,
        panelY + 42,
        `地块 (${row + 1}, ${col + 1}) · 选择建造方案`,
        {
          fontSize: '30px',
          fontStyle: 'bold',
          color: '#ffffff'
        }
      ).setOrigin(0, 0.5);
      this.panelLayer.add(header);

      const cardW = 382;
      const cardGapY = 18;
      const cardH = Math.min(196, Math.floor((panelH - 122) / 2));
      const firstRowCy = panelY + 80 + cardH / 2;
      BUILDING_TIERS.forEach((tier, idx) => {
        const def = BUILDING_DEFS[tier];
        const check = canBuildTierAt(this.board, row, col, tier);
        const cCol = idx % 2;
        const cRow = Math.floor(idx / 2);
        const cx = panelX + 28 + cCol * (cardW + 24) + cardW / 2;
        const cy = firstRowCy + cRow * (cardH + cardGapY);

        const btn = this.add.container(cx, cy);
        const cg = this.add.graphics();
        if (check.allowed) {
          cg.fillStyle(def.cardBg, 0.92);
          cg.fillRoundedRect(-cardW / 2, -cardH / 2, cardW, cardH, 26);
          cg.lineStyle(3, def.accentColor, 0.95);
          cg.strokeRoundedRect(-cardW / 2, -cardH / 2, cardW, cardH, 26);
          cg.fillStyle(0xffffff, 0.08);
          cg.fillRoundedRect(-cardW / 2 + 8, -cardH / 2 + 6, cardW - 16, 52, 20);
        } else {
          cg.fillStyle(0x162030, 0.78);
          cg.fillRoundedRect(-cardW / 2, -cardH / 2, cardW, cardH, 26);
          cg.lineStyle(2, 0x44556b, 0.55);
          cg.strokeRoundedRect(-cardW / 2, -cardH / 2, cardW, cardH, 26);
        }

        const titleY = -Math.round(cardH * 0.27);
        const titleLbl = createCrispText(
          this,
          -cardW / 2 + 24,
          titleY,
          `${def.shortName} · ${def.name}`,
          {
            fontSize: '28px',
            fontStyle: 'bold',
            color: check.allowed ? def.accentHex : '#728499'
          }
        ).setOrigin(0, 0.5);

        const floorLbl = createCrispText(
          this,
          cardW / 2 - 24,
          titleY,
          `${def.targetFloors}层`,
          {
            fontSize: '26px',
            fontStyle: 'bold',
            color: check.allowed ? '#ffffff' : '#65778c'
          }
        ).setOrigin(1, 0.5);

        const missingNames = check.missing.map((m) => BUILDING_DEFS[m].shortName).join(' + ');
        const maxBonus = Math.round(def.toppingBonus * 1.5);
        const reqText = check.allowed
          ? `封顶奖 +${def.toppingBonus.toLocaleString()}~${maxBonus.toLocaleString()} 人口`
          : `未解锁：需相邻 ${missingNames}`;

        const reqLbl = createCrispText(this, -cardW / 2 + 24, -2, reqText, {
          fontSize: '20px',
          color: check.allowed ? '#d9ecff' : '#96a7bd'
        }).setOrigin(0, 0.5);

        const ctaTop = Math.round(cardH * 0.14);
        const ctaH = Math.min(48, Math.round(cardH * 0.27));
        const ctaBg = this.add.graphics();
        ctaBg.fillStyle(check.allowed ? def.accentColor : 0x263245, check.allowed ? 0.24 : 0.7);
        ctaBg.fillRoundedRect(-cardW / 2 + 22, ctaTop, cardW - 44, ctaH, 16);

        const ctaLbl = createCrispText(
          this,
          0,
          ctaTop + ctaH / 2,
          check.allowed ? '开始施工 →' : '暂不满足相邻条件',
          {
            fontSize: '23px',
            fontStyle: 'bold',
            color: check.allowed ? '#ffffff' : '#6b7d94'
          }
        ).setOrigin(0.5);

        btn.add([cg, titleLbl, floorLbl, reqLbl, ctaBg, ctaLbl]);

        if (check.allowed) {
          btn.setSize(cardW, cardH);
          btn.setInteractive({ useHandCursor: true });
          btn.on('pointerdown', () => {
            soundEngine.unlock();
            soundEngine.playClick();
            this.scene.start('play', {
              mode: 'city',
              row,
              col,
              buildingTier: tier,
              targetFloors: def.targetFloors
            });
          });
        }

        this.panelLayer.add(btn);
      });
    } else {
      const b = tile.building;
      const def = BUILDING_DEFS[b.tier];
      const syn = getTileSynergy(this.board, row, col);
      const hasSynergy = syn.totalBonusPct > 0;

      const badgeTop = panelY + 26;
      const badgeH = Math.min(hasSynergy ? 276 : 240, Math.round(panelH * (hasSynergy ? 0.51 : 0.44)));
      const badge = this.add.graphics();
      badge.fillStyle(def.cardBg, 0.92);
      badge.fillRoundedRect(panelX + 36, badgeTop, panelW - 72, badgeH, 28);
      badge.lineStyle(3, def.accentColor, 0.85);
      badge.strokeRoundedRect(panelX + 36, badgeTop, panelW - 72, badgeH, 28);
      this.panelLayer.add(badge);

      const title = createCrispText(
        this,
        panelX + 70,
        badgeTop + Math.round(badgeH * (hasSynergy ? 0.19 : 0.24)),
        `地块 (${row + 1}, ${col + 1}) · ${def.shortName} ${def.name}`,
        {
          fontSize: '33px',
          fontStyle: 'bold',
          color: def.accentHex
        }
      ).setOrigin(0, 0.5);

      const starsText = createCrispText(
        this,
        panelX + panelW - 70,
        badgeTop + Math.round(badgeH * (hasSynergy ? 0.19 : 0.24)),
        '★'.repeat(b.stars) + '☆'.repeat(3 - b.stars),
        {
          fontSize: '33px',
          color: '#ffd966'
        }
      ).setOrigin(1, 0.5);

      const popLabel = hasSynergy
        ? `入驻人口：${syn.effectivePopulation.toLocaleString()} 人（含连携 +${syn.bonusPopulation.toLocaleString()}）`
        : `入驻人口：${b.population.toLocaleString()} 人`;
      const popStat = createCrispText(
        this,
        panelX + 70,
        badgeTop + Math.round(badgeH * (hasSynergy ? 0.44 : 0.54)),
        popLabel,
        {
          fontSize: hasSynergy ? '27px' : '30px',
          fontStyle: 'bold',
          color: hasSynergy ? '#9affcb' : '#ffffff'
        }
      ).setOrigin(0, 0.5);

      const detailStat = createCrispText(
        this,
        panelX + 70,
        badgeTop + Math.round(badgeH * (hasSynergy ? 0.65 : 0.78)),
        `封顶高度：${def.targetFloors} 层 (${def.targetFloors * 4}m) · 最高连击 x${b.maxCombo}`,
        {
          fontSize: '22px',
          color: '#d4e8ff'
        }
      ).setOrigin(0, 0.5);

      this.panelLayer.add([title, starsText, popStat, detailStat]);

      if (hasSynergy) {
        let tagX = panelX + 70;
        const tagY = badgeTop + Math.round(badgeH * 0.85);
        const drawSynergyPill = (text: string, fillHex: number, borderHex: number, textColor: string) => {
          const pillW = 246;
          const pillH = 38;
          const pg = this.add.graphics();
          pg.fillStyle(fillHex, 0.34);
          pg.fillRoundedRect(tagX, tagY - pillH / 2, pillW, pillH, 19);
          pg.lineStyle(2, borderHex, 0.9);
          pg.strokeRoundedRect(tagX, tagY - pillH / 2, pillW, pillH, 19);
          const pt = createCrispText(this, tagX + pillW / 2, tagY, text, {
            fontSize: '20px',
            fontStyle: 'bold',
            color: textColor
          }).setOrigin(0.5);
          this.panelLayer.add([pg, pt]);
          tagX += pillW + 16;
        };

        if (syn.hasTwinTowers) {
          drawSynergyPill('✦ 空中连廊 +20%', 0xffc83b, 0xffe680, '#ffef9e');
        }
        if (syn.hasEcoCore) {
          drawSynergyPill('✦ 生态核心 +15%', 0x2ec77c, 0x7effc2, '#a3ffd4');
        }
      }

      const tip = createCrispText(
        this,
        BASE_X,
        badgeTop + badgeH + Math.round((panelH - badgeH - 132) * 0.45),
        '拆除后可立即重新挑战以刷新更高人口，或改建其他级建筑',
        {
          fontSize: '23px',
          color: '#a8c6e6'
        }
      ).setOrigin(0.5);
      this.panelLayer.add(tip);

      const demoBtn = this.add.container(BASE_X, panelY + Math.min(428, panelH - 68));
      const demoBg = this.add.graphics();
      demoBg.fillStyle(0xb83542, 1);
      demoBg.fillRoundedRect(-240, -48, 480, 96, 48);
      demoBg.lineStyle(3, 0xffb3ba, 0.72);
      demoBg.strokeRoundedRect(-240, -48, 480, 96, 48);
      const demoLbl = createCrispText(this, 0, 0, '拆除重建', {
        fontSize: '36px',
        fontStyle: 'bold',
        color: '#ffffff',
        letterSpacing: 4
      }).setOrigin(0.5);
      demoBtn.add([demoBg, demoLbl]);
      demoBtn.setSize(480, 96);
      demoBtn.setInteractive({ useHandCursor: true });
      demoBtn.on('pointerdown', () => {
        soundEngine.unlock();
        soundEngine.playDemolish();
        this.board = demolishBuilding(this.board, row, col);
        writeCityBoard(this.board);
        this.renderBoard();
        this.renderBottomPanel();
      });

      this.panelLayer.add(demoBtn);
    }
  }

  private checkRankPromotion(): boolean {
    const pop = getCityTotalPopulation(this.board);
    const rank: CityRank = getCityRank(pop);
    const lastLevel = readLastCityRankLevel();

    if (rank.level > lastLevel) {
      writeLastCityRankLevel(rank.level);
      soundEngine.playRankUp();

      const banner = this.add.container(BASE_X, -90).setDepth(45).setAlpha(0);
      const w = 540;
      const h = 84;
      const bg = this.add.graphics();
      bg.fillStyle(0x13243d, 0.94);
      bg.fillRoundedRect(-w / 2, -h / 2, w, h, 28);
      bg.lineStyle(3, rank.colorInt, 0.9);
      bg.strokeRoundedRect(-w / 2, -h / 2, w, h, 28);

      const title = createCrispText(this, 0, -12, `★ 城市晋级：${rank.title}！`, {
        fontSize: '30px',
        fontStyle: 'bold',
        color: rank.colorHex
      }).setOrigin(0.5);
      const sub = createCrispText(this, 0, 20, `都市人口已突破 ${rank.minPop.toLocaleString()} 人`, {
        fontSize: '21px',
        color: '#d8ecff'
      }).setOrigin(0.5);

      banner.add([bg, title, sub]);
      this.tweens.add({
        targets: banner,
        y: this.barY + this.barH + 44,
        alpha: 1,
        duration: 340,
        ease: 'Back.easeOut',
        onComplete: () => {
          this.tweens.add({
            targets: banner,
            y: -90,
            alpha: 0,
            delay: 2300,
            duration: 300,
            ease: 'Cubic.easeIn',
            onComplete: () => banner.destroy()
          });
        }
      });
      return true;
    } else if (rank.level < lastLevel) {
      writeLastCityRankLevel(rank.level);
    }
    return false;
  }

  private checkCityAchievements(delayForRankBanner: boolean): void {
    const pop = getCityTotalPopulation(this.board);
    const hasYellow = this.board.grid.some((row) =>
      row.some((tile) => tile.building?.tier === 'yellow')
    );
    const unlocked = evaluateGameplayAchievements({
      cityTotalPopulation: pop,
      toppedYellowLandmark: hasYellow
    });
    const unlockedThemes = evaluateThemeUnlocks({
      cityTotalPopulation: pop,
      unlockedAchievementsCount: getAchievementProgress().unlocked
    });

    const queue: { isTheme: boolean; title: string; subtitle: string }[] = [
      ...unlocked.map((ach: AchievementDef) => ({
        isTheme: false,
        title: `🏆 成就解锁：${ach.name}`,
        subtitle: ach.desc
      })),
      ...unlockedThemes.map((t) => ({
        isTheme: true,
        title: `✨ 解锁新主题：${t.name}`,
        subtitle: `${t.subtitle} · 首页可立即切换`
      }))
    ];
    if (queue.length === 0) return;

    const showQueue = (idx: number) => {
      if (idx >= queue.length) return;
      const item = queue[idx];
      soundEngine.playAchievementUnlock();

      const banner = this.add.container(BASE_X, -100).setDepth(52).setAlpha(0);
      const bg = this.add.graphics();
      const w = 604;
      const h = 92;
      bg.fillStyle(item.isTheme ? 0x0b2238 : 0x221805, 0.94);
      bg.fillRoundedRect(-w / 2, -h / 2, w, h, 26);
      bg.lineStyle(2.8, item.isTheme ? 0x62f2ff : 0xffdf6b, 0.95);
      bg.strokeRoundedRect(-w / 2, -h / 2, w, h, 26);
      bg.fillStyle(0xffffff, 0.09);
      bg.fillRoundedRect(-w / 2 + 8, -h / 2 + 4, w - 16, 28, 18);

      const title = createCrispText(this, 0, -14, item.title, {
        fontSize: '29px',
        fontStyle: 'bold',
        color: item.isTheme ? '#8cf8ff' : '#ffe87c'
      }).setOrigin(0.5);
      const sub = createCrispText(this, 0, 20, item.subtitle, {
        fontSize: '21px',
        color: item.isTheme ? '#d9f8ff' : '#fff3c4'
      }).setOrigin(0.5);

      banner.add([bg, title, sub]);
      this.tweens.add({
        targets: banner,
        y: this.barY + this.barH + 48,
        alpha: 1,
        duration: 320,
        ease: 'Back.easeOut',
        onComplete: () => {
          this.tweens.add({
            targets: banner,
            y: -100,
            alpha: 0,
            delay: 2500,
            duration: 280,
            ease: 'Cubic.easeIn',
            onComplete: () => {
              banner.destroy();
              showQueue(idx + 1);
            }
          });
        }
      });
    };

    if (delayForRankBanner) {
      this.time.delayedCall(2750, () => showQueue(0));
    } else {
      showQueue(0);
    }
  }

  public update(time: number, delta: number): void {
    const dt = Math.min(delta / 1000, 0.05);
    const t = time * 0.001;

    // 1. Living perimeter avenue traffic light dots
    this.trafficGraphics.clear();
    for (const v of this.vehicles) {
      v.pos = (v.pos + v.speed * v.dir * dt + 1) % 1;
      const pt = this.sampleRoadPoint(v.pos, v.laneInset);
      const tailX = pt.x - pt.dx * v.dir * 16;
      const tailY = pt.y - pt.dy * v.dir * 16;

      this.trafficGraphics.lineStyle(3.5, v.color, 0.25);
      this.trafficGraphics.lineBetween(tailX, tailY, pt.x, pt.y);
      this.trafficGraphics.fillStyle(v.color, 0.9);
      this.trafficGraphics.fillCircle(pt.x, pt.y, 3.2);
    }

    // 2. Dynamic city FX: golden lot breathing halos, neighbor highlights, window twinkle & 3-star sparkles
    this.cityFxGraphics.clear();

    // Eco Core soft emerald perimeter glow on qualifying Yellow Landmark tiles
    if (this.ecoCoreTiles.length > 0) {
      const ecoPulse = 0.5 + 0.5 * Math.sin(t * 3.6);
      const half = this.tileSize / 2;
      for (const eco of this.ecoCoreTiles) {
        this.cityFxGraphics.lineStyle(8, 0x2de891, 0.22 * ecoPulse);
        this.cityFxGraphics.strokeRoundedRect(
          eco.cx - half - 3,
          eco.cy - half - 3,
          this.tileSize + 6,
          this.tileSize + 6,
          18
        );
        this.cityFxGraphics.lineStyle(3.2, 0x7effc2, 0.72 + 0.22 * ecoPulse);
        this.cityFxGraphics.strokeRoundedRect(
          eco.cx - half,
          eco.cy - half,
          this.tileSize,
          this.tileSize,
          16
        );
      }
    }

    // Twin Towers glowing golden miniature skybridges connecting adjacent Yellow Landmarks
    if (this.twinLinks.length > 0) {
      const bridgePulse = 0.65 + 0.35 * Math.sin(t * 4.5);
      const beadPhase = (t * 0.65) % 1;
      for (const lk of this.twinLinks) {
        // Outer golden aura beam
        this.cityFxGraphics.lineStyle(18, 0xffd24d, 0.22 * bridgePulse);
        this.cityFxGraphics.lineBetween(lk.x1, lk.y1, lk.x2, lk.y2);

        // Bridge structural underside & deck
        this.cityFxGraphics.lineStyle(9, 0x996b14, 0.92);
        this.cityFxGraphics.lineBetween(lk.x1, lk.y1 + 2, lk.x2, lk.y2 + 2);

        // Luminous glass walkway core
        this.cityFxGraphics.lineStyle(5, 0xfff0a3, 0.96);
        this.cityFxGraphics.lineBetween(lk.x1, lk.y1, lk.x2, lk.y2);

        // Anchor pylon nodes at both towers
        this.cityFxGraphics.fillStyle(0xffe680, 0.95);
        this.cityFxGraphics.fillCircle(lk.x1, lk.y1, 5.5);
        this.cityFxGraphics.fillCircle(lk.x2, lk.y2, 5.5);

        // Animated traveling shuttle light bead along the skybridge
        const bx = lk.x1 + (lk.x2 - lk.x1) * beadPhase;
        const by = lk.y1 + (lk.y2 - lk.y1) * beadPhase;
        this.cityFxGraphics.fillStyle(0xffffff, 0.95);
        this.cityFxGraphics.fillCircle(bx, by, 3.8);
      }
    }

    // Subtle floating golden coin bubbles over built buildings when rent >= 10 is waiting
    if (this.lastPendingRent && this.lastPendingRent.pendingCoins >= 10 && this.builtTileCenters.length > 0) {
      const bubbleCount = Math.min(4, this.builtTileCenters.length);
      for (let i = 0; i < bubbleCount; i++) {
        const pt = this.builtTileCenters[i];
        const bob = Math.sin(t * 3.2 + i * 1.4) * 5;
        const bx = pt.cx + this.tileSize * 0.28;
        const by = pt.cy - this.tileSize * 0.28 + bob;
        this.cityFxGraphics.fillStyle(0xffd84d, 0.24);
        this.cityFxGraphics.fillCircle(bx, by, 14);
        this.cityFxGraphics.fillStyle(0xffd23f, 0.96);
        this.cityFxGraphics.fillCircle(bx, by, 9.5);
        this.cityFxGraphics.lineStyle(1.8, 0xfff8cc, 0.95);
        this.cityFxGraphics.strokeCircle(bx, by, 9.5);
      }
    }

    // Breathing golden halo on unlocked Yellow Landmark lots
    const goldPulse = 0.45 + 0.55 * Math.sin(t * 4.2);
    for (const dot of this.yellowLotDots) {
      this.cityFxGraphics.fillStyle(0xffd454, 0.28 * goldPulse);
      this.cityFxGraphics.fillCircle(dot.x, dot.y, 15 + goldPulse * 4);
      this.cityFxGraphics.lineStyle(2, 0xfff2a6, 0.75 * goldPulse);
      this.cityFxGraphics.strokeCircle(dot.x, dot.y, 13 + goldPulse * 3);
    }

    // Breathing highlight around orthogonal neighbors providing unlock prerequisites
    if (this.adjHighlights.length > 0) {
      const adjPulse = 0.4 + 0.6 * Math.sin(t * 5.0);
      const half = this.tileSize / 2;
      for (const h of this.adjHighlights) {
        this.cityFxGraphics.lineStyle(4, h.color, 0.55 * adjPulse);
        this.cityFxGraphics.strokeRoundedRect(
          h.cx - half - 4,
          h.cy - half - 4,
          this.tileSize + 8,
          this.tileSize + 8,
          18
        );
      }
    }

    // Subtle organic window twinkle on built miniature skyscrapers
    const step = Math.floor(t * 1.4);
    for (const w of this.twinkleWindows) {
      const active = (step + w.seed) % 7 === 0;
      if (active) {
        this.cityFxGraphics.fillStyle(0xfff6cf, 0.85);
        this.cityFxGraphics.fillRect(w.x - 5, w.y - 3, 10, 6);
      }
    }

    // Delicate rising starlight sparkles above 3-star buildings
    for (const r of this.threeStarRoofs) {
      const phase = (t * 0.75 + r.seed * 0.37) % 1;
      const sx = r.x + Math.sin(t * 2.2 + r.seed) * 14;
      const sy = r.y - phase * 26;
      const alpha = Math.sin(phase * Math.PI) * 0.85;
      if (alpha > 0.05) {
        this.cityFxGraphics.fillStyle(0xfff0a8, alpha);
        this.cityFxGraphics.fillCircle(sx, sy, 2.6);
      }
    }
  }
}
