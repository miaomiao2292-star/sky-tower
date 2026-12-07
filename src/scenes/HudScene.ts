import Phaser from 'phaser';
import { soundEngine } from '../audio/soundEngine.ts';
import { BASE_X, GAME_HEIGHT, GAME_WIDTH, MAX_LIVES } from '../config/constants.ts';

interface HudUpdatePayload {
  floors: number;
  population: number;
  lives: number;
  combo: number;
}

interface HudFeedbackPayload {
  kind: 'perfect' | 'normal' | 'miss';
  combo: number;
  residentsDelta: number;
}

interface GameOverPayload {
  floorsBuilt: number;
  population: number;
  maxCombo: number;
  bestFloors: number;
  bestPopulation: number;
  isNewBest: boolean;
}

function getArchitectTitle(floors: number): string {
  if (floors >= 60) return '星际天际线传奇';
  if (floors >= 40) return '云端摩天宗师';
  if (floors >= 25) return '都市地标建筑师';
  if (floors >= 12) return '新锐超高层设计师';
  if (floors >= 5) return '城市建设者';
  return '见习塔吊工程师';
}

export default class HudScene extends Phaser.Scene {
  private floorText!: Phaser.GameObjects.Text;
  private popText!: Phaser.GameObjects.Text;
  private muteText!: Phaser.GameObjects.Text;
  private heartGraphics: Phaser.GameObjects.Graphics[] = [];

  private feedbackContainer!: Phaser.GameObjects.Container;
  private feedbackTitle!: Phaser.GameObjects.Text;
  private feedbackSub!: Phaser.GameObjects.Text;
  private feedbackTween: Phaser.Tweens.Tween | null = null;

  private gameOverContainer!: Phaser.GameObjects.Container;
  private goRankText!: Phaser.GameObjects.Text;
  private goHeightText!: Phaser.GameObjects.Text;
  private goPopText!: Phaser.GameObjects.Text;
  private goComboText!: Phaser.GameObjects.Text;
  private goRecordText!: Phaser.GameObjects.Text;
  private gameOverVisible = false;
  private gameOverShownAt = 0;

  private currentLives = MAX_LIVES;

  constructor() {
    super('hud');
  }

  public init(): void {
    this.heartGraphics = [];
    this.feedbackTween = null;
    this.gameOverVisible = false;
    this.currentLives = MAX_LIVES;
  }

  public create(): void {
    this.createTopBar();
    this.createFeedbackBanner();
    this.createGameOverModal();

    const onReset = (payload: HudUpdatePayload) => {
      this.hideGameOver();
      this.applyHudValues(payload, false);
    };
    const onUpdate = (payload: HudUpdatePayload) => {
      this.applyHudValues(payload, true);
    };
    const onFeedback = (payload: HudFeedbackPayload) => {
      this.showFloatingFeedback(payload);
    };
    const onGameOver = (payload: GameOverPayload) => {
      this.showGameOver(payload);
    };

    this.events.on('hud:reset', onReset);
    this.events.on('hud:update', onUpdate);
    this.events.on('hud:feedback', onFeedback);
    this.events.on('hud:gameover', onGameOver);

    const onSpaceRestart = () => {
      if (!this.gameOverVisible) return;
      if (this.time.now - this.gameOverShownAt < 400) return;
      this.triggerRestart();
    };
    this.input.keyboard?.on('keydown-SPACE', onSpaceRestart);
    this.input.keyboard?.on('keydown-ENTER', onSpaceRestart);

    this.events.once('shutdown', () => {
      this.events.off('hud:reset', onReset);
      this.events.off('hud:update', onUpdate);
      this.events.off('hud:feedback', onFeedback);
      this.events.off('hud:gameover', onGameOver);
      this.input.keyboard?.off('keydown-SPACE', onSpaceRestart);
      this.input.keyboard?.off('keydown-ENTER', onSpaceRestart);
    });
  }

  private createTopBar(): void {
    const barX = 14;
    const barY = 14;
    const barW = GAME_WIDTH - 28; // 422
    const barH = 54;

    const glassBar = this.add.graphics().setDepth(10);
    glassBar.fillStyle(0x0a1426, 0.58);
    glassBar.fillRoundedRect(barX, barY, barW, barH, 16);
    glassBar.lineStyle(1.2, 0xd8ebff, 0.3);
    glassBar.strokeRoundedRect(barX, barY, barW, barH, 16);
    glassBar.fillStyle(0xffffff, 0.08);
    glassBar.fillRoundedRect(barX + 4, barY + 2, barW - 8, 18, 12);

    // Subtle vertical dividers
    glassBar.lineStyle(1, 0xffffff, 0.12);
    glassBar.lineBetween(132, barY + 12, 132, barY + barH - 12);
    glassBar.lineBetween(258, barY + 12, 258, barY + barH - 12);

    // Floor readout
    this.add
      .text(30, barY + 10, '楼层', {
        fontSize: '11px',
        color: '#9dbbe0',
        fontFamily: 'Inter, PingFang SC, Microsoft YaHei, sans-serif'
      })
      .setDepth(11);

    this.floorText = this.add
      .text(30, barY + 24, '0F', {
        fontSize: '20px',
        fontStyle: 'bold',
        color: '#ffffff',
        fontFamily: 'Inter, PingFang SC, Microsoft YaHei, sans-serif'
      })
      .setDepth(11);

    // Population readout
    this.add
      .text(148, barY + 10, '入驻人口', {
        fontSize: '11px',
        color: '#9dbbe0',
        fontFamily: 'Inter, PingFang SC, Microsoft YaHei, sans-serif'
      })
      .setDepth(11);

    this.popText = this.add
      .text(148, barY + 24, '0', {
        fontSize: '20px',
        fontStyle: 'bold',
        color: '#ffd875',
        fontFamily: 'Inter, PingFang SC, Microsoft YaHei, sans-serif'
      })
      .setDepth(11);

    // 3 Vector Hearts
    for (let i = 0; i < MAX_LIVES; i++) {
      const hg = this.add.graphics().setPosition(282 + i * 30, barY + 28).setDepth(11);
      this.drawHeart(hg, true);
      this.heartGraphics.push(hg);
    }

    // Mute toggle hit zone
    const muteBtn = this.add.container(404, barY + 27).setDepth(12);
    const muteBg = this.add.graphics();
    muteBg.fillStyle(0xffffff, 0.1);
    muteBg.fillCircle(0, 0, 17);
    this.muteText = this.add
      .text(0, 0, soundEngine.isMuted() ? '🔇' : '🔊', {
        fontSize: '16px'
      })
      .setOrigin(0.5);
    muteBtn.add([muteBg, this.muteText]);
    muteBtn.setSize(38, 38);
    muteBtn.setInteractive({ useHandCursor: true });

    muteBtn.on('pointerdown', () => {
      soundEngine.unlock();
      const muted = soundEngine.toggleMute();
      this.muteText.setText(muted ? '🔇' : '🔊');
      this.tweens.add({ targets: muteBtn, scale: 0.88, duration: 70, yoyo: true });
      if (!muted) soundEngine.playClick();
    });
  }

  private drawHeart(g: Phaser.GameObjects.Graphics, alive: boolean): void {
    g.clear();
    const fill = alive ? 0xff5a6e : 0x3b485c;
    const stroke = alive ? 0xffb3be : 0x5c6a80;
    const alpha = alive ? 1 : 0.45;

    g.fillStyle(fill, alpha);
    g.lineStyle(1.4, stroke, alpha);
    g.beginPath();
    g.moveTo(0, 7);
    g.lineTo(-9, -2);
    g.arc(-4.5, -5.5, 5.2, Math.PI, 0, false);
    g.arc(4.5, -5.5, 5.2, Math.PI, 0, false);
    g.lineTo(0, 7);
    g.closePath();
    g.fillPath();
    g.strokePath();
  }

  private createFeedbackBanner(): void {
    this.feedbackContainer = this.add.container(BASE_X, 132).setDepth(20).setAlpha(0);

    this.feedbackTitle = this.add
      .text(0, 0, '', {
        fontSize: '26px',
        fontStyle: 'bold',
        color: '#ffe074',
        fontFamily: 'Inter, PingFang SC, Microsoft YaHei, sans-serif'
      })
      .setOrigin(0.5)
      .setShadow(0, 3, 'rgba(0, 0, 0, 0.55)', 6);

    this.feedbackSub = this.add
      .text(0, 26, '', {
        fontSize: '14px',
        fontStyle: 'bold',
        color: '#ffffff',
        fontFamily: 'Inter, PingFang SC, Microsoft YaHei, sans-serif'
      })
      .setOrigin(0.5)
      .setShadow(0, 2, 'rgba(0, 0, 0, 0.5)', 4);

    this.feedbackContainer.add([this.feedbackTitle, this.feedbackSub]);
  }

  private showFloatingFeedback(payload: HudFeedbackPayload): void {
    if (this.feedbackTween) {
      this.feedbackTween.stop();
      this.feedbackTween = null;
    }

    if (payload.kind === 'perfect') {
      const label = payload.combo > 1 ? `PERFECT x${payload.combo}!` : 'PERFECT!';
      this.feedbackTitle.setText(label).setFontSize(payload.combo > 1 ? 30 : 27).setColor('#ffe270');
      this.feedbackSub.setText(`+${payload.residentsDelta} 人口 · 建筑稳定提升`).setColor('#e6f5ff');
    } else if (payload.kind === 'normal') {
      this.feedbackTitle.setText(`+${payload.residentsDelta} 人口`).setFontSize(22).setColor('#d8ecff');
      this.feedbackSub.setText('楼体略微偏移').setColor('#b2c8df');
    } else {
      this.feedbackTitle.setText('失误! -1 ♥').setFontSize(25).setColor('#ff7080');
      this.feedbackSub.setText('注意观察楼顶晃动节奏').setColor('#ffd4d9');
    }

    this.feedbackContainer.setPosition(BASE_X, 146).setScale(0.75).setAlpha(1);
    this.tweens.add({
      targets: this.feedbackContainer,
      scale: 1.0,
      duration: 180,
      ease: 'Back.easeOut'
    });

    this.feedbackTween = this.tweens.add({
      targets: this.feedbackContainer,
      y: 112,
      alpha: 0,
      delay: 420,
      duration: 520,
      ease: 'Cubic.easeOut'
    });
  }

  private applyHudValues(payload: HudUpdatePayload, animate: boolean): void {
    this.floorText.setText(`${payload.floors}F`);
    this.popText.setText(payload.population.toLocaleString());

    if (animate) {
      this.tweens.killTweensOf(this.floorText);
      this.floorText.setScale(1.16);
      this.tweens.add({ targets: this.floorText, scale: 1, duration: 180, ease: 'Back.easeOut' });
    }

    for (let i = 0; i < MAX_LIVES; i++) {
      const alive = i < payload.lives;
      this.drawHeart(this.heartGraphics[i], alive);
      if (animate && !alive && i < this.currentLives) {
        const hg = this.heartGraphics[i];
        hg.setScale(1.35);
        this.tweens.add({ targets: hg, scale: 1, duration: 240, ease: 'Cubic.easeOut' });
      }
    }
    this.currentLives = payload.lives;
  }

  private createGameOverModal(): void {
    this.gameOverContainer = this.add.container(0, 0).setDepth(40).setVisible(false);

    const backdrop = this.add.graphics();
    backdrop.fillStyle(0x050b16, 0.68);
    backdrop.fillRect(0, 0, GAME_WIDTH, GAME_HEIGHT);

    const cardX = 36;
    const cardY = 164;
    const cardW = GAME_WIDTH - 72; // 378
    const cardH = 468;

    const card = this.add.graphics();
    card.fillStyle(0x0d1a2e, 0.9);
    card.fillRoundedRect(cardX, cardY, cardW, cardH, 24);
    card.lineStyle(1.5, 0xcbe3ff, 0.35);
    card.strokeRoundedRect(cardX, cardY, cardW, cardH, 24);
    card.fillStyle(0xffffff, 0.06);
    card.fillRoundedRect(cardX + 6, cardY + 6, cardW - 12, 86, 18);

    const title = this.add
      .text(BASE_X, cardY + 46, '建造竣工结算', {
        fontSize: '26px',
        fontStyle: 'bold',
        color: '#ffffff',
        fontFamily: 'Inter, PingFang SC, Microsoft YaHei, sans-serif'
      })
      .setOrigin(0.5);

    this.goRankText = this.add
      .text(BASE_X, cardY + 80, '', {
        fontSize: '14px',
        color: '#8ec4ff',
        fontFamily: 'Inter, PingFang SC, Microsoft YaHei, sans-serif'
      })
      .setOrigin(0.5);

    // 3 Stat Rows
    const drawStatBox = (y: number) => {
      card.fillStyle(0x142640, 0.85);
      card.fillRoundedRect(cardX + 24, y, cardW - 48, 54, 14);
      card.lineStyle(1, 0x99c4f2, 0.16);
      card.strokeRoundedRect(cardX + 24, y, cardW - 48, 54, 14);
    };
    drawStatBox(cardY + 114);
    drawStatBox(cardY + 178);
    drawStatBox(cardY + 242);

    const labelStyle = {
      fontSize: '15px',
      color: '#a8c3e0',
      fontFamily: 'Inter, PingFang SC, Microsoft YaHei, sans-serif'
    };
    const valStyle = {
      fontSize: '21px',
      fontStyle: 'bold',
      color: '#ffffff',
      fontFamily: 'Inter, PingFang SC, Microsoft YaHei, sans-serif'
    };

    const lblHeight = this.add.text(cardX + 44, cardY + 131, '最终高度', labelStyle);
    this.goHeightText = this.add.text(cardX + cardW - 44, cardY + 141, '0 层', valStyle).setOrigin(1, 0.5);

    const lblPop = this.add.text(cardX + 44, cardY + 195, '入驻总人口', labelStyle);
    this.goPopText = this.add
      .text(cardX + cardW - 44, cardY + 205, '0', { ...valStyle, color: '#ffd875' })
      .setOrigin(1, 0.5);

    const lblCombo = this.add.text(cardX + 44, cardY + 259, '最高连击', labelStyle);
    this.goComboText = this.add
      .text(cardX + cardW - 44, cardY + 269, 'x0', { ...valStyle, color: '#7ee6b8' })
      .setOrigin(1, 0.5);

    this.goRecordText = this.add
      .text(BASE_X, cardY + 318, '', {
        fontSize: '13px',
        color: '#ffd875',
        fontFamily: 'Inter, PingFang SC, Microsoft YaHei, sans-serif'
      })
      .setOrigin(0.5);

    // Primary button: 一键重来
    const retryBtn = this.add.container(BASE_X, cardY + 372);
    const retryBg = this.add.graphics();
    retryBg.fillStyle(0x2771d4, 1);
    retryBg.fillRoundedRect(-130, -25, 260, 50, 25);
    retryBg.lineStyle(1.5, 0xd8ecff, 0.6);
    retryBg.strokeRoundedRect(-130, -25, 260, 50, 25);
    const retryLbl = this.add
      .text(0, 0, '一键重来', {
        fontSize: '19px',
        fontStyle: 'bold',
        color: '#ffffff',
        fontFamily: 'Inter, PingFang SC, Microsoft YaHei, sans-serif',
        letterSpacing: 2
      })
      .setOrigin(0.5);
    retryBtn.add([retryBg, retryLbl]);
    retryBtn.setSize(260, 50);
    retryBtn.setInteractive({ useHandCursor: true });
    retryBtn.on('pointerdown', () => {
      this.tweens.add({ targets: retryBtn, scale: 0.95, duration: 60, yoyo: true });
      this.triggerRestart();
    });

    // Secondary button: 返回首页
    const menuBtn = this.add.container(BASE_X, cardY + 432);
    const menuLbl = this.add
      .text(0, 0, '返回首页', {
        fontSize: '14px',
        color: '#9dbbe0',
        fontFamily: 'Inter, PingFang SC, Microsoft YaHei, sans-serif'
      })
      .setOrigin(0.5);
    menuBtn.add(menuLbl);
    menuBtn.setSize(120, 32);
    menuBtn.setInteractive({ useHandCursor: true });
    menuBtn.on('pointerdown', () => {
      soundEngine.playClick();
      this.hideGameOver();
      this.events.emit('play:menu');
    });

    this.gameOverContainer.add([
      backdrop,
      card,
      title,
      this.goRankText,
      lblHeight,
      this.goHeightText,
      lblPop,
      this.goPopText,
      lblCombo,
      this.goComboText,
      this.goRecordText,
      retryBtn,
      menuBtn
    ]);
  }

  private triggerRestart(): void {
    soundEngine.unlock();
    soundEngine.playClick();
    this.hideGameOver();
    this.events.emit('play:restart');
  }

  private hideGameOver(): void {
    this.gameOverVisible = false;
    this.gameOverContainer.setVisible(false);
  }

  private showGameOver(payload: GameOverPayload): void {
    this.gameOverVisible = true;
    this.gameOverShownAt = this.time.now;

    this.goRankText.setText(getArchitectTitle(payload.floorsBuilt));
    this.goHeightText.setText(`${payload.floorsBuilt} 层 (${payload.floorsBuilt * 4}m)`);
    this.goPopText.setText(payload.population.toLocaleString());
    this.goComboText.setText(`x${payload.maxCombo}`);
    this.goRecordText.setText(
      payload.isNewBest
        ? '★ 创造全新城市纪录！'
        : `历史最佳：${payload.bestFloors} 层 · ${payload.bestPopulation.toLocaleString()} 人口`
    );

    this.gameOverContainer.setVisible(true).setAlpha(0);
    this.tweens.add({
      targets: this.gameOverContainer,
      alpha: 1,
      duration: 240,
      ease: 'Sine.easeOut'
    });
  }
}
