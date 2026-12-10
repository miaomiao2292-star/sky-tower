import Phaser from 'phaser';
import {
  BLOCK_HEIGHT,
  BLOCK_WIDTH,
  FACADE_THEMES,
  FacadeTheme,
  LOBBY_HEIGHT,
  LOBBY_WIDTH
} from '../config/constants.ts';
import {
  BUILDING_THEMES,
  type BuildingThemeDef,
  getThemeBlockTextureKey,
  getThemeLobbyTextureKey,
  getThemeSkyLobbyTextureKey
} from '../data/themes.ts';
import { BUILDING_TIERS, BuildingTier } from '../rules/cityRules.ts';
import { roundedRectPath } from '../utils/canvas2d.ts';
import { refreshCanvasTexture } from '../utils/canvasTexture.ts';

function drawGlassFloorBlock(
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number,
  theme: FacadeTheme,
  skinStyle?: { neonGrid?: boolean; marbleShimmer?: boolean; warmSunset?: boolean }
): void {
  const slabH = Math.round(h * 0.14);
  const copingH = Math.round(h * 0.045);
  const glassTopY = copingH;
  const glassH = h - slabH - copingH;

  // 1. Base curtain-wall glass gradient
  const glassGrad = ctx.createLinearGradient(0, glassTopY, w, h - slabH);
  glassGrad.addColorStop(0, theme.glassTop);
  glassGrad.addColorStop(0.52, theme.glassMid);
  glassGrad.addColorStop(1, theme.glassBottom);
  ctx.fillStyle = glassGrad;
  ctx.fillRect(0, glassTopY, w, glassH);

  // 2. Subtle directional side shading (left sunlit, right deeper)
  const sideShade = ctx.createLinearGradient(0, 0, w, 0);
  sideShade.addColorStop(0, 'rgba(255, 255, 255, 0.14)');
  sideShade.addColorStop(0.25, 'rgba(255, 255, 255, 0.02)');
  sideShade.addColorStop(0.78, 'rgba(0, 8, 20, 0.06)');
  sideShade.addColorStop(1, 'rgba(0, 6, 16, 0.24)');
  ctx.fillStyle = sideShade;
  ctx.fillRect(0, glassTopY, w, glassH);

  // 3. Staggered warm interior office lights behind glass
  const cols = 6;
  const rows = 2;
  const cellW = w / cols;
  const cellH = glassH / rows;

  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      const seed = (theme.id * 13 + r * 7 + c * 5) % 11;
      const isLit = seed < 6;
      const cx = c * cellW;
      const cy = glassTopY + r * cellH;

      if (isLit) {
        const roomGlow = ctx.createLinearGradient(cx, cy, cx, cy + cellH);
        const alpha = seed < 2 ? 0.56 : seed < 4 ? 0.36 : 0.22;
        roomGlow.addColorStop(0, theme.warmGlow.replace(/[\d.]+\)$/, `${alpha})`));
        roomGlow.addColorStop(0.65, theme.warmGlow.replace(/[\d.]+\)$/, `${alpha * 0.42})`));
        roomGlow.addColorStop(1, 'rgba(255, 200, 120, 0.02)');
        ctx.fillStyle = roomGlow;
        ctx.fillRect(cx + 5, cy + 5, cellW - 10, cellH - 8);

        // Warm recessed ceiling light strip
        ctx.fillStyle = `rgba(255, 245, 214, ${Math.min(0.88, alpha + 0.25)})`;
        ctx.fillRect(cx + 14, cy + 8, cellW - 28, 5);
      } else {
        ctx.fillStyle = 'rgba(5, 12, 24, 0.26)';
        ctx.fillRect(cx + 5, cy + 5, cellW - 10, cellH - 8);
      }
    }
  }

  // 4. Diagonal specular glass reflection bands (clipped to glass area)
  ctx.save();
  ctx.beginPath();
  ctx.rect(0, glassTopY, w, glassH);
  ctx.clip();

  const drawDiagBand = (xStart: number, bandW: number, alphaTop: number, alphaBot: number) => {
    const reflGrad = ctx.createLinearGradient(xStart, glassTopY, xStart + bandW, glassTopY + glassH);
    reflGrad.addColorStop(0, `rgba(235, 248, 255, ${alphaTop})`);
    reflGrad.addColorStop(1, `rgba(210, 236, 255, ${alphaBot})`);
    ctx.fillStyle = reflGrad;
    ctx.beginPath();
    ctx.moveTo(xStart, glassTopY);
    ctx.lineTo(xStart + bandW, glassTopY);
    ctx.lineTo(xStart + bandW - glassH * 0.62, glassTopY + glassH);
    ctx.lineTo(xStart - glassH * 0.62, glassTopY + glassH);
    ctx.closePath();
    ctx.fill();
  };

  drawDiagBand(w * 0.26, w * 0.16, 0.26, 0.06);
  drawDiagBand(w * 0.46, w * 0.05, 0.23, 0.05);
  drawDiagBand(w * 0.78, w * 0.11, 0.14, 0.02);
  ctx.restore();

  // 5. Fine metallic curtain-wall mullion grid
  const midY = Math.round(glassTopY + glassH * 0.5);
  ctx.fillStyle = theme.mullionShadow;
  ctx.fillRect(0, midY - 3, w, 8);
  ctx.fillStyle = theme.mullionMain;
  ctx.fillRect(0, midY - 2, w, 5);
  ctx.fillStyle = theme.mullionHighlight;
  ctx.fillRect(0, midY - 2, w, 2);

  for (let c = 0; c <= cols; c++) {
    const mx = Math.round(c * cellW);
    const xPos = c === 0 ? 0 : c === cols ? w - 7 : mx - 3;
    ctx.fillStyle = theme.mullionShadow;
    ctx.fillRect(xPos, glassTopY, 7, glassH);
    ctx.fillStyle = theme.mullionMain;
    ctx.fillRect(xPos + 2, glassTopY, 4, glassH);
    ctx.fillStyle = theme.mullionHighlight;
    ctx.fillRect(xPos + 2, glassTopY, 2, glassH);
  }

  // 6. Top brushed-metal coping rim
  ctx.fillStyle = theme.accentRim;
  ctx.fillRect(0, 0, w, Math.max(4, copingH * 0.45));
  ctx.fillStyle = theme.mullionMain;
  ctx.fillRect(0, Math.max(4, copingH * 0.45), w, copingH - Math.max(4, copingH * 0.45));

  // 7. Bottom concrete / steel structural slab + contact shadow
  const slabY = h - slabH;
  const slabGrad = ctx.createLinearGradient(0, slabY, 0, h);
  slabGrad.addColorStop(0, theme.slabTop);
  slabGrad.addColorStop(0.22, theme.slabBody);
  slabGrad.addColorStop(0.82, theme.slabShadow);
  slabGrad.addColorStop(1, '#10161e');
  ctx.fillStyle = slabGrad;
  ctx.fillRect(0, slabY, w, slabH);

  ctx.fillStyle = 'rgba(255, 255, 255, 0.36)';
  ctx.fillRect(0, slabY, w, 3);

  ctx.fillStyle = 'rgba(0, 0, 0, 0.25)';
  for (let c = 1; c < cols; c++) {
    ctx.fillRect(Math.round(c * cellW), slabY + 3, 2, slabH - 5);
  }

  // 8. Crisp 1px-2px Retina edge highlights & dark perimeter definition
  ctx.fillStyle = 'rgba(235, 248, 255, 0.72)';
  ctx.fillRect(0, 0, w, 3); // top specular rim
  ctx.fillRect(0, 0, 3, h - slabH); // sunlit left glass edge
  ctx.fillStyle = 'rgba(185, 220, 248, 0.42)';
  ctx.fillRect(w - 3, 0, 3, h - slabH); // crisp right glass edge
  ctx.strokeStyle = 'rgba(12, 22, 36, 0.48)';
  ctx.lineWidth = 2;
  ctx.strokeRect(1, 1, w - 2, h - 2);

  // 9. Theme-exclusive architectural finishing details
  if (skinStyle?.warmSunset) {
    // Sunset amber horizon shimmer & warm floor-lamp glow at lower sill
    const sunsetSheen = ctx.createLinearGradient(0, glassTopY, w, slabY);
    sunsetSheen.addColorStop(0, 'rgba(255, 212, 128, 0.22)');
    sunsetSheen.addColorStop(0.55, 'rgba(255, 136, 56, 0.14)');
    sunsetSheen.addColorStop(1, 'rgba(255, 186, 92, 0.08)');
    ctx.fillStyle = sunsetSheen;
    ctx.fillRect(0, glassTopY, w, glassH);

    ctx.fillStyle = 'rgba(255, 198, 108, 0.72)';
    ctx.fillRect(6, slabY - 5, w - 12, 4);
  } else if (skinStyle?.neonGrid) {
    // Cyber Neon tech micro-grid & dual cyan/magenta LED edge rails
    ctx.strokeStyle = 'rgba(56, 240, 255, 0.22)';
    ctx.lineWidth = 1.5;
    for (let gx = 24; gx < w; gx += 24) {
      ctx.beginPath();
      ctx.moveTo(gx, glassTopY);
      ctx.lineTo(gx, slabY);
      ctx.stroke();
    }
    ctx.fillStyle = '#38f0ff';
    ctx.fillRect(0, 0, w, 5);
    ctx.fillStyle = '#ff42d9';
    ctx.fillRect(0, slabY - 4, w, 4);
    ctx.fillStyle = 'rgba(56, 240, 255, 0.9)';
    ctx.fillRect(0, glassTopY, 4, glassH);
    ctx.fillStyle = 'rgba(255, 66, 217, 0.9)';
    ctx.fillRect(w - 4, glassTopY, 4, glassH);
  } else if (skinStyle?.marbleShimmer) {
    // Gilded Jade white marble architectural frieze & brushed gold trim
    ctx.fillStyle = '#f8f5ee';
    ctx.fillRect(0, 0, w, copingH + 8);
    ctx.fillStyle = '#e6c263';
    ctx.fillRect(0, copingH + 6, w, 4);
    ctx.fillRect(0, slabY - 4, w, 4);

    // Subtle ivory marble veins along structural slab
    ctx.strokeStyle = 'rgba(180, 168, 146, 0.38)';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(w * 0.14, slabY + 8);
    ctx.lineTo(w * 0.28, h - 6);
    ctx.moveTo(w * 0.62, slabY + 5);
    ctx.lineTo(w * 0.74, h - 8);
    ctx.stroke();

    ctx.strokeStyle = 'rgba(235, 198, 92, 0.85)';
    ctx.lineWidth = 3;
    ctx.strokeRect(1.5, 1.5, w - 3, h - 3);
  }
}

const GOLD_FEVER_THEME: FacadeTheme = {
  id: 99,
  name: 'Liquid Gold',
  glassTop: '#78510e',
  glassMid: '#dba42e',
  glassBottom: '#69440a',
  mullionMain: '#f2cd6b',
  mullionHighlight: '#fff6d1',
  mullionShadow: '#664308',
  warmGlow: 'rgba(255, 246, 195, 0.88)',
  slabTop: '#ffeaa8',
  slabBody: '#b88625',
  slabShadow: '#4f3508',
  accentRim: '#fff9de'
};

function drawLiquidGoldBlock(ctx: CanvasRenderingContext2D, w: number, h: number): void {
  drawGlassFloorBlock(ctx, w, h, GOLD_FEVER_THEME);

  // Extra liquid-gold specular sheen & crisp radiant border
  const shimmer = ctx.createLinearGradient(0, 0, w, h);
  shimmer.addColorStop(0, 'rgba(255, 248, 200, 0.24)');
  shimmer.addColorStop(0.45, 'rgba(255, 232, 130, 0.06)');
  shimmer.addColorStop(0.55, 'rgba(255, 252, 220, 0.28)');
  shimmer.addColorStop(1, 'rgba(255, 205, 75, 0.14)');
  ctx.fillStyle = shimmer;
  ctx.fillRect(0, 0, w, h);

  ctx.strokeStyle = 'rgba(255, 242, 179, 0.92)';
  ctx.lineWidth = 4;
  ctx.strokeRect(2, 2, w - 4, h - 4);
}

const CITY_FACADE_THEMES: Record<BuildingTier, FacadeTheme> = {
  blue: {
    id: 101,
    name: 'City Blue',
    glassTop: '#16457a',
    glassMid: '#266db8',
    glassBottom: '#10345c',
    mullionMain: '#8fb3d9',
    mullionHighlight: '#d9ecff',
    mullionShadow: '#1e334a',
    warmGlow: 'rgba(255, 224, 152, 0.78)',
    slabTop: '#b4c8de',
    slabBody: '#556c85',
    slabShadow: '#202b38',
    accentRim: '#e3f1ff'
  },
  red: {
    id: 102,
    name: 'City Red',
    glassTop: '#5e1d26',
    glassMid: '#9c3340',
    glassBottom: '#421218',
    mullionMain: '#c99399',
    mullionHighlight: '#ffd9dd',
    mullionShadow: '#3d1c20',
    warmGlow: 'rgba(255, 218, 146, 0.78)',
    slabTop: '#d4b2b6',
    slabBody: '#6e474c',
    slabShadow: '#2b191c',
    accentRim: '#ffe6e8'
  },
  green: {
    id: 103,
    name: 'City Green',
    glassTop: '#124a38',
    glassMid: '#1f785a',
    glassBottom: '#0d3629',
    mullionMain: '#88bfab',
    mullionHighlight: '#d2f5e7',
    mullionShadow: '#18382c',
    warmGlow: 'rgba(226, 255, 194, 0.72)',
    slabTop: '#b3cfc5',
    slabBody: '#486b5e',
    slabShadow: '#1c2b25',
    accentRim: '#e0fff2'
  },
  yellow: {
    id: 104,
    name: 'City Yellow',
    glassTop: '#6b4d12',
    glassMid: '#bf8e2a',
    glassBottom: '#4f380b',
    mullionMain: '#ebd088',
    mullionHighlight: '#fff6d1',
    mullionShadow: '#4d370c',
    warmGlow: 'rgba(255, 245, 190, 0.84)',
    slabTop: '#f0dea8',
    slabBody: '#9c782a',
    slabShadow: '#3d2d0d',
    accentRim: '#fff9de'
  }
};

function drawCityRoofCrown(ctx: CanvasRenderingContext2D, w: number, h: number, tier: BuildingTier): void {
  const theme = CITY_FACADE_THEMES[tier];
  const slabH = Math.round(h * 0.14);
  const penthouseH = Math.round(h * 0.36);
  const penthouseY = h - slabH - penthouseH;

  // 1. Base structural slab flush at bottom
  const slabY = h - slabH;
  const slabGrad = ctx.createLinearGradient(0, slabY, 0, h);
  slabGrad.addColorStop(0, theme.slabTop);
  slabGrad.addColorStop(0.25, theme.slabBody);
  slabGrad.addColorStop(1, '#10161e');
  ctx.fillStyle = slabGrad;
  ctx.fillRect(0, slabY, w, slabH);
  ctx.fillStyle = 'rgba(255,255,255,0.38)';
  ctx.fillRect(0, slabY, w, 3);

  // 2. Penthouse glass crown band
  const glassGrad = ctx.createLinearGradient(0, penthouseY, w, slabY);
  glassGrad.addColorStop(0, theme.glassTop);
  glassGrad.addColorStop(0.5, theme.glassMid);
  glassGrad.addColorStop(1, theme.glassBottom);
  ctx.fillStyle = glassGrad;
  ctx.fillRect(10, penthouseY, w - 20, penthouseH);

  // Penthouse warm glow windows
  const cols = 6;
  const innerW = w - 20;
  const cellW = innerW / cols;
  for (let c = 0; c < cols; c++) {
    ctx.fillStyle = theme.warmGlow;
    ctx.fillRect(16 + c * cellW, penthouseY + 12, cellW - 12, penthouseH - 22);
    ctx.fillStyle = theme.mullionMain;
    ctx.fillRect(10 + Math.round(c * cellW) - 2, penthouseY, 4, penthouseH);
  }
  ctx.fillStyle = theme.mullionMain;
  ctx.fillRect(w - 14, penthouseY, 4, penthouseH);

  // Parapet coping beam across penthouse top
  const parapetGrad = ctx.createLinearGradient(0, penthouseY - 14, 0, penthouseY + 4);
  parapetGrad.addColorStop(0, theme.accentRim);
  parapetGrad.addColorStop(0.5, theme.slabTop);
  parapetGrad.addColorStop(1, theme.slabShadow);
  ctx.fillStyle = parapetGrad;
  ctx.fillRect(2, penthouseY - 12, w - 4, 14);

  const cx = w / 2;
  const deckY = penthouseY - 12;

  // 3. Tier-exclusive architectural rooftop crown
  if (tier === 'blue') {
    // Modern cantilevered helipad deck with crisp "H" & corner beacons
    ctx.fillStyle = '#475769';
    ctx.fillRect(cx - 124, deckY - 18, 248, 18);
    ctx.fillStyle = '#90a6bd';
    ctx.fillRect(cx - 124, deckY - 18, 248, 4);

    // Helipad marker ring & H emblem visible in side-front elevation
    ctx.fillStyle = '#f5c23b';
    ctx.fillRect(cx - 56, deckY - 22, 112, 4);
    // Corner aviation beacons
    ctx.fillStyle = '#4de0ff';
    ctx.beginPath();
    ctx.arc(cx - 114, deckY - 22, 6, 0, Math.PI * 2);
    ctx.arc(cx + 114, deckY - 22, 6, 0, Math.PI * 2);
    ctx.fill();

    // Rooftop elevator core + crisp H badge sign
    ctx.fillStyle = '#243c59';
    ctx.fillRect(cx - 46, deckY - 68, 92, 50);
    ctx.strokeStyle = '#9bc4ed';
    ctx.lineWidth = 3;
    ctx.strokeRect(cx - 46, deckY - 68, 92, 50);
    ctx.fillStyle = '#ffd95e';
    ctx.fillRect(cx - 16, deckY - 56, 6, 26);
    ctx.fillRect(cx + 10, deckY - 56, 6, 26);
    ctx.fillRect(cx - 16, deckY - 46, 32, 6);
  } else if (tier === 'red') {
    // Executive stepped crimson fins + tall brushed-steel lightning spire
    ctx.fillStyle = '#6e232c';
    ctx.fillRect(cx - 140, deckY - 24, 280, 24);
    ctx.fillStyle = '#d96b75';
    ctx.fillRect(cx - 140, deckY - 24, 280, 4);

    ctx.fillStyle = '#4f181f';
    ctx.fillRect(cx - 86, deckY - 54, 172, 30);
    ctx.fillStyle = '#ff8a95';
    ctx.fillRect(cx - 86, deckY - 54, 172, 4);

    // Brushed steel spire needle
    ctx.fillStyle = '#d8e4f0';
    ctx.beginPath();
    ctx.moveTo(cx - 12, deckY - 54);
    ctx.lineTo(cx, 12);
    ctx.lineTo(cx + 12, deckY - 54);
    ctx.closePath();
    ctx.fill();

    // Glowing red aviation beacon at spire tip
    ctx.fillStyle = 'rgba(255, 70, 80, 0.36)';
    ctx.beginPath();
    ctx.arc(cx, 14, 18, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#ff4d5a';
    ctx.beginPath();
    ctx.arc(cx, 14, 7, 0, Math.PI * 2);
    ctx.fill();
  } else if (tier === 'green') {
    // Curved botanical crystal glass dome + lush interior rooftop trees
    ctx.save();
    ctx.beginPath();
    ctx.arc(cx, deckY, 126, Math.PI, 0, false);
    ctx.closePath();
    const domeGrad = ctx.createLinearGradient(cx - 126, deckY - 126, cx + 126, deckY);
    domeGrad.addColorStop(0, 'rgba(130, 245, 200, 0.85)');
    domeGrad.addColorStop(0.5, 'rgba(55, 175, 130, 0.72)');
    domeGrad.addColorStop(1, 'rgba(22, 96, 70, 0.85)');
    ctx.fillStyle = domeGrad;
    ctx.fill();
    ctx.clip();

    // Lush rooftop greenery inside the biodome
    ctx.fillStyle = '#2dc472';
    ctx.beginPath();
    ctx.arc(cx - 52, deckY - 8, 36, 0, Math.PI * 2);
    ctx.arc(cx, deckY - 14, 46, 0, Math.PI * 2);
    ctx.arc(cx + 54, deckY - 6, 34, 0, Math.PI * 2);
    ctx.fill();

    ctx.fillStyle = '#6ef0a4';
    ctx.beginPath();
    ctx.arc(cx - 8, deckY - 28, 22, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();

    // Geodesic dome ribs
    ctx.strokeStyle = 'rgba(224, 255, 242, 0.85)';
    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.arc(cx, deckY, 126, Math.PI, 0, false);
    ctx.stroke();

    ctx.strokeStyle = 'rgba(224, 255, 242, 0.45)';
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.ellipse(cx, deckY, 56, 126, 0, Math.PI, 0, false);
    ctx.stroke();
  } else {
    // Yellow landmark gilded multi-tier Art Deco crown + soaring golden spire
    ctx.fillStyle = '#9c711c';
    ctx.fillRect(cx - 150, deckY - 22, 300, 22);
    ctx.fillStyle = '#ffe994';
    ctx.fillRect(cx - 150, deckY - 22, 300, 4);

    ctx.fillStyle = '#b88725';
    ctx.fillRect(cx - 98, deckY - 52, 196, 30);
    ctx.fillStyle = '#fff3b8';
    ctx.fillRect(cx - 98, deckY - 52, 196, 4);

    ctx.fillStyle = '#d9a432';
    ctx.fillRect(cx - 54, deckY - 80, 108, 28);
    ctx.fillStyle = '#fff9d6';
    ctx.fillRect(cx - 54, deckY - 80, 108, 4);

    // Gilded spire needle
    const spireGrad = ctx.createLinearGradient(cx - 16, 10, cx + 16, deckY - 80);
    spireGrad.addColorStop(0, '#fffce0');
    spireGrad.addColorStop(0.5, '#ffd452');
    spireGrad.addColorStop(1, '#a87414');
    ctx.fillStyle = spireGrad;
    ctx.beginPath();
    ctx.moveTo(cx - 16, deckY - 80);
    ctx.lineTo(cx, 8);
    ctx.lineTo(cx + 16, deckY - 80);
    ctx.closePath();
    ctx.fill();

    // Crown starburst beacon
    ctx.fillStyle = 'rgba(255, 240, 150, 0.45)';
    ctx.beginPath();
    ctx.arc(cx, 12, 20, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#fff9d6';
    ctx.beginPath();
    ctx.arc(cx, 12, 8, 0, Math.PI * 2);
    ctx.fill();
  }

  // Crisp bottom perimeter edge
  ctx.strokeStyle = 'rgba(12, 22, 36, 0.45)';
  ctx.lineWidth = 2;
  ctx.strokeRect(10, penthouseY, w - 20, penthouseH + slabH);
}

function drawSkyLobbyBlock(
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number,
  theme: FacadeTheme,
  skinDef?: BuildingThemeDef
): void {
  const slabH = Math.round(h * 0.13);
  const copingH = Math.round(h * 0.06);
  const glassTopY = copingH;
  const glassH = h - slabH - copingH;

  // Brighter translucent panoramic floor-to-ceiling sky-lounge glass
  const glassGrad = ctx.createLinearGradient(0, glassTopY, w, h - slabH);
  glassGrad.addColorStop(0, theme.glassMid);
  glassGrad.addColorStop(0.48, theme.mullionMain);
  glassGrad.addColorStop(1, theme.glassTop);
  ctx.fillStyle = glassGrad;
  ctx.fillRect(0, glassTopY, w, glassH);

  // Warm panoramic atrium ceiling & lounge glow across full floor width
  const loungeGlow = ctx.createLinearGradient(0, glassTopY, 0, glassTopY + glassH);
  loungeGlow.addColorStop(0, skinDef?.skyLobbyGlowTop ?? 'rgba(255, 240, 195, 0.72)');
  loungeGlow.addColorStop(0.35, skinDef?.skyLobbyGlowMid ?? 'rgba(255, 214, 138, 0.48)');
  loungeGlow.addColorStop(0.75, skinDef?.skyLobbyGlowLow ?? 'rgba(120, 232, 255, 0.28)');
  loungeGlow.addColorStop(1, 'rgba(15, 28, 46, 0.28)');
  ctx.fillStyle = loungeGlow;
  ctx.fillRect(8, glassTopY + 4, w - 16, glassH - 8);

  // Fewer sleek structural fins (3 wide panoramic bays instead of 6 narrow cells)
  const cols = 3;
  const cellW = w / cols;
  for (let c = 0; c <= cols; c++) {
    const mx = Math.round(c * cellW);
    const xPos = c === 0 ? 0 : c === cols ? w - 9 : mx - 4;
    ctx.fillStyle = theme.mullionShadow;
    ctx.fillRect(xPos, glassTopY, 9, glassH);
    ctx.fillStyle = theme.mullionHighlight;
    ctx.fillRect(xPos + 2, glassTopY, 4, glassH);
  }

  // Diagonal crystal panoramic reflection
  ctx.save();
  ctx.beginPath();
  ctx.rect(0, glassTopY, w, glassH);
  ctx.clip();
  ctx.fillStyle = 'rgba(245, 252, 255, 0.25)';
  ctx.beginPath();
  ctx.moveTo(w * 0.18, glassTopY);
  ctx.lineTo(w * 0.34, glassTopY);
  ctx.lineTo(w * 0.2, glassTopY + glassH);
  ctx.lineTo(w * 0.04, glassTopY + glassH);
  ctx.closePath();
  ctx.fill();
  ctx.restore();

  // Top & bottom architectural warm-gold / theme LED light bands
  ctx.fillStyle = skinDef?.skyLobbyBandTop ?? '#a8f2ff';
  ctx.fillRect(0, 0, w, 6);
  ctx.fillStyle = skinDef?.skyLobbyBandBottom ?? '#ffe58f';
  ctx.fillRect(0, 6, w, copingH - 6);

  // Load-bearing slab with subtle luminous accent strip
  const slabY = h - slabH;
  const slabGrad = ctx.createLinearGradient(0, slabY, 0, h);
  slabGrad.addColorStop(0, theme.slabTop);
  slabGrad.addColorStop(0.3, theme.slabBody);
  slabGrad.addColorStop(1, skinDef?.marbleShimmer ? '#998f7c' : '#10161e');
  ctx.fillStyle = slabGrad;
  ctx.fillRect(0, slabY, w, slabH);

  ctx.fillStyle = skinDef?.skyLobbyBandTop ?? 'rgba(150, 240, 255, 0.72)';
  ctx.fillRect(10, slabY + 3, w - 20, 4);

  ctx.strokeStyle = skinDef?.neonGrid
    ? '#38f0ff'
    : skinDef?.marbleShimmer
    ? '#ffe27a'
    : 'rgba(220, 248, 255, 0.75)';
  ctx.lineWidth = 3;
  ctx.strokeRect(1.5, 1.5, w - 3, h - 3);
}

function drawBonusGardenFloor(ctx: CanvasRenderingContext2D, w: number, h: number): void {
  const slabH = Math.round(h * 0.14);
  const copingH = Math.round(h * 0.05);
  const glassTopY = copingH;
  const glassH = h - slabH - copingH;

  // Cyan-turquoise luxury VIP glass gradient
  const grad = ctx.createLinearGradient(0, glassTopY, w, h - slabH);
  grad.addColorStop(0, '#135869');
  grad.addColorStop(0.5, '#1d8a8a');
  grad.addColorStop(1, '#0e454d');
  ctx.fillStyle = grad;
  ctx.fillRect(0, glassTopY, w, glassH);

  // Warm sunlit VIP garden atrium glow
  const glow = ctx.createRadialGradient(w / 2, h * 0.45, 20, w / 2, h * 0.48, w * 0.52);
  glow.addColorStop(0, 'rgba(255, 244, 184, 0.85)');
  glow.addColorStop(0.55, 'rgba(110, 245, 205, 0.42)');
  glow.addColorStop(1, 'rgba(20, 90, 95, 0.1)');
  ctx.fillStyle = glow;
  ctx.fillRect(8, glassTopY + 4, w - 16, glassH - 8);

  // Lush hanging sky-garden greenery silhouettes inside panoramic bays
  const trees = [w * 0.22, w * 0.36, w * 0.5, w * 0.65, w * 0.79];
  for (let i = 0; i < trees.length; i++) {
    const tx = trees[i];
    const ty = glassTopY + glassH - 12;
    const r = i % 2 === 0 ? 34 : 26;
    ctx.fillStyle = 'rgba(24, 156, 94, 0.78)';
    ctx.beginPath();
    ctx.arc(tx, ty - r * 0.55, r, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = 'rgba(118, 245, 165, 0.62)';
    ctx.beginPath();
    ctx.arc(tx - 6, ty - r * 0.8, r * 0.55, 0, Math.PI * 2);
    ctx.fill();
  }

  // Sleek cyan-gold mullions
  const cols = 4;
  for (let c = 0; c <= cols; c++) {
    const mx = Math.round((c * w) / cols);
    const xPos = c === 0 ? 0 : c === cols ? w - 7 : mx - 3;
    ctx.fillStyle = '#ffe58f';
    ctx.fillRect(xPos, glassTopY, 6, glassH);
  }

  // Top coping + bottom structural slab
  ctx.fillStyle = '#ffe680';
  ctx.fillRect(0, 0, w, copingH);

  const slabY = h - slabH;
  const slabGrad = ctx.createLinearGradient(0, slabY, 0, h);
  slabGrad.addColorStop(0, '#9bf5e8');
  slabGrad.addColorStop(0.28, '#2d7a78');
  slabGrad.addColorStop(1, '#122c30');
  ctx.fillStyle = slabGrad;
  ctx.fillRect(0, slabY, w, slabH);

  // Radiant cyan-gold border
  ctx.strokeStyle = '#7ef5ff';
  ctx.lineWidth = 6;
  ctx.strokeRect(3, 3, w - 6, h - 6);
  ctx.strokeStyle = '#ffe787';
  ctx.lineWidth = 2;
  ctx.strokeRect(7, 7, w - 14, h - 14);
}

function drawGroundLobby(
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number,
  skinDef: BuildingThemeDef = BUILDING_THEMES[0]
): void {
  const theme = skinDef.facades[0];
  const pal = skinDef.lobby;
  const baseSlabH = Math.round(h * 0.16);
  const canopyY = Math.round(h * 0.36);
  const roofH = Math.round(h * 0.09);

  // Main upper glass frieze
  const upperGrad = ctx.createLinearGradient(0, 0, w, h - baseSlabH);
  upperGrad.addColorStop(0, pal.upperTop);
  upperGrad.addColorStop(0.5, pal.upperMid);
  upperGrad.addColorStop(1, pal.upperBot);
  ctx.fillStyle = upperGrad;
  ctx.fillRect(0, roofH, w, h - roofH - baseSlabH);

  // Warm welcoming double-height atrium glow
  const atriumW = Math.round(w * 0.56);
  const atriumX = Math.round((w - atriumW) / 2);
  const atriumGrad = ctx.createRadialGradient(
    w / 2,
    h * 0.58,
    16,
    w / 2,
    h * 0.62,
    atriumW * 0.72
  );
  atriumGrad.addColorStop(0, pal.atriumGlow0);
  atriumGrad.addColorStop(0.45, pal.atriumGlow1);
  atriumGrad.addColorStop(1, 'rgba(42, 74, 112, 0.15)');
  ctx.fillStyle = atriumGrad;
  ctx.fillRect(atriumX, canopyY + 12, atriumW, h - baseSlabH - canopyY - 12);

  // Vertical glass atrium mullions
  const doorCols = 5;
  ctx.fillStyle = theme.mullionShadow;
  for (let i = 0; i <= doorCols; i++) {
    const x = atriumX + Math.round((i * atriumW) / doorCols) - 3;
    ctx.fillRect(x, canopyY + 12, 7, h - baseSlabH - canopyY - 12);
  }
  ctx.fillStyle = theme.mullionHighlight;
  for (let i = 0; i <= doorCols; i++) {
    const x = atriumX + Math.round((i * atriumW) / doorCols) - 1;
    ctx.fillRect(x, canopyY + 12, 3, h - baseSlabH - canopyY - 12);
  }

  // Side structural stone/marble/obsidian pilasters
  const sideW = Math.round((w - atriumW) / 2);
  const pilasterGrad = ctx.createLinearGradient(0, roofH, 0, h - baseSlabH);
  pilasterGrad.addColorStop(0, pal.pilasterTop);
  pilasterGrad.addColorStop(1, pal.pilasterBot);
  ctx.fillStyle = pilasterGrad;
  ctx.fillRect(0, roofH, sideW, h - roofH - baseSlabH);
  ctx.fillRect(w - sideW, roofH, sideW, h - roofH - baseSlabH);

  // Side lobby windows
  ctx.fillStyle = pal.atriumGlow1;
  ctx.fillRect(28, canopyY + 34, sideW - 56, h - baseSlabH - canopyY - 58);
  ctx.fillRect(w - sideW + 28, canopyY + 34, sideW - 56, h - baseSlabH - canopyY - 58);

  // Diagonal reflection across lobby facade
  ctx.save();
  ctx.beginPath();
  ctx.rect(0, roofH, w, h - roofH - baseSlabH);
  ctx.clip();
  ctx.fillStyle = 'rgba(230, 245, 255, 0.16)';
  ctx.beginPath();
  ctx.moveTo(w * 0.22, roofH);
  ctx.lineTo(w * 0.36, roofH);
  ctx.lineTo(w * 0.16, h - baseSlabH);
  ctx.lineTo(w * 0.02, h - baseSlabH);
  ctx.closePath();
  ctx.fill();
  ctx.restore();

  // Cantilevered steel/gold entrance canopy
  const canopyW = Math.round(w * 0.72);
  const canopyX = Math.round((w - canopyW) / 2);
  ctx.fillStyle = 'rgba(0, 0, 0, 0.35)';
  ctx.fillRect(canopyX + 8, canopyY + 18, canopyW - 16, 14);
  const canopyGrad = ctx.createLinearGradient(0, canopyY, 0, canopyY + 20);
  canopyGrad.addColorStop(0, pal.canopyTop);
  canopyGrad.addColorStop(0.45, pal.canopyMid);
  canopyGrad.addColorStop(1, pal.canopyBot);
  ctx.fillStyle = canopyGrad;
  ctx.fillRect(canopyX, canopyY, canopyW, 20);

  ctx.fillStyle = pal.atriumGlow0;
  for (let i = 1; i <= 4; i++) {
    const lx = canopyX + (canopyW * i) / 5;
    ctx.fillRect(lx - 8, canopyY + 20, 16, 5);
  }

  // Top brushed coping beam
  const topGrad = ctx.createLinearGradient(0, 0, 0, roofH);
  topGrad.addColorStop(0, theme.accentRim);
  topGrad.addColorStop(0.4, theme.mullionMain);
  topGrad.addColorStop(1, theme.slabShadow);
  ctx.fillStyle = topGrad;
  ctx.fillRect(0, 0, w, roofH);

  // Granite / marble base step
  const graniteGrad = ctx.createLinearGradient(0, h - baseSlabH, 0, h);
  graniteGrad.addColorStop(0, pal.graniteTop);
  graniteGrad.addColorStop(0.2, pal.graniteMid);
  graniteGrad.addColorStop(1, pal.graniteBot);
  ctx.fillStyle = graniteGrad;
  ctx.fillRect(0, h - baseSlabH, w, baseSlabH);
  ctx.fillStyle = 'rgba(255,255,255,0.28)';
  ctx.fillRect(0, h - baseSlabH, w, 3);

  if (pal.trimAccent) {
    ctx.fillStyle = pal.trimAccent;
    ctx.fillRect(0, roofH - 3, w, 3);
    ctx.fillRect(canopyX, canopyY, canopyW, 3);
  }

  // Crisp edge highlights
  ctx.fillStyle = 'rgba(235, 248, 255, 0.72)';
  ctx.fillRect(0, 0, w, 3);
  ctx.fillRect(0, 0, 3, h - baseSlabH);
  ctx.fillStyle = 'rgba(185, 220, 248, 0.42)';
  ctx.fillRect(w - 3, 0, 3, h - baseSlabH);
  ctx.strokeStyle = skinDef.neonGrid ? '#38f0ff' : 'rgba(12, 22, 36, 0.48)';
  ctx.lineWidth = skinDef.neonGrid ? 3 : 2;
  ctx.strokeRect(1, 1, w - 2, h - 2);
}

function drawCraneHook(ctx: CanvasRenderingContext2D, w: number, h: number): void {
  const cx = w / 2;

  // Top steel clevis bracket
  const clevisGrad = ctx.createLinearGradient(cx - 28, 0, cx + 28, 0);
  clevisGrad.addColorStop(0, '#3a4452');
  clevisGrad.addColorStop(0.5, '#b6c5d6');
  clevisGrad.addColorStop(1, '#2b333d');
  ctx.fillStyle = clevisGrad;
  ctx.fillRect(cx - 20, 0, 40, 32);

  // Pulley block body with black/yellow hazard stripes
  const blockW = 148;
  const blockH = 76;
  const blockX = cx - blockW / 2;
  const blockY = 28;

  ctx.save();
  roundedRectPath(ctx, blockX, blockY, blockW, blockH, 16);
  ctx.clip();

  ctx.fillStyle = '#f3b713';
  ctx.fillRect(blockX, blockY, blockW, blockH);

  ctx.fillStyle = '#1b1f26';
  for (let x = blockX - blockH; x < blockX + blockW + blockH; x += 44) {
    ctx.beginPath();
    ctx.moveTo(x, blockY);
    ctx.lineTo(x + 22, blockY);
    ctx.lineTo(x - blockH * 0.55 + 22, blockY + blockH);
    ctx.lineTo(x - blockH * 0.55, blockY + blockH);
    ctx.closePath();
    ctx.fill();
  }

  const sheen = ctx.createLinearGradient(0, blockY, 0, blockY + blockH);
  sheen.addColorStop(0, 'rgba(255,255,255,0.44)');
  sheen.addColorStop(0.22, 'rgba(255,255,255,0.06)');
  sheen.addColorStop(0.75, 'rgba(0,0,0,0.12)');
  sheen.addColorStop(1, 'rgba(0,0,0,0.46)');
  ctx.fillStyle = sheen;
  ctx.fillRect(blockX, blockY, blockW, blockH);
  ctx.restore();

  ctx.strokeStyle = '#333c48';
  ctx.lineWidth = 6;
  roundedRectPath(ctx, blockX + 3, blockY + 3, blockW - 6, blockH - 6, 14);
  ctx.stroke();

  // Center axle bolt
  ctx.fillStyle = '#1c222a';
  ctx.beginPath();
  ctx.arc(cx, blockY + blockH / 2, 16, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = '#9aaaba';
  ctx.beginPath();
  ctx.arc(cx, blockY + blockH / 2, 10, 0, Math.PI * 2);
  ctx.fill();

  // Swivel collar
  ctx.fillStyle = '#475261';
  ctx.fillRect(cx - 20, blockY + blockH, 40, 18);
  ctx.fillStyle = '#9aaaba';
  ctx.fillRect(cx - 16, blockY + blockH + 2, 16, 14);

  // Forged steel J-hook
  ctx.save();
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';

  ctx.strokeStyle = '#1e252e';
  ctx.lineWidth = 22;
  ctx.beginPath();
  ctx.moveTo(cx, blockY + blockH + 16);
  ctx.lineTo(cx, blockY + blockH + 32);
  ctx.arc(cx - 4, blockY + blockH + 52, 22, -Math.PI * 0.45, Math.PI * 0.95, false);
  ctx.stroke();

  ctx.strokeStyle = '#98a7b8';
  ctx.lineWidth = 13;
  ctx.beginPath();
  ctx.moveTo(cx, blockY + blockH + 16);
  ctx.lineTo(cx, blockY + blockH + 32);
  ctx.arc(cx - 4, blockY + blockH + 52, 22, -Math.PI * 0.45, Math.PI * 0.95, false);
  ctx.stroke();

  ctx.strokeStyle = '#dce6f2';
  ctx.lineWidth = 4;
  ctx.beginPath();
  ctx.moveTo(cx - 2, blockY + blockH + 18);
  ctx.lineTo(cx - 2, blockY + blockH + 32);
  ctx.arc(cx - 4, blockY + blockH + 52, 20, -Math.PI * 0.45, Math.PI * 0.6, false);
  ctx.stroke();
  ctx.restore();
}

function drawLayeredCloud(ctx: CanvasRenderingContext2D, w: number, h: number, variant: number): void {
  const baseY = h * 0.78;
  const leftX = w * 0.14;
  const rightX = w * 0.86;

  // Clean, crisp-edged modern semi-realistic volumetric cumulus silhouette
  const buildSilhouette = () => {
    ctx.beginPath();
    ctx.moveTo(leftX, baseY);
    ctx.arc(leftX, baseY - 22, 22, Math.PI * 0.5, Math.PI * 1.45, false);
    if (variant === 0) {
      ctx.arc(w * 0.31, baseY - 40, 38, Math.PI * 1.12, Math.PI * 1.9, false);
      ctx.arc(w * 0.52, baseY - 56, 52, Math.PI * 1.1, Math.PI * 1.92, false);
      ctx.arc(w * 0.72, baseY - 36, 36, Math.PI * 1.18, Math.PI * 1.95, false);
    } else {
      ctx.arc(w * 0.29, baseY - 34, 34, Math.PI * 1.15, Math.PI * 1.9, false);
      ctx.arc(w * 0.47, baseY - 54, 48, Math.PI * 1.1, Math.PI * 1.88, false);
      ctx.arc(w * 0.67, baseY - 46, 42, Math.PI * 1.15, Math.PI * 1.95, false);
    }
    ctx.arc(rightX, baseY - 20, 20, Math.PI * 1.55, Math.PI * 0.5, false);
    ctx.lineTo(leftX, baseY);
    ctx.closePath();
  };

  ctx.save();
  buildSilhouette();
  ctx.clip();

  // Mid ice-white body gradient
  const bodyGrad = ctx.createLinearGradient(0, h * 0.12, 0, baseY);
  bodyGrad.addColorStop(0, '#ffffff');
  bodyGrad.addColorStop(0.62, '#eef6fd');
  bodyGrad.addColorStop(1, '#d3e5f5');
  ctx.fillStyle = bodyGrad;
  ctx.fillRect(0, 0, w, h);

  // Sunlit bright upper crown layer
  ctx.fillStyle = 'rgba(255, 255, 255, 0.94)';
  ctx.beginPath();
  if (variant === 0) {
    ctx.arc(w * 0.31, baseY - 44, 34, 0, Math.PI * 2);
    ctx.arc(w * 0.52, baseY - 60, 48, 0, Math.PI * 2);
    ctx.arc(w * 0.72, baseY - 40, 32, 0, Math.PI * 2);
  } else {
    ctx.arc(w * 0.29, baseY - 38, 30, 0, Math.PI * 2);
    ctx.arc(w * 0.47, baseY - 58, 44, 0, Math.PI * 2);
    ctx.arc(w * 0.67, baseY - 50, 38, 0, Math.PI * 2);
  }
  ctx.fill();

  // Clean cool-toned lower underside shadow shelf
  const shadowGrad = ctx.createLinearGradient(0, baseY - 24, 0, baseY);
  shadowGrad.addColorStop(0, 'rgba(176, 206, 234, 0)');
  shadowGrad.addColorStop(0.45, 'rgba(176, 206, 234, 0.42)');
  shadowGrad.addColorStop(1, 'rgba(148, 184, 218, 0.78)');
  ctx.fillStyle = shadowGrad;
  ctx.fillRect(0, baseY - 24, w, 28);

  ctx.restore();

  // Crisp subtle edge definition
  ctx.save();
  buildSilhouette();
  ctx.strokeStyle = 'rgba(255, 255, 255, 0.82)';
  ctx.lineWidth = 2;
  ctx.stroke();
  ctx.restore();
}

function drawParachuteResident(
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number,
  canopyColor: string,
  canopyShade: string,
  suitColor: string
): void {
  const cx = w / 2;
  const canopyCenterY = 46;
  const canopyRadius = 42;

  // Rigging lines from canopy rim to commuter harness
  ctx.strokeStyle = 'rgba(235, 245, 255, 0.9)';
  ctx.lineWidth = 2;
  const harnessY = 104;
  for (const offset of [-38, -14, 14, 38]) {
    ctx.beginPath();
    ctx.moveTo(cx + offset, canopyCenterY + 2);
    ctx.lineTo(cx + offset * 0.16, harnessY);
    ctx.stroke();
  }

  // Curved parachute canopy dome
  ctx.save();
  ctx.beginPath();
  ctx.arc(cx, canopyCenterY + 4, canopyRadius, Math.PI, 0, false);
  ctx.quadraticCurveTo(cx + 22, canopyCenterY - 4, cx, canopyCenterY + 2);
  ctx.quadraticCurveTo(cx - 22, canopyCenterY - 4, cx - canopyRadius, canopyCenterY + 4);
  ctx.closePath();

  const domeGrad = ctx.createLinearGradient(cx - canopyRadius, 6, cx + canopyRadius, canopyCenterY);
  domeGrad.addColorStop(0, canopyColor);
  domeGrad.addColorStop(0.6, canopyColor);
  domeGrad.addColorStop(1, canopyShade);
  ctx.fillStyle = domeGrad;
  ctx.fill();

  // Crisp white center highlight stripe
  ctx.clip();
  ctx.fillStyle = 'rgba(255, 255, 255, 0.5)';
  ctx.beginPath();
  ctx.ellipse(cx - 6, canopyCenterY - 22, 13, 30, -0.15, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();

  // Canopy crisp outline
  ctx.strokeStyle = 'rgba(255, 255, 255, 0.75)';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.arc(cx, canopyCenterY + 4, canopyRadius, Math.PI, 0, false);
  ctx.stroke();

  // Minimalist modern commuter silhouette below
  // Head
  ctx.fillStyle = '#ffe0c4';
  ctx.beginPath();
  ctx.arc(cx, 102, 7.5, 0, Math.PI * 2);
  ctx.fill();

  // Sleek coat / torso
  ctx.fillStyle = suitColor;
  roundedRectPath(ctx, cx - 7.5, 110, 15, 22, 6);
  ctx.fill();

  // Raised arms holding harness straps
  ctx.strokeStyle = suitColor;
  ctx.lineWidth = 4;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(cx - 6, 114);
  ctx.lineTo(cx - 11, 101);
  ctx.moveTo(cx + 6, 114);
  ctx.lineTo(cx + 11, 101);
  ctx.stroke();

  // Legs
  ctx.strokeStyle = '#1b2636';
  ctx.lineWidth = 4.5;
  ctx.beginPath();
  ctx.moveTo(cx - 3.5, 132);
  ctx.lineTo(cx - 4.5, 146);
  ctx.moveTo(cx + 3.5, 132);
  ctx.lineTo(cx + 4.5, 146);
  ctx.stroke();
}

export function generateAllTextures(scene: Phaser.Scene): void {
  if (scene.textures.exists('block-0')) return;

  // 2x supersampled architectural block textures over 272 x 136 display size (544 x 272)
  const bw = BLOCK_WIDTH * 2;
  const bh = BLOCK_HEIGHT * 2;
  for (const theme of FACADE_THEMES) {
    const tex = scene.textures.createCanvas(`block-${theme.id}`, bw, bh);
    if (tex) {
      drawGlassFloorBlock(tex.getContext(), bw, bh, theme);
      refreshCanvasTexture(tex);
    }
  }

  // Liquid-gold FEVER curtain-wall texture
  const goldBlockTex = scene.textures.createCanvas('block-gold', bw, bh);
  if (goldBlockTex) {
    drawLiquidGoldBlock(goldBlockTex.getContext(), bw, bh);
    refreshCanvasTexture(goldBlockTex);
  }

  // City Mode 4-tier color curtain-wall facades, sky-lobbies & exclusive roof crowns
  for (const tier of BUILDING_TIERS) {
    const cityTex = scene.textures.createCanvas(`city-block-${tier}`, bw, bh);
    if (cityTex) {
      drawGlassFloorBlock(cityTex.getContext(), bw, bh, CITY_FACADE_THEMES[tier]);
      refreshCanvasTexture(cityTex);
    }

    const cityLobbyTex = scene.textures.createCanvas(`city-skylobby-${tier}`, bw, bh);
    if (cityLobbyTex) {
      drawSkyLobbyBlock(cityLobbyTex.getContext(), bw, bh, CITY_FACADE_THEMES[tier]);
      refreshCanvasTexture(cityLobbyTex);
    }

    const roofTex = scene.textures.createCanvas(`roof-${tier}`, bw, bh);
    if (roofTex) {
      drawCityRoofCrown(roofTex.getContext(), bw, bh, tier);
      refreshCanvasTexture(roofTex);
    }
  }

  // Endless Mode panoramic Sky Lobby & Bonus Garden Floor
  const skyLobbyTex = scene.textures.createCanvas('block-skylobby', bw, bh);
  if (skyLobbyTex) {
    drawSkyLobbyBlock(skyLobbyTex.getContext(), bw, bh, FACADE_THEMES[4]);
    refreshCanvasTexture(skyLobbyTex);
  }

  const bonusTex = scene.textures.createCanvas('block-bonus', bw, bh);
  if (bonusTex) {
    drawBonusGardenFloor(bonusTex.getContext(), bw, bh);
    refreshCanvasTexture(bonusTex);
  }

  // Ground lobby entrance texture (544 x 304)
  const lw = LOBBY_WIDTH * 2;
  const lh = LOBBY_HEIGHT * 2;
  const lobbyTex = scene.textures.createCanvas('lobby-base', lw, lh);
  if (lobbyTex) {
    drawGroundLobby(lobbyTex.getContext(), lw, lh, BUILDING_THEMES[0]);
    refreshCanvasTexture(lobbyTex);
  }

  // Additional collectible building theme skins (Quick Mode & Home Showcase)
  for (const skin of BUILDING_THEMES) {
    if (skin.id === 'modern') continue;
    const style = {
      warmSunset: skin.id === 'sunset_amber',
      neonGrid: skin.neonGrid,
      marbleShimmer: skin.marbleShimmer
    };

    for (let i = 0; i < skin.facades.length; i++) {
      const key = getThemeBlockTextureKey(skin.id, i);
      const tex = scene.textures.createCanvas(key, bw, bh);
      if (tex) {
        drawGlassFloorBlock(tex.getContext(), bw, bh, skin.facades[i], style);
        refreshCanvasTexture(tex);
      }
    }

    const skinSkyKey = getThemeSkyLobbyTextureKey(skin.id);
    const skinSkyTex = scene.textures.createCanvas(skinSkyKey, bw, bh);
    if (skinSkyTex) {
      drawSkyLobbyBlock(skinSkyTex.getContext(), bw, bh, skin.facades[4], skin);
      refreshCanvasTexture(skinSkyTex);
    }

    const skinLobbyKey = getThemeLobbyTextureKey(skin.id);
    const skinLobbyTex = scene.textures.createCanvas(skinLobbyKey, lw, lh);
    if (skinLobbyTex) {
      drawGroundLobby(skinLobbyTex.getContext(), lw, lh, skin);
      refreshCanvasTexture(skinLobbyTex);
    }
  }

  // Industrial crane hook texture (240 x 192)
  const hookTex = scene.textures.createCanvas('crane-hook', 240, 192);
  if (hookTex) {
    drawCraneHook(hookTex.getContext(), 240, 192);
    refreshCanvasTexture(hookTex);
  }

  // Crisp layered stylized semi-realistic clouds (420 x 150)
  for (let v = 0; v < 2; v++) {
    const cTex = scene.textures.createCanvas(`cloud-${v}`, 420, 150);
    if (cTex) {
      drawLayeredCloud(cTex.getContext(), 420, 150, v);
      refreshCanvasTexture(cTex);
    }
  }

  // Parachute resident textures (120 x 160 -> displayed at 60 x 80)
  const residentStyles = [
    { canopy: '#52c4ff', shade: '#238ad4', suit: '#264366' },
    { canopy: '#ff7d6b', shade: '#d44c3b', suit: '#2e3b4e' },
    { canopy: '#ffd866', shade: '#d99e26', suit: '#1f2e42' }
  ];
  residentStyles.forEach((style, idx) => {
    const pTex = scene.textures.createCanvas(`parachute-${idx}`, 120, 160);
    if (pTex) {
      drawParachuteResident(pTex.getContext(), 120, 160, style.canopy, style.shade, style.suit);
      refreshCanvasTexture(pTex);
    }
  });

  // Crisp gold spark particle (48 x 48)
  const gTex = scene.textures.createCanvas('particle-gold', 48, 48);
  if (gTex) {
    const ctx = gTex.getContext();
    const grad = ctx.createRadialGradient(24, 24, 2, 24, 24, 22);
    grad.addColorStop(0, 'rgba(255, 253, 232, 1)');
    grad.addColorStop(0.32, 'rgba(255, 214, 78, 0.95)');
    grad.addColorStop(1, 'rgba(255, 170, 20, 0)');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, 48, 48);
    refreshCanvasTexture(gTex);
  }

  // Concrete dust puff particle (56 x 56)
  const dTex = scene.textures.createCanvas('particle-dust', 56, 56);
  if (dTex) {
    const ctx = dTex.getContext();
    const grad = ctx.createRadialGradient(28, 28, 4, 28, 28, 26);
    grad.addColorStop(0, 'rgba(242, 248, 255, 0.88)');
    grad.addColorStop(0.55, 'rgba(205, 220, 235, 0.45)');
    grad.addColorStop(1, 'rgba(180, 198, 215, 0)');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, 56, 56);
    refreshCanvasTexture(dTex);
  }

  // Soft ambient glow sprite (96 x 96)
  const glowTex = scene.textures.createCanvas('particle-glow', 96, 96);
  if (glowTex) {
    const ctx = glowTex.getContext();
    const grad = ctx.createRadialGradient(48, 48, 4, 48, 48, 46);
    grad.addColorStop(0, 'rgba(255, 235, 170, 0.85)');
    grad.addColorStop(0.45, 'rgba(255, 200, 90, 0.25)');
    grad.addColorStop(1, 'rgba(255, 190, 80, 0)');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, 96, 96);
    refreshCanvasTexture(glowTex);
  }

  // Crisp confetti ribbon particle (32 x 16)
  const confettiTex = scene.textures.createCanvas('particle-confetti', 32, 16);
  if (confettiTex) {
    const ctx = confettiTex.getContext();
    ctx.fillStyle = '#ffffff';
    roundedRectPath(ctx, 2, 2, 28, 12, 3);
    ctx.fill();
    refreshCanvasTexture(confettiTex);
  }

  // Blazing orange-gold collision spark streak (28 x 12)
  const sparkTex = scene.textures.createCanvas('particle-spark', 28, 12);
  if (sparkTex) {
    const ctx = sparkTex.getContext();
    const grad = ctx.createLinearGradient(0, 6, 28, 6);
    grad.addColorStop(0, 'rgba(255, 110, 20, 0.1)');
    grad.addColorStop(0.55, 'rgba(255, 185, 50, 0.95)');
    grad.addColorStop(1, 'rgba(255, 250, 210, 1)');
    ctx.fillStyle = grad;
    roundedRectPath(ctx, 0, 2, 28, 8, 4);
    ctx.fill();
    refreshCanvasTexture(sparkTex);
  }

  // Sharp glass shard triangle particle (20 x 20)
  const shardTex = scene.textures.createCanvas('particle-shard', 20, 20);
  if (shardTex) {
    const ctx = shardTex.getContext();
    ctx.fillStyle = 'rgba(210, 242, 255, 0.92)';
    ctx.beginPath();
    ctx.moveTo(10, 2);
    ctx.lineTo(18, 16);
    ctx.lineTo(4, 18);
    ctx.closePath();
    ctx.fill();
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.95)';
    ctx.lineWidth = 1.5;
    ctx.stroke();
    refreshCanvasTexture(shardTex);
  }
}
