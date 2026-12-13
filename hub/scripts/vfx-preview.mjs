// Copyright (c) 2026 Le Nhon Studio <contact@lenhon.dev> — https://github.com/lenhonbp/pixijs-skill-vfx
// SPDX-License-Identifier: MIT
// Records the VFX card's clip on lenhon.dev from the VFX Store itself: the built showcase (showcase/dist) opened on the skill's
// own page, exactly as vfx.lenhon.dev serves it, cast once with the Replay button. The page runs under Playwright's fake clock
// with its ticker stopped, and this script steps it at 60 FPS and reads every frame back from the stage canvas, so the clip
// is the store's real output (camera, actors, ribbon trails, hit-stop) whatever the machine's speed. Every second frame is kept
// (30 FPS), encoded in two passes as H.264 MP4 and VP9 WebM at the bitrate that keeps each file within 90% of the page's
// media budget (MEDIA_BUDGET, as hub/scripts/check-dist.mjs checks it), with a WebP poster. It writes hub/public/media/<out>.{mp4,webm,webp} and
// hub/src/data/vfx-preview.json, which the page reads for every figure it shows about the clip and which src/facts.ts and
// hub/test check against the files and the catalogue.
//
//   npm run build   (the showcase, from the repository root)
//   node hub/scripts/vfx-preview.mjs [--skill van-kiem-tram-ma] [--out vfx-van-kiem-tram-ma] [--aim 45] [--poster-ms MS] [--gap-ms 600]
//
// --aim is the store's cast direction, in degrees as its aim buttons use them, passed as ?aim= on the page address. The default,
// 45 (down-right), is the stage's canonical 45° yaw: the caster, the receiver and the two bystanders the ground wave throws all
// stand clear of one another, where at 0 the near bystander stands right in front of the receiver. The record keeps it, and
// lenhon.dev's runner button opens the store on it.
//
// The clip runs from the cast's first frame through its end and the store's silent gap before the next loop (--gap-ms, the
// showcase's LOOP_GAP_MS), so the video loops on the store's own period. The poster is the first hit-stop frame (the impact,
// held), or the frame at --poster-ms. The hit-stop the page states is measured, not copied from the source: the skill is cast
// a second time and stepped 1 ms at a time across the freeze the 60 FPS pass found. Only staged previews (showcase/src/staged-catalog.json) are recorded: their clock is the
// page's performance.now() when sound is off, which the fake clock drives.
//
// From the repository root (Playwright is a root devDependency); ffmpeg must be on PATH. CHROMIUM_PATH points Playwright at a
// browser of another version if its own is not installed.
import { chromium } from 'playwright';
import { createHash } from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:http';
import { tmpdir } from 'node:os';
import { basename, dirname, extname, join, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '../..');
const args = process.argv.slice(2), opt = k => { const i = args.indexOf(k); return i < 0 ? undefined : args[i + 1]; };
const hasFlag = k => args.includes(k);
const skill = opt('--skill') ?? 'van-kiem-tram-ma', out = opt('--out') ?? `vfx-${skill}`, gapMs = Number(opt('--gap-ms') ?? 600);
const outDir = opt('--out-dir') ? resolve(root, opt('--out-dir')) : resolve(root, 'hub/public/media');
const hubRecordPath = resolve(root, 'hub/src/data/vfx-preview.json');
const hubSkill = existsSync(hubRecordPath) ? JSON.parse(readFileSync(hubRecordPath, 'utf8')).skill : null;
const recordPath = hasFlag('--no-record')
  ? null
  : opt('--record')
    ? resolve(root, opt('--record'))
    : (!hubSkill || hubSkill === skill)
      ? hubRecordPath
      : join(outDir, `${out}.json`);
const emitGif = hasFlag('--gif');
const posterAt = opt('--poster-ms') === undefined ? null : Number(opt('--poster-ms'));
const aim = Number(opt('--aim') ?? 45);
if (!(Number.isInteger(aim) && aim % 45 === 0 && aim > -180 && aim <= 180)) throw Error(`--aim ${opt('--aim')}: one of the store's eight aims, -135 to 180 in steps of 45`);
const dist = resolve(root, 'showcase/dist'), W = 960, H = 600, SIM_FPS = 60, KEEP = 2;
// Each video file's ceiling, the one hub/scripts/check-dist.mjs holds the build to.
const MEDIA_BUDGET = 400_000;
const sha = b => createHash('sha256').update(b).digest('hex');
const sh = c => execFileSync('git', c.split(' '), { cwd: root, encoding: 'utf8' }).trim();

const catalogPath = resolve(root, 'showcase/src/staged-catalog.json'), catalogBytes = readFileSync(catalogPath);
const staged = JSON.parse(catalogBytes).packs.find(p => p.id === skill);
if (!staged) throw Error(`${skill} is not a staged preview in showcase/src/staged-catalog.json`);
if (!existsSync(join(dist, skill, 'index.html'))) throw Error(`showcase/dist/${skill}/ is missing: run npm run build first`);
// The catalogue's display name carries a status label ("⭐ … [A15 Hardware Telemetry Pending]"): the clip records the bare name.
const bare = s => s.replace(/^⭐\s*/, '').replace(/\s*\[[^\]]*\]\s*$/, '');

const types = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.svg': 'image/svg+xml',
  '.webp': 'image/webp', '.png': 'image/png', '.wav': 'audio/wav', '.mp3': 'audio/mpeg', '.woff2': 'font/woff2', '.vfxb': 'application/octet-stream' };
const server = createServer((req, res) => {
  let p = resolve(dist, '.' + decodeURIComponent(new URL(req.url, 'http://x').pathname));
  if (!p.startsWith(dist + sep) && p !== dist) return res.writeHead(403).end();
  if (existsSync(join(p, 'index.html'))) p = join(p, 'index.html');
  if (!existsSync(p)) return res.writeHead(404).end();
  res.setHeader('Content-Type', types[extname(p)] ?? 'application/octet-stream');
  res.end(readFileSync(p));
});
await new Promise(ok => server.listen(0, '127.0.0.1', ok));
const browser = await chromium.launch({ args: ['--enable-unsafe-swiftshader', '--use-angle=swiftshader'] });
const dir = mkdtempSync(join(tmpdir(), 'vfx-preview-'));
let frames = 0, posterFrame = -1, frozenFrames = 0, firstFrozenAt = -1, lastFrozenAt = -1, hitStopMs = -1, heading = -1, castMs = -1, canvas;
try {
  // Wide enough for the 1000-unit stage at full width, at device scale 2 for a sharp downscale.
  const page = await browser.newPage({ viewport: { width: 1280, height: 900 }, deviceScaleFactor: 2 });
  const errors = []; page.on('pageerror', e => errors.push(e.message));
  await page.clock.install({ time: 0 });
  await page.goto(`http://127.0.0.1:${server.address().port}/${skill}/${aim ? `?aim=${aim}` : ''}`);
  const pump = async (until, what) => {
    for (let i = 0; i < 600; i++) {
      if (await page.evaluate(until).catch(() => false)) return;
      await page.clock.runFor(50); await page.waitForTimeout(20);
    }
    throw Error(`the store page never got to: ${what}`);
  };
  await pump(() => !!window.__showcase?.preview, 'its test hooks');
  // The store must have taken the aim: the caster-to-target line, on the ground, points that way.
  const placed = await page.evaluate(() => { const { from, to } = window.__showcase; return Math.round(Math.atan2((to.y - from.y) * Math.sqrt(3), to.x - from.x) * 180 / Math.PI); });
  if (placed !== aim && !(aim === 180 && placed === -180)) throw Error(`the store aims at ${placed}°, not the ${aim}° asked for: does it read ?aim=?`);
  // Sound off (the page's clock is then performance.now()), loop off, shake as the store ships it.
  await page.evaluate(() => { for (const id of ['sound', 'loop']) document.getElementById(id).checked = false; });
  // The page casts the skill once when it opens: let that cast run out, so the one recorded below is the Replay's own.
  await pump(() => !window.__showcase.preview()?.active, 'the end of the opening cast');
  // Stop the ticker and the clock: Playwright's fake clock flows with real time until it is paused, and reading a frame back
  // takes longer than a frame lasts, so from here time moves only when this script steps it.
  await page.evaluate(() => window.__showcase.app.ticker.stop());
  await page.clock.pauseAt(await page.evaluate(() => Date.now()) + 1000);
  await page.click('#replay');
  // The cast starts once its assets are in. No fake time passes meanwhile, so its clock starts at 0 on the next step.
  for (let i = 0; i < 600 && !(await page.evaluate(() => window.__showcase.preview()?.active)); i++) await page.waitForTimeout(50);
  if (!(await page.evaluate(() => window.__showcase.preview()?.active))) throw Error('the cast did not start');
  heading = await page.evaluate(() => window.__showcase.preview().heading);
  // Frame i is shown at round(i * 1000 / 60) ms after the cast started: whole milliseconds that average exactly 60 FPS.
  let now = 0, ended = -1;
  for (let i = 0; i < SIM_FPS * 30; i++) {
    const at = Math.round(i * 1000 / SIM_FPS);
    if (at > now) { await page.clock.runFor(at - now); now = at; }
    const keep = i % KEEP === 0;
    const s = await page.evaluate(grab => {
      const { app, preview } = window.__showcase;
      app.ticker.update(performance.now());
      const p = preview();
      return { active: !!p?.active, frozen: !!p?.frozen, png: grab ? app.canvas.toDataURL('image/png') : '', w: app.canvas.width, h: app.canvas.height };
    }, true);
    canvas ??= { width: s.w, height: s.h };
    if (s.frozen) { frozenFrames++; if (firstFrozenAt < 0) firstFrozenAt = at; lastFrozenAt = at; }
    if (!s.active && ended < 0) { ended = at; castMs = at; }
    // On a kept frame, so the poster is the clip's own frame at posterMs.
    const takePoster = posterFrame < 0 && keep && (posterAt === null ? s.frozen : at >= posterAt);
    const png = Buffer.from(s.png.split(',')[1], 'base64');
    if (takePoster) { writeFileSync(join(dir, 'poster.png'), png); posterFrame = frames; }
    if (keep) writeFileSync(join(dir, `f${String(frames++).padStart(5, '0')}.png`), png);
    // Stop where the store would start the next loop, on a kept frame so the video's period is the store's.
    if (ended >= 0 && at - ended >= gapMs && keep) { frames--; rmSync(join(dir, `f${String(frames).padStart(5, '0')}.png`)); break; }
  }
  if (errors.length) throw Error(errors.join('\n'));
  if (ended < 0) throw Error('the cast never ended');
  if (!frozenFrames) throw Error('No hit-stop frame: the preview never reported frozen');
  if (posterFrame < 0) throw Error('No poster frame: --poster-ms is past the end of the clip');
  // The hold to the millisecond: the 60 FPS steps above only bound it. Cast again, step at 60 FPS to the last step before the
  // freeze, then 1 ms at a time to its start, jump to where the first pass still saw it held, and 1 ms at a time to its end.
  await page.click('#replay');
  for (let i = 0; i < 600 && !(await page.evaluate(() => window.__showcase.preview()?.active)); i++) await page.waitForTimeout(50);
  let t = 0;
  const frozenAt = async ms => {
    if (ms > t) { await page.clock.runFor(ms - t); t = ms; }
    return page.evaluate(() => { const { app, preview } = window.__showcase; app.ticker.update(performance.now()); return !!preview()?.frozen; });
  };
  const before = firstFrozenAt - Math.round(1000 / SIM_FPS);
  for (let i = 0; Math.round(i * 1000 / SIM_FPS) <= before; i++) if (await frozenAt(Math.round(i * 1000 / SIM_FPS))) throw Error('the second cast froze early');
  let start = before;
  while (!(await frozenAt(start + 1))) if (++start > firstFrozenAt) throw Error('the second cast did not freeze where the first did');
  start++;
  let end = start + (lastFrozenAt - firstFrozenAt);
  if (!(await frozenAt(end))) throw Error('the second cast did not hold as long as the first');
  while (await frozenAt(end + 1)) if (++end > start + 2000) throw Error('the hold did not end');
  hitStopMs = end + 1 - start;
} finally { await browser.close(); server.close(); }

// The stage is 1000 x 580: its centre 1.6:1 crop, scaled to 960 x 600 (the card's frame).
const cropW = Math.round(canvas.height * W / H / 2) * 2, scale = `crop=${cropW}:${canvas.height},scale=${W}:${H}:flags=lanczos`;
mkdirSync(outDir, { recursive: true });
const files = { mp4: join(outDir, `${out}.mp4`), webm: join(outDir, `${out}.webm`), poster: join(outDir, `${out}.webp`), ...(emitGif ? { gif: join(outDir, `${out}.gif`) } : {}) };
const ff = (...a) => execFileSync('ffmpeg', ['-y', '-loglevel', 'error', ...a], { stdio: 'inherit' });
const seq = ['-framerate', String(SIM_FPS / KEEP), '-i', join(dir, 'f%05d.png'), '-vf', scale];
// Two passes at the average bitrate that fills 90% of the budget over the clip's length: the rest is room for the container.
const kbps = String(Math.floor(MEDIA_BUDGET * 0.9 * 8 / (frames * KEEP / SIM_FPS) / 1000)) + 'k', log = ['-passlogfile', join(dir, 'pass')];
const x264 = ['-c:v', 'libx264', '-preset', 'veryslow', '-b:v', kbps, '-pix_fmt', 'yuv420p', '-profile:v', 'high', '-an', ...log];
ff(...seq, ...x264, '-pass', '1', '-f', 'null', '/dev/null');
ff(...seq, ...x264, '-pass', '2', '-movflags', '+faststart', files.mp4);
const vp9 = ['-c:v', 'libvpx-vp9', '-b:v', kbps, '-row-mt', '1', '-pix_fmt', 'yuv420p', '-an', ...log];
ff(...seq, ...vp9, '-pass', '1', '-f', 'null', '/dev/null');
ff(...seq, ...vp9, '-pass', '2', files.webm);
for (const f of [files.mp4, files.webm]) if (readFileSync(f).length > MEDIA_BUDGET) throw Error(`${basename(f)} is ${readFileSync(f).length} B, over the ${MEDIA_BUDGET} B budget`);
ff('-i', join(dir, 'poster.png'), '-vf', scale, '-c:v', 'libwebp', '-quality', '82', files.poster);
if (emitGif && files.gif) {
  const gifFilter = `fps=20,crop=${cropW}:${canvas.height},scale=720:450:flags=lanczos,split[s0][s1];[s0]palettegen=max_colors=192:stats_mode=diff[p];[s1][p]paletteuse=dither=bayer:bayer_scale=3`;
  ff('-framerate', String(SIM_FPS / KEEP), '-i', join(dir, 'f%05d.png'), '-lavfi', gifFilter, '-loop', '0', files.gif);
}
rmSync(dir, { recursive: true, force: true });

const file = p => { const b = readFileSync(p); return { path: '/media/' + basename(p), bytes: b.length, sha256: sha(b) }; };
const version = p => JSON.parse(readFileSync(resolve(root, p), 'utf8')).version;
const dirty = sh('status --porcelain -- showcase runtime staging') ? '-dirty' : '';
const record = {
  version: 2, skill, name: { vi: bare(staged.name.vi), en: bare(staged.name.en) }, width: W, height: H, fps: SIM_FPS / KEEP, frames,
  durationMs: Math.round(frames * 1000 * KEEP / SIM_FPS), castMs, posterMs: Math.round(posterFrame * 1000 * KEEP / SIM_FPS),
  // Hit-stop as measured on the store's preview at 1 ms steps, and how many of the 60 FPS steps showed it held.
  hitStopMs, hitStopSteps: frozenFrames, aim, heading,
  store: { page: `/${skill}/`, format: staged.format, catalog: { file: 'showcase/src/staged-catalog.json', sha256: sha(catalogBytes) }, commit: sh('rev-parse --short HEAD') + dirty },
  recordedWith: { runtime: version('runtime/package.json'), pixi: version('node_modules/pixi.js/package.json'), browser: `Chromium ${browser.version()} headless, SwiftShader WebGL`,
    stage: `${canvas.width} x ${canvas.height} canvas, centre ${cropW} x ${canvas.height} crop scaled to ${W} x ${H}`, clock: 'Playwright fake clock, ticker stepped at 60 FPS, every second frame kept' },
  date: new Date().toISOString().slice(0, 10),
  files: { mp4: file(files.mp4), webm: file(files.webm), poster: file(files.poster), ...(emitGif && files.gif ? { gif: file(files.gif) } : {}) },
};
if (recordPath) {
  mkdirSync(dirname(recordPath), { recursive: true });
  writeFileSync(recordPath, JSON.stringify(record, null, 2) + '\n');
}
console.log(JSON.stringify({ frames, durationMs: record.durationMs, castMs, posterMs: record.posterMs, hitStopMs, hitStopSteps: frozenFrames, kbps, aim, heading, canvas, mp4: record.files.mp4.bytes, webm: record.files.webm.bytes, poster: record.files.poster.bytes, ...(record.files.gif ? { gif: record.files.gif.bytes } : {}) }));
