import Phaser from 'phaser';
import { BALL_R, CHARS, CharDef, CourtId, DEPTH, FLOOR, G_BALL, G_PLAYER, H, KMH, Layout, ZTOL, depthScale, groundY, makeLayout, zOffset, zx } from '../config';
import { drawCourt, drawNet, LOOKS } from '../court';
import { drawFigure, handPoint, Pose, PState } from '../figure';
import { Fx } from '../fx';
import { hasSprites, SpriteFigure } from '../sprites';
import { sfx, unlockAudio } from '../sfx';
import { say, sayOne } from '../voice';
import { buzz, rumble } from '../haptics';

type Team = 0 | 1;

interface Player extends Pose {
  team: Team;
  z: number;
  vz: number;
  homeZ: number;
  targetZ: number;
  human: boolean;
  vy: number;
  grounded: boolean;
  homeX: number;
  targetX: number;
  speed: number;
  jumpV0: number;
  hitThisJump: boolean;
  swingT: number;          // >0 while swing anim plays
  actionT: number;         // bump/set pose timer
  actionPose: PState | null;
  jumpAt: number | null;   // AI scheduled jump (game time)
  aiPower: number;
  lastTouchAt: number;
}

interface Ball {
  x: number; y: number; vx: number; vy: number;
  z: number; vz: number;
  spin: number;
  trail: { x: number; y: number }[];   // screen space
  color: number;
  hot: number;             // 0..1 how "fast" the trail looks
  lastTeam: Team | null;
  lastHitter: Player | null;
  held: Player | null;
  scored: boolean;
}

type Next = 'pass' | 'set' | 'attack';
interface Plan { claim: Player | null; next: Next; setTo: Player | null; reactAt: number }

type Phase = 'serve' | 'live' | 'dead' | 'over' | 'paused';

const TARGET = 11;
const SWEET = 0.84;   // serve meter sweet spot (top of the swing)

export class GameScene extends Phaser.Scene {
  L!: Layout;
  court: CourtId = 'arena';
  look = LOOKS.arena;
  fx!: Fx;

  gt = 0;                 // game time (scaled)
  worldScale = 1;
  hitStop = 0;
  cutInActive = false;

  players: Player[] = [];
  human!: Player;
  mate!: Player;
  ball!: Ball;
  plans: [Plan, Plan] = [this.emptyPlan(), this.emptyPlan()];
  touches: [number, number] = [0, 0];

  phase: Phase = 'serve';
  prevPhase: Phase = 'serve';
  score: [number, number] = [0, 0];
  servingTeam: Team = 0;
  server!: Player;
  team1ServerIdx = 0;
  serveTossed = false;
  serveFloat = false;
  serveAiAt = 0;
  receivedClean = false;
  deadUntil = 0;
  rallyCount = 0;
  stats = { topSpeed: 0, aces: 0, elites: 0, kills: 0 };

  // input
  moveId = -1; anchorX = 0; anchorY = 0; moveDx = 0; moveDy = 0;
  actId = -1; pressing = false; pressReal = 0; charging = false; charge = 0; bumpBuffer = 0; bumpUsed = false;
  bumpId = -1;                    // pointer holding the BUMP button
  serveCharging = false; serveT = 0; serveCharge = 0; servePerfect = false;
  gCtl!: Phaser.GameObjects.Graphics;
  ctl = { stickX: 0, stickY: 0, spikeX: 0, spikeY: 0, bumpX: 0, bumpY: 0 };
  ctlText: Phaser.GameObjects.Text[] = [];
  bumpFlash = 0; spikeFlash = 0;
  // aiming: slide the thumb while holding SPIKE
  pressX = 0; pressY = 0; aimDx = 0; aimDy = 0; aimOn = false;
  lockedAim: { x: number; z: number } | null = null;
  // timing
  bumpPressAt = -9;
  spikeNow = 0;
  lungeT = 0; lungeVx = 0; lungeVz = 0;
  keys!: { [k: string]: Phaser.Input.Keyboard.Key };
  keyAct = false;

  // display
  gPlayers!: Phaser.GameObjects.Graphics;
  gBall!: Phaser.GameObjects.Graphics;
  gTrail!: Phaser.GameObjects.Graphics;
  gShadow!: Phaser.GameObjects.Graphics;
  gUi!: Phaser.GameObjects.Graphics;
  scoreT: Phaser.GameObjects.Text[] = [];
  hintL!: Phaser.GameObjects.Container;
  hintR!: Phaser.GameObjects.Container;
  serveHint!: Phaser.GameObjects.Text;
  pauseBtn!: Phaser.GameObjects.Zone;
  pauseLayer: Phaser.GameObjects.Container | null = null;
  figs: (SpriteFigure | null)[] = [];
  lastReal = 0.016;

  constructor() { super('game'); }

  emptyPlan(): Plan { return { claim: null, next: 'pass', setTo: null, reactAt: 0 }; }

  diff: 'easy' | 'normal' = 'easy';
  init(data: { court?: CourtId; diff?: 'easy' | 'normal' }) {
    this.court = data.court ?? 'arena';
    this.diff = data.diff ?? 'easy';
    this.look = LOOKS[this.court];
    this.gt = 0; this.worldScale = 1; this.hitStop = 0; this.cutInActive = false;
    this.score = [0, 0]; this.servingTeam = 0; this.team1ServerIdx = 0;
    this.stats = { topSpeed: 0, aces: 0, elites: 0, kills: 0 };
    this.rallyCount = 0; this.pauseLayer = null; this.cutInWaiters = [];
    this.moveId = -1; this.actId = -1; this.pressing = false; this.charging = false; this.charge = 0;
  }

  create() {
    const W = this.scale.width;
    this.L = makeLayout(W);
    this.fx = new Fx(this);
    this.cameras.main.fadeIn(260, 7, 8, 13);

    drawCourt(this, this.court, this.L);
    drawNet(this, this.court, this.L);
    this.gShadow = this.add.graphics().setDepth(7);
    this.gPlayers = this.add.graphics().setDepth(10);
    this.gTrail = this.add.graphics().setDepth(18);
    this.gBall = this.add.graphics().setDepth(20);
    this.gUi = this.add.graphics().setDepth(50);

    const { netX } = this.L;
    const mk = (def: CharDef, team: Team, x: number, z: number, human = false): Player => ({
      def, team, human, x, y: FLOOR, z, vz: 0, homeZ: z, targetZ: z, vx: 0, vy: 0, grounded: true, facing: team === 0 ? 1 : -1,
      state: 'idle', t: Math.random(), runPhase: 0, charge: 0, swing: 0, airVy: 0,
      homeX: x, targetX: x, speed: human ? 560 : 470, jumpV0: 1000, hitThisJump: false, swingT: 0,
      actionT: 0, actionPose: null, jumpAt: null, aiPower: 0.7, lastTouchAt: -9,
    });
    this.human = mk(CHARS.ace, 0, netX - 300, DEPTH * 0.6, true);
    this.mate = mk(CHARS.setter, 0, netX - 150, DEPTH * 0.35);
    const rival = mk(CHARS.rival, 1, netX + 320, DEPTH * 0.6);
    const wall = mk(CHARS.wall, 1, netX + 160, DEPTH * 0.35);
    this.mate.homeX = netX - 150;
    rival.homeX = netX + 330; wall.homeX = netX + 170;
    this.players = [this.human, this.mate, rival, wall];
    this.figs = this.players.map(p => hasSprites(this, p.def) ? new SpriteFigure(this, p.def) : null);

    this.ball = { x: 0, y: 0, vx: 0, vy: 0, z: DEPTH / 2, vz: 0, spin: 0, trail: [], color: 0xffffff, hot: 0, lastTeam: null, lastHitter: null, held: null, scored: false };

    this.buildHud();
    this.setupInput();
    this.startServe();
  }

  // ---------------------------------------------------------------- HUD
  buildHud() {
    const W = this.L.W;
    const col = (c: number) => '#' + c.toString(16).padStart(6, '0');
    const mkNum = (x: number, c: number, o: number) => this.add.text(x, 18, '0', {
      fontFamily: 'Anton', fontSize: '62px', color: col(c), stroke: '#07080d', strokeThickness: 8,
    }).setOrigin(o, 0).setDepth(52);
    this.scoreT = [mkNum(W / 2 - 22, CHARS.ace.color, 1), mkNum(W / 2 + 22, CHARS.rival.color, 0)];
    const nm = (x: number, txt: string, o: number) => this.add.text(x, 92, txt, {
      fontFamily: 'Barlow Condensed', fontStyle: '800', fontSize: '15px', color: '#ffffff', stroke: '#07080d', strokeThickness: 4,
    }).setOrigin(o, 0).setDepth(52).setLetterSpacing(3).setAlpha(0.85);
    nm(W / 2 - 24, 'REN  YUKI', 1);
    nm(W / 2 + 24, 'KAEDE  DOMA', 0);

    // pause: two bars, top right
    const pb = this.add.graphics().setDepth(52);
    pb.fillStyle(0x07080d, 0.45); pb.fillCircle(W - 44, 44, 24);
    pb.fillStyle(0xffffff, 0.9); pb.fillRect(W - 52, 34, 5, 20); pb.fillRect(W - 41, 34, 5, 20);
    this.pauseBtn = this.add.zone(W - 76, 12, 64, 64).setOrigin(0).setInteractive().setDepth(53);
    this.pauseBtn.on('pointerdown', (_p: any, _x: any, _y: any, e: any) => { e?.stopPropagation?.(); this.togglePause(); });

    // on-screen controls: stick bottom-left, BUMP + SPIKE bottom-right
    this.ctl = { stickX: 124, stickY: H - 116, spikeX: W - 124, spikeY: H - 120, bumpX: W - 300, bumpY: H - 82 };
    this.gCtl = this.add.graphics().setDepth(55);
    const lbl = (x: number, y: number, t: string, size: number) => this.add.text(x, y, t, {
      fontFamily: 'Anton', fontSize: `${size}px`, color: '#ffffff',
    }).setOrigin(0.5).setDepth(56).setAlpha(0.8);
    this.ctlText = [lbl(this.ctl.spikeX, this.ctl.spikeY, 'SPIKE', 30), lbl(this.ctl.bumpX, this.ctl.bumpY, 'BUMP', 24)];
    const cap = (x: number, y: number, t: string) => this.add.text(x, y, t, {
      fontFamily: 'Barlow Condensed', fontStyle: '600', fontSize: '15px', color: '#ffffff', stroke: '#07080d', strokeThickness: 4,
    }).setOrigin(0.5).setDepth(56).setAlpha(0.7);
    this.hintL = this.add.container(0, 0, [cap(this.ctl.stickX + 40, this.ctl.stickY - 98, this.diff === 'easy' ? 'Ren runs to the ball. Drag to take over' : 'Drag to move Ren. BUMP lunges for close balls')]).setDepth(56);
    this.hintR = this.add.container(0, 0, [cap(this.ctl.spikeX - 90, this.ctl.spikeY - 116, 'Press when the ring around the ball closes. Slide on SPIKE to aim')]).setDepth(56);
    this.serveHint = this.add.text(W / 2, 150, '', {
      fontFamily: 'Barlow Condensed', fontStyle: '800', fontSize: '22px', color: '#ffffff', stroke: '#07080d', strokeThickness: 5,
    }).setOrigin(0.5).setDepth(52).setLetterSpacing(3);
  }

  refreshScore(pop: Team | null) {
    this.scoreT[0].setText(String(this.score[0]));
    this.scoreT[1].setText(String(this.score[1]));
    if (pop !== null) {
      const t = this.scoreT[pop];
      t.setScale(1.6);
      this.tweens.add({ targets: t, scale: 1, duration: 260, ease: 'Back.Out' });
    }
  }

  // ---------------------------------------------------------------- input
  setupInput() {
    const W = this.L.W;
    this.input.addPointer(3);
    this.input.on('pointerdown', (p: Phaser.Input.Pointer) => {
      unlockAudio();
      if (this.phase === 'paused' || this.phase === 'over') return;
      if (p.x > W - 90 && p.y < 90) return;
      if (p.x < W * 0.5) {
        if (this.moveId === -1) { this.moveId = p.id; this.anchorX = p.x; this.anchorY = p.y; this.moveDx = 0; this.moveDy = 0; }
        return;
      }
      // right half: whichever button is closer (generous, so a thumb never misses)
      const c = this.ctl;
      const dS = Math.hypot(p.x - c.spikeX, p.y - c.spikeY) / 1.25;
      const dB = Math.hypot(p.x - c.bumpX, p.y - c.bumpY);
      if (dB < dS) { if (this.bumpId === -1) { this.bumpId = p.id; this.bumpDown(); } }
      else if (this.actId === -1) { this.actId = p.id; this.pressX = p.x; this.pressY = p.y; this.aimDx = 0; this.aimDy = 0; this.aimOn = false; this.spikeDown(); }
    });
    this.input.on('pointermove', (p: Phaser.Input.Pointer) => {
      if (p.id === this.actId) {
        this.aimDx = p.x - this.pressX; this.aimDy = p.y - this.pressY;
        if (Math.hypot(this.aimDx, this.aimDy) > 16) this.aimOn = true;
        return;
      }
      if (p.id !== this.moveId) return;
      // floating stick: the anchor follows the thumb once it passes the rim
      let dx = p.x - this.anchorX, dy = p.y - this.anchorY;
      const lim = 70, d = Math.hypot(dx, dy);
      if (d > lim) { this.anchorX = p.x - dx / d * lim; this.anchorY = p.y - dy / d * lim; dx = dx / d * lim; dy = dy / d * lim; }
      this.moveDx = dx; this.moveDy = dy;
    });
    const up = (p: Phaser.Input.Pointer) => {
      if (p.id === this.moveId) { this.moveId = -1; this.moveDx = 0; this.moveDy = 0; }
      if (p.id === this.actId) { this.actId = -1; this.spikeUp(); }
      if (p.id === this.bumpId) { this.bumpId = -1; }
    };
    this.input.on('pointerup', up);
    this.input.on('pointerupoutside', up);

    const kb = this.input.keyboard!;
    this.keys = kb.addKeys('LEFT,RIGHT,UP,DOWN,A,D,W,S,SPACE,J,K,ESC,P') as any;
    kb.on('keydown-J', () => { unlockAudio(); this.bumpDown(); });
    kb.on('keydown-SPACE', () => this.keyDown());
    kb.on('keydown-K', () => this.keyDown());
    kb.on('keyup-SPACE', () => this.keyUp());
    kb.on('keyup-K', () => this.keyUp());
    kb.on('keydown-ESC', () => this.togglePause());
    kb.on('keydown-P', () => this.togglePause());
  }
  keyDown() { if (this.keyAct || this.phase === 'paused') return; this.keyAct = true; unlockAudio(); this.spikeDown(); }
  keyUp() { if (!this.keyAct) return; this.keyAct = false; this.spikeUp(); }

  humanServing() { return this.phase === 'serve' && this.server === this.human && this.ball.held === this.human; }

  /** BUMP: a short buffered window, so pressing a touch early still counts. On serve: safe float serve. */
  bumpDown() {
    if (this.phase === 'paused' || this.phase === 'over') return;
    this.bumpFlash = 0.15;
    if (this.humanServing() && !this.serveTossed) {
      this.serveCharging = false;
      this.tossServe(this.human);
      this.serveFloat = true;
      return;
    }
    this.bumpBuffer = 0.3;
    this.bumpPressAt = this.gt;
    buzz('light');
    this.tryLunge();
  }

  /** If the ball is about to arrive just out of reach, Ren lunges or dives for it. */
  tryLunge() {
    const h = this.human, b = this.ball;
    if (!h.grounded || this.phase !== 'live' || this.sideOf(b.x) !== 0 && b.vx > 0) return;
    const pr = this.predict(FLOOR - 50 * h.def.height, 0.6);
    if (pr.t > 0.45) return;
    const tx = pr.x - 16 * h.def.height, dx = tx - h.x, dz = pr.z - h.z;
    if (Math.abs(dx) < 18 && Math.abs(dz) < 10) return;
    if (Math.abs(dx) > 150 || Math.abs(dz) > 60) return;
    const t = Math.max(0.12, Math.min(0.22, pr.t));
    this.lungeT = t; this.lungeVx = dx / t; this.lungeVz = dz / t;
    if (Math.hypot(dx, dz * 2) > 60) { h.actionPose = 'dive'; h.actionT = t + 0.2; }
  }

  /** SPIKE: hold to charge. On serve the meter swings, release in the bright band for a perfect serve. */
  spikeDown() {
    if (this.phase === 'paused' || this.phase === 'over') return;
    this.pressing = true; this.pressReal = 0;
    if (this.humanServing() && !this.serveTossed) {
      this.serveCharging = true; this.serveT = 0; this.serveCharge = 0;
      sfx.charge();
      return;
    }
    if (this.human.grounded && this.phase === 'live') { this.charging = true; this.charge = 0; sfx.charge(); }
  }

  /** Where a slide on SPIKE points: left/right = short/deep, up/down = far/near side. */
  aimTarget(): { x: number; z: number } | null {
    if (!this.aimOn) return null;
    const { netX, courtR } = this.L;
    const kx = Phaser.Math.Clamp(this.aimDx / 90, -1, 1), kz = Phaser.Math.Clamp(this.aimDy / 70, -1, 1);
    const mid = (netX + 70 + courtR - 40) / 2, half = (courtR - 40 - (netX + 70)) / 2;
    return { x: mid + kx * half, z: DEPTH / 2 + kz * (DEPTH / 2 - 10) };
  }

  spikeUp() {
    const h = this.human;
    if (!this.pressing) return;
    this.pressing = false;
    this.lockedAim = this.aimTarget();
    this.aimOn = false;
    if (this.serveCharging) {
      this.serveCharging = false;
      this.autoJumpServe(this.serveCharge, this.serveCharge >= SWEET);
      return;
    }
    if (this.charging) {
      this.charging = false;
      if (h.grounded) this.jump(h, Math.max(0.15, this.charge));
    }
    this.charge = 0;
  }

  /** Toss and time the jump for the player, so the serve is one press. */
  autoJumpServe(power: number, perfect: boolean) {
    const h = this.human;
    this.servePerfect = perfect;
    this.tossServe(h, true);
    const v0 = 1080;
    const tApex = v0 / G_PLAYER;
    const tBall = Math.sqrt(2 * (this.ball.y - this.serveApexY) / G_BALL);
    h.jumpAt = this.gt + Math.max(0, tBall - tApex) + (perfect ? 0 : (Math.random() - 0.5) * 0.12 * (1 - power));
    h.aiPower = power;
    h.jumpV0 = v0;
  }

  togglePause() {
    if (this.phase === 'over') return;
    if (this.phase === 'paused') {
      this.phase = this.prevPhase;
      this.pauseLayer?.destroy(); this.pauseLayer = null;
      return;
    }
    this.prevPhase = this.phase; this.phase = 'paused';
    const W = this.L.W;
    const dim = this.add.rectangle(0, 0, W, H, 0x07080d, 0.78).setOrigin(0);
    const t = this.add.text(W / 2, H / 2 - 90, 'PAUSED', { fontFamily: 'Anton', fontSize: '80px', color: '#f4f6fb' }).setOrigin(0.5);
    const mkBtn = (y: number, label: string, fn: () => void, main: boolean) => {
      const b = this.add.text(W / 2, y, label, {
        fontFamily: 'Anton', fontSize: '40px', color: main ? '#07080d' : '#f4f6fb', backgroundColor: main ? '#36e2ff' : undefined,
      }).setOrigin(0.5).setPadding(36, 10, 36, 12).setInteractive({ useHandCursor: true });
      b.on('pointerup', fn);
      return b;
    };
    const resume = mkBtn(H / 2 + 20, 'RESUME', () => this.togglePause(), true);
    const quit = mkBtn(H / 2 + 110, 'QUIT TO TITLE', () => this.scene.start('title'), false);
    this.pauseLayer = this.add.container(0, 0, [dim, t, resume, quit]).setDepth(200);
  }

  // ---------------------------------------------------------------- rally flow
  startServe() {
    const { courtL, courtR } = this.L;
    this.phase = 'serve';
    this.plans = [this.emptyPlan(), this.emptyPlan()];
    this.touches = [0, 0];
    this.serveTossed = false; this.serveFloat = false; this.receivedClean = false; this.serveCharging = false; this.servePerfect = false; this.lockedAim = null;
    const b = this.ball;
    b.scored = false; b.trail = []; b.lastTeam = null; b.lastHitter = null; b.hot = 0; b.vx = 0; b.vy = 0;

    for (const p of this.players) { p.vx = 0; p.vy = 0; p.vz = 0; p.z = p.homeZ; p.grounded = true; p.y = FLOOR; p.jumpAt = null; p.hitThisJump = false; p.swingT = 0; p.actionT = 0; p.actionPose = null; p.state = 'idle'; }
    if (this.servingTeam === 0) {
      this.server = this.human;
      this.human.x = courtL - 40; this.human.z = DEPTH * 0.55;
      this.mate.x = this.L.netX - 150;
      this.serveHint.setText('HOLD SPIKE, RELEASE IN THE WHITE BAND FOR A PERFECT SERVE  ·  BUMP FOR A SAFE SERVE').setAlpha(this.rallyCount < 4 ? 0.9 : 0);
    } else {
      const opp = this.players.filter(p => p.team === 1);
      this.server = opp[this.team1ServerIdx % 2];
      this.server.x = courtR + 40; this.server.z = DEPTH * 0.5;
      const other = opp.find(p => p !== this.server)!;
      other.x = this.L.netX + 170;
      this.human.x = this.L.netX - 330; this.mate.x = this.L.netX - 150;
      this.serveAiAt = this.gt + 1.0 + Math.random() * 0.5;
      this.serveHint.setText('');
    }
    for (const p of this.players) { p.targetX = p.x; p.targetZ = p.z; }
    this.server.facing = this.server.team === 0 ? 1 : -1;
    b.held = this.server;
    this.placeHeldBall();
  }

  placeHeldBall() {
    const p = this.ball.held!;
    const crouch = p === this.human && this.serveCharging ? 1 - 0.08 * this.serveCharge : 1;
    this.ball.x = p.x + p.facing * 24 * p.def.height;
    this.ball.y = p.y - 60 * p.def.height * crouch;
    this.ball.z = p.z + 4;
  }

  serveApexY = FLOOR - 352;
  tossServe(p: Player, jump = false) {
    const b = this.ball;
    b.held = null;
    this.serveTossed = true;
    // a jump serve tosses to where the hand will peak; a float toss stays low
    this.serveApexY = jump ? FLOOR - 118 * p.def.height - 1080 * 1080 / (2 * G_PLAYER) + 8 : FLOOR - 250;
    b.vx = p.facing * 12;
    b.vz = 0;
    b.vy = -Math.sqrt(2 * G_BALL * (b.y - this.serveApexY));
    sfx.toss();
    this.serveHint.setAlpha(0);
  }

  scorePoint(winner: Team, reason: string) {
    if (this.ball.scored || this.phase !== 'live' && this.phase !== 'serve') return;
    this.ball.scored = true;
    this.phase = 'dead';
    this.rallyCount++;
    const ace = winner === this.servingTeam && !this.receivedClean && reason !== 'fault';
    this.score[winner]++;
    this.refreshScore(winner);
    sfx.whistle();
    buzz(winner === 0 ? 'medium' : 'light');
    const W = this.L.W;
    if (this.rallyCount >= 3) this.tweens.add({ targets: [this.hintL, this.hintR], alpha: 0, duration: 600 });

    // reactions
    for (const p of this.players) {
      p.actionPose = p.team === winner ? 'cheer' : 'slump';
      p.actionT = 1.3;
    }
    const prevServer = this.servingTeam;
    this.servingTeam = winner;
    if (winner === 1 && prevServer === 0) this.team1ServerIdx++;

    const [a, b] = this.score;
    const over = (a >= TARGET || b >= TARGET) && Math.abs(a - b) >= 2 || a >= 15 || b >= 15;
    const winnerSide = winner === 0 ? 'BLUE' : 'EMBER';

    const after = () => {
      if (over) { this.finish(); return; }
      const mp = (Math.max(a, b) >= TARGET - 1) && a !== b;
      if (mp) { this.fx.banner('MATCH POINT', a > b ? CHARS.ace.color : CHARS.rival.color); say('ann_matchpoint', { force: true }); }
      this.deadUntil = this.gt + (mp ? 1.6 : 0.9);
    };

    if (ace) {
      if (winner === 0) this.stats.aces++;
      const srv = this.server;
      this.deadUntil = this.gt + 99;
      this.time.delayedCall(260, () => this.cutIn(srv, 'SERVE ACE', `${srv.def.name}  ·  ${winner === 0 ? 'NO TOUCH' : 'UNTOUCHABLE'}`, () => after()));
      sayOne([`${srv.def.voice}_ace`], { force: true });
    } else {
      if (!over) {
        const label = reason === 'out' ? 'OUT' : reason === 'fault' ? 'FAULT' : reason === 'net' ? 'NET' : 'POINT';
        this.fx.banner(label, winner === 0 ? CHARS.ace.color : CHARS.rival.color, `${winnerSide} ${a}  ·  ${b}`);
      }
      // the losing side's ace sometimes grumbles; the winner sometimes taunts
      if (Math.random() < 0.45) {
        if (winner === 1) sayOne(['kaede_taunt', 'doma_block', 'ren_miss']);
        else sayOne(['yuki_nice', 'ren_ready', 'kaede_miss']);
      }
      this.deadUntil = this.gt + 99;
      this.time.delayedCall(over ? 300 : 1200, after);
    }
    void W;
  }

  finish() {
    this.phase = 'over';
    const W = this.L.W;
    const won = this.score[0] > this.score[1];
    say('ann_game', { force: true });
    const c = won ? CHARS.ace : CHARS.rival;
    this.cutIn(won ? this.human : this.players[2], won ? 'GAME' : 'DEFEAT', `${this.score[0]}  ·  ${this.score[1]}`, () => {
      const dim = this.add.rectangle(0, 0, W, H, 0x07080d, 0.86).setOrigin(0).setDepth(150);
      const head = this.add.text(70, 80, won ? 'YOU WIN' : 'YOU LOSE', { fontFamily: 'Anton', fontSize: '110px', color: won ? '#36e2ff' : '#ff5a2a' }).setDepth(151);
      const sc = this.add.text(76, 222, `${this.score[0]}  –  ${this.score[1]}`, { fontFamily: 'Anton', fontSize: '56px', color: '#f4f6fb' }).setDepth(151);
      const st = this.add.text(78, 320, [
        `TOP SPEED      ${Math.round(this.stats.topSpeed)} KM/H`,
        `SPIKE KILLS    ${this.stats.kills}`,
        `ELITE HITS      ${this.stats.elites}`,
        `SERVE ACES     ${this.stats.aces}`,
      ].join('\n'), { fontFamily: 'Barlow Condensed', fontStyle: '800', fontSize: '26px', color: '#c3c9d9', lineSpacing: 10 }).setDepth(151).setLetterSpacing(2);
      if (this.textures.exists(c.portrait)) {
        const por = this.add.image(W + 40, H, c.portrait).setOrigin(1, 1).setDepth(150.5);
        por.setScale(H * 0.95 / por.height).setAlpha(0);
        this.tweens.add({ targets: por, x: W - 10, alpha: 1, duration: 500, ease: 'Cubic.Out' });
      }
      const mkBtn = (x: number, label: string, fn: () => void, main: boolean) => {
        const b = this.add.text(x, H - 120, label, {
          fontFamily: 'Anton', fontSize: '38px', color: main ? '#07080d' : '#f4f6fb', backgroundColor: main ? '#36e2ff' : '#1a2034',
        }).setPadding(30, 10, 30, 12).setDepth(152).setInteractive({ useHandCursor: true });
        b.on('pointerup', fn);
        return b;
      };
      const again = mkBtn(76, 'REMATCH', () => this.scene.restart({ court: this.court, diff: this.diff }), true);
      mkBtn(again.x + again.width + 18, 'COURTS', () => this.scene.start('title'), false);
      for (const o of [dim, head, sc, st]) { o.setAlpha(0); this.tweens.add({ targets: o, alpha: 1, duration: 300 }); }
    });
  }

  // ---------------------------------------------------------------- physics helpers
  sideOf(x: number): Team { return x < this.L.netX ? 0 : 1; }

  /** Simulate ball forward until it is descending through yLevel (or lands). */
  predict(yLevel: number, maxT = 3): { x: number; z: number; t: number } {
    let { x, y, vx, vy } = this.ball;
    const { z, vz } = this.ball;
    const dt = 1 / 90;
    for (let t = 0; t < maxT; t += dt) {
      vy += G_BALL * dt; x += vx * dt; y += vy * dt;
      if (vy > 0 && y >= yLevel) return { x, z: z + vz * t, t };
    }
    return { x, z: z + vz * maxT, t: maxT };
  }

  /** Launch so the ball peaks at apexY, then falls to (tx, ty). */
  launchArc(tx: number, ty: number, apexY: number, tz: number = this.ball.z) {
    const b = this.ball;
    apexY = Math.min(apexY, b.y - 20, ty - 20);
    const vy = -Math.sqrt(2 * G_BALL * (b.y - apexY));
    const tUp = -vy / G_BALL;
    const tDown = Math.sqrt(2 * Math.max(1, ty - apexY) / G_BALL);
    b.vy = vy;
    b.vx = (tx - b.x) / (tUp + tDown);
    b.vz = (Phaser.Math.Clamp(tz, 6, DEPTH - 6) - b.z) / (tUp + tDown);
  }

  bumpPoint(p: Player) { return { x: p.x + p.facing * 16 * p.def.height, y: p.y - 50 * p.def.height }; }
  setPoint(p: Player) { return { x: p.x + p.facing * 6, y: p.y - 116 * p.def.height }; }

  ballSpeed() { return Math.hypot(this.ball.vx, this.ball.vy); }

  /** Registers a touch. Returns false if it's a fault. */
  touch(p: Player): boolean {
    const b = this.ball;
    if (b.lastTeam !== p.team) { this.touches[p.team] = 0; this.touches[1 - p.team as Team] = 0; }
    this.touches[p.team]++;
    if (b.lastHitter === p && b.lastTeam === p.team && this.gt - p.lastTouchAt > 0.05) {
      // double contact
      this.scorePoint(1 - p.team as Team, 'fault');
      return false;
    }
    if (this.touches[p.team] > 3) { this.scorePoint(1 - p.team as Team, 'fault'); return false; }
    b.lastTeam = p.team; b.lastHitter = p; b.color = p.def.color;
    p.lastTouchAt = this.gt;
    if (p.team !== this.servingTeam) this.receivedClean = true;
    return true;
  }

  // ---------------------------------------------------------------- actions
  jump(p: Player, charge: number) {
    if (!p.grounded) return;
    p.grounded = false;
    p.vy = -(p.human ? 820 + 330 * charge : p.jumpV0);
    p.jumpV0 = -p.vy;
    p.hitThisJump = false;
    p.charge = charge;
    p.swingT = 0;
    if (p.human) p.vx *= 0.6;
  }

  doBump(p: Player) {
    const b = this.ball;
    const inSpeed = this.ballSpeed();
    // defensive success on hard-driven balls (AI only; the human's timing is the test)
    if (!p.human && inSpeed > 1100 && b.lastTeam !== p.team) {
      const elite = b.hot > 0.95;
      let chance = elite ? 0.22 : Phaser.Math.Clamp(1.05 - (inSpeed - 1100) / 900, 0.3, 0.95);
      if (this.diff === 'easy' && b.lastTeam === 0) chance *= 0.8;
      if (Math.random() > chance) { this.shank(p); return; }
    }
    if (!this.touch(p)) return;
    const { netX } = this.L;
    const dir = p.team === 0 ? 1 : -1;
    const plan = this.plans[p.team];
    const t = this.touches[p.team];
    let err = (inSpeed > 1100 ? 70 : 24) * (Math.random() * 2 - 1);
    if (p.human) {
      const early = this.gt - this.bumpPressAt;           // how long before contact the press came
      const k = early < 0.1 ? 0.25 : early < 0.2 ? 0.7 : 1.4;
      err *= k;
      this.judge(early < 0.1 ? 'PERFECT' : early < 0.2 ? 'GOOD' : 'EARLY', early < 0.1 ? 0xffffff : early < 0.2 ? p.def.color : 0xffb04a);
    }
    const mate = this.players.find(o => o.team === p.team && o !== p)!;

    if (t >= 3 || (p.human && t === 2)) {
      // send it over
      this.freeBallOver(p);
      plan.claim = null;
    } else if (p.team === 0 && !p.human && t === 1) {
      // teammate digs straight to Ren as an attack ball
      const tx = Phaser.Math.Clamp(this.human.x, netX - 330, netX - 90);
      this.launchArc(tx + err * 0.5, FLOOR - 300, 200, this.human.z + err * 0.2);
      plan.claim = this.human; plan.next = 'attack';
    } else {
      // pass to the setter spot
      const sx = netX - dir * 120 + err;
      this.launchArc(sx, mate.y - 116 * mate.def.height, 210 + Math.random() * 30, DEPTH * 0.5 + err * 0.3);
      plan.claim = mate; plan.next = 'set'; plan.setTo = p;
    }
    p.actionPose = 'bump'; p.actionT = 0.28;
    sfx.bump();
    if (p.human) buzz('light');
    this.fx.tap(this.bsx(), this.bsy(), p.def.color);
    this.fx.speed(this.bsx(), this.bsy(), inSpeed * KMH * 0.55 + 18, p.def.color, false);
    b.hot = 0.2;
  }

  shank(p: Player) {
    const b = this.ball;
    if (!this.touch(p)) return;
    const away = p.team === 0 ? -1 : 1;
    b.vx = away * (380 + Math.random() * 380);
    b.vy = -(260 + Math.random() * 300);
    b.vz = (Math.random() < 0.5 ? -1 : 1) * (60 + Math.random() * 140);
    p.actionPose = 'dive'; p.actionT = 0.6;
    this.plans[p.team].claim = null;
    this.receivedClean = false; // a shank isn't a clean reception
    sfx.bump();
    this.fx.tap(this.bsx(), this.bsy(), 0xffffff);
    if (p.def.voice === 'doma') say('doma_grunt');
  }

  doSet(p: Player) {
    if (!this.touch(p)) return;
    const b = this.ball;
    const { netX } = this.L;
    const plan = this.plans[p.team];
    const target = plan.setTo && plan.setTo !== p ? plan.setTo : this.players.find(o => o.team === p.team && o !== p)!;
    const hitY = FLOOR - 300;
    let tx: number;
    if (target.human) tx = Phaser.Math.Clamp(target.x, netX - 320, netX - 80);
    else tx = netX + (p.team === 1 ? 1 : -1) * (110 + Math.random() * 120);
    const tz = target.human ? target.z : Phaser.Math.Clamp(target.z + (Math.random() - 0.5) * 30, 15, DEPTH - 15);
    this.launchArc(tx, hitY, 190 + Math.random() * 25, tz);
    plan.claim = target; plan.next = 'attack'; plan.setTo = null;
    p.actionPose = 'set'; p.actionT = 0.3;
    sfx.set();
    this.fx.tap(this.bsx(), this.bsy(), p.def.color);
    this.fx.speed(this.bsx(), this.bsy() - 10, this.ballSpeed() * KMH * 0.5, p.def.color, false);
    if (p.def.voice === 'yuki' && Math.random() < 0.55) say('yuki_go');
    if (!target.human) this.scheduleAttack(target);
  }

  scheduleAttack(p: Player) {
    // where will the ball be at the AI's hand height at jump apex?
    const v0 = p.jumpV0 = 990 + Math.random() * 60;
    const apexRise = v0 * v0 / (2 * G_PLAYER);
    const hitY = FLOOR - 118 * p.def.height - apexRise;
    const pr = this.predict(hitY);
    p.targetX = pr.x - p.facing * 10 * p.def.height;
    p.targetZ = pr.z;
    const tApex = v0 / G_PLAYER;
    p.jumpAt = this.gt + pr.t - tApex + (Math.random() - 0.5) * 0.08;
    p.aiPower = 0.5 + Math.random() * 0.45;
  }

  freeBallOver(p: Player) {
    const { netX, courtL, courtR } = this.L;
    const tx = p.team === 0 ? netX + 120 + Math.random() * (courtR - netX - 200) : netX - 120 - Math.random() * (netX - courtL - 200);
    this.launchArc(tx, FLOOR, Math.min(this.ball.y - 60, this.L.netTop - 120 - Math.random() * 60), 15 + Math.random() * (DEPTH - 30));
    this.plans[p.team].claim = null;
  }

  /** Spike (also used for jump serves). */
  spike(p: Player, serve = false) {
    const b = this.ball;
    if (!serve && !this.touch(p)) return;
    if (serve) { b.lastTeam = p.team; b.lastHitter = p; b.color = p.def.color; p.lastTouchAt = this.gt; this.touches = [0, 0]; }
    const { netX, courtL, courtR, netTop } = this.L;
    const dir = p.team === 0 ? 1 : -1;

    let q = 1 - Phaser.Math.Clamp(Math.abs(p.vy) / (p.jumpV0 * 0.55), 0, 1); // 1 = at apex
    if (serve && p.human) q = this.servePerfect ? 1 : Math.min(q, 0.55 + 0.3 * p.charge);
    const charge = p.human ? p.charge : p.aiPower;
    const power = 0.3 + 0.7 * charge;
    const perfect = q > 0.78;
    const elite = perfect && charge >= 0.85 && (p.human || Math.random() < 0.35);
    let spd = (serve ? 760 : 950) + (serve ? 620 : 850) * power * (0.55 + 0.45 * q);
    if (elite) spd *= 1.12;

    // aim at the biggest gap in the other court
    const lo = dir > 0 ? netX + 60 : courtL + 30, hi = dir > 0 ? courtR - 30 : netX - 60;
    const defenders = this.players.filter(o => o.team !== p.team);
    let best = (lo + hi) / 2, bestZ = DEPTH / 2, bestD = -1;
    for (let i = 0; i <= 10; i++) for (let j = 0; j <= 4; j++) {
      const x = lo + (hi - lo) * (i / 10), z = 10 + (DEPTH - 20) * (j / 4);
      const d = Math.min(...defenders.map(o => Math.hypot(o.x - x, (o.z - z) * 2.4))) + Math.random() * 60;
      if (d > bestD) { bestD = d; best = x; bestZ = z; }
    }
    if (p.human && this.lockedAim) { best = this.lockedAim.x; bestZ = this.lockedAim.z; }
    let tx = best + (1 - q) * (Math.random() * 2 - 1) * 110 * (p.human ? 1 : 0.7);
    const tz = Phaser.Math.Clamp(bestZ + (1 - q) * (Math.random() * 2 - 1) * 40, -4, DEPTH + 4);
    if (p.human) { this.judgeSpike(p, q); this.lockedAim = null; }
    // keep it over the net: push deeper if the line would clip the tape
    for (let k = 0; k < 30; k++) {
      const ty = FLOOR;
      const t = Math.hypot(tx - b.x, ty - b.y) / spd;
      const aimY = ty - 0.5 * G_BALL * t * t;
      const ux = (tx - b.x), uy = (aimY - b.y);
      const s = (netX - b.x) / ux;
      const yAtNet = b.y + uy * s + 0.5 * G_BALL * Math.pow(s * t, 2);
      if (s <= 0 || s >= 1 || yAtNet < netTop - BALL_R - 6) break;
      tx += dir * 22;
    }
    const t = Math.hypot(tx - b.x, FLOOR - b.y) / spd;
    const aimY = FLOOR - 0.5 * G_BALL * t * t;
    const ang = Math.atan2(aimY - b.y, tx - b.x);
    b.vx = Math.cos(ang) * spd; b.vy = Math.sin(ang) * spd;
    b.vz = (tz - b.z) / Math.max(0.15, (tx - b.x) / b.vx);
    b.hot = elite ? 1 : Phaser.Math.Clamp((spd - 800) / 1000, 0.3, 0.9);
    this.plans[p.team].claim = null;
    p.swingT = 0.001; p.hitThisJump = true;
    this.figs[this.players.indexOf(p)]?.flash();

    const kmh = spd * KMH;
    if (p.team === 0) this.stats.topSpeed = Math.max(this.stats.topSpeed, kmh);
    // reaction delay for the other side
    this.plans[1 - p.team as Team].reactAt = this.gt + (elite ? 0.26 : 0.12 + (1 - power) * 0.04);

    // --- juice
    this.hitStop = elite ? 0.2 : 0.05 + power * 0.07;
    this.fx.impact(this.bsx(), this.bsy(), p.def.color, elite ? 1 : power * 0.85);
    this.fx.flash(elite ? 0.7 : 0.18 + power * 0.25);
    this.cameras.main.shake(elite ? 320 : 140 + power * 120, elite ? 0.02 : 0.004 + power * 0.009);
    this.fx.speed(this.bsx(), this.bsy(), kmh, p.def.color, true);
    sfx.spike(elite ? 1 : power);
    if (p.team === 0) { if (elite) rumble(160); else buzz(power > 0.6 ? 'heavy' : 'medium'); }
    else if (elite) buzz('medium');

    if (elite) {
      if (p.team === 0) this.stats.elites++;
      this.time.delayedCall(elite ? 200 : 0, () => {
        this.cutIn(p, 'ELITE', `${p.def.name}  ·  ${Math.round(kmh)} KM/H`, () => {});
      });
      say(`${p.def.voice}_elite`, { force: true });
    } else if (kmh > 205 && Math.random() < 0.5) {
      this.time.delayedCall(250, () => say('ann_spike'));
    }
  }

  cutInWaiters: (() => void)[] = [];
  cutIn(p: Player, word: string, sub: string, done: () => void) {
    // never stack two cut-ins: if one is playing, just run the follow-up when it ends
    if (this.cutInActive) { this.cutInWaiters.push(done); return; }
    this.cutInActive = true;
    sfx.cutin();
    this.fx.cutIn(p.def, word, sub, p.team, () => {
      this.cutInActive = false;
      done();
      const w = this.cutInWaiters.splice(0);
      w.forEach(fn => fn());
    });
  }

  // ---------------------------------------------------------------- update
  update(_t: number, deltaMs: number) {
    const real = Math.min(deltaMs / 1000, 1 / 20);
    this.lastReal = real;
    if (this.phase === 'paused') { this.draw(); return; }

    // time control: cut-ins slow the world, hit-stop freezes it
    let targetScale = this.cutInActive ? 0.06 : 1;
    if (!this.cutInActive && this.diff === 'easy' && this.phase === 'live') {
      const h = this.human, hp = handPoint(h), b = this.ball;
      if (!h.grounded && !h.hitThisJump && Math.hypot(b.x - hp.x, b.y - hp.y) < 150 && this.zNear(h, 2)) targetScale = 0.4;
    }
    this.worldScale += (targetScale - this.worldScale) * Math.min(1, real * (this.cutInActive ? 30 : 9));
    let dt = real * this.worldScale;
    if (this.hitStop > 0) { this.hitStop -= real; dt = 0; }

    this.updateInput(real);
    if (dt > 0) {
      const steps = Math.ceil(dt / (1 / 240));
      const h = dt / steps;
      for (let i = 0; i < steps; i++) this.step(h);
    }
    this.draw();
  }

  updateInput(real: number) {
    const h = this.human;
    let kx = 0, kz = 0;
    if (this.keys.LEFT.isDown || this.keys.A.isDown) kx -= 1;
    if (this.keys.RIGHT.isDown || this.keys.D.isDown) kx += 1;
    if (this.keys.UP.isDown || this.keys.W.isDown) kz -= 1;
    if (this.keys.DOWN.isDown || this.keys.S.isDown) kz += 1;
    if (this.pressing) this.pressReal += real;
    if (this.charging) {
      if (!h.grounded || this.phase !== 'live') this.charging = false;
      else this.charge = Math.min(1, this.charge + real / 0.65);
    }
    if (this.serveCharging) {
      // the meter swings up and back down: catch it near the top
      this.serveT += real;
      const ph = (this.serveT / 1.1) % 2;
      this.serveCharge = ph < 1 ? ph : 2 - ph;
    }
    this.bumpFlash = Math.max(0, this.bumpFlash - real);
    const stick = this.moveId !== -1 ? Phaser.Math.Clamp(this.moveDx / 60, -1, 1) : kx;
    const stickZ = this.moveId !== -1 ? Phaser.Math.Clamp(this.moveDy / 60, -1, 1) : kz;
    (h as any).stick = stick;
    (h as any).stickZ = stickZ;
  }

  step(dt: number) {
    this.gt += dt;
    const b = this.ball;
    const { netX, courtL, courtR, netTop, W } = this.L as any;

    if (this.phase === 'dead' && this.gt > this.deadUntil) this.startServe();

    // --- players
    for (const p of this.players) {
      p.t += dt;
      if (p.actionT > 0) { p.actionT -= dt; if (p.actionT <= 0) p.actionPose = null; }
      if (p.swingT > 0) p.swingT += dt;

      if (p.human) this.humanMove(p, dt);
      else this.aiThink(p, dt);

      // integrate
      if (!p.grounded) {
        p.vy += G_PLAYER * dt;
        p.y += p.vy * dt;
        p.x += p.vx * dt;
        if (p.y >= FLOOR) { p.y = FLOOR; p.vy = 0; p.grounded = true; p.actionPose = p.actionPose ?? 'land'; if (!p.actionT) p.actionT = 0.16; p.swingT = 0; p.charge = 0; }
      }
      const minX = p.team === 0 ? courtL - 120 : netX + 22;
      const maxX = p.team === 0 ? netX - 22 : courtR + 120;
      p.x = Phaser.Math.Clamp(p.x, minX, maxX);

      // whiff: started falling without a hit
      if (!p.grounded && p.vy > 160 && !p.hitThisJump && p.swingT === 0 && p.jumpV0 > 0) p.swingT = 0.001;
    }

    // --- serve handling
    if (this.phase === 'serve') {
      if (b.held) {
        this.placeHeldBall();
        if (b.held !== this.human && this.gt > this.serveAiAt) this.aiServe(b.held);
        return;
      }
    }

    // --- ball
    if (!b.held) {
      b.vy += G_BALL * dt;
      const px = b.x;
      b.x += b.vx * dt; b.y += b.vy * dt; b.z += b.vz * dt;
      b.spin += (b.vx / BALL_R) * dt;

      // net
      const crossed = (px - netX) * (b.x - netX) <= 0;
      if (crossed && b.y + BALL_R > netTop - 2 && b.y < FLOOR) {
        if (b.y < netTop + 4) {
          // tape: pop up and dribble on
          b.vy = -Math.abs(b.vy) * 0.25 - 140; b.vx *= 0.45;
        } else {
          b.x = netX - Math.sign(b.vx) * (BALL_R + 5);
          b.vx = -b.vx * 0.22; b.vy *= 0.5;
          sfx.net();
          this.cameras.main.shake(90, 0.003);
        }
      }
      // crossing into a side: hand that team a fresh plan
      if (this.sideOf(px) !== this.sideOf(b.x) && (this.phase === 'live')) {
        const to = this.sideOf(b.x);
        this.onBallCrosses(to);
      }

      // floor
      if (b.y + BALL_R >= FLOOR + 8) {
        b.y = FLOOR + 8 - BALL_R;
        const impactV = Math.abs(b.vy);
        if (!b.scored && (this.phase === 'live' || this.phase === 'serve')) {
          const inCourt = b.x >= courtL - 6 && b.x <= courtR + 6 && b.z >= -8 && b.z <= DEPTH + 8;
          const winner: Team = inCourt ? (1 - this.sideOf(b.x)) as Team : (b.lastTeam === null ? (1 - this.servingTeam) as Team : (1 - b.lastTeam) as Team);
          if (inCourt && b.lastHitter && b.lastHitter.team === winner && b.hot > 0.3 && winner === 0) this.stats.kills++;
          this.fx.floorHit(b.x + zx(b.z), groundY(b.z), this.court === 'beach' ? 0xe8cf9a : 0xffffff, Math.min(1, impactV / 1400));
          if (impactV > 900) this.cameras.main.shake(120, 0.006);
          this.scorePoint(winner, inCourt ? 'in' : 'out');
        }
        sfx.floor();
        b.vy = -impactV * 0.42; b.vx *= 0.6; b.vz *= 0.6;
        if (Math.abs(b.vy) < 60) b.vy = 0;
      }
      if (b.x < -80 || b.x > W + 80) {
        if (!b.scored) this.scorePoint(b.lastTeam === null ? (1 - this.servingTeam) as Team : (1 - b.lastTeam) as Team, 'out');
        b.vx = 0;
      }
      b.hot = Math.max(0, b.hot - dt * 0.25);

      // trail
      b.trail.push({ x: b.x + zx(b.z), y: b.y + zOffset(b.z) });
      if (b.trail.length > 42) b.trail.shift();
    }

    // --- serve in flight (tossed, not yet hit)
    if (this.phase === 'serve' && this.serveTossed && !b.held) {
      const s = this.server;
      if (s.human) {
        const hp = handPoint(s);
        if (this.serveFloat && s.grounded && b.vy > 0 && b.y >= s.y - 128 && Math.abs(b.x - s.x) < 60) {
          // float serve
          b.lastTeam = s.team; b.lastHitter = s; b.color = s.def.color; s.lastTouchAt = this.gt;
          const tx = netX + 180 + Math.random() * (courtR - netX - 240);
          this.launchArc(tx, FLOOR, netTop - 110, 15 + Math.random() * (DEPTH - 30));
          s.actionPose = 'set'; s.actionT = 0.25;
          sfx.set();
          this.fx.speed(this.bsx(), this.bsy(), this.ballSpeed() * KMH, s.def.color, false);
          this.beginLive();
        } else if (!s.grounded && !s.hitThisJump && Math.hypot(b.x - hp.x, b.y - hp.y) < 70 && this.zNear(s, 1.3)) {
          this.spike(s, true);
          this.beginLive();
        } else if (b.y > FLOOR - 40) {
          this.scorePoint(1, 'fault');
        }
      } else {
        const hp = handPoint(s);
        if (!s.grounded && !s.hitThisJump && Math.hypot(b.x - hp.x, b.y - hp.y) < 58 && this.zNear(s)) { this.spike(s, true); this.beginLive(); }
        else if (b.y > FLOOR - 40) this.scorePoint(0, 'fault');
      }
      return;
    }

    if (this.phase !== 'live') return;

    // --- contacts
    // human
    const h = this.human;
    if (this.bumpBuffer > 0) this.bumpBuffer -= dt;
    if (h.grounded && this.bumpBuffer > 0 && this.sideOf(b.x) === 0) {
      const bp = this.bumpPoint(h);
      const ez = this.diff === 'easy';
      if (Math.hypot(b.x - bp.x, b.y - bp.y) < (ez ? 92 : 78) && this.zNear(h, ez ? 1.8 : 1.4) && b.lastHitter !== h) {
        this.bumpBuffer = 0; this.bumpUsed = true; this.charging = false; this.charge = 0;
        this.doBump(h);
      }
    }
    if (!h.grounded && !h.hitThisJump) {
      const hp = handPoint(h);
      if (Math.hypot(b.x - hp.x, b.y - hp.y) < (this.diff === 'easy' ? 74 : 60) && this.zNear(h, this.diff === 'easy' ? 1.8 : 1.4) && b.x < netX + 10) this.spike(h);
    }
    // AI
    for (const p of this.players) {
      if (p.human) continue;
      const plan = this.plans[p.team];
      if (plan.claim !== p || this.sideOf(b.x) !== p.team || !this.zNear(p)) continue;
      if (plan.next === 'attack') {
        if (!p.grounded && !p.hitThisJump) {
          const hp = handPoint(p);
          if (Math.hypot(b.x - hp.x, b.y - hp.y) < 60) this.spike(p);
        } else if (p.grounded && p.jumpAt === null && b.vy > 0) {
          // missed the jump timing: just bump it over
          const bp = this.bumpPoint(p);
          if (Math.hypot(b.x - bp.x, b.y - bp.y) < 64) this.doBump(p);
        }
      } else if (plan.next === 'set') {
        const sp = this.setPoint(p);
        if (b.vy > 0 && Math.hypot(b.x - sp.x, b.y - sp.y) < 56) this.doSet(p);
        else {
          const bp = this.bumpPoint(p);
          if (b.vy > 0 && Math.hypot(b.x - bp.x, b.y - bp.y) < 50) this.doBump(p);
        }
      } else {
        const bp = this.bumpPoint(p);
        if (Math.hypot(b.x - bp.x, b.y - bp.y) < 66 && (b.vy > 0 || this.ballSpeed() > 900)) this.doBump(p);
      }
    }
  }

  bsx() { return this.ball.x + zx(this.ball.z); }
  bsy() { return this.ball.y + zOffset(this.ball.z); }

  judge(text: string, color: number) {
    const h = this.human;
    this.fx.judge(h.x + zx(h.z) - 30, h.y + zOffset(h.z) - 185 * h.def.height, text, color);
  }

  judgeSpike(p: Player, q: number) {
    if (q > 0.78) this.judge('PERFECT', 0xffffff);
    else if (q > 0.45) this.judge('GOOD', p.def.color);
    else this.judge(p.vy < 0 ? 'EARLY' : 'LATE', 0xffb04a);
  }

  zNear(p: Player, k = 1) { return Math.abs(this.ball.z - p.z) < ZTOL * k; }

  beginLive() {
    this.phase = 'live';
    this.onBallCrosses(1 - this.server.team as Team);
    this.plans[1 - this.server.team as Team].reactAt = this.gt + 0.1;
  }

  onBallCrosses(to: Team) {
    const plan = this.plans[to];
    plan.next = 'pass';
    plan.setTo = null;
    const pr = this.predict(FLOOR - 52);
    const mine = this.players.filter(p => p.team === to);
    const d = (p: Player) => Math.hypot(p.x - pr.x, (p.z - pr.z) * 2.4);
    mine.sort((a, c) => d(a) - d(c));
    plan.claim = mine[0];
    this.touches[to] = 0;
    for (const p of this.players) if (p.team !== to) p.jumpAt = null;
    if (to === 0 && plan.claim === this.human && Math.random() < 0.3) sayOne(['yuki_mine']);
    if (to === 1 && plan.claim.def.voice === 'doma' && Math.random() < 0.25) say('doma_mine');
  }

  /** Where Ren should stand right now if the player isn't steering. */
  autoTarget(p: Player): { x: number; z: number } | null {
    const b = this.ball, { netX } = this.L;
    if (this.phase === 'serve') return this.server === p ? null : { x: netX - 330, z: DEPTH * 0.6 };
    if (this.phase !== 'live') return null;
    const plan = this.plans[0];
    if (plan.claim === p) {
      if (plan.next === 'attack') {
        // stand under where the ball will meet a medium-charge jump
        const v0 = 820 + 330 * 0.7, hitY = FLOOR - 118 * p.def.height - v0 * v0 / (2 * G_PLAYER);
        const pr = this.predict(hitY);
        return { x: Phaser.Math.Clamp(pr.x - 10 * p.def.height, this.L.courtL - 60, netX - 40), z: pr.z };
      }
      const pr = this.predict(FLOOR - 50 * p.def.height);
      return { x: Math.min(pr.x - 16 * p.def.height, netX - 30), z: pr.z };
    }
    // ball elsewhere: ready position (attack lane if our team has it, defence otherwise)
    const ours = this.sideOf(b.x) === 0 && b.lastTeam === 0;
    return ours ? { x: netX - 260, z: DEPTH * 0.5 } : { x: netX - 330, z: DEPTH * 0.6 };
  }

  humanMove(p: Player, dt: number) {
    const stick: number = (p as any).stick ?? 0;
    const stickZ: number = (p as any).stickZ ?? 0;
    const lock = this.phase === 'serve' && this.server === p;
    const manual = Math.hypot(stick, stickZ) > 0.2;
    const auto = this.diff === 'easy' && !manual;

    // scheduled serve jump
    if (p.jumpAt !== null && p.grounded && this.gt >= p.jumpAt) {
      p.jumpAt = null;
      p.vx = 0; p.vz = 0;
      const v0 = p.jumpV0;
      this.jump(p, p.aiPower);
      p.vy = -v0; p.jumpV0 = v0;
    }

    if (p.grounded) {
      const slow = this.charging ? 0.55 : 1;
      let wantX = 0, wantZ = 0;
      if (lock) { wantX = 0; wantZ = 0; }
      else if (this.lungeT > 0) {
        // committed lunge: ignore the stick for a moment
        this.lungeT -= dt;
        p.vx = this.lungeVx; p.vz = this.lungeVz;
        p.x += p.vx * dt; p.z = Phaser.Math.Clamp(p.z + p.vz * dt, -10, DEPTH + 10);
        return;
      }
      else if (manual) { wantX = stick * p.speed; wantZ = stickZ * p.speed * 0.6; }
      else if (auto) {
        const t = this.autoTarget(p);
        if (t) {
          const dx = t.x - p.x, dz = (t.z - p.z) * 1.6, d = Math.hypot(dx, dz);
          const sp = Math.min(p.speed * 0.95, d * 9);
          if (d > 2) { wantX = dx / d * sp; wantZ = dz / d * sp * 0.6; }
        }
      }
      p.vx += (wantX * slow - p.vx) * Math.min(1, dt * 14);
      p.vz += (wantZ * slow - p.vz) * Math.min(1, dt * 14);
      p.x += p.vx * dt;
      p.z = Phaser.Math.Clamp(p.z + p.vz * dt, -10, DEPTH + 10);
      p.facing = 1;
      p.runPhase += Math.hypot(p.vx, p.vz) * dt * 0.06;
    } else {
      if (manual) p.vx += (stick * p.speed * 0.5 - p.vx) * Math.min(1, dt * 3);
      p.z = Phaser.Math.Clamp(p.z + p.vz * dt, -10, DEPTH + 10);
    }
    p.charge = this.charging ? this.charge : (p.grounded ? 0 : p.charge);
  }

  aiThink(p: Player, dt: number) {
    const b = this.ball;
    const { netX } = this.L;
    const plan = this.plans[p.team];
    const dirToNet = p.team === 0 ? 1 : -1;
    p.facing = (p.team === 0 ? 1 : -1) as 1 | -1;
    const track = (yLevel: number, lead: number) => {
      const pr = this.predict(yLevel);
      p.targetX = pr.x - dirToNet * lead;
      p.targetZ = Phaser.Math.Clamp(pr.z, -6, DEPTH + 6);
    };

    if (this.phase === 'serve') {
      if (this.server === p) { p.targetX = p.x; p.targetZ = p.z; }
      else { p.targetX = p.homeX; p.targetZ = p.homeZ; }
    } else if (this.phase === 'live' && this.gt >= plan.reactAt) {
      if (plan.claim === p) {
        if (plan.next === 'attack') {
          // targets set by scheduleAttack; for a free ball fall back to tracking
          if (p.jumpAt === null && this.sideOf(b.x) === p.team && p.grounded) track(FLOOR - 50, 16);
        } else if (plan.next === 'set') track(FLOOR - 116 * p.def.height, 6);
        else track(FLOOR - 50, 16);
      } else {
        // supporting player: setter spot if our team has the ball, else base
        const ours = this.sideOf(b.x) === p.team || (plan.claim && plan.claim !== p);
        if (ours) { p.targetX = netX - dirToNet * 130; p.targetZ = DEPTH * 0.5; }
        else { p.targetX = p.homeX; p.targetZ = p.homeZ; }
      }
    } else if (this.phase === 'dead') {
      p.targetX = p.x; p.targetZ = p.z;
    }

    // scheduled attack jump
    if (p.jumpAt !== null && p.grounded) {
      if (this.gt >= p.jumpAt - 0.22) { p.actionPose = 'charge'; p.actionT = 0.05; p.charge = p.aiPower; }
      if (this.gt >= p.jumpAt) { p.jumpAt = null; this.jump(p, p.aiPower); p.vx = (p.targetX - p.x) * 1.2; p.vz = (p.targetZ - p.z) * 1.2; }
    }

    if (p.grounded) {
      const dx = p.targetX - p.x, dz = (p.targetZ - p.z) * 1.6;
      const d = Math.hypot(dx, dz) || 1;
      const sp = Math.min(p.speed, d * 8);
      p.vx += (dx / d * sp - p.vx) * Math.min(1, dt * 12);
      p.vz += (dz / d * sp * 0.6 - p.vz) * Math.min(1, dt * 12);
      if (d < 3) { p.vx *= 0.7; p.vz *= 0.7; }
      p.x += p.vx * dt;
      p.z = Phaser.Math.Clamp(p.z + p.vz * dt, -10, DEPTH + 10);
      p.runPhase += Math.hypot(p.vx, p.vz) * dt * 0.06;
    } else {
      p.z = Phaser.Math.Clamp(p.z + p.vz * dt, -10, DEPTH + 10);
    }
  }

  aiServe(p: Player) {
    if (!this.serveTossed) {
      this.tossServe(p);
      // jump timed for the toss apex area
      const v0 = p.jumpV0 = 980;
      const hitY = FLOOR - 118 * p.def.height - v0 * v0 / (2 * G_PLAYER);
      const pr = this.predict(hitY);
      p.aiPower = 0.35 + Math.random() * 0.5;
      p.jumpAt = this.gt + pr.t - v0 / G_PLAYER + (Math.random() - 0.5) * 0.05;
      p.targetX = p.x; p.targetZ = p.z;
    }
  }

  // ---------------------------------------------------------------- render
  draw() {
    const g = this.gPlayers, sh = this.gShadow, b = this.ball;
    g.clear(); sh.clear();
    const look = this.look;

    // landing marker for balls coming to our side
    if (this.phase === 'live' && !b.held) {
      const pr = this.predict(FLOOR + 8 - BALL_R, 2.5);
      if (this.sideOf(pr.x) === 0 && pr.x > this.L.courtL - 60) {
        const pulse = 0.5 + Math.sin(this.gt * 14) * 0.2;
        const mx = pr.x + zx(pr.z), my = groundY(pr.z);
        sh.lineStyle(2, 0xffffff, pulse);
        sh.strokeEllipse(mx, my, 46, 14);
        sh.fillStyle(CHARS.ace.color, 0.25 * pulse); sh.fillEllipse(mx, my, 46, 14);
        sh.lineStyle(2, 0xffffff, pulse * 0.6);
        sh.lineBetween(mx - 8, my, mx + 8, my); sh.lineBetween(mx, my - 3, mx, my + 3);
      }
    }

    // shadows
    for (const p of this.players) {
      const k = Phaser.Math.Clamp(1 - (FLOOR - p.y) / 400, 0.3, 1);
      sh.fillStyle(look.shadow, look.shadowA * k);
      const ds = depthScale(p.z);
      sh.fillEllipse(p.x + zx(p.z), groundY(p.z) + 2, 52 * k * p.def.height * ds, 13 * k * ds);
    }
    {
      const k = Phaser.Math.Clamp(1 - (FLOOR - b.y) / 600, 0.15, 1);
      sh.fillStyle(look.shadow, look.shadowA * k);
      sh.fillEllipse(b.x + zx(b.z), groundY(b.z) + 2, 28 * k, 9 * k);
    }

    // charge ring under the human
    const h = this.human;
    if (this.charging || this.serveCharging) {
      const c = this.serveCharging ? this.serveCharge : this.charge;
      const full = c >= 1;
      const rx = 42, ry = 13, cx = h.x + zx(h.z), cy = groundY(h.z) + 2;
      sh.lineStyle(3, 0xffffff, 0.25); sh.strokeEllipse(cx, cy, rx * 2, ry * 2);
      sh.lineStyle(full ? 6 : 4, h.def.color, 1);
      sh.beginPath();
      const segs = 48;
      for (let i = 0; i <= segs * c; i++) {
        const a = -Math.PI / 2 + (i / segs) * Math.PI * 2;
        const x = cx + Math.cos(a) * rx, y = cy + Math.sin(a) * ry;
        if (i === 0) sh.moveTo(x, y); else sh.lineTo(x, y);
      }
      sh.strokePath();
      if (full) {
        const pulse = 1 + Math.sin(this.time.now / 45) * 0.08;
        sh.fillStyle(h.def.color, 0.22); sh.fillEllipse(cx, cy, rx * 2.4 * pulse, ry * 2.4 * pulse);
        // rising energy ticks
        for (let i = 0; i < 6; i++) {
          const a = (this.time.now / 300 + i / 6) % 1;
          const ex = cx + Math.cos(i * 1.7) * rx * 0.9;
          sh.fillStyle(h.def.color, 1 - a);
          sh.fillRect(ex - 1.5, cy - a * 70, 3, 12);
        }
      }
    }

    // players
    for (const p of this.players) {
      let st: PState;
      if (p.actionPose && p.actionT > 0) st = p.actionPose;
      else if (!p.grounded) st = p.swingT > 0 ? 'spike' : 'jump';
      else if (p.human && this.charging) st = 'charge';
      else if (this.phase === 'serve' && this.server === p && p.grounded) st = this.serveTossed ? 'charge' : 'serve';
      else if (Math.hypot(p.vx, p.vz) > 40) st = 'run';
      else st = 'idle';
      if (p.state !== st) { p.state = st; if (st !== 'idle' && st !== 'run') p.t = 0; }
      p.swing = p.swingT > 0 ? Math.min(1, p.swingT / 0.16) : 0;
      p.airVy = p.vy;
      if (p.human) p.charge = this.charging ? this.charge : p.charge;
      const fig = this.figs[this.players.indexOf(p)];
      // screen pose: same pose, shifted to its depth on the floor
      const sp = { ...p, x: p.x + zx(p.z), y: p.y + zOffset(p.z) } as Pose;
      if (fig) fig.update(sp, this.lastReal, this.time.now, depthScale(p.z), 10 + p.z / DEPTH);
      else drawFigure(g, sp, look.ink);
    }

    // trail
    const tg = this.gTrail; tg.clear();
    const tr = b.trail;
    if (tr.length > 2 && !b.held) {
      const n = tr.length;
      const hot = b.hot;
      const glowW = 6 + hot * 22;
      for (let i = 1; i < n; i++) {
        const k = i / n;
        tg.lineStyle(glowW * k, b.color, 0.12 * k * (0.4 + hot));
        tg.lineBetween(tr[i - 1].x, tr[i - 1].y, tr[i].x, tr[i].y);
      }
      for (let i = 1; i < n; i++) {
        const k = i / n;
        tg.lineStyle((2 + hot * 9) * k, b.color, (0.25 + hot * 0.7) * k);
        tg.lineBetween(tr[i - 1].x, tr[i - 1].y, tr[i].x, tr[i].y);
      }
      if (hot > 0.5) for (let i = Math.floor(n * 0.6); i < n; i++) {
        const k = i / n;
        tg.lineStyle(2 * k, 0xffffff, 0.8 * k);
        tg.lineBetween(tr[i - 1].x, tr[i - 1].y, tr[i].x, tr[i].y);
      }
    }

    // ball (drawn at its depth)
    const bg = this.gBall; bg.clear();
    const bx = this.bsx(), by = this.bsy(), br = BALL_R * depthScale(b.z);
    bg.setDepth(10 + b.z / DEPTH + 0.03); this.gTrail.setDepth(10 + b.z / DEPTH + 0.02);
    bg.fillStyle(look.ink, 1); bg.fillCircle(bx, by, br + 2);
    bg.fillStyle(0xf7f5ee, 1); bg.fillCircle(bx, by, br);
    bg.lineStyle(2, b.hot > 0.4 ? b.color : 0x2f5fd0, 1);
    for (let i = 0; i < 3; i++) {
      const a = b.spin + i * (Math.PI * 2 / 3);
      bg.beginPath();
      bg.arc(bx + Math.cos(a) * br * 0.9, by + Math.sin(a) * br * 0.9, br * 0.95, a + Math.PI * 0.62, a + Math.PI * 1.38);
      bg.strokePath();
    }
    bg.fillStyle(0xffffff, 0.7); bg.fillCircle(bx - 4, by - 4, 3);
    if (b.hot > 0.6) { bg.fillStyle(b.color, 0.25); bg.fillCircle(bx, by, br + 8); }

    // drop line: ball to its shadow, so depth is readable
    const u = this.gUi; u.clear();
    if (!b.held && (this.phase === 'live' || this.phase === 'serve')) {
      const gx = b.x + zx(b.z), gy = groundY(b.z);
      const top = this.bsy() + BALL_R + 4;
      for (let y = top; y < gy - 6; y += 12) { u.lineStyle(2, 0xffffff, 0.28); u.lineBetween(gx, y, gx, Math.min(y + 6, gy - 6)); }
    }
    // Ren's reach ring: lights up when the ball is lined up in depth
    if (this.phase === 'live' && this.plans[0].claim === h && this.sideOf(b.x) === 0) {
      const ok = this.zNear(h, 1.4);
      const cx = h.x + zx(h.z), cy = groundY(h.z) + 2;
      sh.lineStyle(3, ok ? 0xffffff : h.def.color, ok ? 0.9 : 0.5);
      sh.strokeEllipse(cx, cy, 70, 20);
    }
    // timing rings: a ring around the ball that closes at the moment to press
    this.spikeNow = 0;
    const plan0 = this.plans[0];
    if (this.phase === 'live' && plan0.claim === h && !b.held) {
      const bx = this.bsx(), by = this.bsy();
      if (plan0.next !== 'attack') {
        const pr = this.predict(FLOOR - 50 * h.def.height, 1.2);
        if (pr.t < 0.9 && pr.t > 0) {
          const now = pr.t < 0.1;
          u.lineStyle(now ? 5 : 3, now ? 0xa98bff : 0xffffff, now ? 1 : 0.75);
          u.strokeCircle(bx, by, BALL_R + 6 + pr.t * 120);
        }
      } else if (h.grounded) {
        const c = this.charging ? Math.max(0.15, this.charge) : 0.7;
        const v0 = 820 + 330 * c;
        const hitY = FLOOR - 118 * h.def.height - v0 * v0 / (2 * G_PLAYER);
        const pr = this.predict(hitY, 2);
        const lead = pr.t - v0 / G_PLAYER;                  // seconds until the ideal release
        if (lead > -0.08 && lead < 1.1) {
          const now = Math.abs(lead) < 0.07;
          if (now) this.spikeNow = 1;
          u.lineStyle(now ? 6 : 3, now ? 0xffffff : 0x36e2ff, now ? 1 : 0.8);
          u.strokeCircle(bx, by, BALL_R + 6 + Math.max(0, lead) * 150);
        }
      }
    }
    // aim crosshair on the far court
    const aim = (this.actId !== -1 || this.keyAct) && this.aimOn ? this.aimTarget() : (!h.grounded || this.serveTossed) ? this.lockedAim : null;
    if (aim) {
      const ax = aim.x + zx(aim.z), ay = groundY(aim.z);
      u.lineStyle(3, 0x36e2ff, 0.9); u.strokeEllipse(ax, ay, 56, 16);
      u.lineStyle(2, 0xffffff, 0.9); u.lineBetween(ax - 34, ay, ax + 34, ay); u.lineBetween(ax, ay - 12, ax, ay + 12);
    }
    this.drawControls();
  }

  drawControls() {
    const g = this.gCtl; g.clear();
    const c = this.ctl, h = this.human, b = this.ball;
    // stick: resting base when idle, floating base under the thumb when held
    const held = this.moveId !== -1;
    const bx = held ? this.anchorX : c.stickX, by = held ? this.anchorY : c.stickY;
    g.fillStyle(0x07080d, held ? 0.28 : 0.14); g.fillCircle(bx, by, 64);
    g.lineStyle(2, 0xffffff, held ? 0.5 : 0.22); g.strokeCircle(bx, by, 64);
    g.fillStyle(0xffffff, held ? 0.5 : 0.25); g.fillCircle(bx + (held ? this.moveDx : 0), by + (held ? this.moveDy : 0), 24);

    // BUMP: pulses when a dig is coming to Ren
    let bumpCue = 0;
    if (this.phase === 'live' && this.plans[0].claim === h && this.plans[0].next !== 'attack' && this.sideOf(b.x) === 0) {
      const pr = this.predict(FLOOR - 50 * h.def.height, 1.2);
      if (pr.t < 0.45) bumpCue = 1 - pr.t / 0.45;
    }
    const bumpHeld = this.bumpId !== -1 || this.bumpFlash > 0;
    const BR = bumpHeld ? 56 : 60;
    g.fillStyle(bumpHeld ? 0xa98bff : 0x07080d, bumpHeld ? 0.45 : 0.22); g.fillCircle(c.bumpX, c.bumpY, BR);
    g.lineStyle(3, 0xa98bff, 0.5 + bumpCue * 0.5); g.strokeCircle(c.bumpX, c.bumpY, BR);
    if (bumpCue > 0) { g.lineStyle(4, 0xffffff, bumpCue * 0.85); g.strokeCircle(c.bumpX, c.bumpY, BR + (1 - bumpCue) * 18); }

    // SPIKE: charge ring around the button; serve meter with its sweet band
    const spikeHeld = this.actId !== -1 || this.keyAct;
    const R = spikeHeld ? 74 : 80;
    g.fillStyle(spikeHeld ? 0x36e2ff : 0x07080d, spikeHeld ? 0.32 : 0.22); g.fillCircle(c.spikeX, c.spikeY, R);
    g.lineStyle(3, 0x36e2ff, 0.55); g.strokeCircle(c.spikeX, c.spikeY, R);
    // aim pad: while held, a small dot shows where the thumb has slid
    if (spikeHeld && this.actId !== -1) {
      const ax = Phaser.Math.Clamp(this.aimDx, -90, 90) * 0.5, ay = Phaser.Math.Clamp(this.aimDy, -70, 70) * 0.5;
      g.fillStyle(0xffffff, this.aimOn ? 0.85 : 0.35); g.fillCircle(c.spikeX + ax, c.spikeY + ay, 9);
    }
    // "release now" flash on the button when the spike timing is right
    if (this.spikeNow > 0) { g.lineStyle(6, 0xffffff, this.spikeNow); g.strokeCircle(c.spikeX, c.spikeY, R + 22); }
    const arc = (from: number, to: number, w: number, col: number, a: number) => {
      g.lineStyle(w, col, a); g.beginPath();
      g.arc(c.spikeX, c.spikeY, R + 10, -Math.PI / 2 + from * Math.PI * 2, -Math.PI / 2 + to * Math.PI * 2, false);
      g.strokePath();
    };
    if (this.humanServing() || this.serveCharging) {
      arc(0, 1, 8, 0xffffff, 0.12);
      arc(SWEET, 1, 8, 0xffffff, 0.75);                       // sweet band
      if (this.serveCharging) arc(0, Math.max(0.01, this.serveCharge), 8, this.serveCharge >= SWEET ? 0xffffff : 0x36e2ff, 1);
    } else if (this.charging) {
      arc(0, Math.max(0.01, this.charge), 8, this.charge >= 1 ? 0xffffff : 0x36e2ff, 1);
    }
    this.ctlText[0].setScale(spikeHeld ? 0.94 : 1);
    this.ctlText[1].setScale(bumpHeld ? 0.92 : 1 + bumpCue * 0.08);
  }
}
