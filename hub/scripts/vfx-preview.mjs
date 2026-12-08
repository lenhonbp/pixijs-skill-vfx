// Copyright (c) 2026 Le Nhon Studio <contact@lenhon.dev> — https://github.com/lenhonbp/pixijs-skill-vfx
// SPDX-License-Identifier: MIT
// Records the VFX card's preview on lenhon.dev: one baked pack played start to finish by this repository's runtime (VfxPlayer,
// hit-stop and camera shake on, the zero-GC player options), in headless Chromium, encoded as H.264 MP4 and VP9 WebM with a WebP
// poster at the impact. It writes hub/public/media/<name>.{mp4,webm,webp} and hub/src/data/vfx-preview.json, which the page reads
// for every figure it shows about the clip (duration, hit-stop, size) and which hub/test checks against the files.
//
//   node hub/scripts/vfx-preview.mjs PACK.vfxb [--source TEXT] [--out vfx-preview] [--poster-ms MS] [--no-dissolve]
//
// The poster is the first hit-stop frame (the impact), or the frame at --poster-ms.
//
// The skill's id and names come from the pack's manifest.
//
// From the repository root (Playwright, esbuild and Pixi are root devDependencies); ffmpeg must be on PATH. CHROMIUM_PATH points
// Playwright at a browser of another version if its own is not installed. Simulation at 60 FPS, every second frame kept (30 FPS).
import { build } from 'esbuild';
import { chromium } from 'playwright';
import { createHash } from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:http';
import { tmpdir } from 'node:os';
import { basename, dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '../..');
const args = process.argv.slice(2), opt = k => { const i = args.indexOf(k); return i < 0 ? undefined : args[i + 1]; };
const pack = args.find((a, i) => !a.startsWith('--') && !['--source', '--out', '--poster-ms'].includes(args[i - 1]));
const source = opt('--source') ?? '', out = opt('--out') ?? 'vfx-preview';
if (!pack || !existsSync(pack)) throw Error('Usage: node hub/scripts/vfx-preview.mjs PACK.vfxb [--source TEXT] [--out vfx-preview] [--no-dissolve]');
const dissolve = !args.includes('--no-dissolve'), posterAt = opt('--poster-ms') === undefined ? null : Number(opt('--poster-ms'));
const W = 960, H = 600, SIM_FPS = 60, KEEP = 2, TAIL_MS = 500;
const sha = b => createHash('sha256').update(b).digest('hex');
const packBytes = readFileSync(pack);

const bundle = await build({
  stdin: { resolveDir: root, contents: `
    import { Application, Container, Sprite, Texture } from 'pixi.js';
    import { VfxPlayer, GroundDissolveFilter } from './runtime/src/index';
    import { readContainer } from './runtime/src/format';
    let app, vfx, world;
    window.setup = async (url, w, h, dissolve) => {
      app = new Application();
      await app.init({ width: w, height: h, background: 0x0b0e14, preference: 'webgl', autoStart: false, preserveDrawingBuffer: true, antialias: true });
      document.body.appendChild(app.canvas);
      // The card's stage: a dark floor with a warm glow under the impact, drawn once.
      const c = document.createElement('canvas'); c.width = w; c.height = h;
      const g = c.getContext('2d'), r = g.createRadialGradient(w * .6, h * .7, 0, w * .6, h * .7, w * .62);
      r.addColorStop(0, '#1c1a1d'); r.addColorStop(.55, '#11131a'); r.addColorStop(1, '#0b0e14');
      g.fillStyle = r; g.fillRect(0, 0, w, h);
      app.stage.addChild(new Sprite(Texture.from(c)));
      world = new Container(); app.stage.addChild(world);
      const buffer = await (await fetch(url)).arrayBuffer(), manifest = readContainer(buffer).manifest;
      vfx = new VfxPlayer(app, { hitstop: true, recycleHandles: true, reuseEvents: true, maxResidentDirections: 1, shake: { target: world },
        groundDissolve: dissolve && GroundDissolveFilter.supported(app) ? { filter: GroundDissolveFilter } : undefined });
      await vfx.load(url);
      return { id: manifest.id, name: manifest.name, durationMs: manifest.durationMs ?? null, cues: manifest.cues.map(c => ({ t: c.t, type: c.type, ms: c.ms ?? null })) };
    };
    // No per-play hitstop option: it would replace the pack's own hit-stop cue with the 32 ms contact freeze.
    window.cast = (id, from, to) => vfx.play(id, { from, to, fitDistance: true, parent: world });
    // Advances one simulation step and renders. Returns what the frame shows: still playing, frozen by hit-stop.
    window.step = dt => { vfx.update(dt); app.render(); return { playing: vfx.playing, frozen: vfx.frozen }; };
    window.grab = () => app.canvas.toDataURL('image/png');
  ` },
  bundle: true, format: 'esm', write: false, logLevel: 'error',
});
const server = createServer((req, res) => {
  const p = new URL(req.url, 'http://x').pathname;
  if (p === '/') { res.setHeader('Content-Type', 'text/html'); return res.end('<!doctype html><body style="margin:0;background:#0b0e14"><script type="module" src="/b.js"></script>'); }
  if (p === '/b.js') { res.setHeader('Content-Type', 'text/javascript'); return res.end(bundle.outputFiles[0].text); }
  if (p === '/pack.vfxb') return res.end(packBytes);
  res.writeHead(404).end();
});
await new Promise(ok => server.listen(0, '127.0.0.1', ok));
const browser = await chromium.launch({ args: ['--enable-unsafe-swiftshader', '--use-angle=swiftshader'] });
const dir = mkdtempSync(join(tmpdir(), 'vfx-preview-'));
let info, frames = 0, posterFrame = -1, frozenFrames = 0, simMs = 0;
try {
  const page = await browser.newPage({ viewport: { width: W, height: H } });
  const errors = []; page.on('pageerror', e => errors.push(e.message));
  await page.goto(`http://127.0.0.1:${server.address().port}/`); await page.waitForFunction(() => window.setup);
  info = await page.evaluate(([w, h, d]) => window.setup('/pack.vfxb', w, h, d), [W, H, dissolve]);
  // fitDistance sizes the cast to the caster-target distance: caster and target about a quarter in from each side.
  await page.evaluate(([id, w, h]) => window.cast(id, { x: w * 0.25, y: h * 0.73 }, { x: w * 0.77, y: h * 0.71 }), [info.id, W, H]);
  const dt = 1000 / SIM_FPS;
  let tail = 0, wasFrozen = false;
  for (let i = 0; i < SIM_FPS * 30; i++) {
    const s = await page.evaluate(d => window.step(d), dt);
    simMs += dt;
    if (s.frozen) frozenFrames++;
    // The poster is the first frame of the hit-stop (the impact, held), or the first kept frame at --poster-ms.
    const takePoster = posterFrame < 0 && (posterAt === null ? s.frozen && !wasFrozen : i % KEEP === 0 && simMs >= posterAt);
    wasFrozen = s.frozen;
    if (i % KEEP === 0 || takePoster) {
      const png = Buffer.from((await page.evaluate(() => window.grab())).split(',')[1], 'base64');
      if (takePoster) { writeFileSync(join(dir, 'poster.png'), png); posterFrame = frames; }
      if (i % KEEP === 0) writeFileSync(join(dir, `f${String(frames++).padStart(5, '0')}.png`), png);
    }
    if (!s.playing) { tail += dt; if (tail >= TAIL_MS) break; }
  }
  if (errors.length) throw Error(errors.join('\n'));
  if (!frozenFrames) throw Error('No hit-stop frame: the pack has no hit or hitstop cue, or hit-stop did not run');
  if (posterFrame < 0) throw Error('No poster frame: --poster-ms is past the end of the clip');
} finally { await browser.close(); server.close(); }

const media = resolve(root, 'hub/public/media'), files = { mp4: join(media, `${out}.mp4`), webm: join(media, `${out}.webm`), poster: join(media, `${out}.webp`) };
const ff = (...a) => execFileSync('ffmpeg', ['-y', '-loglevel', 'error', ...a], { stdio: 'inherit' });
const seq = ['-framerate', String(SIM_FPS / KEEP), '-i', join(dir, 'f%05d.png')];
ff(...seq, '-c:v', 'libx264', '-preset', 'veryslow', '-crf', '27', '-pix_fmt', 'yuv420p', '-profile:v', 'high', '-movflags', '+faststart', '-an', files.mp4);
ff(...seq, '-c:v', 'libvpx-vp9', '-b:v', '0', '-crf', '38', '-row-mt', '1', '-pix_fmt', 'yuv420p', '-an', files.webm);
ff('-i', join(dir, 'poster.png'), '-c:v', 'libwebp', '-quality', '82', files.poster);
rmSync(dir, { recursive: true, force: true });

const file = p => { const b = readFileSync(p); return { path: '/media/' + basename(p), bytes: b.length, sha256: sha(b) }; };
const version = p => JSON.parse(readFileSync(resolve(root, p), 'utf8')).version;
const hitstopCue = info.cues.find(c => c.type === 'hitstop');
const record = {
  version: 1, skill: info.id, name: { vi: info.name.vi, en: info.name.en }, width: W, height: H, fps: SIM_FPS / KEEP, frames,
  durationMs: Math.round(frames * 1000 * KEEP / SIM_FPS), posterMs: Math.round(posterFrame * 1000 * KEEP / SIM_FPS),
  // Hit-stop as recorded: the frames the player held (it freezes on the pack's hitstop cue and on each hit contact).
  hitStopMs: Math.round(frozenFrames * 1000 / SIM_FPS), packHitStopCueMs: hitstopCue?.ms ?? null,
  pack: { file: basename(pack), bytes: packBytes.length, sha256: sha(packBytes) }, source,
  groundDissolve: dissolve,
  recordedWith: { runtime: version('runtime/package.json'), pixi: version('node_modules/pixi.js/package.json'), browser: 'Chromium headless, SwiftShader WebGL' },
  date: new Date().toISOString().slice(0, 10),
  files: { mp4: file(files.mp4), webm: file(files.webm), poster: file(files.poster) },
};
writeFileSync(resolve(root, 'hub/src/data/vfx-preview.json'), JSON.stringify(record, null, 2) + '\n');
console.log(JSON.stringify({ frames, durationMs: record.durationMs, posterMs: record.posterMs, hitStopMs: record.hitStopMs, mp4: record.files.mp4.bytes, webm: record.files.webm.bytes, poster: record.files.poster.bytes }));
