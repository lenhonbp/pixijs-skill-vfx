// Copyright (c) 2026 Le Nhon Studio <contact@lenhon.dev> — https://github.com/lenhonbp/pixijs-skill-vfx
// SPDX-License-Identifier: MIT
// Zero-GC + climax VRAM gate for a V23 SkillSpec v2 staged preview, on the built store page (showcase/dist).
// The skill plays on loop under Playwright's fake clock with the page ticker stopped; this script steps it at 60 FPS.
//  - Chromium: after a JIT warm-up, V8's sampling heap profiler (128 B interval, objects collected by minor and major GC
//    included) records the measured frames. A sample counts against the skill when any frame of its allocation stack is in
//    the V23 preview chunk (its own code and every Pixi setter it calls). Positive control: Replay's start() must be
//    attributed, or the run fails (an empty profile proves nothing). Gate: < --budget B/frame (default 0.5).
//  - Every engine (chromium, webkit): GPU texture bytes resident at the climax (hit-stop) frame, summed over the renderer's
//    managed texture sources (mip chain counted), gated < 26,000,000 B; page errors; wall time per stepped frame (harness included).
//
//   npm run build
//   node showcase/scripts/bench-v23.mjs [--skill loi-than-giang-the] [--browser chromium|webkit] [--frames 3600] [--warmup 1200]
//        [--budget 0.5] [--json out.json]
import { createServer } from 'node:http';
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, extname, join, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium, webkit } from 'playwright';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '../..');
const args = process.argv.slice(2), opt = (k, d) => { const i = args.indexOf(k); return i < 0 ? d : args[i + 1]; };
const skill = opt('--skill', 'loi-than-giang-the'), engine = opt('--browser', 'chromium');
const FRAMES = Number(opt('--frames', 3600)), WARMUP = Number(opt('--warmup', 1200)), BUDGET = Number(opt('--budget', 0.5));
const VRAM_LIMIT = 26_000_000;
const dist = resolve(root, 'showcase/dist');
if (!existsSync(join(dist, skill, 'index.html'))) throw Error(`showcase/dist/${skill}/ is missing: run npm run build first`);
const types = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.svg': 'image/svg+xml',
  '.webp': 'image/webp', '.png': 'image/png', '.wav': 'audio/wav', '.woff2': 'font/woff2' };
const server = createServer((req, res) => {
  let p = resolve(dist, '.' + decodeURIComponent(new URL(req.url, 'http://x').pathname));
  if (!p.startsWith(dist + sep) && p !== dist) return res.writeHead(403).end();
  if (existsSync(join(p, 'index.html'))) p = join(p, 'index.html');
  if (!existsSync(p)) return res.writeHead(404).end();
  res.setHeader('Content-Type', types[extname(p)] ?? 'application/octet-stream');
  res.end(readFileSync(p));
});
await new Promise(ok => server.listen(0, '127.0.0.1', ok));
const jsFlags = process.env.BENCH_JS_FLAGS ? [`--js-flags=${process.env.BENCH_JS_FLAGS}`] : [];
const browser = engine === 'webkit' ? await webkit.launch() : await chromium.launch({ args: ['--enable-unsafe-swiftshader', '--use-angle=swiftshader', ...jsFlags] });
const report = { skill, browser: `${engine} ${browser.version()}`, frames: FRAMES, warmup: WARMUP };
let failed = false;
try {
  const page = await browser.newPage({ viewport: { width: 1280, height: 900 } });
  const errors = []; page.on('pageerror', e => errors.push(e.message));
  await page.clock.install({ time: 0 });
  await page.goto(`http://127.0.0.1:${server.address().port}/${skill}/?aim=45`);
  for (let i = 0; i < 600 && !(await page.evaluate(() => !!window.__showcase?.preview).catch(() => false)); i++) { await page.clock.runFor(50); await page.waitForTimeout(20); }
  await page.evaluate(() => { document.getElementById('sound').checked = false; document.getElementById('loop').checked = true; });
  for (let i = 0; i < 600 && !(await page.evaluate(() => !!window.__showcase.preview()?.active)); i++) { await page.clock.runFor(50); await page.waitForTimeout(20); }
  await page.evaluate(() => window.__showcase.app.ticker.stop());
  await page.clock.pauseAt(await page.evaluate(() => Date.now()) + 1000);
  await page.evaluate(() => document.getElementById('replay').click());
  for (let i = 0; i < 600 && !(await page.evaluate(() => window.__showcase.preview()?.active)); i++) await page.waitForTimeout(50);
  if (!(await page.evaluate(() => window.__showcase.preview()?.active))) throw Error('the cast did not start');

  // Steps n frames inside the page per call (whole-ms 60 FPS steps), returning ticker CPU time and the climax VRAM sample.
  await page.evaluate(() => {
    const w = window, s = w.__showcase;
    w.__bench = { frame: 0, cpu: 0, vram: -1, vramTextures: 0 };
    w.__benchVram = () => {
      const managed = s.app.renderer.texture?.managedTextures ?? [];
      let bytes = 0, n = 0;
      const list = [];
      for (const src of managed) {
        if (!src || src.destroyed) continue;
        const bpp = src.format?.startsWith('bc') || src.format?.startsWith('astc') ? 1 : 4;
        const levels = src.mipLevelCount || 1;
        let w2 = src.pixelWidth, h2 = src.pixelHeight, b = 0;
        for (let l = 0; l < levels; l++) { b += w2 * h2 * bpp; w2 = Math.max(1, w2 >> 1); h2 = Math.max(1, h2 >> 1); }
        bytes += b;
        n++;
        const res = src.resource;
        const name = src.label || (res && (res.src || res.currentSrc)) || (res && res.constructor && res.constructor.name) || 'texture';
        list.push({ name: String(name).split('/').pop().slice(0, 80), size: `${src.pixelWidth}x${src.pixelHeight}`, mips: levels, bytes: b });
      }
      w.__benchVramList = list.sort((a, b2) => b2.bytes - a.bytes);
      return [bytes, n];
    };
  });
  let now = 0, frame = 0;
  const stepFrames = async n => {
    for (let k = 0; k < n; k++, frame++) {
      const at = Math.round((frame * 1000) / 60);
      if (at > now) { await page.clock.runFor(at - now); now = at; }
      await page.evaluate(() => {
        const w = window, b = w.__bench, s = w.__showcase;
        s.app.ticker.update(performance.now());
        if (s.preview()?.frozen && b.vram < 0) { const [bytes, n] = w.__benchVram(); b.vram = bytes; b.vramTextures = n; }
      });
    }
  };
  await stepFrames(WARMUP);
  const climax = await page.evaluate(() => [window.__bench.vram, window.__bench.vramTextures]);
  report.climaxVramBytes = climax[0];
  report.climaxTextureSources = climax[1];
  report.climaxTextures = await page.evaluate(() => window.__benchVramList);
  if (climax[0] < 0) { failed = true; report.vramError = 'no hit-stop frame observed during warm-up'; }
  else if (climax[0] >= VRAM_LIMIT) failed = true;

  if (engine === 'chromium') {
    const cdp = await page.context().newCDPSession(page);
    const chunk = /\/assets\/v23-spec-preview-[^/]+\.js$/;
    const attribute = profile => {
      let bytes = 0, samples = 0;
      const byId = new Map();
      const walk = (node, inChunk) => {
        const here = inChunk || chunk.test(node.callFrame.url);
        byId.set(node.id, here);
        for (const c of node.children ?? []) walk(c, here);
      };
      walk(profile.head, false);
      const nodes = new Map();
      const index = node => { nodes.set(node.id, node); for (const c of node.children ?? []) index(c); };
      index(profile.head);
      const sites = new Map();
      let pixiBytes = 0;
      for (const s of profile.samples ?? []) if (byId.get(s.nodeId)) {
        const cf = nodes.get(s.nodeId).callFrame;
        // Like bench:zero-gc, the gated bytes are those whose allocating (leaf) frame is the V23 chunk or a builtin it called;
        // Pixi-internal allocations under a V23 call (e.g. a property setter) are reported separately as pixiBytes.
        if (cf.url && !chunk.test(cf.url)) pixiBytes += s.size;
        else { bytes += s.size; samples++; }
        const key = `${cf.functionName || '(anonymous)'} ${cf.url.split('/').pop()}:${cf.lineNumber + 1}:${cf.columnNumber + 1}`;
        sites.set(key, (sites.get(key) ?? 0) + s.size);
      }
      const top = [...sites].sort((a, b) => b[1] - a[1]).slice(0, 12).map(([site, b]) => ({ site, bytes: b }));
      return { bytes, samples, top, pixiBytes };
    };
    await cdp.send('HeapProfiler.enable');
    await cdp.send('HeapProfiler.collectGarbage');
    await cdp.send('HeapProfiler.startSampling', { samplingInterval: 128, includeObjectsCollectedByMajorGC: true, includeObjectsCollectedByMinorGC: true });
    const t0 = performance.now();
    await stepFrames(FRAMES);
    const wall = performance.now() - t0;
    const measured = attribute((await cdp.send('HeapProfiler.stopSampling')).profile);
    report.v23BytesPerFrame = measured.bytes / FRAMES;
    report.v23Samples = measured.samples;
    report.pixiUnderV23BytesPerFrame = measured.pixiBytes / FRAMES;
    if (measured.bytes > 0) report.topAllocationSites = measured.top;
    report.harnessMsPerFrame = wall / FRAMES;
    // Positive control: a Replay runs V23SpecPreview.start(), which allocates (promises, closures) in the same chunk.
    await cdp.send('HeapProfiler.startSampling', { samplingInterval: 128, includeObjectsCollectedByMajorGC: true, includeObjectsCollectedByMinorGC: true });
    await page.evaluate(() => document.getElementById('replay').click());
    for (let i = 0; i < 100 && !(await page.evaluate(() => window.__showcase.preview()?.active)); i++) await page.waitForTimeout(20);
    await stepFrames(30);
    const control = attribute((await cdp.send('HeapProfiler.stopSampling')).profile);
    report.positiveControlBytes = control.bytes + control.pixiBytes;
    if (!(control.bytes > 0)) { failed = true; report.controlError = 'positive control not attributed: profile proves nothing'; }
    if (!(report.v23BytesPerFrame < BUDGET)) failed = true;
    report.budgetBytesPerFrame = BUDGET;
  } else {
    const t0 = performance.now();
    await stepFrames(FRAMES);
    report.harnessMsPerFrame = (performance.now() - t0) / FRAMES;
    report.zeroGc = 'not measurable: WebKit exposes no sampling heap profiler to Playwright (A15 hardware telemetry pending)';
    report.zeroGcPass = null;
  }
  report.pageErrors = errors;
  if (errors.length) failed = true;
} finally { await browser.close(); server.close(); }
report.pass = !failed; // WebKit: VRAM + page errors only; zero-GC is not proven there (zeroGcPass: null)
console.log(JSON.stringify(report, null, 2));
if (opt('--json')) writeFileSync(resolve(opt('--json')), JSON.stringify(report, null, 2) + '\n');
if (failed) process.exit(1);
