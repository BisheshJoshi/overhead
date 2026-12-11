import Phaser from 'phaser';
import { CharDef, H } from './config';

const ADD = Phaser.BlendModes.ADD;

function hex(c: number) { return '#' + c.toString(16).padStart(6, '0'); }

export class Fx {
  s: Phaser.Scene;
  W: number;
  constructor(scene: Phaser.Scene) { this.s = scene; this.W = scene.scale.width; }

  /** Big contact burst on the ball. power 0..1 */
  impact(x: number, y: number, color: number, power: number) {
    const s = this.s;
    const core = s.add.circle(x, y, 18 + power * 40, 0xffffff, 1).setDepth(31).setBlendMode(ADD);
    s.tweens.add({ targets: core, scale: 1.6, alpha: 0, duration: 140 + power * 80, ease: 'Quad.Out', onComplete: () => core.destroy() });

    const ring = s.add.graphics().setDepth(30).setPosition(x, y);
    ring.lineStyle(6 + power * 6, color, 1); ring.strokeCircle(0, 0, 40);
    ring.setScale(0.25);
    s.tweens.add({ targets: ring, scale: 1.5 + power * 1.6, alpha: 0, duration: 260 + power * 160, ease: 'Cubic.Out', onComplete: () => ring.destroy() });

    const ring2 = s.add.graphics().setDepth(30).setPosition(x, y).setBlendMode(ADD);
    ring2.lineStyle(2, 0xffffff, 1); ring2.strokeCircle(0, 0, 40);
    ring2.setScale(0.4);
    s.tweens.add({ targets: ring2, scale: 2.4 + power * 2, alpha: 0, duration: 200 + power * 120, ease: 'Expo.Out', onComplete: () => ring2.destroy() });

    // radial streaks
    const lines = s.add.graphics().setDepth(30).setPosition(x, y).setBlendMode(ADD);
    const n = 8 + Math.round(power * 10);
    for (let i = 0; i < n; i++) {
      const a = Math.random() * Math.PI * 2, r0 = 18 + Math.random() * 10, r1 = r0 + 30 + Math.random() * 60 * (0.5 + power);
      lines.lineStyle(2 + Math.random() * 3 * power, i % 3 === 0 ? 0xffffff : color, 1);
      lines.lineBetween(Math.cos(a) * r0, Math.sin(a) * r0, Math.cos(a) * r1, Math.sin(a) * r1);
    }
    lines.setScale(0.6);
    s.tweens.add({ targets: lines, scale: 1.5 + power, alpha: 0, duration: 220 + power * 100, ease: 'Cubic.Out', onComplete: () => lines.destroy() });

    // sparks
    const em = s.add.particles(x, y, 'soft', {
      speed: { min: 180, max: 520 + power * 700 }, lifespan: { min: 220, max: 520 + power * 300 },
      scale: { start: 0.55 + power * 0.4, end: 0 }, alpha: { start: 1, end: 0 }, tint: [color, 0xffffff],
      blendMode: 'ADD', emitting: false, gravityY: 600,
    }).setDepth(31);
    em.explode(10 + Math.round(power * 26));
    s.time.delayedCall(1000, () => em.destroy());
  }

  /** Lighter contact for bumps and sets. */
  tap(x: number, y: number, color: number) {
    const s = this.s;
    const ring = s.add.graphics().setDepth(30).setPosition(x, y);
    ring.lineStyle(3, color, 0.9); ring.strokeCircle(0, 0, 22);
    ring.setScale(0.5);
    s.tweens.add({ targets: ring, scale: 1.6, alpha: 0, duration: 220, ease: 'Cubic.Out', onComplete: () => ring.destroy() });
  }

  floorHit(x: number, y: number, dust: number, power: number) {
    const s = this.s;
    const ring = s.add.ellipse(x, y, 60, 14).setStrokeStyle(3, 0xffffff, 0.8).setDepth(8);
    s.tweens.add({ targets: ring, scaleX: 3 + power * 2, scaleY: 2, alpha: 0, duration: 420, ease: 'Cubic.Out', onComplete: () => ring.destroy() });
    const em = s.add.particles(x, y, 'soft', {
      speedX: { min: -260, max: 260 }, speedY: { min: -260, max: -40 }, lifespan: { min: 300, max: 700 },
      scale: { start: 0.9, end: 1.6 }, alpha: { start: 0.55, end: 0 }, tint: dust, gravityY: 300, emitting: false,
    }).setDepth(9);
    em.explode(12 + Math.round(power * 14));
    s.time.delayedCall(900, () => em.destroy());
  }

  flash(alpha: number, color = 0xffffff) {
    const r = this.s.add.rectangle(0, 0, this.W, H, color, alpha).setOrigin(0).setDepth(90).setScrollFactor(0);
    this.s.tweens.add({ targets: r, alpha: 0, duration: 150, ease: 'Quad.Out', onComplete: () => r.destroy() });
  }

  /** "218 km/h" readout that pops at the contact point. */
  speed(x: number, y: number, kmh: number, color: number, big: boolean) {
    const s = this.s;
    const size = big ? 54 : 26;
    const num = s.add.text(0, 0, String(Math.round(kmh)), {
      fontFamily: 'Anton', fontSize: `${size}px`, color: big ? hex(color) : '#ffffff',
      stroke: '#07080d', strokeThickness: big ? 8 : 5,
    }).setOrigin(1, 1);
    const unit = s.add.text(4, -(big ? 8 : 4), 'KM/H', {
      fontFamily: 'Barlow Condensed', fontStyle: '800', fontSize: `${big ? 20 : 13}px`, color: '#ffffff',
      stroke: '#07080d', strokeThickness: big ? 5 : 3,
    }).setOrigin(0, 1).setLetterSpacing(2);
    const cx = Phaser.Math.Clamp(x, 80, this.W - 80), cy = Math.max(90, y - 30);
    const c = s.add.container(cx, cy, [num, unit]).setDepth(40);
    if (big) c.setAngle(-6);
    c.setScale(big ? 1.9 : 1.4).setAlpha(0);
    s.tweens.add({ targets: c, scale: 1, alpha: 1, duration: 120, ease: 'Back.Out' });
    s.tweens.add({ targets: c, y: cy - 36, alpha: 0, duration: 380, delay: big ? 650 : 380, ease: 'Quad.In', onComplete: () => c.destroy() });
  }

  /** PERFECT / GOOD / EARLY / LATE above the player. */
  judge(x: number, y: number, text: string, color: number) {
    const s = this.s;
    const t = s.add.text(Phaser.Math.Clamp(x, 70, this.W - 70), Math.max(60, y), text, {
      fontFamily: 'Anton', fontSize: text === 'PERFECT' ? '38px' : '30px', color: hex(color),
      stroke: '#07080d', strokeThickness: 6,
    }).setOrigin(0.5).setDepth(42).setAngle(-4).setScale(1.5).setAlpha(0);
    s.tweens.add({ targets: t, scale: 1, alpha: 1, duration: 110, ease: 'Back.Out' });
    s.tweens.add({ targets: t, y: t.y - 26, alpha: 0, duration: 320, delay: 520, ease: 'Quad.In', onComplete: () => t.destroy() });
  }

  /** Banner across the middle for points and match state. */
  banner(text: string, color: number, sub = '') {
    const s = this.s, W = this.W;
    const g = s.add.graphics().setDepth(60);
    g.fillStyle(0x07080d, 0.82);
    g.fillPoints([{ x: 0, y: H * 0.4 }, { x: W, y: H * 0.36 }, { x: W, y: H * 0.56 }, { x: 0, y: H * 0.6 }], true);
    g.fillStyle(color, 1);
    g.fillPoints([{ x: 0, y: H * 0.4 }, { x: W, y: H * 0.36 }, { x: W, y: H * 0.37 }, { x: 0, y: H * 0.41 }], true);
    const t = s.add.text(W / 2, H * 0.475, text, { fontFamily: 'Anton', fontSize: '84px', color: '#f4f6fb' }).setOrigin(0.5).setDepth(61).setAngle(-1.4);
    const st = sub ? s.add.text(W / 2, H * 0.475 + 58, sub, { fontFamily: 'Barlow Condensed', fontStyle: '800', fontSize: '22px', color: hex(color) }).setOrigin(0.5).setDepth(61).setLetterSpacing(4) : null;
    const parts = [g, t, st].filter(Boolean) as any[];
    g.setScale(1, 0); g.y = H * 0.48;
    s.tweens.add({ targets: g, scaleY: 1, y: 0, duration: 180, ease: 'Expo.Out' });
    t.setX(W / 2 + 120).setAlpha(0);
    s.tweens.add({ targets: t, x: W / 2, alpha: 1, duration: 240, ease: 'Expo.Out' });
    s.time.delayedCall(1100, () => s.tweens.add({ targets: parts, alpha: 0, duration: 220, onComplete: () => parts.forEach(p => p.destroy()) }));
  }

  /**
   * Anime cut-in. Runs on real time; the game slows itself while this plays.
   * side 0 = panel from the left, 1 = from the right.
   */
  cutIn(def: CharDef, word: string, sub: string, side: 0 | 1, onDone: () => void) {
    const s = this.s, W = this.W;
    const dir = side === 0 ? 1 : -1;
    const root = s.add.container(0, 0).setDepth(100);
    const parts: Phaser.GameObjects.GameObject[] = [];

    const dim = s.add.rectangle(0, 0, W, H, 0x07080d, 0).setOrigin(0);
    root.add(dim);
    s.tweens.add({ targets: dim, fillAlpha: 0.55, duration: 140 });

    const top = 78, bot = H - 78;
    const barT = s.add.rectangle(0, -70, W, 70, 0x000000).setOrigin(0);
    const barB = s.add.rectangle(0, H, W, 70, 0x000000).setOrigin(0);
    root.add([barT, barB]);
    s.tweens.add({ targets: barT, y: 0, duration: 160, ease: 'Expo.Out' });
    s.tweens.add({ targets: barB, y: H - 70, duration: 160, ease: 'Expo.Out' });

    // panel shape: slanted band from one side
    const pw = W * 0.6, slant = 110;
    const poly = side === 0
      ? [{ x: 0, y: top }, { x: pw, y: top }, { x: pw - slant, y: bot }, { x: 0, y: bot }]
      : [{ x: W - pw, y: top }, { x: W, y: top }, { x: W, y: bot }, { x: W - pw + slant, y: bot }];
    const panel = s.add.graphics();
    const dark = Phaser.Display.Color.IntegerToColor(def.color).darken(55).color;
    panel.fillGradientStyle(dark, def.color, dark, Phaser.Display.Color.IntegerToColor(def.color).darken(30).color, 1);
    panel.fillPoints(poly, true);
    root.add(panel);

    const maskG = s.make.graphics({}, false);
    maskG.fillStyle(0xffffff); maskG.fillPoints(poly, true);
    const mask = maskG.createGeometryMask();

    // speed lines inside the panel
    const lines = s.add.graphics().setBlendMode(ADD);
    for (let i = 0; i < 26; i++) {
      const y = top + Math.random() * (bot - top), len = 80 + Math.random() * 260;
      lines.fillStyle(0xffffff, 0.08 + Math.random() * 0.2);
      lines.fillRect(Math.random() * W, y, len, 1 + Math.random() * 3);
    }
    lines.setMask(mask);
    root.add(lines);

    let por: Phaser.GameObjects.Image | null = null;
    if (s.textures.exists(def.portrait)) {
      por = s.add.image(0, bot + 30, def.portrait).setOrigin(0.5, 1);
      por.setScale(((bot - top) * 1.3) / por.height);
      por.setMask(mask);
      root.add(por);
    }

    // edge stripe
    const edge = s.add.graphics();
    edge.fillStyle(0xffffff, 1);
    if (side === 0) edge.fillPoints([{ x: pw, y: top }, { x: pw + 14, y: top }, { x: pw - slant + 14, y: bot }, { x: pw - slant, y: bot }], true);
    else edge.fillPoints([{ x: W - pw - 14, y: top }, { x: W - pw, y: top }, { x: W - pw + slant, y: bot }, { x: W - pw + slant - 14, y: bot }], true);
    root.add(edge);

    // slide the panel group in
    const slideIn = [panel, lines, edge];
    for (const o of slideIn) { (o as any).x = -dir * W; s.tweens.add({ targets: o, x: 0, duration: 200, ease: 'Expo.Out' }); }
    // the mask moves with them
    maskG.x = -dir * W; s.tweens.add({ targets: maskG, x: 0, duration: 200, ease: 'Expo.Out' });
    s.tweens.add({ targets: lines, x: { from: -dir * W, to: dir * 40 }, duration: 1300, ease: 'Linear' });
    if (por) {
      const px = side === 0 ? pw * 0.42 : W - pw * 0.42;
      por.x = px - dir * 260; por.setAlpha(0);
      s.tweens.add({ targets: por, x: px, alpha: 1, duration: 260, ease: 'Back.Out', delay: 60 });
      s.tweens.add({ targets: por, x: px + dir * 26, duration: 1200, delay: 320, ease: 'Linear' });
    }

    // the word
    const wx = side === 0 ? W * 0.74 : W * 0.26;
    const mkWord = (col: string, stroke: number, dx: number, dy: number) => s.add.text(wx + dx, H / 2 - 20 + dy, word, {
      fontFamily: 'Anton', fontSize: word.length > 6 ? '118px' : '150px', color: col,
      stroke: '#07080d', strokeThickness: stroke,
    }).setOrigin(0.5).setAngle(-5);
    const echo = mkWord(hex(def.color), 0, 8, 8);
    const wordT = mkWord('#ffffff', 12, 0, 0);
    const subT = s.add.text(wx, H / 2 + 74, sub, {
      fontFamily: 'Barlow Condensed', fontStyle: '800', fontSize: '28px', color: '#ffffff', stroke: '#07080d', strokeThickness: 6,
    }).setOrigin(0.5).setLetterSpacing(5).setAngle(-5).setAlpha(0);
    root.add([echo, wordT, subT]);
    for (const t of [echo, wordT]) {
      t.setScale(2.6).setAlpha(0);
      s.tweens.add({ targets: t, scale: 1, alpha: 1, duration: 170, delay: 130, ease: 'Back.Out' });
    }
    s.tweens.add({ targets: subT, alpha: 1, duration: 160, delay: 300 });
    s.time.delayedCall(300, () => s.cameras.main.shake(160, 0.012));

    // out
    s.time.delayedCall(1250, () => {
      s.tweens.add({ targets: [panel, edge, lines], x: -dir * W * 1.1, duration: 220, ease: 'Expo.In' });
      s.tweens.add({ targets: maskG, x: -dir * W * 1.1, duration: 220, ease: 'Expo.In' });
      if (por) s.tweens.add({ targets: por, x: por.x - dir * W, duration: 220, ease: 'Expo.In' });
      s.tweens.add({ targets: [echo, wordT, subT], x: `+=${dir * 300}`, alpha: 0, duration: 200, ease: 'Expo.In' });
      s.tweens.add({ targets: [dim], fillAlpha: 0, duration: 220 });
      s.tweens.add({ targets: barT, y: -70, duration: 220 });
      s.tweens.add({ targets: barB, y: H, duration: 220 });
      s.time.delayedCall(240, () => { root.destroy(); maskG.destroy(); onDone(); });
    });
    void parts;
  }
}
