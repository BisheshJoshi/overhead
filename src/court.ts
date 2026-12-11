import Phaser from 'phaser';
import { CourtId, FAR_Y, NEAR_Y, NET_H, H, Layout, DEPTH, zx } from './config';

// top edge of the floor area (a little behind the back line)
const FLOOR = FAR_Y - 10;
const CD = NEAR_Y - FAR_Y + 10; // court depth drawn

function rng(seed: number) {
  return () => {
    seed |= 0; seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export const COURT_NAMES: Record<CourtId, string> = { arena: 'ARENA', rooftop: 'ROOFTOP', beach: 'BEACH' };

export interface CourtLook {
  line: number;       // court line colour
  shadow: number;     // player shadow colour
  shadowA: number;
  ink: number;        // outline colour for players
  hud: number;        // hud text colour
}

export const LOOKS: Record<CourtId, CourtLook> = {
  arena: { line: 0xf2f4f8, shadow: 0x000000, shadowA: 0.45, ink: 0x07080d, hud: 0xeef1f8 },
  rooftop: { line: 0xf6efe6, shadow: 0x1a0d24, shadowA: 0.4, ink: 0x120914, hud: 0xfff4ea },
  beach: { line: 0x1f5fc9, shadow: 0x6b4a22, shadowA: 0.32, ink: 0x1a1410, hud: 0x0d1b33 },
};

/** Draws the static background for a court. Everything goes into one Graphics at depth 0. */
export function drawCourt(scene: Phaser.Scene, id: CourtId, L: Layout) {
  const g = scene.make.graphics({}, false);
  const W = L.W;
  const r = rng(id === 'arena' ? 7 : id === 'rooftop' ? 21 : 33);

  if (id === 'arena') {
    // back wall, dark to slightly lifted near floor
    g.fillGradientStyle(0x06070c, 0x06070c, 0x141a2c, 0x141a2c, 1);
    g.fillRect(0, 0, W, FLOOR);
    // stands: tiers of crowd heads
    for (let tier = 0; tier < 7; tier++) {
      const y = 170 + tier * 34;
      g.fillStyle(0x0b0e18, 1); g.fillRect(0, y + 10, W, 26);
      const shade = 0x1a2034 + tier * 0x020203;
      for (let x = -10; x < W + 10; x += 13 + r() * 6) {
        const hy = y + r() * 6;
        const accent = r();
        g.fillStyle(accent < 0.035 ? 0x36e2ff : accent < 0.06 ? 0xff5a2a : shade, accent < 0.06 ? 0.45 : 0.5);
        g.fillCircle(x, hy + 4, 4.2 + r() * 1.5);
        g.fillRect(x - 5, hy + 7, 10, 12);
      }
    }
    // barrier boards in front of the stands
    g.fillStyle(0x0a0c14, 1); g.fillRect(0, FLOOR - 86, W, 86);
    g.fillStyle(0x1d2640, 1); g.fillRect(0, FLOOR - 86, W, 3);
    for (let x = 0; x < W; x += 160) { g.fillStyle(0x111628, 1); g.fillRect(x + 6, FLOOR - 76, 148, 58); }
    // light rig
    g.fillStyle(0x0e1120, 1); g.fillRect(0, 54, W, 10);
    const beams = [0.22, 0.5, 0.78];
    for (const b of beams) {
      const x = W * b;
      g.fillStyle(0xdfe8ff, 1); g.fillRect(x - 22, 58, 44, 8);
      g.fillStyle(0xbcd2ff, 0.05);
      g.fillTriangle(x - 18, 66, x + 18, 66, x + 240, FLOOR);
      g.fillTriangle(x - 18, 66, x - 240, FLOOR, x + 240, FLOOR);
      g.fillStyle(0xbcd2ff, 0.04);
      g.fillTriangle(x - 10, 66, x + 10, 66, x + 110, FLOOR);
      g.fillTriangle(x - 10, 66, x - 110, FLOOR, x + 110, FLOOR);
    }
    // floor: polished wood
    g.fillGradientStyle(0x8a5430, 0x8a5430, 0x2b170c, 0x2b170c, 1);
    g.fillRect(0, FLOOR, W, H - FLOOR);
    g.fillStyle(0xb06e3c, 1); g.fillPoints(courtPoly(L), true);
    for (let y = FLOOR + 8; y < H; y += 9 + (y - FLOOR) * 0.12) {
      g.lineStyle(1, 0x000000, 0.16); g.lineBetween(0, y, W, y);
    }
    // light pools on the floor
    for (const b of beams) {
      g.fillStyle(0xffe6c8, 0.06); g.fillEllipse(W * b, FLOOR + CD / 2, 420, 90);
      g.fillStyle(0xffe6c8, 0.06); g.fillEllipse(W * b, FLOOR + CD / 2, 220, 48);
    }
  }

  if (id === 'rooftop') {
    g.fillGradientStyle(0x1c1236, 0x1c1236, 0xff8a52, 0xff8a52, 1);
    g.fillRect(0, 0, W, FLOOR - 140);
    g.fillGradientStyle(0xff8a52, 0xff8a52, 0xffc98a, 0xffc98a, 1);
    g.fillRect(0, FLOOR - 140, W, 140);
    // sun
    const sx = W * 0.68, sy = FLOOR - 150;
    for (let i = 8; i > 0; i--) { g.fillStyle(0xffd9a0, 0.05); g.fillCircle(sx, sy, 70 + i * 22); }
    g.fillStyle(0xfff1d2, 1); g.fillCircle(sx, sy, 66);
    // far skyline
    let x = -20;
    while (x < W) {
      const w = 40 + r() * 70, h = 60 + r() * 140;
      g.fillStyle(0x6b3a5c, 1); g.fillRect(x, FLOOR - 80 - h, w, h + 100);
      x += w + 4 + r() * 10;
    }
    // near skyline with windows
    x = -30;
    while (x < W) {
      const w = 60 + r() * 110, h = 90 + r() * 230;
      const top = FLOOR - 40 - h;
      g.fillStyle(0x2a1736, 1); g.fillRect(x, top, w, h + 100);
      if (r() < 0.4) { g.fillRect(x + w * 0.4, top - 26, 3, 26); }
      for (let wy = top + 12; wy < FLOOR - 60; wy += 16) for (let wx = x + 8; wx < x + w - 8; wx += 12) {
        if (r() < 0.16) { g.fillStyle(0xffc770, 0.6 + r() * 0.4); g.fillRect(wx, wy, 5, 7); }
      }
      x += w + 6 + r() * 14;
    }
    // railing
    g.fillStyle(0x1a0f20, 1); g.fillRect(0, FLOOR - 64, W, 4); g.fillRect(0, FLOOR - 34, W, 3);
    for (let px = 10; px < W; px += 54) g.fillRect(px, FLOOR - 64, 4, 64);
    // string lights across the top
    for (let s = 0; s < 2; s++) {
      const y0 = 40 + s * 46, sag = 70;
      g.lineStyle(1.5, 0x22142a, 1);
      const pts: Phaser.Math.Vector2[] = [];
      for (let i = 0; i <= 40; i++) {
        const t = i / 40;
        pts.push(new Phaser.Math.Vector2(t * W, y0 + Math.sin(t * Math.PI) * sag));
      }
      g.strokePoints(pts);
      for (let i = 1; i < 40; i += 2) {
        const p = pts[i];
        g.fillStyle(0xffe2a0, 0.18); g.fillCircle(p.x, p.y + 5, 9);
        g.fillStyle(0xfff3d0, 1); g.fillCircle(p.x, p.y + 5, 3);
      }
    }
    // floor: sport court
    g.fillGradientStyle(0x2c4b5a, 0x2c4b5a, 0x101c24, 0x101c24, 1);
    g.fillRect(0, FLOOR, W, H - FLOOR);
    g.fillStyle(0x3f7584, 1); g.fillPoints(courtPoly(L), true);
    g.fillStyle(0xffb27a, 0.22); g.fillRect(0, FLOOR, W, 3);
  }

  if (id === 'beach') {
    g.fillGradientStyle(0x5fb4f5, 0x5fb4f5, 0xd5f0ff, 0xd5f0ff, 1);
    g.fillRect(0, 0, W, FLOOR - 150);
    // clouds
    for (let i = 0; i < 7; i++) {
      const cx = r() * W, cy = 70 + r() * 190, s = 0.6 + r() * 0.9;
      g.fillStyle(0xffffff, 0.75);
      g.fillEllipse(cx, cy, 160 * s, 34 * s);
      g.fillEllipse(cx - 40 * s, cy + 6 * s, 110 * s, 26 * s);
      g.fillEllipse(cx + 30 * s, cy - 12 * s, 90 * s, 34 * s);
    }
    // island
    g.fillStyle(0x6f9fb8, 1);
    g.fillEllipse(W * 0.2, FLOOR - 150, 420, 70);
    g.fillEllipse(W * 0.27, FLOOR - 154, 200, 60);
    // sea
    g.fillGradientStyle(0x2a86c9, 0x2a86c9, 0x52b6dc, 0x52b6dc, 1);
    g.fillRect(0, FLOOR - 152, W, 90);
    for (let i = 0; i < 40; i++) {
      g.fillStyle(0xffffff, 0.35 + r() * 0.3);
      g.fillRect(r() * W, FLOOR - 144 + r() * 76, 20 + r() * 50, 2);
    }
    // shoreline
    g.fillStyle(0xf4fbff, 0.9); g.fillRect(0, FLOOR - 68, W, 5);
    g.fillStyle(0xd8b47a, 1); g.fillRect(0, FLOOR - 64, W, 64);
    // sand
    g.fillGradientStyle(0xedd09a, 0xedd09a, 0xc79c5e, 0xc79c5e, 1);
    g.fillRect(0, FLOOR, W, H - FLOOR);
    for (let i = 0; i < 500; i++) {
      g.fillStyle(r() < 0.5 ? 0xb88d52 : 0xfff0cc, 0.35);
      g.fillRect(r() * W, FLOOR - 64 + r() * (H - FLOOR + 64), 2, 2);
    }
    g.fillStyle(0xf6deaa, 0.55); g.fillPoints(courtPoly(L), true);
  }

  // court lines on the floor band (slanted with depth)
  const look = LOOKS[id];
  const line = (x0: number, z0: number, x1: number, z1: number, w: number, a: number) => {
    g.lineStyle(w, look.line, a);
    g.lineBetween(x0 + zx(z0), FAR_Y + z0, x1 + zx(z1), FAR_Y + z1);
  };
  line(L.courtL, 0, L.courtR, 0, 4, 0.95);                 // back line
  line(L.courtL, DEPTH, L.courtR, DEPTH, 5, 0.95);         // front line
  line(L.courtL, 0, L.courtL, DEPTH, 5, 0.95);             // end lines
  line(L.courtR, 0, L.courtR, DEPTH, 5, 0.95);
  line(L.netX, 0, L.netX, DEPTH, 4, 0.5);                  // centre line
  line(L.netX - 150, 0, L.netX - 150, DEPTH, 3, 0.35);     // attack lines
  line(L.netX + 150, 0, L.netX + 150, DEPTH, 3, 0.35);
  return bake(scene, g, W, 0);
}

function courtPoly(L: Layout) {
  return [
    { x: L.courtL + zx(0), y: FAR_Y }, { x: L.courtR + zx(0), y: FAR_Y },
    { x: L.courtR + zx(DEPTH), y: NEAR_Y }, { x: L.courtL + zx(DEPTH), y: NEAR_Y },
  ];
}

/** Render a static Graphics once into a texture so it costs nothing per frame. */
function bake(scene: Phaser.Scene, g: Phaser.GameObjects.Graphics, W: number, depth: number) {
  const rt = scene.add.renderTexture(0, 0, W, H).setOrigin(0).setDepth(depth);
  rt.draw(g);
  g.destroy();
  return rt;
}

/** Net is drawn on its own layer so the ball and players can pass behind/in front. */
export function drawNet(scene: Phaser.Scene, id: CourtId, L: Layout) {
  const g = scene.make.graphics({}, false);
  const x = L.netX;
  const pole = id === 'beach' ? 0x8a6a46 : id === 'rooftop' ? 0x24182c : 0x1b2133;
  const tape = id === 'beach' ? 0x1f5fc9 : 0xf4f6fb;
  const zf = -14, zn = DEPTH + 10;                     // posts stand just outside the sidelines
  const xf = x + zx(zf), xn = x + zx(zn);
  const far = FAR_Y + zf, near = FAR_Y + zn;
  const tf = far - NET_H, tn = near - NET_H;           // tape points on screen
  const mh = 96;
  const P = (k: number, dy: number) => ({ x: Phaser.Math.Linear(xf, xn, k), y: Phaser.Math.Linear(tf, tn, k) + dy });
  // mesh panel
  g.fillStyle(0x0c0f18, 0.22);
  g.fillPoints([P(0, 0), P(1, 0), P(1, mh), P(0, mh)], true);
  const mc = id === 'beach' ? 0x1e2a3a : 0xdde4f2;
  for (let i = 1; i < 14; i++) { const a = P(0, i * mh / 14), b2 = P(1, i * mh / 14); g.lineStyle(1, mc, 0.22); g.lineBetween(a.x, a.y, b2.x, b2.y); }
  for (let i = 1; i < 30; i++) { const a = P(i / 30, 0); g.lineStyle(1, mc, 0.18); g.lineBetween(a.x, a.y, a.x, a.y + mh); }
  // posts
  for (const [px, py, ty] of [[xf, far, tf], [xn, near, tn]] as [number, number, number][]) {
    g.fillStyle(0x000000, 0.28); g.fillEllipse(px, py, 26, 7);
    g.fillStyle(pole, 1); g.fillRect(px - 5, ty - 8, 10, py - ty + 8);
    g.fillStyle(0xffffff, 0.12); g.fillRect(px - 5, ty - 8, 3, py - ty + 8);
  }
  // tapes
  const t0 = P(0, 0), t1 = P(1, 0), b0 = P(0, mh), b1 = P(1, mh);
  g.lineStyle(6, tape, 1); g.lineBetween(t0.x, t0.y, t1.x, t1.y);
  g.lineStyle(3, tape, 0.9); g.lineBetween(b0.x, b0.y, b1.x, b1.y);
  // antennas
  for (const t of [P(0.06, 0), P(0.94, 0)]) for (let i = 0; i < 6; i++) { g.fillStyle(i % 2 ? 0xf4f6fb : 0xe5333c, 1); g.fillRect(t.x - 1.5, t.y - 60 + i * 10, 3, 10); }
  return bake(scene, g, L.W, 6);
}
