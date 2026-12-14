// Copyright (c) 2026 Le Nhon Studio <contact@lenhon.dev> — https://github.com/lenhonbp/pixijs-skill-vfx
// SPDX-License-Identifier: MIT
// Synthesizes a deterministic thunder-strike SFX for a V23 SkillSpec v2 and records its measured transient as the spec's
// lifecycle.impact.audio.syncAnchorMs. The clip has a pre-roll (charge crackle + rising hiss) that covers the descent, a
// broadband crack + sub-bass body at the strike, then crackle residue and a rolling rumble. The anchor is measured from the
// rendered PCM (first sample reaching half the clip's peak), never assumed, so the runtime trigger
//   trigger_audio_timestamp = visual_event_time_ms - sfx.sync_anchor_ms + syncOffsetMs (19.44 ms on A15)
// lands the transient on the impact frame. Output: mono 16-bit PCM WAV named <cue>-<sha256:12>.wav next to the spec, plus
// <cue>.json metadata (not served) that the staged catalogue's sound entry points at.
//
//   node showcase/scripts/synth-v23-thunder.mjs staging/<skill>/<skill>.skill.v2.json [--cue thunder-strike] [--rate 32000]
//        [--preroll-ms 450] [--length-ms 2200] [--verify]
import { createHash } from 'node:crypto';
import { readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { basename, dirname, join, resolve } from 'node:path';

const args = process.argv.slice(2);
const opt = (k, d) => { const i = args.indexOf(k); return i < 0 ? d : args[i + 1]; };
const specPath = resolve(args.find(a => a.endsWith('.skill.v2.json')) ?? '');
const cue = opt('--cue', 'thunder-strike');
const rate = Number(opt('--rate', 32000));
const prerollMs = Number(opt('--preroll-ms', 450));
const lengthMs = Number(opt('--length-ms', 2200));
const verify = args.includes('--verify');
const SYNC_OFFSET_MS = 19.44;
if (!specPath.endsWith('.skill.v2.json')) throw Error('usage: synth-v23-thunder.mjs <spec.skill.v2.json>');

let seed = 0x9e3779b9;
const rnd = () => { seed = (seed + 0x6d2b79f5) | 0; let t = Math.imul(seed ^ (seed >>> 15), 1 | seed); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };

function render() {
  const n = Math.round((lengthMs / 1000) * rate);
  const out = new Float64Array(n);
  const T = Math.round((prerollMs / 1000) * rate);
  const onePole = (fc) => 1 - Math.exp((-2 * Math.PI * fc) / rate);
  let lp1 = 0, lp2 = 0, lp3 = 0, brown = 0, phase = 0, crackLp = 0;
  for (let i = 0; i < n; i++) {
    const w = rnd() * 2 - 1;
    let s = 0;
    // pre-roll: rising band-limited hiss + accelerating charge crackle (kept below half of the strike peak)
    if (i < T) {
      const u = i / T;
      lp1 += onePole(400 + 3600 * u * u) * (w - lp1);
      s += lp1 * 0.18 * u * u;
      if (rnd() < 0.002 + 0.03 * u * u) s += (rnd() * 2 - 1) * 0.28 * u;
    }
    // strike: broadband crack (fast exp decay), mid "snap", sub-bass body sweeping 110 -> 38 Hz
    if (i >= T) {
      const d = (i - T) / rate;
      s += w * Math.exp(-d / 0.022) * 1.0;
      crackLp += onePole(1800) * (w - crackLp);
      s += crackLp * Math.exp(-d / 0.09) * 1.4;
      const f = 38 + 72 * Math.exp(-d / 0.12);
      phase += (2 * Math.PI * f) / rate;
      s += Math.sin(phase) * Math.exp(-d / 0.42) * 0.85;
      // residual crackle over the body-residual window
      if (d < 0.75 && rnd() < 0.012 * (1 - d / 0.75)) s += (rnd() * 2 - 1) * 0.35 * (1 - d / 0.75);
      // rolling rumble: brown noise, low-passed, slow amplitude rolls
      brown = brown * 0.995 + w * 0.06;
      lp2 += onePole(180) * (brown - lp2);
      lp3 += onePole(90) * (lp2 - lp3);
      const roll = 0.65 + 0.35 * Math.sin(2 * Math.PI * 2.3 * d + 1.1) * Math.sin(2 * Math.PI * 0.9 * d);
      const env = Math.min(1, d / 0.06) * Math.exp(-d / 0.55);
      s += lp3 * 9 * env * roll;
    }
    out[i] = s;
  }
  // DC block + soft clip + normalise to -1 dBFS + 8 ms tail fade
  let prevX = 0, prevY = 0;
  for (let i = 0; i < n; i++) { const y = out[i] - prevX + 0.995 * prevY; prevX = out[i]; prevY = y; out[i] = Math.tanh(y * 1.2); }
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

/** Measures the transient from PCM: first sample reaching 50% of the clip's absolute peak. */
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
const report = { file: name, bytes: bytes.length, ...m, syncOffsetMs: SYNC_OFFSET_MS,
  triggerMs: impactMs === undefined ? undefined : Math.round((impactMs - m.anchorMs + SYNC_OFFSET_MS) * 100) / 100 };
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
  writeFileSync(join(dir, `${cue}.json`), JSON.stringify({ recipe: 'synth-v23-thunder', ...report,
    sha256: createHash('sha256').update(bytes).digest('hex'), layout: 'mono', encoding: 'pcm_s16le', prerollMs, lengthMs,
    anchorRule: 'first sample reaching 50% of the absolute peak',
    trigger: 'visual_event_time_ms - sync_anchor_ms + syncOffsetMs' }, null, 2) + '\n');
  console.log(JSON.stringify(report));
}
