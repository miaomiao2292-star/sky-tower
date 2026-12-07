import Phaser from 'phaser';
import { soundEngine } from '../audio/soundEngine.ts';
import {
  BASE_X,
  BLOCK_HEIGHT,
  BLOCK_WIDTH,
  GAME_HEIGHT,
  GAME_WIDTH,
  GROUND_Y,
  LOBBY_HEIGHT,
  LOBBY_WIDTH,
  PLINTH_HEIGHT
} from '../config/constants.ts';
import {
  createSimState,
  getBlockWorldRotation,
  getBlockWorldX,
  getCraneGeometry,
  releaseBlock,
  SimEvent,
  stepSim,
  TowerSimState
} from '../rules/towerSim.ts';
import { readBestRecord, writeBestRecord } from '../utils/storage.ts';
import { BackgroundRenderer } from '../visuals/backgroundRenderer.ts';
import { ParachuteManager } from '../visuals/parachuteResidents.ts';

interface TumblingVisual {
  sprite: Phaser.GameObjects.Image;
}

export default class PlayScene extends Phaser.Scene {
  private sim!: TowerSimState;
  private bg!: BackgroundRenderer;
  private parachutes!: ParachuteManager;

  private blockSprites: Phaser.GameObjects.Image[] = [];
  private carriedSprite!: Phaser.GameObjects.Image;
  private fallingSprite: Phaser.GameObjects.Image | null = null;
  private tumblingSprites: TumblingVisual[] = [];

  private craneGraphics!: Phaser.GameObjects.Graphics;
  private hookSprite!: Phaser.GameObjects.Image;
  private windTrailGraphics!: Phaser.GameObjects.Graphics;
  private goldFlashGraphics!: Phaser.GameObjects.Graphics;

  private goldEmitter!: Phaser.GameObjects.Particles.ParticleEmitter;
  private dustEmitter!: Phaser.GameObjects.Particles.ParticleEmitter;

  private trauma = 0;
  private shakeTime = 0;
  private slingRecoil = 0;

  constructor() {
    super('play');
  }

  public init(): void {
    this.sim = createSimState();
    this.blockSprites = [];
    this.fallingSprite = null;
    this.tumblingSprites = [];
    this.trauma = 0;
    this.shakeTime = 0;
    this.slingRecoil = 0;
  }

  public create(): void {
    this.bg = new BackgroundRenderer(this);
    this.parachutes = new ParachuteManager(this);

    // Urban plaza foundation at ground level
    const ground = this.add.graphics().setDepth(2);
    ground.fillStyle(0x25303f, 1);
    ground.fillRect(-400, GROUND_Y, GAME_WIDTH + 800, GAME_HEIGHT - GROUND_Y + 400);
    ground.fillStyle(0x6d7d90, 1);
    ground.fillRect(BASE_X - 270, GROUND_Y - PLINTH_HEIGHT, 540, PLINTH_HEIGHT);
    ground.fillStyle(0xc4d3e3, 0.55);
    ground.fillRect(BASE_X - 270, GROUND_Y - PLINTH_HEIGHT, 540, 6);
    ground.fillStyle(0x0e141f, 0.75);
    ground.fillRect(-400, GROUND_Y, GAME_WIDTH + 800, 10);

    // Ground lobby block (index 0)
    const lobbyData = this.sim.blocks[0];
    const lobbySprite = this.add
      .image(BASE_X, lobbyData.y, 'lobby-base')
      .setDisplaySize(LOBBY_WIDTH, LOBBY_HEIGHT)
      .setDepth(10);
    this.blockSprites.push(lobbySprite);

    // Wind trail & perfect gold rim glow layers
    this.windTrailGraphics = this.add.graphics().setDepth(18);
    this.goldFlashGraphics = this.add.graphics().setDepth(24);

    // Crane cables, hook, and carried floor block
    this.craneGraphics = this.add.graphics().setDepth(21);
    this.hookSprite = this.add
      .image(BASE_X, 280, 'crane-hook')
      .setDisplaySize(120, 96)
      .setDepth(22);

    this.carriedSprite = this.add
      .image(BASE_X, 420, `block-${this.sim.carriedThemeIndex}`)
      .setDisplaySize(BLOCK_WIDTH, BLOCK_HEIGHT)
      .setDepth(20);

    // Particle emitters (Phaser 3.60+ unified ParticleEmitter API, scaled for 900x1600)
    this.goldEmitter = this.add.particles(0, 0, 'particle-gold', {
      emitting: false,
      speed: { min: 140, max: 480 },
      angle: { min: 195, max: 345 },
      scale: { start: 1.0, end: 0 },
      alpha: { start: 1, end: 0 },
      gravityY: 520,
      lifespan: { min: 360, max: 620 },
      blendMode: 'ADD'
    });
    this.goldEmitter.setDepth(25);

    this.dustEmitter = this.add.particles(0, 0, 'particle-dust', {
      emitting: false,
      speed: { min: 70, max: 230 },
      angle: { min: 170, max: 370 },
      scale: { start: 0.65, end: 1.55 },
      alpha: { start: 0.68, end: 0 },
      gravityY: 80,
      lifespan: { min: 300, max: 520 }
    });
    this.dustEmitter.setDepth(23);

    // Launch or reset HUD scene on top
    if (!this.scene.isActive('hud')) {
      this.scene.launch('hud');
    }
    this.scene.bringToTop('hud');
    const hud = this.scene.get('hud');
    hud.events.emit('hud:reset', {
      floors: this.sim.floorsBuilt,
      population: this.sim.population,
      lives: this.sim.lives,
      combo: this.sim.combo
    });

    // Input handlers (pointer + keyboard Space) with strict HUD-bar & event-consumed guard
    const onPointerDown = (pointer: Phaser.Input.Pointer) => {
      soundEngine.unlock();
      if (pointer.y <= 156) return;
      const consumedAt = (this.registry.get('uiPointerConsumedAt') as number | undefined) ?? 0;
      if (performance.now() - consumedAt < 120) return;
      this.handleDropInput();
    };

    const onSpaceDown = () => {
      soundEngine.unlock();
      this.handleDropInput();
    };

    this.input.on('pointerdown', onPointerDown);
    this.input.keyboard?.on('keydown-SPACE', onSpaceDown);

    // Listen to HUD actions
    const onRestart = () => {
      this.scene.restart();
    };
    const onMenu = () => {
      this.scene.stop('hud');
      this.scene.start('menu');
    };
    hud.events.on('play:restart', onRestart);
    hud.events.on('play:menu', onMenu);

    this.events.once('shutdown', () => {
      this.input.off('pointerdown', onPointerDown);
      this.input.keyboard?.off('keydown-SPACE', onSpaceDown);
      hud.events.off('play:restart', onRestart);
      hud.events.off('play:menu', onMenu);
      this.parachutes.clear();
    });
  }

  private handleDropInput(): void {
    if (this.sim.phase !== 'swinging') return;
    const events = releaseBlock(this.sim);
    this.processSimEvents(events);
  }

  private addTrauma(amount: number): void {
    this.trauma = Math.min(1.0, this.trauma + amount);
  }

  private applyGroundedSquash(
    sprite: Phaser.GameObjects.Image,
    restY: number,
    scaleXMult: number,
    scaleYMult: number,
    duration: number
  ): void {
    const baseScaleX = sprite.scaleX;
    const baseScaleY = sprite.scaleY;
    sprite.setScale(baseScaleX * scaleXMult, baseScaleY * scaleYMult);

    this.tweens.add({
      targets: sprite,
      scaleX: baseScaleX,
      scaleY: baseScaleY,
      duration,
      ease: 'Back.easeOut',
      onUpdate: () => {
        // Keep bottom flush against the roof below while vertical scale springs back
        const compressRatio = 1 - sprite.scaleY / baseScaleY;
        sprite.y = restY + compressRatio * BLOCK_HEIGHT * 0.5;
      },
      onComplete: () => {
        sprite.y = restY;
      }
    });
  }

  private processSimEvents(events: SimEvent[]): void {
    const hud = this.scene.get('hud');

    for (const ev of events) {
      switch (ev.type) {
        case 'release': {
          soundEngine.playRelease();
          this.slingRecoil = 1.0;

          if (this.sim.falling) {
            this.carriedSprite.setVisible(false);
            this.fallingSprite = this.add
              .image(
                this.sim.falling.x,
                this.sim.falling.y,
                `block-${this.sim.falling.themeIndex}`
              )
              .setDisplaySize(BLOCK_WIDTH, BLOCK_HEIGHT)
              .setRotation(this.sim.falling.rotation)
              .setDepth(19);
          }
          break;
        }

        case 'land_perfect': {
          const sprite = this.fallingSprite
            ? this.fallingSprite
            : this.add.image(ev.x, ev.y, `block-${this.sim.blocks[ev.floorIndex].themeIndex}`);
          this.fallingSprite = null;

          sprite
            .setPosition(ev.x, ev.y)
            .setRotation(0)
            .setDisplaySize(BLOCK_WIDTH, BLOCK_HEIGHT)
            .setDepth(10 + ev.floorIndex);
          this.blockSprites.push(sprite);

          this.applyGroundedSquash(sprite, ev.y, 1.08, 0.9, 185);

          // Golden edge flash + seam sparks & dust puff
          this.spawnPerfectRimGlow(ev.x, ev.y);
          this.goldEmitter.explode(20, ev.x, ev.y + BLOCK_HEIGHT * 0.48);
          this.goldEmitter.explode(12, ev.x - BLOCK_WIDTH * 0.44, ev.y + BLOCK_HEIGHT * 0.48);
          this.goldEmitter.explode(12, ev.x + BLOCK_WIDTH * 0.44, ev.y + BLOCK_HEIGHT * 0.48);
          this.dustEmitter.explode(6, ev.x - BLOCK_WIDTH * 0.42, ev.y + BLOCK_HEIGHT * 0.48);
          this.dustEmitter.explode(6, ev.x + BLOCK_WIDTH * 0.42, ev.y + BLOCK_HEIGHT * 0.48);

          // Spawn celebratory VIP parachute residents
          this.parachutes.spawnForLanding(ev.floorIndex, ev.y, ev.residentsDelta, true, ev.combo);

          this.addTrauma(0.24 + Math.min(0.16, ev.combo * 0.02));
          soundEngine.playPerfectLand(ev.combo);

          hud.events.emit('hud:update', {
            floors: ev.floorsBuilt,
            population: ev.population,
            lives: this.sim.lives,
            combo: ev.combo
          });
          hud.events.emit('hud:feedback', {
            kind: 'perfect',
            combo: ev.combo,
            residentsDelta: ev.residentsDelta,
            screenX: ev.x - this.sim.cameraScrollX,
            screenY: ev.y - this.sim.cameraScrollY - 135
          });
          break;
        }

        case 'land_normal': {
          const sprite = this.fallingSprite
            ? this.fallingSprite
            : this.add.image(ev.x, ev.y, `block-${this.sim.blocks[ev.floorIndex].themeIndex}`);
          this.fallingSprite = null;

          sprite
            .setPosition(ev.x, ev.y)
            .setRotation(0)
            .setDisplaySize(BLOCK_WIDTH, BLOCK_HEIGHT)
            .setDepth(10 + ev.floorIndex);
          this.blockSprites.push(sprite);

          this.applyGroundedSquash(sprite, ev.y, 1.05, 0.92, 165);

          this.dustEmitter.explode(10, ev.x - BLOCK_WIDTH * 0.42, ev.y + BLOCK_HEIGHT * 0.48);
          this.dustEmitter.explode(10, ev.x + BLOCK_WIDTH * 0.42, ev.y + BLOCK_HEIGHT * 0.48);

          // Spawn commuter parachute residents into the newly built floor
          this.parachutes.spawnForLanding(ev.floorIndex, ev.y, ev.residentsDelta, false, 0);

          this.addTrauma(0.15);
          soundEngine.playNormalLand();

          hud.events.emit('hud:update', {
            floors: ev.floorsBuilt,
            population: ev.population,
            lives: this.sim.lives,
            combo: 0
          });
          hud.events.emit('hud:feedback', {
            kind: 'normal',
            combo: 0,
            residentsDelta: ev.residentsDelta
          });
          break;
        }

        case 'miss': {
          if (this.fallingSprite) {
            this.fallingSprite.setDepth(16);
            this.tumblingSprites.push({ sprite: this.fallingSprite });
            this.fallingSprite = null;
          }

          if (ev.grazed) {
            this.dustEmitter.explode(14, ev.x, ev.y + BLOCK_HEIGHT * 0.42);
          }

          this.addTrauma(0.38);
          soundEngine.playMissFall(ev.grazed);

          hud.events.emit('hud:update', {
            floors: this.sim.floorsBuilt,
            population: this.sim.population,
            lives: ev.livesRemaining,
            combo: 0
          });
          hud.events.emit('hud:feedback', {
            kind: 'miss',
            combo: 0,
            residentsDelta: 0,
            screenX: BASE_X,
            screenY: ev.y - this.sim.cameraScrollY - 120
          });
          break;
        }

        case 'next_ready': {
          this.carriedSprite
            .setTexture(`block-${this.sim.carriedThemeIndex}`)
            .setDisplaySize(BLOCK_WIDTH, BLOCK_HEIGHT)
            .setVisible(true)
            .setAlpha(0);
          this.tweens.add({
            targets: this.carriedSprite,
            alpha: 1,
            duration: 140,
            ease: 'Sine.easeOut'
          });
          break;
        }

        case 'gameover': {
          soundEngine.playGameOver();

          const prevBest = readBestRecord();
          const bestFloors = Math.max(prevBest.bestFloors, ev.floorsBuilt);
          const bestPopulation = Math.max(prevBest.bestPopulation, ev.population);
          const isNewBest =
            ev.floorsBuilt > prevBest.bestFloors || ev.population > prevBest.bestPopulation;

          if (isNewBest) {
            writeBestRecord({ bestFloors, bestPopulation });
          }

          hud.events.emit('hud:gameover', {
            floorsBuilt: ev.floorsBuilt,
            population: ev.population,
            maxCombo: ev.maxCombo,
            bestFloors,
            bestPopulation,
            isNewBest
          });
          break;
        }
      }
    }
  }

  private spawnPerfectRimGlow(x: number, y: number): void {
    const proxy = { alpha: 1, expand: 0 };
    const halfW = BLOCK_WIDTH / 2;
    const halfH = BLOCK_HEIGHT / 2;

    this.tweens.add({
      targets: proxy,
      alpha: 0,
      expand: 24,
      duration: 340,
      ease: 'Cubic.easeOut',
      onUpdate: () => {
        this.goldFlashGraphics.clear();
        this.goldFlashGraphics.lineStyle(6, 0xffe074, proxy.alpha);
        this.goldFlashGraphics.strokeRect(
          x - halfW - proxy.expand * 0.5,
          y - halfH - proxy.expand * 0.25,
          BLOCK_WIDTH + proxy.expand,
          BLOCK_HEIGHT + proxy.expand * 0.5
        );
        this.goldFlashGraphics.fillStyle(0xfff5c0, proxy.alpha * 0.24);
        this.goldFlashGraphics.fillRect(x - halfW, y - halfH, BLOCK_WIDTH, BLOCK_HEIGHT);
      },
      onComplete: () => {
        this.goldFlashGraphics.clear();
      }
    });
  }

  public update(time: number, delta: number): void {
    const dt = delta / 1000;
    const events = stepSim(this.sim, dt);
    if (events.length > 0) {
      this.processSimEvents(events);
    }

    // 1. Update live swayed tower block sprites
    for (let i = 0; i < this.blockSprites.length; i++) {
      const sprite = this.blockSprites[i];
      sprite.x = getBlockWorldX(this.sim, i);
      sprite.rotation = getBlockWorldRotation(this.sim, i);
    }

    // 2. Update falling block & vertical speed wind trail
    this.windTrailGraphics.clear();
    if (this.sim.falling && this.fallingSprite) {
      const f = this.sim.falling;
      this.fallingSprite.setPosition(f.x, f.y).setRotation(f.rotation);

      const speedRatio = Math.min(1, Math.max(0, (f.vy - 240) / 1800));
      if (speedRatio > 0.05) {
        const streakLen = 56 + speedRatio * 148;
        const leftX = f.x - BLOCK_WIDTH * 0.44;
        const rightX = f.x + BLOCK_WIDTH * 0.44;
        const topY = f.y - BLOCK_HEIGHT * 0.45;
        this.windTrailGraphics.lineStyle(4, 0xe8f4ff, 0.28 * speedRatio);
        this.windTrailGraphics.lineBetween(leftX, topY, leftX, topY - streakLen);
        this.windTrailGraphics.lineBetween(rightX, topY, rightX, topY - streakLen);
        this.windTrailGraphics.lineStyle(3, 0xffffff, 0.16 * speedRatio);
        this.windTrailGraphics.lineBetween(f.x, topY - 20, f.x, topY - streakLen * 0.72);
      }
    }

    // 3. Update tumbling blocks
    for (let i = this.tumblingSprites.length - 1; i >= 0; i--) {
      const simT = this.sim.tumbling[i];
      const visT = this.tumblingSprites[i];
      if (!simT) {
        visT.sprite.destroy();
        this.tumblingSprites.splice(i, 1);
      } else {
        visT.sprite.setPosition(simT.x, simT.y).setRotation(simT.rotation);
      }
    }

    // 4. Update floating parachute residents
    this.parachutes.update(Math.min(dt, 0.05), this.sim);

    // 5. Update crane cables, hook, and carried block
    this.slingRecoil = Math.max(0, this.slingRecoil - dt * 4.5);
    const crane = getCraneGeometry(this.sim);
    const hookRecoilY = -this.slingRecoil * 16;
    const hookY = crane.hookY + hookRecoilY;

    this.hookSprite.setPosition(crane.hookX, hookY).setRotation(-crane.theta * 0.28);

    this.craneGraphics.clear();
    // Main braided steel hoisting cable
    this.craneGraphics.lineStyle(7, 0x1a212b, 0.95);
    this.craneGraphics.lineBetween(crane.pivotX, crane.pivotY, crane.hookX, hookY - 28);
    this.craneGraphics.lineStyle(3, 0x9eb0c4, 0.85);
    this.craneGraphics.lineBetween(crane.pivotX - 1, crane.pivotY, crane.hookX - 1, hookY - 28);

    if (this.sim.phase === 'swinging') {
      this.carriedSprite
        .setPosition(crane.blockX, crane.blockY)
        .setRotation(crane.theta * 0.12);

      const slingTopY = hookY + 36;
      const attachY = crane.blockY - BLOCK_HEIGHT / 2 + 4;
      const attachLeftX = crane.blockX - BLOCK_WIDTH * 0.36;
      const attachRightX = crane.blockX + BLOCK_WIDTH * 0.36;

      this.craneGraphics.lineStyle(5, 0x202833, 0.92);
      this.craneGraphics.lineBetween(crane.hookX, slingTopY, attachLeftX, attachY);
      this.craneGraphics.lineBetween(crane.hookX, slingTopY, attachRightX, attachY);

      this.craneGraphics.lineStyle(2, 0xb8c8da, 0.78);
      this.craneGraphics.lineBetween(crane.hookX, slingTopY, attachLeftX, attachY);
      this.craneGraphics.lineBetween(crane.hookX, slingTopY, attachRightX, attachY);
    } else if (this.sim.phase === 'reloading' || this.sim.phase === 'falling') {
      const slingTopY = hookY + 36;
      const swayTail = -crane.theta * 28;
      this.craneGraphics.lineStyle(4, 0x27313d, 0.8);
      this.craneGraphics.lineBetween(crane.hookX, slingTopY, crane.hookX - 20 + swayTail, slingTopY + 40);
      this.craneGraphics.lineBetween(crane.hookX, slingTopY, crane.hookX + 20 + swayTail, slingTopY + 40);
    }

    // 6. Real-time trauma camera shake layered purely on camera scroll
    let shakeX = 0;
    let shakeY = 0;
    if (this.trauma > 0) {
      this.trauma = Math.max(0, this.trauma - 1.65 * dt);
      const shake = this.trauma * this.trauma;
      this.shakeTime += dt * 36;
      shakeX = 20 * shake * Math.sin(this.shakeTime * 1.7);
      shakeY = 14 * shake * Math.sin(this.shakeTime * 2.3);
    }

    this.cameras.main.scrollX = this.sim.cameraScrollX + shakeX;
    this.cameras.main.scrollY = this.sim.cameraScrollY + shakeY;

    // 7. Parallax atmospheric background driven by climbed altitude
    const altitude = Math.max(0, -this.sim.cameraScrollY);
    this.bg.update(altitude, this.sim.cameraScrollX, time);
  }
}
