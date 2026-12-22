import Phaser from 'phaser';
import { soundEngine } from '../audio/soundEngine.ts';
import {
  BASE_X,
  BLOCK_HEIGHT,
  BLOCK_WIDTH,
  GAME_HEIGHT,
  GAME_WIDTH,
  GROUND_Y,
  LOBBY_HEIGHT,
  LOBBY_WIDTH,
  PLINTH_HEIGHT
} from '../config/constants.ts';
import {
  ACHIEVEMENTS,
  getAchievementProgress,
  readUnlockedAchievements
} from '../data/achievements.ts';
import {
  computePendingRent,
  getTotalTechLevel,
  hasAffordableTechUpgrade,
  readCityEconomy
} from '../data/cityEconomy.ts';
import {
  type DailyChallengeDef,
  getDailyChallengeForDate,
  getDailyDayRecord,
  getDailyTierDef,
  isDailyChallengeCompleted
} from '../data/dailyChallenge.ts';
import {
  activateTrialTheme,
  BUILDING_THEMES,
  type BuildingThemeDef,
  type BuildingThemeId,
  getEffectiveThemeId,
  getSelectedThemeId,
  getThemeBlockTextureKey,
  getThemeLobbyTextureKey,
  getThemeProgress,
  getTrialThemeId,
  setSelectedThemeId
} from '../data/themes.ts';
import { getCityBuildingCount, getCityTotalPopulation } from '../rules/cityRules.ts';
import { isWeChatMiniGame } from '../platform/wxAdapter.ts';
import { adManager } from '../services/AdManager.ts';
import { readBestRecord, readCityBoard } from '../utils/storage.ts';
import { createCrispText, getTopSafeInset } from '../utils/ui.ts';
import { applySceneViewport } from '../utils/viewport.ts';
import { BackgroundRenderer } from '../visuals/backgroundRenderer.ts';
import { DailyLeaderboardModal } from '../visuals/leaderboardModal.ts';
import { TechTreeModal } from '../visuals/techTreeModal.ts';

export default class MenuScene extends Phaser.Scene {
  private bg!: BackgroundRenderer;
  private miniBlocks: Phaser.GameObjects.Image[] = [];
  private miniCraneGraphics!: Phaser.GameObjects.Graphics;
  private miniHook!: Phaser.GameObjects.Image;
  private miniCarried!: Phaser.GameObjects.Image;
  private isNavigating = false;
  private achievementsContainer!: Phaser.GameObjects.Container;
  private achievementsVisible = false;
  private themesContainer!: Phaser.GameObjects.Container;
  private themesVisible = false;
  private skinTrialBusy = false;
  private techModal!: TechTreeModal;
  private leaderboardModal!: DailyLeaderboardModal;
  private techPillProgressText!: Phaser.GameObjects.Text;
  private techRedDot!: Phaser.GameObjects.Container;
  private readonly showcaseVariants = [0, 1, 2, 4];
  private showcaseLobbySize = { w: 0, h: 0 };
  private showcaseBlockSize = { w: 0, h: 0 };

  constructor() {
    super('menu');
  }

  public init(): void {
    this.miniBlocks = [];
    this.isNavigating = false;
    this.achievementsVisible = false;
    this.themesVisible = false;
    this.skinTrialBusy = false;
  }

  public create(): void {
    applySceneViewport(this);
    adManager.preloadInterstitial();
    this.bg = new BackgroundRenderer(this);

    // Architectural ground plaza plinth
    const plaza = this.add.graphics().setDepth(2);
    plaza.fillStyle(0x283444, 1);
    plaza.fillRect(0, GROUND_Y, GAME_WIDTH, GAME_HEIGHT - GROUND_Y);
    plaza.fillStyle(0x6c7c8f, 1);
    plaza.fillRect(BASE_X - 230, GROUND_Y - PLINTH_HEIGHT, 460, PLINTH_HEIGHT);
    plaza.fillStyle(0xb8c7d8, 0.55);
    plaza.fillRect(BASE_X - 230, GROUND_Y - PLINTH_HEIGHT, 460, 6);
    plaza.fillStyle(0x0f1621, 0.72);
    plaza.fillRect(0, GROUND_Y, GAME_WIDTH, 8);

    // Miniature showcase skyscraper (sits cleanly behind entry buttons)
    const scale = 0.68;
    const lobbyW = LOBBY_WIDTH * scale;
    const lobbyH = LOBBY_HEIGHT * scale;
    const blockW = BLOCK_WIDTH * scale;
    const blockH = BLOCK_HEIGHT * scale;
    this.showcaseLobbySize = { w: lobbyW, h: lobbyH };
    this.showcaseBlockSize = { w: blockW, h: blockH };
    const activeThemeId = getEffectiveThemeId();

    const lobbyY = GROUND_Y - PLINTH_HEIGHT - lobbyH / 2;
    const lobby = this.add
      .image(BASE_X, lobbyY, getThemeLobbyTextureKey(activeThemeId))
      .setDisplaySize(lobbyW, lobbyH)
      .setDepth(5);
    this.miniBlocks.push(lobby);

    let topY = lobbyY - lobbyH / 2;
    for (let i = 0; i < this.showcaseVariants.length; i++) {
      const y = topY - blockH / 2;
      const b = this.add
        .image(BASE_X, y, getThemeBlockTextureKey(activeThemeId, this.showcaseVariants[i]))
        .setDisplaySize(blockW, blockH)
        .setDepth(5 + i);
      this.miniBlocks.push(b);
      topY -= blockH;
    }

    // Mini crane above showcase tower
    this.miniCraneGraphics = this.add.graphics().setDepth(12);
    this.miniHook = this.add
      .image(BASE_X, 460, 'crane-hook')
      .setDisplaySize(82, 66)
      .setDepth(13);
    this.miniCarried = this.add
      .image(BASE_X, 570, getThemeBlockTextureKey(activeThemeId, 3))
      .setDisplaySize(blockW, blockH)
      .setDepth(11);

    // Frosted-glass title panel (shifted cleanly below notch & WeChat capsule button)
    const cardY = Math.max(112, getTopSafeInset(GAME_HEIGHT) + 14);
    const card = this.add.graphics().setDepth(25);
    card.fillStyle(0x0b1526, 0.64);
    card.fillRoundedRect(76, cardY, GAME_WIDTH - 152, 326, 44);
    card.lineStyle(3, 0xcce4ff, 0.34);
    card.strokeRoundedRect(76, cardY, GAME_WIDTH - 152, 326, 44);
    card.lineStyle(2, 0xffffff, 0.14);
    card.strokeRoundedRect(82, cardY + 6, GAME_WIDTH - 164, 314, 40);

    createCrispText(this, BASE_X, cardY + 96, '高空叠楼大师', {
      fontSize: '74px',
      fontStyle: 'bold',
      color: '#f4f8ff',
      letterSpacing: 6
    })
      .setOrigin(0.5)
      .setShadow(0, 8, 'rgba(6, 14, 28, 0.55)', 18)
      .setDepth(26);

    createCrispText(this, BASE_X, cardY + 182, 'SKY TOWER · 现代都市盖楼', {
      fontSize: '30px',
      color: '#b8d7f5',
      letterSpacing: 5
    })
      .setOrigin(0.5)
      .setDepth(26);

    const best = readBestRecord();
    const cityBoard = readCityBoard();
    const cityPop = getCityTotalPopulation(cityBoard);
    const cityCount = getCityBuildingCount(cityBoard);

    const recordText =
      best.bestFloors > 0 || cityPop > 0
        ? `无尽最高 ${best.bestFloors}F · 城市人口 ${cityPop.toLocaleString()}`
        : '精准对齐玻璃幕墙，冲向平流层星空';
    createCrispText(this, BASE_X, cardY + 260, recordText, {
      fontSize: '25px',
      color: best.bestFloors > 0 || cityPop > 0 ? '#ffd875' : '#96b5d6'
    })
      .setOrigin(0.5)
      .setDepth(26);

    // Compact 3-pill utility row below title card: Achievements / Themes / Engineering Tech
    const pillRowY = cardY + 368;
    this.createAchievementEntryButton(BASE_X - 242, pillRowY);
    this.createThemeEntryButton(BASE_X - 18, pillRowY);
    this.createTechEntryButton(BASE_X + 226, pillRowY);
    this.createAchievementsModal();
    this.createThemesModal();
    this.techModal = new TechTreeModal(this, {
      depth: 60,
      onUpgraded: () => {
        this.refreshTechEntryBadge();
      },
      onClose: () => {
        this.syncHomeCustomAd();
      }
    });
    this.leaderboardModal = new DailyLeaderboardModal(this, {
      depth: 60,
      onStartDaily: (d) => this.startDailyChallenge(d),
      onClose: () => {
        this.syncHomeCustomAd();
      }
    });

    const pendingRent = computePendingRent(cityPop, readCityEconomy(), Date.now()).pendingCoins;

    // Dual Mode Primary Entry Buttons (positioned cleanly above bottom CustomAd safe zone)
    this.createModeButton({
      y: 1038,
      title: '建造城市',
      subtitle:
        cityCount > 0
          ? `5×5 都市规划 · 已建 ${cityCount}/25 · 人口 ${cityPop.toLocaleString()}`
          : '5×5 都市规划 · 解锁蓝红绿黄四级大楼',
      baseColor: 0x1e6ad1,
      hoverColor: 0x2f81ed,
      borderColor: 0xffe084,
      cornerBadgeText: pendingRent >= 50 ? '待收租' : undefined,
      onClick: () => this.openCityMode()
    });

    this.createModeButton({
      y: 1174,
      title: '快速游戏',
      subtitle:
        best.bestFloors > 0
          ? `无尽盖楼冲分 · 最高 ${best.bestFloors} 层 (${best.bestPopulation.toLocaleString()} 人口)`
          : '无尽盖楼冲分 · 挑战连击与 FEVER 狂热',
      baseColor: 0x163961,
      hoverColor: 0x1e4d82,
      borderColor: 0xaad4ff,
      onClick: () => this.startQuickMode()
    });

    // Daily Challenge Narrow Card Strip (positioned cleanly above bottom CustomAd safe zone)
    this.createDailyChallengeCard(1304);

    // Bottom subtle control hint (WeChat Mini Game uses native touch copy; leaves generous bottom safe zone)
    const controlHintText = isWeChatMiniGame()
      ? '点击屏幕释放楼层 · 对齐中心触发连击'
      : '点击屏幕 / 按空格键释放楼层 · 对齐中心触发连击';
    createCrispText(this, BASE_X, 1380, controlHintText, {
      fontSize: '21px',
      color: '#c2d8f0'
    })
      .setOrigin(0.5)
      .setAlpha(0.84)
      .setDepth(26);

    void adManager.showCustomAd('home');

    const onKeyStart = () => {
      if (
        this.achievementsVisible ||
        this.themesVisible ||
        this.techModal.isOpen() ||
        this.leaderboardModal.isOpen()
      ) {
        return;
      }
      this.startQuickMode();
    };
    const onKeyEsc = () => {
      if (this.leaderboardModal.isOpen()) {
        this.leaderboardModal.close();
        return;
      }
      if (this.techModal.isOpen()) {
        this.techModal.close();
        return;
      }
      if (this.themesVisible) {
        this.closeThemesModal();
        return;
      }
      if (this.achievementsVisible) {
        this.closeAchievementsModal();
      }
    };
    this.input.keyboard?.on('keydown-SPACE', onKeyStart);
    this.input.keyboard?.on('keydown-ENTER', onKeyStart);
    this.input.keyboard?.on('keydown-ESC', onKeyEsc);

    this.events.once('shutdown', () => {
      adManager.hideCustomAd('home', { destroy: true });
      this.input.keyboard?.off('keydown-SPACE', onKeyStart);
      this.input.keyboard?.off('keydown-ENTER', onKeyStart);
      this.input.keyboard?.off('keydown-ESC', onKeyEsc);
    });
  }

  private createAchievementEntryButton(x: number, y: number): void {
    const progress = getAchievementProgress();
    const btnW = 216;
    const btnH = 60;
    const btn = this.add.container(x, y).setDepth(30);
    const bg = this.add.graphics();

    const drawPill = (hovered: boolean) => {
      bg.clear();
      bg.fillStyle(0x060d18, 0.45);
      bg.fillRoundedRect(-btnW / 2 - 2, -btnH / 2 + 5, btnW + 4, btnH, 30);
      bg.fillStyle(hovered ? 0x26210c : 0x131d30, 0.86);
      bg.fillRoundedRect(-btnW / 2, -btnH / 2, btnW, btnH, 30);
      bg.lineStyle(2.4, 0xffdf70, hovered ? 0.98 : 0.72);
      bg.strokeRoundedRect(-btnW / 2, -btnH / 2, btnW, btnH, 30);
      bg.fillStyle(0xffffff, 0.09);
      bg.fillRoundedRect(-btnW / 2 + 10, -btnH / 2 + 4, btnW - 20, 20, 12);
    };
    drawPill(false);

    const trophy = this.add.graphics().setPosition(-76, 0);
    this.drawMedalIcon(trophy, true, 0.74);

    const label = createCrispText(this, -48, 0, '成就', {
      fontSize: '24px',
      fontStyle: 'bold',
      color: '#ffea94'
    }).setOrigin(0, 0.5);

    const badgeBg = this.add.graphics();
    badgeBg.fillStyle(0xffd85c, 0.22);
    badgeBg.fillRoundedRect(22, -17, 68, 34, 17);
    badgeBg.lineStyle(1.6, 0xffe485, 0.75);
    badgeBg.strokeRoundedRect(22, -17, 68, 34, 17);

    const progressText = createCrispText(
      this,
      56,
      0,
      `${progress.unlocked}/${progress.total}`,
      {
        fontSize: '20px',
        fontStyle: 'bold',
        color: '#fff4c2'
      }
    ).setOrigin(0.5);

    btn.add([bg, trophy, label, badgeBg, progressText]);
    btn.setSize(btnW, btnH);
    btn.setInteractive({ useHandCursor: true });

    btn.on('pointerover', () => {
      drawPill(true);
      this.tweens.add({ targets: btn, scale: 1.03, duration: 110, ease: 'Sine.easeOut' });
    });
    btn.on('pointerout', () => {
      drawPill(false);
      this.tweens.add({ targets: btn, scale: 1.0, duration: 110, ease: 'Sine.easeOut' });
    });
    btn.on(
      'pointerdown',
      (
        _pointer: Phaser.Input.Pointer,
        _lx: number,
        _ly: number,
        event: Phaser.Types.Input.EventData
      ) => {
        event.stopPropagation();
        soundEngine.unlock();
        soundEngine.playClick();
        this.tweens.add({ targets: btn, scale: 0.95, duration: 70, yoyo: true });
        this.openAchievementsModal();
      }
    );
  }

  private drawMedalIcon(g: Phaser.GameObjects.Graphics, unlocked: boolean, scale = 1): void {
    g.clear();
    const s = scale;
    // Ribbon tails
    g.fillStyle(unlocked ? 0xd94b5a : 0x3b4d63, unlocked ? 0.95 : 0.75);
    g.beginPath();
    g.moveTo(-10 * s, 8 * s);
    g.lineTo(-14 * s, 24 * s);
    g.lineTo(-5 * s, 19 * s);
    g.lineTo(-1 * s, 24 * s);
    g.lineTo(-2 * s, 8 * s);
    g.closePath();
    g.fillPath();

    g.beginPath();
    g.moveTo(10 * s, 8 * s);
    g.lineTo(14 * s, 24 * s);
    g.lineTo(5 * s, 19 * s);
    g.lineTo(1 * s, 24 * s);
    g.lineTo(2 * s, 8 * s);
    g.closePath();
    g.fillPath();

    // Outer medal ring
    if (unlocked) {
      g.fillStyle(0xffe066, 0.22);
      g.fillCircle(0, -2 * s, 21 * s);
    }
    g.fillStyle(unlocked ? 0xe8a825 : 0x263447, 1);
    g.fillCircle(0, -2 * s, 16 * s);
    g.fillStyle(unlocked ? 0xffdf6b : 0x384b63, 1);
    g.fillCircle(0, -2 * s, 12.5 * s);
    g.lineStyle(2.2 * s, unlocked ? 0xfff5bd : 0x5c7391, 0.95);
    g.strokeCircle(0, -2 * s, 16 * s);

    if (unlocked) {
      // Inner star / check shine
      g.lineStyle(3 * s, 0x6b3e00, 0.95);
      g.beginPath();
      g.moveTo(-5.5 * s, -2 * s);
      g.lineTo(-1.2 * s, 2.6 * s);
      g.lineTo(6.2 * s, -5.8 * s);
      g.strokePath();
    } else {
      // Minimal locked keyhole dot
      g.fillStyle(0x6e85a3, 0.9);
      g.fillCircle(0, -3.5 * s, 3.2 * s);
      g.fillRoundedRect(-2 * s, -2 * s, 4 * s, 6.5 * s, 1.5 * s);
    }
  }

  private createAchievementsModal(): void {
    this.achievementsContainer = this.add.container(0, 0).setDepth(60).setVisible(false);

    // Interactive dark backdrop (absorbs all taps and closes on tap)
    const backdrop = this.add
      .rectangle(BASE_X, GAME_HEIGHT / 2, GAME_WIDTH, GAME_HEIGHT, 0x050b16, 0.78)
      .setInteractive();
    backdrop.on(
      'pointerdown',
      (
        _pointer: Phaser.Input.Pointer,
        _lx: number,
        _ly: number,
        event: Phaser.Types.Input.EventData
      ) => {
        event.stopPropagation();
        soundEngine.playClick();
        this.closeAchievementsModal();
      }
    );

    const safeTop = Math.max(44, getTopSafeInset(GAME_HEIGHT) + 14);
    const modalW = 812;
    const modalH = Math.min(1160, GAME_HEIGHT - safeTop - 44);
    const modalX = (GAME_WIDTH - modalW) / 2;
    const modalY = safeTop;

    // Stop clicks on modal body from closing via backdrop
    const modalHit = this.add
      .rectangle(BASE_X, modalY + modalH / 2, modalW, modalH, 0x000000, 0)
      .setInteractive();
    modalHit.on(
      'pointerdown',
      (
        _pointer: Phaser.Input.Pointer,
        _lx: number,
        _ly: number,
        event: Phaser.Types.Input.EventData
      ) => {
        event.stopPropagation();
      }
    );

    const panel = this.add.graphics();
    panel.fillStyle(0x0b1629, 0.95);
    panel.fillRoundedRect(modalX, modalY, modalW, modalH, 38);
    panel.lineStyle(3, 0xcbe4ff, 0.36);
    panel.strokeRoundedRect(modalX, modalY, modalW, modalH, 38);
    panel.fillStyle(0xffffff, 0.06);
    panel.fillRoundedRect(modalX + 12, modalY + 8, modalW - 24, 96, 28);

    const unlockedIds = readUnlockedAchievements();
    const unlockedCount = unlockedIds.size;

    const headerTitle = createCrispText(this, modalX + 42, modalY + 50, '🏆 成就勋章墙', {
      fontSize: '42px',
      fontStyle: 'bold',
      color: '#ffe885'
    }).setOrigin(0, 0.5);

    const headerSub = createCrispText(
      this,
      modalX + 42,
      modalY + 96,
      `已解锁 ${unlockedCount} / ${ACHIEVEMENTS.length} · 达成条件自动点亮`,
      {
        fontSize: '23px',
        color: '#a8c6e8'
      }
    ).setOrigin(0, 0.5);

    // Top-right close button
    const closeCircle = this.add.container(modalX + modalW - 56, modalY + 56);
    const closeCircleBg = this.add.graphics();
    closeCircleBg.fillStyle(0xffffff, 0.12);
    closeCircleBg.fillCircle(0, 0, 30);
    closeCircleBg.lineStyle(2, 0xd4e8ff, 0.35);
    closeCircleBg.strokeCircle(0, 0, 30);
    const closeX = createCrispText(this, 0, -2, '×', {
      fontSize: '40px',
      fontStyle: 'bold',
      color: '#eaf4ff'
    }).setOrigin(0.5);
    closeCircle.add([closeCircleBg, closeX]);
    closeCircle.setSize(68, 68);
    closeCircle.setInteractive({ useHandCursor: true });
    closeCircle.on(
      'pointerdown',
      (
        _pointer: Phaser.Input.Pointer,
        _lx: number,
        _ly: number,
        event: Phaser.Types.Input.EventData
      ) => {
        event.stopPropagation();
        soundEngine.playClick();
        this.closeAchievementsModal();
      }
    );

    const children: Phaser.GameObjects.GameObject[] = [
      backdrop,
      modalHit,
      panel,
      headerTitle,
      headerSub,
      closeCircle
    ];

    // 2 columns x 4 rows medal grid
    const padX = 34;
    const colGap = 20;
    const rowGap = 18;
    const gridTop = modalY + 136;
    const bottomFooterH = 122;
    const gridAvailH = modalH - 136 - bottomFooterH;
    const cardW = (modalW - padX * 2 - colGap) / 2;
    const cardH = Math.floor((gridAvailH - rowGap * 3) / 4);

    for (let i = 0; i < ACHIEVEMENTS.length; i++) {
      const ach = ACHIEVEMENTS[i];
      const isUnlocked = unlockedIds.has(ach.id);
      const col = i % 2;
      const row = Math.floor(i / 2);
      const cx = modalX + padX + col * (cardW + colGap);
      const cy = gridTop + row * (cardH + rowGap);

      const cardG = this.add.graphics();
      cardG.fillStyle(isUnlocked ? 0x261d09 : 0x0f1c30, isUnlocked ? 0.94 : 0.86);
      cardG.fillRoundedRect(cx, cy, cardW, cardH, 24);
      cardG.lineStyle(
        isUnlocked ? 2.8 : 2,
        isUnlocked ? 0xffdf66 : 0x456080,
        isUnlocked ? 0.92 : 0.45
      );
      cardG.strokeRoundedRect(cx, cy, cardW, cardH, 24);
      if (isUnlocked) {
        cardG.fillStyle(0xffe680, 0.1);
        cardG.fillRoundedRect(cx + 8, cy + 5, cardW - 16, 26, 14);
      }
      children.push(cardG);

      const icon = this.add.graphics().setPosition(cx + 46, cy + cardH / 2 - 4);
      this.drawMedalIcon(icon, isUnlocked, 1.05);
      children.push(icon);

      const nameTxt = createCrispText(this, cx + 88, cy + 28, ach.name, {
        fontSize: '27px',
        fontStyle: 'bold',
        color: isUnlocked ? '#ffe87c' : '#8da5c2'
      }).setOrigin(0, 0.5);
      children.push(nameTxt);

      const descTxt = createCrispText(this, cx + 88, cy + 72, ach.desc, {
        fontSize: '20px',
        color: isUnlocked ? '#f2e6c2' : '#6c83a1',
        wordWrap: { width: cardW - 104, useAdvancedWrap: true }
      }).setOrigin(0, 0.5);
      children.push(descTxt);

      const tagTxt = createCrispText(
        this,
        cx + cardW - 18,
        cy + cardH - 22,
        isUnlocked ? '✓ 已解锁' : '未解锁',
        {
          fontSize: '18px',
          fontStyle: 'bold',
          color: isUnlocked ? '#7dffbe' : '#5e7491'
        }
      ).setOrigin(1, 0.5);
      children.push(tagTxt);
    }

    // Bottom close button
    const closeBtnW = 300;
    const closeBtnH = 74;
    const closeBtn = this.add.container(BASE_X, modalY + modalH - 60);
    const closeBtnBg = this.add.graphics();
    closeBtnBg.fillStyle(0x1f5ca8, 0.96);
    closeBtnBg.fillRoundedRect(-closeBtnW / 2, -closeBtnH / 2, closeBtnW, closeBtnH, 26);
    closeBtnBg.lineStyle(2.5, 0xa8d5ff, 0.72);
    closeBtnBg.strokeRoundedRect(-closeBtnW / 2, -closeBtnH / 2, closeBtnW, closeBtnH, 26);
    const closeBtnLabel = createCrispText(this, 0, 0, '关闭', {
      fontSize: '30px',
      fontStyle: 'bold',
      color: '#ffffff',
      letterSpacing: 4
    }).setOrigin(0.5);
    closeBtn.add([closeBtnBg, closeBtnLabel]);
    closeBtn.setSize(closeBtnW, closeBtnH);
    closeBtn.setInteractive({ useHandCursor: true });
    closeBtn.on(
      'pointerdown',
      (
        _pointer: Phaser.Input.Pointer,
        _lx: number,
        _ly: number,
        event: Phaser.Types.Input.EventData
      ) => {
        event.stopPropagation();
        soundEngine.playClick();
        this.closeAchievementsModal();
      }
    );
    children.push(closeBtn);

    this.achievementsContainer.add(children);
  }

  private syncHomeCustomAd(): void {
    if (
      this.isNavigating ||
      this.achievementsVisible ||
      this.themesVisible ||
      this.techModal.isOpen() ||
      this.leaderboardModal.isOpen()
    ) {
      adManager.hideCustomAd('home', { destroy: true });
    } else {
      void adManager.showCustomAd('home');
    }
  }

  private openAchievementsModal(): void {
    if (this.achievementsVisible) return;
    if (this.themesVisible) this.closeThemesModal();
    if (this.techModal.isOpen()) this.techModal.close();
    if (this.leaderboardModal.isOpen()) this.leaderboardModal.close();
    adManager.hideCustomAd('home', { destroy: true });
    this.achievementsVisible = true;
    this.achievementsContainer.setVisible(true).setAlpha(0);
    this.tweens.killTweensOf(this.achievementsContainer);
    this.tweens.add({
      targets: this.achievementsContainer,
      alpha: 1,
      duration: 180,
      ease: 'Sine.easeOut'
    });
  }

  private closeAchievementsModal(): void {
    if (!this.achievementsVisible) return;
    this.achievementsVisible = false;
    this.tweens.killTweensOf(this.achievementsContainer);
    this.tweens.add({
      targets: this.achievementsContainer,
      alpha: 0,
      duration: 150,
      ease: 'Sine.easeIn',
      onComplete: () => {
        if (!this.achievementsVisible) {
          this.achievementsContainer.setVisible(false);
          this.syncHomeCustomAd();
        }
      }
    });
  }

  private applyShowcaseTheme(themeId: BuildingThemeId): void {
    if (this.miniBlocks.length > 0) {
      this.miniBlocks[0]
        .setTexture(getThemeLobbyTextureKey(themeId))
        .setDisplaySize(this.showcaseLobbySize.w, this.showcaseLobbySize.h);
      for (let i = 0; i < this.showcaseVariants.length; i++) {
        const sprite = this.miniBlocks[i + 1];
        if (sprite) {
          sprite
            .setTexture(getThemeBlockTextureKey(themeId, this.showcaseVariants[i]))
            .setDisplaySize(this.showcaseBlockSize.w, this.showcaseBlockSize.h);
        }
      }
    }
    if (this.miniCarried) {
      this.miniCarried
        .setTexture(getThemeBlockTextureKey(themeId, 3))
        .setDisplaySize(this.showcaseBlockSize.w, this.showcaseBlockSize.h);
    }
  }

  private createThemeEntryButton(x: number, y: number): void {
    const progress = getThemeProgress();
    const btnW = 216;
    const btnH = 60;
    const btn = this.add.container(x, y).setDepth(30);
    const bg = this.add.graphics();

    const drawPill = (hovered: boolean) => {
      bg.clear();
      bg.fillStyle(0x060d18, 0.45);
      bg.fillRoundedRect(-btnW / 2 - 2, -btnH / 2 + 5, btnW + 4, btnH, 30);
      bg.fillStyle(hovered ? 0x112a46 : 0x131d30, 0.86);
      bg.fillRoundedRect(-btnW / 2, -btnH / 2, btnW, btnH, 30);
      bg.lineStyle(2.4, 0x7cd8ff, hovered ? 0.98 : 0.72);
      bg.strokeRoundedRect(-btnW / 2, -btnH / 2, btnW, btnH, 30);
      bg.fillStyle(0xffffff, 0.09);
      bg.fillRoundedRect(-btnW / 2 + 10, -btnH / 2 + 4, btnW - 20, 20, 12);
    };
    drawPill(false);

    const icon = this.add.graphics().setPosition(-74, 0);
    icon.fillStyle(0x52c4ff, 0.95);
    icon.fillRoundedRect(-12, -12, 11, 24, 3);
    icon.fillStyle(0xffc966, 0.95);
    icon.fillRoundedRect(1, -6, 11, 18, 3);
    icon.fillStyle(0xffffff, 0.85);
    icon.fillRect(-9, -8, 3, 3);
    icon.fillRect(-5, -8, 3, 3);
    icon.fillRect(-9, -2, 3, 3);
    icon.fillRect(-5, -2, 3, 3);
    icon.fillRect(3, -2, 3, 3);
    icon.fillRect(7, -2, 3, 3);

    const label = createCrispText(this, -48, 0, '主题', {
      fontSize: '24px',
      fontStyle: 'bold',
      color: '#d8f4ff'
    }).setOrigin(0, 0.5);

    const badgeBg = this.add.graphics();
    badgeBg.fillStyle(0x5cc4ff, 0.22);
    badgeBg.fillRoundedRect(22, -17, 68, 34, 17);
    badgeBg.lineStyle(1.6, 0x8ce2ff, 0.75);
    badgeBg.strokeRoundedRect(22, -17, 68, 34, 17);

    const progressText = createCrispText(
      this,
      56,
      0,
      `${progress.unlocked}/${progress.total}`,
      {
        fontSize: '20px',
        fontStyle: 'bold',
        color: '#e8f8ff'
      }
    ).setOrigin(0.5);

    btn.add([bg, icon, label, badgeBg, progressText]);
    btn.setSize(btnW, btnH);
    btn.setInteractive({ useHandCursor: true });

    btn.on('pointerover', () => {
      drawPill(true);
      this.tweens.add({ targets: btn, scale: 1.03, duration: 110, ease: 'Sine.easeOut' });
    });
    btn.on('pointerout', () => {
      drawPill(false);
      this.tweens.add({ targets: btn, scale: 1.0, duration: 110, ease: 'Sine.easeOut' });
    });
    btn.on(
      'pointerdown',
      (
        _pointer: Phaser.Input.Pointer,
        _lx: number,
        _ly: number,
        event: Phaser.Types.Input.EventData
      ) => {
        event.stopPropagation();
        soundEngine.unlock();
        soundEngine.playClick();
        this.tweens.add({ targets: btn, scale: 0.95, duration: 70, yoyo: true });
        this.openThemesModal();
      }
    );
  }

  private refreshTechEntryBadge(): void {
    const economy = readCityEconomy();
    const totalLv = getTotalTechLevel(economy.techLevels);
    this.techPillProgressText.setText(`Lv.${totalLv}`);
    const canUpgrade = hasAffordableTechUpgrade(economy);
    this.techRedDot.setVisible(canUpgrade);
  }

  private createTechEntryButton(x: number, y: number): void {
    const economy = readCityEconomy();
    const totalLv = getTotalTechLevel(economy.techLevels);
    const canUpgrade = hasAffordableTechUpgrade(economy);
    const btnW = 248;
    const btnH = 60;
    const btn = this.add.container(x, y).setDepth(30);
    const bg = this.add.graphics();

    const drawPill = (hovered: boolean) => {
      bg.clear();
      bg.fillStyle(0x060d18, 0.45);
      bg.fillRoundedRect(-btnW / 2 - 2, -btnH / 2 + 5, btnW + 4, btnH, 30);
      bg.fillStyle(hovered ? 0x10302a : 0x131d30, 0.9);
      bg.fillRoundedRect(-btnW / 2, -btnH / 2, btnW, btnH, 30);
      bg.lineStyle(2.4, 0x5be8a8, hovered ? 0.98 : 0.78);
      bg.strokeRoundedRect(-btnW / 2, -btnH / 2, btnW, btnH, 30);
      bg.fillStyle(0xffffff, 0.09);
      bg.fillRoundedRect(-btnW / 2 + 10, -btnH / 2 + 4, btnW - 20, 20, 12);
    };
    drawPill(false);

    // Compact vector gear emblem
    const gear = this.add.graphics().setPosition(-94, 0);
    gear.lineStyle(3, 0x7effc2, 0.95);
    gear.strokeCircle(0, 0, 9);
    gear.fillStyle(0x7effc2, 1);
    for (let i = 0; i < 6; i++) {
      const a = (i * Math.PI) / 3;
      gear.fillCircle(Math.cos(a) * 12, Math.sin(a) * 12, 2.8);
    }

    const label = createCrispText(this, -72, 0, '工程科技', {
      fontSize: '23px',
      fontStyle: 'bold',
      color: '#b8ffe0'
    }).setOrigin(0, 0.5);

    const badgeBg = this.add.graphics();
    badgeBg.fillStyle(0x46d68f, 0.22);
    badgeBg.fillRoundedRect(34, -17, 74, 34, 17);
    badgeBg.lineStyle(1.6, 0x7effc2, 0.75);
    badgeBg.strokeRoundedRect(34, -17, 74, 34, 17);

    this.techPillProgressText = createCrispText(this, 71, 0, `Lv.${totalLv}`, {
      fontSize: '19px',
      fontStyle: 'bold',
      color: '#d8ffec'
    }).setOrigin(0.5);

    // Pulsing "可升级!" red-dot indicator when player has enough coins
    this.techRedDot = this.add.container(btnW / 2 - 12, -btnH / 2 + 2).setVisible(canUpgrade);
    const dotBg = this.add.graphics();
    dotBg.fillStyle(0xff3b52, 1);
    dotBg.fillRoundedRect(-44, -14, 72, 26, 13);
    dotBg.lineStyle(2, 0xffffff, 0.95);
    dotBg.strokeRoundedRect(-44, -14, 72, 26, 13);
    const dotLbl = createCrispText(this, -8, -1, '可升级', {
      fontSize: '15px',
      fontStyle: 'bold',
      color: '#ffffff'
    }).setOrigin(0.5);
    this.techRedDot.add([dotBg, dotLbl]);
    this.tweens.add({
      targets: this.techRedDot,
      scale: 1.1,
      duration: 540,
      yoyo: true,
      repeat: -1,
      ease: 'Sine.easeInOut'
    });

    btn.add([bg, gear, label, badgeBg, this.techPillProgressText, this.techRedDot]);
    btn.setSize(btnW, btnH);
    btn.setInteractive({ useHandCursor: true });

    btn.on('pointerover', () => {
      drawPill(true);
      this.tweens.add({ targets: btn, scale: 1.03, duration: 110, ease: 'Sine.easeOut' });
    });
    btn.on('pointerout', () => {
      drawPill(false);
      this.tweens.add({ targets: btn, scale: 1.0, duration: 110, ease: 'Sine.easeOut' });
    });
    btn.on(
      'pointerdown',
      (
        _pointer: Phaser.Input.Pointer,
        _lx: number,
        _ly: number,
        event: Phaser.Types.Input.EventData
      ) => {
        event.stopPropagation();
        soundEngine.unlock();
        soundEngine.playClick();
        this.tweens.add({ targets: btn, scale: 0.95, duration: 70, yoyo: true });
        if (this.achievementsVisible) this.closeAchievementsModal();
        if (this.themesVisible) this.closeThemesModal();
        if (this.leaderboardModal.isOpen()) this.leaderboardModal.close();
        adManager.hideCustomAd('home', { destroy: true });
        this.techModal.open();
      }
    );
  }

  private drawThemeMiniBlockPreview(
    g: Phaser.GameObjects.Graphics,
    x: number,
    y: number,
    w: number,
    h: number,
    theme: BuildingThemeDef
  ): void {
    const p = theme.preview;
    const slabH = Math.round(h * 0.16);
    const copingH = Math.round(h * 0.08);
    const glassY = y + copingH;
    const glassH = h - slabH - copingH;

    // Subtle elevation drop shadow
    g.fillStyle(0x040812, 0.45);
    g.fillRoundedRect(x + 4, y + 6, w, h, 8);

    // Glass body gradient
    g.fillGradientStyle(p.glassTop, p.glassMid, p.glassMid, p.glassBot, 1);
    g.fillRect(x, glassY, w, glassH);

    // Interior staggered illuminated windows (6x2 grid)
    const cols = 6;
    const rows = 2;
    const cellW = w / cols;
    const cellH = glassH / rows;
    for (let r = 0; r < rows; r++) {
      for (let c = 0; c < cols; c++) {
        const lit = (c * 5 + r * 3 + theme.id.length) % 3 !== 0;
        const wx = x + c * cellW + 4;
        const wy = glassY + r * cellH + 4;
        if (lit) {
          const glowCol =
            p.neonSecondary && (c + r) % 2 === 1 ? p.neonSecondary : p.windowGlow;
          g.fillStyle(glowCol, 0.62);
          g.fillRect(wx, wy, cellW - 8, cellH - 8);
          g.fillStyle(0xffffff, 0.72);
          g.fillRect(wx + 3, wy + 2, cellW - 14, 3);
        } else {
          g.fillStyle(0x060d18, 0.28);
          g.fillRect(wx, wy, cellW - 8, cellH - 8);
        }
      }
    }

    // Diagonal specular glass sheen
    g.fillStyle(0xffffff, 0.2);
    g.beginPath();
    g.moveTo(x + w * 0.22, glassY);
    g.lineTo(x + w * 0.4, glassY);
    g.lineTo(x + w * 0.24, glassY + glassH);
    g.lineTo(x + w * 0.06, glassY + glassH);
    g.closePath();
    g.fillPath();

    // Mullion grid
    const midY = glassY + glassH * 0.5;
    g.fillStyle(p.frame, 0.96);
    g.fillRect(x, midY - 2, w, 4);
    for (let c = 0; c <= cols; c++) {
      const mx = Math.round(x + c * cellW);
      const px = c === 0 ? x : c === cols ? x + w - 4 : mx - 2;
      g.fillStyle(p.frame, 0.96);
      g.fillRect(px, glassY, 4, glassH);
      g.fillStyle(p.frameHighlight, 0.75);
      g.fillRect(px, glassY, 1.5, glassH);
    }

    // Top coping & bottom structural slab
    g.fillStyle(p.frameHighlight, 1);
    g.fillRect(x, y, w, copingH);
    g.fillStyle(p.slab, 1);
    g.fillRect(x, y + h - slabH, w, slabH);
    g.fillStyle(p.frameHighlight, 0.55);
    g.fillRect(x, y + h - slabH, w, 2.5);

    // Signature neon or gold rim
    if (p.neonSecondary) {
      g.fillStyle(p.accent, 1);
      g.fillRect(x, y, w, 3.5);
      g.fillStyle(p.neonSecondary, 1);
      g.fillRect(x, y + h - slabH - 3, w, 3);
      g.lineStyle(2.2, p.accent, 0.92);
      g.strokeRect(x + 1, y + 1, w - 2, h - 2);
    } else if (theme.marbleShimmer) {
      g.lineStyle(2.4, p.frame, 0.95);
      g.strokeRect(x + 1, y + 1, w - 2, h - 2);
    } else {
      g.lineStyle(1.8, p.frameHighlight, 0.62);
      g.strokeRect(x + 1, y + 1, w - 2, h - 2);
    }
  }

  private drawPadlockIcon(g: Phaser.GameObjects.Graphics, cx: number, cy: number): void {
    // Shackle arch
    g.lineStyle(4.5, 0xcadbf0, 0.92);
    g.beginPath();
    g.arc(cx, cy - 8, 11, Math.PI, 0, false);
    g.lineTo(cx + 11, cy);
    g.moveTo(cx - 11, cy - 8);
    g.lineTo(cx - 11, cy);
    g.strokePath();

    // Lock body
    g.fillStyle(0x283a54, 0.98);
    g.fillRoundedRect(cx - 17, cy - 1, 34, 26, 6);
    g.lineStyle(2.2, 0x9bb8d9, 0.85);
    g.strokeRoundedRect(cx - 17, cy - 1, 34, 26, 6);

    // Keyhole
    g.fillStyle(0xd8ebff, 0.95);
    g.fillCircle(cx, cy + 9, 3.5);
    g.fillRoundedRect(cx - 1.8, cy + 10, 3.6, 8, 1.5);
  }

  private createThemesModal(): void {
    this.themesContainer = this.add.container(0, 0).setDepth(60).setVisible(false);
    this.rebuildThemesModalContent();
  }

  private rebuildThemesModalContent(): void {
    this.themesContainer.removeAll(true);

    // Interactive dark backdrop (absorbs all taps and closes on tap)
    const backdrop = this.add
      .rectangle(BASE_X, GAME_HEIGHT / 2, GAME_WIDTH, GAME_HEIGHT, 0x050b16, 0.78)
      .setInteractive();
    backdrop.on(
      'pointerdown',
      (
        _pointer: Phaser.Input.Pointer,
        _lx: number,
        _ly: number,
        event: Phaser.Types.Input.EventData
      ) => {
        event.stopPropagation();
        soundEngine.playClick();
        this.closeThemesModal();
      }
    );

    const safeTop = Math.max(58, getTopSafeInset(GAME_HEIGHT) + 20);
    const modalW = 812;
    const modalH = Math.min(1040, GAME_HEIGHT - safeTop - 70);
    const modalX = (GAME_WIDTH - modalW) / 2;
    const modalY = safeTop;

    // Absorb taps inside panel
    const modalHit = this.add
      .rectangle(BASE_X, modalY + modalH / 2, modalW, modalH, 0x000000, 0)
      .setInteractive();
    modalHit.on(
      'pointerdown',
      (
        _pointer: Phaser.Input.Pointer,
        _lx: number,
        _ly: number,
        event: Phaser.Types.Input.EventData
      ) => {
        event.stopPropagation();
      }
    );

    const panel = this.add.graphics();
    panel.fillStyle(0x0b1629, 0.95);
    panel.fillRoundedRect(modalX, modalY, modalW, modalH, 38);
    panel.lineStyle(3, 0x9cd8ff, 0.42);
    panel.strokeRoundedRect(modalX, modalY, modalW, modalH, 38);
    panel.fillStyle(0xffffff, 0.06);
    panel.fillRoundedRect(modalX + 12, modalY + 8, modalW - 24, 96, 28);

    const progress = getThemeProgress();
    const selectedId = getSelectedThemeId();
    const trialId = getTrialThemeId();

    const headerTitle = createCrispText(this, modalX + 42, modalY + 48, '✦ 建筑主题皮肤', {
      fontSize: '42px',
      fontStyle: 'bold',
      color: '#e8f7ff'
    }).setOrigin(0, 0.5);

    const headerSub = createCrispText(
      this,
      modalX + 42,
      modalY + 94,
      trialId
        ? `已解锁 ${progress.unlocked}/${progress.total} · 皮肤试用生效中（下局金币收益 +30%）`
        : `已解锁 ${progress.unlocked}/${progress.total} · 未拥有皮肤可免费试用 1 局 + 本局金币收益 +30%`,
      {
        fontSize: '20px',
        color: trialId ? '#8cf8ff' : '#a8c6e8'
      }
    ).setOrigin(0, 0.5);

    // Top-right close button
    const closeCircle = this.add.container(modalX + modalW - 56, modalY + 56);
    const closeCircleBg = this.add.graphics();
    closeCircleBg.fillStyle(0xffffff, 0.12);
    closeCircleBg.fillCircle(0, 0, 30);
    closeCircleBg.lineStyle(2, 0xd4e8ff, 0.35);
    closeCircleBg.strokeCircle(0, 0, 30);
    const closeX = createCrispText(this, 0, -2, '×', {
      fontSize: '40px',
      fontStyle: 'bold',
      color: '#eaf4ff'
    }).setOrigin(0.5);
    closeCircle.add([closeCircleBg, closeX]);
    closeCircle.setSize(68, 68);
    closeCircle.setInteractive({ useHandCursor: true });
    closeCircle.on(
      'pointerdown',
      (
        _pointer: Phaser.Input.Pointer,
        _lx: number,
        _ly: number,
        event: Phaser.Types.Input.EventData
      ) => {
        event.stopPropagation();
        soundEngine.playClick();
        this.closeThemesModal();
      }
    );

    const children: Phaser.GameObjects.GameObject[] = [
      backdrop,
      modalHit,
      panel,
      headerTitle,
      headerSub,
      closeCircle
    ];

    // 2 columns x 2 rows theme card grid
    const padX = 36;
    const colGap = 24;
    const rowGap = 24;
    const gridTop = modalY + 136;
    const bottomFooterH = 126;
    const gridAvailH = modalH - 136 - bottomFooterH;
    const cardW = (modalW - padX * 2 - colGap) / 2;
    const cardH = Math.floor((gridAvailH - rowGap) / 2);

    for (let i = 0; i < BUILDING_THEMES.length; i++) {
      const theme = BUILDING_THEMES[i];
      const isUnlocked = progress.ids.has(theme.id);
      const isTrialActive = !isUnlocked && trialId === theme.id;
      const isSelected = isUnlocked && theme.id === selectedId && !trialId;
      const col = i % 2;
      const row = Math.floor(i / 2);
      const cx = modalX + padX + col * (cardW + colGap);
      const cy = gridTop + row * (cardH + rowGap);

      const cardContainer = this.add.container(cx + cardW / 2, cy + cardH / 2);
      const cardG = this.add.graphics();
      const hw = cardW / 2;
      const hh = cardH / 2;

      cardG.fillStyle(
        isSelected ? 0x1e2514 : isTrialActive ? 0x10283b : isUnlocked ? 0x102138 : 0x0c1524,
        0.94
      );
      cardG.fillRoundedRect(-hw, -hh, cardW, cardH, 28);
      cardG.lineStyle(
        isSelected || isTrialActive ? 3.4 : 2.2,
        isSelected
          ? 0xffe066
          : isTrialActive
          ? 0x62f2ff
          : isUnlocked
          ? theme.accentColor
          : 0x455f7d,
        isSelected || isTrialActive ? 0.98 : isUnlocked ? 0.65 : 0.45
      );
      cardG.strokeRoundedRect(-hw, -hh, cardW, cardH, 28);
      if (isSelected || isTrialActive) {
        cardG.fillStyle(isTrialActive ? 0x62f2ff : 0xffe680, 0.1);
        cardG.fillRoundedRect(-hw + 10, -hh + 6, cardW - 20, 34, 18);
      }

      // Real-time Phaser Graphics mini architectural block preview
      const previewW = 246;
      const previewH = 114;
      const previewX = -previewW / 2;
      const previewY = -hh + 26;
      this.drawThemeMiniBlockPreview(cardG, previewX, previewY, previewW, previewH, theme);

      const cardParts: Phaser.GameObjects.GameObject[] = [cardG];

      // Theme name & style subtitle
      const nameTxt = createCrispText(this, 0, previewY + previewH + 30, theme.name, {
        fontSize: '30px',
        fontStyle: 'bold',
        color: isSelected
          ? '#ffe87c'
          : isTrialActive
          ? '#8cf8ff'
          : isUnlocked
          ? '#f2f8ff'
          : '#a8bfd9'
      }).setOrigin(0.5);
      cardParts.push(nameTxt);

      const subTxt = createCrispText(
        this,
        0,
        previewY + previewH + 66,
        isUnlocked || isTrialActive ? theme.subtitle : theme.unlockDesc,
        {
          fontSize: '18px',
          color: isTrialActive ? '#b8f4ff' : isUnlocked ? '#b6d2ef' : '#96adc7',
          align: 'center',
          wordWrap: { width: cardW - 36, useAdvancedWrap: true }
        }
      ).setOrigin(0.5);
      cardParts.push(subTxt);

      // Status pill or Trial CTA at bottom of card
      const pillY = hh - 40;
      const statusG = this.add.graphics();
      if (isSelected) {
        statusG.fillStyle(0xffd84d, 0.24);
        statusG.fillRoundedRect(-84, pillY - 21, 168, 42, 21);
        statusG.lineStyle(2, 0xffe680, 0.92);
        statusG.strokeRoundedRect(-84, pillY - 21, 168, 42, 21);
        cardParts.push(statusG);
        cardParts.push(
          createCrispText(this, 0, pillY, '✓ 使用中', {
            fontSize: '21px',
            fontStyle: 'bold',
            color: '#ffe87c'
          }).setOrigin(0.5)
        );
      } else if (isTrialActive) {
        statusG.fillStyle(0x166b85, 0.85);
        statusG.fillRoundedRect(-118, pillY - 22, 236, 44, 22);
        statusG.lineStyle(2, 0x7ef7ff, 0.95);
        statusG.strokeRoundedRect(-118, pillY - 22, 236, 44, 22);
        cardParts.push(statusG);
        cardParts.push(
          createCrispText(this, 0, pillY, '★ 试用中 · 金币 +30%', {
            fontSize: '19px',
            fontStyle: 'bold',
            color: '#e8feff'
          }).setOrigin(0.5)
        );
      } else if (isUnlocked) {
        statusG.fillStyle(theme.accentColor, 0.22);
        statusG.fillRoundedRect(-84, pillY - 21, 168, 42, 21);
        statusG.lineStyle(1.8, theme.accentColor, 0.78);
        statusG.strokeRoundedRect(-84, pillY - 21, 168, 42, 21);
        cardParts.push(statusG);
        cardParts.push(
          createCrispText(this, 0, pillY, '点击装备', {
            fontSize: '21px',
            fontStyle: 'bold',
            color: theme.accentHex
          }).setOrigin(0.5)
        );
      } else {
        // Locked translucent mask over preview + vector padlock icon
        const lockG = this.add.graphics();
        lockG.fillStyle(0x060c17, 0.52);
        lockG.fillRoundedRect(previewX - 4, previewY - 4, previewW + 8, previewH + 10, 12);
        this.drawPadlockIcon(lockG, 0, previewY + previewH / 2 + 2);
        cardParts.push(lockG);

        // V2.3 upgraded Skin Trial CTA: 免费试用 1 局 + 本局金币收益 +30%
        const freeTrial = adManager.isFreeFallbackMode('skin_trial');
        const btnW = 292;
        const btnH = 48;
        const trialBtn = this.add.container(0, pillY);
        const trialBg = this.add.graphics();
        trialBg.fillStyle(freeTrial ? 0x168f7a : 0xd98614, 0.96);
        trialBg.fillRoundedRect(-btnW / 2, -btnH / 2, btnW, btnH, 24);
        trialBg.lineStyle(2, freeTrial ? 0x9effdb : 0xffe8a3, 0.92);
        trialBg.strokeRoundedRect(-btnW / 2, -btnH / 2, btnW, btnH, 24);

        // Crisp vector video play badge on left when real/preview ad is enabled
        if (!freeTrial) {
          trialBg.fillStyle(0xffffff, 0.2);
          trialBg.fillRoundedRect(-btnW / 2 + 10, -12, 28, 24, 6);
          trialBg.fillStyle(0xffffff, 0.96);
          trialBg.beginPath();
          trialBg.moveTo(-btnW / 2 + 20, -6);
          trialBg.lineTo(-btnW / 2 + 30, 0);
          trialBg.lineTo(-btnW / 2 + 20, 6);
          trialBg.closePath();
          trialBg.fillPath();
        }

        const defaultTrialText = freeTrial ? '免费试用1局 + 金币+30%' : '免费试用1局 + 金币+30%';
        const trialLbl = createCrispText(this, freeTrial ? 0 : 14, 0, defaultTrialText, {
          fontSize: '18px',
          fontStyle: 'bold',
          color: '#ffffff'
        }).setOrigin(0.5);
        trialBtn.add([trialBg, trialLbl]);
        trialBtn.setSize(btnW, btnH);
        trialBtn.setInteractive({ useHandCursor: true });
        trialBtn.on(
          'pointerdown',
          async (
            _pointer: Phaser.Input.Pointer,
            _lx: number,
            _ly: number,
            event: Phaser.Types.Input.EventData
          ) => {
            event.stopPropagation();
            if (this.skinTrialBusy || !this.themesVisible) return;
            this.skinTrialBusy = true;
            soundEngine.unlock();
            soundEngine.playClick();
            trialLbl.setText(freeTrial ? '开启试玩...' : '加载视频...');

            let rewarded = false;
            try {
              rewarded = await adManager.showRewardedVideo('skin_trial');
            } catch {
              rewarded = false;
            } finally {
              this.skinTrialBusy = false;
            }

            if (!this.themesVisible) return;
            if (rewarded && activateTrialTheme(theme.id)) {
              soundEngine.playPerfectLand(4);
              this.applyShowcaseTheme(theme.id);
              this.rebuildThemesModalContent();
            } else {
              trialLbl.setText(defaultTrialText);
            }
          }
        );
        cardParts.push(trialBtn);
      }

      cardContainer.add(cardParts);
      cardContainer.setSize(cardW, cardH);

      if (isUnlocked) {
        cardContainer.setInteractive({ useHandCursor: true });
        cardContainer.on(
          'pointerdown',
          (
            _pointer: Phaser.Input.Pointer,
            _lx: number,
            _ly: number,
            event: Phaser.Types.Input.EventData
          ) => {
            event.stopPropagation();
            if (theme.id === getSelectedThemeId() && !getTrialThemeId()) {
              soundEngine.playClick();
              return;
            }
            if (setSelectedThemeId(theme.id)) {
              soundEngine.playPerfectLand(3);
              this.applyShowcaseTheme(theme.id);
              this.rebuildThemesModalContent();
            }
          }
        );
      }

      children.push(cardContainer);
    }

    // Bottom close button
    const closeBtnW = 300;
    const closeBtnH = 74;
    const closeBtn = this.add.container(BASE_X, modalY + modalH - 62);
    const closeBtnBg = this.add.graphics();
    closeBtnBg.fillStyle(0x1f5ca8, 0.96);
    closeBtnBg.fillRoundedRect(-closeBtnW / 2, -closeBtnH / 2, closeBtnW, closeBtnH, 26);
    closeBtnBg.lineStyle(2.5, 0xa8d5ff, 0.72);
    closeBtnBg.strokeRoundedRect(-closeBtnW / 2, -closeBtnH / 2, closeBtnW, closeBtnH, 26);
    const closeBtnLabel = createCrispText(this, 0, 0, '关闭', {
      fontSize: '30px',
      fontStyle: 'bold',
      color: '#ffffff',
      letterSpacing: 4
    }).setOrigin(0.5);
    closeBtn.add([closeBtnBg, closeBtnLabel]);
    closeBtn.setSize(closeBtnW, closeBtnH);
    closeBtn.setInteractive({ useHandCursor: true });
    closeBtn.on(
      'pointerdown',
      (
        _pointer: Phaser.Input.Pointer,
        _lx: number,
        _ly: number,
        event: Phaser.Types.Input.EventData
      ) => {
        event.stopPropagation();
        soundEngine.playClick();
        this.closeThemesModal();
      }
    );
    children.push(closeBtn);

    this.themesContainer.add(children);
  }

  private openThemesModal(): void {
    if (this.themesVisible) return;
    if (this.achievementsVisible) this.closeAchievementsModal();
    if (this.techModal.isOpen()) this.techModal.close();
    if (this.leaderboardModal.isOpen()) this.leaderboardModal.close();
    adManager.hideCustomAd('home', { destroy: true });
    this.rebuildThemesModalContent();
    this.themesVisible = true;
    this.themesContainer.setVisible(true).setAlpha(0);
    this.tweens.killTweensOf(this.themesContainer);
    this.tweens.add({
      targets: this.themesContainer,
      alpha: 1,
      duration: 180,
      ease: 'Sine.easeOut'
    });
  }

  private closeThemesModal(): void {
    if (!this.themesVisible) return;
    this.themesVisible = false;
    this.tweens.killTweensOf(this.themesContainer);
    this.tweens.add({
      targets: this.themesContainer,
      alpha: 0,
      duration: 150,
      ease: 'Sine.easeIn',
      onComplete: () => {
        if (!this.themesVisible) {
          this.themesContainer.setVisible(false);
          this.syncHomeCustomAd();
        }
      }
    });
  }

  private createModeButton(opts: {
    y: number;
    title: string;
    subtitle: string;
    baseColor: number;
    hoverColor: number;
    borderColor: number;
    cornerBadgeText?: string;
    onClick: () => void;
  }): void {
    const btnW = 590;
    const btnH = 122;
    const container = this.add.container(BASE_X, opts.y).setDepth(30);
    const bg = this.add.graphics();

    const drawBtn = (hovered: boolean) => {
      bg.clear();
      bg.fillStyle(0x060d18, 0.52);
      bg.fillRoundedRect(-btnW / 2 - 4, -btnH / 2 + 8, btnW + 8, btnH, 36);
      bg.fillStyle(hovered ? opts.hoverColor : opts.baseColor, 0.96);
      bg.fillRoundedRect(-btnW / 2, -btnH / 2, btnW, btnH, 34);
      bg.lineStyle(3, opts.borderColor, hovered ? 0.92 : 0.58);
      bg.strokeRoundedRect(-btnW / 2, -btnH / 2, btnW, btnH, 34);
      bg.fillStyle(0xffffff, 0.14);
      bg.fillRoundedRect(-btnW / 2 + 16, -btnH / 2 + 6, btnW - 32, 46, 22);
    };
    drawBtn(false);

    const titleText = createCrispText(this, 0, -20, opts.title, {
      fontSize: '42px',
      fontStyle: 'bold',
      color: '#ffffff',
      letterSpacing: 5
    }).setOrigin(0.5);

    const subText = createCrispText(this, 0, 28, opts.subtitle, {
      fontSize: '22px',
      color: '#d8ebff'
    }).setOrigin(0.5);

    const parts: Phaser.GameObjects.GameObject[] = [bg, titleText, subText];

    if (opts.cornerBadgeText) {
      const badge = this.add.container(btnW / 2 - 58, -btnH / 2 + 8);
      const bbg = this.add.graphics();
      bbg.fillStyle(0xe89b14, 1);
      bbg.fillRoundedRect(-54, -18, 108, 36, 18);
      bbg.lineStyle(2.2, 0xfff3b8, 0.96);
      bbg.strokeRoundedRect(-54, -18, 108, 36, 18);
      const blbl = createCrispText(this, 0, 0, `💰 ${opts.cornerBadgeText}`, {
        fontSize: '18px',
        fontStyle: 'bold',
        color: '#ffffff'
      }).setOrigin(0.5);
      badge.add([bbg, blbl]);
      this.tweens.add({
        targets: badge,
        scale: 1.09,
        duration: 580,
        yoyo: true,
        repeat: -1,
        ease: 'Sine.easeInOut'
      });
      parts.push(badge);
    }

    container.add(parts);
    container.setSize(btnW, btnH);
    container.setInteractive({ useHandCursor: true });

    container.on('pointerover', () => {
      drawBtn(true);
      this.tweens.add({ targets: container, scale: 1.025, duration: 120, ease: 'Sine.easeOut' });
    });
    container.on('pointerout', () => {
      drawBtn(false);
      this.tweens.add({ targets: container, scale: 1.0, duration: 120, ease: 'Sine.easeOut' });
    });
    container.on('pointerdown', () => {
      this.tweens.add({ targets: container, scale: 0.96, duration: 70, yoyo: true });
      opts.onClick();
    });
  }

  private fitSingleLineText(
    txt: Phaser.GameObjects.Text,
    maxWidth: number,
    minScale = 0.8
  ): void {
    if (maxWidth <= 0 || txt.width <= maxWidth) return;
    const ratio = maxWidth / txt.width;
    if (ratio >= minScale) {
      txt.setScale(ratio);
      return;
    }
    txt.setScale(minScale);
    let raw = txt.text;
    while (raw.length > 2 && txt.displayWidth > maxWidth) {
      raw = raw.slice(0, -1);
      txt.setText(`${raw}…`);
    }
  }

  private createDailyChallengeCard(y: number): void {
    const daily = getDailyChallengeForDate();
    const completed = isDailyChallengeCompleted(daily.dateKey);
    const dayRec = getDailyDayRecord(daily.dateKey);
    const highestTier = getDailyTierDef(daily, dayRec.highestTier);

    const cardW = 590;
    const cardH = 106;
    const container = this.add.container(BASE_X, y).setDepth(30);
    const bg = this.add.graphics();

    const drawCard = (hovered: boolean) => {
      bg.clear();
      bg.fillStyle(0x060d18, 0.48);
      bg.fillRoundedRect(-cardW / 2 - 3, -cardH / 2 + 6, cardW + 6, cardH, 28);
      bg.fillStyle(
        completed ? (hovered ? 0x11362a : 0x0d2b22) : hovered ? 0x2b200b : 0x1c170d,
        0.92
      );
      bg.fillRoundedRect(-cardW / 2, -cardH / 2, cardW, cardH, 28);
      bg.lineStyle(
        2.6,
        completed ? 0x5be8a8 : daily.accentColor,
        hovered ? 0.98 : 0.78
      );
      bg.strokeRoundedRect(-cardW / 2, -cardH / 2, cardW, cardH, 28);
      bg.fillStyle(0xffffff, 0.08);
      bg.fillRoundedRect(-cardW / 2 + 12, -cardH / 2 + 5, cardW - 24, 30, 15);
    };
    drawCard(false);

    // Left compact calendar/challenge badge icon
    const icon = this.add.graphics().setPosition(-cardW / 2 + 40, 0);
    icon.fillStyle(completed ? 0x46d68f : daily.accentColor, 0.22);
    icon.fillCircle(0, 0, 23);
    icon.lineStyle(2.2, completed ? 0x7effc2 : daily.accentColor, 0.9);
    icon.strokeCircle(0, 0, 23);
    icon.fillStyle(completed ? 0x7effc2 : daily.accentColor, 1);
    if (completed) {
      icon.lineStyle(3.8, 0x7effc2, 1);
      icon.beginPath();
      icon.moveTo(-9, 1);
      icon.lineTo(-2, 8);
      icon.lineTo(10, -7);
      icon.strokePath();
    } else {
      icon.beginPath();
      icon.moveTo(3, -13);
      icon.lineTo(-8, 2);
      icon.lineTo(-1, 2);
      icon.lineTo(-4, 13);
      icon.lineTo(8, -2);
      icon.lineTo(1, -2);
      icon.closePath();
      icon.fillPath();
    }

    // Compact right capsule buttons anchored cleanly from the right edge
    const pillW = 102;
    const pillH = 44;
    const rightMargin = 14;
    const pillX = cardW / 2 - rightMargin - pillW / 2;

    const lbBtnW = 92;
    const lbBtnH = 44;
    const btnGap = 10;
    const lbBtnX = pillX - pillW / 2 - btnGap - lbBtnW / 2;
    const leaderboardBtnLeftX = lbBtnX - lbBtnW / 2;

    const textStartX = -cardW / 2 + 74;
    const textMaxWidth = leaderboardBtnLeftX - textStartX - 12;

    const tierTag = highestTier ? ` [${highestTier.name}]` : '';
    const titleTxt = createCrispText(
      this,
      textStartX,
      -18,
      `每日挑战 · ${daily.name}${tierTag}`,
      {
        fontSize: '24px',
        fontStyle: 'bold',
        color: completed ? '#92ffcb' : '#ffe885'
      }
    ).setOrigin(0, 0.5);
    this.fitSingleLineText(titleTxt, textMaxWidth);

    // Concise subtitle strictly capped inside left text column (never collides with 🏆 榜单)
    const subStr = completed
      ? `今日 ${dayRec.bestFloors}F · ${daily.shortDesc}`
      : daily.shortDesc;
    const subTxt = createCrispText(this, textStartX, 18, subStr, {
      fontSize: '18px',
      color: completed ? '#c7f5df' : '#d8e8fa'
    }).setOrigin(0, 0.5);
    this.fitSingleLineText(subTxt, textMaxWidth);

    // Dedicated Leaderboard pill button on the card
    const lbBtn = this.add.container(lbBtnX, 0);
    const lbBg = this.add.graphics();
    lbBg.fillStyle(0x162d4d, 0.95);
    lbBg.fillRoundedRect(-lbBtnW / 2, -lbBtnH / 2, lbBtnW, lbBtnH, 22);
    lbBg.lineStyle(2, 0x8cd4ff, 0.85);
    lbBg.strokeRoundedRect(-lbBtnW / 2, -lbBtnH / 2, lbBtnW, lbBtnH, 22);
    const lbLbl = createCrispText(this, 0, 0, '🏆 榜单', {
      fontSize: '18px',
      fontStyle: 'bold',
      color: '#e8f7ff'
    }).setOrigin(0.5);
    lbBtn.add([lbBg, lbLbl]);
    lbBtn.setSize(lbBtnW, lbBtnH);
    lbBtn.setInteractive({ useHandCursor: true });
    lbBtn.on(
      'pointerdown',
      (
        _pointer: Phaser.Input.Pointer,
        _lx: number,
        _ly: number,
        event: Phaser.Types.Input.EventData
      ) => {
        event.stopPropagation();
        soundEngine.unlock();
        soundEngine.playClick();
        if (this.achievementsVisible) this.closeAchievementsModal();
        if (this.themesVisible) this.closeThemesModal();
        if (this.techModal.isOpen()) this.techModal.close();
        adManager.hideCustomAd('home', { destroy: true });
        this.leaderboardModal.open(daily.dateKey);
      }
    );

    // Right Challenge CTA pill
    const pillBg = this.add.graphics();
    pillBg.fillStyle(completed ? 0x1a5c42 : daily.accentColor, completed ? 0.92 : 0.28);
    pillBg.fillRoundedRect(pillX - pillW / 2, -pillH / 2, pillW, pillH, 22);
    pillBg.lineStyle(2, completed ? 0x7effc2 : daily.accentColor, 0.92);
    pillBg.strokeRoundedRect(pillX - pillW / 2, -pillH / 2, pillW, pillH, 22);

    const pillLabel = createCrispText(
      this,
      pillX,
      0,
      completed ? '再冲榜' : '去挑战 →',
      {
        fontSize: '18px',
        fontStyle: 'bold',
        color: completed ? '#b8ffe0' : '#ffffff'
      }
    ).setOrigin(0.5);

    container.add([bg, icon, titleTxt, subTxt, pillBg, pillLabel, lbBtn]);
    container.setSize(cardW, cardH);
    container.setInteractive({ useHandCursor: true });

    container.on('pointerover', () => {
      drawCard(true);
      this.tweens.add({ targets: container, scale: 1.02, duration: 110, ease: 'Sine.easeOut' });
    });
    container.on('pointerout', () => {
      drawCard(false);
      this.tweens.add({ targets: container, scale: 1.0, duration: 110, ease: 'Sine.easeOut' });
    });
    container.on(
      'pointerdown',
      (
        _pointer: Phaser.Input.Pointer,
        _lx: number,
        _ly: number,
        event: Phaser.Types.Input.EventData
      ) => {
        event.stopPropagation();
        this.tweens.add({ targets: container, scale: 0.96, duration: 70, yoyo: true });
        this.startDailyChallenge(daily);
      }
    );
  }

  private startDailyChallenge(daily: DailyChallengeDef): void {
    if (
      this.isNavigating ||
      this.achievementsVisible ||
      this.themesVisible ||
      this.techModal.isOpen() ||
      this.leaderboardModal.isOpen()
    ) {
      return;
    }
    this.isNavigating = true;
    adManager.hideCustomAd('home', { destroy: true });
    soundEngine.unlock();
    soundEngine.playClick();
    this.scene.start('play', {
      mode: 'daily',
      dailyChallenge: daily
    });
  }

  private openCityMode(): void {
    if (
      this.isNavigating ||
      this.achievementsVisible ||
      this.themesVisible ||
      this.techModal.isOpen() ||
      this.leaderboardModal.isOpen()
    ) {
      return;
    }
    this.isNavigating = true;
    adManager.hideCustomAd('home', { destroy: true });
    soundEngine.unlock();
    soundEngine.playClick();
    this.scene.start('city');
  }

  private startQuickMode(): void {
    if (
      this.isNavigating ||
      this.achievementsVisible ||
      this.themesVisible ||
      this.techModal.isOpen() ||
      this.leaderboardModal.isOpen()
    ) {
      return;
    }
    this.isNavigating = true;
    adManager.hideCustomAd('home', { destroy: true });
    soundEngine.unlock();
    soundEngine.playClick();
    this.scene.start('play', { mode: 'quick' });
  }

  public update(time: number): void {
    const t = time * 0.001;
    this.bg.update(0, Math.sin(t * 0.25) * 56, time);

    for (let i = 0; i < this.miniBlocks.length; i++) {
      const weight = i < 2 ? 0 : (i - 1) * 0.35;
      const sway = Math.sin(t * 1.4) * 6 * weight;
      this.miniBlocks[i].x = BASE_X + sway;
      this.miniBlocks[i].rotation = Math.sin(t * 1.4) * 0.008 * weight;
    }

    const pivotX = BASE_X;
    const pivotY = 480;
    const cableLen = 176;
    const theta = 0.28 * Math.sin(t * 1.5);
    const hookX = pivotX + Math.sin(theta) * cableLen;
    const hookY = pivotY + Math.cos(theta) * cableLen;
    const blockX = hookX;
    const blockY = hookY + 32 + (BLOCK_HEIGHT * 0.68) / 2 + 22;

    this.miniHook.setPosition(hookX, hookY).setRotation(-theta * 0.25);
    this.miniCarried.setPosition(blockX, blockY).setRotation(theta * 0.1);

    this.miniCraneGraphics.clear();
    this.miniCraneGraphics.lineStyle(4, 0x202833, 0.9);
    this.miniCraneGraphics.lineBetween(pivotX, 0, hookX, hookY - 22);
    this.miniCraneGraphics.lineStyle(2.6, 0x8ea1b5, 0.85);
    this.miniCraneGraphics.lineBetween(hookX, hookY + 22, blockX - 48, blockY - 42);
    this.miniCraneGraphics.lineBetween(hookX, hookY + 22, blockX + 48, blockY - 42);
  }
}
