/**
 * Cross-engine rounded rectangle path for CanvasRenderingContext2D.
 * Works identically on browsers, WeChat DevTools (older Chromium draft spec),
 * and mobile JSCore/V8 runtimes without relying on native `ctx.roundRect`.
 */
export function roundedRectPath(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number
): void {
  const radius = Math.max(0, Math.min(r, w / 2, h / 2));
  ctx.beginPath();
  ctx.moveTo(x + radius, y);
  ctx.lineTo(x + w - radius, y);
  if (radius > 0) ctx.quadraticCurveTo(x + w, y, x + w, y + radius);
  else ctx.lineTo(x + w, y);
  ctx.lineTo(x + w, y + h - radius);
  if (radius > 0) ctx.quadraticCurveTo(x + w, y + h, x + w - radius, y + h);
  else ctx.lineTo(x + w, y + h);
  ctx.lineTo(x + radius, y + h);
  if (radius > 0) ctx.quadraticCurveTo(x, y + h, x, y + h - radius);
  else ctx.lineTo(x, y + h);
  ctx.lineTo(x, y + radius);
  if (radius > 0) ctx.quadraticCurveTo(x, y, x + radius, y);
  else ctx.lineTo(x, y);
  ctx.closePath();
}
