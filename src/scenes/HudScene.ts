import Phaser from 'phaser';
import { soundEngine } from '../audio/soundEngine.ts';
import { BASE_X, GAME_HEIGHT, GAME_WIDTH, MAX_LIVES } from '../config/constants.ts';
import { createCrispText } from '../utils/ui.ts';

interface HudUpdatePayload {
  floors: number;
  population: number;
  lives: number;
  combo: number;
}

interface HudFeedbackPayload {
  kind: 'perfect' | 'normal' | 'close_call' | 'miss';
  combo: number;
  residentsDelta: number;
  isFever?: boolean;
  screenX?: number;
  screenY?: number;
}

interface HudBannerPayload {
  kind: 'milestone' | 'record';
  title: string;
  subtitle: string;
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

  // FEVER mode aura & badge
  private feverAuraGraphics!: Phaser.GameObjects.Graphics;
  private feverBadge!: Phaser.GameObjects.Container;
  private feverBadgeTween: Phaser.Tweens.Tween | null = null;
  private feverActive = false;
  private feverAlpha = 0;

  // Slide-in milestone / record banner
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
    this.edgeGlowTween = null;
    this.feverBadgeTween = null;
    this.feverActive = false;
    this.feverAlpha = 0;
    this.bannerQueue = [];
    this.bannerShowing = false;
    this.feedbackTween = null;
    this.gameOverVisible = false;
    this.currentLives = MAX_LIVES;
  }

  public create(): void {
    this.feverAuraGraphics = this.add.graphics().setDepth(4);
    this.edgeGlowGraphics = this.add.graphics().setDepth(5);
    this.createTopBar();
    this.createFeverBadge();
    this.createSlideBanner();
    this.createFeedbackBanner();
    this.createGameOverModal();

    const onReset = (payload: HudUpdatePayload) => {
      this.hideGameOver();
      this.setFeverActive(false);
      this.bannerQueue = [];
      this.bannerShowing = false;
      this.tweens.killTweensOf(this.bannerContainer);
      this.bannerContainer.setPosition(BASE_X, -110).setAlpha(0);
      this.applyHudValues(payload, false);
    };
    const onUpdate = (payload: HudUpdatePayload) => {
      this.applyHudValues(payload, true);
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
    const onBanner = (payload: HudBannerPayload) => {
      this.enqueueBanner(payload);
    };
    const onGameOver = (payload: GameOverPayload) => {
      this.setFeverActive(false);
      this.showGameOver(payload);
    };

    this.events.on('hud:reset', onReset);
    this.events.on('hud:update', onUpdate);
    this.events.on('hud:feedback', onFeedback);
    this.events.on('hud:fever', onFever);
    this.events.on('hud:banner', onBanner);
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
      this.events.off('hud:fever', onFever);
      this.events.off('hud:banner', onBanner);
      this.events.off('hud:gameover', onGameOver);
      this.input.keyboard?.off('keydown-SPACE', onSpaceRestart);
      this.input.keyboard?.off('keydown-ENTER', onSpaceRestart);
    });
  }

  private createTopBar(): void {
    const barX = 28;
    const barY = 26;
    const barW = GAME_WIDTH - 56; // 844
    const barH = 104;
    const centerY = barY + barH / 2; // 78

    const glassBar = this.add.graphics().setDepth(10);
    glassBar.fillStyle(0x0a1426, 0.62);
    glassBar.fillRoundedRect(barX, barY, barW, barH, 30);
    glassBar.lineStyle(2.5, 0xd8ebff, 0.32);
    glassBar.strokeRoundedRect(barX, barY, barW, barH, 30);
    glassBar.fillStyle(0xffffff, 0.08);
    glassBar.fillRoundedRect(barX + 8, barY + 4, barW - 16, 36, 22);

    // Vertical dividers
    glassBar.lineStyle(2, 0xffffff, 0.14);
    glassBar.lineBetween(248, barY + 22, 248, barY + barH - 22);
    glassBar.lineBetween(508, barY + 22, 508, barY + barH - 22);

    // Floor readout
    createCrispText(this, 60, barY + 18, '楼层', {
      fontSize: '22px',
      color: '#9dbbe0'
    }).setDepth(11);

    this.floorText = createCrispText(this, 60, barY + 46, '0F', {
      fontSize: '40px',
      fontStyle: 'bold',
      color: '#ffffff'
    }).setDepth(11);

    // Population readout
    createCrispText(this, 278, barY + 18, '入驻人口', {
      fontSize: '22px',
      color: '#9dbbe0'
    }).setDepth(11);

    this.popText = createCrispText(this, 278, barY + 46, '0', {
      fontSize: '40px',
      fontStyle: 'bold',
      color: '#ffd875'
    }).setDepth(11);

    // 3 Vector Hearts strictly centered vertically inside bar
    for (let i = 0; i < MAX_LIVES; i++) {
      const hg = this.add
        .graphics()
        .setPosition(562 + i * 62, centerY)
        .setDepth(11);
      this.drawHeart(hg, true);
      this.heartGraphics.push(hg);
    }

    // Pure Vector Speaker Mute Toggle centered symmetrically at right edge
    const muteCenterX = barX + barW - 56; // 816
    const muteBtn = this.add.container(muteCenterX, centerY).setDepth(14);

    const muteBg = this.add.graphics();
    muteBg.fillStyle(0xffffff, 0.12);
    muteBg.fillCircle(0, 0, 34);
    muteBg.lineStyle(2, 0xd8ebff, 0.28);
    muteBg.strokeCircle(0, 0, 34);

    this.muteIcon = this.add.graphics();
    this.drawSpeakerIcon(this.muteIcon, soundEngine.isMuted());

    muteBtn.add([muteBg, this.muteIcon]);
    muteBtn.setSize(76, 76);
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
  }

  private createFeverBadge(): void {
    this.feverBadge = this.add.container(BASE_X, 162).setDepth(15).setAlpha(0).setScale(0.75);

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

    const isRecord = next.kind === 'record';
    const w = 520;
    const h = 88;
    this.bannerBg.clear();
    this.bannerBg.fillStyle(isRecord ? 0x2c1b04 : 0x0b1c36, 0.88);
    this.bannerBg.fillRoundedRect(-w / 2, -h / 2, w, h, 26);
    this.bannerBg.lineStyle(2.5, isRecord ? 0xffe066 : 0x7fd0ff, 0.82);
    this.bannerBg.strokeRoundedRect(-w / 2, -h / 2, w, h, 26);
    this.bannerBg.fillStyle(0xffffff, 0.08);
    this.bannerBg.fillRoundedRect(-w / 2 + 8, -h / 2 + 4, w - 16, 28, 18);

    this.bannerTitle.setText(next.title).setColor(isRecord ? '#ffe678' : '#f2f8ff');
    this.bannerSub.setText(next.subtitle).setColor(isRecord ? '#fff2bd' : '#9ad4ff');

    const targetY = this.feverActive ? 238 : 182;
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
          delay: 2050,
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
    if (payload.kind === 'normal') return;

    if (this.feedbackTween) {
      this.feedbackTween.stop();
      this.feedbackTween = null;
    }

    const posX = Phaser.Math.Clamp(payload.screenX ?? BASE_X, 210, GAME_WIDTH - 210);
    const posY = Phaser.Math.Clamp(payload.screenY ?? 880, 640, 1080);

    if (payload.kind === 'perfect') {
      const prefix = payload.isFever ? 'FEVER ×2 · ' : '';
      const label = payload.combo > 1 ? `${prefix}PERFECT x${payload.combo}!` : `${prefix}PERFECT!`;
      this.feedbackTitle
        .setText(label)
        .setFontSize(payload.isFever ? 54 : payload.combo > 1 ? 62 : 54)
        .setColor(payload.isFever ? '#ffeb78' : '#ffe270');
      this.feedbackSub
        .setText(payload.isFever ? '流金狂热 · 人口翻倍入驻' : '完美对齐 · 楼体稳固')
        .setColor('#e6f5ff');
    } else if (payload.kind === 'close_call') {
      this.feedbackTitle.setText('惊险稳住!').setFontSize(54).setColor('#ff7b3b');
      this.feedbackSub.setText('差一点就掉下去了!').setColor('#ffe0c2');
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
    backdrop.fillStyle(0x050b16, 0.7);
    backdrop.fillRect(0, 0, GAME_WIDTH, GAME_HEIGHT);

    const cardX = 72;
    const cardY = 328;
    const cardW = GAME_WIDTH - 144; // 756
    const cardH = 936;

    const card = this.add.graphics();
    card.fillStyle(0x0d1a2e, 0.92);
    card.fillRoundedRect(cardX, cardY, cardW, cardH, 48);
    card.lineStyle(3, 0xcbe3ff, 0.36);
    card.strokeRoundedRect(cardX, cardY, cardW, cardH, 48);
    card.fillStyle(0xffffff, 0.06);
    card.fillRoundedRect(cardX + 12, cardY + 12, cardW - 24, 172, 36);

    const title = createCrispText(this, BASE_X, cardY + 92, '建造竣工结算', {
      fontSize: '52px',
      fontStyle: 'bold',
      color: '#ffffff'
    }).setOrigin(0.5);

    this.goRankText = createCrispText(this, BASE_X, cardY + 160, '', {
      fontSize: '28px',
      color: '#8ec4ff'
    }).setOrigin(0.5);

    const drawStatBox = (y: number) => {
      card.fillStyle(0x142640, 0.85);
      card.fillRoundedRect(cardX + 48, y, cardW - 96, 108, 28);
      card.lineStyle(2, 0x99c4f2, 0.16);
      card.strokeRoundedRect(cardX + 48, y, cardW - 96, 108, 28);
    };
    drawStatBox(cardY + 228);
    drawStatBox(cardY + 356);
    drawStatBox(cardY + 484);

    const labelStyle: Phaser.Types.GameObjects.Text.TextStyle = {
      fontSize: '30px',
      color: '#a8c3e0'
    };
    const valStyle: Phaser.Types.GameObjects.Text.TextStyle = {
      fontSize: '42px',
      fontStyle: 'bold',
      color: '#ffffff'
    };

    const lblHeight = createCrispText(this, cardX + 88, cardY + 282, '最终高度', labelStyle).setOrigin(
      0,
      0.5
    );
    this.goHeightText = createCrispText(
      this,
      cardX + cardW - 88,
      cardY + 282,
      '0 层',
      valStyle
    ).setOrigin(1, 0.5);

    const lblPop = createCrispText(this, cardX + 88, cardY + 410, '入驻总人口', labelStyle).setOrigin(
      0,
      0.5
    );
    this.goPopText = createCrispText(this, cardX + cardW - 88, cardY + 410, '0', {
      ...valStyle,
      color: '#ffd875'
    }).setOrigin(1, 0.5);

    const lblCombo = createCrispText(this, cardX + 88, cardY + 538, '最高连击', labelStyle).setOrigin(
      0,
      0.5
    );
    this.goComboText = createCrispText(this, cardX + cardW - 88, cardY + 538, 'x0', {
      ...valStyle,
      color: '#7ee6b8'
    }).setOrigin(1, 0.5);

    this.goRecordText = createCrispText(this, BASE_X, cardY + 636, '', {
      fontSize: '26px',
      color: '#ffd875'
    }).setOrigin(0.5);

    const retryBtn = this.add.container(BASE_X, cardY + 744);
    const retryBg = this.add.graphics();
    retryBg.fillStyle(0x2771d4, 1);
    retryBg.fillRoundedRect(-260, -50, 520, 100, 50);
    retryBg.lineStyle(3, 0xd8ecff, 0.6);
    retryBg.strokeRoundedRect(-260, -50, 520, 100, 50);
    const retryLbl = createCrispText(this, 0, 0, '一键重来', {
      fontSize: '38px',
      fontStyle: 'bold',
      color: '#ffffff',
      letterSpacing: 4
    }).setOrigin(0.5);
    retryBtn.add([retryBg, retryLbl]);
    retryBtn.setSize(520, 100);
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
        this.triggerRestart();
      }
    );

    const menuBtn = this.add.container(BASE_X, cardY + 864);
    const menuLbl = createCrispText(this, 0, 0, '返回首页', {
      fontSize: '28px',
      color: '#9dbbe0'
    }).setOrigin(0.5);
    menuBtn.add(menuLbl);
    menuBtn.setSize(240, 64);
    menuBtn.setInteractive({ useHandCursor: true });
    menuBtn.on(
      'pointerdown',
      (
        _pointer: Phaser.Input.Pointer,
        _lx: number,
        _ly: number,
        event: Phaser.Types.Input.EventData
      ) => {
        event.stopPropagation();
        this.registry.set('uiPointerConsumedAt', performance.now());
        soundEngine.playClick();
        this.hideGameOver();
        this.events.emit('play:menu');
      }
    );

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

  public update(time: number, delta: number): void {
    const dt = delta / 1000;
    const targetAlpha = this.feverActive ? 1 : 0;
    this.feverAlpha += (targetAlpha - this.feverAlpha) * Math.min(1, dt * 8);

    this.feverAuraGraphics.clear();
    if (this.feverAlpha > 0.01) {
      const t = time * 0.001;
      const pulse = 0.72 + 0.28 * Math.sin(t * 5.2);
      const a = 0.34 * this.feverAlpha * pulse;
      const borderW = 34;

      // Flowing golden border glow along all 4 screen edges
      this.feverAuraGraphics.fillGradientStyle(0xffe178, 0xffe178, 0xffb830, 0xffb830, a, 0, a, 0);
      this.feverAuraGraphics.fillRect(0, 0, borderW, GAME_HEIGHT);

      this.feverAuraGraphics.fillGradientStyle(0xffe178, 0xffe178, 0xffb830, 0xffb830, 0, a, 0, a);
      this.feverAuraGraphics.fillRect(GAME_WIDTH - borderW, 0, borderW, GAME_HEIGHT);

      this.feverAuraGraphics.fillGradientStyle(0xffe178, 0xffe178, 0xffb830, 0xffb830, a * 0.85, a * 0.85, 0, 0);
      this.feverAuraGraphics.fillRect(0, 0, GAME_WIDTH, 26);

      this.feverAuraGraphics.fillGradientStyle(0xffe178, 0xffe178, 0xffb830, 0xffb830, 0, 0, a * 0.85, a * 0.85);
      this.feverAuraGraphics.fillRect(0, GAME_HEIGHT - 26, GAME_WIDTH, 26);

      // Subtle rising golden speed lines along outer edges
      for (let i = 0; i < 8; i++) {
        const isLeft = i % 2 === 0;
        const laneX = isLeft ? 16 + (i * 17) % 58 : GAME_WIDTH - 16 - ((i * 17) % 58);
        const speed = 520 + (i % 3) * 180;
        const lineY =
          GAME_HEIGHT - (((t * speed + i * 230) % (GAME_HEIGHT + 240)) - 120);
        const len = 70 + (i % 3) * 35;
        this.feverAuraGraphics.lineStyle(2.5, 0xfff0a8, 0.36 * this.feverAlpha);
        this.feverAuraGraphics.lineBetween(laneX, lineY, laneX, lineY + len);
      }
    }
  }
}
