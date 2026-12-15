// Copyright (c) 2026 Le Nhon Studio <contact@lenhon.dev> — https://github.com/lenhonbp/pixijs-skill-vfx
// SPDX-License-Identifier: MIT
// Synthesizes a deterministic thermobaric dash-slash + lava-fissure detonation SFX for a V23 SkillSpec v2 and records
// its measured transient as the spec's lifecycle.impact.audio.syncAnchorMs. Distinct from thunder and frost:
// pre-roll vacuum implosion + superheated blade hiss + high-speed plasma dash whoosh (kept strictly below half the
// climax peak), a razor thermobaric overpressure crack + deep volcanic fissure sub-detonation at the transient,
// and roaring magma/charcoal crackle decay.
//   trigger_audio_timestamp = visual_event_time_ms - sfx.sync_anchor_ms + syncOffsetMs (19.44 ms on A15)
//
//   node showcase/scripts/synth-v23-fire.mjs staging/<skill>/<skill>.skill.v2.json [--cue thermobaric-slash] [--rate 32000]
//        [--preroll-ms 460] [--length-ms 1950] [--verify]
import { createHash } from 'node:crypto';
import { readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { basename, dirname, join, resolve } from 'node:path';

const args = process.argv.slice(2);
const opt = (k, d) => { const i = args.indexOf(k); return i < 0 ? d : args[i + 1]; };
const specPath = resolve(args.find(a => a.endsWith('.skill.v2.json')) ?? '');
const cue = opt('--cue', 'thermobaric-slash');
const rate = Number(opt('--rate', 32000));
const prerollMs = Number(opt('--preroll-ms', 460));
const lengthMs = Number(opt('--length-ms', 1950));
const verify = args.includes('--verify');
const SYNC_OFFSET_MS = 19.44;
if (!specPath.endsWith('.skill.v2.json')) throw Error('usage: synth-v23-fire.mjs <spec.skill.v2.json>');

let seed = 0x9e3779b9;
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
  let hpPrev = 0, lpImplosion = 0, lpRoar = 0, lpWhoosh = 0, subPhase = 0, hissPhase = 0;

  // Basalt/charcoal ember crackle pops in aftermath
  const crackles = Array.from({ length: 34 }, (_, k) => ({
    at: 0.025 + k * 0.036 + rnd() * 0.028,
    freq: 1400 + rnd() * 4400,
    amp: (0.22 + rnd() * 0.24) * Math.exp(-k / 18),
    decay: 0.008 + rnd() * 0.018,
  }));

  for (let i = 0; i < n; i++) {
    const w = rnd() * 2 - 1;
    const hp = w - hpPrev;
    hpPrev = w * 0.82;
    let s = 0;

    // Pre-roll: vacuum implosion suction + superheated blade hiss + plasma dash whoosh (< 38% of detonation peak)
    if (i < T) {
      const u = i / T;
      // Rising vacuum suction noise
      lpImplosion += onePole(220 + 2600 * u * u) * (w - lpImplosion);
      s += lpImplosion * 0.14 * (0.2 + 0.8 * u);
      // Superheated white-hot blade thermal ring (true integrated phase)
      const fHiss = 680 + 940 * u * u;
      hissPhase += (2 * Math.PI * fHiss) / rate;
      s += Math.sin(hissPhase) * 0.065 * u * u;
      // Ultra-high-speed dash-slash plasma whoosh in final 28% of pre-roll
      if (u > 0.72) {
        const wu = (u - 0.72) / 0.28;
        lpWhoosh += onePole(500 + 4800 * wu) * (hp - lpWhoosh);
        s += lpWhoosh * 0.24 * Math.sin(wu * Math.PI);
      }
    }

    // Phase 3 Climax: Thermobaric overpressure crack + volcanic fissure detonation + magma roar & ember crackles
    if (i >= T) {
      const d = (i - T) / rate;
      // Razor thermobaric shockwave crack transient
      s += hp * Math.exp(-d / 0.011) * 1.48;
      s += w * Math.exp(-d / 0.042) * 0.76;
      // Deep volcanic fissure sub-detonation (168 Hz -> 38 Hz)
      const fSub = 38 + 130 * Math.exp(-d / 0.062);
      subPhase += (2 * Math.PI * fSub) / rate;
      s += Math.sin(subPhase) * Math.exp(-d / 0.28) * 0.92;
      // Incandescent plasma / magma fire roar
      lpRoar += onePole(340 + 1800 * Math.exp(-d / 0.18)) * (w - lpRoar);
      s += lpRoar * Math.exp(-d / 0.48) * 0.58;
      // Crisp charcoal/basalt fracture crackles
      for (let k = 0; k < crackles.length; k++) {
        const ck = crackles[k];
        const td = d - ck.at;
        if (td >= 0 && td < 0.08) {
          s += Math.sin(2 * Math.PI * ck.freq * td) * ck.amp * Math.exp(-td / ck.decay);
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
    out[i] = Math.tanh(y * 1.18);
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
    recipe: 'synth-v23-fire', ...report,
    sha256: createHash('sha256').update(bytes).digest('hex'), layout: 'mono', encoding: 'pcm_s16le', prerollMs, lengthMs,
    anchorRule: 'first sample reaching 50% of the absolute peak',
    trigger: 'visual_event_time_ms - sync_anchor_ms + syncOffsetMs',
  }, null, 2) + '\n');
  console.log(JSON.stringify(report));
}
