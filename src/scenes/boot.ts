import Phaser from 'phaser';
import aceUrl from '../assets/ace.webp';
import rivalUrl from '../assets/rival.webp';
import setterUrl from '../assets/setter.webp';
import wallUrl from '../assets/wall.webp';

const SPRITES = import.meta.glob('../assets/sprites/*.webp', { eager: true, query: '?url', import: 'default' }) as Record<string, string>;

const PORTRAITS: Record<string, string> = {
  p_ace: aceUrl,
  p_rival: rivalUrl,
  p_setter: setterUrl,
  p_wall: wallUrl,
};

export class BootScene extends Phaser.Scene {
  constructor() { super('boot'); }

  preload() {
    for (const [k, url] of Object.entries(PORTRAITS)) if (url) this.load.image(k, url);
    // on-court pose sprites: src/assets/sprites/<char>_<pose>.webp
    for (const [path, url] of Object.entries(SPRITES)) {
      const key = 's_' + path.split('/').pop()!.replace('.webp', '');
      this.load.image(key, url);
    }
  }

  create() {
    // tiny soft dot used for sparks / dust
    const g = this.make.graphics({ x: 0, y: 0 }, false);
    for (let r = 16; r > 0; r--) { g.fillStyle(0xffffff, (1 - r / 16) * 0.35); g.fillCircle(16, 16, r); }
    g.generateTexture('soft', 32, 32);
    g.clear(); g.fillStyle(0xffffff, 1); g.fillRect(0, 0, 4, 4); g.generateTexture('px', 4, 4);
    g.destroy();
    this.scene.start('title');
  }
}
