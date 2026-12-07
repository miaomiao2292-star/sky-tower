import Phaser from 'phaser';
import { soundEngine } from '../audio/soundEngine.ts';
import { BLOCK_HEIGHT, BLOCK_WIDTH } from '../config/constants.ts';
import { getBlockWorldX, TowerSimState } from '../rules/towerSim.ts';
import { createCrispText } from '../utils/ui.ts';

interface ParachuteUnit {
  sprite: Phaser.GameObjects.Image;
  targetFloorIndex: number;
  startY: number;
  endY: number;
  startOffsetX: number;
  endOffsetX: number;
  elapsed: number;
  duration: number;
  swayAmp: number;
  swayFreq: number;
  swayPhase: number;
  residentsShare: number;
  isVip: boolean;
}

export class ParachuteManager {
  private scene: Phaser.Scene;
  private units: ParachuteUnit[] = [];

  constructor(scene: Phaser.Scene) {
    this.scene = scene;
  }

  public spawnForLanding(
    floorIndex: number,
    floorY: number,
    residentsDelta: number,
    isPerfect: boolean,
    combo: number
  ): void {
    const count = isPerfect ? (combo >= 2 ? 3 : 2) : residentsDelta >= 12 ? 2 : 1;
    const baseShare = Math.floor(residentsDelta / count);
    let remainder = residentsDelta - baseShare * count;

    for (let i = 0; i < count; i++) {
      const share = baseShare + (remainder > 0 ? 1 : 0);
      if (remainder > 0) remainder--;

      const spread = count === 1 ? 0 : (i - (count - 1) / 2) * (BLOCK_WIDTH * 0.28);
      const startOffsetX = spread + (Math.random() - 0.5) * 90;
      const endOffsetX = spread * 0.85;
      const startY = floorY - 360 - i * 55 - Math.random() * 50;
      const endY = floorY - BLOCK_HEIGHT * 0.16;

      const textureKey = isPerfect ? 'parachute-2' : `parachute-${i % 2}`;
      const sprite = this.scene.add
        .image(450 + startOffsetX, startY, textureKey)
        .setDisplaySize(58, 78)
        .setDepth(26 + i)
        .setAlpha(0);

      this.scene.tweens.add({
        targets: sprite,
        alpha: 1,
        duration: 160,
        ease: 'Sine.easeOut'
      });

      this.units.push({
        sprite,
        targetFloorIndex: floorIndex,
        startY,
        endY,
        startOffsetX,
        endOffsetX,
        elapsed: -i * 0.1,
        duration: 0.72 + Math.random() * 0.16,
        swayAmp: 22 + Math.random() * 14,
        swayFreq: 4.5 + Math.random() * 1.4,
        swayPhase: Math.random() * Math.PI * 2,
        residentsShare: share,
        isVip: isPerfect
      });
    }
  }

  public update(dt: number, sim: TowerSimState): void {
    for (let i = this.units.length - 1; i >= 0; i--) {
      const u = this.units[i];
      u.elapsed += dt;

      const floorWorldX = getBlockWorldX(sim, u.targetFloorIndex);
      if (u.elapsed < 0) {
        u.sprite.setPosition(floorWorldX + u.startOffsetX, u.startY);
        continue;
      }

      const t = Math.min(1, u.elapsed / u.duration);
      // Smooth ease-out descent so parachute slows slightly as it touches down
      const easeY = 1 - Math.pow(1 - t, 1.35);
      const y = u.startY + (u.endY - u.startY) * easeY;

      const driftX = u.startOffsetX + (u.endOffsetX - u.startOffsetX) * t;
      const sway = Math.sin(u.elapsed * u.swayFreq + u.swayPhase) * u.swayAmp * (1 - t * 0.85);
      const x = floorWorldX + driftX + sway;

      u.sprite.setPosition(x, y);
      u.sprite.setRotation(
        Math.cos(u.elapsed * u.swayFreq + u.swayPhase) * 0.16 * (1 - t * 0.8)
      );

      if (t >= 1) {
        this.onTouchDown(u, floorWorldX + u.endOffsetX, u.endY);
        this.units.splice(i, 1);
      }
    }
  }

  private onTouchDown(unit: ParachuteUnit, x: number, y: number): void {
    const sprite = unit.sprite;
    soundEngine.playResidentEnter();

    // Quick tuck-in fade into the glass building
    this.scene.tweens.add({
      targets: sprite,
      y: y + 18,
      scaleX: sprite.scaleX * 0.72,
      scaleY: sprite.scaleY * 0.65,
      alpha: 0,
      duration: 160,
      ease: 'Cubic.easeIn',
      onComplete: () => sprite.destroy()
    });

    if (unit.residentsShare > 0) {
      const popText = createCrispText(
        this.scene,
        x,
        y - 24,
        `+${unit.residentsShare} 人口`,
        {
          fontSize: unit.isVip ? '26px' : '22px',
          fontStyle: 'bold',
          color: unit.isVip ? '#ffe275' : '#e6f5ff'
        }
      )
        .setOrigin(0.5)
        .setShadow(0, 3, 'rgba(6, 14, 28, 0.72)', 6)
        .setDepth(35)
        .setScale(0.7);

      this.scene.tweens.add({
        targets: popText,
        scale: 1,
        duration: 140,
        ease: 'Back.easeOut'
      });

      this.scene.tweens.add({
        targets: popText,
        y: y - 92,
        alpha: 0,
        delay: 260,
        duration: 420,
        ease: 'Cubic.easeOut',
        onComplete: () => popText.destroy()
      });
    }
  }

  public clear(): void {
    for (const u of this.units) {
      u.sprite.destroy();
    }
    this.units = [];
  }
}
