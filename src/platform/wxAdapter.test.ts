import assert from 'node:assert/strict';
import test from 'node:test';
import {
  __resetWxAdapterForTest,
  getPrimaryCanvas,
  installWxAdapter,
  safeDefine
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
  const savedKeys = [
    'GameGlobal',
    'wx',
    'window',
    'self',
    'document',
    'navigator',
    'location',
    'AudioContext',
    'webkitAudioContext'
  ];
  const prevDescriptors = new Map<string, PropertyDescriptor | undefined>();
  for (const k of savedKeys) {
    prevDescriptors.set(k, Object.getOwnPropertyDescriptor(mockGlobal, k));
  }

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
    assert.ok(getPrimaryCanvas(), 'primary canvas should be registered');
    assert.equal(
      (getPrimaryCanvas() as unknown as { getBoundingClientRect: () => { width: number } })
        .getBoundingClientRect().width,
      390
    );
    const Ctor = fakeWindow.AudioContext as new () => unknown;
    assert.equal(new Ctor(), fakeAudioCtx);
  } finally {
    __resetWxAdapterForTest();
    for (const k of savedKeys) {
      const desc = prevDescriptors.get(k);
      if (desc) {
        Object.defineProperty(mockGlobal, k, desc);
      } else {
        delete mockGlobal[k];
      }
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
