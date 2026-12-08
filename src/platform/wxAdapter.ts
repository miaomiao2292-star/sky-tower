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
  toTempFilePathSync?(opts: {
    x?: number;
    y?: number;
    width?: number;
    height?: number;
    destWidth?: number;
    destHeight?: number;
    fileType?: 'png' | 'jpg';
    quality?: number;
  }): string;
  toTempFilePath?(opts: {
    x?: number;
    y?: number;
    width?: number;
    height?: number;
    destWidth?: number;
    destHeight?: number;
    fileType?: 'png' | 'jpg';
    quality?: number;
    success?: (res: { tempFilePath?: string }) => void;
    fail?: (err: unknown) => void;
  }): void;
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
  showShareImageMenu?: (opts: {
    path: string;
    needShowEntrance?: boolean;
    success?: () => void;
    fail?: (err: unknown) => void;
  }) => void;
  previewImage?: (opts: {
    urls: string[];
    current?: string;
    success?: () => void;
    fail?: (err: unknown) => void;
  }) => void;
  saveImageToPhotosAlbum?: (opts: {
    filePath: string;
    success?: () => void;
    fail?: (err: unknown) => void;
  }) => void;
  setInnerAudioOption?: (opts: { obeyMuteSwitch?: boolean; mixWithOther?: boolean }) => void;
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
        } catch (err) {
          console.error('[wx-event-err]', type, err);
        }
      }
    }
    return !event._stopped;
  }
}

export interface WxViewportMetrics {
  windowWidth: number;
  windowHeight: number;
  dpr: number;
  physicalWidth: number;
  physicalHeight: number;
}

let installed = false;
let primaryCanvas: HTMLCanvasElement | null = null;
let latestShareFloors = 0;
let cachedMetrics: WxViewportMetrics | null = null;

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

export function getWxViewportMetrics(): WxViewportMetrics | null {
  return cachedMetrics;
}

/**
 * Computes top safe inset in logical game coordinates so top HUD/headers clear
 * the notch and WeChat Mini Game top-right capsule button.
 */
export function getTopSafeInset(gameHeight: number, gameWidth = 900): number {
  const wxApi = getWx();
  if (!wxApi || typeof wxApi.createCanvas !== 'function') {
    return 16;
  }

  let winWidth = cachedMetrics?.windowWidth ?? 0;
  let winHeight = cachedMetrics?.windowHeight ?? 0;
  let dpr = cachedMetrics?.dpr ?? 0;
  if (!winWidth || !winHeight || !dpr) {
    try {
      const info = wxApi.getWindowInfo?.() ?? wxApi.getSystemInfoSync?.();
      winWidth = Number(info?.windowWidth ?? 375) || 375;
      winHeight = Number(info?.windowHeight ?? 667) || 667;
      dpr = Math.min(Math.max(Number(info?.pixelRatio ?? 2) || 2, 1), 2);
    } catch {
      winWidth = 375;
      winHeight = 667;
      dpr = 2;
    }
  }

  const physW = cachedMetrics?.physicalWidth ?? Math.round(winWidth * dpr);
  const physH = cachedMetrics?.physicalHeight ?? Math.round(winHeight * dpr);
  const fitScale = Math.min(physW / gameWidth, physH / gameHeight);
  const viewY = Math.round((physH - gameHeight * fitScale) / 2);

  try {
    const rect = wxApi.getMenuButtonBoundingClientRect?.();
    if (rect && Number.isFinite(rect.bottom) && rect.bottom > 0) {
      const capsuleBottomPhys = rect.bottom * dpr;
      const insetInViewport = Math.max(0, capsuleBottomPhys - viewY);
      return Math.min(240, Math.max(16, Math.round(insetInViewport / fitScale) + 14));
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
      title: `我刚盖到了 ${best} 层！快来挑战《高空叠楼大师》`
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

export async function exportCanvasToWxTempFile(
  canvas: HTMLCanvasElement | WxCanvas
): Promise<string | null> {
  const wxCanvas = canvas as WxCanvas;
  const width = Number(wxCanvas.width) || 750;
  const height = Number(wxCanvas.height) || 1200;

  if (typeof wxCanvas.toTempFilePathSync === 'function') {
    try {
      const path = wxCanvas.toTempFilePathSync({
        x: 0,
        y: 0,
        width,
        height,
        destWidth: width,
        destHeight: height,
        fileType: 'png',
        quality: 1
      });
      if (path) return path;
    } catch {
      // Fall through to async version
    }
  }

  if (typeof wxCanvas.toTempFilePath === 'function') {
    return await new Promise<string | null>((resolve) => {
      try {
        wxCanvas.toTempFilePath?.({
          x: 0,
          y: 0,
          width,
          height,
          destWidth: width,
          destHeight: height,
          fileType: 'png',
          quality: 1,
          success: (res) => resolve(res?.tempFilePath || null),
          fail: () => resolve(null)
        });
      } catch {
        resolve(null);
      }
    });
  }

  return null;
}

export async function sharePosterCanvas(
  canvas: HTMLCanvasElement | WxCanvas,
  shareTitle: string,
  filename: string,
  mode: 'image' | 'card' = 'image'
): Promise<{ ok: boolean; message: string }> {
  const wxApi = getWx();
  if (wxApi && typeof wxApi.createCanvas === 'function') {
    const tempFilePath = await exportCanvasToWxTempFile(canvas);
    if (!tempFilePath) {
      if (typeof wxApi.shareAppMessage === 'function') {
        try {
          wxApi.shareAppMessage({ title: shareTitle });
          return { ok: true, message: '已调起微信好友分享' };
        } catch {
          return { ok: false, message: '当前环境暂不支持导出海报图片' };
        }
      }
      return { ok: false, message: '当前环境暂不支持导出海报图片' };
    }

    if (mode === 'card' && typeof wxApi.shareAppMessage === 'function') {
      try {
        wxApi.shareAppMessage({
          title: shareTitle,
          imageUrl: tempFilePath
        });
        return { ok: true, message: '已生成战绩卡片，请选择好友转发' };
      } catch {
        // Fall through to image preview menu
      }
    }

    if (typeof wxApi.showShareImageMenu === 'function') {
      const shown = await new Promise<boolean>((resolve) => {
        try {
          wxApi.showShareImageMenu?.({
            path: tempFilePath,
            needShowEntrance: true,
            success: () => resolve(true),
            fail: () => resolve(false)
          });
        } catch {
          resolve(false);
        }
      });
      if (shown) {
        return { ok: true, message: '已打开海报分享与保存菜单' };
      }
    }

    if (typeof wxApi.previewImage === 'function') {
      try {
        wxApi.previewImage({ urls: [tempFilePath], current: tempFilePath });
        return { ok: true, message: '已打开大图预览，长按即可保存或转发好友' };
      } catch {
        // Fall through
      }
    }

    if (typeof wxApi.shareAppMessage === 'function') {
      try {
        wxApi.shareAppMessage({ title: shareTitle, imageUrl: tempFilePath });
        return { ok: true, message: '已调起微信好友分享' };
      } catch {
        return { ok: false, message: '分享调起失败，请稍后重试' };
      }
    }

    return { ok: false, message: '当前微信客户端暂不支持图片分享' };
  }

  // H5 Browser: prefer native OS Web Share with PNG file on mobile, fallback to PNG download
  const htmlCanvas = canvas as HTMLCanvasElement;
  let pngBlob: Blob | null = null;
  if (typeof htmlCanvas.toBlob === 'function') {
    pngBlob = await new Promise<Blob | null>((resolve) => {
      try {
        htmlCanvas.toBlob((blob) => resolve(blob), 'image/png');
      } catch {
        resolve(null);
      }
    });
  }

  if (
    pngBlob &&
    typeof navigator !== 'undefined' &&
    typeof navigator.share === 'function' &&
    typeof File !== 'undefined'
  ) {
    try {
      const file = new File([pngBlob], filename, { type: 'image/png' });
      const canShareFiles =
        typeof navigator.canShare !== 'function' || navigator.canShare({ files: [file] });
      if (canShareFiles) {
        await navigator.share({
          title: '高空叠楼大师 SKY TOWER',
          text: shareTitle,
          files: [file]
        });
        return { ok: true, message: '已调起系统分享菜单' };
      }
    } catch (err) {
      const name = (err as { name?: string } | null)?.name;
      if (name === 'AbortError') {
        return { ok: true, message: '已取消分享' };
      }
      // Fall back to direct image download below
    }
  }

  try {
    if (typeof document !== 'undefined' && typeof htmlCanvas.toDataURL === 'function') {
      const dataUrl = htmlCanvas.toDataURL('image/png');
      const link = document.createElement('a');
      link.download = filename;
      link.href = dataUrl;
      document.body?.appendChild?.(link);
      link.click();
      document.body?.removeChild?.(link);
      return { ok: true, message: '大楼全览海报已保存为 PNG 图片！' };
    }
  } catch {
    // Ignore download quirk
  }

  return { ok: false, message: '浏览器拦截了导出，请长按海报截图保存' };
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
  cachedMetrics = null;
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
  safeDefine(g, 'top', g);
  safeDefine(g, 'focus', () => {});
  safeDefine(g, 'blur', () => {});
  safeDefine(g, 'pageXOffset', 0);
  safeDefine(g, 'pageYOffset', 0);
  safeDefine(g, 'scrollX', 0);
  safeDefine(g, 'scrollY', 0);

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
  const dpr = Math.min(Math.max(pixelRatio, 1), 2);
  const physicalWidth = Math.round(windowWidth * dpr);
  const physicalHeight = Math.round(windowHeight * dpr);
  cachedMetrics = {
    windowWidth,
    windowHeight,
    dpr,
    physicalWidth,
    physicalHeight
  };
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
  safeDefine(docEl, 'clientLeft', 0);
  safeDefine(docEl, 'clientTop', 0);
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

  const primaryCanvasEmitter = new WxEventTarget();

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

    if (isPrimary) {
      safeDefine(
        record,
        'addEventListener',
        (t: string, l: ListenerFn) => primaryCanvasEmitter.addEventListener(t, l),
        true
      );
      safeDefine(
        record,
        'removeEventListener',
        (t: string, l: ListenerFn) => primaryCanvasEmitter.removeEventListener(t, l),
        true
      );
      safeDefine(
        record,
        'dispatchEvent',
        (ev: Record<string, unknown>) => primaryCanvasEmitter.dispatchEvent(ev),
        true
      );
    } else {
      ensureEventTarget(record);
    }

    safeDefine(
      record,
      'getBoundingClientRect',
      () => {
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
  rawPrimary.width = physicalWidth;
  rawPrimary.height = physicalHeight;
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

  const rawCanvasCtor =
    typeof g.HTMLCanvasElement === 'function'
      ? (g.HTMLCanvasElement as new () => unknown)
      : null;
  let canvasSupportedByNativeCtor = false;
  if (rawCanvasCtor) {
    try {
      canvasSupportedByNativeCtor = primaryCanvas instanceof rawCanvasCtor;
    } catch {
      canvasSupportedByNativeCtor = false;
    }
  }
  if (!canvasSupportedByNativeCtor) {
    class WxHTMLCanvasElement {
      public static [Symbol.hasInstance](instance: unknown): boolean {
        if (!instance || typeof instance !== 'object') return false;
        const c = instance as { getContext?: unknown; width?: unknown; height?: unknown };
        return (
          typeof c.getContext === 'function' &&
          typeof c.width === 'number' &&
          typeof c.height === 'number'
        );
      }
    }
    safeDefine(g, 'HTMLCanvasElement', WxHTMLCanvasElement, true);
  }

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
  try {
    wxApi.setInnerAudioOption?.({ obeyMuteSwitch: false });
  } catch {
    // Ignore on unsupported clients
  }
  if (typeof wxApi.createWebAudioContext === 'function') {
    const createWebAudioContext = wxApi.createWebAudioContext.bind(wxApi);
    const WxAudioContext = function AudioContext(): AudioContext {
      return createWebAudioContext();
    };
    safeDefine(g, 'AudioContext', WxAudioContext, true);
    safeDefine(g, 'webkitAudioContext', WxAudioContext, true);
  }

  // Bridge WeChat multi-touch events into unified DOM TouchEvents + PointerEvents
  const mapTouch = (t: WxTouch, idx: number) => {
    const cx = Number(t.clientX ?? t.pageX ?? 0);
    const cy = Number(t.clientY ?? t.pageY ?? 0);
    return {
      identifier: typeof t.identifier === 'number' ? t.identifier : idx,
      clientX: cx,
      clientY: cy,
      pageX: Number(t.pageX ?? cx),
      pageY: Number(t.pageY ?? cy),
      screenX: Number(t.screenX ?? cx),
      screenY: Number(t.screenY ?? cy),
      target: primaryCanvas
    };
  };

  const pointerTypeMap: Record<string, string> = {
    touchstart: 'pointerdown',
    touchmove: 'pointermove',
    touchend: 'pointerup',
    touchcancel: 'pointercancel'
  };

  const dispatchTouch = (domType: string, wxEvent: WxTouchEvent) => {
    const touches = (wxEvent.touches ?? []).map((t, i) => mapTouch(t, i));
    const rawChanged =
      wxEvent.changedTouches && wxEvent.changedTouches.length > 0
        ? wxEvent.changedTouches
        : wxEvent.touches ?? [];
    const changedTouches = rawChanged.map((t, i) => mapTouch(t, i));

    if (domType === 'touchstart' && changedTouches.length > 0) {
      const first = changedTouches[0];
      console.log('[wx-touch]', Math.round(first.clientX), Math.round(first.clientY));
    }

    const timeStamp = wxEvent.timeStamp ?? Date.now();
    const ev: Record<string, unknown> = {
      type: domType,
      touches,
      changedTouches,
      targetTouches: touches,
      timeStamp,
      bubbles: true,
      cancelable: true,
      defaultPrevented: false,
      target: primaryCanvas,
      currentTarget: primaryCanvas,
      _stopped: false,
      preventDefault() {
        this.defaultPrevented = true;
      },
      stopPropagation() {
        this._stopped = true;
      }
    };

    primaryCanvasEmitter.dispatchEvent(ev);
    if (!ev._stopped) {
      const stoppedAtDoc = docTarget.dispatch(ev);
      if (!stoppedAtDoc && !ev._stopped) {
        winTarget.dispatch(ev);
      }
    }

    if (typeof g.PointerEvent === 'function') {
      const ptrType = pointerTypeMap[domType];
      if (ptrType) {
        for (let i = 0; i < changedTouches.length; i++) {
          const pt = changedTouches[i];
          const ptrEv: Record<string, unknown> = {
            type: ptrType,
            pointerId: pt.identifier + 1,
            pointerType: 'touch',
            isPrimary: i === 0,
            clientX: pt.clientX,
            clientY: pt.clientY,
            pageX: pt.pageX,
            pageY: pt.pageY,
            screenX: pt.screenX,
            screenY: pt.screenY,
            buttons: domType === 'touchend' || domType === 'touchcancel' ? 0 : 1,
            timeStamp,
            bubbles: true,
            cancelable: true,
            defaultPrevented: false,
            target: primaryCanvas,
            currentTarget: primaryCanvas,
            preventDefault() {
              this.defaultPrevented = true;
            },
            stopPropagation() {}
          };
          primaryCanvasEmitter.dispatchEvent(ptrEv);
        }
      }
    }
  };

  wxApi.onTouchStart?.((e) => dispatchTouch('touchstart', e));
  wxApi.onTouchMove?.((e) => dispatchTouch('touchmove', e));
  wxApi.onTouchEnd?.((e) => dispatchTouch('touchend', e));
  wxApi.onTouchCancel?.((e) => dispatchTouch('touchcancel', e));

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
