import assert from 'node:assert/strict';
import test from 'node:test';
import { bgmEngine } from '../audio/bgmEngine.ts';
import { connectAudioChain, safeResumeAudioContext, soundEngine } from '../audio/soundEngine.ts';
import { adManager, WX_SHARE_FALLBACK_DELAY_MS } from '../services/AdManager.ts';
import { refreshCanvasTexture } from '../utils/canvasTexture.ts';
import {
  __resetWxAdapterForTest,
  getPrimaryCanvas,
  getTopSafeInset,
  getWxViewportMetrics,
  installWxAdapter,
  safeDefine,
  sharePosterCanvas
} from './wxAdapter.ts';

function makeReadOnlyGetter(obj: Record<string, unknown>, key: string, value: unknown): void {
  Object.defineProperty(obj, key, {
    get: () => value,
    enumerable: true,
    configurable: false
  });
}

test('installWxAdapter survives getter-only DevTools globals and skips deprecated getSystemInfoSync', () => {
  __resetWxAdapterForTest();

  const mockGlobal = globalThis as unknown as Record<string, unknown>;
  const prevGameGlobal = Object.getOwnPropertyDescriptor(mockGlobal, 'GameGlobal');

  try {
    // Simulate Chromium DevTools #<Window> where window/self/document/navigator/location are getter-only
    const fakeWindow: Record<string, unknown> = {};
    makeReadOnlyGetter(fakeWindow, 'window', fakeWindow);
    makeReadOnlyGetter(fakeWindow, 'self', fakeWindow);

    const fakeCanvas: Record<string, unknown> = {
      width: 900,
      height: 1600,
      getContext: () => ({ beginPath() {} })
    };
    makeReadOnlyGetter(fakeCanvas, 'tagName', 'CANVAS');
    makeReadOnlyGetter(fakeCanvas, 'nodeType', 1);
    makeReadOnlyGetter(fakeCanvas, 'ownerDocument', {});

    const fakeDoc: Record<string, unknown> = {
      readyState: 'complete',
      hidden: false,
      visibilityState: 'visible',
      head: {},
      body: {},
      documentElement: {},
      addEventListener() {},
      removeEventListener() {},
      dispatchEvent: () => true
    };
    makeReadOnlyGetter(fakeWindow, 'document', fakeDoc);
    makeReadOnlyGetter(fakeWindow, 'navigator', { userAgent: 'DevTools' });
    makeReadOnlyGetter(fakeWindow, 'location', { href: 'http://localhost' });

    const fakeAudioCtx = { state: 'running', sampleRate: 44100 };
    let sysInfoCalled = false;
    fakeWindow.wx = {
      getWindowInfo: () => ({
        windowWidth: 390,
        windowHeight: 844,
        screenWidth: 390,
        screenHeight: 844,
        pixelRatio: 3
      }),
      getDeviceInfo: () => ({ platform: 'devtools' }),
      getAppBaseInfo: () => ({ language: 'zh_CN' }),
      getSystemInfoSync: () => {
        sysInfoCalled = true;
        throw new Error('deprecated getSystemInfoSync should not be called');
      },
      createCanvas: () => fakeCanvas,
      createWebAudioContext: () => fakeAudioCtx
    };

    Object.defineProperty(mockGlobal, 'GameGlobal', {
      value: fakeWindow,
      writable: true,
      configurable: true
    });

    installWxAdapter();

    assert.equal(sysInfoCalled, false, 'should prefer getWindowInfo + getDeviceInfo over getSystemInfoSync');
    const primary = getPrimaryCanvas() as unknown as {
      width: number;
      height: number;
      getBoundingClientRect: () => { width: number; height: number };
    };
    assert.ok(primary, 'primary canvas should be registered');
    assert.equal(primary.width, 780);
    assert.equal(primary.height, 1688);
    assert.equal(primary.getBoundingClientRect().width, 390);
    assert.equal(primary.getBoundingClientRect().height, 844);
    assert.equal(typeof (fakeWindow as { focus?: unknown }).focus, 'function');
    assert.equal('ontouchstart' in (fakeDoc.documentElement as Record<string, unknown>), true);
    const metrics = getWxViewportMetrics();
    assert.deepEqual(metrics, {
      windowWidth: 390,
      windowHeight: 844,
      dpr: 2,
      physicalWidth: 780,
      physicalHeight: 1688
    });
    const Ctor = fakeWindow.AudioContext as new () => unknown;
    assert.equal(new Ctor(), fakeAudioCtx);
  } finally {
    __resetWxAdapterForTest();
    if (prevGameGlobal) {
      Object.defineProperty(mockGlobal, 'GameGlobal', prevGameGlobal);
    } else {
      delete mockGlobal.GameGlobal;
    }
  }
});

test('installWxAdapter patches partial DevTools document missing documentElement/body/head/createElement', () => {
  __resetWxAdapterForTest();

  const mockGlobal = globalThis as unknown as Record<string, unknown>;
  const prevGameGlobal = Object.getOwnPropertyDescriptor(mockGlobal, 'GameGlobal');

  try {
    const fakeWindow: Record<string, unknown> = {};
    makeReadOnlyGetter(fakeWindow, 'window', fakeWindow);
    makeReadOnlyGetter(fakeWindow, 'self', fakeWindow);

    // Partial document like WeChat DevTools Mini Game where document exists without documentElement
    const partialDoc: Record<string, unknown> = {};
    makeReadOnlyGetter(fakeWindow, 'document', partialDoc);
    makeReadOnlyGetter(fakeWindow, 'navigator', { userAgent: '' });

    const createdCanvases: unknown[] = [];
    const mainCanvas = {
      width: 900,
      height: 1600,
      getContext: () => ({ beginPath() {} })
    };
    let touchStartCb: ((e: unknown) => void) | undefined;

    fakeWindow.wx = {
      getWindowInfo: () => ({ windowWidth: 390, windowHeight: 844, pixelRatio: 2 }),
      getDeviceInfo: () => ({ platform: 'devtools' }),
      getAppBaseInfo: () => ({ language: 'zh_CN' }),
      createCanvas: () => {
        if (createdCanvases.length === 0) {
          createdCanvases.push(mainCanvas);
          return mainCanvas;
        }
        const off = { width: 100, height: 100, getContext: () => ({}) };
        createdCanvases.push(off);
        return off;
      },
      createImage: () => ({ src: '' }),
      onTouchStart: (cb: (e: unknown) => void) => {
        touchStartCb = cb;
      }
    };

    Object.defineProperty(mockGlobal, 'GameGlobal', {
      value: fakeWindow,
      writable: true,
      configurable: true
    });

    installWxAdapter();

    const doc = fakeWindow.document as Record<string, unknown>;
    const docEl = doc.documentElement as Record<string, unknown>;
    const body = doc.body as Record<string, unknown>;
    const head = doc.head as Record<string, unknown>;

    assert.ok(docEl, 'document.documentElement must exist');
    assert.equal('ontouchstart' in docEl, true, 'ontouchstart must be in documentElement');
    assert.equal(docEl.clientWidth, 390);
    assert.equal(docEl.clientHeight, 844);
    assert.equal(doc.readyState, 'complete');
    assert.equal(doc.visibilityState, 'visible');
    assert.equal(doc.hidden, false);

    const div = (doc.createElement as (t: string) => Record<string, unknown>)('div');
    (docEl.appendChild as (c: unknown) => void)(div);
    assert.equal((docEl.contains as (c: unknown) => boolean)(div), true);
    (docEl.removeChild as (c: unknown) => void)(div);
    assert.equal((docEl.contains as (c: unknown) => boolean)(div), false);

    assert.equal(typeof body.appendChild, 'function');
    assert.equal(typeof head.appendChild, 'function');
    const vid = (doc.createElement as (t: string) => { canPlayType: (m: string) => string })('video');
    assert.equal(vid.canPlayType('video/mp4'), '');

    const offCanvas = (doc.createElement as (t: string) => Record<string, unknown>)('canvas');
    assert.equal(typeof offCanvas.addEventListener, 'function');
    assert.equal(typeof offCanvas.getBoundingClientRect, 'function');

    const nav = fakeWindow.navigator as Record<string, unknown>;
    assert.ok(String(nav.userAgent).includes('MicroMessenger'));
    assert.equal(nav.maxTouchPoints, 5);

    let canvasTouchedTarget: unknown = null;
    let winTouched = false;
    (getPrimaryCanvas() as unknown as {
      addEventListener: (t: string, cb: (e: { target: unknown }) => void) => void;
    }).addEventListener('touchstart', (e) => {
      canvasTouchedTarget = e.target;
    });
    (fakeWindow as { addEventListener: (t: string, cb: () => void) => void }).addEventListener(
      'touchstart',
      () => {
        winTouched = true;
      }
    );

    touchStartCb?.({ touches: [{ identifier: 0, clientX: 50, clientY: 60 }], changedTouches: [], timeStamp: 1 });
    assert.equal(canvasTouchedTarget, getPrimaryCanvas());
    assert.equal(winTouched, true);
  } finally {
    __resetWxAdapterForTest();
    if (prevGameGlobal) {
      Object.defineProperty(mockGlobal, 'GameGlobal', prevGameGlobal);
    } else {
      delete mockGlobal.GameGlobal;
    }
  }
});

test('installWxAdapter polyfills bare Mini Game GameGlobal (real device JSCore/V8 mode)', () => {
  __resetWxAdapterForTest();

  const mockGlobal = globalThis as unknown as Record<string, unknown>;
  const prevGameGlobal = Object.getOwnPropertyDescriptor(mockGlobal, 'GameGlobal');

  try {
    const bareGlobal: Record<string, unknown> = {};
    const ctx2d: Record<string, unknown> = {
      beginPath() {},
      moveTo() {},
      lineTo() {},
      quadraticCurveTo() {},
      closePath() {}
    };
    const fakeCanvas = {
      width: 900,
      height: 1600,
      getContext: () => ctx2d
    };

    let hideCb: (() => void) | undefined;
    let touchStartCb: ((e: unknown) => void) | undefined;

    bareGlobal.wx = {
      getWindowInfo: () => ({ windowWidth: 414, windowHeight: 896, pixelRatio: 2 }),
      getDeviceInfo: () => ({ platform: 'ios' }),
      getAppBaseInfo: () => ({ language: 'zh_CN' }),
      createCanvas: () => fakeCanvas,
      createImage: () => ({}),
      createWebAudioContext: () => ({ state: 'suspended' }),
      onHide: (cb: () => void) => {
        hideCb = cb;
      },
      onTouchStart: (cb: (e: unknown) => void) => {
        touchStartCb = cb;
      }
    };

    Object.defineProperty(mockGlobal, 'GameGlobal', {
      value: bareGlobal,
      writable: true,
      configurable: true
    });

    installWxAdapter();

    assert.equal(bareGlobal.window, bareGlobal);
    assert.equal(bareGlobal.self, bareGlobal);
    assert.ok(bareGlobal.document);
    assert.equal('ontouchstart' in (bareGlobal.document as { documentElement: object }).documentElement, true);
    assert.equal((bareGlobal.navigator as { platform: string }).platform, 'ios');

    const canvas = getPrimaryCanvas() as unknown as {
      getContext: (t: string) => { roundRect?: unknown };
      addEventListener: (t: string, cb: (ev: { touches: unknown[] }) => void) => void;
    };
    assert.equal(typeof canvas.getContext('2d').roundRect, 'function');

    let touchedCount = 0;
    canvas.addEventListener('touchstart', (ev) => {
      touchedCount = ev.touches.length;
    });
    touchStartCb?.({ touches: [{ identifier: 1, clientX: 10, clientY: 20 }], changedTouches: [], timeStamp: 1 });
    assert.equal(touchedCount, 1);

    hideCb?.();
    assert.equal((bareGlobal.document as { hidden: boolean }).hidden, true);
  } finally {
    __resetWxAdapterForTest();
    if (prevGameGlobal) {
      Object.defineProperty(mockGlobal, 'GameGlobal', prevGameGlobal);
    } else {
      delete mockGlobal.GameGlobal;
    }
  }
});

test('safeDefine never throws on non-configurable getter-only property', () => {
  const obj: Record<string, unknown> = {};
  makeReadOnlyGetter(obj, 'locked', 42);
  assert.equal(safeDefine(obj, 'locked', 99, true), false);
  assert.equal(obj.locked, 42);
});

test('elementFromPoint and getTopSafeInset work on H5 and WeChat capsule screens', () => {
  assert.equal(getTopSafeInset(1600), 16);

  __resetWxAdapterForTest();
  const mockGlobal = globalThis as unknown as Record<string, unknown>;
  const prevGameGlobal = Object.getOwnPropertyDescriptor(mockGlobal, 'GameGlobal');

  try {
    const fakeWindow: Record<string, unknown> = {};
    const mainCanvas = { width: 900, height: 1600, getContext: () => ({}) };
    fakeWindow.wx = {
      getWindowInfo: () => ({ windowWidth: 390, windowHeight: 844, pixelRatio: 3 }),
      getDeviceInfo: () => ({ platform: 'ios' }),
      getMenuButtonBoundingClientRect: () => ({
        top: 50,
        right: 380,
        bottom: 82,
        left: 293,
        width: 87,
        height: 32
      }),
      createCanvas: () => mainCanvas
    };
    Object.defineProperty(mockGlobal, 'GameGlobal', {
      value: fakeWindow,
      writable: true,
      configurable: true
    });

    installWxAdapter();

    const doc = fakeWindow.document as { elementFromPoint: (x: number, y: number) => unknown };
    assert.equal(typeof doc.elementFromPoint, 'function');
    assert.equal(doc.elementFromPoint(20, 40), getPrimaryCanvas());
    const fitScale = Math.min(1170 / 900, 2532 / 1600);
    const viewY = Math.round((2532 - 1600 * fitScale) / 2);
    const expectedInset = Math.max(
      16,
      Math.round(Math.max(0, 82 * 3 - viewY) / fitScale) + 14
    );
    assert.equal(getTopSafeInset(1600), expectedInset);
  } finally {
    __resetWxAdapterForTest();
    if (prevGameGlobal) {
      Object.defineProperty(mockGlobal, 'GameGlobal', prevGameGlobal);
    } else {
      delete mockGlobal.GameGlobal;
    }
  }
});

test('soundEngine and audio helpers survive WeChat void-return connect() and resume()', () => {
  const connects: Array<[string, string]> = [];
  const makeNode = (name: string) => ({
    name,
    connect(dest: { name: string }) {
      connects.push([name, dest.name]);
      // Intentionally return undefined like iPhone WeChat WebAudioContext!
      return undefined;
    }
  });
  const osc = makeNode('osc') as unknown as AudioNode;
  const gain = makeNode('gain') as unknown as AudioNode;
  const dest = { name: 'destination' } as unknown as AudioNode;

  connectAudioChain(osc, gain, dest);
  assert.deepEqual(connects, [
    ['osc', 'gain'],
    ['gain', 'destination']
  ]);

  let resumed = false;
  safeResumeAudioContext({
    resume: () => {
      resumed = true;
      return undefined;
    }
  } as unknown as AudioContext);
  assert.equal(resumed, true);

  const mockGlobal = globalThis as unknown as Record<string, unknown>;
  const prevGameGlobal = Object.getOwnPropertyDescriptor(mockGlobal, 'GameGlobal');
  const prevWindow = Object.getOwnPropertyDescriptor(mockGlobal, 'window');

  try {
    const mockCtx = {
      state: 'suspended',
      sampleRate: 44100,
      currentTime: 0,
      destination: { name: 'destination' },
      resume: () => undefined,
      createBuffer: (_c: number, len: number) => ({
        getChannelData: () => new Float32Array(len)
      }),
      createBufferSource: () => ({
        buffer: null,
        connect: () => undefined,
        start: () => {},
        stop: () => {}
      }),
      createOscillator: () => ({
        type: 'sine',
        frequency: { setValueAtTime: () => {}, exponentialRampToValueAtTime: () => {} },
        connect: () => undefined,
        start: () => {},
        stop: () => {}
      }),
      createGain: () => ({
        gain: {
          setValueAtTime: () => {},
          linearRampToValueAtTime: () => {},
          exponentialRampToValueAtTime: () => {}
        },
        connect: () => undefined
      })
    };

    const fakeWindow: Record<string, unknown> = {
      wx: {
        createWebAudioContext: () => mockCtx
      }
    };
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

    assert.doesNotThrow(() => {
      soundEngine.unlock();
      soundEngine.playClick();
    });
  } finally {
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

test('sharePosterCanvas exports temp PNG and triggers WeChat image menu, preview fallback, and card share', async () => {
  const mockGlobal = globalThis as unknown as Record<string, unknown>;
  const prevGameGlobal = Object.getOwnPropertyDescriptor(mockGlobal, 'GameGlobal');
  const prevWindow = Object.getOwnPropertyDescriptor(mockGlobal, 'window');

  let imageMenuPath = '';
  let previewUrls: string[] = [];
  let cardPayload: { title: string; imageUrl?: string } | null = null;

  try {
    const fakeWindow: Record<string, unknown> = {
      wx: {
        createCanvas: () => ({ width: 10, height: 10, getContext: () => ({}) }),
        showShareImageMenu: (opts: {
          path: string;
          success?: () => void;
          fail?: (e: unknown) => void;
        }) => {
          imageMenuPath = opts.path;
          opts.success?.();
        },
        previewImage: (opts: { urls: string[] }) => {
          previewUrls = opts.urls;
        },
        shareAppMessage: (opts: { title: string; imageUrl?: string }) => {
          cardPayload = opts;
        }
      }
    };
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

    const mockPosterCanvas = {
      width: 750,
      height: 1200,
      getContext: () => ({}),
      toTempFilePathSync: () => 'wxfile://tmp_poster_123.png'
    };

    const imgRes = await sharePosterCanvas(
      mockPosterCanvas,
      '我盖了20层',
      'sky-tower-20F.png',
      'image'
    );
    assert.equal(imgRes.ok, true);
    assert.equal(imageMenuPath, 'wxfile://tmp_poster_123.png');

    const cardRes = await sharePosterCanvas(
      mockPosterCanvas,
      '直男大楼99%',
      'sky-tower-20F.png',
      'card'
    );
    assert.equal(cardRes.ok, true);
    assert.deepEqual(cardPayload, {
      title: '直男大楼99%',
      imageUrl: 'wxfile://tmp_poster_123.png'
    });

    // If showShareImageMenu fails, fall back cleanly to previewImage
    (fakeWindow.wx as Record<string, unknown>).showShareImageMenu = (opts: {
      fail?: (e: unknown) => void;
    }) => {
      opts.fail?.(new Error('unsupported in simulator'));
    };
    const fallbackRes = await sharePosterCanvas(
      mockPosterCanvas,
      '斜塔奇观',
      'sky-tower-20F.png',
      'image'
    );
    assert.equal(fallbackRes.ok, true);
    assert.deepEqual(previewUrls, ['wxfile://tmp_poster_123.png']);
  } finally {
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

test('bgmEngine ramps master gain and schedules steps on WeChat WebAudioContext missing GainNode.context and state', () => {
  const mockGlobal = globalThis as unknown as Record<string, unknown>;
  const prevGameGlobal = Object.getOwnPropertyDescriptor(mockGlobal, 'GameGlobal');
  const prevWindow = Object.getOwnPropertyDescriptor(mockGlobal, 'window');

  let oscStarted = 0;
  let masterRampTarget = 0;

  try {
    const gainNodes: Array<{ gain: { value: number }; rampTargets: number[] }> = [];
    const mockCtx = {
      // Simulate WeChat WebAudioContext without explicit state and with undefined GainNode.context
      state: undefined,
      sampleRate: 44100,
      currentTime: 0,
      destination: { name: 'destination' },
      resume: () => undefined,
      createBuffer: (_c: number, len: number) => ({
        getChannelData: () => new Float32Array(len)
      }),
      createBufferSource: () => ({
        buffer: null,
        connect: () => undefined,
        start: () => {},
        stop: () => {}
      }),
      createBiquadFilter: () => ({
        type: 'lowpass',
        frequency: { setValueAtTime: () => {}, exponentialRampToValueAtTime: () => {} },
        Q: { value: 1 },
        connect: () => undefined
      }),
      createOscillator: () => ({
        type: 'sine',
        frequency: { setValueAtTime: () => {}, exponentialRampToValueAtTime: () => {} },
        connect: () => undefined,
        start: () => {
          oscStarted += 1;
        },
        stop: () => {}
      }),
      createGain: () => {
        const rampTargets: number[] = [];
        const node = {
          context: undefined,
          gain: {
            value: 0,
            cancelScheduledValues: () => {},
            setValueAtTime: (v: number) => {
              node.gain.value = v;
            },
            linearRampToValueAtTime: (v: number) => {
              node.gain.value = v;
              rampTargets.push(v);
              masterRampTarget = Math.max(masterRampTarget, v);
            },
            exponentialRampToValueAtTime: () => {}
          },
          connect: () => undefined
        };
        gainNodes.push({ gain: node.gain, rampTargets });
        return node;
      }
    };

    const fakeWindow: Record<string, unknown> = {
      wx: {
        createWebAudioContext: () => mockCtx
      }
    };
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

    // Clear any cached context inside soundEngine before unlocking with mock WeChat AudioContext
    (soundEngine as unknown as { ctx: AudioContext | null }).ctx = null;

    bgmEngine.start(0);
    assert.equal(bgmEngine.isRunning(), true, 'bgmEngine should start running');
    assert.ok(masterRampTarget > 0.2, `expected master gain to ramp > 0.2, got ${masterRampTarget}`);

    // Trigger scheduler tick synchronously to verify oscillator scheduling
    (bgmEngine as unknown as { tick: () => void }).tick();
    assert.ok(oscStarted > 0, 'expected kick/chord oscillators to be scheduled on initial beat');
  } finally {
    bgmEngine.stop();
    (soundEngine as unknown as { ctx: AudioContext | null }).ctx = null;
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

test('refreshCanvasTexture marks non-HTMLCanvasElement sources as isCanvas and creates WebGL texture', () => {
  let createdCanvasTex = 0;
  let refreshed = 0;
  const fakeCanvas = { width: 544, height: 272, getContext: () => ({}) };
  const fakeSource = {
    isCanvas: false,
    glTexture: null as unknown,
    flipY: false,
    renderer: {
      gl: {},
      createCanvasTexture: () => {
        createdCanvasTex += 1;
        return { glId: 1 };
      }
    }
  };
  const fakeTex = {
    source: [fakeSource],
    getCanvas: () => fakeCanvas,
    refresh: () => {
      refreshed += 1;
    }
  };

  refreshCanvasTexture(fakeTex as unknown as Parameters<typeof refreshCanvasTexture>[0]);
  assert.equal(fakeSource.isCanvas, true);
  assert.equal(createdCanvasTex, 1);
  assert.ok(fakeSource.glTexture);
  assert.equal(refreshed, 1);
});

test('adManager triggers wx.shareAppMessage and resolves true after 800ms when WX_REWARDED_AD_UNIT_ID is empty', async () => {
  const mockGlobal = globalThis as unknown as Record<string, unknown>;
  const prevGameGlobal = Object.getOwnPropertyDescriptor(mockGlobal, 'GameGlobal');
  const prevWindow = Object.getOwnPropertyDescriptor(mockGlobal, 'window');

  const sharedTitles: string[] = [];

  try {
    const fakeWindow: Record<string, unknown> = {
      wx: {
        createCanvas: () => ({ width: 10, height: 10, getContext: () => ({}) }),
        shareAppMessage: (opts: { title: string }) => {
          sharedTitles.push(opts.title);
        }
      }
    };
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

    assert.equal(adManager.isShareFallbackMode('revive'), true);
    assert.equal(adManager.isShareFallbackMode('stabilize'), true);

    const t0 = Date.now();
    const reviveOk = await adManager.showRewardedVideo('revive', { floorsBuilt: 24 });
    const elapsed = Date.now() - t0;
    assert.equal(reviveOk, true);
    assert.equal(adManager.isShowing(), false);
    assert.ok(
      elapsed >= WX_SHARE_FALLBACK_DELAY_MS - 40,
      `expected >= ${WX_SHARE_FALLBACK_DELAY_MS}ms delay, got ${elapsed}ms`
    );
    assert.ok(sharedTitles[0].includes('24 层'), `expected 24 层 in title, got ${sharedTitles[0]}`);

    const stabOk = await adManager.showRewardedVideo('stabilize', { floorsBuilt: 18 });
    assert.equal(stabOk, true);
    assert.equal(adManager.isShowing(), false);
    assert.ok(sharedTitles[1].includes('18 层'), `expected 18 层 in title, got ${sharedTitles[1]}`);
  } finally {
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
