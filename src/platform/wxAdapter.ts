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

export interface WxMenuButtonRect {
  top: number;
  right: number;
  bottom: number;
  left: number;
  width: number;
  height: number;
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
  getMenuButtonBoundingClientRect?: () => WxMenuButtonRect;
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

/**
 * Lightweight shared EventTarget base for polyfilled window, document, DOM nodes, and canvases.
 */
export class WxEventTarget {
  private readonly _listeners = new Map<string, Set<ListenerFn>>();

  public addEventListener(
    type: string,
    listener: ListenerFn | { handleEvent?: ListenerFn }
  ): void {
    const fn =
      typeof listener === 'function'
        ? listener
        : listener && typeof listener.handleEvent === 'function'
          ? listener.handleEvent.bind(listener)
          : null;
    if (!fn) return;
    let set = this._listeners.get(type);
    if (!set) {
      set = new Set<ListenerFn>();
      this._listeners.set(type, set);
    }
    set.add(fn);
  }

  public removeEventListener(type: string, listener: ListenerFn): void {
    const set = this._listeners.get(type);
    if (!set) return;
    set.delete(listener);
  }

  public dispatchEvent(event: Record<string, unknown>): boolean {
    const type = String(event.type || '');
    const set = this._listeners.get(type);
    if (set && set.size > 0) {
      for (const fn of Array.from(set)) {
        try {
          fn.call(this, event);
        } catch {
          // Keep remaining listeners running
        }
      }
    }
    return !event._stopped;
  }
}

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

/**
 * Computes top safe inset in logical game coordinates so top HUD/headers clear
 * the notch and WeChat Mini Game top-right capsule button.
 */
export function getTopSafeInset(gameHeight: number): number {
  const wxApi = getWx();
  if (!wxApi || typeof wxApi.createCanvas !== 'function') {
    return 16;
  }

  let winHeight = 0;
  try {
    winHeight = Number(wxApi.getWindowInfo?.()?.windowHeight ?? 0);
  } catch {
    winHeight = 0;
  }
  if (!winHeight) {
    try {
      winHeight = Number(wxApi.getSystemInfoSync?.()?.windowHeight ?? 0);
    } catch {
      winHeight = 0;
    }
  }
  if (!winHeight) {
    winHeight = 667;
  }

  try {
    const rect = wxApi.getMenuButtonBoundingClientRect?.();
    if (rect && Number.isFinite(rect.bottom) && rect.bottom > 0) {
      const scaledBottom = Math.round((rect.bottom / winHeight) * gameHeight);
      return Math.min(240, Math.max(16, scaledBottom + 14));
    }
  } catch {
    // Fall back to safe percentage margin
  }

  return Math.round(gameHeight * 0.1) + 14;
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

function ensureEventTarget(target: Record<string, unknown>): {
  dispatch: (event: Record<string, unknown>) => boolean;
} {
  const emitter = new WxEventTarget();
  const hasNative =
    typeof target.addEventListener === 'function' &&
    typeof target.removeEventListener === 'function' &&
    typeof target.dispatchEvent === 'function';

  if (!hasNative) {
    safeDefine(target, 'addEventListener', (t: string, l: ListenerFn) =>
      emitter.addEventListener(t, l)
    );
    safeDefine(target, 'removeEventListener', (t: string, l: ListenerFn) =>
      emitter.removeEventListener(t, l)
    );
    safeDefine(target, 'dispatchEvent', (ev: Record<string, unknown>) => {
      emitter.dispatchEvent(ev);
      return true;
    });
  }

  const dispatch = (event: Record<string, unknown>): boolean => {
    if (hasNative && typeof target.dispatchEvent === 'function') {
      try {
        (target.dispatchEvent as (ev: unknown) => boolean)(event);
      } catch {
        // Ignore if native Event instance is required
      }
      return Boolean(event._stopped);
    }
    emitter.dispatchEvent(event);
    return Boolean(event._stopped);
  };

  return { dispatch };
}

function applyRoundRectPolyfill(ctx: Record<string, unknown>): void {
  const nativeRoundRect =
    typeof ctx.roundRect === 'function'
      ? (ctx.roundRect as (x: number, y: number, w: number, h: number, radii?: unknown) => void).bind(
          ctx
        )
      : null;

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
      const rArr = Array.isArray(radii) ? radii : [radii];
      if (nativeRoundRect) {
        try {
          nativeRoundRect(x, y, w, h, rArr);
          return;
        } catch {
          // Fall back to pure Canvas2D curve path if host implementation throws
        }
      }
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
    const el = new WxEventTarget() as unknown as Record<string, unknown>;
    el.tagName = tagName.toUpperCase();
    el.nodeName = tagName.toUpperCase();
    el.nodeType = 1;
    el.style = {} as Record<string, unknown>;
    el.children = [] as unknown[];
    el.clientWidth = windowWidth;
    el.clientHeight = windowHeight;
    el.offsetWidth = windowWidth;
    el.offsetHeight = windowHeight;
    el.ontouchstart = null;
    el.appendChild = function appendChild(child: unknown) {
      (this.children as unknown[]).push(child);
      return child;
    };
    el.removeChild = function removeChild(child: unknown) {
      const list = this.children as unknown[];
      const idx = list.indexOf(child);
      if (idx >= 0) list.splice(idx, 1);
      return child;
    };
    el.insertBefore = function insertBefore(child: unknown) {
      (this.children as unknown[]).push(child);
      return child;
    };
    el.contains = function contains(child: unknown) {
      return (this.children as unknown[]).includes(child);
    };
    el.setAttribute = () => {};
    el.getAttribute = () => null;
    el.remove = () => {};
    el.focus = () => {};
    el.blur = () => {};
    el.canPlayType = () => '';
    el.getBoundingClientRect = () => ({
      left: 0,
      top: 0,
      x: 0,
      y: 0,
      width: windowWidth,
      height: windowHeight,
      right: windowWidth,
      bottom: windowHeight
    });
    return el;
  };

  // Unconditionally obtain or create document, then safely patch missing DOM nodes
  const docTargetObj =
    g.document && typeof g.document === 'object'
      ? (g.document as Record<string, unknown>)
      : (new WxEventTarget() as unknown as Record<string, unknown>);
  safeDefine(g, 'document', docTargetObj);
  const doc =
    g.document && typeof g.document === 'object'
      ? (g.document as Record<string, unknown>)
      : docTargetObj;

  const stubHtml = createStubElement('html');
  const stubBody = createStubElement('body');
  const stubHead = createStubElement('head');

  safeDefine(doc, 'documentElement', stubHtml);
  const docEl =
    doc.documentElement && typeof doc.documentElement === 'object'
      ? (doc.documentElement as Record<string, unknown>)
      : stubHtml;
  if (!('ontouchstart' in docEl)) {
    safeDefine(docEl, 'ontouchstart', null, true);
  }
  safeDefine(docEl, 'style', {});
  safeDefine(docEl, 'clientWidth', windowWidth);
  safeDefine(docEl, 'clientHeight', windowHeight);
  safeDefine(docEl, 'offsetWidth', windowWidth);
  safeDefine(docEl, 'offsetHeight', windowHeight);
  safeDefine(docEl, 'appendChild', stubHtml.appendChild);
  safeDefine(docEl, 'removeChild', stubHtml.removeChild);
  safeDefine(docEl, 'contains', stubHtml.contains);
  safeDefine(docEl, 'getBoundingClientRect', stubHtml.getBoundingClientRect);
  ensureEventTarget(docEl);

  safeDefine(doc, 'body', stubBody);
  const docBody =
    doc.body && typeof doc.body === 'object' ? (doc.body as Record<string, unknown>) : stubBody;
  safeDefine(docBody, 'style', {});
  safeDefine(docBody, 'clientWidth', windowWidth);
  safeDefine(docBody, 'clientHeight', windowHeight);
  safeDefine(docBody, 'appendChild', stubBody.appendChild);
  safeDefine(docBody, 'removeChild', stubBody.removeChild);
  safeDefine(docBody, 'contains', stubBody.contains);
  safeDefine(docBody, 'getBoundingClientRect', stubBody.getBoundingClientRect);
  ensureEventTarget(docBody);

  safeDefine(doc, 'head', stubHead);
  const docHead =
    doc.head && typeof doc.head === 'object' ? (doc.head as Record<string, unknown>) : stubHead;
  safeDefine(docHead, 'appendChild', stubHead.appendChild);
  safeDefine(docHead, 'removeChild', stubHead.removeChild);
  ensureEventTarget(docHead);

  safeDefine(doc, 'readyState', 'complete');
  safeDefine(doc, 'visibilityState', 'visible');
  safeDefine(doc, 'hidden', false);

  const docTarget = ensureEventTarget(doc);
  const winTarget = ensureEventTarget(g);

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
    safeDefine(record, 'parentElement', docBody);

    ensureEventTarget(record);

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

  const createElementFn = (tagName: string): unknown => {
    const tag = String(tagName || '').toLowerCase();
    if (tag === 'canvas') {
      return enhanceCanvas(wxApi.createCanvas!(), false);
    }
    if (tag === 'img' || tag === 'image') {
      return wxApi.createImage ? wxApi.createImage() : createStubElement('img');
    }
    return createStubElement(tag || 'div');
  };

  safeDefine(doc, 'createElement', createElementFn, typeof doc.createElement !== 'function');
  safeDefine(doc, 'createElementNS', (_ns: string, tagName: string) => createElementFn(tagName));
  safeDefine(doc, 'getElementById', (id: string) =>
    id === 'canvas' || id === 'game' ? primaryCanvas : null
  );
  safeDefine(doc, 'getElementsByTagName', (tagName: string) => {
    const tag = String(tagName || '').toLowerCase();
    if (tag === 'head') return [docHead];
    if (tag === 'body') return [docBody];
    if (tag === 'canvas' && primaryCanvas) return [primaryCanvas];
    if (tag === 'html') return [docEl];
    return [];
  });
  safeDefine(doc, 'querySelector', (selector: string) =>
    selector === 'canvas' ? primaryCanvas : null
  );
  safeDefine(doc, 'querySelectorAll', (selector: string) =>
    selector === 'canvas' && primaryCanvas ? [primaryCanvas] : []
  );
  safeDefine(doc, 'elementFromPoint', () => primaryCanvas, true);

  safeDefine(g, 'innerWidth', windowWidth);
  safeDefine(g, 'innerHeight', windowHeight);
  safeDefine(g, 'devicePixelRatio', pixelRatio);
  safeDefine(g, 'screen', {
    width: screenWidth,
    height: screenHeight,
    availWidth: windowWidth,
    availHeight: windowHeight
  });
  if (!('ontouchstart' in g)) {
    safeDefine(g, 'ontouchstart', null, true);
  }

  const defaultUserAgent = `Mozilla/5.0 (iPhone; CPU iPhone OS 16_0 like Mac OS X) MicroMessenger MiniGame (${platform})`;
  safeDefine(g, 'navigator', {
    userAgent: defaultUserAgent,
    platform,
    language,
    appVersion: '5.0',
    maxTouchPoints: 5,
    onLine: true
  });
  if (g.navigator && typeof g.navigator === 'object') {
    const nav = g.navigator as Record<string, unknown>;
    if (!nav.userAgent) safeDefine(nav, 'userAgent', defaultUserAgent, true);
    if (!nav.appVersion) safeDefine(nav, 'appVersion', '5.0', true);
    if (typeof nav.maxTouchPoints !== 'number') safeDefine(nav, 'maxTouchPoints', 5, true);
    safeDefine(nav, 'platform', platform);
    safeDefine(nav, 'language', language);
    safeDefine(nav, 'onLine', true);
  }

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

  // Bridge WeChat multi-touch events into standard DOM TouchEvents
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
    safeDefine(doc, 'hidden', hidden, true);
    safeDefine(doc, 'visibilityState', hidden ? 'hidden' : 'visible', true);
    try {
      if (typeof g.Event === 'function' && typeof doc.dispatchEvent === 'function') {
        const NativeEventCtor = g.Event as new (type: string) => Event;
        const ev = new NativeEventCtor('visibilitychange');
        if (ev instanceof Object && typeof ev.type === 'string') {
          (doc.dispatchEvent as (ev: unknown) => boolean)(ev);
          return;
        }
      }
      docTarget.dispatch({ type: 'visibilitychange' });
    } catch {
      // Fallback to custom dispatch if host rejects custom Event
      docTarget.dispatch({ type: 'visibilitychange' });
    }
  };

  wxApi.onHide?.(() => dispatchVisibility(true));
  wxApi.onShow?.(() => dispatchVisibility(false));
}

if (isWeChatMiniGame()) {
  installWxAdapter();
}
