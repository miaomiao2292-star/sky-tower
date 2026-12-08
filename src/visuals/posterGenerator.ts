import {
  type BuildingTier,
  CITY_GRID_SIZE,
  type CityBoardState,
  getCityBuildingCount,
  getCityRank,
  getCityThreeStarCount,
  getCityTotalPopulation,
  type PlacedBuilding
} from '../rules/cityRules.ts';

const TIER_POSTER_COLORS: Record<
  BuildingTier,
  { frontTop: string; frontBot: string; side: string; roof: string; glow: string }
> = {
  blue: {
    frontTop: '#2a76c7',
    frontBot: '#16447a',
    side: '#0f2f54',
    roof: '#9ecaff',
    glow: '#4da3ff'
  },
  red: {
    frontTop: '#c2404d',
    frontBot: '#73212a',
    side: '#4f151b',
    roof: '#xffadb5'.replace('#x', '#'),
    glow: '#ff6b6b'
  },
  green: {
    frontTop: '#26996f',
    frontBot: '#14573e',
    side: '#0d3d2b',
    roof: '#9ef5cf',
    glow: '#46d68f'
  },
  yellow: {
    frontTop: '#d9a12b',
    frontBot: '#855c12',
    side: '#5c3e09',
    roof: '#fff0a8',
    glow: '#ffd454'
  }
};

function drawMiniBuildingOnCanvas(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  b: PlacedBuilding
): void {
  const colors = TIER_POSTER_COLORS[b.tier];
  const heightByTier: Record<BuildingTier, number> = {
    blue: 42,
    red: 56,
    green: 68,
    yellow: 80
  };
  const bodyH = heightByTier[b.tier];
  const frontW = 48;
  const sideW = 18;
  const baseY = cy + 26;
  const leftX = cx - 30;
  const topY = baseY - bodyH;

  // Shadow
  ctx.fillStyle = 'rgba(7, 13, 24, 0.5)';
  ctx.beginPath();
  ctx.roundRect(leftX + 8, baseY - 3, frontW + sideW + 8, 10, 4);
  ctx.fill();

  // Front glass face
  const fGrad = ctx.createLinearGradient(leftX, topY, leftX, baseY);
  fGrad.addColorStop(0, colors.frontTop);
  fGrad.addColorStop(1, colors.frontBot);
  ctx.fillStyle = fGrad;
  ctx.fillRect(leftX, topY, frontW, bodyH);

  // 3D right side
  ctx.fillStyle = colors.side;
  ctx.beginPath();
  ctx.moveTo(leftX + frontW, topY);
  ctx.lineTo(leftX + frontW + sideW, topY - 9);
  ctx.lineTo(leftX + frontW + sideW, baseY - 9);
  ctx.lineTo(leftX + frontW, baseY);
  ctx.closePath();
  ctx.fill();

  // Top roof terrace
  ctx.fillStyle = colors.roof;
  ctx.beginPath();
  ctx.moveTo(leftX, topY);
  ctx.lineTo(leftX + sideW, topY - 9);
  ctx.lineTo(leftX + frontW + sideW, topY - 9);
  ctx.lineTo(leftX + frontW, topY);
  ctx.closePath();
  ctx.fill();

  // Lit windows
  const rows = Math.floor(bodyH / 11);
  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < 3; c++) {
      const lit = (r + c) % 2 === 0;
      ctx.fillStyle = lit ? 'rgba(255, 228, 158, 0.78)' : 'rgba(11, 22, 36, 0.35)';
      ctx.fillRect(leftX + 6 + c * 13, topY + 5 + r * 11, 9, 5);
    }
  }

  ctx.strokeStyle = 'rgba(255, 255, 255, 0.5)';
  ctx.lineWidth = 1.5;
  ctx.strokeRect(leftX, topY, frontW, bodyH);

  // Roof crown icon
  const midRoofX = leftX + frontW * 0.5 + 5;
  const roofTopY = topY - 5;
  if (b.tier === 'blue') {
    ctx.strokeStyle = '#ffe066';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.ellipse(midRoofX, roofTopY, 10, 4, 0, 0, Math.PI * 2);
    ctx.stroke();
  } else if (b.tier === 'red') {
    ctx.strokeStyle = '#e8f2ff';
    ctx.lineWidth = 2.5;
    ctx.beginPath();
    ctx.moveTo(midRoofX, roofTopY);
    ctx.lineTo(midRoofX, roofTopY - 18);
    ctx.stroke();
    ctx.fillStyle = '#ff4d5a';
    ctx.beginPath();
    ctx.arc(midRoofX, roofTopY - 19, 3, 0, Math.PI * 2);
    ctx.fill();
  } else if (b.tier === 'green') {
    ctx.fillStyle = 'rgba(105, 240, 174, 0.88)';
    ctx.beginPath();
    ctx.arc(midRoofX, roofTopY - 3, 10, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = 'rgba(255,255,255,0.75)';
    ctx.lineWidth = 1.5;
    ctx.stroke();
  } else {
    ctx.fillStyle = '#ffe994';
    ctx.fillRect(midRoofX - 10, roofTopY - 7, 20, 7);
    ctx.strokeStyle = '#fff8cc';
    ctx.lineWidth = 2.5;
    ctx.beginPath();
    ctx.moveTo(midRoofX, roofTopY - 7);
    ctx.lineTo(midRoofX, roofTopY - 22);
    ctx.stroke();
    ctx.fillStyle = '#ffffff';
    ctx.beginPath();
    ctx.arc(midRoofX, roofTopY - 23, 3, 0, Math.PI * 2);
    ctx.fill();
  }
}

export function generateCityPosterDataUrl(board: CityBoardState): string {
  const w = 900;
  const h = 1480;
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d');
  if (!ctx) return '';

  const totalPop = getCityTotalPopulation(board);
  const builtCount = getCityBuildingCount(board);
  const threeStars = getCityThreeStarCount(board);
  const rank = getCityRank(totalPop);
  const fontStack = '"Inter", "PingFang SC", "Microsoft YaHei", system-ui, sans-serif';

  // 1. Midnight-to-twilight urban sky backdrop
  const bgGrad = ctx.createLinearGradient(0, 0, 0, h);
  bgGrad.addColorStop(0, '#0a162b');
  bgGrad.addColorStop(0.55, '#132847');
  bgGrad.addColorStop(1, '#091221');
  ctx.fillStyle = bgGrad;
  ctx.fillRect(0, 0, w, h);

  // Decorative stars
  for (let i = 0; i < 48; i++) {
    const sx = ((i * 197 + 41) % (w - 40)) + 20;
    const sy = ((i * 131 + 29) % 340) + 18;
    const sr = i % 4 === 0 ? 2.2 : 1.3;
    ctx.fillStyle = `rgba(220, 238, 255, ${0.28 + (i % 5) * 0.12})`;
    ctx.beginPath();
    ctx.arc(sx, sy, sr, 0, Math.PI * 2);
    ctx.fill();
  }

  // Outer poster frame
  ctx.strokeStyle = 'rgba(200, 226, 255, 0.25)';
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.roundRect(22, 22, w - 44, h - 44, 34);
  ctx.stroke();

  // 2. Top Brand & Rank Header
  ctx.textAlign = 'center';
  ctx.fillStyle = '#9ac6f5';
  ctx.font = `600 24px ${fontStack}`;
  ctx.fillText('SKY TOWER · 5×5 摩天都市档案', w / 2, 86);

  // Rank pill
  ctx.fillStyle = 'rgba(255, 255, 255, 0.08)';
  ctx.beginPath();
  ctx.roundRect(w / 2 - 190, 114, 380, 64, 32);
  ctx.fill();
  ctx.strokeStyle = rank.colorHex;
  ctx.lineWidth = 2.5;
  ctx.stroke();

  ctx.fillStyle = rank.colorHex;
  ctx.font = `800 36px ${fontStack}`;
  ctx.fillText(rank.title, w / 2, 159);

  // 3. Three Key Metrics Cards
  const metrics = [
    { label: '城市总人口', value: totalPop.toLocaleString(), color: '#ffd875' },
    { label: '城市规模', value: `${builtCount} / 25`, color: '#ffffff' },
    { label: '三星地标', value: `★ ${threeStars} 栋`, color: '#7ee6b8' }
  ];
  const cardW = 246;
  const cardGap = 24;
  const startCardX = (w - (cardW * 3 + cardGap * 2)) / 2;
  metrics.forEach((m, i) => {
    const cx = startCardX + i * (cardW + cardGap);
    const cy = 212;
    ctx.fillStyle = 'rgba(17, 34, 58, 0.86)';
    ctx.beginPath();
    ctx.roundRect(cx, cy, cardW, 118, 22);
    ctx.fill();
    ctx.strokeStyle = 'rgba(180, 215, 255, 0.22)';
    ctx.lineWidth = 2;
    ctx.stroke();

    ctx.fillStyle = '#9bb8d9';
    ctx.font = `500 21px ${fontStack}`;
    ctx.fillText(m.label, cx + cardW / 2, cy + 40);

    ctx.fillStyle = m.color;
    ctx.font = `800 34px ${fontStack}`;
    ctx.fillText(m.value, cx + cardW / 2, cy + 88);
  });

  // 4. 5x5 City Map Snapshot
  const tileSize = 128;
  const tileGap = 12;
  const gridTotal = CITY_GRID_SIZE * tileSize + (CITY_GRID_SIZE - 1) * tileGap; // 688
  const gridStartX = (w - gridTotal) / 2; // 106
  const gridStartY = 408;

  // Park & street frame
  const pad = 30;
  ctx.fillStyle = '#1e4a3b';
  ctx.beginPath();
  ctx.roundRect(gridStartX - pad - 14, gridStartY - pad - 14, gridTotal + (pad + 14) * 2, gridTotal + (pad + 14) * 2, 30);
  ctx.fill();

  ctx.fillStyle = '#232d3b';
  ctx.beginPath();
  ctx.roundRect(gridStartX - pad, gridStartY - pad, gridTotal + pad * 2, gridTotal + pad * 2, 24);
  ctx.fill();

  ctx.fillStyle = '#162335';
  ctx.beginPath();
  ctx.roundRect(gridStartX - 10, gridStartY - 10, gridTotal + 20, gridTotal + 20, 16);
  ctx.fill();

  for (let r = 0; r < CITY_GRID_SIZE; r++) {
    for (let c = 0; c < CITY_GRID_SIZE; c++) {
      const tx = gridStartX + c * (tileSize + tileGap);
      const ty = gridStartY + r * (tileSize + tileGap);
      const cx = tx + tileSize / 2;
      const cy = ty + tileSize / 2;
      const tile = board.grid[r][c];

      if (!tile.building) {
        ctx.fillStyle = '#213247';
        ctx.beginPath();
        ctx.roundRect(tx, ty, tileSize, tileSize, 14);
        ctx.fill();
        ctx.strokeStyle = 'rgba(90, 120, 155, 0.4)';
        ctx.lineWidth = 1.5;
        ctx.stroke();
      } else {
        const b = tile.building;
        ctx.fillStyle = '#1a293c';
        ctx.beginPath();
        ctx.roundRect(tx, ty, tileSize, tileSize, 14);
        ctx.fill();
        ctx.strokeStyle = TIER_POSTER_COLORS[b.tier].glow;
        ctx.lineWidth = 1.8;
        ctx.stroke();

        drawMiniBuildingOnCanvas(ctx, cx, cy, b);

        ctx.fillStyle = '#ffd966';
        ctx.font = `700 14px ${fontStack}`;
        ctx.fillText('★'.repeat(b.stars), cx, ty + tileSize - 25);

        ctx.fillStyle = '#ffffff';
        ctx.font = `700 15px ${fontStack}`;
        ctx.fillText(`${b.population}`, cx, ty + tileSize - 9);
      }
    }
  }

  // 5. Footer CTA
  ctx.fillStyle = '#cfe4fa';
  ctx.font = `700 28px ${fontStack}`;
  ctx.fillText('精准叠楼 · 打造你的云端天际线', w / 2, 1264);

  ctx.fillStyle = '#7ba6d4';
  ctx.font = `500 22px ${fontStack}`;
  ctx.fillText('在线试玩：sky-tower-d04.pages.dev', w / 2, 1316);

  ctx.fillStyle = 'rgba(255, 224, 116, 0.85)';
  ctx.font = `600 20px ${fontStack}`;
  ctx.fillText('蓝 → 红 → 绿 → 黄 · 四向相邻解锁百米地标', w / 2, 1388);

  return canvas.toDataURL('image/png');
}

export function showCityPosterModal(board: CityBoardState): void {
  if (typeof document === 'undefined') return;
  const dataUrl = generateCityPosterDataUrl(board);
  if (!dataUrl) return;

  const overlay = document.createElement('div');
  overlay.setAttribute('role', 'dialog');
  overlay.setAttribute('aria-modal', 'true');
  Object.assign(overlay.style, {
    position: 'fixed',
    inset: '0',
    zIndex: '9999',
    display: 'flex',
    flexDirection: 'column',
    alignItems: 'center',
    justifyContent: 'center',
    background: 'rgba(4, 9, 18, 0.88)',
    backdropFilter: 'blur(10px)',
    WebkitBackdropFilter: 'blur(10px)',
    padding: '18px',
    gap: '12px',
    fontFamily: '"Inter", "PingFang SC", "Microsoft YaHei", system-ui, sans-serif'
  });

  const stop = (e: Event) => e.stopPropagation();
  overlay.addEventListener('pointerdown', stop);
  overlay.addEventListener('touchstart', stop);

  const img = document.createElement('img');
  img.src = dataUrl;
  img.alt = 'Sky Tower 城市战绩海报';
  Object.assign(img.style, {
    maxHeight: '72vh',
    maxWidth: '92vw',
    borderRadius: '16px',
    boxShadow: '0 20px 50px rgba(0, 0, 0, 0.65)',
    border: '1.5px solid rgba(190, 225, 255, 0.3)',
    userSelect: 'auto',
    WebkitUserSelect: 'auto',
    WebkitTouchCallout: 'default'
  });

  const hint = document.createElement('div');
  hint.textContent = '📱 手机端可直接长按上方海报保存或分享给好友';
  Object.assign(hint.style, {
    fontSize: '13px',
    color: '#b8d7f5',
    textAlign: 'center'
  });

  const btnRow = document.createElement('div');
  Object.assign(btnRow.style, {
    display: 'flex',
    gap: '12px',
    marginTop: '4px'
  });

  const saveLink = document.createElement('a');
  saveLink.href = dataUrl;
  saveLink.download = `sky-tower-city-${Date.now()}.png`;
  saveLink.textContent = '保存海报图片';
  Object.assign(saveLink.style, {
    padding: '10px 22px',
    borderRadius: '999px',
    background: 'linear-gradient(135deg, #2779e0, #1a58b0)',
    color: '#ffffff',
    fontWeight: '700',
    fontSize: '14px',
    textDecoration: 'none',
    border: '1px solid rgba(190, 225, 255, 0.55)',
    cursor: 'pointer'
  });

  const closeBtn = document.createElement('button');
  closeBtn.type = 'button';
  closeBtn.textContent = '关闭';
  Object.assign(closeBtn.style, {
    padding: '10px 22px',
    borderRadius: '999px',
    background: 'rgba(255, 255, 255, 0.12)',
    color: '#e6f2ff',
    fontWeight: '600',
    fontSize: '14px',
    border: '1px solid rgba(255, 255, 255, 0.25)',
    cursor: 'pointer'
  });
  closeBtn.addEventListener('click', () => overlay.remove());

  overlay.addEventListener('click', (e) => {
    if (e.target === overlay) overlay.remove();
  });

  btnRow.append(saveLink, closeBtn);
  overlay.append(img, hint, btnRow);
  document.body.appendChild(overlay);
}
