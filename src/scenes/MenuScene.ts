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
import { getCityBuildingCount, getCityTotalPopulation } from '../rules/cityRules.ts';
import { readBestRecord, readCityBoard } from '../utils/storage.ts';
import { createCrispText, getTopSafeInset } from '../utils/ui.ts';
import { applySceneViewport } from '../utils/viewport.ts';
import { BackgroundRenderer } from '../visuals/backgroundRenderer.ts';

export default class MenuScene extends Phaser.Scene {
  private bg!: BackgroundRenderer;
  private miniBlocks: Phaser.GameObjects.Image[] = [];
  private miniCraneGraphics!: Phaser.GameObjects.Graphics;
  private miniHook!: Phaser.GameObjects.Image;
  private miniCarried!: Phaser.GameObjects.Image;
  private isNavigating = false;
  private achievementsContainer!: Phaser.GameObjects.Container;
  private achievementsVisible = false;

  constructor() {
    super('menu');
  }

  public init(): void {
    this.miniBlocks = [];
    this.isNavigating = false;
    this.achievementsVisible = false;
  }

  public create(): void {
    applySceneViewport(this);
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

    const lobbyY = GROUND_Y - PLINTH_HEIGHT - lobbyH / 2;
    const lobby = this.add
      .image(BASE_X, lobbyY, 'lobby-base')
      .setDisplaySize(lobbyW, lobbyH)
      .setDepth(5);
    this.miniBlocks.push(lobby);

    const sampleThemes = [0, 1, 2, 4];
    let topY = lobbyY - lobbyH / 2;
    for (let i = 0; i < sampleThemes.length; i++) {
      const y = topY - blockH / 2;
      const b = this.add
        .image(BASE_X, y, `block-${sampleThemes[i]}`)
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
      .image(BASE_X, 570, 'block-3')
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

    // Achievement Medal Wall Entry Button (safely below title card & top safe inset)
    this.createAchievementEntryButton(cardY + 368);
    this.createAchievementsModal();

    // Dual Mode Primary Entry Buttons
    this.createModeButton({
      y: 1124,
      title: '建造城市',
      subtitle:
        cityCount > 0
          ? `5×5 都市规划 · 已建 ${cityCount}/25 · 人口 ${cityPop.toLocaleString()}`
          : '5×5 都市规划 · 解锁蓝红绿黄四级大楼',
      baseColor: 0x1e6ad1,
      hoverColor: 0x2f81ed,
      borderColor: 0xffe084,
      onClick: () => this.openCityMode()
    });

    this.createModeButton({
      y: 1296,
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

    // Bottom subtle control hint
    createCrispText(this, BASE_X, 1484, '点击屏幕 / 按空格键释放楼层 · 对齐中心触发连击', {
      fontSize: '24px',
      color: '#c2d8f0'
    })
      .setOrigin(0.5)
      .setAlpha(0.86)
      .setDepth(26);

    const onKeyStart = () => {
      if (this.achievementsVisible) return;
      this.startQuickMode();
    };
    const onKeyEsc = () => {
      if (this.achievementsVisible) {
        this.closeAchievementsModal();
      }
    };
    this.input.keyboard?.on('keydown-SPACE', onKeyStart);
    this.input.keyboard?.on('keydown-ENTER', onKeyStart);
    this.input.keyboard?.on('keydown-ESC', onKeyEsc);

    this.events.once('shutdown', () => {
      this.input.keyboard?.off('keydown-SPACE', onKeyStart);
      this.input.keyboard?.off('keydown-ENTER', onKeyStart);
      this.input.keyboard?.off('keydown-ESC', onKeyEsc);
    });
  }

  private createAchievementEntryButton(y: number): void {
    const progress = getAchievementProgress();
    const btnW = 296;
    const btnH = 62;
    const btn = this.add.container(BASE_X, y).setDepth(30);
    const bg = this.add.graphics();

    const drawPill = (hovered: boolean) => {
      bg.clear();
      bg.fillStyle(0x060d18, 0.45);
      bg.fillRoundedRect(-btnW / 2 - 2, -btnH / 2 + 5, btnW + 4, btnH, 31);
      bg.fillStyle(hovered ? 0x26210c : 0x131d30, 0.86);
      bg.fillRoundedRect(-btnW / 2, -btnH / 2, btnW, btnH, 31);
      bg.lineStyle(2.4, 0xffdf70, hovered ? 0.98 : 0.72);
      bg.strokeRoundedRect(-btnW / 2, -btnH / 2, btnW, btnH, 31);
      bg.fillStyle(0xffffff, 0.09);
      bg.fillRoundedRect(-btnW / 2 + 12, -btnH / 2 + 4, btnW - 24, 22, 14);
    };
    drawPill(false);

    // Crisp vector trophy icon on the left
    const trophy = this.add.graphics().setPosition(-102, 0);
    this.drawMedalIcon(trophy, true, 0.85);

    const label = createCrispText(this, -66, 0, '成就勋章', {
      fontSize: '26px',
      fontStyle: 'bold',
      color: '#ffea94'
    }).setOrigin(0, 0.5);

    const badgeBg = this.add.graphics();
    badgeBg.fillStyle(0xffd85c, 0.22);
    badgeBg.fillRoundedRect(54, -18, 76, 36, 18);
    badgeBg.lineStyle(1.6, 0xffe485, 0.75);
    badgeBg.strokeRoundedRect(54, -18, 76, 36, 18);

    const progressText = createCrispText(
      this,
      92,
      0,
      `${progress.unlocked}/${progress.total}`,
      {
        fontSize: '22px',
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

  private openAchievementsModal(): void {
    if (this.achievementsVisible) return;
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
    onClick: () => void;
  }): void {
    const btnW = 590;
    const btnH = 136;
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

    container.add([bg, titleText, subText]);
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

  private openCityMode(): void {
    if (this.isNavigating || this.achievementsVisible) return;
    this.isNavigating = true;
    soundEngine.unlock();
    soundEngine.playClick();
    this.scene.start('city');
  }

  private startQuickMode(): void {
    if (this.isNavigating || this.achievementsVisible) return;
    this.isNavigating = true;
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
