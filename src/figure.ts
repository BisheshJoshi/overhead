import Phaser from 'phaser';
import { CharDef } from './config';

export type PState = 'idle' | 'run' | 'charge' | 'jump' | 'spike' | 'bump' | 'set' | 'land' | 'serve' | 'dive' | 'cheer' | 'slump';

export interface Pose {
  def: CharDef;
  x: number; y: number;          // feet position
  facing: 1 | -1;
  state: PState;
  t: number;                     // time in state
  runPhase: number;
  charge: number;                // 0..1
  swing: number;                 // 0..1 spike arm swing
  airVy: number;
  vx: number;
}

type V = { x: number; y: number };

function ik(a: V, b: V, l1: number, l2: number, bendDir: number): V {
  const dx = b.x - a.x, dy = b.y - a.y;
  let d = Math.hypot(dx, dy);
  const max = l1 + l2 - 0.01;
  if (d > max) d = max;
  const along = (l1 * l1 - l2 * l2 + d * d) / (2 * d);
  const h = Math.sqrt(Math.max(0, l1 * l1 - along * along));
  const ux = dx / (Math.hypot(dx, dy) || 1), uy = dy / (Math.hypot(dx, dy) || 1);
  return { x: a.x + ux * along - uy * h * bendDir, y: a.y + uy * along + ux * h * bendDir };
}

function limb(g: Phaser.GameObjects.Graphics, pts: V[], w: number, col: number, ink: number) {
  g.lineStyle(w + 3.2, ink, 1);
  g.beginPath(); g.moveTo(pts[0].x, pts[0].y); for (let i = 1; i < pts.length; i++) g.lineTo(pts[i].x, pts[i].y); g.strokePath();
  g.lineStyle(w, col, 1);
  g.beginPath(); g.moveTo(pts[0].x, pts[0].y); for (let i = 1; i < pts.length; i++) g.lineTo(pts[i].x, pts[i].y); g.strokePath();
  for (const p of [pts[0], pts[pts.length - 1]]) { g.fillStyle(col, 1); g.fillCircle(p.x, p.y, w / 2); }
}

function shade(c: number, k: number) {
  const r = ((c >> 16) & 255) * k, gg = ((c >> 8) & 255) * k, b = (c & 255) * k;
  return (Math.min(255, r) << 16) | (Math.min(255, gg) << 8) | Math.min(255, b);
}

/** Returns the hand point used for contact checks. */
export function handPoint(p: Pose): V {
  const s = p.def.height;
  return { x: p.x + p.facing * 10 * s, y: p.y - 118 * s };
}

export function drawFigure(g: Phaser.GameObjects.Graphics, p: Pose, ink: number) {
  const s = p.def.height, f = p.facing;
  const d = p.def;
  const L1 = 21 * s, L2 = 21 * s, A1 = 17 * s, A2 = 17 * s;
  let crouch = 0, lean = 0, bob = 0;
  const st = p.state;

  if (st === 'idle') { crouch = 5 + Math.sin(p.t * 4) * 1.5; lean = 3; }
  else if (st === 'run') { crouch = 7; lean = 7 + Math.min(6, Math.abs(p.vx) / 80); bob = Math.abs(Math.sin(p.runPhase)) * 3; }
  else if (st === 'charge' || st === 'serve') { crouch = 8 + p.charge * 14; lean = 6 + p.charge * 6; }
  else if (st === 'bump') { crouch = 16; lean = 9; }
  else if (st === 'set') { crouch = 4; lean = -2; }
  else if (st === 'land') { crouch = 16 * Math.max(0, 1 - p.t * 5); lean = 4; }
  else if (st === 'dive') { crouch = 26; lean = 26; }
  else if (st === 'cheer') { crouch = 2 - Math.abs(Math.sin(p.t * 9)) * 6; lean = -3; }
  else if (st === 'slump') { crouch = 6; lean = 14; }

  const hip: V = { x: p.x - f * lean * 0.2, y: p.y - (42 * s - crouch) - bob };
  const air = st === 'jump' || st === 'spike';
  if (air) { hip.y = p.y - 40 * s; }
  const sh: V = { x: hip.x + f * lean, y: hip.y - 30 * s };
  const head: V = { x: sh.x + f * (2 + lean * 0.25), y: sh.y - 13 * s };

  // feet
  let fA: V, fB: V;
  if (st === 'run') {
    const a = Math.sin(p.runPhase), b = Math.sin(p.runPhase + Math.PI);
    fA = { x: p.x + f * a * 14, y: p.y - Math.max(0, Math.cos(p.runPhase)) * 8 };
    fB = { x: p.x + f * b * 14, y: p.y - Math.max(0, -Math.cos(p.runPhase)) * 8 };
  } else if (air) {
    const tuck = p.airVy < 0 ? 14 : 6;
    fA = { x: hip.x + f * 6, y: hip.y + 34 * s - tuck * 0.6 };
    fB = { x: hip.x - f * 10, y: hip.y + 30 * s - tuck };
  } else if (st === 'dive') {
    fA = { x: p.x - f * 16, y: p.y }; fB = { x: p.x - f * 30, y: p.y - 4 };
  } else {
    fA = { x: p.x + f * 9, y: p.y }; fB = { x: p.x - f * 8, y: p.y };
  }

  // hands
  let hA: V, hB: V; // A = front/hitting arm, B = back arm
  const ready: V = { x: sh.x + f * 14, y: sh.y + 22 };
  if (st === 'run') {
    const a = Math.sin(p.runPhase);
    hA = { x: sh.x - f * a * 16, y: sh.y + 26 - Math.abs(a) * 6 };
    hB = { x: sh.x + f * a * 16, y: sh.y + 26 - Math.abs(a) * 6 };
  } else if (st === 'bump' || st === 'dive') {
    hA = { x: sh.x + f * 28 * s, y: sh.y + 16 }; hB = { x: sh.x + f * 27 * s, y: sh.y + 18 };
  } else if (st === 'set') {
    hA = { x: head.x + f * 8, y: head.y - 22 * s }; hB = { x: head.x + f * 2, y: head.y - 24 * s };
  } else if (st === 'charge' || st === 'serve') {
    const k = p.charge;
    hA = { x: sh.x - f * (14 + k * 14), y: sh.y + 22 - k * 4 }; hB = { x: sh.x - f * (10 + k * 10), y: sh.y + 26 };
    if (st === 'serve' && p.charge === 0) hB = { x: sh.x + f * 18, y: sh.y + 6 };
  } else if (air) {
    // swing: 0 = cocked back-high, 1 = follow-through low front
    const sw = st === 'spike' ? p.swing : 0;
    const ang = Phaser.Math.Linear(-150, 40, Phaser.Math.Easing.Cubic.Out(sw)) * Math.PI / 180;
    const R = (A1 + A2) * 0.98;
    hA = { x: sh.x + f * Math.cos(ang) * R * -1 * -1, y: sh.y + Math.sin(ang) * R };
    hA.x = sh.x + f * Math.cos(ang) * R;
    hB = sw < 0.2 ? { x: sh.x + f * 18, y: sh.y - 26 * s } : { x: sh.x - f * 4, y: sh.y + 20 };
  } else if (st === 'cheer') {
    hA = { x: sh.x + f * 6, y: sh.y - 32 * s }; hB = { x: sh.x - f * 8, y: sh.y - 30 * s };
  } else if (st === 'slump') {
    hA = { x: sh.x + f * 4, y: sh.y + 32 }; hB = { x: sh.x - f * 2, y: sh.y + 32 };
  } else { hA = ready; hB = { x: ready.x - f * 4, y: ready.y + 3 }; }

  const skinB = shade(d.skin, 0.78);
  const kneeB = ik(hip, fB, L1, L2, f);
  const kneeA = ik(hip, fA, L1, L2, f);
  const elbB = ik(sh, hB, A1, A2, -f);
  const elbA = ik(sh, hA, A1, A2, -f);

  // back limbs
  limb(g, [sh, elbB, hB], 5.2 * s, skinB, ink);
  limb(g, [hip, kneeB, fB], 7 * s, skinB, ink);
  shoe(g, fB, f, shade(d.jersey2, 0.7), ink, s);

  // torso
  const tw = 9 * s, hw = 7.5 * s;
  const nx = -(sh.y - hip.y), ny = (sh.x - hip.x); const nl = Math.hypot(nx, ny) || 1;
  const px = nx / nl, py = ny / nl;
  const torso = [
    { x: sh.x + px * tw, y: sh.y + py * tw }, { x: sh.x - px * tw, y: sh.y - py * tw },
    { x: hip.x - px * hw, y: hip.y - py * hw }, { x: hip.x + px * hw, y: hip.y + py * hw },
  ];
  g.fillStyle(ink, 1); g.lineStyle(3, ink, 1);
  g.fillStyle(d.jersey, 1); g.fillPoints(torso, true); g.strokePoints(torso, true);
  // side stripe
  g.lineStyle(3 * s, d.jersey2, 1);
  g.lineBetween((torso[0].x + torso[1].x) / 2 + f * 2, (torso[0].y + torso[1].y) / 2 + 3, (torso[2].x + torso[3].x) / 2 + f * 2, (torso[2].y + torso[3].y) / 2 - 2);
  // shorts
  g.fillStyle(shade(d.jersey, 0.6), 1);
  g.fillCircle(hip.x, hip.y + 2, 9 * s);

  // front limbs
  limb(g, [hip, kneeA, fA], 7 * s, d.skin, ink);
  shoe(g, fA, f, d.jersey2, ink, s);

  // head
  g.fillStyle(ink, 1); g.fillCircle(head.x, head.y, 11.5 * s);
  g.fillStyle(d.skin, 1); g.fillCircle(head.x, head.y, 10 * s);
  hair(g, head, f, d, s, p);
  g.fillStyle(ink, 1); g.fillCircle(head.x + f * 6 * s, head.y - 1 * s, 1.6 * s);

  limb(g, [sh, elbA, hA], 5.2 * s, d.skin, ink);
  // wrist band in team colour
  g.fillStyle(d.jersey2, 1); g.fillCircle(Phaser.Math.Linear(elbA.x, hA.x, 0.75), Phaser.Math.Linear(elbA.y, hA.y, 0.75), 3 * s);

  return { hand: hA, head };
}

function shoe(g: Phaser.GameObjects.Graphics, p: V, f: number, col: number, ink: number, s: number) {
  g.fillStyle(ink, 1); g.fillRoundedRect(p.x - 6 * s + f * 3, p.y - 5 * s, 15 * s, 7 * s, 3);
  g.fillStyle(col, 1); g.fillRoundedRect(p.x - 5 * s + f * 3, p.y - 4 * s, 13 * s, 5 * s, 2);
}

function hair(g: Phaser.GameObjects.Graphics, h: V, f: number, d: CharDef, s: number, p: Pose) {
  g.fillStyle(d.hair, 1);
  if (d.hairStyle === 'spiky') {
    g.fillCircle(h.x - f * 1, h.y - 4 * s, 10 * s);
    for (let i = 0; i < 5; i++) {
      const a = (-160 + i * 28) * Math.PI / 180;
      const bx = h.x - f * 2 + Math.cos(a) * 8 * s * f, by = h.y - 4 * s + Math.sin(a) * 8 * s;
      g.fillTriangle(bx - 4 * s, by + 2, bx + 4 * s, by + 2, bx + Math.cos(a) * 9 * s * f, by + Math.sin(a) * 9 * s);
    }
    g.fillStyle(0x36e2ff, 1); g.fillTriangle(h.x + f * 2 * s, h.y - 13 * s, h.x + f * 9 * s, h.y - 9 * s, h.x + f * 3 * s, h.y - 6 * s);
  } else if (d.hairStyle === 'bob') {
    g.fillCircle(h.x - f * 1, h.y - 3 * s, 11 * s);
    g.fillRect(h.x - f * 11 * s - (f > 0 ? 0 : -0), h.y - 3 * s, 10 * s * 1, 12 * s);
    g.fillRect(h.x + (f > 0 ? -11 * s : 1 * s), h.y - 3 * s, 10 * s, 12 * s);
    g.fillStyle(0xa98bff, 1); g.fillRect(h.x + f * 3 * s - 1.5, h.y - 12 * s, 3, 9 * s);
  } else if (d.hairStyle === 'ponytail') {
    g.fillCircle(h.x - f * 1, h.y - 4 * s, 10.5 * s);
    const sway = Math.sin(p.t * 6) * 3 - Phaser.Math.Clamp(p.vx / 120, -6, 6) - (p.airVy || 0) / 200;
    g.fillTriangle(h.x - f * 7 * s, h.y - 10 * s, h.x - f * 9 * s, h.y - 2 * s, h.x - f * 26 * s, h.y + 8 * s + sway);
    g.fillCircle(h.x - f * 8 * s, h.y - 7 * s, 4 * s);
  } else {
    g.beginPath(); g.slice(h.x - f * 1, h.y - 2 * s, 10.5 * s, Math.PI, Math.PI * 2, false); g.closePath(); g.fillPath();
    g.fillRect(h.x - f * 10 * s - (f > 0 ? 0 : 0), h.y - 3 * s, f > 0 ? 6 * s : -6 * s, 6 * s);
  }
}
