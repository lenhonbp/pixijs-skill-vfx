// SPDX-License-Identifier: MIT
// Offline composition of Factory cues, synthesized air shear and a phone-band impact layer.
import { spawnSync } from 'node:child_process';
import { readFileSync, writeFileSync } from 'node:fs';

const base = new URL('../staging/', import.meta.url);
const sfx = new URL('climax-sword-impact/sfx/', base);
const out = new URL('van-kiem-tram-ma/', base);
const hz = 48000;
const input = name => readFileSync(new URL(name, sfx));
const cues = JSON.parse(input('sfx-manifest.json'));
const heading = JSON.parse(readFileSync(new URL('climax-sword-impact/heading-045.json', base)));
const hold = cues.hitStopMs * hz / 1000, impact = Math.round((heading.holdFrames[0] - 1) * hz / heading.fps);
const release = impact + hold, end = Math.round((heading.frames - heading.holdFrames.length) * hz / heading.fps) + hold;
const gap = hz * .6, airIn = 1.4 * hz, cut = impact - .015 * hz;
const signal = new Float32Array(end + gap);

function ff(args, bytes) {
  const r = spawnSync('ffmpeg', ['-hide_banner', '-nostdin', ...args], { input: bytes, maxBuffer: 8 * 1024 * 1024 });
  if (r.status !== 0) throw Error(r.stderr.toString() || String(r.error));
  return r;
}
function cue(id, at, gain, highpass = 65, lowpass = 11000, fadeTail = 0.04) {
  const file = cues.cues.find(x => x.id === id).files.wav.file;
  const raw = ff(['-i','pipe:0','-af',`highpass=f=${highpass}:p=2,lowpass=f=${lowpass}:p=2`,'-ac','1','-ar',String(hz),'-f','f32le','pipe:1'], input(file)).stdout;
  const count = Math.min(raw.length / 4, end - at);
  for (let i = 0; i < count; i++) signal[at + i] += raw.readFloatLE(i * 4) * gain * Math.min(1, (count - 1 - i) / (fadeTail * hz));
}
cue('buildup', 0, .52);
cue('telegraph', airIn, .26, 115, 1800, .22);
cue('impact', impact, .85);
cue('embers', release, .105, 105, 4400, .70);

let rng = 12345, lp = 0, hp = 0, breath = 0, drift = 0;
const tau = Math.PI * 2;
for (let i = airIn; i < cut; i++) {
  rng ^= rng << 13; rng ^= rng >>> 17; rng ^= rng << 5;
  const noise = (rng >>> 0) / 2147483648 - 1;
  const t = (i - airIn) / hz, u = (i - airIn) / (cut - airIn);
  const doppler = Math.max(0, (u - .87) / .13);
  lp += (1 - Math.exp(-tau * (610 + 1680 * u ** 2 - 640 * doppler ** 2) / hz)) * (noise - lp);
  hp += (1 - Math.exp(-tau * 190 / hz)) * (lp - hp);
  breath += .008 * (noise - breath);
  drift += tau * (145 + 72 * u - 32 * doppler ** 2) / hz;
  const env = Math.min(1, t / .22) * Math.min(1, (cut - i) / (hz * .020)) * (.16 + .84 * u ** 2.2);
  signal[i] += env * ((lp - hp) * .67 * (1 + .85 * breath) + .055 * Math.sin(drift) + .022 * Math.sin(drift * 1.87));
}
let phase = 0;
for (let i = impact; i < Math.min(end, impact + hz * .82); i++) {
  const t = (i - impact) / hz;
  phase += tau * (57 + 27 * Math.exp(-t * 14)) / hz;
  const env = Math.min(1, t / .0014) * Math.exp(-t * 7.6) * Math.min(1, (.82 - t) / .1);
  signal[i] += env * (.48 * Math.sin(2 * phase) + .24 * Math.sin(3 * phase) + .06 * Math.sin(4 * phase));
}
const rawArgs = ['-f','f32le','-ar',String(hz),'-ac','1','-i','pipe:0'];
for (let i = 0; i < signal.length; i++) signal[i] = Math.tanh(signal[i] * 1.85) * .82;
const pcm = Buffer.from(signal.buffer);
function measure(args, bytes) {
  const log = ff([...args,'-af','loudnorm=print_format=json','-f','null','-'], bytes).stderr.toString();
  return JSON.parse(log.slice(log.lastIndexOf('{'), log.lastIndexOf('}') + 1));
}
const stats = measure(rawArgs, pcm);
const master = `loudnorm=I=-14:TP=-1.50:LRA=11:measured_I=${stats.input_i}:measured_TP=${stats.input_tp}:measured_LRA=${stats.input_lra}:measured_thresh=${stats.input_thresh}:offset=${stats.target_offset}:linear=true`;
const mastered = ff([...rawArgs, '-af',master+',volume=0.6dB','-ar',String(hz),'-f','f32le','pipe:1'], pcm).stdout;
if (mastered.length !== pcm.length) throw Error('Mastering changed the timeline sample count');
// ffmpeg requires a seekable sink for the gapless LAME start/end offset.
const path = new URL('tram-ma-preview.mp3', out);
const run = spawnSync('ffmpeg', ['-hide_banner','-loglevel','error','-nostdin','-y',...rawArgs,'-c:a','libmp3lame','-b:a','128k',decodeURIComponent(path.pathname)], { input: mastered });
if (run.status !== 0) throw Error(run.stderr.toString());
const encoded = readFileSync(path);
const wavPath = decodeURIComponent(new URL('tram-ma-preview.wav', out).pathname);
const decoded = ff(['-i', decodeURIComponent(path.pathname), '-ac','1','-ar',String(hz),'-f','f32le','pipe:1'], Buffer.alloc(0)).stdout;
const pcmRun = spawnSync('ffmpeg', ['-hide_banner','-loglevel','error','-nostdin','-y',...rawArgs,'-c:a','pcm_s16le',wavPath], { input: decoded });
if (pcmRun.status !== 0) throw Error(pcmRun.stderr.toString());
const result = measure(rawArgs, decoded);
if (decoded.length !== pcm.length || Number(result.input_tp) >= -1 || Math.abs(Number(result.input_i) + 14) > .25) throw Error(JSON.stringify({ result, frames: decoded.length / 4 }));
let square = 0, peak = 0;
for (let i = cut + Math.round(hz * .004); i < impact - 48; i++) {
  const x = decoded.readFloatLE(i * 4); square += x * x; peak = Math.max(peak, Math.abs(x));
}
const onsetAt = (() => {
  // Sustained 0.5ms RMS beyond -40dBFS guards against lossy codec pre-echo.
  const w = 24;
  for (let i = impact - 192; i < impact + 240; ++i) {
    let e = 0;
    for (let j = 0; j < w; j++) e += decoded.readFloatLE((i + j) * 4) ** 2;
    if (e / w >= .0001) return (i + w / 2 - impact) / hz * 1000;
  }
  return Infinity;
})();
if (Math.abs(onsetAt) >= 5 || peak > .018) throw Error(JSON.stringify({ onsetAt, peak }));
const bp = ff([...rawArgs,'-af','highpass=f=110,lowpass=f=220','-f','f32le','pipe:1'], decoded).stdout;
const energy = (b) => { let e = 0; for (let i = impact; i < impact + hz * .15; i++) e += b.readFloatLE(i * 4) ** 2; return e; };
const meta = { sampleRate: hz, frames: end + gap, loopGapMs: 600, telegraphMs: airIn / hz * 1000, contactMs: impact / hz * 1000, holdMs: cues.hitStopMs,
  impactOnsetErrorMs: Number(onsetAt.toFixed(3)), truePeakDbTP: Number(result.input_tp), integratedLufs: Number(result.input_i),
  impact110to220HzEnergyPct: Number((100 * energy(bp) / energy(decoded)).toFixed(2)),
  preImpactQuietRmsDbfs: Number((10 * Math.log10(square / (impact - 48 - cut - Math.round(hz * .004)))).toFixed(2)), bytes: encoded.length };
writeFileSync(new URL('tram-ma-preview-sfx.json', out), JSON.stringify(meta, null, 2) + '\n');
console.log(JSON.stringify(meta, null, 2));
