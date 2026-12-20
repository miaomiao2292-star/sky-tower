import Phaser from 'phaser';
import { soundEngine } from '../audio/soundEngine.ts';
import { BASE_X, GAME_HEIGHT, GAME_WIDTH } from '../config/constants.ts';
import {
  getTechUpgradeCost,
  readCityEconomy,
  TECH_DEFS,
  TECH_MAX_LEVEL,
  type TechDef,
  type TechId,
  upgradeTech
} from '../data/cityEconomy.ts';
import { createCrispText, getTopSafeInset } from '../utils/ui.ts';

export interface TechTreeModalOptions {
  depth?: number;
  onUpgraded?: (id: TechId, newLevel: number) => void;
  onClose?: () => void;
}

/**
 * Reusable frosted-glass Engineering Tech Tree Modal shared by MenuScene, CityScene, and HudScene.
 * Strictly honors getTopSafeInset, createCrispText, and pointer stopPropagation.
 */
export class TechTreeModal {
  private readonly scene: Phaser.Scene;
  private readonly container: Phaser.GameObjects.Container;
  private readonly onUpgraded?: (id: TechId, newLevel: number) => void;
  private readonly onClose?: () => void;
  private visible = false;
  private lastUpgradedId: TechId | null = null;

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
    this.lastUpgradedId = null;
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
    this.lastUpgradedId = null;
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

    if (tech.id === 'precision') {
      // Precision calibration crosshair reticle
      g.lineStyle(3, tech.accentColor, 0.96);
      g.strokeCircle(0, 0, 18);
      g.lineStyle(2.4, 0xffffff, 0.95);
      g.lineBetween(-24, 0, -10, 0);
      g.lineBetween(10, 0, 24, 0);
      g.lineBetween(0, -24, 0, -10);
      g.lineBetween(0, 10, 0, 24);
      g.fillStyle(tech.accentColor, 1);
      g.fillCircle(0, 0, 5);
    } else if (tech.id === 'damping') {
      // Hydraulic damper piston & twin stabilizer struts
      g.lineStyle(3.2, tech.accentColor, 0.96);
      g.lineBetween(-14, -22, -8, 16);
      g.lineBetween(14, -22, 8, 16);
      g.fillStyle(0xffffff, 0.95);
      g.fillRoundedRect(-18, -5, 36, 11, 4);
      g.fillStyle(tech.accentColor, 1);
      g.fillCircle(0, 17, 6);
    } else if (tech.id === 'gold_rush') {
      // Radiant golden nugget / diamond crit block emblem
      g.fillStyle(tech.accentColor, 0.96);
      g.beginPath();
      g.moveTo(0, -22);
      g.lineTo(20, 0);
      g.lineTo(0, 22);
      g.lineTo(-20, 0);
      g.closePath();
      g.fillPath();
      g.lineStyle(2.2, 0xfff8cc, 0.95);
      g.strokeRect(-9, -9, 18, 18);
      g.fillStyle(0xffffff, 0.95);
      g.fillCircle(-7, -7, 3);
    } else {
      // Rising skyscraper dividend bars + gold coin
      g.fillStyle(tech.accentColor, 0.95);
      g.fillRoundedRect(-18, 4, 9, 14, 2);
      g.fillRoundedRect(-4.5, -6, 9, 24, 2);
      g.fillRoundedRect(9, -16, 9, 34, 2);
      g.fillStyle(0xffe478, 0.98);
      g.fillCircle(-12, -12, 8);
    }
  }

  private rebuild(): void {
    this.container.removeAll(true);
    const economy = readCityEconomy();
    const upgradedId = this.lastUpgradedId;

    const backdrop = this.scene.add
      .rectangle(BASE_X, GAME_HEIGHT / 2, GAME_WIDTH, GAME_HEIGHT, 0x050b16, 0.82)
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
        this.scene.registry.set('uiPointerConsumedAt', performance.now());
        soundEngine.playClick();
        this.close();
      }
    );

    const safeTop = Math.max(44, getTopSafeInset(GAME_HEIGHT) + 14);
    const modalW = 816;
    const modalH = Math.min(1210, GAME_HEIGHT - safeTop - 40);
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
        this.scene.registry.set('uiPointerConsumedAt', performance.now());
      }
    );

    const panel = this.scene.add.graphics();
    panel.fillStyle(0x0b1629, 0.97);
    panel.fillRoundedRect(modalX, modalY, modalW, modalH, 38);
    panel.lineStyle(3, 0x8cc8ff, 0.45);
    panel.strokeRoundedRect(modalX, modalY, modalW, modalH, 38);
    panel.fillStyle(0xffffff, 0.06);
    panel.fillRoundedRect(modalX + 12, modalY + 8, modalW - 24, 114, 28);

    const headerTitle = createCrispText(this.scene, modalX + 40, modalY + 46, '⚙ 工程科技树', {
      fontSize: '40px',
      fontStyle: 'bold',
      color: '#f0f8ff'
    }).setOrigin(0, 0.5);

    const walletPill = this.scene.add.graphics();
    walletPill.fillStyle(0x3a2a07, 0.92);
    walletPill.fillRoundedRect(modalX + 40, modalY + 76, 332, 38, 19);
    walletPill.lineStyle(1.8, 0xffdc66, 0.85);
    walletPill.strokeRoundedRect(modalX + 40, modalY + 76, 332, 38, 19);

    const walletText = createCrispText(
      this.scene,
      modalX + 206,
      modalY + 95,
      `💰 当前金币：${economy.coins.toLocaleString()}`,
      {
        fontSize: '21px',
        fontStyle: 'bold',
        color: '#ffe57f'
      }
    ).setOrigin(0.5);

    if (upgradedId) {
      walletText.setScale(1.14);
      this.scene.tweens.add({
        targets: walletText,
        scale: 1,
        duration: 200,
        ease: 'Back.easeOut'
      });
    }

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
        this.scene.registry.set('uiPointerConsumedAt', performance.now());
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
    const listTop = modalY + 142;
    const bottomFooterH = 112;
    const cardGap = 18;
    const availH = modalH - 142 - bottomFooterH;
    const cardH = Math.min(208, Math.floor((availH - cardGap * 3) / 4));

    TECH_DEFS.forEach((tech, idx) => {
      const level = economy.techLevels[tech.id] ?? 0;
      const isMax = level >= TECH_MAX_LEVEL;
      const cost = getTechUpgradeCost(level);
      const canAfford = cost !== null && economy.coins >= cost;
      const justUpgraded = upgradedId === tech.id;

      const cy = listTop + idx * (cardH + cardGap) + cardH / 2;
      const card = this.scene.add.container(BASE_X, cy);
      const hw = cardW / 2;
      const hh = cardH / 2;

      const bg = this.scene.add.graphics();
      bg.fillStyle(isMax ? 0x241d0a : 0x102036, 0.95);
      bg.fillRoundedRect(-hw, -hh, cardW, cardH, 26);
      bg.lineStyle(
        justUpgraded ? 3.2 : 2.4,
        isMax ? 0xffdf66 : tech.accentColor,
        justUpgraded ? 1 : isMax ? 0.92 : 0.65
      );
      bg.strokeRoundedRect(-hw, -hh, cardW, cardH, 26);

      const iconG = this.scene.add.graphics().setPosition(-hw + 58, 0);
      this.drawTechIcon(iconG, tech);

      const textLeft = -hw + 114;
      const nameTxt = createCrispText(this.scene, textLeft, -hh + 34, tech.name, {
        fontSize: '29px',
        fontStyle: 'bold',
        color: isMax ? '#ffe87c' : '#f2f8ff'
      }).setOrigin(0, 0.5);

      const lvTxt = createCrispText(
        this.scene,
        textLeft + nameTxt.width + 14,
        -hh + 36,
        isMax ? '★ MAX' : `Lv.${level}/${TECH_MAX_LEVEL}`,
        {
          fontSize: '20px',
          fontStyle: 'bold',
          color: isMax ? '#ffe678' : tech.accentHex
        }
      ).setOrigin(0, 0.5);

      // 10-segment crisp level bar
      const segG = this.scene.add.graphics();
      const segY = -hh + 62;
      const segW = 24;
      const segH = 9;
      const segGap = 4;
      for (let d = 0; d < TECH_MAX_LEVEL; d++) {
        const filled = d < level;
        const sx = textLeft + d * (segW + segGap);
        segG.fillStyle(filled ? (isMax ? 0xffdf66 : tech.accentColor) : 0x273a54, filled ? 1 : 0.85);
        segG.fillRoundedRect(sx, segY, segW, segH, 3);
        if (filled) {
          segG.lineStyle(1, 0xffffff, 0.55);
          segG.strokeRoundedRect(sx, segY, segW, segH, 3);
        }
      }

      // Current -> Next level comparison
      const curStr = tech.formatEffect(level);
      const nextStr = isMax ? '已达最高科技等级' : `下级：${tech.formatEffect(level + 1)}`;
      const statLine = isMax ? `满级加成：${curStr}` : `当前：${curStr}  →  ${nextStr}`;

      const statTxt = createCrispText(this.scene, textLeft, 18, statLine, {
        fontSize: '18px',
        fontStyle: 'bold',
        color: isMax ? '#ffe885' : tech.accentHex,
        wordWrap: { width: cardW - 310, useAdvancedWrap: true }
      }).setOrigin(0, 0.5);

      const descTxt = createCrispText(this.scene, textLeft, hh - 32, tech.desc, {
        fontSize: '16px',
        color: '#a8c4e3',
        wordWrap: { width: cardW - 310, useAdvancedWrap: true }
      }).setOrigin(0, 0.5);

      // Right Upgrade CTA Button or MAX gold pill
      const btnW = 166;
      const btnH = 76;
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
        upgBg.lineStyle(2.2, canAfford ? 0xa6dcff : 0x4b607a, canAfford ? 0.92 : 0.5);
        upgBg.strokeRoundedRect(-btnW / 2, -btnH / 2, btnW, btnH, 24);

        const topAction = createCrispText(this.scene, 0, -14, canAfford ? '立即升级' : '金币不足', {
          fontSize: '21px',
          fontStyle: 'bold',
          color: canAfford ? '#ffffff' : '#7f94ad'
        }).setOrigin(0.5);
        const costLbl = createCrispText(this.scene, 0, 16, `💰 ${cost!.toLocaleString()}`, {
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
              this.scene.registry.set('uiPointerConsumedAt', performance.now());
              soundEngine.unlock();
              const res = upgradeTech(tech.id);
              if (res.ok) {
                soundEngine.playTechUpgrade();
                this.lastUpgradedId = tech.id;
                this.onUpgraded?.(tech.id, res.newLevel);
                this.rebuild();
              }
            }
          );
        }
      }

      const cardChildren: Phaser.GameObjects.GameObject[] = [
        bg,
        iconG,
        nameTxt,
        lvTxt,
        segG,
        statTxt,
        descTxt,
        upgBtn
      ];

      // Juicy upgrade flash + stat bounce feedback
      if (justUpgraded) {
        const flashG = this.scene.add.graphics();
        flashG.fillStyle(0xffffff, 0.28);
        flashG.fillRoundedRect(-hw, -hh, cardW, cardH, 26);
        flashG.lineStyle(4, 0xffe880, 0.95);
        flashG.strokeRoundedRect(-hw, -hh, cardW, cardH, 26);
        cardChildren.push(flashG);

        this.scene.tweens.add({
          targets: flashG,
          alpha: 0,
          duration: 360,
          ease: 'Cubic.easeOut',
          onComplete: () => flashG.destroy()
        });
        lvTxt.setScale(1.38);
        this.scene.tweens.add({
          targets: lvTxt,
          scale: 1,
          duration: 280,
          ease: 'Back.easeOut'
        });
        statTxt.setScale(1.08);
        this.scene.tweens.add({
          targets: statTxt,
          scale: 1,
          duration: 240,
          ease: 'Back.easeOut'
        });
        card.setScale(1.03);
        this.scene.tweens.add({
          targets: card,
          scale: 1,
          duration: 220,
          ease: 'Back.easeOut'
        });
      }

      card.add(cardChildren);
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
        this.scene.registry.set('uiPointerConsumedAt', performance.now());
        soundEngine.playClick();
        this.close();
      }
    );
    children.push(closeBtn);

    this.container.add(children);
    this.lastUpgradedId = null;
  }
}
