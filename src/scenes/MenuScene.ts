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

  constructor() {
    super('menu');
  }

  public init(): void {
    this.miniBlocks = [];
    this.isNavigating = false;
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

    const onKeyStart = () => this.startQuickMode();
    this.input.keyboard?.on('keydown-SPACE', onKeyStart);
    this.input.keyboard?.on('keydown-ENTER', onKeyStart);

    this.events.once('shutdown', () => {
      this.input.keyboard?.off('keydown-SPACE', onKeyStart);
      this.input.keyboard?.off('keydown-ENTER', onKeyStart);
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
    if (this.isNavigating) return;
    this.isNavigating = true;
    soundEngine.unlock();
    soundEngine.playClick();
    this.scene.start('city');
  }

  private startQuickMode(): void {
    if (this.isNavigating) return;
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
