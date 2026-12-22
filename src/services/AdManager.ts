import { soundEngine } from '../audio/soundEngine.ts';
import {
  CUSTOM_AD_UNITS,
  INTERSTITIAL_AD_UNIT,
  INTERSTITIAL_POLICY,
  REWARDED_AD_UNITS,
  REWARDED_DEFAULT,
  type CustomAdPlacement,
  type RewardedAdPlacement
} from '../config/adConfig.ts';
import {
  getWx,
  isWeChatMiniGame,
  type WxMiniGameApi,
  type WxRewardedVideoAd
} from '../platform/wxAdapter.ts';
import { incrementTotalRoundsPlayed, readTotalRoundsPlayed } from '../utils/storage.ts';

const AD_FONT_FAMILY =
  "-apple-system, 'PingFang SC', 'Hiragino Sans GB', 'Microsoft YaHei', 'Helvetica Neue', sans-serif";

export type AdPlacement = RewardedAdPlacement | 'stabilize' | 'laser';

export interface AdRewardContext {
  floorsBuilt?: number;
}

export interface InterstitialContext {
  completedRounds: number;
  watchedRewardedThisRound: boolean;
  totalRoundsPlayed?: number;
}

export interface WxInterstitialAd {
  show(): Promise<void>;
  load?(): Promise<void>;
  onLoad?(cb: () => void): void;
  onError?(cb: (err: unknown) => void): void;
  onClose?(cb: () => void): void;
  destroy?(): void;
}

export interface WxCustomAdStyle {
  left: number;
  top: number;
  width?: number;
  fixed?: boolean;
}

export interface WxCustomAdResizeResult {
  width?: number;
  height?: number;
}

export interface WxCustomAd {
  style?: WxCustomAdStyle;
  show(): Promise<void>;
  hide(): Promise<void> | void;
  destroy?(): void;
  isShow?(): boolean;
  onLoad?(cb: () => void): void;
  onError?(cb: (err: unknown) => void): void;
  onClose?(cb: () => void): void;
  onResize?(cb: (res: WxCustomAdResizeResult) => void): void;
}

interface WxSafeArea {
  top?: number;
  bottom?: number;
  left?: number;
  right?: number;
  width?: number;
  height?: number;
}

interface WxSystemInfoWithSafeArea {
  windowWidth?: number;
  windowHeight?: number;
  safeArea?: WxSafeArea;
}

interface WxAdApiExtended extends WxMiniGameApi {
  getSystemInfoSync?: () => WxSystemInfoWithSafeArea;
  getWindowInfo?: () => WxSystemInfoWithSafeArea;
  createInterstitialAd?: (opts: { adUnitId: string }) => WxInterstitialAd;
  createCustomAd?: (opts: {
    adUnitId: string;
    adIntervals?: number;
    style: WxCustomAdStyle;
  }) => WxCustomAd;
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
    reward: '原位复活 + 塔身立即回正 + 3 层防塌稳定护盾'
  },
  prop_refill: {
    title: '道具补给激励视频',
    reward: '观看完毕立即补充局内战术道具 +2'
  },
  stabilize: {
    title: '道具补给激励视频',
    reward: '观看完毕补充「一键稳楼 +2」'
  },
  laser: {
    title: '道具补给激励视频',
    reward: '观看完毕补充「激光瞄准 +2」'
  },
  reroll: {
    title: '蓝图刷新激励视频',
    reward: '观看完毕立即换一批全新建筑蓝图'
  },
  skin_trial: {
    title: '建筑主题试玩激励视频',
    reward: '免费试用 1 局 + 本局金币收益 +30%'
  },
  double_rent: {
    title: '翻倍收益激励视频',
    reward: '观看完毕立即领取翻倍金币奖励'
  }
};

export function resolveCustomAdUnitId(placement: CustomAdPlacement): string {
  return placement === 'home' ? CUSTOM_AD_UNITS.homeCustomAdId : CUSTOM_AD_UNITS.resultCustomAdId;
}

/**
 * Computes centered, bottom-safe-area-aligned CustomAd coordinates in WeChat logical CSS pixels.
 * Estimates initial height via 20:7 template aspect ratio when actualSize is not yet reported,
 * and recalculates exact left/top on `customAd.onResize`.
 */
export function computeCustomAdStyle(
  windowWidth: number,
  windowHeight: number,
  safeAreaBottom?: number,
  actualSize?: WxCustomAdResizeResult
): WxCustomAdStyle {
  const safeW = Math.max(300, Number.isFinite(windowWidth) ? windowWidth : 375);
  const safeH = Math.max(500, Number.isFinite(windowHeight) ? windowHeight : 667);
  const adWidth = Math.max(240, Math.min(Math.round(safeW - 24), 340));
  const actualWidth =
    typeof actualSize?.width === 'number' && Number.isFinite(actualSize.width) && actualSize.width > 0
      ? actualSize.width
      : adWidth;
  const actualHeight =
    typeof actualSize?.height === 'number' &&
    Number.isFinite(actualSize.height) &&
    actualSize.height > 0
      ? actualSize.height
      : Math.round((actualWidth * 7) / 20);
  const safeBottom =
    typeof safeAreaBottom === 'number' && Number.isFinite(safeAreaBottom) && safeAreaBottom > 0
      ? Math.min(safeH, safeAreaBottom)
      : safeH - 16;
  const left = Math.max(0, Math.round((safeW - actualWidth) / 2));
  const top = Math.max(0, Math.round(safeBottom - actualHeight - 6));
  return { left, top, width: adWidth, fixed: true };
}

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

interface CachedCustomAdEntry {
  ad: WxCustomAd;
  adUnitId: string;
  createFn: NonNullable<WxAdApiExtended['createCustomAd']>;
  visible: boolean;
  inFlightShow: boolean;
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
  private customAdCache = new Map<CustomAdPlacement, CachedCustomAdEntry>();
  private customAdDesired: Record<CustomAdPlacement, boolean> = {
    home: false,
    result: false
  };
  private customAdTokens: Record<CustomAdPlacement, number> = {
    home: 0,
    result: 0
  };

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
    incrementTotalRoundsPlayed();
    return this.completedRounds;
  }

  public getTotalRoundsPlayed(): number {
    return readTotalRoundsPlayed();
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
    this.hideCustomAd(undefined, { destroy: true });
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
    const persistedTotal = readTotalRoundsPlayed();
    const totalRoundsPlayed =
      ctx?.totalRoundsPlayed ?? (persistedTotal > 0 ? persistedTotal : completedRounds);
    const watchedRewardedThisRound =
      ctx?.watchedRewardedThisRound ?? this.watchedRewardedThisRound;
    const now = this.nowFn();

    // Rule 1: Cold start guard (60s)
    if (now - this.sessionStartedAt < INTERSTITIAL_POLICY.coldStartGuardMs) {
      return false;
    }
    // Rule 2: First round exemption (protects brand-new player Round 1 AND session Round 1)
    if (INTERSTITIAL_POLICY.skipFirstRound && (completedRounds <= 1 || totalRoundsPlayed <= 1)) {
      return false;
    }
    // Rule 3: Minimum 75s interval since last impression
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

    this.hideCustomAd(undefined, { destroy: true });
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
   * Displays a low-intrusion bottom-anchored WeChat CustomAd on Home or Result screens.
   * Uses a monotonic generation token + desiredVisible guard so an in-flight `ad.show()`
   * can NEVER pop up over PlayScene or full-screen modals after `hideCustomAd()` was called.
   */
  public async showCustomAd(
    placement: CustomAdPlacement,
    overrideAdUnitId?: string
  ): Promise<boolean> {
    if (this.busy) return false;
    if (!isWeChatMiniGame()) return false;
    const adUnitId = (overrideAdUnitId ?? resolveCustomAdUnitId(placement)).trim();
    if (!adUnitId) return false;

    const wxApi = this.getWxExtended();
    if (!wxApi || typeof wxApi.createCustomAd !== 'function') return false;

    // Ensure the opposite placement is hidden first so two templates never overlap
    const other: CustomAdPlacement = placement === 'home' ? 'result' : 'home';
    this.hideCustomAd(other);

    const token = ++this.customAdTokens[placement];
    this.customAdDesired[placement] = true;

    const entry = this.getOrCreateCustomAd(wxApi, placement, adUnitId);
    if (!entry) {
      this.customAdDesired[placement] = false;
      return false;
    }

    entry.inFlightShow = true;
    try {
      await Promise.resolve(entry.ad.show());
      entry.inFlightShow = false;

      // Critical race guard: if hideCustomAd() was called while ad.show() was loading on WeChat,
      // immediately hide AND destroy the native view so it cannot float over PlayScene or modals!
      if (!this.customAdDesired[placement] || this.customAdTokens[placement] !== token) {
        this.forceDestroyCustomAdEntry(placement, entry);
        return false;
      }

      entry.visible = true;
      return true;
    } catch {
      entry.inFlightShow = false;
      entry.visible = false;
      return false;
    }
  }

  /**
   * Immediately hides one or all cached WeChat CustomAd templates and cancels any in-flight show().
   * Pass `{ destroy: true }` (used by PlayScene, CityScene, and full-screen modals) to tear down
   * the native WeChat UIView completely so iOS can never ghost or re-render it on top of gameplay.
   */
  public hideCustomAd(
    placement?: CustomAdPlacement,
    options?: { destroy?: boolean }
  ): void {
    const targets: CustomAdPlacement[] = placement ? [placement] : ['home', 'result'];
    for (const p of targets) {
      this.customAdDesired[p] = false;
      this.customAdTokens[p] += 1;

      const entry = this.customAdCache.get(p);
      if (!entry) continue;
      const shouldDestroy = Boolean(options?.destroy || entry.inFlightShow);
      entry.visible = false;
      try {
        const res = entry.ad.hide();
        if (res && typeof (res as Promise<void>).catch === 'function') {
          void (res as Promise<void>).catch(() => undefined);
        }
      } catch {
        // Ignore hide errors on unmounted host ads
      }

      if (shouldDestroy) {
        entry.inFlightShow = false;
        try {
          entry.ad.destroy?.();
        } catch {
          // Ignore destroy errors
        }
        this.customAdCache.delete(p);
      }
    }
  }

  public destroyCustomAds(): void {
    this.customAdDesired.home = false;
    this.customAdDesired.result = false;
    this.customAdTokens.home += 1;
    this.customAdTokens.result += 1;
    for (const entry of this.customAdCache.values()) {
      entry.visible = false;
      entry.inFlightShow = false;
      try {
        const res = entry.ad.hide();
        if (res && typeof (res as Promise<void>).catch === 'function') {
          void (res as Promise<void>).catch(() => undefined);
        }
      } catch {
        // Ignore hide errors
      }
      try {
        entry.ad.destroy?.();
      } catch {
        // Ignore destroy errors
      }
    }
    this.customAdCache.clear();
  }

  private forceDestroyCustomAdEntry(
    placement: CustomAdPlacement,
    entry: CachedCustomAdEntry
  ): void {
    entry.visible = false;
    entry.inFlightShow = false;
    try {
      const res = entry.ad.hide();
      if (res && typeof (res as Promise<void>).catch === 'function') {
        void (res as Promise<void>).catch(() => undefined);
      }
    } catch {
      // Ignore hide errors
    }
    try {
      entry.ad.destroy?.();
    } catch {
      // Ignore destroy errors
    }
    if (this.customAdCache.get(placement) === entry) {
      this.customAdCache.delete(placement);
    }
  }

  private getOrCreateCustomAd(
    wxApi: WxAdApiExtended,
    placement: CustomAdPlacement,
    adUnitId: string
  ): CachedCustomAdEntry | null {
    const createFn = wxApi.createCustomAd;
    if (typeof createFn !== 'function') return null;

    const existing = this.customAdCache.get(placement);
    if (existing && existing.createFn === createFn && existing.adUnitId === adUnitId) {
      return existing;
    }
    if (existing) {
      try {
        existing.ad.destroy?.();
      } catch {
        // Ignore cleanup quirk
      }
      this.customAdCache.delete(placement);
    }

    try {
      const readViewport = (): {
        windowWidth: number;
        windowHeight: number;
        safeAreaBottom?: number;
      } => {
        let sysInfo: WxSystemInfoWithSafeArea | undefined;
        let winInfo: WxSystemInfoWithSafeArea | undefined;
        try {
          sysInfo = wxApi.getSystemInfoSync?.();
        } catch {
          // Ignore deprecated/restricted getSystemInfoSync quirks
        }
        try {
          winInfo = wxApi.getWindowInfo?.();
        } catch {
          // Ignore getWindowInfo quirks
        }
        const windowWidth = Number(sysInfo?.windowWidth ?? winInfo?.windowWidth ?? 375) || 375;
        const windowHeight = Number(sysInfo?.windowHeight ?? winInfo?.windowHeight ?? 667) || 667;
        const safeAreaBottom = sysInfo?.safeArea?.bottom ?? winInfo?.safeArea?.bottom;
        return { windowWidth, windowHeight, safeAreaBottom };
      };

      const vp = readViewport();
      const style = computeCustomAdStyle(vp.windowWidth, vp.windowHeight, vp.safeAreaBottom);
      // Omit adIntervals so WeChat iOS never auto-refreshes a hidden template ad back on screen
      const ad = createFn({
        adUnitId,
        style
      });
      const entry: CachedCustomAdEntry = {
        ad,
        adUnitId,
        createFn,
        visible: false,
        inFlightShow: false
      };
      ad.onLoad?.(() => {
        if (!this.customAdDesired[placement]) {
          this.forceDestroyCustomAdEntry(placement, entry);
        }
      });
      ad.onResize?.((size) => {
        if (!this.customAdDesired[placement]) {
          this.forceDestroyCustomAdEntry(placement, entry);
          return;
        }
        try {
          const curVp = readViewport();
          const next = computeCustomAdStyle(
            curVp.windowWidth,
            curVp.windowHeight,
            curVp.safeAreaBottom,
            size
          );
          if (ad.style) {
            ad.style.left = next.left;
            ad.style.top = next.top;
          }
        } catch {
          // Never allow resize callback errors to disrupt gameplay or UI
        }
      });
      ad.onError?.(() => {
        entry.visible = false;
      });
      ad.onClose?.(() => {
        entry.visible = false;
      });
      this.customAdCache.set(placement, entry);
      return entry;
    } catch {
      return null;
    }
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
    this.destroyCustomAds();
    this.customAdDesired = { home: false, result: false };
    this.customAdTokens = { home: 0, result: 0 };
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
