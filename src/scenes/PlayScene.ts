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
import { BackgroundRenderer } from '../visuals/backgroundRenderer.ts';
import { readBestRecord, writeBestRecord } from '../utils/storage.ts';

interface TumblingVisual {
  sprite: Phaser.GameObjects.Image;
}

export default class PlayScene extends Phaser.Scene {
  private sim!: TowerSimState;
  private bg!: BackgroundRenderer;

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

    // Urban plaza foundation at ground level
    const ground = this.add.graphics().setDepth(2);
    ground.fillStyle(0x25303f, 1);
    ground.fillRect(-200, GROUND_Y, GAME_WIDTH + 400, GAME_HEIGHT - GROUND_Y + 200);
    ground.fillStyle(0x6d7d90, 1);
    ground.fillRect(BASE_X - 135, GROUND_Y - PLINTH_HEIGHT, 270, PLINTH_HEIGHT);
    ground.fillStyle(0xc4d3e3, 0.55);
    ground.fillRect(BASE_X - 135, GROUND_Y - PLINTH_HEIGHT, 270, 3);
    ground.fillStyle(0x0e141f, 0.75);
    ground.fillRect(-200, GROUND_Y, GAME_WIDTH + 400, 5);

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
      .image(BASE_X, 140, 'crane-hook')
      .setDisplaySize(60, 48)
      .setDepth(22);

    this.carriedSprite = this.add
      .image(BASE_X, 210, `block-${this.sim.carriedThemeIndex}`)
      .setDisplaySize(BLOCK_WIDTH, BLOCK_HEIGHT)
      .setDepth(20);

    // Particle emitters (Phaser 3.60+ unified ParticleEmitter API)
    this.goldEmitter = this.add.particles(0, 0, 'particle-gold', {
      emitting: false,
      speed: { min: 70, max: 240 },
      angle: { min: 195, max: 345 },
      scale: { start: 0.95, end: 0 },
      alpha: { start: 1, end: 0 },
      gravityY: 260,
      lifespan: { min: 360, max: 620 },
      blendMode: 'ADD'
    });
    this.goldEmitter.setDepth(25);

    this.dustEmitter = this.add.particles(0, 0, 'particle-dust', {
      emitting: false,
      speed: { min: 35, max: 115 },
      angle: { min: 170, max: 370 },
      scale: { start: 0.55, end: 1.3 },
      alpha: { start: 0.65, end: 0 },
      gravityY: 40,
      lifespan: { min: 300, max: 500 }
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

    // Input handlers (pointer + keyboard Space)
    const onPointerDown = (pointer: Phaser.Input.Pointer) => {
      soundEngine.unlock();
      // Ignore top HUD bar taps (e.g. Mute toggle button)
      if (pointer.y <= 78) return;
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

          // Squash & stretch impact juice (keep base display scale cleanly restored)
          const baseScaleX = sprite.scaleX;
          const baseScaleY = sprite.scaleY;
          sprite.setScale(baseScaleX * 1.09, baseScaleY * 0.89);
          this.tweens.add({
            targets: sprite,
            scaleX: baseScaleX,
            scaleY: baseScaleY,
            duration: 210,
            ease: 'Back.easeOut'
          });

          // Golden edge flash + sparks
          this.spawnPerfectRimGlow(ev.x, ev.y);
          this.goldEmitter.explode(18, ev.x, ev.y + BLOCK_HEIGHT * 0.45);
          this.goldEmitter.explode(10, ev.x - BLOCK_WIDTH * 0.4, ev.y + BLOCK_HEIGHT * 0.45);
          this.goldEmitter.explode(10, ev.x + BLOCK_WIDTH * 0.4, ev.y + BLOCK_HEIGHT * 0.45);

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
            residentsDelta: ev.residentsDelta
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

          const baseScaleX = sprite.scaleX;
          const baseScaleY = sprite.scaleY;
          sprite.setScale(baseScaleX * 1.045, baseScaleY * 0.94);
          this.tweens.add({
            targets: sprite,
            scaleX: baseScaleX,
            scaleY: baseScaleY,
            duration: 180,
            ease: 'Cubic.easeOut'
          });

          this.dustEmitter.explode(8, ev.x - BLOCK_WIDTH * 0.3, ev.y + BLOCK_HEIGHT * 0.45);
          this.dustEmitter.explode(8, ev.x + BLOCK_WIDTH * 0.3, ev.y + BLOCK_HEIGHT * 0.45);

          this.addTrauma(0.14);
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
            this.dustEmitter.explode(10, ev.x, ev.y + BLOCK_HEIGHT * 0.4);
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
            residentsDelta: 0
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
      expand: 12,
      duration: 340,
      ease: 'Cubic.easeOut',
      onUpdate: () => {
        this.goldFlashGraphics.clear();
        this.goldFlashGraphics.lineStyle(3.5, 0xffe074, proxy.alpha);
        this.goldFlashGraphics.strokeRect(
          x - halfW - proxy.expand * 0.5,
          y - halfH - proxy.expand * 0.25,
          BLOCK_WIDTH + proxy.expand,
          BLOCK_HEIGHT + proxy.expand * 0.5
        );
        this.goldFlashGraphics.fillStyle(0xfff5c0, proxy.alpha * 0.26);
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

      const speedRatio = Math.min(1, Math.max(0, (f.vy - 120) / 900));
      if (speedRatio > 0.05) {
        const streakLen = 28 + speedRatio * 74;
        const leftX = f.x - BLOCK_WIDTH * 0.44;
        const rightX = f.x + BLOCK_WIDTH * 0.44;
        const topY = f.y - BLOCK_HEIGHT * 0.45;
        this.windTrailGraphics.lineStyle(2, 0xe8f4ff, 0.28 * speedRatio);
        this.windTrailGraphics.lineBetween(leftX, topY, leftX, topY - streakLen);
        this.windTrailGraphics.lineBetween(rightX, topY, rightX, topY - streakLen);
        this.windTrailGraphics.lineStyle(1.5, 0xffffff, 0.16 * speedRatio);
        this.windTrailGraphics.lineBetween(f.x, topY - 10, f.x, topY - streakLen * 0.72);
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

    // 4. Update crane cables, hook, and carried block
    this.slingRecoil = Math.max(0, this.slingRecoil - dt * 4.5);
    const crane = getCraneGeometry(this.sim);
    const hookRecoilY = -this.slingRecoil * 8;
    const hookY = crane.hookY + hookRecoilY;

    this.hookSprite.setPosition(crane.hookX, hookY).setRotation(-crane.theta * 0.28);

    this.craneGraphics.clear();
    // Main braided steel hoisting cable
    this.craneGraphics.lineStyle(4, 0x1a212b, 0.95);
    this.craneGraphics.lineBetween(crane.pivotX, crane.pivotY, crane.hookX, hookY - 14);
    this.craneGraphics.lineStyle(1.6, 0x9eb0c4, 0.85);
    this.craneGraphics.lineBetween(crane.pivotX - 0.5, crane.pivotY, crane.hookX - 0.5, hookY - 14);

    if (this.sim.phase === 'swinging') {
      this.carriedSprite
        .setPosition(crane.blockX, crane.blockY)
        .setRotation(crane.theta * 0.12);

      const slingTopY = hookY + 18;
      const attachY = crane.blockY - BLOCK_HEIGHT / 2 + 2;
      const attachLeftX = crane.blockX - BLOCK_WIDTH * 0.36;
      const attachRightX = crane.blockX + BLOCK_WIDTH * 0.36;

      this.craneGraphics.lineStyle(2.5, 0x202833, 0.92);
      this.craneGraphics.lineBetween(crane.hookX, slingTopY, attachLeftX, attachY);
      this.craneGraphics.lineBetween(crane.hookX, slingTopY, attachRightX, attachY);

      this.craneGraphics.lineStyle(1, 0xb8c8da, 0.78);
      this.craneGraphics.lineBetween(crane.hookX, slingTopY, attachLeftX, attachY);
      this.craneGraphics.lineBetween(crane.hookX, slingTopY, attachRightX, attachY);
    } else if (this.sim.phase === 'reloading' || this.sim.phase === 'falling') {
      // Loose unloaded twin slings hanging below hook
      const slingTopY = hookY + 18;
      const swayTail = -crane.theta * 14;
      this.craneGraphics.lineStyle(2, 0x27313d, 0.8);
      this.craneGraphics.lineBetween(crane.hookX, slingTopY, crane.hookX - 10 + swayTail, slingTopY + 20);
      this.craneGraphics.lineBetween(crane.hookX, slingTopY, crane.hookX + 10 + swayTail, slingTopY + 20);
    }

    // 5. Real-time trauma camera shake layered purely on camera scroll
    let shakeX = 0;
    let shakeY = 0;
    if (this.trauma > 0) {
      this.trauma = Math.max(0, this.trauma - 1.65 * dt);
      const shake = this.trauma * this.trauma;
      this.shakeTime += dt * 36;
      shakeX = 10 * shake * Math.sin(this.shakeTime * 1.7);
      shakeY = 7 * shake * Math.sin(this.shakeTime * 2.3);
    }

    this.cameras.main.scrollX = this.sim.cameraScrollX + shakeX;
    this.cameras.main.scrollY = this.sim.cameraScrollY + shakeY;

    // 6. Parallax atmospheric background driven by climbed altitude
    const altitude = Math.max(0, -this.sim.cameraScrollY);
    this.bg.update(altitude, this.sim.cameraScrollX, time);
  }
}
