// Copyright (c) 2026 Le Nhon Studio <contact@lenhon.dev> — https://github.com/lenhonbp/pixijs-skill-vfx
// SPDX-License-Identifier: MIT
// Synthesizes a deterministic frost-sword-array + crystalline-shatter SFX for a V23 SkillSpec v2 and records its
// measured transient as the spec's lifecycle.impact.audio.syncAnchorMs. Distinct from thunder: shimmering metallic
// sword chimes and criss-cross blade whistles during pre-roll (kept strictly below half the shatter peak), a bright
// high-frequency glacial glass/crystal crack + cold-metal harmonic chord + tight sub-thud at the shatter transient,
// and sparkling ice-shard tinkle decay.
//   trigger_audio_timestamp = visual_event_time_ms - sfx.sync_anchor_ms + syncOffsetMs (19.44 ms on A15)
//
//   node showcase/scripts/synth-v23-frost.mjs staging/<skill>/<skill>.skill.v2.json [--cue frost-shatter] [--rate 32000]
//        [--preroll-ms 520] [--length-ms 2100] [--verify]
import { createHash } from 'node:crypto';
import { readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { basename, dirname, join, resolve } from 'node:path';

const args = process.argv.slice(2);
const opt = (k, d) => { const i = args.indexOf(k); return i < 0 ? d : args[i + 1]; };
const specPath = resolve(args.find(a => a.endsWith('.skill.v2.json')) ?? '');
const cue = opt('--cue', 'frost-shatter');
const rate = Number(opt('--rate', 32000));
const prerollMs = Number(opt('--preroll-ms', 520));
const lengthMs = Number(opt('--length-ms', 2100));
const verify = args.includes('--verify');
const SYNC_OFFSET_MS = 19.44;
if (!specPath.endsWith('.skill.v2.json')) throw Error('usage: synth-v23-frost.mjs <spec.skill.v2.json>');

let seed = 0x517cc1b7;
const rnd = () => {
  seed = (seed + 0x6d2b79f5) | 0;
  let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
};

function render() {
  const n = Math.round((lengthMs / 1000) * rate);
  const out = new Float64Array(n);
  const T = Math.round((prerollMs / 1000) * rate);
  const onePole = (fc) => 1 - Math.exp((-2 * Math.PI * fc) / rate);
  let hpPrev = 0, lpWind = 0, subPhase = 0;

  // Pre-roll blade-whistle accents (criss-cross barrage cues)
  const whistles = [0.18, 0.34, 0.5, 0.64, 0.76, 0.88];
  // Sparkling shard tinkle bursts after shatter
  const tinkles = Array.from({ length: 28 }, (_, k) => ({
    at: 0.015 + k * 0.032 + rnd() * 0.025,
    freq: 2400 + rnd() * 5200,
    amp: (0.28 + rnd() * 0.28) * Math.exp(-k / 16),
    decay: 0.022 + rnd() * 0.045,
  }));

  for (let i = 0; i < n; i++) {
    const w = rnd() * 2 - 1;
    const hp = w - hpPrev;
    hpPrev = w * 0.85;
    let s = 0;

    // Pre-roll: orbital crystalline wind + metallic sword-chime partials + rapid blade whistles (< 40% shatter peak)
    if (i < T) {
      const u = i / T;
      const tSec = i / rate;
      lpWind += onePole(900 + 3800 * u) * (hp - lpWind);
      s += lpWind * 0.12 * u;
      // Shimmering sword-array harmonic chime (1180 Hz + 2470 Hz + 3910 Hz)
      const chime = Math.sin(2 * Math.PI * 1180 * tSec) * 0.06
        + Math.sin(2 * Math.PI * 2470 * tSec) * 0.045
        + Math.sin(2 * Math.PI * 3910 * tSec) * 0.03;
      s += chime * (0.2 + 0.8 * u * u);
      for (const wp of whistles) {
        const dt = u - wp;
        if (dt >= 0 && dt < 0.09) {
          const lt = dt * (T / rate);
          const dur = 0.09 * (T / rate);
          const e = Math.sin((dt / 0.09) * Math.PI) * Math.exp(-dt / 0.04);
          // True linear chirp phase: instantaneous frequency sweeps 1900 Hz -> 4500 Hz (well below 16 kHz Nyquist).
          const phase = 2 * Math.PI * (1900 * lt + 1300 * ((lt * lt) / dur));
          s += Math.sin(phase) * 0.14 * e;
        }
      }
    }

    // Phase 3 Climax Shatter: razor crystalline transient + resonant ice-bell chord + tight glacial sub-thud
    if (i >= T) {
      const d = (i - T) / rate;
      // High-frequency crystal crack transient
      s += hp * Math.exp(-d / 0.014) * 1.35;
      s += w * Math.exp(-d / 0.035) * 0.62;
      // Cold-metal / crystal resonant chord (inharmonic glacial bell partials)
      const bell = Math.sin(2 * Math.PI * 1568 * d) * Math.exp(-d / 0.34) * 0.36
        + Math.sin(2 * Math.PI * 2349 * d) * Math.exp(-d / 0.26) * 0.32
        + Math.sin(2 * Math.PI * 3729 * d) * Math.exp(-d / 0.18) * 0.26
        + Math.sin(2 * Math.PI * 5580 * d) * Math.exp(-d / 0.11) * 0.18;
      s += bell;
      // Tight glacial sub-impact (140 -> 52 Hz, crisp decay, no thunder rumble)
      const fSub = 52 + 88 * Math.exp(-d / 0.055);
      subPhase += (2 * Math.PI * fSub) / rate;
      s += Math.sin(subPhase) * Math.exp(-d / 0.19) * 0.65;
      // Cascading ice-shard tinkles
      for (let k = 0; k < tinkles.length; k++) {
        const tk = tinkles[k];
        const td = d - tk.at;
        if (td >= 0 && td < 0.22) {
          s += Math.sin(2 * Math.PI * tk.freq * td) * tk.amp * Math.exp(-td / tk.decay);
        }
      }
    }
    out[i] = s;
  }

  // DC block + soft clip + normalise to -1 dBFS + 8 ms tail fade
  let prevX = 0, prevY = 0;
  for (let i = 0; i < n; i++) {
    const y = out[i] - prevX + 0.995 * prevY;
    prevX = out[i]; prevY = y;
    out[i] = Math.tanh(y * 1.15);
  }
  let peak = 0;
  for (let i = 0; i < n; i++) peak = Math.max(peak, Math.abs(out[i]));
  const g = Math.pow(10, -1 / 20) / (peak || 1);
  const fade = Math.round(0.008 * rate);
  const pcm = new Int16Array(n);
  for (let i = 0; i < n; i++) {
    const f = i >= n - fade ? (n - i) / fade : 1;
    pcm[i] = Math.max(-32767, Math.min(32767, Math.round(out[i] * g * f * 32767)));
  }
  return pcm;
}

function wav(pcm) {
  const b = Buffer.alloc(44 + pcm.length * 2);
  b.write('RIFF', 0); b.writeUInt32LE(36 + pcm.length * 2, 4); b.write('WAVE', 8); b.write('fmt ', 12);
  b.writeUInt32LE(16, 16); b.writeUInt16LE(1, 20); b.writeUInt16LE(1, 22); b.writeUInt32LE(rate, 24); b.writeUInt32LE(rate * 2, 28);
  b.writeUInt16LE(2, 32); b.writeUInt16LE(16, 34); b.write('data', 36); b.writeUInt32LE(pcm.length * 2, 40);
  for (let i = 0; i < pcm.length; i++) b.writeInt16LE(pcm[i], 44 + i * 2);
  return b;
}

export function measureAnchor(buf) {
  const sr = buf.readUInt32LE(24), n = buf.readUInt32LE(40) / 2;
  let peak = 0;
  for (let i = 0; i < n; i++) peak = Math.max(peak, Math.abs(buf.readInt16LE(44 + i * 2)));
  for (let i = 0; i < n; i++) if (Math.abs(buf.readInt16LE(44 + i * 2)) >= peak * 0.5) return { anchorMs: Math.round((i / sr) * 1e5) / 100, peak, sampleRate: sr, samples: n };
  return { anchorMs: 0, peak, sampleRate: sr, samples: n };
}

const dir = dirname(specPath);
const spec = JSON.parse(readFileSync(specPath, 'utf8'));
const bytes = wav(render());
const name = `${cue}-${createHash('sha256').update(bytes).digest('hex').slice(0, 12)}.wav`;
const m = measureAnchor(bytes);
const impactMs = spec.lifecycle?.impact?.impactMs;
const report = {
  file: name, bytes: bytes.length, ...m, syncOffsetMs: SYNC_OFFSET_MS,
  triggerMs: impactMs === undefined ? undefined : Math.round((impactMs - m.anchorMs + SYNC_OFFSET_MS) * 100) / 100,
};
if (verify) {
  const audio = spec.lifecycle?.impact?.audio;
  const existing = readFileSync(join(dir, audio?.cueId ?? ''));
  const em = measureAnchor(existing);
  const ok = audio && audio.cueId === name && Math.abs(em.anchorMs - audio.syncAnchorMs) < 0.01 && existing.equals(bytes);
  console.log(JSON.stringify({ verify: ok ? 'ok' : 'FAILED', ...report, specAnchorMs: audio?.syncAnchorMs }));
  if (!ok) process.exit(1);
} else {
  for (const f of readdirSync(dir)) if (f.startsWith(`${cue}-`) && f.endsWith('.wav') && f !== name) rmSync(join(dir, f));
  writeFileSync(join(dir, name), bytes);
  if (!spec.lifecycle?.impact) throw Error(`${basename(specPath)}: add lifecycle.impact before synthesizing its audio cue`);
  spec.lifecycle.impact.audio = { syncAnchorMs: m.anchorMs, syncOffsetMs: SYNC_OFFSET_MS, cueId: name };
  writeFileSync(specPath, JSON.stringify(spec, null, 2) + '\n');
  writeFileSync(join(dir, `${cue}.json`), JSON.stringify({
    recipe: 'synth-v23-frost', ...report,
    sha256: createHash('sha256').update(bytes).digest('hex'), layout: 'mono', encoding: 'pcm_s16le', prerollMs, lengthMs,
    anchorRule: 'first sample reaching 50% of the absolute peak',
    trigger: 'visual_event_time_ms - sync_anchor_ms + syncOffsetMs',
  }, null, 2) + '\n');
  console.log(JSON.stringify(report));
}
