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

function generateSkylineLayer(
  count: number,
  minH: number,
  maxH: number,
  seedOffset: number
): SkylineBuilding[] {
  const list: SkylineBuilding[] = [];
  let cursor = -220;
  for (let i = 0; i < count; i++) {
    const pseudo = Math.sin((i + 1 + seedOffset) * 12.9898) * 43758.5453;
    const frac = pseudo - Math.floor(pseudo);
    const pseudo2 = Math.sin((i + 7 + seedOffset) * 78.233) * 19341.123;
    const frac2 = pseudo2 - Math.floor(pseudo2);

    const w = Math.round(56 + frac * 76);
    const h = Math.round(minH + frac2 * (maxH - minH));
    list.push({
      x: cursor,
      w,
      h,
      spireH: frac > 0.72 ? Math.round(28 + frac2 * 52) : 0,
      slanted: frac2 > 0.78,
      beacon: frac > 0.65,
      litSeed: (i * 5 + seedOffset) % 7
    });
    cursor += w - Math.round(8 + frac * 12);
  }
  return list;
}

export class BackgroundRenderer {
  private scene: Phaser.Scene;
  private rootContainer: Phaser.GameObjects.Container;
  private skyGraphics: Phaser.GameObjects.Graphics;
  private starGraphics: Phaser.GameObjects.Graphics;
  private ambientGraphics: Phaser.GameObjects.Graphics;
  private cityGraphics: Phaser.GameObjects.Graphics;
  private clouds: CloudInstance[] = [];
  private stars: Star[] = [];
  private farSkyline: SkylineBuilding[];
  private midSkyline: SkylineBuilding[];
  private nearSkyline: SkylineBuilding[];

  constructor(scene: Phaser.Scene) {
    this.scene = scene;
    const cam = scene.cameras.main;
    this.rootContainer = scene.add
      .container(cam.width / 2, cam.height / 2)
      .setScrollFactor(0)
      .setDepth(-50);

    const ox = -GAME_WIDTH / 2;
    const oy = -GAME_HEIGHT / 2;

    this.skyGraphics = scene.add.graphics().setPosition(ox, oy);
    this.starGraphics = scene.add.graphics().setPosition(ox, oy);
    this.ambientGraphics = scene.add.graphics().setPosition(ox, oy);
    this.cityGraphics = scene.add.graphics().setPosition(ox, oy);

    this.rootContainer.add([this.skyGraphics, this.starGraphics]);

    this.farSkyline = generateSkylineLayer(18, 260, 540, 1);
    this.midSkyline = generateSkylineLayer(16, 190, 450, 17);
    this.nearSkyline = generateSkylineLayer(15, 110, 290, 39);

    // Seed stars deterministically
    const starPalette = [0xffffff, 0xd8ecff, 0xffe8c2, 0xbcd8ff];
    for (let i = 0; i < 110; i++) {
      const f1 = Math.abs(Math.sin((i + 1) * 91.7) * 4321.1) % 1;
      const f2 = Math.abs(Math.sin((i + 3) * 47.3) * 8192.4) % 1;
      const f3 = Math.abs(Math.sin((i + 7) * 19.1) * 1723.7) % 1;
      this.stars.push({
        x: f1 * GAME_WIDTH,
        y: f2 * (GAME_HEIGHT * 0.92),
        r: f3 > 0.85 ? 3.4 : f3 > 0.45 ? 2.2 : 1.5,
        phase: f1 * Math.PI * 2,
        speed: 1.2 + f2 * 2.4,
        color: starPalette[i % starPalette.length]
      });
    }

    // Create drifting layered parallax clouds
    for (let i = 0; i < 8; i++) {
      const variant = i % 2;
      const baseX = ((i * 190) % (GAME_WIDTH + 340)) - 170;
      const baseY = 230 + i * 145;
      const sprite = scene.add
        .image(baseX + ox, baseY + oy, `cloud-${variant}`)
        .setScale(0.62 + (i % 3) * 0.22)
        .setAlpha(0.92);
      this.rootContainer.add(sprite);

      this.clouds.push({
        sprite,
        baseX,
        baseY,
        speed: 14 + (i % 4) * 7,
        parallaxY: 0.22 + (i % 3) * 0.08,
        parallaxX: 0.14 + (i % 3) * 0.06
      });
    }

    this.rootContainer.add([this.ambientGraphics, this.cityGraphics]);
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

  public update(altitude: number, cameraScrollX: number, timeMs: number, relativeZoom = 1): void {
    const cam = this.scene.cameras.main;
    this.rootContainer.setPosition(cam.width / 2, cam.height / 2);
    this.rootContainer.setScale(1 / Math.max(0.15, relativeZoom));
    const sky = this.sampleSkyStop(altitude);
    const timeSec = timeMs * 0.001;

    // 1. Vertical gradient sky bands
    this.skyGraphics.clear();
    const halfH = GAME_HEIGHT * 0.52;
    this.skyGraphics.fillGradientStyle(sky.topColor, sky.topColor, sky.midColor, sky.midColor, 1);
    this.skyGraphics.fillRect(0, 0, GAME_WIDTH, halfH + 4);

    this.skyGraphics.fillGradientStyle(
      sky.midColor,
      sky.midColor,
      sky.bottomColor,
      sky.bottomColor,
      1
    );
    this.skyGraphics.fillRect(0, halfH, GAME_WIDTH, GAME_HEIGHT - halfH);

    // Soft upper-right atmospheric sun bloom (smooth feathered bands)
    if (sky.sunAlpha > 0.02) {
      const sunX = GAME_WIDTH * 0.83 - cameraScrollX * 0.04;
      const sunY = 236 + Math.min(180, altitude * 0.03);
      for (let step = 6; step >= 1; step--) {
        const radius = 32 + step * 28;
        const alpha = (0.042 * (7 - step)) * 0.55 * sky.sunAlpha;
        this.skyGraphics.fillStyle(0xfff4d6, alpha);
        this.skyGraphics.fillCircle(sunX, sunY, radius);
      }
      this.skyGraphics.fillStyle(0xfffdf2, 0.55 * sky.sunAlpha);
      this.skyGraphics.fillCircle(sunX, sunY, 24);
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

    // 3. Multi-depth layered clouds (fade out cleanly above stratosphere)
    const cloudBandVisibility =
      altitude < 3600 ? 1 : Math.max(0, 1 - (altitude - 3600) / 1400);
    for (let i = 0; i < this.clouds.length; i++) {
      const c = this.clouds[i];
      const wrappedX =
        (((c.baseX + timeSec * c.speed - cameraScrollX * c.parallaxX + 340) % (GAME_WIDTH + 680)) +
          (GAME_WIDTH + 680)) %
          (GAME_WIDTH + 680) -
        340;
      const screenY = c.baseY + altitude * c.parallaxY;
      const cyclicY =
        altitude > 500 && altitude < 3200
          ? (((screenY + 200) % (GAME_HEIGHT + 440)) - 220)
          : screenY;

      c.sprite.setPosition(wrappedX - GAME_WIDTH / 2, cyclicY - GAME_HEIGHT / 2);
      const baseAlpha = i % 2 === 0 ? 0.92 : 0.78;
      c.sprite.setAlpha(baseAlpha * cloudBandVisibility);
    }

    // 3.5 Subtle ambient details by altitude zone (birds -> distant jet -> shooting stars)
    this.drawAmbientDetails(altitude, cameraScrollX, timeSec, sky.starAlpha);

    // 4. Multi-layer modern metropolitan skyline silhouette
    this.cityGraphics.clear();
    const farShiftY = altitude * 0.16;
    const midShiftY = altitude * 0.32;
    const nearShiftY = altitude * 0.52;

    if (farShiftY < GAME_HEIGHT + 600) {
      this.drawSkylineLayer(
        this.farSkyline,
        GAME_HEIGHT - 36 + farShiftY,
        -cameraScrollX * 0.16,
        0x365b80,
        0.58,
        false,
        timeSec
      );
      if (sky.cityFogAlpha > 0.01) {
        this.cityGraphics.fillStyle(sky.horizonGlow, sky.cityFogAlpha);
        this.cityGraphics.fillRect(0, GAME_HEIGHT - 440 + farShiftY, GAME_WIDTH, 480);
      }
    }

    if (midShiftY < GAME_HEIGHT + 520) {
      this.drawSkylineLayer(
        this.midSkyline,
        GAME_HEIGHT + midShiftY,
        -cameraScrollX * 0.32,
        0x1d344d,
        0.84,
        true,
        timeSec
      );
    }

    if (nearShiftY < GAME_HEIGHT + 400) {
      this.drawSkylineLayer(
        this.nearSkyline,
        GAME_HEIGHT + 32 + nearShiftY,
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
      if (bx + b.w < -40 || bx > GAME_WIDTH + 40) continue;

      g.fillStyle(fillColor, alpha);
      if (b.slanted) {
        g.beginPath();
        g.moveTo(bx, baselineY + 80);
        g.lineTo(bx, by + 24);
        g.lineTo(bx + b.w, by);
        g.lineTo(bx + b.w, baselineY + 80);
        g.closePath();
        g.fillPath();
      } else {
        g.fillRect(bx, by, b.w, b.h + 80);
      }

      if (b.spireH > 0) {
        const sx = bx + b.w * 0.5;
        g.fillStyle(fillColor, alpha);
        g.fillRect(sx - 2.5, by - b.spireH, 5, b.spireH);
        if (withDetails && b.beacon) {
          g.fillStyle(0xff4d4d, 0.85 * beaconPulse);
          g.fillCircle(sx, by - b.spireH, 4.2);
        }
      }

      if (withDetails) {
        g.fillStyle(0xffe1a6, 0.25);
        const cols = Math.max(2, Math.floor((b.w - 16) / 16));
        const rows = Math.max(3, Math.floor((b.h - 48) / 28));
        for (let r = 0; r < rows; r++) {
          for (let c = 0; c < cols; c++) {
            if ((r * 3 + c * 7 + b.litSeed) % 5 === 0) {
              g.fillRect(bx + 10 + c * 16, by + 32 + r * 28, 7, 10);
            }
          }
        }
      }
    }
  }

  private drawAmbientDetails(
    altitude: number,
    cameraScrollX: number,
    timeSec: number,
    starAlpha: number
  ): void {
    const g = this.ambientGraphics;
    g.clear();

    // Low altitude: minimalist distant birds gliding slowly across the city
    if (altitude < 1600) {
      const birdFade = altitude < 1000 ? 1 : 1 - (altitude - 1000) / 600;
      const cycle = timeSec % 16;
      if (cycle < 12) {
        const progress = cycle / 12;
        const baseX = -80 + progress * (GAME_WIDTH + 180) - cameraScrollX * 0.08;
        const baseY = 580 + Math.sin(timeSec * 0.7) * 26 + altitude * 0.14;
        const offsets = [
          { dx: 0, dy: 0, phase: 0 },
          { dx: -26, dy: 16, phase: 1.2 },
          { dx: -32, dy: -14, phase: 2.3 }
        ];
        g.lineStyle(2.5, 0x1e354d, 0.45 * birdFade);
        for (const o of offsets) {
          const bx = baseX + o.dx;
          const by = baseY + o.dy;
          const flap = Math.sin(timeSec * 7 + o.phase) * 5;
          g.beginPath();
          g.moveTo(bx - 10, by - 3 + flap);
          g.lineTo(bx, by);
          g.lineTo(bx + 10, by - 3 + flap);
          g.strokePath();
        }
      }
    }

    // Mid altitude: tiny distant passenger jet with fading white contrail
    if (altitude >= 1100 && altitude <= 4400) {
      const jetCycle = (timeSec + 4) % 20;
      if (jetCycle < 14) {
        const p = jetCycle / 14;
        const jx = GAME_WIDTH + 100 - p * (GAME_WIDTH + 240);
        const jy = 380 + p * 65;
        // Contrail
        g.lineStyle(3, 0xffffff, 0.28);
        g.lineBetween(jx + 16, jy - 4, jx + 170, jy - 46);
        g.lineStyle(1.5, 0xffffff, 0.15);
        g.lineBetween(jx + 170, jy - 46, jx + 280, jy - 76);
        // Jet silhouette
        g.fillStyle(0xd8e8f8, 0.72);
        g.fillEllipse(jx, jy, 18, 5);
        g.fillTriangle(jx - 2, jy, jx + 6, jy - 10, jx + 8, jy);
      }
    }

    // High altitude / outer space: periodic shooting stars
    if (altitude > 3200 && starAlpha > 0.25) {
      const meteorWindow = timeSec % 4.5;
      if (meteorWindow < 0.75) {
        const idx = Math.floor(timeSec / 4.5);
        const seedX = ((idx * 173) % 520) + 220;
        const seedY = ((idx * 97) % 480) + 140;
        const t = meteorWindow / 0.75;
        const alpha = Math.sin(t * Math.PI) * Math.min(1, starAlpha);
        const hx = seedX - t * 280;
        const hy = seedY + t * 190;
        const tx = hx + 95;
        const ty = hy - 64;

        g.lineStyle(3, 0xffffff, alpha * 0.85);
        g.lineBetween(hx, hy, (hx + tx) * 0.5, (hy + ty) * 0.5);
        g.lineStyle(1.5, 0xbbe2ff, alpha * 0.4);
        g.lineBetween((hx + tx) * 0.5, (hy + ty) * 0.5, tx, ty);
        g.fillStyle(0xffffff, alpha);
        g.fillCircle(hx, hy, 3.2);
      }
    }
  }
}
