import Phaser from 'phaser';
import { soundEngine } from '../audio/soundEngine.ts';
import { BASE_X, GAME_HEIGHT, GAME_WIDTH } from '../config/constants.ts';
import {
  type DailyChallengeDef,
  getDailyChallengeForDate,
  getDailyDayRecord,
  getDailyTierDef,
  readDailyChallengeProgress
} from '../data/dailyChallenge.ts';
import {
  type DailyLeaderboardSnapshot,
  leaderboardProvider,
  type LeaderboardEntry
} from '../services/LeaderboardProvider.ts';
import { createCrispText, getTopSafeInset } from '../utils/ui.ts';

export interface DailyLeaderboardModalOptions {
  depth?: number;
  onStartDaily?: (daily: DailyChallengeDef) => void;
  onClose?: () => void;
}

type LeaderboardTab = 'top' | 'near' | 'tail';

/**
 * Frosted-glass Daily Challenge Leaderboard Modal shared by MenuScene and HudScene.
 * Highlights the player's live rank, beat percentage, gap to above/below rivals, and 4 daily tiers.
 */
export class DailyLeaderboardModal {
  private readonly scene: Phaser.Scene;
  private readonly container: Phaser.GameObjects.Container;
  private readonly onStartDaily?: (daily: DailyChallengeDef) => void;
  private readonly onClose?: () => void;
  private visible = false;
  private activeTab: LeaderboardTab = 'top';
  private activeDateKey = '';

  constructor(scene: Phaser.Scene, options: DailyLeaderboardModalOptions = {}) {
    this.scene = scene;
    this.onStartDaily = options.onStartDaily;
    this.onClose = options.onClose;
    this.container = scene.add
      .container(0, 0)
      .setDepth(options.depth ?? 60)
      .setVisible(false);
  }

  public isOpen(): boolean {
    return this.visible;
  }

  public open(dateKey?: string): void {
    if (this.visible) return;
    this.visible = true;
    const daily = getDailyChallengeForDate(dateKey ?? new Date());
    this.activeDateKey = daily.dateKey;
    const snap = leaderboardProvider.getDailyLeaderboard(this.activeDateKey);
    this.activeTab = snap.playerRank && snap.playerRank > 10 ? 'near' : 'top';
    this.rebuild(daily, snap);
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

  private pickVisibleEntries(snap: DailyLeaderboardSnapshot): LeaderboardEntry[] {
    const entries = snap.entries;
    if (this.activeTab === 'top') {
      return entries.slice(0, 10);
    }
    if (this.activeTab === 'tail') {
      return entries.slice(Math.max(0, entries.length - 10));
    }
    // 'near': window of 10 centered around player's rank
    if (snap.playerRank !== null) {
      const idx = snap.playerRank - 1;
      const start = Math.max(0, Math.min(entries.length - 10, idx - 4));
      return entries.slice(start, start + 10);
    }
    return entries.slice(10, 20);
  }

  private rebuild(daily: DailyChallengeDef, snap: DailyLeaderboardSnapshot): void {
    this.container.removeAll(true);
    const dayRec = getDailyDayRecord(daily.dateKey);
    const progress = readDailyChallengeProgress();

    const backdrop = this.scene.add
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
        this.scene.registry.set('uiPointerConsumedAt', performance.now());
        soundEngine.playClick();
        this.close();
      }
    );

    const safeTop = Math.max(40, getTopSafeInset(GAME_HEIGHT) + 12);
    const modalW = 824;
    const modalH = Math.min(1340, GAME_HEIGHT - safeTop - 36);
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
    panel.lineStyle(3, daily.accentColor, 0.6);
    panel.strokeRoundedRect(modalX, modalY, modalW, modalH, 38);
    panel.fillStyle(0xffffff, 0.06);
    panel.fillRoundedRect(modalX + 12, modalY + 8, modalW - 24, 118, 28);

    const headerTitle = createCrispText(
      this.scene,
      modalX + 38,
      modalY + 46,
      `🏆 今日挑战榜 · ${daily.name}`,
      {
        fontSize: '36px',
        fontStyle: 'bold',
        color: '#ffe885'
      }
    ).setOrigin(0, 0.5);

    const headerSub = createCrispText(
      this.scene,
      modalX + 38,
      modalY + 92,
      `${daily.dateKey} · ${daily.shortDesc} · 蓝图碎片 ${progress.totalBlueprintShards}`,
      {
        fontSize: '20px',
        color: '#b8d7f5'
      }
    ).setOrigin(0, 0.5);

    // Top-right close button
    const closeCircle = this.scene.add.container(modalX + modalW - 54, modalY + 54);
    const closeBg = this.scene.add.graphics();
    closeBg.fillStyle(0xffffff, 0.12);
    closeBg.fillCircle(0, 0, 28);
    closeBg.lineStyle(2, 0xd4e8ff, 0.35);
    closeBg.strokeCircle(0, 0, 28);
    const closeX = createCrispText(this.scene, 0, -2, '×', {
      fontSize: '38px',
      fontStyle: 'bold',
      color: '#eaf4ff'
    }).setOrigin(0.5);
    closeCircle.add([closeBg, closeX]);
    closeCircle.setSize(66, 66);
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
      headerSub,
      closeCircle
    ];

    // 4-Tier strip (Bronze / Silver / Gold / Diamond)
    const tierY = modalY + 138;
    const tierH = 66;
    const padX = 28;
    const tierGap = 12;
    const tierW = Math.floor((modalW - padX * 2 - tierGap * 3) / 4);
    const claimedSet = new Set(dayRec.claimedTiers);

    daily.tiers.forEach((tier, i) => {
      const tx = modalX + padX + i * (tierW + tierGap);
      const earned = claimedSet.has(tier.id);
      const tg = this.scene.add.graphics();
      tg.fillStyle(earned ? 0x163326 : 0x101f36, 0.94);
      tg.fillRoundedRect(tx, tierY, tierW, tierH, 16);
      tg.lineStyle(2, earned ? 0x6ef2b4 : tier.colorInt, earned ? 0.92 : 0.55);
      tg.strokeRoundedRect(tx, tierY, tierW, tierH, 16);
      children.push(tg);

      children.push(
        createCrispText(
          this.scene,
          tx + tierW / 2,
          tierY + 21,
          `${earned ? '✓ ' : ''}${tier.name} ${tier.floors}F`,
          {
            fontSize: '19px',
            fontStyle: 'bold',
            color: earned ? '#8effc8' : tier.colorHex
          }
        ).setOrigin(0.5)
      );
      children.push(
        createCrispText(
          this.scene,
          tx + tierW / 2,
          tierY + 46,
          `+${tier.coinReward}金 · ${tier.blueprintShards}碎片`,
          {
            fontSize: '15px',
            color: '#c2daf2'
          }
        ).setOrigin(0.5)
      );
    });

    // Player Rank Summary Banner
    const sumY = tierY + tierH + 14;
    const sumH = 88;
    const sumG = this.scene.add.graphics();
    sumG.fillStyle(snap.playerRank ? 0x241d0a : 0x112238, 0.94);
    sumG.fillRoundedRect(modalX + padX, sumY, modalW - padX * 2, sumH, 20);
    sumG.lineStyle(2.4, snap.playerRank ? 0xffdf66 : 0x6ca8e6, 0.85);
    sumG.strokeRoundedRect(modalX + padX, sumY, modalW - padX * 2, sumH, 20);
    children.push(sumG);

    if (snap.playerEntry && snap.playerRank !== null) {
      const topLine = `我的今日排名：第 ${snap.playerRank} / ${snap.totalParticipants} 名 · 超越全服 ${snap.beatPercent}% 建筑师`;
      const aboveGap = snap.aboveEntry
        ? `距第${snap.aboveEntry.rank}名【${snap.aboveEntry.name}】差 ${Math.max(1, snap.aboveEntry.floors + 1 - snap.playerEntry.floors)} 层`
        : '★ 已登顶今日第 1 名！';
      const belowLead = snap.belowEntry
        ? `领先第${snap.belowEntry.rank}名 ${Math.max(0, snap.playerEntry.floors - snap.belowEntry.floors)} 层`
        : '';
      const subLine = belowLead ? `${aboveGap}  |  ${belowLead}` : aboveGap;

      children.push(
        createCrispText(this.scene, BASE_X, sumY + 28, topLine, {
          fontSize: '23px',
          fontStyle: 'bold',
          color: '#ffe87c'
        }).setOrigin(0.5),
        createCrispText(this.scene, BASE_X, sumY + 62, subLine, {
          fontSize: '18px',
          color: '#d8edff'
        }).setOrigin(0.5)
      );
    } else {
      children.push(
        createCrispText(this.scene, BASE_X, sumY + 29, '今日尚未上榜 · 30 位守关建筑师等你超越！', {
          fontSize: '23px',
          fontStyle: 'bold',
          color: '#e8f5ff'
        }).setOrigin(0.5),
        createCrispText(
          this.scene,
          BASE_X,
          sumY + 61,
          `达成青铜 (${daily.tiers[0].floors}F) 即可打卡并领取额外金币与蓝图碎片`,
          {
            fontSize: '18px',
            color: '#9ec4eb'
          }
        ).setOrigin(0.5)
      );
    }

    // 3 Segment Tabs: 前 10 名 / 我附近 / 21-30 名
    const tabY = sumY + sumH + 16;
    const tabH = 44;
    const tabs: Array<{ id: LeaderboardTab; label: string }> = [
      { id: 'top', label: '前 10 名' },
      { id: 'near', label: snap.playerRank ? `我附近 (#${snap.playerRank})` : '11 - 20 名' },
      { id: 'tail', label: '后 10 名' }
    ];
    const tabW = Math.floor((modalW - padX * 2 - 20) / 3);
    tabs.forEach((tab, idx) => {
      const active = this.activeTab === tab.id;
      const cx = modalX + padX + idx * (tabW + 10) + tabW / 2;
      const btn = this.scene.add.container(cx, tabY + tabH / 2);
      const tbg = this.scene.add.graphics();
      tbg.fillStyle(active ? 0x1e6dd4 : 0x13243b, 0.95);
      tbg.fillRoundedRect(-tabW / 2, -tabH / 2, tabW, tabH, 22);
      tbg.lineStyle(2, active ? 0xa6dcff : 0x456080, active ? 0.95 : 0.5);
      tbg.strokeRoundedRect(-tabW / 2, -tabH / 2, tabW, tabH, 22);
      const lbl = createCrispText(this.scene, 0, 0, tab.label, {
        fontSize: '20px',
        fontStyle: 'bold',
        color: active ? '#ffffff' : '#9eb8d6'
      }).setOrigin(0.5);
      btn.add([tbg, lbl]);
      btn.setSize(tabW, tabH);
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
          this.scene.registry.set('uiPointerConsumedAt', performance.now());
          if (this.activeTab === tab.id) return;
          soundEngine.playClick();
          this.activeTab = tab.id;
          this.rebuild(daily, snap);
        }
      );
      children.push(btn);
    });

    // 10 Leaderboard Rows
    const listTop = tabY + tabH + 14;
    const footerH = 104;
    const listAvailH = modalY + modalH - footerH - listTop;
    const rowGap = 8;
    const visibleEntries = this.pickVisibleEntries(snap);
    const rowH = Math.min(62, Math.max(46, Math.floor((listAvailH - rowGap * 9) / 10)));

    visibleEntries.forEach((entry, idx) => {
      const ry = listTop + idx * (rowH + rowGap);
      const rx = modalX + padX;
      const rw = modalW - padX * 2;
      const rg = this.scene.add.graphics();
      const isTop3 = entry.rank <= 3;

      rg.fillStyle(entry.isPlayer ? 0x2d240b : isTop3 ? 0x162945 : 0x0f1d32, 0.94);
      rg.fillRoundedRect(rx, ry, rw, rowH, 16);
      rg.lineStyle(
        entry.isPlayer ? 2.6 : 1.5,
        entry.isPlayer
          ? 0xffe066
          : entry.rank === 1
          ? 0xffd84d
          : entry.rank === 2
          ? 0xd6e8ff
          : entry.rank === 3
          ? 0xf0ab73
          : 0x355070,
        entry.isPlayer ? 0.98 : isTop3 ? 0.72 : 0.42
      );
      rg.strokeRoundedRect(rx, ry, rw, rowH, 16);
      children.push(rg);

      const midY = ry + rowH / 2;
      const rankStr =
        entry.rank === 1
          ? '🥇 #1'
          : entry.rank === 2
          ? '🥈 #2'
          : entry.rank === 3
          ? '🥉 #3'
          : `#${entry.rank}`;
      children.push(
        createCrispText(this.scene, rx + 22, midY, rankStr, {
          fontSize: isTop3 ? '22px' : '20px',
          fontStyle: 'bold',
          color: entry.isPlayer
            ? '#ffe87c'
            : entry.rank === 1
            ? '#ffe066'
            : entry.rank === 2
            ? '#e2f0ff'
            : entry.rank === 3
            ? '#f0ab73'
            : '#9cb8d9'
        }).setOrigin(0, 0.5)
      );

      children.push(
        createCrispText(this.scene, rx + 118, midY, entry.name, {
          fontSize: '21px',
          fontStyle: entry.isPlayer ? 'bold' : 'normal',
          color: entry.isPlayer ? '#fff4b8' : '#eef6ff'
        }).setOrigin(0, 0.5)
      );

      const tierDef = getDailyTierDef(daily, entry.tierId);
      if (tierDef) {
        children.push(
          createCrispText(this.scene, rx + rw - 246, midY, `[${tierDef.name}]`, {
            fontSize: '18px',
            fontStyle: 'bold',
            color: tierDef.colorHex
          }).setOrigin(1, 0.5)
        );
      }

      children.push(
        createCrispText(this.scene, rx + rw - 134, midY, `${entry.floors} 层`, {
          fontSize: '22px',
          fontStyle: 'bold',
          color: entry.isPlayer ? '#ffe87c' : '#8ef0ff'
        }).setOrigin(1, 0.5)
      );

      children.push(
        createCrispText(this.scene, rx + rw - 22, midY, `${entry.score.toLocaleString()}分`, {
          fontSize: '19px',
          color: '#c2daf2'
        }).setOrigin(1, 0.5)
      );
    });

    // Bottom buttons
    const footerY = modalY + modalH - 52;
    if (this.onStartDaily) {
      const goBtn = this.scene.add.container(BASE_X - 156, footerY);
      const goBg = this.scene.add.graphics();
      goBg.fillStyle(0xd98614, 0.98);
      goBg.fillRoundedRect(-142, -34, 284, 68, 24);
      goBg.lineStyle(2.4, 0xfff0a3, 0.9);
      goBg.strokeRoundedRect(-142, -34, 284, 68, 24);
      const goLbl = createCrispText(this.scene, 0, 0, '⚡ 立即冲榜', {
        fontSize: '26px',
        fontStyle: 'bold',
        color: '#ffffff'
      }).setOrigin(0.5);
      goBtn.add([goBg, goLbl]);
      goBtn.setSize(284, 68);
      goBtn.setInteractive({ useHandCursor: true });
      goBtn.on(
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
          this.onStartDaily?.(daily);
        }
      );

      const closeBtn = this.scene.add.container(BASE_X + 156, footerY);
      const closeBtnBg = this.scene.add.graphics();
      closeBtnBg.fillStyle(0x1f5ca8, 0.96);
      closeBtnBg.fillRoundedRect(-142, -34, 284, 68, 24);
      closeBtnBg.lineStyle(2.4, 0xa8d5ff, 0.72);
      closeBtnBg.strokeRoundedRect(-142, -34, 284, 68, 24);
      const closeBtnLbl = createCrispText(this.scene, 0, 0, '关闭', {
        fontSize: '26px',
        fontStyle: 'bold',
        color: '#ffffff'
      }).setOrigin(0.5);
      closeBtn.add([closeBtnBg, closeBtnLbl]);
      closeBtn.setSize(284, 68);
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
      children.push(goBtn, closeBtn);
    } else {
      const closeBtn = this.scene.add.container(BASE_X, footerY);
      const closeBtnBg = this.scene.add.graphics();
      closeBtnBg.fillStyle(0x1f5ca8, 0.96);
      closeBtnBg.fillRoundedRect(-148, -34, 296, 68, 24);
      closeBtnBg.lineStyle(2.4, 0xa8d5ff, 0.72);
      closeBtnBg.strokeRoundedRect(-148, -34, 296, 68, 24);
      const closeBtnLbl = createCrispText(this.scene, 0, 0, '关闭排行榜', {
        fontSize: '26px',
        fontStyle: 'bold',
        color: '#ffffff'
      }).setOrigin(0.5);
      closeBtn.add([closeBtnBg, closeBtnLbl]);
      closeBtn.setSize(296, 68);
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
    }

    this.container.add(children);
  }
}
