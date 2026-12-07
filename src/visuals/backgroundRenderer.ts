import Phaser from 'phaser';
import {
  GAME_HEIGHT,
  GAME_WIDTH,
  SKY_ALTITUDE_STOPS,
  SkyAltitudeStop
} from '../config/constants.ts';

interface SkylineBuilding {
  x: number;
  w: number;
  h: number;
  spireH: number;
  slanted: boolean;
  beacon: boolean;
  litSeed: number;
}

interface Star {
  x: number;
  y: number;
  r: number;
  phase: number;
  speed: number;
  color: number;
}

interface CloudInstance {
  sprite: Phaser.GameObjects.Image;
  baseX: number;
  baseY: number;
  speed: number;
  parallaxY: number;
  parallaxX: number;
}

function hexToRgb(hex: string): { r: number; g: number; b: number } {
  const clean = hex.replace('#', '');
  const n = parseInt(clean, 16);
  return {
    r: (n >> 16) & 255,
    g: (n >> 8) & 255,
    b: n & 255
  };
}

function lerpNum(a: number, b: number, t: number): number {
  return a + (b - a) * t;
}

function lerpColorInt(hexA: string, hexB: string, t: number): number {
  const a = hexToRgb(hexA);
  const b = hexToRgb(hexB);
  const r = Math.round(lerpNum(a.r, b.r, t));
  const g = Math.round(lerpNum(a.g, b.g, t));
  const bl = Math.round(lerpNum(a.b, b.b, t));
  return (r << 16) | (g << 8) | bl;
}

function generateSkylineLayer(count: number, minH: number, maxH: number, seedOffset: number): SkylineBuilding[] {
  const list: SkylineBuilding[] = [];
  let cursor = -110;
  for (let i = 0; i < count; i++) {
    const pseudo = Math.sin((i + 1 + seedOffset) * 12.9898) * 43758.5453;
    const frac = pseudo - Math.floor(pseudo);
    const pseudo2 = Math.sin((i + 7 + seedOffset) * 78.233) * 19341.123;
    const frac2 = pseudo2 - Math.floor(pseudo2);

    const w = Math.round(28 + frac * 38);
    const h = Math.round(minH + frac2 * (maxH - minH));
    list.push({
      x: cursor,
      w,
      h,
      spireH: frac > 0.72 ? Math.round(14 + frac2 * 26) : 0,
      slanted: frac2 > 0.78,
      beacon: frac > 0.65,
      litSeed: (i * 5 + seedOffset) % 7
    });
    cursor += w - Math.round(4 + frac * 6);
  }
  return list;
}

export class BackgroundRenderer {
  private skyGraphics: Phaser.GameObjects.Graphics;
  private starGraphics: Phaser.GameObjects.Graphics;
  private cityGraphics: Phaser.GameObjects.Graphics;
  private clouds: CloudInstance[] = [];
  private stars: Star[] = [];
  private farSkyline: SkylineBuilding[];
  private midSkyline: SkylineBuilding[];
  private nearSkyline: SkylineBuilding[];

  constructor(scene: Phaser.Scene) {
    this.skyGraphics = scene.add.graphics().setScrollFactor(0).setDepth(-50);
    this.starGraphics = scene.add.graphics().setScrollFactor(0).setDepth(-48);
    this.cityGraphics = scene.add.graphics().setScrollFactor(0).setDepth(-36);

    this.farSkyline = generateSkylineLayer(18, 130, 270, 1);
    this.midSkyline = generateSkylineLayer(16, 95, 225, 17);
    this.nearSkyline = generateSkylineLayer(15, 55, 145, 39);

    // Seed stars deterministically
    const starPalette = [0xffffff, 0xd8ecff, 0xffe8c2, 0xbcd8ff];
    for (let i = 0; i < 95; i++) {
      const f1 = Math.abs(Math.sin((i + 1) * 91.7) * 4321.1) % 1;
      const f2 = Math.abs(Math.sin((i + 3) * 47.3) * 8192.4) % 1;
      const f3 = Math.abs(Math.sin((i + 7) * 19.1) * 1723.7) % 1;
      this.stars.push({
        x: f1 * GAME_WIDTH,
        y: f2 * (GAME_HEIGHT * 0.92),
        r: f3 > 0.85 ? 1.8 : f3 > 0.45 ? 1.2 : 0.8,
        phase: f1 * Math.PI * 2,
        speed: 1.2 + f2 * 2.4,
        color: starPalette[i % starPalette.length]
      });
    }

    // Create drifting parallax clouds (visible in urban & cloud strata)
    for (let i = 0; i < 9; i++) {
      const variant = i % 2;
      const baseX = (i * 86) % (GAME_WIDTH + 160) - 80;
      const baseY = 120 + i * 74;
      const sprite = scene.add
        .image(baseX, baseY, `cloud-${variant}`)
        .setScrollFactor(0)
        .setDepth(-42)
        .setScale(0.62 + (i % 3) * 0.28)
        .setAlpha(0.75);

      this.clouds.push({
        sprite,
        baseX,
        baseY,
        speed: 7 + (i % 4) * 3.5,
        parallaxY: 0.22 + (i % 3) * 0.08,
        parallaxX: 0.14 + (i % 3) * 0.06
      });
    }
  }

  private sampleSkyStop(altitude: number): {
    topColor: number;
    midColor: number;
    bottomColor: number;
    horizonGlow: number;
    starAlpha: number;
    sunAlpha: number;
    cityFogAlpha: number;
  } {
    const stops = SKY_ALTITUDE_STOPS;
    let a: SkyAltitudeStop = stops[0];
    let b: SkyAltitudeStop = stops[stops.length - 1];

    if (altitude <= stops[0].altitude) {
      b = stops[0];
    } else if (altitude >= stops[stops.length - 1].altitude) {
      a = stops[stops.length - 1];
    } else {
      for (let i = 0; i < stops.length - 1; i++) {
        if (altitude >= stops[i].altitude && altitude <= stops[i + 1].altitude) {
          a = stops[i];
          b = stops[i + 1];
          break;
        }
      }
    }

    const span = Math.max(1, b.altitude - a.altitude);
    const t = a === b ? 0 : Math.max(0, Math.min(1, (altitude - a.altitude) / span));

    return {
      topColor: lerpColorInt(a.topColor, b.topColor, t),
      midColor: lerpColorInt(a.midColor, b.midColor, t),
      bottomColor: lerpColorInt(a.bottomColor, b.bottomColor, t),
      horizonGlow: lerpColorInt(a.horizonGlow, b.horizonGlow, t),
      starAlpha: lerpNum(a.starAlpha, b.starAlpha, t),
      sunAlpha: lerpNum(a.sunAlpha, b.sunAlpha, t),
      cityFogAlpha: lerpNum(a.cityFogAlpha, b.cityFogAlpha, t)
    };
  }

  public update(altitude: number, cameraScrollX: number, timeMs: number): void {
    const sky = this.sampleSkyStop(altitude);
    const timeSec = timeMs * 0.001;

    // 1. Vertical gradient sky bands
    this.skyGraphics.clear();
    const halfH = GAME_HEIGHT * 0.52;
    this.skyGraphics.fillGradientStyle(sky.topColor, sky.topColor, sky.midColor, sky.midColor, 1);
    this.skyGraphics.fillRect(0, 0, GAME_WIDTH, halfH + 2);

    this.skyGraphics.fillGradientStyle(
      sky.midColor,
      sky.midColor,
      sky.bottomColor,
      sky.bottomColor,
      1
    );
    this.skyGraphics.fillRect(0, halfH, GAME_WIDTH, GAME_HEIGHT - halfH);

    // Subtle atmospheric sun bloom in upper-right
    if (sky.sunAlpha > 0.02) {
      const sunX = GAME_WIDTH * 0.82 - cameraScrollX * 0.04;
      const sunY = 128 + Math.min(90, altitude * 0.03);
      this.skyGraphics.fillStyle(0xfff4d6, 0.12 * sky.sunAlpha);
      this.skyGraphics.fillCircle(sunX, sunY, 96);
      this.skyGraphics.fillStyle(0xfff9e8, 0.24 * sky.sunAlpha);
      this.skyGraphics.fillCircle(sunX, sunY, 44);
      this.skyGraphics.fillStyle(0xffffff, 0.55 * sky.sunAlpha);
      this.skyGraphics.fillCircle(sunX, sunY, 18);
    }

    // 2. Twinkling stars in high stratosphere / outer space
    this.starGraphics.clear();
    if (sky.starAlpha > 0.02) {
      for (const star of this.stars) {
        const twinkle = 0.55 + 0.45 * Math.sin(timeSec * star.speed + star.phase);
        const alpha = sky.starAlpha * twinkle;
        if (alpha > 0.03) {
          this.starGraphics.fillStyle(star.color, alpha);
          this.starGraphics.fillCircle(star.x, star.y, star.r);
        }
      }
    }

    // 3. Multi-depth clouds (fade out cleanly above stratosphere)
    const cloudBandVisibility =
      altitude < 1800 ? 1 : Math.max(0, 1 - (altitude - 1800) / 700);
    for (let i = 0; i < this.clouds.length; i++) {
      const c = this.clouds[i];
      const wrappedX =
        (((c.baseX + timeSec * c.speed - cameraScrollX * c.parallaxX + 160) % (GAME_WIDTH + 320)) +
          (GAME_WIDTH + 320)) %
          (GAME_WIDTH + 320) -
        160;
      const screenY = c.baseY + altitude * c.parallaxY;
      // Wrap vertically in the lower atmosphere so cloud layer stays lush while climbing
      const cyclicY = altitude > 250 && altitude < 1600
        ? (((screenY + 100) % (GAME_HEIGHT + 220)) - 110)
        : screenY;

      c.sprite.setPosition(wrappedX, cyclicY);
      const baseAlpha = i % 2 === 0 ? 0.68 : 0.5;
      c.sprite.setAlpha(baseAlpha * cloudBandVisibility);
    }

    // 4. Multi-layer modern metropolitan skyline silhouette
    this.cityGraphics.clear();
    const farShiftY = altitude * 0.16;
    const midShiftY = altitude * 0.32;
    const nearShiftY = altitude * 0.52;

    if (farShiftY < GAME_HEIGHT + 300) {
      this.drawSkylineLayer(
        this.farSkyline,
        GAME_HEIGHT - 18 + farShiftY,
        -cameraScrollX * 0.16,
        0x365b80,
        0.55,
        false,
        timeSec
      );
      // Atmospheric depth haze between far & mid skyline
      if (sky.cityFogAlpha > 0.01) {
        this.cityGraphics.fillStyle(sky.horizonGlow, sky.cityFogAlpha);
        this.cityGraphics.fillRect(0, GAME_HEIGHT - 220 + farShiftY, GAME_WIDTH, 240);
      }
    }

    if (midShiftY < GAME_HEIGHT + 260) {
      this.drawSkylineLayer(
        this.midSkyline,
        GAME_HEIGHT + midShiftY,
        -cameraScrollX * 0.32,
        0x1d344d,
        0.82,
        true,
        timeSec
      );
    }

    if (nearShiftY < GAME_HEIGHT + 200) {
      this.drawSkylineLayer(
        this.nearSkyline,
        GAME_HEIGHT + 16 + nearShiftY,
        -cameraScrollX * 0.52,
        0x0f1c2e,
        0.96,
        false,
        timeSec
      );
    }
  }

  private drawSkylineLayer(
    buildings: SkylineBuilding[],
    baselineY: number,
    offsetX: number,
    fillColor: number,
    alpha: number,
    withDetails: boolean,
    timeSec: number
  ): void {
    const g = this.cityGraphics;
    const beaconPulse = 0.35 + 0.65 * Math.max(0, Math.sin(timeSec * 3.1));

    for (const b of buildings) {
      const bx = b.x + offsetX;
      const by = baselineY - b.h;
      if (bx + b.w < -20 || bx > GAME_WIDTH + 20) continue;

      g.fillStyle(fillColor, alpha);
      if (b.slanted) {
        g.beginPath();
        g.moveTo(bx, baselineY + 40);
        g.lineTo(bx, by + 12);
        g.lineTo(bx + b.w, by);
        g.lineTo(bx + b.w, baselineY + 40);
        g.closePath();
        g.fillPath();
      } else {
        g.fillRect(bx, by, b.w, b.h + 40);
      }

      if (b.spireH > 0) {
        const sx = bx + b.w * 0.5;
        g.fillStyle(fillColor, alpha);
        g.fillRect(sx - 1.5, by - b.spireH, 3, b.spireH);
        if (withDetails && b.beacon) {
          g.fillStyle(0xff4d4d, 0.85 * beaconPulse);
          g.fillCircle(sx, by - b.spireH, 2.2);
        }
      }

      // Subtle lit window dots on mid-layer skyscrapers
      if (withDetails) {
        g.fillStyle(0xffe1a6, 0.24);
        const cols = Math.max(2, Math.floor((b.w - 8) / 8));
        const rows = Math.max(3, Math.floor((b.h - 24) / 14));
        for (let r = 0; r < rows; r++) {
          for (let c = 0; c < cols; c++) {
            if ((r * 3 + c * 7 + b.litSeed) % 5 === 0) {
              g.fillRect(bx + 5 + c * 8, by + 16 + r * 14, 3.5, 5);
            }
          }
        }
      }
    }
  }
}
