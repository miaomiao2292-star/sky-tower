import Phaser from 'phaser';
import { generateAllTextures } from '../visuals/textures.ts';

export default class BootScene extends Phaser.Scene {
  constructor() {
    super('boot');
  }

  public create(): void {
    generateAllTextures(this);

    this.registry.set('floors', 0);
    this.registry.set('population', 0);
    this.registry.set('lives', 3);
    this.registry.set('combo', 0);
    this.registry.set('muted', false);

    this.scene.start('menu');
  }
}
