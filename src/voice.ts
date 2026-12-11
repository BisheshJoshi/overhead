import { audioCtx, masterNode } from './sfx';

// Voice clips live in src/assets/voice/<key>.mp3 (ElevenLabs takes, sliced).
// Any key without a file is simply skipped, so the game never depends on them.
const files = import.meta.glob('./assets/voice/*.mp3', { eager: true, query: '?url', import: 'default' }) as Record<string, string>;
const urls: Record<string, string> = {};
for (const [path, url] of Object.entries(files)) urls[path.split('/').pop()!.replace('.mp3', '')] = url;

const buffers: Record<string, AudioBuffer> = {};

// Inlined builds carry clips as data: URLs; decode those directly (some hosts block fetch).
function bytes(url: string): Promise<ArrayBuffer> {
  if (url.startsWith('data:')) {
    const b64 = url.slice(url.indexOf(',') + 1);
    const bin = atob(b64);
    const out = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
    return Promise.resolve(out.buffer);
  }
  return fetch(url).then(r => r.arrayBuffer());
}
let loading = false;
let current: AudioBufferSourceNode | null = null;
let lastAt = 0;

export function loadVoices() {
  const ctx = audioCtx();
  if (!ctx || loading) return;
  loading = true;
  for (const [k, url] of Object.entries(urls)) {
    bytes(url).then(b => ctx.decodeAudioData(b)).then(buf => { buffers[k] = buf; }).catch(() => {});
  }
}

/** Plays one line. Interrupts the previous line so calls never pile up. */
export function say(key: string, opts: { vol?: number; force?: boolean } = {}) {
  const ctx = audioCtx(), master = masterNode();
  const buf = buffers[key];
  if (!ctx || !master || !buf) return false;
  const now = performance.now();
  if (!opts.force && now - lastAt < 900) return false;
  lastAt = now;
  try { current?.stop(); } catch { /* already ended */ }
  const s = ctx.createBufferSource();
  s.buffer = buf;
  const g = ctx.createGain();
  g.gain.value = opts.vol ?? 1.1;
  s.connect(g); g.connect(master);
  s.start();
  current = s;
  return true;
}

export function hasVoice(key: string) { return !!urls[key]; }

/** Picks a random line from a set of keys that exist. */
export function sayOne(keys: string[], opts?: { vol?: number; force?: boolean }) {
  const have = keys.filter(k => urls[k]);
  if (!have.length) return false;
  return say(have[Math.floor(Math.random() * have.length)], opts);
}
