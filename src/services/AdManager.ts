import { bgmEngine } from '../audio/bgmEngine.ts';
import { getWx, isWeChatMiniGame, type WxRewardedVideoAd } from '../platform/wxAdapter.ts';

const AD_FONT_FAMILY =
  "-apple-system, 'PingFang SC', 'Hiragino Sans GB', 'Microsoft YaHei', 'Helvetica Neue', sans-serif";

export type AdPlacement = 'revive' | 'stabilize' | 'laser';

export interface AdRewardContext {
  floorsBuilt?: number;
}

export const WX_SHARE_FALLBACK_DELAY_MS = 800;

interface MiniGameBridge {
  createRewardedVideoAd?: (opts: { adUnitId: string }) => WxRewardedVideoAd;
}

declare global {
  interface Window {
    tt?: MiniGameBridge;
  }
}

// Configure real WeChat Mini-Game Ad Unit ID before enabling traffic monetization
export const WX_REWARDED_AD_UNIT_ID = '';

// Optional per-placement overrides
const AD_UNIT_IDS: Record<'wx' | 'tt', Record<AdPlacement, string>> = {
  wx: {
    revive: '',
    stabilize: '',
    laser: ''
  },
  tt: {
    revive: '',
    stabilize: '',
    laser: ''
  }
};

const PLACEMENT_TITLES: Record<AdPlacement, { title: string; reward: string }> = {
  revive: {
    title: '高空救援激励视频',
    reward: '观看完毕立即复活并恢复 1 颗心'
  },
  stabilize: {
    title: '道具补给激励视频',
    reward: '观看完毕补充「一键稳楼 ×1」'
  },
  laser: {
    title: '道具补给激励视频',
    reward: '观看完毕补充「激光瞄准 ×1」'
  }
};

function buildShareFallbackTitle(scene: AdPlacement, floorsBuilt: number): string {
  const floors = Math.max(0, Math.floor(floorsBuilt));
  if (scene === 'revive') {
    return floors > 0
      ? `我刚盖到 ${floors} 层！快来帮我稳住这栋摩天大楼`
      : '我在《高空叠楼大师》盖摩天大楼！快来帮我稳住它';
  }
  if (scene === 'stabilize') {
    return floors > 0
      ? `我刚盖到 ${floors} 层大楼快晃倒了！快来帮我一键稳楼`
      : '我在《高空叠楼大师》盖高楼！快来帮我稳住大楼';
  }
  return floors > 0
    ? `我刚盖到 ${floors} 层！快来帮我解锁激光精准瞄准`
    : '我在《高空叠楼大师》挑战精准叠楼！快来一起比拼';
}

class AdManager {
  private busy = false;

  public isShowing(): boolean {
    return this.busy;
  }

  public isShareFallbackMode(scene: AdPlacement = 'revive'): boolean {
    if (!isWeChatMiniGame()) return false;
    const wxApi = getWx();
    const wxUnitId = AD_UNIT_IDS.wx[scene] || WX_REWARDED_AD_UNIT_ID;
    return !(typeof wxApi?.createRewardedVideoAd === 'function' && Boolean(wxUnitId));
  }

  public async showRewardedVideo(
    scene: AdPlacement,
    context?: AdRewardContext
  ): Promise<boolean> {
    if (this.busy) return false;
    this.busy = true;

    try {
      try {
        bgmEngine.setAdPaused(true);
      } catch {
        // Ignore audio pause quirks
      }

      // 1. WeChat Mini-Game Hook: wx.createRewardedVideoAd (or share fallback when adUnitId is empty)
      if (isWeChatMiniGame()) {
        const wxApi = getWx();
        const wxUnitId = AD_UNIT_IDS.wx[scene] || WX_REWARDED_AD_UNIT_ID;
        if (typeof wxApi?.createRewardedVideoAd === 'function' && wxUnitId) {
          return await this.playMiniGameAd(wxApi.createRewardedVideoAd, wxUnitId);
        }

        // Unconfigured WX_REWARDED_AD_UNIT_ID: launch viral WeChat share & grant reward after 800ms
        try {
          wxApi?.shareAppMessage?.({
            title: buildShareFallbackTitle(scene, context?.floorsBuilt ?? 0)
          });
        } catch {
          // Ignore share dialog cancel/quirk and still fulfill free fallback reward
        }
        await new Promise<void>((resolve) => {
          setTimeout(resolve, WX_SHARE_FALLBACK_DELAY_MS);
        });
        return true;
      }

      // 2. Douyin (ByteDance) Mini-Game Hook: tt.createRewardedVideoAd
      const ttApi = typeof window !== 'undefined' ? window.tt : undefined;
      const ttUnitId = AD_UNIT_IDS.tt[scene];
      if (ttApi?.createRewardedVideoAd && ttUnitId) {
        return await this.playMiniGameAd(ttApi.createRewardedVideoAd, ttUnitId);
      }

      // 3. H5 / Web Preview Mock Overlay (1.5s sleek simulated rewarded video)
      return await this.playWebMockOverlay(scene);
    } finally {
      try {
        bgmEngine.setAdPaused(false);
      } catch {
        // Ignore audio resume quirks
      }
      this.busy = false;
    }
  }

  private playMiniGameAd(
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
    });
  }

  private playWebMockOverlay(scene: AdPlacement): Promise<boolean> {
    if (typeof document === 'undefined') return Promise.resolve(true);

    const copy = PLACEMENT_TITLES[scene];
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
