import assert from 'node:assert/strict';
import test from 'node:test';
import { soundEngine } from '../audio/soundEngine.ts';
import {
  CUSTOM_AD_UNITS,
  INTERSTITIAL_AD_UNIT,
  INTERSTITIAL_POLICY,
  REWARDED_AD_UNITS
} from '../config/adConfig.ts';
import {
  activateTrialTheme,
  clearTrialTheme,
  getEffectiveThemeId,
  getSelectedThemeId,
  getTrialThemeId,
  getUnlockedThemeIds,
  setSelectedThemeId
} from '../data/themes.ts';
import {
  adManager,
  computeCustomAdStyle,
  resolveRewardedAdUnitId
} from './AdManager.ts';

interface MockRewardedAdHandle {
  adUnitId: string;
  onCloseBindCount: number;
  onErrorBindCount: number;
  loadCount: number;
  showCount: number;
  nextShowRejects: boolean;
  nextLoadRejects: boolean;
  triggerClose: (res?: { isEnded?: boolean }) => void;
  triggerError: (err: unknown) => void;
}

interface MockInterstitialHandle {
  adUnitId: string;
  onCloseBindCount: number;
  onErrorBindCount: number;
  showCount: number;
  nextShowRejects: unknown;
  triggerClose: () => void;
  triggerError: (err: unknown) => void;
}

function createMockWxEnv() {
  const rewardedByUnit = new Map<string, MockRewardedAdHandle>();
  const rewardedCreateCalls: string[] = [];
  const interstitialCreateCalls: string[] = [];
  const toasts: string[] = [];
  let interstitialHandle: MockInterstitialHandle | null = null;

  const wxMock = {
    createCanvas: () => ({ width: 10, height: 10, getContext: () => ({}) }),
    showToast: (opts: { title: string }) => {
      toasts.push(opts.title);
    },
    createRewardedVideoAd: ({ adUnitId }: { adUnitId: string }) => {
      rewardedCreateCalls.push(adUnitId);
      let closeCb: ((res?: { isEnded?: boolean }) => void) | null = null;
      let errorCb: ((err: unknown) => void) | null = null;

      const handle: MockRewardedAdHandle = {
        adUnitId,
        onCloseBindCount: 0,
        onErrorBindCount: 0,
        loadCount: 0,
        showCount: 0,
        nextShowRejects: false,
        nextLoadRejects: false,
        triggerClose: (res) => closeCb?.(res),
        triggerError: (err) => errorCb?.(err)
      };
      rewardedByUnit.set(adUnitId, handle);

      return {
        onClose: (cb: (res?: { isEnded?: boolean }) => void) => {
          handle.onCloseBindCount += 1;
          closeCb = cb;
        },
        onError: (cb: (err: unknown) => void) => {
          handle.onErrorBindCount += 1;
          errorCb = cb;
        },
        load: () => {
          handle.loadCount += 1;
          if (handle.nextLoadRejects) {
            handle.nextLoadRejects = false;
            return Promise.reject({ errCode: 1004, errMsg: 'no fill' });
          }
          return Promise.resolve();
        },
        show: () => {
          handle.showCount += 1;
          if (handle.nextShowRejects) {
            handle.nextShowRejects = false;
            return Promise.reject({ errCode: 1004, errMsg: 'need load' });
          }
          return Promise.resolve();
        }
      };
    },
    createInterstitialAd: ({ adUnitId }: { adUnitId: string }) => {
      interstitialCreateCalls.push(adUnitId);
      let closeCb: (() => void) | null = null;
      let errorCb: ((err: unknown) => void) | null = null;

      const handle: MockInterstitialHandle = {
        adUnitId,
        onCloseBindCount: 0,
        onErrorBindCount: 0,
        showCount: 0,
        nextShowRejects: null,
        triggerClose: () => closeCb?.(),
        triggerError: (err) => errorCb?.(err)
      };
      interstitialHandle = handle;

      return {
        onClose: (cb: () => void) => {
          handle.onCloseBindCount += 1;
          closeCb = cb;
        },
        onError: (cb: (err: unknown) => void) => {
          handle.onErrorBindCount += 1;
          errorCb = cb;
        },
        show: () => {
          handle.showCount += 1;
          if (handle.nextShowRejects) {
            const err = handle.nextShowRejects;
            handle.nextShowRejects = null;
            return Promise.reject(err);
          }
          return Promise.resolve();
        }
      };
    }
  };

  const mockGlobal = globalThis as unknown as Record<string, unknown>;
  const prevGameGlobal = Object.getOwnPropertyDescriptor(mockGlobal, 'GameGlobal');
  const prevWindow = Object.getOwnPropertyDescriptor(mockGlobal, 'window');

  const fakeWindow: Record<string, unknown> = { wx: wxMock };
  Object.defineProperty(mockGlobal, 'GameGlobal', {
    value: fakeWindow,
    writable: true,
    configurable: true
  });
  Object.defineProperty(mockGlobal, 'window', {
    value: fakeWindow,
    writable: true,
    configurable: true
  });

  const restore = () => {
    adManager.__resetForTest();
    if (prevGameGlobal) {
      Object.defineProperty(mockGlobal, 'GameGlobal', prevGameGlobal);
    } else {
      delete mockGlobal.GameGlobal;
    }
    if (prevWindow) {
      Object.defineProperty(mockGlobal, 'window', prevWindow);
    } else {
      delete mockGlobal.window;
    }
  };

  return {
    rewardedByUnit,
    rewardedCreateCalls,
    interstitialCreateCalls,
    getInterstitialHandle: () => interstitialHandle,
    toasts,
    restore
  };
}

function flushMicrotasks(): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, 0));
}

test('all rewarded placements route to exact verified WeChat adUnitIds', async () => {
  const env = createMockWxEnv();
  try {
    adManager.__resetForTest();

    assert.equal(resolveRewardedAdUnitId('revive'), 'adunit-d243d892483adbd5');
    assert.equal(resolveRewardedAdUnitId('reroll'), 'adunit-5b582e8e207f7991');
    assert.equal(resolveRewardedAdUnitId('prop_refill'), 'adunit-f7e579fb639cec25');
    assert.equal(resolveRewardedAdUnitId('stabilize'), 'adunit-f7e579fb639cec25');
    assert.equal(resolveRewardedAdUnitId('laser'), 'adunit-f7e579fb639cec25');
    assert.equal(resolveRewardedAdUnitId('skin_trial'), 'adunit-3cd3966464a403aa');
    assert.equal(resolveRewardedAdUnitId('double_rent'), 'adunit-3cd3966464a403aa');

    assert.equal(adManager.isRealRewardedAdEnabled('revive'), true);
    assert.equal(adManager.isFreeFallbackMode('revive'), false);

    const placements = ['revive', 'reroll', 'prop_refill', 'skin_trial', 'double_rent'] as const;
    for (const p of placements) {
      const promise = adManager.showRewardedVideo(p);
      await flushMicrotasks();
      const unitId = REWARDED_AD_UNITS[p];
      const handle = env.rewardedByUnit.get(unitId);
      assert.ok(handle, `Expected mocked rewarded ad for ${p} (${unitId})`);
      handle.triggerClose({ isEnded: true });
      const rewarded = await promise;
      assert.equal(rewarded, true);
    }

    // skin_trial and double_rent share the same singleton adUnitId, so only 4 distinct instances created
    assert.deepEqual(env.rewardedCreateCalls, [
      'adunit-d243d892483adbd5',
      'adunit-5b582e8e207f7991',
      'adunit-f7e579fb639cec25',
      'adunit-3cd3966464a403aa'
    ]);
  } finally {
    env.restore();
  }
});

test('rewarded video handles isEnded true/false, show->load->show retry, and double failure gracefully', async () => {
  const env = createMockWxEnv();
  try {
    adManager.__resetForTest();

    // 1. Early close (isEnded: false) -> resolves false + toast + does NOT mark watchedRewardedThisRound
    const pEarly = adManager.showRewardedVideo('revive');
    await flushMicrotasks();
    const handle = env.rewardedByUnit.get(REWARDED_AD_UNITS.revive)!;
    handle.triggerClose({ isEnded: false });
    assert.equal(await pEarly, false);
    assert.equal(adManager.isShowing(), false);
    assert.equal(adManager.hasWatchedRewardedThisRound(), false);
    assert.equal(env.toasts[env.toasts.length - 1], '完整观看视频即可获得奖励');

    // 2. First show() rejects -> auto retries load().then(show()) -> completes -> resolves true
    handle.nextShowRejects = true;
    const pRetry = adManager.showRewardedVideo('revive');
    await flushMicrotasks();
    assert.equal(handle.loadCount, 1);
    assert.equal(handle.showCount, 3); // 1 (early) + 1 (failed) + 1 (retry)
    handle.triggerClose({ isEnded: true });
    assert.equal(await pRetry, true);
    assert.equal(adManager.hasWatchedRewardedThisRound(), true);

    // 3. Double failure (show rejects + load rejects) -> resolves false + toast + lock released
    handle.nextShowRejects = true;
    handle.nextLoadRejects = true;
    const pFail = adManager.showRewardedVideo('revive');
    assert.equal(await pFail, false);
    assert.equal(adManager.isShowing(), false);
    assert.equal(env.toasts[env.toasts.length - 1], '暂无可用广告，请稍后再试');
  } finally {
    env.restore();
  }
});

test('singleton rewarded ad binds onClose once across repeated calls and blocks concurrent re-entry', async () => {
  const env = createMockWxEnv();
  try {
    adManager.__resetForTest();

    // First call + concurrent second call while first is active
    const p1 = adManager.showRewardedVideo('reroll');
    const pConcurrent = adManager.showRewardedVideo('reroll');
    assert.equal(await pConcurrent, false, 'Concurrent call must immediately return false');

    await flushMicrotasks();
    const handle = env.rewardedByUnit.get(REWARDED_AD_UNITS.reroll)!;
    assert.equal(handle.showCount, 1);
    handle.triggerClose({ isEnded: true });
    assert.equal(await p1, true);

    // Call 2 & 3 on same placement must reuse exact same singleton with 1 onClose / 1 onError bind
    const p2 = adManager.showRewardedVideo('reroll');
    await flushMicrotasks();
    handle.triggerClose({ isEnded: true });
    assert.equal(await p2, true);

    const p3 = adManager.showRewardedVideo('reroll');
    await flushMicrotasks();
    handle.triggerClose({ isEnded: false });
    assert.equal(await p3, false);

    assert.equal(env.rewardedCreateCalls.length, 1);
    assert.equal(handle.onCloseBindCount, 1);
    assert.equal(handle.onErrorBindCount, 1);
  } finally {
    env.restore();
  }
});

test('ad lifecycle pairs soundEngine.pauseForAd/resumeFromAd and respects user mute state', async () => {
  const env = createMockWxEnv();
  const prevCtx = (soundEngine as unknown as { ctx: AudioContext | null }).ctx;
  const prevMuted = soundEngine.isMuted();

  let suspendCalls = 0;
  let resumeCalls = 0;
  const mockAudioCtx = {
    state: 'running',
    suspend: () => {
      suspendCalls += 1;
      mockAudioCtx.state = 'suspended';
      return Promise.resolve();
    },
    resume: () => {
      resumeCalls += 1;
      mockAudioCtx.state = 'running';
      return Promise.resolve();
    }
  };

  try {
    adManager.__resetForTest();
    soundEngine.setMuted(false);
    (soundEngine as unknown as { ctx: AudioContext | null }).ctx =
      mockAudioCtx as unknown as AudioContext;

    // 1. Unmuted user: pauseForAd suspends, resumeFromAd resumes on close
    const p1 = adManager.showRewardedVideo('prop_refill');
    assert.equal(soundEngine.isAdPaused(), true);
    assert.equal(suspendCalls, 1);

    await flushMicrotasks();
    const handle = env.rewardedByUnit.get(REWARDED_AD_UNITS.prop_refill)!;
    handle.triggerClose({ isEnded: true });
    assert.equal(await p1, true);
    assert.equal(soundEngine.isAdPaused(), false);
    assert.equal(resumeCalls, 1);

    // 2. Failure path still restores audio cleanly
    handle.nextShowRejects = true;
    handle.nextLoadRejects = true;
    const pErr = adManager.showRewardedVideo('prop_refill');
    assert.equal(await pErr, false);
    assert.equal(soundEngine.isAdPaused(), false);
    assert.equal(resumeCalls, 2);

    // 3. Muted user: resumeFromAd must NOT unmute or force-resume AudioContext
    soundEngine.setMuted(true);
    mockAudioCtx.state = 'suspended';
    const resumeBefore = resumeCalls;
    const pMuted = adManager.showRewardedVideo('prop_refill');
    await flushMicrotasks();
    handle.triggerClose({ isEnded: true });
    assert.equal(await pMuted, true);
    assert.equal(soundEngine.isMuted(), true);
    assert.equal(soundEngine.isAdPaused(), false);
    assert.equal(resumeCalls, resumeBefore);
  } finally {
    soundEngine.setMuted(prevMuted);
    (soundEngine as unknown as { ctx: AudioContext | null }).ctx = prevCtx;
    env.restore();
  }
});

test('interstitial ad enforces all 5 frequency rules, waits for onClose, and swallows SDK errors', async () => {
  const env = createMockWxEnv();
  let now = 1_000_000;

  try {
    adManager.__resetForTest({ nowFn: () => now, sessionStartedAt: now });
    adManager.preloadInterstitial();
    assert.deepEqual(env.interstitialCreateCalls, [INTERSTITIAL_AD_UNIT]);

    const handle = env.getInterstitialHandle()!;
    assert.equal(handle.onCloseBindCount, 1);
    assert.equal(handle.onErrorBindCount, 1);

    // Rule 1: Cold start < 60s -> skipped
    now += INTERSTITIAL_POLICY.coldStartGuardMs - 1000;
    assert.equal(
      await adManager.tryShowInterstitial({ completedRounds: 2, watchedRewardedThisRound: false }),
      false
    );
    assert.equal(handle.showCount, 0);

    // Pass 60s cold start
    now += 2000;

    // Rule 2: First round (completedRounds <= 1) -> skipped
    assert.equal(
      await adManager.tryShowInterstitial({ completedRounds: 1, watchedRewardedThisRound: false }),
      false
    );
    assert.equal(handle.showCount, 0);

    // Rule 5: Watched rewarded video this round -> skipped
    assert.equal(
      await adManager.tryShowInterstitial({ completedRounds: 2, watchedRewardedThisRound: true }),
      false
    );
    assert.equal(handle.showCount, 0);

    // Eligible on round 2 -> shows and waits for onClose before resolving!
    let settled = false;
    const showPromise = adManager
      .tryShowInterstitial({ completedRounds: 2, watchedRewardedThisRound: false })
      .then((res) => {
        settled = true;
        return res;
      });
    await flushMicrotasks();
    assert.equal(handle.showCount, 1);
    assert.equal(settled, false, 'Interstitial must wait for onClose so next round does not start underneath');
    assert.equal(soundEngine.isAdPaused(), true);

    handle.triggerClose();
    assert.equal(await showPromise, true);
    assert.equal(soundEngine.isAdPaused(), false);

    // Rule 3: Within 120s cooldown (even if +2 rounds) -> skipped
    now += INTERSTITIAL_POLICY.minIntervalMs - 5000;
    assert.equal(
      await adManager.tryShowInterstitial({ completedRounds: 4, watchedRewardedThisRound: false }),
      false
    );
    assert.equal(handle.showCount, 1);

    // Pass 120s cooldown
    now += 10_000;

    // Rule 4: Only +1 round since last show (round 3 - round 2 = 1 < 2) -> skipped
    assert.equal(
      await adManager.tryShowInterstitial({ completedRounds: 3, watchedRewardedThisRound: false }),
      false
    );
    assert.equal(handle.showCount, 1);

    // Eligible again at round 4, simulate WeChat frequency error (2004) -> silent false & audio restored
    handle.nextShowRejects = { errCode: 2004, errMsg: 'frequency limit' };
    assert.equal(
      await adManager.tryShowInterstitial({ completedRounds: 4, watchedRewardedThisRound: false }),
      false
    );
    assert.equal(adManager.isShowing(), false);
    assert.equal(soundEngine.isAdPaused(), false);
  } finally {
    env.restore();
  }
});

test('1-round skin trial stays strictly in-memory, activates cleanly, and reverts on clearTrialTheme', () => {
  const store = new Map<string, string>();
  const mockGlobal = globalThis as unknown as Record<string, unknown>;
  const prevWindow = Object.getOwnPropertyDescriptor(mockGlobal, 'window');
  const prevGameGlobal = Object.getOwnPropertyDescriptor(mockGlobal, 'GameGlobal');

  try {
    const fakeLocalStorage = {
      getItem: (k: string) => store.get(k) ?? null,
      setItem: (k: string, v: string) => store.set(k, String(v)),
      removeItem: (k: string) => store.delete(k)
    };
    Object.defineProperty(mockGlobal, 'window', {
      value: { localStorage: fakeLocalStorage },
      writable: true,
      configurable: true
    });
    delete mockGlobal.GameGlobal;

    clearTrialTheme();
    assert.equal(getSelectedThemeId(), 'modern');
    assert.equal(getEffectiveThemeId(), 'modern');
    assert.equal(getUnlockedThemeIds().has('cyber_neon'), false);

    // Cannot start trial on already-unlocked default theme
    assert.equal(activateTrialTheme('modern'), false);

    // Activate 1-round trial on locked theme
    assert.equal(activateTrialTheme('cyber_neon'), true);
    assert.equal(getTrialThemeId(), 'cyber_neon');
    assert.equal(getEffectiveThemeId(), 'cyber_neon');

    // Permanent storage & unlock set must remain completely unpolluted
    assert.equal(getSelectedThemeId(), 'modern');
    assert.equal(getUnlockedThemeIds().has('cyber_neon'), false);
    assert.equal(store.get('sky_tower_themes_unlocked_v1') ?? '', '');

    // Clearing trial at end of round restores permanent equipped skin
    clearTrialTheme();
    assert.equal(getTrialThemeId(), null);
    assert.equal(getEffectiveThemeId(), 'modern');

    // Selecting an unlocked theme also clears any active trial
    assert.equal(activateTrialTheme('sunset_amber'), true);
    assert.equal(setSelectedThemeId('modern'), true);
    assert.equal(getTrialThemeId(), null);
  } finally {
    clearTrialTheme();
    if (prevWindow) {
      Object.defineProperty(mockGlobal, 'window', prevWindow);
    } else {
      delete mockGlobal.window;
    }
    if (prevGameGlobal) {
      Object.defineProperty(mockGlobal, 'GameGlobal', prevGameGlobal);
    } else {
      delete mockGlobal.GameGlobal;
    }
  }
});

test('V2.3 interstitial policy enforces 75s cooldown and lifetime Round 1 protection', async () => {
  const env = createMockWxEnv();
  let now = 2_000_000;
  try {
    assert.equal(INTERSTITIAL_POLICY.minIntervalMs, 75_000);
    adManager.__resetForTest({ nowFn: () => now, sessionStartedAt: now });
    now += INTERSTITIAL_POLICY.coldStartGuardMs + 5000;

    // Brand-new player's Round 1 (totalRoundsPlayed = 1) must NEVER show interstitial
    assert.equal(
      await adManager.tryShowInterstitial({
        completedRounds: 2,
        totalRoundsPlayed: 1,
        watchedRewardedThisRound: false
      }),
      false
    );

    // From Round 2 onward, eligible -> shows
    const p1 = adManager.tryShowInterstitial({
      completedRounds: 2,
      totalRoundsPlayed: 2,
      watchedRewardedThisRound: false
    });
    await flushMicrotasks();
    env.getInterstitialHandle()!.triggerClose();
    assert.equal(await p1, true);

    // Within 75s cooldown -> blocked
    now += 74_000;
    assert.equal(
      await adManager.tryShowInterstitial({
        completedRounds: 4,
        totalRoundsPlayed: 4,
        watchedRewardedThisRound: false
      }),
      false
    );

    // After 75s cooldown + 2 rounds -> eligible again
    now += 2_000;
    const p2 = adManager.tryShowInterstitial({
      completedRounds: 4,
      totalRoundsPlayed: 4,
      watchedRewardedThisRound: false
    });
    await flushMicrotasks();
    env.getInterstitialHandle()!.triggerClose();
    assert.equal(await p2, true);
  } finally {
    env.restore();
  }
});

test('V2.3.1 CustomAd centers horizontally, respects safeArea.bottom, and repositions on onResize', async () => {
  assert.equal(CUSTOM_AD_UNITS.homeCustomAdId, 'adunit-1f128cfaa4fe2a2f');
  assert.equal(CUSTOM_AD_UNITS.resultCustomAdId, 'adunit-675c5523e4d03b9d');

  // iPhone 15 viewport: windowWidth=390, windowHeight=844, safeArea.bottom=810
  // adWidth = min(390-24, 340) = 340, estHeight = round(340*7/20) = 119
  // left = round((390 - 340)/2) = 25, top = round(810 - 119 - 6) = 685
  const style = computeCustomAdStyle(390, 844, 810);
  assert.equal(style.width, 340);
  assert.equal(style.left, 25);
  assert.equal(style.top, 685);

  // Fallback when safeArea.bottom omitted -> uses windowHeight - 16
  const fallbackStyle = computeCustomAdStyle(375, 667);
  assert.equal(fallbackStyle.width, 340);
  assert.equal(fallbackStyle.left, Math.round((375 - 340) / 2));
  assert.equal(fallbackStyle.top, 667 - 16 - Math.round((340 * 7) / 20) - 6);

  const created: Array<{
    adUnitId: string;
    style: { left: number; top: number; width?: number };
    triggerResize?: (res: { width?: number; height?: number }) => void;
  }> = [];
  let showCalls = 0;
  let hideCalls = 0;
  const mockGlobal = globalThis as unknown as Record<string, unknown>;
  const prevGameGlobal = Object.getOwnPropertyDescriptor(mockGlobal, 'GameGlobal');
  const prevWindow = Object.getOwnPropertyDescriptor(mockGlobal, 'window');

  try {
    const fakeWx = {
      createCanvas: () => ({ width: 10, height: 10, getContext: () => ({}) }),
      getSystemInfoSync: () => ({
        windowWidth: 390,
        windowHeight: 844,
        safeArea: { bottom: 810 }
      }),
      createCustomAd: (opts: {
        adUnitId: string;
        style: { left: number; top: number; width?: number };
      }) => {
        const adStyle = { ...opts.style };
        let resizeCb: ((res: { width?: number; height?: number }) => void) | null = null;
        const record: {
          adUnitId: string;
          style: { left: number; top: number; width?: number };
          triggerResize?: (res: { width?: number; height?: number }) => void;
        } = {
          adUnitId: opts.adUnitId,
          style: adStyle,
          triggerResize: (res) => resizeCb?.(res)
        };
        created.push(record);
        return {
          style: adStyle,
          show: () => {
            showCalls += 1;
            return Promise.resolve();
          },
          hide: () => {
            hideCalls += 1;
            return Promise.resolve();
          },
          onResize: (cb: (res: { width?: number; height?: number }) => void) => {
            resizeCb = cb;
          },
          onError: () => {},
          onClose: () => {},
          destroy: () => {}
        };
      }
    };
    Object.defineProperty(mockGlobal, 'GameGlobal', {
      value: { wx: fakeWx },
      configurable: true,
      writable: true
    });
    Object.defineProperty(mockGlobal, 'window', {
      value: { wx: fakeWx },
      configurable: true,
      writable: true
    });
    adManager.__resetForTest();

    // Empty override silently skips without creating any ad
    assert.equal(await adManager.showCustomAd('home', ''), false);
    assert.equal(created.length, 0);

    // Home & Result CustomAds use exact verified WeChat adUnitIds and auto-hide opposite placement
    assert.equal(await adManager.showCustomAd('home'), true);
    assert.equal(created.length, 1);
    assert.equal(created[0].adUnitId, 'adunit-1f128cfaa4fe2a2f');
    assert.equal(created[0].style.left, 25);
    assert.equal(created[0].style.top, 685);
    assert.equal(showCalls, 1);

    // Simulate WeChat onResize returning actual rendered size (332 x 124) -> re-centers & lifts cleanly
    created[0].triggerResize?.({ width: 332, height: 124 });
    assert.equal(created[0].style.left, Math.round((390 - 332) / 2)); // 29
    assert.equal(created[0].style.top, Math.round(810 - 124 - 6)); // 680

    assert.equal(await adManager.showCustomAd('result'), true);
    assert.equal(created.length, 2);
    assert.equal(created[1].adUnitId, 'adunit-675c5523e4d03b9d');
    assert.equal(showCalls, 2);
    assert.equal(hideCalls, 1); // switching to result automatically hid home

    adManager.hideCustomAd();
    assert.equal(hideCalls, 3);
  } finally {
    adManager.__resetForTest();
    if (prevGameGlobal) {
      Object.defineProperty(mockGlobal, 'GameGlobal', prevGameGlobal);
    } else {
      delete mockGlobal.GameGlobal;
    }
    if (prevWindow) {
      Object.defineProperty(mockGlobal, 'window', prevWindow);
    } else {
      delete mockGlobal.window;
    }
  }
});

test('CustomAd cancels in-flight show() and suppresses late onLoad/onResize when hideCustomAd is called first', async () => {
  const hooks: {
    resolveShow: (() => void) | null;
    onLoadCb: (() => void) | null;
    onResizeCb: ((res: { width?: number; height?: number }) => void) | null;
  } = {
    resolveShow: null,
    onLoadCb: null,
    onResizeCb: null
  };
  let hideCalls = 0;
  let destroyCalls = 0;

  const mockGlobal = globalThis as unknown as Record<string, unknown>;
  const prevGameGlobal = Object.getOwnPropertyDescriptor(mockGlobal, 'GameGlobal');
  const prevWindow = Object.getOwnPropertyDescriptor(mockGlobal, 'window');

  try {
    const fakeWx = {
      createCanvas: () => ({ width: 10, height: 10, getContext: () => ({}) }),
      getWindowInfo: () => ({
        windowWidth: 390,
        windowHeight: 844,
        safeArea: { bottom: 810 }
      }),
      createCustomAd: (opts: { adUnitId: string; style: { left: number; top: number } }) => {
        const style = { ...opts.style };
        return {
          style,
          show: () =>
            new Promise<void>((resolve) => {
              hooks.resolveShow = resolve;
            }),
          hide: () => {
            hideCalls += 1;
            return Promise.resolve();
          },
          destroy: () => {
            destroyCalls += 1;
          },
          onLoad: (cb: () => void) => {
            hooks.onLoadCb = cb;
          },
          onResize: (cb: (res: { width?: number; height?: number }) => void) => {
            hooks.onResizeCb = cb;
          },
          onError: () => {},
          onClose: () => {}
        };
      }
    };
    Object.defineProperty(mockGlobal, 'GameGlobal', {
      value: { wx: fakeWx },
      configurable: true,
      writable: true
    });
    Object.defineProperty(mockGlobal, 'window', {
      value: { wx: fakeWx },
      configurable: true,
      writable: true
    });
    adManager.__resetForTest();

    // 1. MenuScene starts async showCustomAd('home'), user immediately taps Play -> hideCustomAd({ destroy: true })
    const pendingShow = adManager.showCustomAd('home');
    adManager.hideCustomAd(undefined, { destroy: true });
    assert.equal(hideCalls, 1);
    assert.equal(destroyCalls, 1);

    // 2. Moments later WeChat's pending show() finally resolves during PlayScene -> MUST force-hide & destroy!
    hooks.resolveShow?.();
    const shown = await pendingShow;
    assert.equal(shown, false);
    assert.ok(hideCalls >= 2, 'Stale resolved show() must immediately call hide() again');
    assert.ok(destroyCalls >= 2, 'Stale resolved show() must immediately call destroy() again');

    // 3. Even if WeChat fires a late onLoad or onResize callback, it must stay suppressed and force-destroyed
    const hidesBeforeLate = hideCalls;
    hooks.onLoadCb?.();
    hooks.onResizeCb?.({ width: 340, height: 120 });
    assert.ok(hideCalls > hidesBeforeLate, 'Late onLoad/onResize while hidden must trigger hide()');
  } finally {
    adManager.__resetForTest();
    if (prevGameGlobal) {
      Object.defineProperty(mockGlobal, 'GameGlobal', prevGameGlobal);
    } else {
      delete mockGlobal.GameGlobal;
    }
    if (prevWindow) {
      Object.defineProperty(mockGlobal, 'window', prevWindow);
    } else {
      delete mockGlobal.window;
    }
  }
});
