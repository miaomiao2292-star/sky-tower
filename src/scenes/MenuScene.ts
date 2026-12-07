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
import { BackgroundRenderer } from '../visuals/backgroundRenderer.ts';
import { readBestRecord } from '../utils/storage.ts';

export default class MenuScene extends Phaser.Scene {
  private bg!: BackgroundRenderer;
  private miniBlocks: Phaser.GameObjects.Image[] = [];
  private miniCraneGraphics!: Phaser.GameObjects.Graphics;
  private miniHook!: Phaser.GameObjects.Image;
  private miniCarried!: Phaser.GameObjects.Image;
  private isStarting = false;

  constructor() {
    super('menu');
  }

  public init(): void {
    this.miniBlocks = [];
    this.isStarting = false;
  }

  public create(): void {
    this.bg = new BackgroundRenderer(this);

    // Architectural ground plaza plinth
    const plaza = this.add.graphics().setDepth(2);
    plaza.fillStyle(0x283444, 1);
    plaza.fillRect(0, GROUND_Y, GAME_WIDTH, GAME_HEIGHT - GROUND_Y);
    plaza.fillStyle(0x6c7c8f, 1);
    plaza.fillRect(BASE_X - 115, GROUND_Y - PLINTH_HEIGHT, 230, PLINTH_HEIGHT);
    plaza.fillStyle(0xb8c7d8, 0.55);
    plaza.fillRect(BASE_X - 115, GROUND_Y - PLINTH_HEIGHT, 230, 3);
    plaza.fillStyle(0x0f1621, 0.7);
    plaza.fillRect(0, GROUND_Y, GAME_WIDTH, 4);

    // Miniature showcase skyscraper
    const scale = 0.78;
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
      .image(BASE_X, 200, 'crane-hook')
      .setDisplaySize(44, 35)
      .setDepth(13);
    this.miniCarried = this.add
      .image(BASE_X, 260, 'block-3')
      .setDisplaySize(blockW, blockH)
      .setDepth(11);

    // Frosted-glass title panel
    const card = this.add.graphics().setDepth(25);
    card.fillStyle(0x0b1526, 0.62);
    card.fillRoundedRect(38, 64, GAME_WIDTH - 76, 170, 22);
    card.lineStyle(1.5, 0xcce4ff, 0.34);
    card.strokeRoundedRect(38, 64, GAME_WIDTH - 76, 170, 22);
    card.lineStyle(1, 0xffffff, 0.14);
    card.strokeRoundedRect(41, 67, GAME_WIDTH - 82, 164, 20);

    this.add
      .text(BASE_X, 114, 'SKY TOWER', {
        fontSize: '42px',
        fontStyle: 'bold',
        color: '#f4f8ff',
        fontFamily: 'Inter, PingFang SC, Microsoft YaHei, sans-serif',
        letterSpacing: 3
      })
      .setOrigin(0.5)
      .setShadow(0, 4, 'rgba(6, 14, 28, 0.55)', 10)
      .setDepth(26);

    this.add
      .text(BASE_X, 158, '现代都市摩天盖楼', {
        fontSize: '18px',
        color: '#b8d7f5',
        fontFamily: 'Inter, PingFang SC, Microsoft YaHei, sans-serif',
        letterSpacing: 4
      })
      .setOrigin(0.5)
      .setDepth(26);

    const best = readBestRecord();
    const recordText =
      best.bestFloors > 0
        ? `最高纪录：${best.bestFloors} 层 · ${best.bestPopulation.toLocaleString()} 人口`
        : '精准对齐玻璃幕墙，冲向平流层星空';
    this.add
      .text(BASE_X, 198, recordText, {
        fontSize: '13px',
        color: best.bestFloors > 0 ? '#ffd875' : '#96b5d6',
        fontFamily: 'Inter, PingFang SC, Microsoft YaHei, sans-serif'
      })
      .setOrigin(0.5)
      .setDepth(26);

    // Start button
    const btnContainer = this.add.container(BASE_X, 650).setDepth(30);
    const btnBg = this.add.graphics();
    const drawBtn = (hovered: boolean) => {
      btnBg.clear();
      btnBg.fillStyle(0x091322, 0.48);
      btnBg.fillRoundedRect(-118, -26, 236, 58, 28);
      btnBg.fillStyle(hovered ? 0x3b86e6 : 0x266cc9, 1);
      btnBg.fillRoundedRect(-116, -29, 232, 56, 28);
      btnBg.lineStyle(1.5, 0xd8ecff, hovered ? 0.85 : 0.52);
      btnBg.strokeRoundedRect(-116, -29, 232, 56, 28);
      btnBg.fillStyle(0xffffff, 0.16);
      btnBg.fillRoundedRect(-108, -26, 216, 22, 16);
    };
    drawBtn(false);

    const btnLabel = this.add
      .text(0, -1, '开始建造', {
        fontSize: '21px',
        fontStyle: 'bold',
        color: '#ffffff',
        fontFamily: 'Inter, PingFang SC, Microsoft YaHei, sans-serif',
        letterSpacing: 3
      })
      .setOrigin(0.5);

    btnContainer.add([btnBg, btnLabel]);
    btnContainer.setSize(232, 56);
    btnContainer.setInteractive({ useHandCursor: true });

    btnContainer.on('pointerover', () => {
      drawBtn(true);
      this.tweens.add({ targets: btnContainer, scale: 1.03, duration: 120, ease: 'Sine.easeOut' });
    });
    btnContainer.on('pointerout', () => {
      drawBtn(false);
      this.tweens.add({ targets: btnContainer, scale: 1.0, duration: 120, ease: 'Sine.easeOut' });
    });
    btnContainer.on('pointerdown', () => {
      this.tweens.add({ targets: btnContainer, scale: 0.96, duration: 70, yoyo: true });
      this.startGame();
    });

    // Bottom subtle control hint
    this.add
      .text(BASE_X, 742, '点击屏幕 / 按空格键释放楼层 · 对齐中心触发连击', {
        fontSize: '12px',
        color: '#c2d8f0',
        fontFamily: 'Inter, PingFang SC, Microsoft YaHei, sans-serif'
      })
      .setOrigin(0.5)
      .setAlpha(0.86)
      .setDepth(26);

    const onKeyStart = () => this.startGame();
    this.input.keyboard?.on('keydown-SPACE', onKeyStart);
    this.input.keyboard?.on('keydown-ENTER', onKeyStart);

    this.events.once('shutdown', () => {
      this.input.keyboard?.off('keydown-SPACE', onKeyStart);
      this.input.keyboard?.off('keydown-ENTER', onKeyStart);
    });
  }

  private startGame(): void {
    if (this.isStarting) return;
    this.isStarting = true;
    soundEngine.unlock();
    soundEngine.playClick();
    this.scene.start('play');
  }

  public update(time: number): void {
    const t = time * 0.001;
    this.bg.update(0, Math.sin(t * 0.25) * 28, time);

    // Gentle sway on showcase tower
    for (let i = 0; i < this.miniBlocks.length; i++) {
      const weight = i < 2 ? 0 : (i - 1) * 0.35;
      const sway = Math.sin(t * 1.4) * 3.5 * weight;
      this.miniBlocks[i].x = BASE_X + sway;
      this.miniBlocks[i].rotation = Math.sin(t * 1.4) * 0.008 * weight;
    }

    // Mini crane swing
    const pivotX = BASE_X;
    const pivotY = 235;
    const cableLen = 96;
    const theta = 0.28 * Math.sin(t * 1.5);
    const hookX = pivotX + Math.sin(theta) * cableLen;
    const hookY = pivotY + Math.cos(theta) * cableLen;
    const blockX = hookX;
    const blockY = hookY + 18 + (BLOCK_HEIGHT * 0.78) / 2 + 12;

    this.miniHook.setPosition(hookX, hookY).setRotation(-theta * 0.25);
    this.miniCarried.setPosition(blockX, blockY).setRotation(theta * 0.1);

    this.miniCraneGraphics.clear();
    this.miniCraneGraphics.lineStyle(2, 0x202833, 0.9);
    this.miniCraneGraphics.lineBetween(pivotX, 0, hookX, hookY - 12);
    this.miniCraneGraphics.lineStyle(1.4, 0x8ea1b5, 0.85);
    this.miniCraneGraphics.lineBetween(hookX, hookY + 12, blockX - 28, blockY - 24);
    this.miniCraneGraphics.lineBetween(hookX, hookY + 12, blockX + 28, blockY - 24);
  }
}
