// SPDX-License-Identifier: MIT
// Offline five-beat composition from Factory cues and deterministic procedural Foley.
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
const tau = Math.PI * 2, ms = t => Math.round(t * hz / 1000);
const smooth = u => { const t = Math.max(0, Math.min(1,u)); return t*t*(3-2*t); };
const unit = u => Math.max(0, Math.min(1,u));
const atDescent = heading.timeline.reduce((best, f) => {
  const y = f.layers.A?.[0]?.y;
  return f.frame < heading.holdFrames[0] && Number.isFinite(y) && y <= best.y ? { frame: f.frame, y } : best;
}, { frame: 0, y: Infinity });
const drop = Math.round((atDescent.frame - 1) * hz / heading.fps);
const arcAt = heading.timeline.find(f => f.frame > atDescent.frame && f.frame < heading.holdFrames[0]
  && f.layers.A?.[0]?.y >= atDescent.y + 7);
if (!arcAt) throw Error('Missing visible sword descent');
const cloudTear = Math.round((arcAt.frame - 1) * hz / heading.fps);
const weld = [drop - ms(510), drop - ms(320), drop - ms(130)];
const side = heading.sideAnchorsRelativePx.map(([x,y]) => {
  const r = Math.hypot(x, y * Math.sqrt(3));
  return release + ms(465 * (1 - Math.cbrt(1 - (r - 28) / 192)));
});
let rng = 12345;
function noise() { rng ^= rng << 13; rng ^= rng >>> 17; rng ^= rng << 5; return (rng >>> 0) / 2147483648 - 1; }
const attack = (t, rise) => smooth(t / rise);
const roll = f => 1 - Math.exp(-tau * f / hz);
function segment(at, length, sample) {
  const n = Math.min(Math.round(length * hz),end-at);
  for(let i=0;i<n;i++) signal[at+i] += sample(i/hz, i/n);
}
function steel(at, amp, root, life) {
  segment(at,life,(t,u) => {
    const body = Math.sin(tau*root*t) + .37*Math.sin(tau*root*2.19*t) + .19*Math.sin(tau*root*3.72*t);
    const edge = .24*Math.sin(tau*(root*6.54*t + 56*t*t))*Math.exp(-24*t);
    return amp*attack(t,.003)*(1-smooth((u-.76)/.24))*(body*Math.exp(-8.4*t)+edge);
  });
}
function sweep(at, life, amp, lo, hi, curve, edge = .30) {
  let lp=0, hp=0, drift=0;
  const low = roll(lo);
  segment(at,life,(t,u) => {
    const b=noise(), bend=smooth((u-.82)/.18);
    lp+=roll(hi*(.57+.43*u)-hi*.28*bend)*(b-lp); hp+=low*(lp-hp);
    drift+=tau*(lo*.58 + 43*u - 24*bend)/hz;
    const env=attack(t,.035)*(1-smooth((u-.84)/.16))*curve(u);
    return amp*env*((lp-hp) + edge*Math.sin(drift));
  });
}
// Buildup: one ritual tone and two quiet metallic overtones as the caster rises.
cue('buildup', ms(12), .29, 92, 5200, .18);
steel(ms(215), .056, 247, .74);
steel(ms(615), .051, 331, .79);
steel(ms(1080), .074, 392, .62);
sweep(ms(160), 1.35, .22, 142, 2100, u=>.22+.60*u*u,.28);
// Telegraph: three air gestures, then the electric arc and three distinct welds.
cue('telegraph', airIn, .15, 170, 4000, .20);
for (const [i, at] of [1400,1560,1720].entries()) {
  sweep(ms(at), .48+i*.055, .32, 220+i*20, 2550, u=>.45+.55*Math.sin(Math.PI*u), .12);
  steel(ms(at+23), .07, 333+i*81, .30);
}
sweep(ms(1900), (cut-ms(1900))/hz, .42, 170, 2230, u=>.16+.67*u**1.7, .38);
for (const [i, at] of weld.entries()) {
  sweep(at-ms(92), .19, .29, 510, 5200, u=>.36+.64*Math.sin(Math.PI*u), .10);
  steel(at, .13+i*.021, 349+i*47, .45);
}
// The louder shear waits for the visible break through the cloud, then Doppler drops.
sweep(cloudTear, (cut-cloudTear)/hz, .66, 195, 2800, u=>.19+.81*u**1.9, .28);
for(let i=cut-ms(12);i<impact;i++) signal[i] *= 1-smooth((i-cut+ms(12))/ms(12));
// Contact: layered forged metal / stone snap and short mid-bass harmonics.
// Keep sub-65 out and do not replay the crash at the end of the freeze.
cue('impact', impact, .64, 65, 9800, .08);
let phase=0, hbody=0, lbody=0;
segment(impact,.63,(t,u)=>{
  phase+=tau*(163-23*smooth(t/.24))/hz;
  const raw=noise();hbody+=roll(2100)*(raw-hbody);lbody+=roll(680)*(hbody-lbody);
  const snap=.70*(hbody-lbody)*attack(t,.00035)*Math.exp(-t*89);
  const punch=attack(t,.00105)*Math.exp(-t*9.2)*(1-smooth((u-.86)/.14));
  return snap+punch*(.54*Math.sin(phase)+.22*Math.sin(phase*1.28)+.09*Math.sin(phase*2));
});
steel(impact+ms(6), .17, 345, .44);
// Release is a different timbre and quieter than contact; two low foot pushes
// live at the exact visual wave arrivals. Sparse tail is clean before looping.
sweep(release, .54, .30, 155, 1450, u=>(1-u)*(.45+.55*Math.sin(Math.PI*u)), .18);
for(const [i,a] of side.entries()) sweep(a,.15+i*.02,.14-i*.025,135,1020,u=>1-u,.22);
cue('embers', release+ms(214), .16, 140, 4800, .68);
for (const [at, amp, pitch] of [[4610,.037,825],[4850,.024,590],[5260,.022,757],[5580,.012,433]]) steel(ms(at),amp,pitch,.29);
const rawArgs = ['-f','f32le','-ar',String(hz),'-ac','1','-i','pipe:0'];
for (let i = 0; i < signal.length; i++) signal[i] = Math.tanh(signal[i] * 1.43) * .84;
const pcm = ff([...rawArgs,'-af','highpass=f=65:p=2','-f','f32le','pipe:1'], Buffer.from(signal.buffer)).stdout;
if (pcm.length !== signal.length * 4) throw Error('HPF changed the timeline');

function measure(args, bytes) {
  const log = ff([...args,'-af','loudnorm=print_format=json','-f','null','-'], bytes).stderr.toString();
  return JSON.parse(log.slice(log.lastIndexOf('{'), log.lastIndexOf('}') + 1));
}
const stats = measure(rawArgs, pcm);
const master = `loudnorm=I=-14:TP=-2.05:LRA=11:measured_I=${stats.input_i}:measured_TP=${stats.input_tp}:measured_LRA=${stats.input_lra}:measured_thresh=${stats.input_thresh}:offset=${stats.target_offset}:linear=true`;
const shaped = ff([...rawArgs,'-af',master,'-ar',String(hz),'-f','f32le','pipe:1'],pcm).stdout;
let makeup = -14 - Number(measure(rawArgs, shaped).input_i);
let mastered;
for (let pass = 0; pass < 4; pass++) {
  mastered = ff([...rawArgs, '-af',`volume=${makeup.toFixed(3)}dB,alimiter=limit=0.83:attack=2:release=32:level=false:latency=true`, '-f','f32le','pipe:1'], shaped).stdout;
  const correction = -14 - Number(measure(rawArgs, mastered).input_i);
  if (Math.abs(correction) <= .06) break;
  makeup += correction;
}
if (mastered.length !== pcm.length) throw Error('Mastering changed the timeline sample count');
// ffmpeg requires a seekable sink for the gapless LAME start/end offset.
const path = new URL('tram-ma-preview.mp3', out);
const run = spawnSync('ffmpeg', ['-hide_banner','-loglevel','error','-nostdin','-y',...rawArgs,'-af','volume=0.42dB,alimiter=limit=0.79:attack=2:release=32:level=false:latency=true','-c:a','libmp3lame','-b:a','192k',decodeURIComponent(path.pathname)], { input: mastered });
if (run.status !== 0) throw Error(run.stderr.toString());
const encoded = readFileSync(path);
const wavPath = decodeURIComponent(new URL('tram-ma-preview.wav', out).pathname);
const decodedMp3 = ff(['-i', decodeURIComponent(path.pathname), '-ac','1','-ar',String(hz),'-f','f32le','pipe:1'], Buffer.alloc(0)).stdout;
const pcmRun = spawnSync('ffmpeg', ['-hide_banner','-loglevel','error','-nostdin','-y',...rawArgs,'-c:a','pcm_s16le',wavPath], { input: mastered });
if (pcmRun.status !== 0) throw Error(pcmRun.stderr.toString());
const decoded = ff(['-i',wavPath,'-ac','1','-ar',String(hz),'-f','f32le','pipe:1'],Buffer.alloc(0)).stdout;
const result = measure(rawArgs, decoded), mp3Result = measure(rawArgs, decodedMp3);
for (const [codec, stat, audio] of [['wav',result,decoded],['mp3',mp3Result,decodedMp3]]) {
  if (audio.length !== pcm.length || Number(stat.input_tp) >= -1 || Math.abs(Number(stat.input_i) + 14) > .25) {
    throw Error(JSON.stringify({ codec, stat, frames: audio.length / 4 }));
  }
}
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
const under55 = ff([...rawArgs,'-af','lowpass=f=65:p=2','-f','f32le','pipe:1'], decoded).stdout;
const trace = { riseMs: 215, dispatchMs: [1400, 1560, 1720], weldMs: weld.map(v=>v*1000/hz),
  cloudBreakMs: cloudTear*1000/hz, preImpactCutMs: cut*1000/hz, groundWaveMs: release*1000/hz,
  sideWaveMs: side.map(v=>v*1000/hz), tailLastAccentMs: 5580 };
const meta = { recipe: 'tram-ma-five-beat-2', trace, mp3: { integratedLufs: Number(mp3Result.input_i), truePeakDbTP: Number(mp3Result.input_tp) }, impactBelow65HzEnergyPct:Number((100*energy(under55)/energy(decoded)).toFixed(2)), sampleRate: hz, frames: end + gap, loopGapMs: 600, telegraphMs: airIn / hz * 1000, contactMs: impact / hz * 1000, holdMs: cues.hitStopMs,
  impactOnsetErrorMs: Number(onsetAt.toFixed(3)), truePeakDbTP: Number(result.input_tp), integratedLufs: Number(result.input_i),
  impact110to220HzEnergyPct: Number((100 * energy(bp) / energy(decoded)).toFixed(2)),
  preImpactQuietRmsDbfs: Number((10 * Math.log10(square / (impact - 48 - cut - Math.round(hz * .004)))).toFixed(2)), bytes: encoded.length };
writeFileSync(new URL('tram-ma-preview-sfx.json', out), JSON.stringify(meta, null, 2) + '\n');
console.log(JSON.stringify(meta, null, 2));
