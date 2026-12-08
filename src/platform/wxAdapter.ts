export interface WxTouch {
  identifier: number;
  clientX: number;
  clientY: number;
  pageX?: number;
  pageY?: number;
  screenX?: number;
  screenY?: number;
}

export interface WxTouchEvent {
  touches: WxTouch[];
  changedTouches: WxTouch[];
  timeStamp: number;
}

export interface WxCanvas {
  width: number;
  height: number;
  style?: Record<string, unknown>;
  getContext(type: string, attributes?: Record<string, unknown>): unknown;
  toDataURL?(type?: string, quality?: number): string;
  [key: string]: unknown;
}

export interface WxRewardedVideoAd {
  onClose(cb: (res?: { isEnded?: boolean }) => void): void;
  offClose?(cb: (res?: { isEnded?: boolean }) => void): void;
  onError(cb: (err: unknown) => void): void;
  offError?(cb: (err: unknown) => void): void;
  load(): Promise<void>;
  show(): Promise<void>;
}

export interface WxWindowInfo {
  windowWidth?: number;
  windowHeight?: number;
  screenWidth?: number;
  screenHeight?: number;
  pixelRatio?: number;
}

export interface WxDeviceInfo {
  platform?: string;
  brand?: string;
  model?: string;
  system?: string;
}

export interface WxAppBaseInfo {
  language?: string;
  SDKVersion?: string;
}

export interface WxSystemInfo extends WxWindowInfo {
  platform?: string;
  language?: string;
}

export interface WxMiniGameApi {
  createCanvas?: () => WxCanvas;
  createImage?: () => Record<string, unknown>;
  createWebAudioContext?: () => AudioContext;
  getWindowInfo?: () => WxWindowInfo;
  getDeviceInfo?: () => WxDeviceInfo;
  getAppBaseInfo?: () => WxAppBaseInfo;
  getSystemInfoSync?: () => WxSystemInfo;
  getStorageSync?: (key: string) => unknown;
  setStorageSync?: (key: string, data: string) => void;
  vibrateShort?: (opts: { type: 'heavy' | 'medium' | 'light' }) => void;
  onTouchStart?: (cb: (e: WxTouchEvent) => void) => void;
  onTouchMove?: (cb: (e: WxTouchEvent) => void) => void;
  onTouchEnd?: (cb: (e: WxTouchEvent) => void) => void;
  onTouchCancel?: (cb: (e: WxTouchEvent) => void) => void;
  onShow?: (cb: () => void) => void;
  onHide?: (cb: () => void) => void;
  showShareMenu?: (opts: { withShareTicket?: boolean; menus?: string[] }) => void;
  onShareAppMessage?: (cb: () => { title: string; imageUrl?: string; query?: string }) => void;
  onShareTimeline?: (cb: () => { title: string; imageUrl?: string; query?: string }) => void;
  shareAppMessage?: (opts: { title: string; imageUrl?: string; query?: string }) => void;
  createRewardedVideoAd?: (opts: { adUnitId: string }) => WxRewardedVideoAd;
}

declare const GameGlobal: Record<string, unknown> | undefined;

type ListenerFn = (event: Record<string, unknown>) => void;

let installed = false;
let primaryCanvas: HTMLCanvasElement | null = null;
let latestShareFloors = 0;

function getGlobalObject(): Record<string, unknown> {
  if (typeof GameGlobal !== 'undefined' && GameGlobal) {
    return GameGlobal;
  }
  return globalThis as unknown as Record<string, unknown>;
}

/**
 * Safely defines or updates a property without throwing on getter-only or
 * non-configurable properties (e.g. `#<Window>` / `#<Element>` in WeChat DevTools).
 */
export function safeDefine(
  target: Record<string, unknown> | null | undefined,
  key: string,
  value: unknown,
  overwrite = false
): boolean {
  if (!target || (typeof target !== 'object' && typeof target !== 'function')) {
    return false;
  }
  try {
    if (!overwrite && target[key] !== undefined) {
      return false;
    }
    const desc = Object.getOwnPropertyDescriptor(target, key);
    if (desc) {
      if (desc.writable) {
        target[key] = value;
        return true;
      }
      if (desc.configurable) {
        Object.defineProperty(target, key, {
          value,
          writable: true,
          configurable: true,
          enumerable: desc.enumerable ?? true
        });
        return true;
      }
      return false;
    }
    Object.defineProperty(target, key, {
      value,
      writable: true,
      configurable: true,
      enumerable: true
    });
    return true;
  } catch {
    return false;
  }
}

export function getWx(): WxMiniGameApi | undefined {
  const g = getGlobalObject();
  const candidate =
    (g.wx as WxMiniGameApi | undefined) ??
    (typeof globalThis !== 'undefined'
      ? ((globalThis as unknown as { wx?: WxMiniGameApi }).wx ?? undefined)
      : undefined) ??
    (typeof window !== 'undefined'
      ? ((window as unknown as { wx?: WxMiniGameApi }).wx ?? undefined)
      : undefined);

  if (candidate && typeof candidate === 'object') {
    return candidate;
  }
  return undefined;
}

export function isWeChatMiniGame(): boolean {
  const wxApi = getWx();
  return Boolean(wxApi && typeof wxApi.createCanvas === 'function');
}

export function getPrimaryCanvas(): HTMLCanvasElement | null {
  return primaryCanvas;
}

export function setShareFloors(floors: number): void {
  if (Number.isFinite(floors) && floors > latestShareFloors) {
    latestShareFloors = Math.floor(floors);
  }
}

export function initWxShare(getBestFloors: () => number): void {
  const wxApi = getWx();
  if (!wxApi || typeof wxApi.createCanvas !== 'function') return;

  try {
    wxApi.showShareMenu?.({
      withShareTicket: true,
      menus: ['shareAppMessage', 'shareTimeline']
    });
  } catch {
    // Ignore if share menu is unavailable in simulator/old client
  }

  const buildSharePayload = () => {
    const best = Math.max(latestShareFloors, getBestFloors());
    return {
      title: `我刚盖到了 ${best} 层！快来挑战我的摩天大楼`
    };
  };

  try {
    wxApi.onShareAppMessage?.(buildSharePayload);
  } catch {
    // Ignore unsupported hook
  }

  try {
    wxApi.onShareTimeline?.(buildSharePayload);
  } catch {
    // Ignore unsupported hook
  }
}

export function shareCityToWeChat(
  rankTitle: string,
  population: number,
  buildingCount: number
): boolean {
  const wxApi = getWx();
  if (!wxApi || typeof wxApi.shareAppMessage !== 'function') {
    return false;
  }
  try {
    wxApi.shareAppMessage({
      title: `我的「${rankTitle}」已汇聚 ${population.toLocaleString()} 人口（${buildingCount}/25栋）！快来盖出你的摩天都市`
    });
    return true;
  } catch {
    return false;
  }
}

function attachEventTarget(target: Record<string, unknown>): {
  dispatch: (event: Record<string, unknown>) => boolean;
} {
  const map = new Map<string, Set<ListenerFn>>();

  const addEventListener = (
    type: string,
    listener: ListenerFn | { handleEvent?: ListenerFn }
  ) => {
    const fn =
      typeof listener === 'function'
        ? listener
        : listener && typeof listener.handleEvent === 'function'
          ? listener.handleEvent.bind(listener)
          : null;
    if (!fn) return;
    let set = map.get(type);
    if (!set) {
      set = new Set<ListenerFn>();
      map.set(type, set);
    }
    set.add(fn);
  };

  const removeEventListener = (type: string, listener: ListenerFn) => {
    const set = map.get(type);
    if (!set) return;
    set.delete(listener);
  };

  const dispatch = (event: Record<string, unknown>): boolean => {
    const type = String(event.type || '');
    const set = map.get(type);
    if (!set || set.size === 0) return false;
    for (const fn of Array.from(set)) {
      try {
        fn.call(target, event);
      } catch {
        // Keep other listeners running
      }
    }
    return Boolean(event._stopped);
  };

  const dispatchEvent = (event: Record<string, unknown>) => {
    dispatch(event);
    return true;
  };

  safeDefine(target, 'addEventListener', addEventListener);
  safeDefine(target, 'removeEventListener', removeEventListener);
  safeDefine(target, 'dispatchEvent', dispatchEvent);

  return { dispatch };
}

function applyRoundRectPolyfill(ctx: Record<string, unknown>): void {
  if (typeof ctx.roundRect === 'function') return;

  safeDefine(
    ctx,
    'roundRect',
    function roundRect(
      x: number,
      y: number,
      w: number,
      h: number,
      radii: number | number[] = 0
    ): void {
      const rArr = Array.isArray(radii) ? radii : [radii, radii, radii, radii];
      const tl = Math.max(0, Number(rArr[0] ?? 0));
      const tr = Math.max(0, Number(rArr[1] ?? tl));
      const br = Math.max(0, Number(rArr[2] ?? tl));
      const bl = Math.max(0, Number(rArr[3] ?? tr));
      const c = ctx as unknown as CanvasRenderingContext2D;

      c.beginPath();
      c.moveTo(x + tl, y);
      c.lineTo(x + w - tr, y);
      if (tr > 0) c.quadraticCurveTo(x + w, y, x + w, y + tr);
      else c.lineTo(x + w, y);
      c.lineTo(x + w, y + h - br);
      if (br > 0) c.quadraticCurveTo(x + w, y + h, x + w - br, y + h);
      else c.lineTo(x + w, y + h);
      c.lineTo(x + bl, y + h);
      if (bl > 0) c.quadraticCurveTo(x, y + h, x, y + h - bl);
      else c.lineTo(x, y + h);
      c.lineTo(x, y + tl);
      if (tl > 0) c.quadraticCurveTo(x, y, x + tl, y);
      else c.lineTo(x, y);
      c.closePath();
    },
    true
  );
}

/**
 * Resets internal singleton flags for unit testing only.
 */
export function __resetWxAdapterForTest(): void {
  installed = false;
  primaryCanvas = null;
  latestShareFloors = 0;
}

export function installWxAdapter(): void {
  if (installed) return;
  const wxApi = getWx();
  if (!wxApi || typeof wxApi.createCanvas !== 'function') return;
  installed = true;

  const g = getGlobalObject();
  safeDefine(g, 'window', g);
  safeDefine(g, 'self', g);
  safeDefine(g, 'global', g);

  const winInfo: WxWindowInfo = (() => {
    try {
      return wxApi.getWindowInfo ? wxApi.getWindowInfo() : {};
    } catch {
      return {};
    }
  })();

  const devInfo: WxDeviceInfo = (() => {
    try {
      return wxApi.getDeviceInfo ? wxApi.getDeviceInfo() : {};
    } catch {
      return {};
    }
  })();

  const appBaseInfo: WxAppBaseInfo = (() => {
    try {
      return wxApi.getAppBaseInfo ? wxApi.getAppBaseInfo() : {};
    } catch {
      return {};
    }
  })();

  // Only fall back to deprecated getSystemInfoSync if the modern split APIs are unavailable
  const legacySysInfo: WxSystemInfo = (() => {
    if (wxApi.getWindowInfo && wxApi.getDeviceInfo) {
      return {};
    }
    try {
      return wxApi.getSystemInfoSync?.() ?? {};
    } catch {
      return {};
    }
  })();

  const windowWidth = Number(winInfo.windowWidth ?? legacySysInfo.windowWidth ?? 375) || 375;
  const windowHeight = Number(winInfo.windowHeight ?? legacySysInfo.windowHeight ?? 667) || 667;
  const pixelRatio = Number(winInfo.pixelRatio ?? legacySysInfo.pixelRatio ?? 2) || 2;
  const screenWidth =
    Number(winInfo.screenWidth ?? legacySysInfo.screenWidth ?? windowWidth) || windowWidth;
  const screenHeight =
    Number(winInfo.screenHeight ?? legacySysInfo.screenHeight ?? windowHeight) || windowHeight;
  const platform = devInfo.platform ?? legacySysInfo.platform ?? 'devtools';
  const language = appBaseInfo.language ?? legacySysInfo.language ?? 'zh_CN';

  const bootTime = Date.now();
  if (!g.performance || typeof (g.performance as { now?: unknown }).now !== 'function') {
    safeDefine(
      g,
      'performance',
      {
        now: () => Date.now() - bootTime
      },
      true
    );
  }

  safeDefine(g, 'requestAnimationFrame', (cb: (ts: number) => void) =>
    setTimeout(() => cb(Date.now() - bootTime), 16) as unknown as number
  );
  safeDefine(g, 'cancelAnimationFrame', (id: number) => clearTimeout(id));

  const createStubElement = (tagName: string): Record<string, unknown> => {
    const el: Record<string, unknown> = {
      tagName: tagName.toUpperCase(),
      nodeName: tagName.toUpperCase(),
      nodeType: 1,
      style: {} as Record<string, unknown>,
      children: [] as unknown[],
      clientWidth: windowWidth,
      clientHeight: windowHeight,
      appendChild(child: unknown) {
        (this.children as unknown[]).push(child);
        return child;
      },
      removeChild(child: unknown) {
        const list = this.children as unknown[];
        const idx = list.indexOf(child);
        if (idx >= 0) list.splice(idx, 1);
        return child;
      },
      insertBefore(child: unknown) {
        (this.children as unknown[]).push(child);
        return child;
      },
      contains() {
        return false;
      },
      setAttribute() {},
      getAttribute() {
        return null;
      },
      remove() {},
      focus() {},
      blur() {},
      canPlayType() {
        return '';
      },
      getBoundingClientRect() {
        return {
          left: 0,
          top: 0,
          x: 0,
          y: 0,
          width: windowWidth,
          height: windowHeight,
          right: windowWidth,
          bottom: windowHeight
        };
      }
    };
    attachEventTarget(el);
    return el;
  };

  const existingDoc =
    g.document && typeof g.document === 'object'
      ? (g.document as Record<string, unknown>)
      : null;

  const head = (existingDoc?.head as Record<string, unknown>) ?? createStubElement('head');
  const body = (existingDoc?.body as Record<string, unknown>) ?? createStubElement('body');
  const documentElement =
    (existingDoc?.documentElement as Record<string, unknown>) ?? createStubElement('html');

  const doc: Record<string, unknown> = existingDoc ?? {
    readyState: 'complete',
    visibilityState: 'visible',
    hidden: false,
    head,
    body,
    documentElement
  };

  const docTarget = attachEventTarget(doc);
  const winTarget = attachEventTarget(g);

  const enhanceCanvas = (canvas: WxCanvas, isPrimary: boolean): HTMLCanvasElement => {
    const record = canvas as unknown as Record<string, unknown>;
    if (!record.style || typeof record.style !== 'object') {
      safeDefine(record, 'style', {});
    }
    safeDefine(record, 'tagName', 'CANVAS');
    safeDefine(record, 'nodeName', 'CANVAS');
    safeDefine(record, 'nodeType', 1);
    safeDefine(record, 'ownerDocument', doc);
    safeDefine(record, 'focus', () => {});
    safeDefine(record, 'blur', () => {});
    safeDefine(record, 'parentElement', body);

    attachEventTarget(record);

    const nativeGetRect =
      typeof record.getBoundingClientRect === 'function'
        ? (record.getBoundingClientRect as () => {
            left: number;
            top: number;
            x?: number;
            y?: number;
            width: number;
            height: number;
            right: number;
            bottom: number;
          }).bind(canvas)
        : null;

    safeDefine(
      record,
      'getBoundingClientRect',
      () => {
        if (nativeGetRect) {
          try {
            const r = nativeGetRect();
            if (r && r.width > 0 && r.height > 0) {
              return r;
            }
          } catch {
            // Fall through to viewport rect
          }
        }
        if (isPrimary) {
          return {
            left: 0,
            top: 0,
            x: 0,
            y: 0,
            width: windowWidth,
            height: windowHeight,
            right: windowWidth,
            bottom: windowHeight
          };
        }
        const w = Number(canvas.width) || 0;
        const h = Number(canvas.height) || 0;
        return {
          left: 0,
          top: 0,
          x: 0,
          y: 0,
          width: w,
          height: h,
          right: w,
          bottom: h
        };
      },
      true
    );

    if (typeof canvas.getContext === 'function') {
      const rawGetContext = canvas.getContext.bind(canvas);
      safeDefine(
        record,
        'getContext',
        (type: string, attrs?: Record<string, unknown>) => {
          const ctx = rawGetContext(type, attrs) as Record<string, unknown> | null;
          if (ctx && type === '2d') {
            applyRoundRectPolyfill(ctx);
          }
          return ctx;
        },
        true
      );
    }

    return canvas as unknown as HTMLCanvasElement;
  };

  // CRITICAL: first wx.createCanvas() creates the on-screen main canvas in WeChat Mini Game
  const rawPrimary = wxApi.createCanvas();
  const hasNativeCanvasEvents =
    typeof (rawPrimary as unknown as Record<string, unknown>).addEventListener === 'function';
  primaryCanvas = enhanceCanvas(rawPrimary, true);
  safeDefine(g, 'canvas', primaryCanvas);

  if (!existingDoc) {
    safeDefine(doc, 'createElement', (tagName: string) => {
      const tag = String(tagName || '').toLowerCase();
      if (tag === 'canvas') {
        return enhanceCanvas(wxApi.createCanvas!(), false);
      }
      if (tag === 'img' || tag === 'image') {
        return wxApi.createImage ? wxApi.createImage() : createStubElement('img');
      }
      return createStubElement(tag || 'div');
    });
    safeDefine(doc, 'createElementNS', (_ns: string, tagName: string) =>
      (doc.createElement as (tag: string) => unknown)(tagName)
    );
    safeDefine(doc, 'getElementById', () => body);
    safeDefine(doc, 'getElementsByTagName', (tagName: string) => {
      const tag = String(tagName || '').toLowerCase();
      if (tag === 'head') return [head];
      if (tag === 'body') return [body];
      if (tag === 'canvas') return [primaryCanvas];
      return [];
    });
    safeDefine(doc, 'querySelector', () => null);
    safeDefine(doc, 'querySelectorAll', () => []);
    safeDefine(g, 'document', doc);
  }

  safeDefine(g, 'innerWidth', windowWidth);
  safeDefine(g, 'innerHeight', windowHeight);
  safeDefine(g, 'devicePixelRatio', pixelRatio);
  safeDefine(g, 'screen', {
    width: screenWidth,
    height: screenHeight,
    availWidth: windowWidth,
    availHeight: windowHeight
  });
  safeDefine(g, 'ontouchstart', null);

  safeDefine(g, 'navigator', {
    userAgent: `Mozilla/5.0 (iPhone; CPU iPhone OS 16_0 like Mac OS X) MicroMessenger MiniGame (${platform})`,
    platform,
    language,
    appVersion: '5.0',
    maxTouchPoints: 5,
    onLine: true
  });

  safeDefine(g, 'location', {
    href: 'https://servicewechat.com/',
    protocol: 'https:',
    host: 'servicewechat.com',
    hostname: 'servicewechat.com',
    pathname: '/',
    search: '',
    hash: ''
  });

  const canvasCtor =
    (primaryCanvas as unknown as { constructor?: unknown }).constructor ||
    function HTMLCanvasElement() {};
  safeDefine(g, 'HTMLCanvasElement', canvasCtor);

  const WxImage = function Image(): unknown {
    return wxApi.createImage ? wxApi.createImage() : createStubElement('img');
  };
  safeDefine(g, 'Image', WxImage);
  safeDefine(g, 'HTMLImageElement', WxImage);

  safeDefine(g, 'HTMLElement', function HTMLElement() {});
  safeDefine(g, 'Element', g.HTMLElement);
  safeDefine(g, 'Node', g.HTMLElement);
  safeDefine(g, 'Event', function Event(this: Record<string, unknown>, type: string) {
    this.type = type;
  });
  safeDefine(g, 'CustomEvent', g.Event);

  // Bridge WeChat Web Audio factory into a constructible AudioContext
  if (typeof wxApi.createWebAudioContext === 'function') {
    const createWebAudioContext = wxApi.createWebAudioContext.bind(wxApi);
    const WxAudioContext = function AudioContext(): AudioContext {
      return createWebAudioContext();
    };
    safeDefine(g, 'AudioContext', WxAudioContext, true);
    safeDefine(g, 'webkitAudioContext', WxAudioContext, true);
  }

  // Bridge WeChat multi-touch events into DOM TouchEvents
  const mapTouch = (t: WxTouch) => ({
    identifier: t.identifier,
    clientX: t.clientX,
    clientY: t.clientY,
    pageX: t.pageX ?? t.clientX,
    pageY: t.pageY ?? t.clientY,
    screenX: t.screenX ?? t.clientX,
    screenY: t.screenY ?? t.clientY,
    target: primaryCanvas
  });

  if (hasNativeCanvasEvents && typeof g.Event === 'function') {
    // DevTools #<Window>: avoid dispatching non-Event objects or double-firing native DOM touch
    let lastNativeTouchAt = 0;
    const NativeEventCtor = g.Event as new (
      type: string,
      init?: { bubbles?: boolean; cancelable?: boolean }
    ) => Event;
    for (const evType of ['touchstart', 'touchmove', 'touchend', 'touchcancel'] as const) {
      primaryCanvas.addEventListener(evType, () => {
        lastNativeTouchAt = Date.now();
      });
    }

    const forwardNativeTouch = (domType: string, wxEvent: WxTouchEvent) => {
      if (Date.now() - lastNativeTouchAt < 50) return;
      try {
        const nativeEv = new NativeEventCtor(domType, { bubbles: true, cancelable: true });
        const touches = (wxEvent.touches ?? []).map(mapTouch);
        const changedTouches = (wxEvent.changedTouches ?? []).map(mapTouch);
        Object.defineProperties(nativeEv, {
          touches: { value: touches, configurable: true },
          changedTouches: { value: changedTouches, configurable: true },
          targetTouches: { value: touches, configurable: true }
        });
        primaryCanvas?.dispatchEvent(nativeEv);
      } catch {
        // Ignore if native Event synthesis is disallowed
      }
    };

    wxApi.onTouchStart?.((e) => forwardNativeTouch('touchstart', e));
    wxApi.onTouchMove?.((e) => forwardNativeTouch('touchmove', e));
    wxApi.onTouchEnd?.((e) => forwardNativeTouch('touchend', e));
    wxApi.onTouchCancel?.((e) => forwardNativeTouch('touchcancel', e));
  } else {
    // Real WeChat Mini Game runtime (JSCore / V8 GameGlobal): forward wx touch to polyfilled DOM
    const primaryDispatch = (
      primaryCanvas as unknown as { dispatchEvent?: (ev: Record<string, unknown>) => boolean }
    ).dispatchEvent;

    const dispatchTouch = (domType: string, wxEvent: WxTouchEvent) => {
      const ev: Record<string, unknown> = {
        type: domType,
        touches: (wxEvent.touches ?? []).map(mapTouch),
        changedTouches: (wxEvent.changedTouches ?? []).map(mapTouch),
        targetTouches: (wxEvent.touches ?? []).map(mapTouch),
        timeStamp: wxEvent.timeStamp ?? Date.now(),
        target: primaryCanvas,
        currentTarget: primaryCanvas,
        _stopped: false,
        preventDefault() {},
        stopPropagation() {
          this._stopped = true;
        }
      };

      if (primaryDispatch) {
        primaryDispatch(ev);
      }
      if (!ev._stopped) {
        const stoppedAtDoc = docTarget.dispatch(ev);
        if (!stoppedAtDoc && !ev._stopped) {
          winTarget.dispatch(ev);
        }
      }
    };

    wxApi.onTouchStart?.((e) => dispatchTouch('touchstart', e));
    wxApi.onTouchMove?.((e) => dispatchTouch('touchmove', e));
    wxApi.onTouchEnd?.((e) => dispatchTouch('touchend', e));
    wxApi.onTouchCancel?.((e) => dispatchTouch('touchcancel', e));
  }

  // Bridge WeChat lifecycle visibility changes for BGM pause/resume
  const dispatchVisibility = (hidden: boolean) => {
    if (!existingDoc) {
      safeDefine(doc, 'hidden', hidden, true);
      safeDefine(doc, 'visibilityState', hidden ? 'hidden' : 'visible', true);
    }
    try {
      if (existingDoc && typeof g.Event === 'function' && typeof doc.dispatchEvent === 'function') {
        const NativeEventCtor = g.Event as new (type: string) => Event;
        (doc.dispatchEvent as (ev: Event) => boolean)(new NativeEventCtor('visibilitychange'));
      } else {
        docTarget.dispatch({ type: 'visibilitychange' });
      }
    } catch {
      // Ignore visibility dispatch error on host document
    }
  };

  wxApi.onHide?.(() => dispatchVisibility(true));
  wxApi.onShow?.(() => dispatchVisibility(false));
}

if (isWeChatMiniGame()) {
  installWxAdapter();
}
