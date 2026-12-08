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

export interface WxSystemInfo extends WxWindowInfo {
  platform?: string;
  language?: string;
}

export interface WxMiniGameApi {
  createCanvas?: () => WxCanvas;
  createImage?: () => Record<string, unknown>;
  createWebAudioContext?: () => AudioContext;
  getWindowInfo?: () => WxWindowInfo;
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

export function getWx(): WxMiniGameApi | undefined {
  const g = getGlobalObject();
  const candidate =
    (g.wx as WxMiniGameApi | undefined) ??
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

  target.addEventListener = (type: string, listener: ListenerFn | { handleEvent?: ListenerFn }) => {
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

  target.removeEventListener = (type: string, listener: ListenerFn) => {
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

  target.dispatchEvent = (event: Record<string, unknown>) => {
    dispatch(event);
    return true;
  };

  return { dispatch };
}

function applyRoundRectPolyfill(ctx: Record<string, unknown>): void {
  if (typeof ctx.roundRect === 'function') return;

  ctx.roundRect = function roundRect(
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
  };
}

export function installWxAdapter(): void {
  if (installed) return;
  const wxApi = getWx();
  if (!wxApi || typeof wxApi.createCanvas !== 'function') return;
  installed = true;

  const g = getGlobalObject();
  g.window = g;
  g.self = g;
  g.global = g;

  const winInfo: WxSystemInfo = (() => {
    try {
      const info = wxApi.getWindowInfo ? wxApi.getWindowInfo() : wxApi.getSystemInfoSync?.();
      return info ?? {};
    } catch {
      return {};
    }
  })();

  const sysInfo: WxSystemInfo = (() => {
    try {
      return wxApi.getSystemInfoSync?.() ?? {};
    } catch {
      return {};
    }
  })();

  const windowWidth = Number(winInfo.windowWidth ?? sysInfo.windowWidth ?? 375) || 375;
  const windowHeight = Number(winInfo.windowHeight ?? sysInfo.windowHeight ?? 667) || 667;
  const pixelRatio = Number(winInfo.pixelRatio ?? sysInfo.pixelRatio ?? 2) || 2;
  const screenWidth = Number(winInfo.screenWidth ?? sysInfo.screenWidth ?? windowWidth) || windowWidth;
  const screenHeight =
    Number(winInfo.screenHeight ?? sysInfo.screenHeight ?? windowHeight) || windowHeight;

  const bootTime = Date.now();
  if (!g.performance || typeof (g.performance as { now?: unknown }).now !== 'function') {
    g.performance = {
      now: () => Date.now() - bootTime
    };
  }

  if (typeof g.requestAnimationFrame !== 'function') {
    g.requestAnimationFrame = (cb: (ts: number) => void) =>
      setTimeout(() => cb(Date.now() - bootTime), 16) as unknown as number;
  }
  if (typeof g.cancelAnimationFrame !== 'function') {
    g.cancelAnimationFrame = (id: number) => clearTimeout(id);
  }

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

  const head = createStubElement('head');
  const body = createStubElement('body');
  const documentElement = createStubElement('html');

  const doc: Record<string, unknown> = {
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
      record.style = {};
    }
    record.tagName = 'CANVAS';
    record.nodeName = 'CANVAS';
    record.nodeType = 1;
    record.ownerDocument = doc;
    record.focus = typeof record.focus === 'function' ? record.focus : () => {};
    record.blur = typeof record.blur === 'function' ? record.blur : () => {};
    record.parentElement = body;

    if (typeof record.addEventListener !== 'function') {
      attachEventTarget(record);
    }

    record.getBoundingClientRect = () => {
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
    };

    const rawGetContext = canvas.getContext.bind(canvas);
    canvas.getContext = (type: string, attrs?: Record<string, unknown>) => {
      const ctx = rawGetContext(type, attrs) as Record<string, unknown> | null;
      if (ctx && type === '2d') {
        applyRoundRectPolyfill(ctx);
      }
      return ctx;
    };

    return canvas as unknown as HTMLCanvasElement;
  };

  // CRITICAL: first wx.createCanvas() creates the on-screen main canvas in WeChat Mini Game
  const rawPrimary = wxApi.createCanvas();
  primaryCanvas = enhanceCanvas(rawPrimary, true);
  g.canvas = primaryCanvas;

  doc.createElement = (tagName: string) => {
    const tag = String(tagName || '').toLowerCase();
    if (tag === 'canvas') {
      return enhanceCanvas(wxApi.createCanvas!(), false);
    }
    if (tag === 'img' || tag === 'image') {
      return wxApi.createImage ? wxApi.createImage() : createStubElement('img');
    }
    return createStubElement(tag || 'div');
  };
  doc.createElementNS = (_ns: string, tagName: string) =>
    (doc.createElement as (tag: string) => unknown)(tagName);
  doc.getElementById = () => body;
  doc.getElementsByTagName = (tagName: string) => {
    const tag = String(tagName || '').toLowerCase();
    if (tag === 'head') return [head];
    if (tag === 'body') return [body];
    if (tag === 'canvas') return [primaryCanvas];
    return [];
  };
  doc.querySelector = () => null;
  doc.querySelectorAll = () => [];

  g.document = doc;
  g.innerWidth = windowWidth;
  g.innerHeight = windowHeight;
  g.devicePixelRatio = pixelRatio;
  g.screen = {
    width: screenWidth,
    height: screenHeight,
    availWidth: windowWidth,
    availHeight: windowHeight
  };
  g.ontouchstart = null;

  g.navigator = {
    userAgent: `Mozilla/5.0 (iPhone; CPU iPhone OS 16_0 like Mac OS X) MicroMessenger MiniGame (${sysInfo.platform ?? 'unknown'})`,
    platform: sysInfo.platform ?? 'devtools',
    language: sysInfo.language ?? 'zh_CN',
    appVersion: '5.0',
    maxTouchPoints: 5,
    onLine: true
  };

  g.location = {
    href: 'https://servicewechat.com/',
    protocol: 'https:',
    host: 'servicewechat.com',
    hostname: 'servicewechat.com',
    pathname: '/',
    search: '',
    hash: ''
  };

  const canvasCtor =
    (primaryCanvas as unknown as { constructor?: unknown }).constructor ||
    function HTMLCanvasElement() {};
  g.HTMLCanvasElement = canvasCtor;

  const WxImage = function Image(): unknown {
    return wxApi.createImage ? wxApi.createImage() : createStubElement('img');
  };
  g.Image = WxImage;
  g.HTMLImageElement = WxImage;

  if (typeof g.HTMLElement === 'undefined') g.HTMLElement = function HTMLElement() {};
  if (typeof g.Element === 'undefined') g.Element = g.HTMLElement;
  if (typeof g.Node === 'undefined') g.Node = g.HTMLElement;
  if (typeof g.Event === 'undefined') {
    g.Event = function Event(this: Record<string, unknown>, type: string) {
      this.type = type;
    };
  }
  if (typeof g.CustomEvent === 'undefined') {
    g.CustomEvent = g.Event;
  }

  // Bridge WeChat Web Audio factory into a constructible AudioContext
  if (typeof wxApi.createWebAudioContext === 'function') {
    const createWebAudioContext = wxApi.createWebAudioContext.bind(wxApi);
    const WxAudioContext = function AudioContext(): AudioContext {
      return createWebAudioContext();
    };
    g.AudioContext = WxAudioContext;
    g.webkitAudioContext = WxAudioContext;
  }

  // Bridge WeChat multi-touch events into standard DOM TouchEvents
  const primaryDispatch = (
    primaryCanvas as unknown as { dispatchEvent?: (ev: Record<string, unknown>) => boolean }
  ).dispatchEvent;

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

  // Bridge WeChat lifecycle visibility changes for BGM pause/resume
  wxApi.onHide?.(() => {
    doc.hidden = true;
    doc.visibilityState = 'hidden';
    docTarget.dispatch({ type: 'visibilitychange' });
  });
  wxApi.onShow?.(() => {
    doc.hidden = false;
    doc.visibilityState = 'visible';
    docTarget.dispatch({ type: 'visibilitychange' });
  });
}

if (isWeChatMiniGame()) {
  installWxAdapter();
}
