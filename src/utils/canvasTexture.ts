import type Phaser from 'phaser';

interface InternalTextureSource {
  isCanvas?: boolean;
  glTexture?: unknown;
  flipY?: boolean;
  renderer?: {
    gl?: unknown;
    createCanvasTexture?: (
      canvas: HTMLCanvasElement,
      noRepeat?: boolean,
      flipY?: boolean
    ) => unknown;
  };
}

/**
 * Ensures Phaser's TextureSource treats WeChat offscreen canvases as valid canvas sources
 * (even when `source instanceof HTMLCanvasElement` is false in WeChat DevTools / subcontexts)
 * and forces a WebGL texture upload via `refresh()`.
 */
export function refreshCanvasTexture(tex: Phaser.Textures.CanvasTexture | null): void {
  if (!tex) return;
  const src = tex.source?.[0] as InternalTextureSource | undefined;
  if (src) {
    src.isCanvas = true;
    if (
      !src.glTexture &&
      src.renderer?.gl &&
      typeof src.renderer.createCanvasTexture === 'function'
    ) {
      src.glTexture = src.renderer.createCanvasTexture(
        tex.getCanvas(),
        false,
        Boolean(src.flipY)
      );
    }
  }
  tex.refresh();
}
