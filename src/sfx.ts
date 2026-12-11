// Small synthesized sound set. No audio files needed.
let ctx: AudioContext | null = null;
let master: GainNode | null = null;
export let muted = false;

export function unlockAudio() {
  if (!ctx) {
    const AC = (window as any).AudioContext || (window as any).webkitAudioContext;
    if (!AC) return;
    ctx = new AC();
    master = ctx!.createGain();
    master.gain.value = 0.55;
    master.connect(ctx!.destination);
  }
  if (ctx!.state === 'suspended') ctx!.resume().catch(() => {});
}

export function setMuted(m: boolean) {
  muted = m;
  if (master) master.gain.value = m ? 0 : 0.55;
}

let noiseBuf: AudioBuffer | null = null;
function noise(): AudioBuffer {
  if (!noiseBuf && ctx) {
    noiseBuf = ctx.createBuffer(1, ctx.sampleRate * 0.6, ctx.sampleRate);
    const d = noiseBuf.getChannelData(0);
    for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
  }
  return noiseBuf!;
}

function burst(dur: number, freq: number, q: number, vol: number, type: BiquadFilterType = 'bandpass') {
  if (!ctx || !master) return;
  const t = ctx.currentTime;
  const s = ctx.createBufferSource();
  s.buffer = noise();
  const f = ctx.createBiquadFilter();
  f.type = type; f.frequency.value = freq; f.Q.value = q;
  const g = ctx.createGain();
  g.gain.setValueAtTime(vol, t);
  g.gain.exponentialRampToValueAtTime(0.001, t + dur);
  s.connect(f); f.connect(g); g.connect(master);
  s.start(t); s.stop(t + dur + 0.02);
}

function tone(f0: number, f1: number, dur: number, vol: number, type: OscillatorType = 'sine', delay = 0) {
  if (!ctx || !master) return;
  const t = ctx.currentTime + delay;
  const o = ctx.createOscillator();
  o.type = type;
  o.frequency.setValueAtTime(f0, t);
  o.frequency.exponentialRampToValueAtTime(Math.max(20, f1), t + dur);
  const g = ctx.createGain();
  g.gain.setValueAtTime(0.0001, t);
  g.gain.exponentialRampToValueAtTime(vol, t + 0.008);
  g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  o.connect(g); g.connect(master);
  o.start(t); o.stop(t + dur + 0.02);
}

export const sfx = {
  bump() { tone(220, 140, 0.12, 0.35); burst(0.06, 900, 1.2, 0.25); },
  set() { tone(330, 260, 0.08, 0.22); burst(0.04, 1800, 2, 0.15); },
  spike(power: number) {
    burst(0.18 + power * 0.2, 2400, 0.7, 0.6 + power * 0.3, 'highpass');
    tone(160, 40, 0.25 + power * 0.2, 0.7);
    tone(90, 30, 0.35, 0.5 * power, 'triangle');
  },
  floor() { tone(120, 50, 0.2, 0.5); burst(0.1, 500, 1, 0.3); },
  net() { burst(0.2, 700, 3, 0.3); },
  whistle() { tone(2300, 2250, 0.18, 0.12, 'square'); tone(2300, 2250, 0.32, 0.12, 'square', 0.22); },
  charge() { tone(300, 900, 0.5, 0.06, 'sawtooth'); },
  cutin() { burst(0.5, 1200, 0.5, 0.35, 'lowpass'); tone(80, 300, 0.4, 0.25, 'sawtooth'); },
  toss() { tone(400, 600, 0.08, 0.1, 'triangle'); },
  ui() { tone(700, 900, 0.05, 0.12, 'triangle'); },
};

export function audioCtx() { return ctx; }
export function masterNode() { return master; }
