import Phaser from 'phaser';
import {
  BLOCK_HEIGHT,
  BLOCK_WIDTH,
  FACADE_THEMES,
  FacadeTheme,
  LOBBY_HEIGHT,
  LOBBY_WIDTH
} from '../config/constants.ts';

function drawGlassFloorBlock(
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number,
  theme: FacadeTheme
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
  sideShade.addColorStop(0, 'rgba(255, 255, 255, 0.12)');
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
        const alpha = seed < 2 ? 0.55 : seed < 4 ? 0.35 : 0.2;
        roomGlow.addColorStop(0, theme.warmGlow.replace(/[\d.]+\)$/, `${alpha})`));
        roomGlow.addColorStop(0.65, theme.warmGlow.replace(/[\d.]+\)$/, `${alpha * 0.42})`));
        roomGlow.addColorStop(1, 'rgba(255, 200, 120, 0.02)');
        ctx.fillStyle = roomGlow;
        ctx.fillRect(cx + 3, cy + 3, cellW - 6, cellH - 5);

        // Warm recessed ceiling light strip
        ctx.fillStyle = `rgba(255, 245, 214, ${Math.min(0.85, alpha + 0.25)})`;
        ctx.fillRect(cx + 8, cy + 5, cellW - 16, 3);
      } else {
        // Dark interior shadow depth
        ctx.fillStyle = 'rgba(5, 12, 24, 0.26)';
        ctx.fillRect(cx + 3, cy + 3, cellW - 6, cellH - 5);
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

  drawDiagBand(w * 0.26, w * 0.16, 0.25, 0.06);
  drawDiagBand(w * 0.46, w * 0.05, 0.22, 0.05);
  drawDiagBand(w * 0.78, w * 0.11, 0.14, 0.02);
  ctx.restore();

  // 5. Fine metallic curtain-wall mullion grid
  // Horizontal transom
  const midY = Math.round(glassTopY + glassH * 0.5);
  ctx.fillStyle = theme.mullionShadow;
  ctx.fillRect(0, midY - 2, w, 5);
  ctx.fillStyle = theme.mullionMain;
  ctx.fillRect(0, midY - 1, w, 3);
  ctx.fillStyle = theme.mullionHighlight;
  ctx.fillRect(0, midY - 1, w, 1);

  // Vertical mullions with 3D highlight/shadow bevel
  for (let c = 0; c <= cols; c++) {
    const mx = Math.round(c * cellW);
    const xPos = c === 0 ? 0 : c === cols ? w - 4 : mx - 2;
    ctx.fillStyle = theme.mullionShadow;
    ctx.fillRect(xPos, glassTopY, 4, glassH);
    ctx.fillStyle = theme.mullionMain;
    ctx.fillRect(xPos + 1, glassTopY, 2, glassH);
    ctx.fillStyle = theme.mullionHighlight;
    ctx.fillRect(xPos + 1, glassTopY, 1, glassH);
  }

  // 6. Top brushed-metal coping rim
  ctx.fillStyle = theme.accentRim;
  ctx.fillRect(0, 0, w, Math.max(2, copingH * 0.45));
  ctx.fillStyle = theme.mullionMain;
  ctx.fillRect(0, Math.max(2, copingH * 0.45), w, copingH - Math.max(2, copingH * 0.45));

  // 7. Bottom concrete / steel structural slab + contact shadow
  const slabY = h - slabH;
  const slabGrad = ctx.createLinearGradient(0, slabY, 0, h);
  slabGrad.addColorStop(0, theme.slabTop);
  slabGrad.addColorStop(0.22, theme.slabBody);
  slabGrad.addColorStop(0.82, theme.slabShadow);
  slabGrad.addColorStop(1, '#10161e');
  ctx.fillStyle = slabGrad;
  ctx.fillRect(0, slabY, w, slabH);

  // Crisp top bevel highlight on concrete slab
  ctx.fillStyle = 'rgba(255, 255, 255, 0.34)';
  ctx.fillRect(0, slabY, w, 2);

  // Subtle vertical structural seam joints on slab
  ctx.fillStyle = 'rgba(0, 0, 0, 0.25)';
  for (let c = 1; c < cols; c++) {
    ctx.fillRect(Math.round(c * cellW), slabY + 2, 1, slabH - 3);
  }
}

function drawGroundLobby(ctx: CanvasRenderingContext2D, w: number, h: number): void {
  const theme = FACADE_THEMES[0];
  const baseSlabH = Math.round(h * 0.16);
  const canopyY = Math.round(h * 0.36);
  const roofH = Math.round(h * 0.09);

  // Main upper glass frieze
  const upperGrad = ctx.createLinearGradient(0, 0, w, h - baseSlabH);
  upperGrad.addColorStop(0, '#193b63');
  upperGrad.addColorStop(0.5, '#25588c');
  upperGrad.addColorStop(1, '#142c47');
  ctx.fillStyle = upperGrad;
  ctx.fillRect(0, roofH, w, h - roofH - baseSlabH);

  // Warm welcoming double-height atrium glow
  const atriumW = Math.round(w * 0.56);
  const atriumX = Math.round((w - atriumW) / 2);
  const atriumGrad = ctx.createRadialGradient(
    w / 2,
    h * 0.58,
    8,
    w / 2,
    h * 0.62,
    atriumW * 0.72
  );
  atriumGrad.addColorStop(0, 'rgba(255, 232, 175, 0.92)');
  atriumGrad.addColorStop(0.45, 'rgba(255, 196, 112, 0.58)');
  atriumGrad.addColorStop(1, 'rgba(42, 74, 112, 0.15)');
  ctx.fillStyle = atriumGrad;
  ctx.fillRect(atriumX, canopyY + 6, atriumW, h - baseSlabH - canopyY - 6);

  // Vertical glass atrium mullions & revolving door silhouette
  ctx.fillStyle = '#253344';
  const doorCols = 5;
  for (let i = 0; i <= doorCols; i++) {
    const x = atriumX + Math.round((i * atriumW) / doorCols) - 2;
    ctx.fillRect(x, canopyY + 6, 4, h - baseSlabH - canopyY - 6);
  }
  ctx.fillStyle = '#a5bacf';
  for (let i = 0; i <= doorCols; i++) {
    const x = atriumX + Math.round((i * atriumW) / doorCols) - 1;
    ctx.fillRect(x, canopyY + 6, 2, h - baseSlabH - canopyY - 6);
  }

  // Side structural stone pilasters
  const sideW = Math.round((w - atriumW) / 2);
  const pilasterGrad = ctx.createLinearGradient(0, roofH, 0, h - baseSlabH);
  pilasterGrad.addColorStop(0, '#5a6a7d');
  pilasterGrad.addColorStop(1, '#2c3644');
  ctx.fillStyle = pilasterGrad;
  ctx.fillRect(0, roofH, sideW, h - roofH - baseSlabH);
  ctx.fillRect(w - sideW, roofH, sideW, h - roofH - baseSlabH);

  // Subtle side lobby windows
  ctx.fillStyle = 'rgba(255, 212, 140, 0.45)';
  ctx.fillRect(14, canopyY + 18, sideW - 28, h - baseSlabH - canopyY - 30);
  ctx.fillRect(w - sideW + 14, canopyY + 18, sideW - 28, h - baseSlabH - canopyY - 30);

  // Diagonal reflection across entire lobby facade
  ctx.save();
  ctx.beginPath();
  ctx.rect(0, roofH, w, h - roofH - baseSlabH);
  ctx.clip();
  ctx.fillStyle = 'rgba(230, 245, 255, 0.15)';
  ctx.beginPath();
  ctx.moveTo(w * 0.22, roofH);
  ctx.lineTo(w * 0.36, roofH);
  ctx.lineTo(w * 0.16, h - baseSlabH);
  ctx.lineTo(w * 0.02, h - baseSlabH);
  ctx.closePath();
  ctx.fill();
  ctx.restore();

  // Cantilevered steel entrance canopy
  const canopyW = Math.round(w * 0.72);
  const canopyX = Math.round((w - canopyW) / 2);
  ctx.fillStyle = 'rgba(0, 0, 0, 0.35)';
  ctx.fillRect(canopyX + 4, canopyY + 9, canopyW - 8, 8);
  const canopyGrad = ctx.createLinearGradient(0, canopyY, 0, canopyY + 10);
  canopyGrad.addColorStop(0, '#dbe6f2');
  canopyGrad.addColorStop(0.45, '#7e90a3');
  canopyGrad.addColorStop(1, '#313d4a');
  ctx.fillStyle = canopyGrad;
  ctx.fillRect(canopyX, canopyY, canopyW, 10);

  // Canopy warm downlights
  ctx.fillStyle = 'rgba(255, 236, 179, 0.9)';
  for (let i = 1; i <= 4; i++) {
    const lx = canopyX + (canopyW * i) / 5;
    ctx.fillRect(lx - 4, canopyY + 10, 8, 3);
  }

  // Top brushed coping beam
  const topGrad = ctx.createLinearGradient(0, 0, 0, roofH);
  topGrad.addColorStop(0, theme.accentRim);
  topGrad.addColorStop(0.4, theme.mullionMain);
  topGrad.addColorStop(1, theme.slabShadow);
  ctx.fillStyle = topGrad;
  ctx.fillRect(0, 0, w, roofH);

  // Dark granite base step
  const graniteGrad = ctx.createLinearGradient(0, h - baseSlabH, 0, h);
  graniteGrad.addColorStop(0, '#6e7c8c');
  graniteGrad.addColorStop(0.2, '#3a4452');
  graniteGrad.addColorStop(1, '#191f28');
  ctx.fillStyle = graniteGrad;
  ctx.fillRect(0, h - baseSlabH, w, baseSlabH);
  ctx.fillStyle = 'rgba(255,255,255,0.28)';
  ctx.fillRect(0, h - baseSlabH, w, 2);
}

function drawCraneHook(ctx: CanvasRenderingContext2D, w: number, h: number): void {
  const cx = w / 2;

  // Top steel clevis bracket
  const clevisGrad = ctx.createLinearGradient(cx - 14, 0, cx + 14, 0);
  clevisGrad.addColorStop(0, '#3a4452');
  clevisGrad.addColorStop(0.5, '#b6c5d6');
  clevisGrad.addColorStop(1, '#2b333d');
  ctx.fillStyle = clevisGrad;
  ctx.fillRect(cx - 10, 0, 20, 16);

  // Pulley block body with black/yellow hazard stripes
  const blockW = 74;
  const blockH = 38;
  const blockX = cx - blockW / 2;
  const blockY = 14;
  const r = 8;

  ctx.save();
  ctx.beginPath();
  ctx.moveTo(blockX + r, blockY);
  ctx.lineTo(blockX + blockW - r, blockY);
  ctx.quadraticCurveTo(blockX + blockW, blockY, blockX + blockW, blockY + r);
  ctx.lineTo(blockX + blockW, blockY + blockH - r);
  ctx.quadraticCurveTo(blockX + blockW, blockY + blockH, blockX + blockW - r, blockY + blockH);
  ctx.lineTo(blockX + r, blockY + blockH);
  ctx.quadraticCurveTo(blockX, blockY + blockH, blockX, blockY + blockH - r);
  ctx.lineTo(blockX, blockY + r);
  ctx.quadraticCurveTo(blockX, blockY, blockX + r, blockY);
  ctx.closePath();
  ctx.clip();

  // Yellow industrial base
  ctx.fillStyle = '#f3b713';
  ctx.fillRect(blockX, blockY, blockW, blockH);

  // Diagonal black hazard stripes
  ctx.fillStyle = '#1b1f26';
  for (let x = blockX - blockH; x < blockX + blockW + blockH; x += 22) {
    ctx.beginPath();
    ctx.moveTo(x, blockY);
    ctx.lineTo(x + 11, blockY);
    ctx.lineTo(x - blockH * 0.55 + 11, blockY + blockH);
    ctx.lineTo(x - blockH * 0.55, blockY + blockH);
    ctx.closePath();
    ctx.fill();
  }

  // Top metallic rim & bottom shadow across pulley block
  const sheen = ctx.createLinearGradient(0, blockY, 0, blockY + blockH);
  sheen.addColorStop(0, 'rgba(255,255,255,0.42)');
  sheen.addColorStop(0.22, 'rgba(255,255,255,0.06)');
  sheen.addColorStop(0.75, 'rgba(0,0,0,0.12)');
  sheen.addColorStop(1, 'rgba(0,0,0,0.46)');
  ctx.fillStyle = sheen;
  ctx.fillRect(blockX, blockY, blockW, blockH);
  ctx.restore();

  // Outer steel frame border
  ctx.strokeStyle = '#333c48';
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.roundRect(blockX + 1.5, blockY + 1.5, blockW - 3, blockH - 3, 7);
  ctx.stroke();

  // Center axle bolt
  ctx.fillStyle = '#1c222a';
  ctx.beginPath();
  ctx.arc(cx, blockY + blockH / 2, 8, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = '#9aaaba';
  ctx.beginPath();
  ctx.arc(cx, blockY + blockH / 2, 5, 0, Math.PI * 2);
  ctx.fill();

  // Swivel collar below block
  ctx.fillStyle = '#475261';
  ctx.fillRect(cx - 10, blockY + blockH, 20, 9);
  ctx.fillStyle = '#9aaaba';
  ctx.fillRect(cx - 8, blockY + blockH + 1, 8, 7);

  // Forged steel J-hook
  ctx.save();
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';

  // Dark forged outline
  ctx.strokeStyle = '#1e252e';
  ctx.lineWidth = 11;
  ctx.beginPath();
  ctx.moveTo(cx, blockY + blockH + 8);
  ctx.lineTo(cx, blockY + blockH + 16);
  ctx.arc(cx - 2, blockY + blockH + 26, 11, -Math.PI * 0.45, Math.PI * 0.95, false);
  ctx.stroke();

  // Brushed steel core
  ctx.strokeStyle = '#98a7b8';
  ctx.lineWidth = 6.5;
  ctx.beginPath();
  ctx.moveTo(cx, blockY + blockH + 8);
  ctx.lineTo(cx, blockY + blockH + 16);
  ctx.arc(cx - 2, blockY + blockH + 26, 11, -Math.PI * 0.45, Math.PI * 0.95, false);
  ctx.stroke();

  // Specular edge
  ctx.strokeStyle = '#dce6f2';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(cx - 1, blockY + blockH + 9);
  ctx.lineTo(cx - 1, blockY + blockH + 16);
  ctx.arc(cx - 2, blockY + blockH + 26, 10, -Math.PI * 0.45, Math.PI * 0.6, false);
  ctx.stroke();
  ctx.restore();
}

function drawCloud(ctx: CanvasRenderingContext2D, w: number, h: number, variant: number): void {
  const puffs =
    variant === 0
      ? [
          { x: w * 0.25, y: h * 0.6, r: h * 0.28 },
          { x: w * 0.45, y: h * 0.46, r: h * 0.36 },
          { x: w * 0.65, y: h * 0.52, r: h * 0.31 },
          { x: w * 0.78, y: h * 0.64, r: h * 0.22 }
        ]
      : [
          { x: w * 0.22, y: h * 0.62, r: h * 0.24 },
          { x: w * 0.4, y: h * 0.5, r: h * 0.32 },
          { x: w * 0.58, y: h * 0.44, r: h * 0.34 },
          { x: w * 0.75, y: h * 0.58, r: h * 0.26 }
        ];

  for (const p of puffs) {
    const grad = ctx.createRadialGradient(p.x, p.y - p.r * 0.28, p.r * 0.1, p.x, p.y, p.r);
    grad.addColorStop(0, 'rgba(255, 255, 255, 0.92)');
    grad.addColorStop(0.65, 'rgba(234, 244, 255, 0.65)');
    grad.addColorStop(1, 'rgba(205, 224, 245, 0)');
    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.arc(p.x, p.y, p.r, 0, Math.PI * 2);
    ctx.fill();
  }
}

export function generateAllTextures(scene: Phaser.Scene): void {
  if (scene.textures.exists('block-0')) return;

  // 2x Retina-sharp architectural block textures
  const bw = BLOCK_WIDTH * 2;
  const bh = BLOCK_HEIGHT * 2;
  for (const theme of FACADE_THEMES) {
    const tex = scene.textures.createCanvas(`block-${theme.id}`, bw, bh);
    if (tex) {
      drawGlassFloorBlock(tex.getContext(), bw, bh, theme);
      tex.refresh();
    }
  }

  // Ground lobby entrance texture
  const lw = LOBBY_WIDTH * 2;
  const lh = LOBBY_HEIGHT * 2;
  const lobbyTex = scene.textures.createCanvas('lobby-base', lw, lh);
  if (lobbyTex) {
    drawGroundLobby(lobbyTex.getContext(), lw, lh);
    lobbyTex.refresh();
  }

  // Industrial crane hook texture
  const hw = 120;
  const hh = 96;
  const hookTex = scene.textures.createCanvas('crane-hook', hw, hh);
  if (hookTex) {
    drawCraneHook(hookTex.getContext(), hw, hh);
    hookTex.refresh();
  }

  // Soft volumetric clouds
  for (let v = 0; v < 2; v++) {
    const cTex = scene.textures.createCanvas(`cloud-${v}`, 240, 100);
    if (cTex) {
      drawCloud(cTex.getContext(), 240, 100, v);
      cTex.refresh();
    }
  }

  // Gold spark particle
  const gTex = scene.textures.createCanvas('particle-gold', 24, 24);
  if (gTex) {
    const ctx = gTex.getContext();
    const grad = ctx.createRadialGradient(12, 12, 1, 12, 12, 12);
    grad.addColorStop(0, 'rgba(255, 252, 220, 1)');
    grad.addColorStop(0.35, 'rgba(255, 212, 74, 0.95)');
    grad.addColorStop(1, 'rgba(255, 170, 20, 0)');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, 24, 24);
    gTex.refresh();
  }

  // Concrete dust puff particle
  const dTex = scene.textures.createCanvas('particle-dust', 28, 28);
  if (dTex) {
    const ctx = dTex.getContext();
    const grad = ctx.createRadialGradient(14, 14, 2, 14, 14, 14);
    grad.addColorStop(0, 'rgba(235, 242, 250, 0.85)');
    grad.addColorStop(0.55, 'rgba(195, 208, 222, 0.4)');
    grad.addColorStop(1, 'rgba(170, 185, 200, 0)');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, 28, 28);
    dTex.refresh();
  }

  // Soft ambient glow sprite
  const glowTex = scene.textures.createCanvas('particle-glow', 64, 64);
  if (glowTex) {
    const ctx = glowTex.getContext();
    const grad = ctx.createRadialGradient(32, 32, 2, 32, 32, 32);
    grad.addColorStop(0, 'rgba(255, 232, 160, 0.85)');
    grad.addColorStop(0.45, 'rgba(255, 200, 90, 0.25)');
    grad.addColorStop(1, 'rgba(255, 190, 80, 0)');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, 64, 64);
    glowTex.refresh();
  }
}
