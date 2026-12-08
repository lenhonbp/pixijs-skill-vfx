// Copyright (c) 2026 Le Nhon Studio <contact@lenhon.dev> — https://github.com/lenhonbp/pixijs-skill-vfx
// SPDX-License-Identifier: MIT
// Headless Chromium check of the Climax Sword Impact hot paths (runtime/src/climax.ts, runtime/src/sfx-pool.ts):
//   1. ClimaxPlayback.update + render looping casts of the staged atlas: V8 sampling heap profiler, bytes per frame
//      attributed to the two runtime sources (gate: < 0.5 B/frame), plus whole-page bytes for reference.
//   2. SfxVoices.trigger: bytes per trigger attributed to sfx-pool.ts (gate: 0 B).
//   3. OfflineAudioContext render of the pooled cues: scheduled-vs-rendered onset error (gate: < 5 ms).
// Headless Chromium on this machine says nothing about A15 Safari; it only checks allocation and scheduling arithmetic.
//   node runtime/test/bench-climax.mjs [--frames 3600] [--heading 0]
import { build } from 'esbuild';
import { chromium } from 'playwright';
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { dirname, extname, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '../..');
const args = process.argv.slice(2), opt = (n, d) => { const i = args.indexOf(n); return i < 0 ? d : args[i + 1]; };
const frames = Number(opt('--frames', 3600)), heading = Number(opt('--heading', 0)), warmup = Number(opt('--warmup', 12000)), triggerCount = 20000;
const bundle = await build({
  stdin: { resolveDir: root, loader: 'ts', contents: `
    import { Application, Container, Sprite, Texture, ColorMatrixFilter } from 'pixi.js';
    import { ClimaxPlayback, decodeClimaxHeading, loadClimaxAtlas, climaxHeadingFile, climaxSfxEvents, SfxBufferPool, SfxVoices, triggerAudioTimestampMs } from './runtime/src/index';
    const base = '/staging/climax-sword-impact/';
    let app, play, t = 0;
    window.setup = async dir => {
      app = new Application(); await app.init({ width: 480, height: 320, preference: 'webgl', autoStart: false });
      document.body.appendChild(app.canvas);
      const textures = await loadClimaxAtlas(base + 'atlas-climax-sword.json');
      const json = await (await fetch(base + climaxHeadingFile(dir))).json();
      const under = new Container(), actors = new Container(), over = new Container(), world = new Container();
      world.scale.set(0.4); world.position.set(240, 200); world.addChild(under, actors, over); app.stage.addChild(world);
      const targets = [0, 1, 2].map(i => { const s = new Sprite(Texture.WHITE); s.tint = 0x445566; s.width = 40; s.height = 90; s.anchor.set(0.5, 1); s.position.set(-160 + i * 160, 60); actors.addChild(s); return s; });
      play = new ClimaxPlayback({ textures, heading: decodeClimaxHeading(json, Object.keys(textures)), impact: { x: 0, y: 0 }, under, over, targets, colorMatrixFilter: ColorMatrixFilter, onEvent: () => {} });
      return { duration: play.durationMs };
    };
    window.step = n => { for (let i = 0; i < n; i++) { if (!play.update(t)) { play.restart(); t = 0; play.update(0); } app.renderer.render(app.stage); t += 1000 / 60; } };
    let ctx, voices, pool;
    window.audioSetup = async () => {
      ctx = new OfflineAudioContext(1, 48000 * 8, 48000);
      pool = await SfxBufferPool.load(ctx, base + 'sfx/sfx-manifest.json', { format: 'wav' });
      voices = await SfxVoices.create(ctx, pool, { voices: 8 });
      return { size: pool.size, format: pool.format };
    };
    window.triggers = n => { const size = pool.size; for (let i = 0; i < n; i++) voices.trigger(i % size, 7.9); };
    // One cast schedule on a fresh offline context: each cue alone so its rendered onset can be found.
    window.onsets = async () => {
      const out = [];
      for (let id = 0; id < pool.size; id++) {
        const c = new OfflineAudioContext(1, 48000 * 2, 48000), v = await SfxVoices.create(c, pool, { voices: 2 });
        const visualMs = 250 + id * 37.5, at = triggerAudioTimestampMs(visualMs, pool.syncAnchorMs[id]) / 1000;
        v.triggerAtVisual(id, visualMs, 0); // the runtime API: visual - sync_anchor_ms + INK_A15_SUBMIT_AFTER_OUTPUT_MS
        const pcm = (await c.startRendering()).getChannelData(0), ref = pool.buffers[id].getChannelData(0);
        let peak = 0; for (let i = 0; i < ref.length; i++) peak = Math.max(peak, Math.abs(ref[i]));
        const thr = peak * 0.01; // -40 dB of the cue's own peak, the protocol's onset threshold
        let first = -1; for (let i = 0; i < pcm.length; i++) if (Math.abs(pcm[i]) > thr) { first = i; break; }
        let refFirst = 0; for (let i = 0; i < ref.length; i++) if (Math.abs(ref[i]) > thr) { refFirst = i; break; }
        out.push({ id, scheduledMs: at * 1000, renderedMs: first / 48, expectedMs: at * 1000 + (refFirst - pool.onsetFrames[id]) / 48 });
      }
      return out;
    };
  ` },
  bundle: true, write: false, format: 'iife', platform: 'browser', minify: false,
});
const code = bundle.outputFiles[0].text, lines = code.split('\n');
// Line ranges of the two runtime sources in the bundle (esbuild marks each module with a "// path" comment).
const ranges = [];
for (let i = 0, cur = null; i < lines.length; i++) {
  const m = /^\s*\/\/ (\S+\.(?:ts|js|mjs))$/.exec(lines[i]);
  if (m) { if (cur) cur.end = i; cur = /runtime\/src\/(climax|sfx-pool)\.ts$/.test(m[1]) ? { file: m[1], start: i } : null; if (cur) ranges.push(cur); }
  if (i === lines.length - 1 && cur) cur.end = i;
}
for (let i = 0; i < ranges.length; i++) ranges[i].end ??= lines.length;
const fileOf = line => ranges.find(r => line >= r.start && line < r.end)?.file;

const types = { '.json': 'application/json', '.png': 'image/png', '.webp': 'image/webp', '.wav': 'audio/wav', '.webm': 'audio/webm', '.js': 'text/javascript' };
const server = createServer(async (req, res) => {
  const url = decodeURIComponent(req.url.split('?')[0]);
  if (url === '/') { res.setHeader('content-type', 'text/html'); return res.end('<!doctype html><body><script src="/bench.js"></script>'); }
  if (url === '/bench.js') { res.setHeader('content-type', 'text/javascript'); return res.end(code); }
  const file = resolve(root, '.' + url);
  if (!file.startsWith(root + sep)) { res.statusCode = 403; return res.end(); }
  try { const body = await readFile(file); res.setHeader('content-type', types[extname(url)] ?? 'application/octet-stream'); res.end(body); }
  catch { res.statusCode = 404; res.end(); }
}).listen(0, '127.0.0.1');
await new Promise(r => server.once('listening', r));
const port = server.address().port;
const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--js-flags=--expose-gc'] });
try {
  const page = await browser.newPage();
  page.on('pageerror', e => console.error('page error:', e.message));
  await page.goto(`http://127.0.0.1:${port}/`);
  const { duration } = await page.evaluate(d => window.setup(d), heading);
  const cdp = await page.context().newCDPSession(page);
  await cdp.send('HeapProfiler.enable');
  async function sample(fn, arg) {
    await page.evaluate(() => globalThis.gc?.());
    await cdp.send('HeapProfiler.startSampling', { samplingInterval: 32, includeObjectsCollectedByMajorGC: true, includeObjectsCollectedByMinorGC: true });
    await page.evaluate(([f, a]) => window[f](a), [fn, arg]);
    const { profile } = await cdp.send('HeapProfiler.stopSampling');
    const byNode = new Map(), walk = n => { byNode.set(n.id, n); n.children.forEach(walk); }; walk(profile.head);
    let total = 0, own = 0; const runtime = {}, byLine = {};
    for (const s of profile.samples) {
      total += s.size;
      const n = byNode.get(s.nodeId), f = n && n.callFrame.url.endsWith('/bench.js') ? fileOf(n.callFrame.lineNumber) : undefined;
      if (n?.callFrame.url.endsWith("/bench.js")) own += s.size;
      if (f) { runtime[f] = (runtime[f] ?? 0) + s.size; const k = `${n.callFrame.lineNumber}:${n.callFrame.functionName}`; byLine[k] = (byLine[k] ?? 0) + s.size; }
    }
    if (args.includes('--verbose')) for (const [k, b] of Object.entries(byLine).sort((a, b) => b[1] - a[1]).slice(0, 8))
      console.log(`  ${fn} ${b} B at ${k}: ${lines[Number(k.split(':')[0])].trim().slice(0, 140)}`);
    return { total, own, runtime };
  }
  await page.evaluate(n => window.step(n), warmup); // warm-up: pools, shaders, optimizing compiler
  const visual = await sample('step', frames);
  await page.evaluate(() => window.audioSetup());
  await page.evaluate(n => window.triggers(n), triggerCount); // warm-up
  const trig = await sample('triggers', triggerCount);
  const onsets = await page.evaluate(() => window.onsets());
  const rtBytes = Object.values(visual.runtime).reduce((a, b) => a + b, 0), perFrame = rtBytes / frames;
  const trigBytes = trig.runtime['runtime/src/sfx-pool.ts'] ?? 0;
  const worst = Math.max(...onsets.map(o => Math.abs(o.renderedMs - o.expectedMs)));
  console.log(`cast ${duration.toFixed(2)} ms, ${frames} frames at 60 FPS (heading ${heading})`);
  console.log(`runtime (climax.ts + sfx-pool.ts) allocation: ${rtBytes} B sampled = ${perFrame.toFixed(3)} B/frame  [gate < 0.5]`);
  console.log(`attributed sources: ${ranges.map(r => `${r.file} (bundle lines ${r.start}-${r.end})`).join(', ')}`);
  if (ranges.length !== 2) throw Error('could not locate climax.ts and sfx-pool.ts in the bundle');
  console.log(`bench bundle self (Pixi + runtime + harness JS frames): ${(visual.own / frames).toFixed(1)} B/frame`);
  console.log(`whole page (Pixi render included): ${(visual.total / frames).toFixed(1)} B/frame`);
  console.log(`SfxVoices.trigger: ${trigBytes} B over ${triggerCount} triggers in sfx-pool.ts  [gate 0]`);
  for (const o of onsets) console.log(`  soundId ${o.id}: scheduled ${o.scheduledMs.toFixed(3)} ms, onset rendered ${o.renderedMs.toFixed(3)} ms, expected ${o.expectedMs.toFixed(3)} ms`);
  console.log(`worst onset error ${worst.toFixed(3)} ms  [gate < 5]`);
  const ok = perFrame < 0.5 && trigBytes === 0 && worst < 5;
  console.log(ok ? 'PASS' : 'FAIL');
  process.exitCode = ok ? 0 : 1;
} finally { await browser.close(); server.close(); }
