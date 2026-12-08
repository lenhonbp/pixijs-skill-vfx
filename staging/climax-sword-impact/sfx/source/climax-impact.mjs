#!/usr/bin/env node
// Seeded source for the Climax Sword Impact `impact` cue: three layers (sub-bass transient, metallic slice, resonant ground
// rumble) written as an un-normalized 48 kHz mono WAV. The Factory SFX pipeline (SFX Manifest Sync Protocol, lenhon-sfx/1)
// then trims, normalizes to -14 LUFS under the true-peak ceiling, encodes and measures it:
//   node staging/climax-sword-impact/sfx/source/climax-impact.mjs --factory ../pixijs-vfx-factory --out climax-impact.wav
//   node ../pixijs-vfx-factory/tools/sfx-pipeline.mjs --out staging/climax-sword-impact/sfx --tier ultimate --hit-stop-ms 150 \
//     --true-peak -1.1 --formats webm,opus,mp3,wav --input impact=climax-impact.wav
import { writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';

export const CLIMAX_IMPACT_SEED = 20261205;
export const CLIMAX_IMPACT_MS = 1600;

const smooth = u => (u <= 0 ? 0 : u >= 1 ? 1 : u * u * (3 - 2 * u));

/** Returns { pcm, sub, metal, rumble } as Float32Arrays of CLIMAX_IMPACT_MS at `sr`. */
export function synthClimaxImpact({ Biquad, rng }, sr = 48000, seed = CLIMAX_IMPACT_SEED) {
  const n = Math.round(CLIMAX_IMPACT_MS * sr / 1000), r = rng(seed);
  const sub = new Float32Array(n), metal = new Float32Array(n), rumble = new Float32Array(n), pcm = new Float32Array(n);

  // 1. Sub-bass transient: a 100 -> 38 Hz sine drop with a 1.5 ms attack. Its 2nd harmonic (76-200 Hz), band-passed after an
  // even-order shaper, carries the same pitch drop on speakers that cannot reproduce 40 Hz.
  const driveHp = new Biquad('highpass', 70, Math.SQRT1_2, sr), driveLp = new Biquad('lowpass', 200, Math.SQRT1_2, sr);
  const thumpLp = new Biquad('lowpass', 900, Math.SQRT1_2, sr);
  let ph = 0;
  for (let i = 0; i < n; i++) {
    const t = i / sr;
    ph += 2 * Math.PI * (38 + 62 * Math.exp(-t / 0.035)) / sr;
    const s = Math.sin(ph) * smooth(t / 0.0015) * Math.exp(-t / 0.22);
    const drive = driveLp.tick(driveHp.tick(Math.tanh(2.4 * s * s)));
    sub[i] = 0.95 * s + 0.55 * drive + thumpLp.tick(r() * 2 - 1) * Math.exp(-t / 0.006) * 0.9;
  }

  // 2. Metallic slice: a sub-millisecond steel contact, a resonant band sweeping 9 -> 3 kHz in 25 ms (the blade's edge), and an
  // inharmonic ring with slow beating that decays in ~0.3 s.
  const hiHp = new Biquad('highpass', 2500, Math.SQRT1_2, sr), hiBp = new Biquad('bandpass', 5500, 1.2, sr);
  const slice = new Biquad('bandpass', 9000, 8, sr), air = new Biquad('lowpass', 11000, Math.SQRT1_2, sr);
  const ratios = [1, 2.756, 5.404, 8.933], amps = [1, 0.5, 0.28, 0.12], f0 = 1480;
  const phases = new Float64Array(8);
  for (let p = 0; p < 8; p++) phases[p] = r() * 2 * Math.PI;
  for (let i = 0; i < n; i++) {
    const t = i / sr, noise = r() * 2 - 1;
    if ((i & 7) === 0) slice.set(3000 + 6000 * Math.exp(-t / 0.009), 8);
    const contact = hiBp.tick(hiHp.tick(noise)) * Math.exp(-t / 0.004) * 1.6;
    const edge = slice.tick(noise) * smooth(t / 0.0008) * Math.exp(-t / 0.03) * 2.2;
    let ring = 0;
    for (let p = 0; p < 4; p++) {
      const f = f0 * ratios[p], tau = 0.32 / (1 + 0.6 * p);
      phases[2 * p] += 2 * Math.PI * f / sr; phases[2 * p + 1] += 2 * Math.PI * (f + 2.1 + p) / sr;
      ring += amps[p] * (Math.sin(phases[2 * p]) + Math.sin(phases[2 * p + 1])) * 0.5 * Math.exp(-t / tau);
    }
    metal[i] = air.tick(contact + edge + ring * smooth(t / 0.0005) * 0.6);
  }

  // 3. Resonant ground rumble: brown noise exciting four low resonances (47-121 Hz), swelling in over 20 ms and ringing out
  // over ~0.65 s, with sparse stone grit in the first 400 ms.
  const modes = [[47, 1], [63, 0.8], [88, 0.6], [121, 0.4]].map(([f, a]) => ({ bp: new Biquad('bandpass', f, 5, sr), a }));
  const bed = [new Biquad('lowpass', 160, Math.SQRT1_2, sr), new Biquad('lowpass', 160, Math.SQRT1_2, sr)];
  const grit = new Biquad('bandpass', 520, 1.4, sr);
  let brown = 0;
  for (let i = 0; i < n; i++) {
    const t = i / sr;
    brown = brown * 0.995 + (r() * 2 - 1) * 0.1;
    let res = 0;
    for (const m of modes) res += m.bp.tick(brown) * m.a;
    const low = bed[1].tick(bed[0].tick(brown));
    const env = smooth(t / 0.02) * Math.exp(-t / 0.65) * (1 + 0.12 * Math.sin(2 * Math.PI * 7 * t));
    const stones = r() < 0.004 * Math.exp(-t / 0.12) ? (r() * 2 - 1) * 6 : 0;
    rumble[i] = env * (res * 0.8 + low * 0.2) + grit.tick(stones) * Math.exp(-t / 0.4) * 0.25;
  }

  const dc = new Biquad('highpass', 28, Math.SQRT1_2, sr), fade = Math.round(0.08 * sr);
  for (let i = 0; i < n; i++) {
    const v = sub[i] + 0.55 * metal[i] + 0.8 * rumble[i];
    pcm[i] = dc.tick(Math.tanh(v * 0.9) / 0.9) * (i >= n - fade ? (n - i) / fade : 1);
  }
  return { pcm, sub, metal, rumble };
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  const arg = (name, fallback) => { const i = process.argv.indexOf(name); return i > 0 ? process.argv[i + 1] : fallback; };
  const factory = resolve(arg('--factory', '../pixijs-vfx-factory')), out = resolve(arg('--out', 'climax-impact.wav'));
  const dsp = await import(pathToFileURL(join(factory, 'tools/sfx-dsp.mjs')).href);
  const { pcm } = synthClimaxImpact(dsp, dsp.DEFAULT_RATE, Number(arg('--seed', CLIMAX_IMPACT_SEED)));
  writeFileSync(out, dsp.encodeWav(pcm, dsp.DEFAULT_RATE));
  console.log(`${out}: ${pcm.length} samples at ${dsp.DEFAULT_RATE} Hz`);
}
