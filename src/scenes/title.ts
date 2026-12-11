import Phaser from 'phaser';
import { CourtId, H, makeLayout } from '../config';
import { COURT_NAMES, drawCourt, drawNet } from '../court';
import { muted, setMuted, sfx, unlockAudio } from '../sfx';
import { loadVoices, say } from '../voice';

const ORDER: CourtId[] = ['arena', 'rooftop', 'beach'];

function loadCourt(): CourtId {
  try { const c = localStorage.getItem('overhead.court') as CourtId; if (ORDER.includes(c)) return c; } catch { /* private mode */ }
  return 'arena';
}

export type Diff = 'easy' | 'normal';
function loadDiff(): Diff {
  try { const d = localStorage.getItem('overhead.diff'); if (d === 'easy' || d === 'normal') return d; } catch { /* private mode */ }
  return 'easy';
}

export class TitleScene extends Phaser.Scene {
  court: CourtId = 'arena';
  diff: Diff = 'easy';
  bg?: Phaser.GameObjects.RenderTexture;
  net?: Phaser.GameObjects.RenderTexture;
  tabs: Phaser.GameObjects.Text[] = [];
  bar!: Phaser.GameObjects.Rectangle;

  constructor() { super('title'); }

  create() {
    const W = this.scale.width;
    this.court = loadCourt();
    this.diff = loadDiff();
    this.drawBg();
    // create the audio context early (suspended until first tap) so voice clips decode in advance
    unlockAudio(); loadVoices();

    // shade the left side so the wordmark reads on any court
    const shadeG = this.add.graphics().setDepth(2);
    shadeG.fillGradientStyle(0x07080d, 0x07080d, 0x07080d, 0x07080d, 0.92, 0, 0.92, 0);
    shadeG.fillRect(0, 0, W * 0.62, H);

    // portrait in a slanted panel on the right
    const x0p = W * 0.5, x1p = W * 0.43;
    const poly = [{ x: x0p, y: 0 }, { x: W, y: 0 }, { x: W, y: H }, { x: x1p, y: H }];
    const panel = this.add.graphics().setDepth(3);
    panel.fillGradientStyle(0x0d1630, 0x14204a, 0x07080d, 0x0b1430, 0.92);
    panel.fillPoints(poly, true);
    const lines = this.add.graphics().setDepth(3);
    for (let i = 0; i < 22; i++) {
      lines.fillStyle(0x36e2ff, 0.05 + Math.random() * 0.1);
      lines.fillRect(x1p + Math.random() * (W - x1p), Math.random() * H, 60 + Math.random() * 220, 1 + Math.random() * 2);
    }
    const maskG = this.make.graphics({}, false);
    maskG.fillStyle(0xffffff); maskG.fillPoints(poly, true);
    const mask = maskG.createGeometryMask();
    lines.setMask(mask);
    const por = this.add.image(W * 0.76 + 60, H + 16, 'p_ace').setOrigin(0.5, 1).setDepth(4);
    por.setScale((H * 1.02) / por.height);
    por.setMask(mask);
    por.setAlpha(0);
    this.tweens.add({ targets: por, x: W * 0.76, alpha: 1, duration: 700, ease: 'Cubic.Out', delay: 120 });
    this.tweens.add({ targets: por, y: H + 6, duration: 2600, yoyo: true, repeat: -1, ease: 'Sine.InOut' });
    this.tweens.add({ targets: lines, x: -40, duration: 4000, yoyo: true, repeat: -1, ease: 'Sine.InOut' });
    const edge = this.add.graphics().setDepth(5);
    edge.fillStyle(0x36e2ff, 1);
    edge.fillPoints([{ x: x0p - 10, y: 0 }, { x: x0p, y: 0 }, { x: x1p, y: H }, { x: x1p - 10, y: H }], true);

    // wordmark
    const x0 = 64;
    const mk = (txt: string, y: number, col: string, delay: number) => {
      const shadow = this.add.text(x0 + 6, y + 6, txt, { fontFamily: 'Anton', fontSize: '150px', color: '#36e2ff' }).setDepth(4).setAlpha(0);
      const t = this.add.text(x0, y, txt, { fontFamily: 'Anton', fontSize: '150px', color: col }).setDepth(5).setAlpha(0);
      for (const o of [shadow, t]) {
        o.setSkewX?.(-0.18);
        o.x -= 60;
        this.tweens.add({ targets: o, x: o.x + 60, alpha: o === shadow ? 0.85 : 1, duration: 520, ease: 'Expo.Out', delay });
      }
    };
    mk('OVER', 40, '#f4f6fb', 0);
    mk('HEAD', 186, '#f4f6fb', 90);

    this.add.text(x0 + 4, 368, '2 V 2  ·  RALLY POINT TO 11', { fontFamily: 'Barlow Condensed', fontStyle: '600', fontSize: '22px', color: '#8c95ad' }).setDepth(5).setLetterSpacing(3);

    // court picker
    this.add.text(x0 + 4, 418, 'COURT', { fontFamily: 'Barlow Condensed', fontStyle: '800', fontSize: '18px', color: '#5d6680' }).setDepth(5).setLetterSpacing(4);
    let tx = x0 + 2;
    ORDER.forEach((id) => {
      const t = this.add.text(tx, 442, COURT_NAMES[id], { fontFamily: 'Anton', fontSize: '40px', color: '#f4f6fb' })
        .setDepth(5).setPadding(4, 6, 12, 10).setInteractive({ useHandCursor: true });
      t.on('pointerdown', () => { this.pick(id); });
      this.tabs.push(t);
      tx += t.width + 18;
    });
    this.bar = this.add.rectangle(0, 500, 10, 5, 0x36e2ff).setOrigin(0, 0.5).setDepth(5);
    this.refreshTabs(false);

    // play slab
    const px = x0 + 2, py = 560;
    const slab = this.add.graphics().setDepth(5);
    const drawSlab = (hot: boolean) => {
      slab.clear();
      slab.fillStyle(hot ? 0xffffff : 0x36e2ff, 1);
      slab.fillPoints([{ x: px + 18, y: py }, { x: px + 300, y: py }, { x: px + 282, y: py + 76 }, { x: px, y: py + 76 }], true);
    };
    drawSlab(false);
    const play = this.add.text(px + 150, py + 38, 'PLAY', { fontFamily: 'Anton', fontSize: '46px', color: '#07080d' }).setOrigin(0.5).setDepth(6);
    const hit = this.add.zone(px, py, 300, 76).setOrigin(0).setInteractive({ useHandCursor: true }).setDepth(7);
    this.tweens.add({ targets: play, scale: 1.05, duration: 700, yoyo: true, repeat: -1, ease: 'Sine.InOut' });
    hit.on('pointerdown', () => drawSlab(true));
    hit.on('pointerout', () => drawSlab(false));
    hit.on('pointerup', () => this.start());
    this.input.keyboard?.on('keydown-ENTER', () => this.start());
    this.input.keyboard?.on('keydown-SPACE', () => this.start());

    // difficulty: two words, the chosen one lit, with a one-line explanation
    const dx = px + 330;
    this.add.text(dx, py - 2, 'MODE', { fontFamily: 'Barlow Condensed', fontStyle: '800', fontSize: '16px', color: '#5d6680' }).setDepth(5).setLetterSpacing(4);
    const diffTabs = (['easy', 'normal'] as Diff[]).map((d, i) => this.add.text(dx + i * 118, py + 18, d.toUpperCase(), {
      fontFamily: 'Anton', fontSize: '34px', color: '#f4f6fb',
    }).setDepth(5).setPadding(2, 4, 10, 6).setInteractive({ useHandCursor: true }));
    const diffNote = this.add.text(dx, py + 66, '', { fontFamily: 'Barlow Condensed', fontStyle: '600', fontSize: '16px', color: '#8c95ad' }).setDepth(5);
    const showDiff = () => {
      diffTabs.forEach((t, i) => t.setAlpha((i === 0) === (this.diff === 'easy') ? 1 : 0.35));
      diffNote.setText(this.diff === 'easy' ? 'Ren runs to the ball, slow-mo on spikes' : 'You move Ren yourself, no slow-mo');
    };
    diffTabs.forEach((t, i) => t.on('pointerdown', () => {
      unlockAudio(); sfx.ui();
      this.diff = i === 0 ? 'easy' : 'normal';
      try { localStorage.setItem('overhead.diff', this.diff); } catch { /* ignore */ }
      showDiff();
    }));
    showDiff();

    this.add.text(px + 4, py + 92, 'STICK moves Ren  ·  BUMP receives\nHold SPIKE, slide to aim, release to jump',
      { fontFamily: 'Barlow Condensed', fontStyle: '600', fontSize: '17px', color: '#8c95ad', wordWrap: { width: 300 }, lineSpacing: 2 }).setDepth(5);

    // sound toggle, top right
    const snd = this.add.text(W - 28, 24, '', { fontFamily: 'Barlow Condensed', fontStyle: '800', fontSize: '18px', color: '#f4f6fb' })
      .setOrigin(1, 0).setDepth(8).setLetterSpacing(3).setPadding(10, 8, 10, 8).setInteractive({ useHandCursor: true });
    const upd = () => snd.setText(muted ? 'SOUND OFF' : 'SOUND ON').setAlpha(muted ? 0.5 : 0.9);
    upd();
    snd.on('pointerdown', () => { unlockAudio(); setMuted(!muted); upd(); });
  }

  drawBg() {
    this.bg?.destroy(); this.net?.destroy();
    const L = makeLayout(this.scale.width);
    this.bg = drawCourt(this, this.court, L);
    this.net = drawNet(this, this.court, L).setDepth(1);
  }

  pick(id: CourtId) {
    if (id === this.court) return;
    unlockAudio(); sfx.ui();
    this.court = id;
    try { localStorage.setItem('overhead.court', id); } catch { /* ignore */ }
    this.drawBg();
    this.refreshTabs(true);
    this.cameras.main.flash(160, 255, 255, 255, false);
  }

  refreshTabs(anim: boolean) {
    const i = ORDER.indexOf(this.court);
    this.tabs.forEach((t, k) => t.setAlpha(k === i ? 1 : 0.38));
    const t = this.tabs[i];
    const to = { x: t.x + 4, width: t.width - 16 };
    if (anim) this.tweens.add({ targets: this.bar, ...to, duration: 220, ease: 'Cubic.Out' });
    else { this.bar.x = to.x; this.bar.width = to.width; }
  }

  start() {
    unlockAudio();
    loadVoices();
    sfx.ui();
    const el = document.documentElement as any;
    try {
      if (!document.fullscreenElement && el.requestFullscreen && matchMedia('(pointer: coarse)').matches) {
        el.requestFullscreen({ navigationUI: 'hide' }).then(() => (screen.orientation as any)?.lock?.('landscape').catch(() => {})).catch(() => {});
      }
    } catch { /* not supported */ }
    setTimeout(() => say('ann_title', { force: true }), 350);
    this.cameras.main.fadeOut(220, 7, 8, 13);
    this.cameras.main.once('camerafadeoutcomplete', () => this.scene.start('game', { court: this.court, diff: this.diff }));
  }
}
