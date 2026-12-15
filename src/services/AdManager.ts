import { soundEngine } from '../audio/soundEngine.ts';
import {
  INTERSTITIAL_AD_UNIT,
  INTERSTITIAL_POLICY,
  REWARDED_AD_UNITS,
  REWARDED_DEFAULT,
  type RewardedAdPlacement
} from '../config/adConfig.ts';
import {
  getWx,
  isWeChatMiniGame,
  type WxMiniGameApi,
  type WxRewardedVideoAd
} from '../platform/wxAdapter.ts';

const AD_FONT_FAMILY =
  "-apple-system, 'PingFang SC', 'Hiragino Sans GB', 'Microsoft YaHei', 'Helvetica Neue', sans-serif";

export type AdPlacement = RewardedAdPlacement | 'stabilize' | 'laser';

export interface AdRewardContext {
  floorsBuilt?: number;
}

export interface InterstitialContext {
  completedRounds: number;
  watchedRewardedThisRound: boolean;
}

export interface WxInterstitialAd {
  show(): Promise<void>;
  load?(): Promise<void>;
  onLoad?(cb: () => void): void;
  onError?(cb: (err: unknown) => void): void;
  onClose?(cb: () => void): void;
  destroy?(): void;
}

interface WxAdApiExtended extends WxMiniGameApi {
  createInterstitialAd?: (opts: { adUnitId: string }) => WxInterstitialAd;
  showToast?: (opts: { title: string; icon?: 'success' | 'error' | 'loading' | 'none'; duration?: number }) => void;
}

interface MiniGameBridge {
  createRewardedVideoAd?: (opts: { adUnitId: string }) => WxRewardedVideoAd;
}

declare global {
  interface Window {
    tt?: MiniGameBridge;
  }
}

export const WX_REWARDED_AD_UNIT_ID = REWARDED_DEFAULT;

const PLACEMENT_TITLES: Record<AdPlacement, { title: string; reward: string }> = {
  revive: {
    title: '高空救援激励视频',
    reward: '观看完毕立即复活并恢复 1 颗心'
  },
  prop_refill: {
    title: '道具补给激励视频',
    reward: '观看完毕立即补充局内战术道具 ×1'
  },
  stabilize: {
    title: '道具补给激励视频',
    reward: '观看完毕补充「一键稳楼 ×1」'
  },
  laser: {
    title: '道具补给激励视频',
    reward: '观看完毕补充「激光瞄准 ×1」'
  },
  reroll: {
    title: '蓝图刷新激励视频',
    reward: '观看完毕立即换一批全新建筑蓝图'
  },
  skin_trial: {
    title: '建筑主题试玩激励视频',
    reward: '观看完毕立即获得 1 局主题皮肤体验权'
  },
  double_rent: {
    title: '双倍收租激励视频',
    reward: '观看完毕立即双倍领取当前城市租金'
  }
};

export function normalizeRewardedPlacement(placement: AdPlacement): RewardedAdPlacement {
  if (placement === 'stabilize' || placement === 'laser') {
    return 'prop_refill';
  }
  return placement;
}

export function resolveRewardedAdUnitId(placement: AdPlacement): string {
  const normalized = normalizeRewardedPlacement(placement);
  return REWARDED_AD_UNITS[normalized] || REWARDED_DEFAULT;
}

interface PendingRewardedCall {
  showing: boolean;
  settle: (rewarded: boolean, toastMessage?: string) => void;
}

interface CachedRewardedEntry {
  ad: WxRewardedVideoAd;
  createFn: (opts: { adUnitId: string }) => WxRewardedVideoAd;
  pending: PendingRewardedCall | null;
}

interface CachedInterstitialEntry {
  ad: WxInterstitialAd;
  createFn: (opts: { adUnitId: string }) => WxInterstitialAd;
  onCloseHandler: (() => void) | null;
}

class AdManager {
  private busy = false;
  private nowFn: () => number = () => Date.now();
  private sessionStartedAt: number = Date.now();
  private lastInterstitialShownAt: number | null = null;
  private lastInterstitialRound = 0;
  private completedRounds = 0;
  private watchedRewardedThisRound = false;
  private lastToastMessage = '';

  private rewardedCache = new Map<string, CachedRewardedEntry>();
  private interstitialEntry: CachedInterstitialEntry | null = null;

  public isShowing(): boolean {
    return this.busy;
  }

  public getLastToastMessage(): string {
    return this.lastToastMessage;
  }

  public markRoundStarted(): void {
    this.watchedRewardedThisRound = false;
  }

  public recordRoundCompleted(): number {
    this.completedRounds += 1;
    return this.completedRounds;
  }

  public getCompletedRounds(): number {
    return this.completedRounds;
  }

  public hasWatchedRewardedThisRound(): boolean {
    return this.watchedRewardedThisRound;
  }

  /**
   * True when running in WeChat Mini Game with a real non-empty rewarded adUnitId
   * and `wx.createRewardedVideoAd` available.
   */
  public isRealRewardedAdEnabled(placement: AdPlacement = 'revive'): boolean {
    if (!isWeChatMiniGame()) return false;
    const wxApi = this.getWxExtended();
    const unitId = resolveRewardedAdUnitId(placement);
    return typeof wxApi?.createRewardedVideoAd === 'function' && Boolean(unitId);
  }

  /**
   * True only in WeChat Mini Game when no real rewarded ad SDK / unitId is available
   * (compliant pure-free fallback with no fake ad or forced share).
   */
  public isFreeFallbackMode(placement: AdPlacement = 'revive'): boolean {
    if (!isWeChatMiniGame()) return false;
    return !this.isRealRewardedAdEnabled(placement);
  }

  /**
   * Pre-creates the WeChat interstitial singleton silently during boot/menu so it is warm
   * before the player finishes round 2+. Safe no-op on H5.
   */
  public preloadInterstitial(): void {
    if (!isWeChatMiniGame() || !INTERSTITIAL_AD_UNIT) return;
    const wxApi = this.getWxExtended();
    if (!wxApi || typeof wxApi.createInterstitialAd !== 'function') return;
    this.getOrCreateInterstitial(wxApi);
  }

  public async showRewardedVideo(
    placement: AdPlacement,
    _context?: AdRewardContext
  ): Promise<boolean> {
    if (this.busy) return false;
    this.busy = true;

    // 1. WeChat Mini-Game real RewardedVideoAd path
    if (isWeChatMiniGame()) {
      const wxApi = this.getWxExtended();
      const unitId = resolveRewardedAdUnitId(placement);
      if (wxApi && typeof wxApi.createRewardedVideoAd === 'function' && unitId) {
        return await this.playWeChatRewardedAd(wxApi, unitId);
      }

      // Compliant pure-free fallback if host lacks createRewardedVideoAd or unitId is empty
      this.busy = false;
      this.watchedRewardedThisRound = true;
      return true;
    }

    // 2. Non-WeChat paths (ByteDance Mini Game or H5 Preview Mock Overlay)
    soundEngine.pauseForAd();
    try {
      const ttApi = typeof window !== 'undefined' ? window.tt : undefined;
      if (ttApi?.createRewardedVideoAd) {
        const unitId = resolveRewardedAdUnitId(placement);
        const rewarded = await this.playSimpleMiniGameAd(ttApi.createRewardedVideoAd, unitId);
        if (rewarded) this.watchedRewardedThisRound = true;
        return rewarded;
      }

      const rewarded = await this.playWebMockOverlay(placement);
      if (rewarded) this.watchedRewardedThisRound = true;
      return rewarded;
    } finally {
      soundEngine.resumeFromAd();
      this.busy = false;
    }
  }

  /**
   * Attempts to show a WeChat Interstitial Ad on settlement navigation, strictly enforcing
   * all 5 anti-spam frequency rules. Returns `false` with 0 delay when skipped or failed;
   * waits for `onClose` only when actually shown so the next round never starts underneath.
   */
  public async tryShowInterstitial(ctx?: Partial<InterstitialContext>): Promise<boolean> {
    if (this.busy) return false;
    if (!isWeChatMiniGame() || !INTERSTITIAL_AD_UNIT) return false;

    const wxApi = this.getWxExtended();
    if (!wxApi || typeof wxApi.createInterstitialAd !== 'function') return false;

    const completedRounds = ctx?.completedRounds ?? this.completedRounds;
    const watchedRewardedThisRound =
      ctx?.watchedRewardedThisRound ?? this.watchedRewardedThisRound;
    const now = this.nowFn();

    // Rule 1: Cold start guard (60s)
    if (now - this.sessionStartedAt < INTERSTITIAL_POLICY.coldStartGuardMs) {
      return false;
    }
    // Rule 2: First round exemption
    if (INTERSTITIAL_POLICY.skipFirstRound && completedRounds <= 1) {
      return false;
    }
    // Rule 3: Minimum 120s interval since last impression
    if (
      this.lastInterstitialShownAt !== null &&
      now - this.lastInterstitialShownAt < INTERSTITIAL_POLICY.minIntervalMs
    ) {
      return false;
    }
    // Rule 4: At least 2 completed rounds between impressions
    if (
      this.lastInterstitialShownAt !== null &&
      completedRounds - this.lastInterstitialRound < INTERSTITIAL_POLICY.roundsPerShow
    ) {
      return false;
    }
    // Rule 5: Skip if player watched a rewarded video this round
    if (INTERSTITIAL_POLICY.skipIfWatchedRewarded && watchedRewardedThisRound) {
      return false;
    }

    const entry = this.getOrCreateInterstitial(wxApi);
    if (!entry) return false;

    this.busy = true;
    soundEngine.pauseForAd();

    return await new Promise<boolean>((resolve) => {
      let settled = false;
      let safetyTimer: ReturnType<typeof setTimeout> | null = null;

      const finish = (shown: boolean) => {
        if (settled) return;
        settled = true;
        if (safetyTimer !== null) {
          clearTimeout(safetyTimer);
          safetyTimer = null;
        }
        entry.onCloseHandler = null;
        this.busy = false;
        soundEngine.resumeFromAd();
        resolve(shown);
      };

      entry.onCloseHandler = () => {
        finish(true);
      };

      try {
        const showPromise = entry.ad.show();
        Promise.resolve(showPromise)
          .then(() => {
            if (settled) return;
            this.lastInterstitialShownAt = this.nowFn();
            this.lastInterstitialRound = completedRounds;

            // If host implementation omits onClose, finish cleanly instead of hanging
            if (typeof entry.ad.onClose !== 'function') {
              finish(true);
              return;
            }
            // Safety fallback timer so a dropped host onClose can never deadlock navigation
            safetyTimer = setTimeout(() => {
              finish(true);
            }, 45_000);
            if (safetyTimer && typeof (safetyTimer as { unref?: () => void }).unref === 'function') {
              (safetyTimer as { unref: () => void }).unref();
            }
          })
          .catch(() => {
            // Silently swallow WeChat frequency/no-fill codes (1004 / 2001 / 2002 / 2004)
            finish(false);
          });
      } catch {
        finish(false);
      }
    });
  }

  /**
   * Resets internal caches and frequency state (unit tests only).
   */
  public __resetForTest(opts?: { nowFn?: () => number; sessionStartedAt?: number }): void {
    this.busy = false;
    this.nowFn = opts?.nowFn ?? (() => Date.now());
    this.sessionStartedAt = opts?.sessionStartedAt ?? this.nowFn();
    this.lastInterstitialShownAt = null;
    this.lastInterstitialRound = 0;
    this.completedRounds = 0;
    this.watchedRewardedThisRound = false;
    this.lastToastMessage = '';
    this.rewardedCache.clear();
    this.interstitialEntry = null;
  }

  private getWxExtended(): WxAdApiExtended | null {
    return getWx() as WxAdApiExtended | null;
  }

  private showToast(message?: string): void {
    if (!message) return;
    this.lastToastMessage = message;
    try {
      const wxApi = this.getWxExtended();
      wxApi?.showToast?.({
        title: message,
        icon: 'none',
        duration: 2000
      });
    } catch {
      // Ignore host toast quirks
    }
  }

  private getOrCreateRewardedEntry(
    wxApi: WxAdApiExtended,
    adUnitId: string
  ): CachedRewardedEntry | null {
    const createFn = wxApi.createRewardedVideoAd;
    if (typeof createFn !== 'function') return null;

    const existing = this.rewardedCache.get(adUnitId);
    if (existing && existing.createFn === createFn) {
      return existing;
    }

    try {
      const ad = createFn({ adUnitId });
      const entry: CachedRewardedEntry = {
        ad,
        createFn,
        pending: null
      };

      // Bind onClose & onError STRICTLY ONCE per adUnitId singleton instance
      ad.onClose((res?: { isEnded?: boolean }) => {
        const pending = entry.pending;
        if (!pending) return;
        const isEnded = res === undefined || Boolean(res.isEnded);
        if (isEnded) {
          this.watchedRewardedThisRound = true;
          pending.settle(true);
        } else {
          pending.settle(false, '完整观看视频即可获得奖励');
        }
      });

      ad.onError((_err: unknown) => {
        const pending = entry.pending;
        // Only settle inside onError if show() already resolved and playback errored mid-stream;
        // load/show errors are handled via the show().catch(() => load().then(() => show())) chain.
        if (pending && pending.showing) {
          pending.settle(false, '暂无可用广告，请稍后再试');
        }
      });

      this.rewardedCache.set(adUnitId, entry);
      return entry;
    } catch {
      return null;
    }
  }

  private playWeChatRewardedAd(wxApi: WxAdApiExtended, adUnitId: string): Promise<boolean> {
    const entry = this.getOrCreateRewardedEntry(wxApi, adUnitId);
    if (!entry) {
      this.busy = false;
      this.showToast('暂无可用广告，请稍后再试');
      return Promise.resolve(false);
    }

    soundEngine.pauseForAd();

    return new Promise<boolean>((resolve) => {
      let settled = false;
      const settle = (rewarded: boolean, toastMessage?: string) => {
        if (settled) return;
        settled = true;
        if (entry.pending?.settle === settle) {
          entry.pending = null;
        }
        this.busy = false;
        soundEngine.resumeFromAd();
        if (toastMessage) {
          this.showToast(toastMessage);
        }
        resolve(rewarded);
      };

      const pending: PendingRewardedCall = {
        showing: false,
        settle
      };
      entry.pending = pending;

      try {
        Promise.resolve(entry.ad.show())
          .catch(() => Promise.resolve(entry.ad.load()).then(() => entry.ad.show()))
          .then(() => {
            if (!settled) {
              pending.showing = true;
            }
          })
          .catch(() => {
            settle(false, '暂无可用广告，请稍后再试');
          });
      } catch {
        settle(false, '暂无可用广告，请稍后再试');
      }
    });
  }

  private getOrCreateInterstitial(wxApi: WxAdApiExtended): CachedInterstitialEntry | null {
    const createFn = wxApi.createInterstitialAd;
    if (typeof createFn !== 'function' || !INTERSTITIAL_AD_UNIT) return null;

    if (this.interstitialEntry && this.interstitialEntry.createFn === createFn) {
      return this.interstitialEntry;
    }

    try {
      const ad = createFn({ adUnitId: INTERSTITIAL_AD_UNIT });
      const entry: CachedInterstitialEntry = {
        ad,
        createFn,
        onCloseHandler: null
      };

      ad.onError?.(() => {
        // Silently swallow interstitial load/frequency errors
      });
      ad.onClose?.(() => {
        const cb = entry.onCloseHandler;
        entry.onCloseHandler = null;
        cb?.();
      });

      this.interstitialEntry = entry;
      return entry;
    } catch {
      return null;
    }
  }

  private playSimpleMiniGameAd(
    createAd: (opts: { adUnitId: string }) => WxRewardedVideoAd,
    adUnitId: string
  ): Promise<boolean> {
    return new Promise<boolean>((resolve) => {
      let settled = false;
      const finish = (ok: boolean) => {
        if (settled) return;
        settled = true;
        resolve(ok);
      };

      try {
        const ad = createAd({ adUnitId });
        const handleClose = (res?: { isEnded?: boolean }) => {
          ad.offClose?.(handleClose);
          ad.offError?.(handleError);
          finish(res === undefined || Boolean(res.isEnded));
        };
        const handleError = () => {
          ad.offClose?.(handleClose);
          ad.offError?.(handleError);
          finish(false);
        };

        ad.onClose(handleClose);
        ad.onError(handleError);
        ad.show()
          .catch(() => ad.load().then(() => ad.show()))
          .catch(() => {
            ad.offClose?.(handleClose);
            ad.offError?.(handleError);
            finish(false);
          });
      } catch {
        finish(false);
      }
    });
  }

  private playWebMockOverlay(scene: AdPlacement): Promise<boolean> {
    if (typeof document === 'undefined') return Promise.resolve(true);

    const copy = PLACEMENT_TITLES[scene] ?? PLACEMENT_TITLES.revive;
    const durationMs = 1500;

    return new Promise<boolean>((resolve) => {
      const overlay = document.createElement('div');
      overlay.setAttribute('role', 'dialog');
      overlay.setAttribute('aria-modal', 'true');
      Object.assign(overlay.style, {
        position: 'fixed',
        inset: '0',
        zIndex: '9999',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        background: 'rgba(5, 10, 20, 0.86)',
        backdropFilter: 'blur(10px)',
        WebkitBackdropFilter: 'blur(10px)',
        padding: '24px',
        touchAction: 'none'
      });

      const stopEvent = (e: Event) => {
        e.stopPropagation();
      };
      overlay.addEventListener('pointerdown', stopEvent);
      overlay.addEventListener('touchstart', stopEvent);
      overlay.addEventListener('click', stopEvent);

      const card = document.createElement('div');
      Object.assign(card.style, {
        width: '100%',
        maxWidth: '340px',
        borderRadius: '20px',
        padding: '24px 22px',
        background: 'linear-gradient(180deg, rgba(19, 34, 58, 0.96), rgba(10, 19, 34, 0.98))',
        border: '1.5px solid rgba(160, 210, 255, 0.35)',
        boxShadow: '0 20px 50px rgba(0, 0, 0, 0.55)',
        color: '#f4f8ff',
        textAlign: 'center',
        fontFamily: AD_FONT_FAMILY
      });

      const badge = document.createElement('div');
      badge.textContent = 'AD · 模拟激励视频播放中...';
      Object.assign(badge.style, {
        display: 'inline-block',
        padding: '4px 12px',
        borderRadius: '999px',
        fontSize: '12px',
        fontWeight: '600',
        letterSpacing: '0.5px',
        color: '#ffe074',
        background: 'rgba(255, 224, 116, 0.14)',
        border: '1px solid rgba(255, 224, 116, 0.4)',
        marginBottom: '14px'
      });

      const title = document.createElement('div');
      title.textContent = copy.title;
      Object.assign(title.style, {
        fontSize: '19px',
        fontWeight: '700',
        marginBottom: '8px'
      });

      const desc = document.createElement('div');
      desc.textContent = copy.reward;
      Object.assign(desc.style, {
        fontSize: '13px',
        color: '#a8c6e6',
        marginBottom: '18px'
      });

      const track = document.createElement('div');
      Object.assign(track.style, {
        width: '100%',
        height: '8px',
        borderRadius: '999px',
        background: 'rgba(255, 255, 255, 0.12)',
        overflow: 'hidden',
        marginBottom: '10px'
      });

      const fill = document.createElement('div');
      Object.assign(fill.style, {
        width: '0%',
        height: '100%',
        borderRadius: '999px',
        background: 'linear-gradient(90deg, #4da3ff, #ffe074)'
      });
      track.appendChild(fill);

      const timerText = document.createElement('div');
      timerText.textContent = '1.5s 后自动发放奖励';
      Object.assign(timerText.style, {
        fontSize: '12px',
        color: '#88a9cc'
      });

      card.append(badge, title, desc, track, timerText);
      overlay.appendChild(card);
      document.body.appendChild(overlay);

      const start = performance.now();
      const tick = () => {
        const elapsed = performance.now() - start;
        const p = Math.min(1, elapsed / durationMs);
        fill.style.width = `${Math.round(p * 100)}%`;
        const remain = Math.max(0, (durationMs - elapsed) / 1000);
        timerText.textContent =
          p >= 1 ? '奖励已就绪！' : `${remain.toFixed(1)}s 后自动发放奖励`;

        if (p >= 1) {
          window.setTimeout(() => {
            overlay.remove();
            resolve(true);
          }, 80);
        } else {
          window.requestAnimationFrame(tick);
        }
      };
      window.requestAnimationFrame(tick);
    });
  }
}

export const adManager = new AdManager();
