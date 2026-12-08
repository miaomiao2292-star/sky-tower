import Phaser from 'phaser';
import { soundEngine } from '../audio/soundEngine.ts';
import { BASE_X, GAME_HEIGHT, GAME_WIDTH } from '../config/constants.ts';
import {
  BUILDING_DEFS,
  BUILDING_TIERS,
  BuildingTier,
  canBuildTierAt,
  CITY_GRID_SIZE,
  type CityBoardState,
  type CityRank,
  demolishBuilding,
  getCityBuildingCount,
  getCityRank,
  getCityTotalPopulation,
  type PlacedBuilding
} from '../rules/cityRules.ts';
import {
  readCityBoard,
  readLastCityRankLevel,
  writeCityBoard,
  writeLastCityRankLevel
} from '../utils/storage.ts';
import { createCrispText } from '../utils/ui.ts';

const TILE_SIZE = 144;
const TILE_GAP = 14;
const GRID_TOTAL = CITY_GRID_SIZE * TILE_SIZE + (CITY_GRID_SIZE - 1) * TILE_GAP; // 776
const GRID_START_X = (GAME_WIDTH - GRID_TOTAL) / 2; // 62
const GRID_START_Y = 206;

const TIER_MINI_COLORS: Record<
  BuildingTier,
  { frontTop: number; frontBot: number; side: number; roof: number; glow: number }
> = {
  blue: {
    frontTop: 0x2a76c7,
    frontBot: 0x16447a,
    side: 0x0f2f54,
    roof: 0x9ecaff,
    glow: 0x4da3ff
  },
  red: {
    frontTop: 0xc2404d,
    frontBot: 0x73212a,
    side: 0x4f151b,
    roof: 0xffadb5,
    glow: 0xff6b6b
  },
  green: {
    frontTop: 0x26996f,
    frontBot: 0x14573e,
    side: 0x0d3d2b,
    roof: 0x9ef5cf,
    glow: 0x46d68f
  },
  yellow: {
    frontTop: 0xd9a12b,
    frontBot: 0x855c12,
    side: 0x5c3e09,
    roof: 0xfff0a8,
    glow: 0xffd454
  }
};

export default class CityScene extends Phaser.Scene {
  private board!: CityBoardState;
  private selectedCell: { row: number; col: number } | null = null;

  private totalPopText!: Phaser.GameObjects.Text;
  private rankPillBg!: Phaser.GameObjects.Graphics;
  private rankText!: Phaser.GameObjects.Text;
  private countText!: Phaser.GameObjects.Text;

  private gridLayer!: Phaser.GameObjects.Container;
  private panelLayer!: Phaser.GameObjects.Container;

  constructor() {
    super('city');
  }

  public init(): void {
    this.selectedCell = null;
  }

  public create(): void {
    this.board = readCityBoard();

    this.drawBackdropAndStreets();
    this.createTopBar();

    this.gridLayer = this.add.container(0, 0).setDepth(15);
    this.panelLayer = this.add.container(0, 0).setDepth(25);

    this.renderBoard();
    this.renderBottomPanel();
    this.checkRankPromotion();

    this.events.once('shutdown', () => {
      this.gridLayer.removeAll(true);
      this.panelLayer.removeAll(true);
    });
  }

  private drawBackdropAndStreets(): void {
    const bg = this.add.graphics().setDepth(0);
    bg.fillGradientStyle(0x10233d, 0x10233d, 0x1b3759, 0x1b3759, 1);
    bg.fillRect(0, 0, GAME_WIDTH, GAME_HEIGHT * 0.65);
    bg.fillGradientStyle(0x1b3759, 0x1b3759, 0x0b1524, 0x0b1524, 1);
    bg.fillRect(0, GAME_HEIGHT * 0.65, GAME_WIDTH, GAME_HEIGHT * 0.35);

    // Urban district block & surrounding asphalt avenues
    const pad = 34;
    const roadX = GRID_START_X - pad;
    const roadY = GRID_START_Y - pad;
    const roadSize = GRID_TOTAL + pad * 2;

    // Outer greenery park border
    bg.fillStyle(0x1f4f3f, 0.95);
    bg.fillRoundedRect(roadX - 16, roadY - 16, roadSize + 32, roadSize + 32, 34);

    // Asphalt avenue loop
    bg.fillStyle(0x232d3b, 1);
    bg.fillRoundedRect(roadX, roadY, roadSize, roadSize, 26);

    // Subtle dashed avenue lane markings along perimeter
    bg.lineStyle(2.5, 0xf2c85b, 0.45);
    const laneOffset = 14;
    for (let x = roadX + 26; x < roadX + roadSize - 26; x += 30) {
      bg.lineBetween(x, roadY + laneOffset, x + 16, roadY + laneOffset);
      bg.lineBetween(x, roadY + roadSize - laneOffset, x + 16, roadY + roadSize - laneOffset);
    }
    for (let y = roadY + 26; y < roadY + roadSize - 26; y += 30) {
      bg.lineBetween(roadX + laneOffset, y, roadX + laneOffset, y + 16);
      bg.lineBetween(roadX + roadSize - laneOffset, y, roadX + roadSize - laneOffset, y + 16);
    }

    // Inner concrete city foundation slab
    bg.fillStyle(0x172436, 1);
    bg.fillRoundedRect(GRID_START_X - 12, GRID_START_Y - 12, GRID_TOTAL + 24, GRID_TOTAL + 24, 18);

    // Minimalist street trees along outer avenue corners & medians
    const treePositions = [
      { x: roadX - 4, y: roadY + 70 },
      { x: roadX - 4, y: roadY + roadSize * 0.5 },
      { x: roadX - 4, y: roadY + roadSize - 70 },
      { x: roadX + roadSize + 4, y: roadY + 70 },
      { x: roadX + roadSize + 4, y: roadY + roadSize * 0.5 },
      { x: roadX + roadSize + 4, y: roadY + roadSize - 70 },
      { x: roadX + 120, y: roadY - 4 },
      { x: roadX + roadSize - 120, y: roadY - 4 },
      { x: roadX + 120, y: roadY + roadSize + 4 },
      { x: roadX + roadSize - 120, y: roadY + roadSize + 4 }
    ];
    for (const tp of treePositions) {
      bg.fillStyle(0x0c1a15, 0.45);
      bg.fillCircle(tp.x + 3, tp.y + 4, 12);
      bg.fillStyle(0x2d7a55, 1);
      bg.fillCircle(tp.x, tp.y, 12);
      bg.fillStyle(0x52bd84, 0.85);
      bg.fillCircle(tp.x - 3, tp.y - 3, 7);
    }
  }

  private createTopBar(): void {
    const barX = 28;
    const barY = 26;
    const barW = GAME_WIDTH - 56; // 844
    const barH = 104;
    const centerY = barY + barH / 2;

    const glass = this.add.graphics().setDepth(20);
    glass.fillStyle(0x0a1426, 0.68);
    glass.fillRoundedRect(barX, barY, barW, barH, 30);
    glass.lineStyle(2.5, 0xd8ebff, 0.32);
    glass.strokeRoundedRect(barX, barY, barW, barH, 30);
    glass.fillStyle(0xffffff, 0.08);
    glass.fillRoundedRect(barX + 8, barY + 4, barW - 16, 34, 22);

    // Back to Home button on left
    const backBtn = this.add.container(116, centerY).setDepth(22);
    const backBg = this.add.graphics();
    backBg.fillStyle(0xffffff, 0.12);
    backBg.fillRoundedRect(-72, -28, 144, 56, 20);
    backBg.lineStyle(2, 0xd8ebff, 0.3);
    backBg.strokeRoundedRect(-72, -28, 144, 56, 20);
    const backLbl = createCrispText(this, 0, 0, '← 首页', {
      fontSize: '25px',
      fontStyle: 'bold',
      color: '#eaf4ff'
    }).setOrigin(0.5);
    backBtn.add([backBg, backLbl]);
    backBtn.setSize(144, 56);
    backBtn.setInteractive({ useHandCursor: true });
    backBtn.on('pointerdown', () => {
      soundEngine.unlock();
      soundEngine.playClick();
      this.scene.start('menu');
    });

    // City total population + dynamic rank badge
    createCrispText(this, 224, barY + 18, '城市总人口', {
      fontSize: '21px',
      color: '#9dbbe0'
    }).setDepth(21);
    this.totalPopText = createCrispText(this, 224, barY + 46, '0', {
      fontSize: '38px',
      fontStyle: 'bold',
      color: '#ffd875'
    }).setDepth(21);

    this.rankPillBg = this.add.graphics().setDepth(21);
    this.rankText = createCrispText(this, 496, centerY, '', {
      fontSize: '23px',
      fontStyle: 'bold',
      color: '#ffffff'
    })
      .setOrigin(0.5)
      .setDepth(22);

    // Built tile progress
    createCrispText(this, 694, barY + 18, '城市规模', {
      fontSize: '21px',
      color: '#9dbbe0'
    }).setDepth(21);
    this.countText = createCrispText(this, 694, barY + 46, '0 / 25', {
      fontSize: '34px',
      fontStyle: 'bold',
      color: '#ffffff'
    }).setDepth(21);

    this.refreshHeaderStats();
  }

  private refreshHeaderStats(): void {
    const pop = getCityTotalPopulation(this.board);
    const count = getCityBuildingCount(this.board);
    const rank = getCityRank(pop);

    this.totalPopText.setText(pop.toLocaleString());
    this.countText.setText(`${count} / 25`);

    this.rankPillBg.clear();
    this.rankPillBg.fillStyle(rank.colorInt, 0.16);
    this.rankPillBg.fillRoundedRect(386, 52, 220, 52, 26);
    this.rankPillBg.lineStyle(2, rank.colorInt, 0.72);
    this.rankPillBg.strokeRoundedRect(386, 52, 220, 52, 26);
    this.rankText.setText(rank.title).setColor(rank.colorHex);
  }

  private checkRankPromotion(): void {
    const pop = getCityTotalPopulation(this.board);
    const rank: CityRank = getCityRank(pop);
    const lastLevel = readLastCityRankLevel();

    if (rank.level > lastLevel) {
      writeLastCityRankLevel(rank.level);
      soundEngine.playRankUp();

      const banner = this.add.container(BASE_X, -90).setDepth(45).setAlpha(0);
      const w = 540;
      const h = 84;
      const bg = this.add.graphics();
      bg.fillStyle(0x13243d, 0.94);
      bg.fillRoundedRect(-w / 2, -h / 2, w, h, 28);
      bg.lineStyle(3, rank.colorInt, 0.9);
      bg.strokeRoundedRect(-w / 2, -h / 2, w, h, 28);

      const title = createCrispText(this, 0, -12, `★ 城市晋级：${rank.title}！`, {
        fontSize: '30px',
        fontStyle: 'bold',
        color: rank.colorHex
      }).setOrigin(0.5);
      const sub = createCrispText(this, 0, 20, `都市人口已突破 ${rank.minPop.toLocaleString()} 人`, {
        fontSize: '21px',
        color: '#d8ecff'
      }).setOrigin(0.5);

      banner.add([bg, title, sub]);
      this.tweens.add({
        targets: banner,
        y: 174,
        alpha: 1,
        duration: 340,
        ease: 'Back.easeOut',
        onComplete: () => {
          this.tweens.add({
            targets: banner,
            y: -90,
            alpha: 0,
            delay: 2300,
            duration: 300,
            ease: 'Cubic.easeIn',
            onComplete: () => banner.destroy()
          });
        }
      });
    } else if (rank.level < lastLevel) {
      writeLastCityRankLevel(rank.level);
    }
  }

  private isOrthogonalNeighbor(r1: number, c1: number, r2: number, c2: number): boolean {
    return Math.abs(r1 - r2) + Math.abs(c1 - c2) === 1;
  }

  private renderBoard(): void {
    this.gridLayer.removeAll(true);
    this.refreshHeaderStats();

    for (let r = 0; r < CITY_GRID_SIZE; r++) {
      for (let c = 0; c < CITY_GRID_SIZE; c++) {
        const cx = GRID_START_X + c * (TILE_SIZE + TILE_GAP) + TILE_SIZE / 2;
        const cy = GRID_START_Y + r * (TILE_SIZE + TILE_GAP) + TILE_SIZE / 2;
        const tile = this.board.grid[r][c];
        const isSelected = this.selectedCell?.row === r && this.selectedCell?.col === c;
        const isAdj =
          this.selectedCell !== null &&
          this.isOrthogonalNeighbor(this.selectedCell.row, this.selectedCell.col, r, c);

        const cellContainer = this.add.container(cx, cy);
        const g = this.add.graphics();
        const half = TILE_SIZE / 2;

        if (!tile.building) {
          // Empty urban lot
          g.fillStyle(isSelected ? 0x264b75 : 0x22344a, 0.94);
          g.fillRoundedRect(-half, -half, TILE_SIZE, TILE_SIZE, 16);

          // Inner concrete lot pad
          g.fillStyle(isSelected ? 0x2e5c8f : 0x293e57, 1);
          g.fillRoundedRect(-half + 10, -half + 10, TILE_SIZE - 20, TILE_SIZE - 20, 10);

          // Subtle construction "+" crosshair in center
          g.lineStyle(3, isSelected ? 0x99d6ff : 0x5b7899, isSelected ? 0.9 : 0.45);
          g.lineBetween(-14, 0, 14, 0);
          g.lineBetween(0, -14, 0, 14);

          if (isSelected) {
            g.lineStyle(4, 0x7fd2ff, 1);
            g.strokeRoundedRect(-half, -half, TILE_SIZE, TILE_SIZE, 16);
          } else {
            g.lineStyle(2, isAdj ? 0x7ee6b8 : 0x446080, isAdj ? 0.8 : 0.55);
            g.strokeRoundedRect(-half, -half, TILE_SIZE, TILE_SIZE, 16);
          }
          cellContainer.add(g);
        } else {
          const b = tile.building;
          // Occupied urban lot base
          g.fillStyle(0x1a2a3d, 1);
          g.fillRoundedRect(-half, -half, TILE_SIZE, TILE_SIZE, 16);

          if (isSelected) {
            g.lineStyle(4, 0xffe074, 1);
            g.strokeRoundedRect(-half, -half, TILE_SIZE, TILE_SIZE, 16);
          } else if (isAdj) {
            g.lineStyle(3, 0x7ee6b8, 0.85);
            g.strokeRoundedRect(-half, -half, TILE_SIZE, TILE_SIZE, 16);
          } else {
            g.lineStyle(2, TIER_MINI_COLORS[b.tier].glow, 0.45);
            g.strokeRoundedRect(-half, -half, TILE_SIZE, TILE_SIZE, 16);
          }

          this.drawMiniatureSkyscraper(g, b);
          cellContainer.add(g);

          // Compact star & population badge at bottom of tile
          const starsStr = '★'.repeat(b.stars);
          const starBadge = createCrispText(this, 0, half - 36, starsStr, {
            fontSize: '15px',
            color: '#ffd966'
          })
            .setOrigin(0.5)
            .setShadow(0, 2, 'rgba(0,0,0,0.9)', 4);

          const popBadge = createCrispText(this, 0, half - 17, `${b.population}`, {
            fontSize: '16px',
            fontStyle: 'bold',
            color: '#ffffff'
          })
            .setOrigin(0.5)
            .setShadow(0, 2, 'rgba(0,0,0,0.9)', 4);

          cellContainer.add([starBadge, popBadge]);
        }

        cellContainer.setSize(TILE_SIZE, TILE_SIZE);
        cellContainer.setInteractive({ useHandCursor: true });
        cellContainer.on('pointerdown', () => {
          soundEngine.unlock();
          soundEngine.playClick();
          this.selectedCell = { row: r, col: c };
          this.renderBoard();
          this.renderBottomPanel();
        });

        this.gridLayer.add(cellContainer);
      }
    }
  }

  private drawMiniatureSkyscraper(g: Phaser.GameObjects.Graphics, b: PlacedBuilding): void {
    const colors = TIER_MINI_COLORS[b.tier];
    const heightByTier: Record<BuildingTier, number> = {
      blue: 48,
      red: 64,
      green: 76,
      yellow: 90
    };

    const bodyH = heightByTier[b.tier];
    const frontW = 54;
    const sideW = 20;
    const baseY = 30;
    const leftX = -34;
    const topY = baseY - bodyH;

    // Ground cast shadow
    g.fillStyle(0x09111c, 0.52);
    g.fillRoundedRect(leftX + 10, baseY - 4, frontW + sideW + 10, 12, 4);

    // Front glass curtain-wall face
    g.fillGradientStyle(colors.frontTop, colors.frontTop, colors.frontBot, colors.frontBot, 1);
    g.fillRect(leftX, topY, frontW, bodyH);

    // 3D Right shaded perspective face
    g.fillStyle(colors.side, 1);
    g.beginPath();
    g.moveTo(leftX + frontW, topY);
    g.lineTo(leftX + frontW + sideW, topY - 10);
    g.lineTo(leftX + frontW + sideW, baseY - 10);
    g.lineTo(leftX + frontW, baseY);
    g.closePath();
    g.fillPath();

    // Top roof terrace plane
    g.fillStyle(colors.roof, 0.92);
    g.beginPath();
    g.moveTo(leftX, topY);
    g.lineTo(leftX + sideW, topY - 10);
    g.lineTo(leftX + frontW + sideW, topY - 10);
    g.lineTo(leftX + frontW, topY);
    g.closePath();
    g.fillPath();

    // Warm lit miniature window grid on front face
    const rows = Math.floor(bodyH / 12);
    for (let r = 0; r < rows; r++) {
      for (let c = 0; c < 3; c++) {
        const lit = (r + c) % 2 === 0;
        g.fillStyle(lit ? 0xffe49e : 0x0b1624, lit ? 0.72 : 0.35);
        g.fillRect(leftX + 7 + c * 15, topY + 6 + r * 12, 10, 6);
      }
    }

    // Crisp front rim highlight
    g.lineStyle(1.5, 0xffffff, 0.48);
    g.strokeRect(leftX, topY, frontW, bodyH);

    // Miniature tier-specific crown on roof
    const midRoofX = leftX + frontW * 0.5 + 6;
    const roofTopY = topY - 6;
    if (b.tier === 'blue') {
      // Mini helipad circle
      g.lineStyle(2, 0xffe066, 0.9);
      g.strokeEllipse(midRoofX, roofTopY, 22, 8);
    } else if (b.tier === 'red') {
      // Red twin spire
      g.lineStyle(3, 0xe8f2ff, 0.95);
      g.lineBetween(midRoofX, roofTopY, midRoofX, roofTopY - 20);
      g.fillStyle(0xff4d5a, 1);
      g.fillCircle(midRoofX, roofTopY - 21, 3.5);
    } else if (b.tier === 'green') {
      // Green botanical crystal dome
      g.fillStyle(0x69f0ae, 0.85);
      g.fillCircle(midRoofX, roofTopY - 4, 12);
      g.lineStyle(1.5, 0xffffff, 0.75);
      g.strokeCircle(midRoofX, roofTopY - 4, 12);
    } else {
      // Golden stepped crown + spire
      g.fillStyle(0xffe994, 1);
      g.fillRect(midRoofX - 12, roofTopY - 8, 24, 8);
      g.lineStyle(3, 0xfff8cc, 1);
      g.lineBetween(midRoofX, roofTopY - 8, midRoofX, roofTopY - 26);
      g.fillStyle(0xffffff, 1);
      g.fillCircle(midRoofX, roofTopY - 27, 3.5);
    }
  }

  private renderBottomPanel(): void {
    this.panelLayer.removeAll(true);

    const panelX = 28;
    const panelY = 1024;
    const panelW = GAME_WIDTH - 56; // 844
    const panelH = 544;

    const bg = this.add.graphics();
    bg.fillStyle(0x0b1629, 0.84);
    bg.fillRoundedRect(panelX, panelY, panelW, panelH, 34);
    bg.lineStyle(2.5, 0xcbe3ff, 0.28);
    bg.strokeRoundedRect(panelX, panelY, panelW, panelH, 34);
    this.panelLayer.add(bg);

    if (!this.selectedCell) {
      // Default Urban Planning Guide
      const title = createCrispText(this, BASE_X, panelY + 62, '都市建造规划面板', {
        fontSize: '36px',
        fontStyle: 'bold',
        color: '#ffffff'
      }).setOrigin(0.5);

      const hint = createCrispText(
        this,
        BASE_X,
        panelY + 114,
        '点击上方 5×5 棋盘中的任意地块，开始建造或管理摩天大楼',
        {
          fontSize: '24px',
          color: '#a8c6e6'
        }
      ).setOrigin(0.5);

      this.panelLayer.add([title, hint]);

      // 4-tier progression cards preview
      const cardW = 382;
      const cardH = 148;
      BUILDING_TIERS.forEach((tier, idx) => {
        const def = BUILDING_DEFS[tier];
        const col = idx % 2;
        const row = Math.floor(idx / 2);
        const cx = panelX + 28 + col * (cardW + 24) + cardW / 2;
        const cy = panelY + 236 + row * (cardH + 20);

        const cg = this.add.graphics();
        cg.fillStyle(def.cardBg, 0.55);
        cg.fillRoundedRect(cx - cardW / 2, cy - cardH / 2, cardW, cardH, 24);
        cg.lineStyle(2, def.accentColor, 0.55);
        cg.strokeRoundedRect(cx - cardW / 2, cy - cardH / 2, cardW, cardH, 24);
        this.panelLayer.add(cg);

        const tName = createCrispText(
          this,
          cx - cardW / 2 + 24,
          cy - 26,
          `${def.shortName} · ${def.name}`,
          {
            fontSize: '26px',
            fontStyle: 'bold',
            color: def.accentHex
          }
        ).setOrigin(0, 0.5);

        const tInfo = createCrispText(
          this,
          cx - cardW / 2 + 24,
          cy + 20,
          `目标 ${def.targetFloors}F · ${def.requirementText}`,
          {
            fontSize: '21px',
            color: '#d8e8fa'
          }
        ).setOrigin(0, 0.5);

        this.panelLayer.add([tName, tInfo]);
      });
      return;
    }

    const { row, col } = this.selectedCell;
    const tile = this.board.grid[row][col];

    if (!tile.building) {
      // Empty tile selected -> show 4 build options with orthogonal adjacency check
      const header = createCrispText(
        this,
        panelX + 36,
        panelY + 46,
        `地块 (${row + 1}, ${col + 1}) · 选择建造方案`,
        {
          fontSize: '30px',
          fontStyle: 'bold',
          color: '#ffffff'
        }
      ).setOrigin(0, 0.5);
      this.panelLayer.add(header);

      const cardW = 382;
      const cardH = 196;
      BUILDING_TIERS.forEach((tier, idx) => {
        const def = BUILDING_DEFS[tier];
        const check = canBuildTierAt(this.board, row, col, tier);
        const cCol = idx % 2;
        const cRow = Math.floor(idx / 2);
        const cx = panelX + 28 + cCol * (cardW + 24) + cardW / 2;
        const cy = panelY + 194 + cRow * (cardH + 22);

        const btn = this.add.container(cx, cy);
        const cg = this.add.graphics();
        if (check.allowed) {
          cg.fillStyle(def.cardBg, 0.92);
          cg.fillRoundedRect(-cardW / 2, -cardH / 2, cardW, cardH, 26);
          cg.lineStyle(3, def.accentColor, 0.95);
          cg.strokeRoundedRect(-cardW / 2, -cardH / 2, cardW, cardH, 26);
          cg.fillStyle(0xffffff, 0.08);
          cg.fillRoundedRect(-cardW / 2 + 8, -cardH / 2 + 6, cardW - 16, 56, 20);
        } else {
          cg.fillStyle(0x162030, 0.78);
          cg.fillRoundedRect(-cardW / 2, -cardH / 2, cardW, cardH, 26);
          cg.lineStyle(2, 0x44556b, 0.55);
          cg.strokeRoundedRect(-cardW / 2, -cardH / 2, cardW, cardH, 26);
        }

        const titleLbl = createCrispText(
          this,
          -cardW / 2 + 24,
          -52,
          `${def.shortName} · ${def.name}`,
          {
            fontSize: '28px',
            fontStyle: 'bold',
            color: check.allowed ? def.accentHex : '#728499'
          }
        ).setOrigin(0, 0.5);

        const floorLbl = createCrispText(
          this,
          cardW / 2 - 24,
          -52,
          `${def.targetFloors}层`,
          {
            fontSize: '26px',
            fontStyle: 'bold',
            color: check.allowed ? '#ffffff' : '#65778c'
          }
        ).setOrigin(1, 0.5);

        const missingNames = check.missing.map((m) => BUILDING_DEFS[m].shortName).join(' + ');
        const reqText = check.allowed
          ? `封顶奖励 +${def.toppingBonus} 人口`
          : `未解锁：需相邻 ${missingNames}`;

        const reqLbl = createCrispText(this, -cardW / 2 + 24, 0, reqText, {
          fontSize: '21px',
          color: check.allowed ? '#d9ecff' : '#96a7bd'
        }).setOrigin(0, 0.5);

        const ctaBg = this.add.graphics();
        ctaBg.fillStyle(check.allowed ? def.accentColor : 0x263245, check.allowed ? 0.24 : 0.7);
        ctaBg.fillRoundedRect(-cardW / 2 + 22, 32, cardW - 44, 48, 16);

        const ctaLbl = createCrispText(
          this,
          0,
          56,
          check.allowed ? '开始施工 →' : '暂不满足相邻条件',
          {
            fontSize: '23px',
            fontStyle: 'bold',
            color: check.allowed ? '#ffffff' : '#6b7d94'
          }
        ).setOrigin(0.5);

        btn.add([cg, titleLbl, floorLbl, reqLbl, ctaBg, ctaLbl]);

        if (check.allowed) {
          btn.setSize(cardW, cardH);
          btn.setInteractive({ useHandCursor: true });
          btn.on('pointerdown', () => {
            soundEngine.unlock();
            soundEngine.playClick();
            this.scene.start('play', {
              mode: 'city',
              row,
              col,
              buildingTier: tier,
              targetFloors: def.targetFloors
            });
          });
        }

        this.panelLayer.add(btn);
      });
    } else {
      // Occupied tile selected -> show stats & demolish/rebuild option
      const b = tile.building;
      const def = BUILDING_DEFS[b.tier];

      const badge = this.add.graphics();
      badge.fillStyle(def.cardBg, 0.92);
      badge.fillRoundedRect(panelX + 36, panelY + 38, panelW - 72, 240, 28);
      badge.lineStyle(3, def.accentColor, 0.85);
      badge.strokeRoundedRect(panelX + 36, panelY + 38, panelW - 72, 240, 28);
      this.panelLayer.add(badge);

      const title = createCrispText(
        this,
        panelX + 70,
        panelY + 94,
        `地块 (${row + 1}, ${col + 1}) · ${def.shortName} ${def.name}`,
        {
          fontSize: '34px',
          fontStyle: 'bold',
          color: def.accentHex
        }
      ).setOrigin(0, 0.5);

      const starsText = createCrispText(
        this,
        panelX + panelW - 70,
        panelY + 94,
        '★'.repeat(b.stars) + '☆'.repeat(3 - b.stars),
        {
          fontSize: '34px',
          color: '#ffd966'
        }
      ).setOrigin(1, 0.5);

      const popStat = createCrispText(
        this,
        panelX + 70,
        panelY + 168,
        `入驻人口：${b.population.toLocaleString()} 人`,
        {
          fontSize: '30px',
          fontStyle: 'bold',
          color: '#ffffff'
        }
      ).setOrigin(0, 0.5);

      const detailStat = createCrispText(
        this,
        panelX + 70,
        panelY + 224,
        `封顶高度：${def.targetFloors} 层 (${def.targetFloors * 4}m) · 最高连击 x${b.maxCombo}`,
        {
          fontSize: '23px',
          color: '#d4e8ff'
        }
      ).setOrigin(0, 0.5);

      this.panelLayer.add([title, starsText, popStat, detailStat]);

      // Tip
      const tip = createCrispText(
        this,
        BASE_X,
        panelY + 332,
        '拆除后可立即重新挑战以刷新更高人口，或改建其他级建筑',
        {
          fontSize: '23px',
          color: '#a8c6e6'
        }
      ).setOrigin(0.5);
      this.panelLayer.add(tip);

      // Demolish & Rebuild CTA button
      const demoBtn = this.add.container(BASE_X, panelY + 428);
      const demoBg = this.add.graphics();
      demoBg.fillStyle(0xb83542, 1);
      demoBg.fillRoundedRect(-240, -48, 480, 96, 48);
      demoBg.lineStyle(3, 0xffb3ba, 0.72);
      demoBg.strokeRoundedRect(-240, -48, 480, 96, 48);
      const demoLbl = createCrispText(this, 0, 0, '拆除重建', {
        fontSize: '36px',
        fontStyle: 'bold',
        color: '#ffffff',
        letterSpacing: 4
      }).setOrigin(0.5);
      demoBtn.add([demoBg, demoLbl]);
      demoBtn.setSize(480, 96);
      demoBtn.setInteractive({ useHandCursor: true });
      demoBtn.on('pointerdown', () => {
        soundEngine.unlock();
        soundEngine.playDemolish();
        this.board = demolishBuilding(this.board, row, col);
        writeCityBoard(this.board);
        this.renderBoard();
        this.renderBottomPanel();
      });

      this.panelLayer.add(demoBtn);
    }
  }
}
