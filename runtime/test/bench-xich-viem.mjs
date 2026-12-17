// Copyright (c) 2026 Le Nhon Studio <contact@lenhon.dev> — https://github.com/lenhonbp/pixijs-skill-vfx
// SPDX-License-Identifier: MIT
// Headless Chromium multi-cast Zero-GC gate for Xích Viêm Đoạt Mệnh (runtime/src/xich-viem.ts + runtime/src/v23-layers.ts):
// N concurrent casts on staggered clocks across 8 headings, looping with restart(). V8 sampling heap profiler (32 B
// interval, major+minor GC included), strict Gate 1: < 0.5 B/frame attributed to runtime/src/xich-viem.ts + v23-layers.ts.
//   node runtime/test/bench-xich-viem.mjs [--pixi 8|7] [--casts 1,3,8] [--frames 3600] [--warmup 6000] [--verbose]
import { build } from 'esbuild';
import { chromium } from 'playwright';
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { dirname, extname, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '../..');
const args = process.argv.slice(2);
const opt = (n, d) => { const i = args.indexOf(n); return i < 0 ? d : args[i + 1]; };
const pixi = Number(opt('--pixi', 8));
const frames = Number(opt('--frames', 3600));
const warmup = Number(opt('--warmup', 6000));
const castList = String(opt('--casts', '1,3,8')).split(',').map(Number);
const HEADINGS = [0, 45, 90, 135, 180, 225, 270, 315];

const bundle = await build({
  stdin: {
    resolveDir: root,
    loader: 'ts',
    contents: `
      import * as PIXI from 'pixi.js';
      import { XichViemDoatMenh, loadXichViemAtlas, V23_LAYER_MASK_ALL } from './runtime/src/index';
      const v8 = Number(PIXI.VERSION.split('.')[0]) >= 8;
      let app, spec, art, casts = [], starts = [], t = 0;
      async function makeApp(width, height) {
        if (v8) {
          const a = new PIXI.Application();
          await a.init({ width, height, preference: 'webgl', autoStart: false, background: 0x14161c });
          document.body.appendChild(a.canvas);
          return a;
        }
        const a = new PIXI.Application({ width, height, autoStart: false, background: 0x14161c });
        document.body.appendChild(a.view);
        return a;
      }
      async function load() {
        spec ??= await (await fetch('/staging/xich-viem-doat-menh/xich-viem-doat-menh.skill.v2.json')).json();
        art ??= await loadXichViemAtlas('/staging/xich-viem-doat-menh/xich-viem-main-atlas.atlas.json', true);
      }
      function makeCast(stage, d, x, y, scale, onEvent) {
        const world = new PIXI.Container(), under = new PIXI.Container(), actors = new PIXI.Container(), over = new PIXI.Container();
        world.position.set(x, y);
        world.addChild(under, actors, over);
        stage.addChild(world);
        return {
          world,
          fx: new XichViemDoatMenh({
            under,
            over,
            impact: { x: 0, y: 0 },
            headingDeg: d,
            scale,
            spec,
            art,
            layerMask: V23_LAYER_MASK_ALL,
            onEvent,
          }),
        };
      }
      window.setup = async n => {
        if (!app) { app = await makeApp(960, 540); await load(); }
        for (const c of casts) { c.fx.destroy(); c.world.destroy({ children: true }); }
        casts = []; starts = []; t = 0;
        for (let i = 0; i < n; i++) {
          const col = i % 4, row = Math.floor(i / 4);
          casts.push(makeCast(app.stage, ${JSON.stringify(HEADINGS)}[i % 8], 130 + col * 230, 310 + row * 200, 0.45, null));
          starts.push(-i * 397);
        }
        return { duration: casts[0].fx.durationMs, version: PIXI.VERSION };
      };
      window.step = n => {
        for (let i = 0; i < n; i++) {
          for (let c = 0; c < casts.length; c++) {
            const local = t - starts[c];
            if (local < 0) continue;
            const fx = casts[c].fx;
            if (!fx.update(local)) { fx.restart(); starts[c] = t; fx.update(0); }
            casts[c].world.position.x += fx.shake[0] * 0;
          }
          app.renderer.render(app.stage);
          t += 1000 / 60;
        }
      };
      window.audit = async () => {
        await load();
        const events = [];
        const a = await makeApp(64, 64);
        const { fx } = makeCast(a.stage, 45, 32, 32, 0.25, e => events.push({ type: e.type, beat: e.beat, tMs: e.tMs }));
        let frozenFrom = -1, frozenTo = -1, maxDebris = 0, maxImpl = 0;
        for (let tt = 0; ; tt += 1000 / 60) {
          const alive = fx.update(tt);
          if (fx.frozen) { if (frozenFrom < 0) frozenFrom = tt; frozenTo = tt; }
          if (fx.debris.activeCount > maxDebris) maxDebris = fx.debris.activeCount;
          if (fx.implosion.particleCount > maxImpl) maxImpl = fx.implosion.particleCount;
          if (!alive) break;
        }
        const out = { events, frozenFrom, frozenTo, maxDebris, maxImpl, timeline: Array.from(fx.timeline), hitStopMs: fx.hitStopMs };
        fx.destroy(); a.destroy(true);
        return out;
      };
    `,
  },
  bundle: true,
  write: false,
  format: 'iife',
  platform: 'browser',
  minify: false,
  alias: pixi === 7 ? { 'pixi.js': 'pixi7' } : {},
});

const code = bundle.outputFiles[0].text;
const lines = code.split('\n');
const ranges = [];
for (let i = 0, cur = null; i < lines.length; i++) {
  const m = /^\s*\/\/ (\S+\.(?:ts|js|mjs))$/.exec(lines[i]);
  if (m) {
    if (cur) cur.end = i;
    cur = /runtime\/src\/(xich-viem|v23-layers)\.ts$/.test(m[1]) ? { file: m[1], start: i } : null;
    if (cur) ranges.push(cur);
  }
}
for (const r of ranges) r.end ??= lines.length;
const fileOf = line => ranges.find(r => line >= r.start && line < r.end)?.file;
if (ranges.length !== 2) throw Error(`could not locate xich-viem.ts and v23-layers.ts in bundle (found ${ranges.length})`);

const types = { '.json': 'application/json', '.png': 'image/png', '.webp': 'image/webp', '.js': 'text/javascript' };
const server = createServer(async (req, res) => {
  const url = decodeURIComponent(req.url.split('?')[0]);
  if (url === '/') { res.setHeader('content-type', 'text/html'); return res.end('<!doctype html><body><script src="/bench.js"></script>'); }
  if (url === '/bench.js') { res.setHeader('content-type', 'text/javascript'); return res.end(code); }
  const file = resolve(root, '.' + url);
  if (!file.startsWith(root + sep)) { res.statusCode = 403; return res.end(); }
  try {
    const body = await readFile(file);
    res.setHeader('content-type', types[extname(url)] ?? 'application/octet-stream');
    res.end(body);
  } catch {
    res.statusCode = 404;
    res.end();
  }
}).listen(0, '127.0.0.1');
await new Promise(r => server.once('listening', r));

const browser = await chromium.launch({
  args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', `--js-flags=--expose-gc ${process.env.XV_JS_FLAGS ?? ''}`],
});
let ok = true;
try {
  const page = await browser.newPage();
  page.on('pageerror', e => { ok = false; console.error('page error:', e.message); });
  await page.goto(`http://127.0.0.1:${server.address().port}/`);
  const cdp = await page.context().newCDPSession(page);
  await cdp.send('HeapProfiler.enable');

  async function sample(n) {
    await page.evaluate(() => globalThis.gc?.());
    await cdp.send('HeapProfiler.startSampling', {
      samplingInterval: 32,
      includeObjectsCollectedByMajorGC: true,
      includeObjectsCollectedByMinorGC: true,
    });
    await page.evaluate(k => window.step(k), n);
    const { profile } = await cdp.send('HeapProfiler.stopSampling');
    const byNode = new Map();
    const walk = x => { byNode.set(x.id, x); x.children.forEach(walk); };
    walk(profile.head);
    let total = 0;
    const runtime = {}, byLine = {};
    for (const s of profile.samples) {
      total += s.size;
      const x = byNode.get(s.nodeId);
      const f = x && x.callFrame.url.endsWith('/bench.js') ? fileOf(x.callFrame.lineNumber) : undefined;
      if (f) {
        runtime[f] = (runtime[f] ?? 0) + s.size;
        const key = `${x.callFrame.lineNumber}:${x.callFrame.functionName}`;
        byLine[key] = (byLine[key] ?? 0) + s.size;
      }
    }
    if (args.includes('--verbose')) {
      for (const [key, b] of Object.entries(byLine).sort((a, b) => b[1] - a[1]).slice(0, 10)) {
        console.log(`  ${b} B at ${key}: ${lines[Number(key.split(':')[0])].trim().slice(0, 140)}`);
      }
    }
    return { total, runtime };
  }

  const audit = await page.evaluate(() => window.audit());
  const held = audit.frozenTo - audit.frozenFrom;
  const auditOk = audit.events.filter(e => e.type === 'beat').length === 4
    && audit.events.some(e => e.type === 'impact')
    && audit.events.some(e => e.type === 'release')
    && audit.events.some(e => e.type === 'end')
    && audit.hitStopMs === 150
    && held > 150 - 1000 / 60 - 1e-6 && held < 150
    && audit.maxImpl === 42
    && audit.maxDebris === 96;
  console.log(`Pixi ${pixi}: audit ${auditOk ? 'PASS' : 'FAIL'} (4 beats, impact ${audit.timeline[2]} ms, freeze span ${held.toFixed(1)} ms, maxImpl ${audit.maxImpl}, maxDebris ${audit.maxDebris})`);
  ok &&= auditOk;

  for (const n of castList) {
    const { duration, version } = await page.evaluate(k => window.setup(k), n);
    await page.evaluate(k => window.step(k), warmup);
    const r = await sample(frames);
    const bytes = Object.values(r.runtime).reduce((a, b) => a + b, 0);
    const per = bytes / frames;
    const pass = per < 0.5;
    ok &&= pass;
    console.log(`pixi ${version} casts ${n}: ${bytes} B sampled in xich-viem.ts + v23-layers.ts over ${frames} frames = ${per.toFixed(3)} B/frame [gate < 0.5] ${pass ? 'PASS' : 'FAIL'}; whole page ${(r.total / frames).toFixed(1)} B/frame; cast ${duration.toFixed(1)} ms`);
  }
} finally {
  await browser.close();
  server.close();
}
console.log(ok ? 'PASS' : 'FAIL');
process.exitCode = ok ? 0 : 1;
