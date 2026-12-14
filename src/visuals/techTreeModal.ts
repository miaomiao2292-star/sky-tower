import Phaser from 'phaser';
import { soundEngine } from '../audio/soundEngine.ts';
import { BASE_X, GAME_HEIGHT, GAME_WIDTH } from '../config/constants.ts';
import {
  getTechUpgradeCost,
  readCityEconomy,
  TECH_DEFS,
  TECH_MAX_LEVEL,
  type TechDef,
  upgradeTech
} from '../data/cityEconomy.ts';
import { createCrispText, getTopSafeInset } from '../utils/ui.ts';

export interface TechTreeModalOptions {
  depth?: number;
  onUpgraded?: () => void;
  onClose?: () => void;
}

/**
 * Reusable frosted-glass Crane Tech Tree Modal shared by CityScene and MenuScene.
 * Strictly honors getTopSafeInset, createCrispText, and pointer stopPropagation.
 */
export class TechTreeModal {
  private readonly scene: Phaser.Scene;
  private readonly container: Phaser.GameObjects.Container;
  private readonly onUpgraded?: () => void;
  private readonly onClose?: () => void;
  private visible = false;

  constructor(scene: Phaser.Scene, options: TechTreeModalOptions = {}) {
    this.scene = scene;
    this.onUpgraded = options.onUpgraded;
    this.onClose = options.onClose;
    this.container = scene.add
      .container(0, 0)
      .setDepth(options.depth ?? 60)
      .setVisible(false);
  }

  public isOpen(): boolean {
    return this.visible;
  }

  public open(): void {
    if (this.visible) return;
    this.visible = true;
    this.rebuild();
    this.container.setVisible(true).setAlpha(0);
    this.scene.tweens.killTweensOf(this.container);
    this.scene.tweens.add({
      targets: this.container,
      alpha: 1,
      duration: 180,
      ease: 'Sine.easeOut'
    });
  }

  public close(): void {
    if (!this.visible) return;
    this.visible = false;
    this.scene.tweens.killTweensOf(this.container);
    this.scene.tweens.add({
      targets: this.container,
      alpha: 0,
      duration: 150,
      ease: 'Sine.easeIn',
      onComplete: () => {
        if (!this.visible) {
          this.container.setVisible(false);
          this.container.removeAll(true);
        }
      }
    });
    this.onClose?.();
  }

  private drawTechIcon(g: Phaser.GameObjects.Graphics, tech: TechDef): void {
    g.clear();
    g.fillStyle(tech.accentColor, 0.16);
    g.fillCircle(0, 0, 38);
    g.lineStyle(2.4, tech.accentColor, 0.88);
    g.strokeCircle(0, 0, 38);

    if (tech.id === 'cable_stabilizer') {
      // Twin tensioned cables + stabilizer lock bar
      g.lineStyle(3.2, tech.accentColor, 0.96);
      g.lineBetween(-14, -22, -8, 16);
      g.lineBetween(14, -22, 8, 16);
      g.fillStyle(0xffffff, 0.95);
      g.fillRoundedRect(-18, -4, 36, 10, 4);
      g.fillCircle(0, 18, 6);
    } else if (tech.id === 'laser_calibrator') {
      // Precision laser crosshair
      g.lineStyle(3, tech.accentColor, 0.96);
      g.strokeCircle(0, 0, 18);
      g.lineStyle(2.4, 0xffffff, 0.95);
      g.lineBetween(-24, 0, -10, 0);
      g.lineBetween(10, 0, 24, 0);
      g.lineBetween(0, -24, 0, -10);
      g.lineBetween(0, 10, 0, 24);
      g.fillStyle(tech.accentColor, 1);
      g.fillCircle(0, 0, 5);
    } else if (tech.id === 'commerce_bureau') {
      // Golden coin stack & rising rent bars
      g.fillStyle(tech.accentColor, 0.95);
      g.fillRoundedRect(-18, 4, 9, 14, 2);
      g.fillRoundedRect(-4.5, -6, 9, 24, 2);
      g.fillRoundedRect(9, -16, 9, 34, 2);
      g.fillStyle(0xffe478, 0.98);
      g.fillCircle(-12, -12, 8);
    } else {
      // High-altitude blueprint diamond scroll
      g.fillStyle(tech.accentColor, 0.95);
      g.beginPath();
      g.moveTo(0, -22);
      g.lineTo(20, 0);
      g.lineTo(0, 22);
      g.lineTo(-20, 0);
      g.closePath();
      g.fillPath();
      g.lineStyle(2.4, 0xffffff, 0.92);
      g.strokeRect(-9, -9, 18, 18);
    }
  }

  private rebuild(): void {
    this.container.removeAll(true);
    const economy = readCityEconomy();

    const backdrop = this.scene.add
      .rectangle(BASE_X, GAME_HEIGHT / 2, GAME_WIDTH, GAME_HEIGHT, 0x050b16, 0.8)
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
        soundEngine.playClick();
        this.close();
      }
    );

    const safeTop = Math.max(44, getTopSafeInset(GAME_HEIGHT) + 14);
    const modalW = 816;
    const modalH = Math.min(1190, GAME_HEIGHT - safeTop - 40);
    const modalX = (GAME_WIDTH - modalW) / 2;
    const modalY = safeTop;

    const hitPanel = this.scene.add
      .rectangle(BASE_X, modalY + modalH / 2, modalW, modalH, 0x000000, 0)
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

    const panel = this.scene.add.graphics();
    panel.fillStyle(0x0b1629, 0.96);
    panel.fillRoundedRect(modalX, modalY, modalW, modalH, 38);
    panel.lineStyle(3, 0x8cc8ff, 0.45);
    panel.strokeRoundedRect(modalX, modalY, modalW, modalH, 38);
    panel.fillStyle(0xffffff, 0.06);
    panel.fillRoundedRect(modalX + 12, modalY + 8, modalW - 24, 110, 28);

    const headerTitle = createCrispText(this.scene, modalX + 40, modalY + 48, '⚙ 塔吊科技树', {
      fontSize: '40px',
      fontStyle: 'bold',
      color: '#f0f8ff'
    }).setOrigin(0, 0.5);

    const walletPill = this.scene.add.graphics();
    walletPill.fillStyle(0x3a2a07, 0.9);
    walletPill.fillRoundedRect(modalX + 40, modalY + 78, 316, 38, 19);
    walletPill.lineStyle(1.8, 0xffdc66, 0.82);
    walletPill.strokeRoundedRect(modalX + 40, modalY + 78, 316, 38, 19);

    const walletText = createCrispText(
      this.scene,
      modalX + 198,
      modalY + 97,
      `城市资金：${economy.coins.toLocaleString()}`,
      {
        fontSize: '21px',
        fontStyle: 'bold',
        color: '#ffe57f'
      }
    ).setOrigin(0.5);

    // Top-right close button
    const closeCircle = this.scene.add.container(modalX + modalW - 56, modalY + 56);
    const closeBg = this.scene.add.graphics();
    closeBg.fillStyle(0xffffff, 0.12);
    closeBg.fillCircle(0, 0, 30);
    closeBg.lineStyle(2, 0xd4e8ff, 0.35);
    closeBg.strokeCircle(0, 0, 30);
    const closeX = createCrispText(this.scene, 0, -2, '×', {
      fontSize: '40px',
      fontStyle: 'bold',
      color: '#eaf4ff'
    }).setOrigin(0.5);
    closeCircle.add([closeBg, closeX]);
    closeCircle.setSize(68, 68);
    closeCircle.setInteractive({ useHandCursor: true });
    closeCircle.on(
      'pointerdown',
      (
        _p: Phaser.Input.Pointer,
        _lx: number,
        _ly: number,
        event: Phaser.Types.Input.EventData
      ) => {
        event.stopPropagation();
        soundEngine.playClick();
        this.close();
      }
    );

    const children: Phaser.GameObjects.GameObject[] = [
      backdrop,
      hitPanel,
      panel,
      headerTitle,
      walletPill,
      walletText,
      closeCircle
    ];

    // Vertical stack of 4 wide tech cards
    const padX = 32;
    const cardW = modalW - padX * 2;
    const listTop = modalY + 138;
    const bottomFooterH = 112;
    const cardGap = 18;
    const availH = modalH - 138 - bottomFooterH;
    const cardH = Math.min(204, Math.floor((availH - cardGap * 3) / 4));

    TECH_DEFS.forEach((tech, idx) => {
      const level = economy.techLevels[tech.id] ?? 0;
      const isMax = level >= TECH_MAX_LEVEL;
      const cost = getTechUpgradeCost(level);
      const canAfford = cost !== null && economy.coins >= cost;

      const cy = listTop + idx * (cardH + cardGap) + cardH / 2;
      const card = this.scene.add.container(BASE_X, cy);
      const hw = cardW / 2;
      const hh = cardH / 2;

      const bg = this.scene.add.graphics();
      bg.fillStyle(isMax ? 0x241d0a : 0x102036, 0.94);
      bg.fillRoundedRect(-hw, -hh, cardW, cardH, 26);
      bg.lineStyle(2.4, isMax ? 0xffdf66 : tech.accentColor, isMax ? 0.92 : 0.62);
      bg.strokeRoundedRect(-hw, -hh, cardW, cardH, 26);

      const iconG = this.scene.add.graphics().setPosition(-hw + 58, 0);
      this.drawTechIcon(iconG, tech);

      const textLeft = -hw + 114;
      const nameTxt = createCrispText(this.scene, textLeft, -hh + 36, tech.name, {
        fontSize: '29px',
        fontStyle: 'bold',
        color: isMax ? '#ffe87c' : '#f2f8ff'
      }).setOrigin(0, 0.5);

      // 5-dot level matrix (●●○○○)
      const dotsG = this.scene.add.graphics();
      const dotStartX = textLeft + nameTxt.width + 18;
      const dotY = -hh + 38;
      for (let d = 0; d < TECH_MAX_LEVEL; d++) {
        const filled = d < level;
        dotsG.fillStyle(filled ? tech.accentColor : 0x324763, filled ? 1 : 0.85);
        dotsG.fillCircle(dotStartX + d * 18, dotY, 6);
        if (filled) {
          dotsG.lineStyle(1.4, 0xffffff, 0.7);
          dotsG.strokeCircle(dotStartX + d * 18, dotY, 6);
        }
      }

      const lvTxt = createCrispText(
        this.scene,
        dotStartX + TECH_MAX_LEVEL * 18 + 8,
        dotY,
        isMax ? 'MAX' : `Lv.${level}`,
        {
          fontSize: '18px',
          fontStyle: 'bold',
          color: isMax ? '#ffe678' : tech.accentHex
        }
      ).setOrigin(0, 0.5);

      // Current -> Next level comparison
      const curStr = tech.formatEffect(level);
      const nextStr = isMax ? '已达最高科技等级' : `下级：${tech.formatEffect(level + 1)}`;
      const statLine = isMax ? `满级加成：${curStr}` : `当前：${curStr}  →  ${nextStr}`;

      const statTxt = createCrispText(this.scene, textLeft, 2, statLine, {
        fontSize: '19px',
        fontStyle: 'bold',
        color: isMax ? '#ffe885' : tech.accentHex,
        wordWrap: { width: cardW - 310, useAdvancedWrap: true }
      }).setOrigin(0, 0.5);

      const descTxt = createCrispText(this.scene, textLeft, hh - 34, tech.desc, {
        fontSize: '17px',
        color: '#a8c4e3',
        wordWrap: { width: cardW - 310, useAdvancedWrap: true }
      }).setOrigin(0, 0.5);

      // Right Upgrade CTA Button or MAX gold pill
      const btnW = 166;
      const btnH = 74;
      const btnX = hw - btnW / 2 - 20;
      const upgBtn = this.scene.add.container(btnX, 0);
      const upgBg = this.scene.add.graphics();

      if (isMax) {
        upgBg.fillStyle(0x523b08, 0.94);
        upgBg.fillRoundedRect(-btnW / 2, -btnH / 2, btnW, btnH, 24);
        upgBg.lineStyle(2.4, 0xffe478, 0.95);
        upgBg.strokeRoundedRect(-btnW / 2, -btnH / 2, btnW, btnH, 24);
        const maxLbl = createCrispText(this.scene, 0, 0, '★ MAX', {
          fontSize: '26px',
          fontStyle: 'bold',
          color: '#ffe87c'
        }).setOrigin(0.5);
        upgBtn.add([upgBg, maxLbl]);
      } else {
        upgBg.fillStyle(canAfford ? 0x1e6dd4 : 0x1d2838, 0.96);
        upgBg.fillRoundedRect(-btnW / 2, -btnH / 2, btnW, btnH, 24);
        upgBg.lineStyle(2.2, canAfford ? 0xa6dcff : 0x4b607a, canAfford ? 0.9 : 0.5);
        upgBg.strokeRoundedRect(-btnW / 2, -btnH / 2, btnW, btnH, 24);

        const topAction = createCrispText(this.scene, 0, -14, canAfford ? '立即升级' : '资金不足', {
          fontSize: '21px',
          fontStyle: 'bold',
          color: canAfford ? '#ffffff' : '#7f94ad'
        }).setOrigin(0.5);
        const costLbl = createCrispText(this.scene, 0, 16, `¥ ${cost!.toLocaleString()}`, {
          fontSize: '20px',
          fontStyle: 'bold',
          color: canAfford ? '#ffe678' : '#7a8ea6'
        }).setOrigin(0.5);
        upgBtn.add([upgBg, topAction, costLbl]);

        if (canAfford) {
          upgBtn.setSize(btnW, btnH);
          upgBtn.setInteractive({ useHandCursor: true });
          upgBtn.on(
            'pointerdown',
            (
              _p: Phaser.Input.Pointer,
              _lx: number,
              _ly: number,
              event: Phaser.Types.Input.EventData
            ) => {
              event.stopPropagation();
              soundEngine.unlock();
              const res = upgradeTech(tech.id);
              if (res.ok) {
                soundEngine.playTechUpgrade();
                this.onUpgraded?.();
                this.rebuild();
              }
            }
          );
        }
      }

      card.add([bg, iconG, nameTxt, dotsG, lvTxt, statTxt, descTxt, upgBtn]);
      children.push(card);
    });

    // Bottom close button
    const closeBtnW = 280;
    const closeBtnH = 70;
    const closeBtn = this.scene.add.container(BASE_X, modalY + modalH - 54);
    const closeBtnBg = this.scene.add.graphics();
    closeBtnBg.fillStyle(0x1f5ca8, 0.96);
    closeBtnBg.fillRoundedRect(-closeBtnW / 2, -closeBtnH / 2, closeBtnW, closeBtnH, 24);
    closeBtnBg.lineStyle(2.4, 0xa8d5ff, 0.72);
    closeBtnBg.strokeRoundedRect(-closeBtnW / 2, -closeBtnH / 2, closeBtnW, closeBtnH, 24);
    const closeBtnLabel = createCrispText(this.scene, 0, 0, '关闭', {
      fontSize: '28px',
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
        _p: Phaser.Input.Pointer,
        _lx: number,
        _ly: number,
        event: Phaser.Types.Input.EventData
      ) => {
        event.stopPropagation();
        soundEngine.playClick();
        this.close();
      }
    );
    children.push(closeBtn);

    this.container.add(children);
  }
}
