import Phaser from 'phaser';
import { CharDef } from './config';
import { Pose, PState } from './figure';

// Pose sprites generated per character (see tools/slice_sprites.py). Missing art falls back to the drawn figure.
const metaMod = import.meta.glob('./assets/sprites/meta.json', { eager: true, import: 'default' }) as Record<string, any>;
const META: Record<string, Record<string, { w: number; h: number; ox: number; cx: number }>> = Object.values(metaMod)[0] ?? {};

type SpritePose = 'idle' | 'run' | 'charge' | 'jump' | 'spike' | 'bump' | 'set' | 'cheer';

const MAP: Record<PState, SpritePose> = {
  idle: 'idle', run: 'run', charge: 'charge', serve: 'idle', land: 'charge',
  jump: 'jump', spike: 'spike', bump: 'bump', dive: 'bump', set: 'set', cheer: 'cheer', slump: 'idle',
};

export function hasSprites(scene: Phaser.Scene, def: CharDef) {
  return !!META[def.id] && scene.textures.exists(`s_${def.id}_idle`);
}

export class SpriteFigure {
  img: Phaser.GameObjects.Image;
  def: CharDef;
  base: number;           // px per source px, so the idle pose is the target height
  flashT = 0;
  pose: SpritePose = 'idle';

  constructor(scene: Phaser.Scene, def: CharDef) {
    this.def = def;
    this.img = scene.add.image(0, 0, `s_${def.id}_idle`).setOrigin(0.5, 1).setDepth(10);
    const idleH = META[def.id].idle.h;
    this.base = (112 * def.height) / idleH;
  }

  flash() { this.flashT = 0.06; }

  update(p: Pose, realDt: number, now: number, depthMul = 1, depth = 10) {
    this.img.setDepth(depth);
    const st = p.state;
    const pose = MAP[st] ?? 'idle';
    const m = META[this.def.id][pose];
    if (pose !== this.pose) { this.img.setTexture(`s_${this.def.id}_${pose}`); this.pose = pose; }
    const flip = p.facing === -1;
    this.img.setFlipX(flip);
    const air = pose === 'jump' || pose === 'spike';
    const ox = air ? m.cx : m.ox;
    this.img.setOrigin(flip ? 1 - ox : ox, 1);

    let sx = 1, sy = 1, ang = 0, dy = 0, jx = 0;
    const f = p.facing;
    switch (st) {
      case 'idle': sy = 1 + Math.sin(p.t * 3.2) * 0.012; break;
      case 'run': dy = -Math.abs(Math.sin(p.runPhase)) * 5; ang = (4 + Math.sin(p.runPhase * 2) * 2.5) * f; sy = 1 - Math.abs(Math.cos(p.runPhase)) * 0.03; break;
      case 'charge': {
        const c = p.charge;
        sy = 1 - 0.08 * c; sx = 1 + 0.05 * c;
        if (c >= 1) jx = (Math.random() - 0.5) * 3;
        break;
      }
      case 'land': sy = 0.9; sx = 1.06; break;
      case 'jump': {
        const up = p.airVy < 0 ? Math.min(1, -p.airVy / 900) : 0;
        sy = 1 + up * 0.08; sx = 1 - up * 0.05; ang = -6 * f * up;
        break;
      }
      case 'spike': ang = 8 * f * Math.min(1, p.swing * 1.5); sx = 1.04; break;
      case 'dive': ang = 22 * f; dy = 6; break;
      case 'cheer': dy = -Math.abs(Math.sin(p.t * 9)) * 10; break;
      case 'slump': ang = 7 * f; sy = 0.97; break;
    }
    this.img.setPosition(p.x + jx, p.y + dy + (air ? 0 : 2));
    this.img.setScale(this.base * sx * depthMul, this.base * sy * depthMul);
    this.img.setAngle(ang);

    if (this.flashT > 0) { this.flashT -= realDt; this.img.setTintFill(0xffffff); }
    else if (st === 'charge' && p.charge >= 1 && Math.floor(now / 70) % 2 === 0) this.img.setTint(0xffffff, 0xffffff, this.def.color, this.def.color);
    else this.img.clearTint();
  }

  destroy() { this.img.destroy(); }
}
