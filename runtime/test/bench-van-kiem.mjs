// Copyright (c) 2026 Le Nhon Studio <contact@lenhon.dev> — https://github.com/lenhonbp/pixijs-skill-vfx
// SPDX-License-Identifier: MIT
// Headless Chromium multi-cast check of the Vạn Kiếm Trảm Ma hot path (runtime/src/van-kiem.ts + runtime/src/climax.ts):
// N concurrent casts on staggered clocks, each on its own heading, looping with restart(). V8 sampling heap profiler, bytes
// per display frame attributed to the two runtime sources after warm-up (strict gate: < 0.5 B/frame per run, every run).
// --capture writes a contact sheet: the five beats (columns) for every staged heading (rows).
//   node runtime/test/bench-van-kiem.mjs [--pixi 8|7] [--casts 1,3,8] [--frames 3600] [--warmup 12000] [--capture out.png]
//                                        [--out benchmarks/zero-gc-van-kiem.md]
// --out writes the run as a Markdown report (lenhon.dev reads it for the Vạn Kiếm Trảm Ma badge and refuses anything but a PASS).
// Headless SwiftShader says nothing about A15 Safari residency or frame time; it checks allocation and the beat clock only.
import { build } from 'esbuild';
import { chromium } from 'playwright';
import { execSync } from 'node:child_process';
import { createServer } from 'node:http';
import { readFile, writeFile } from 'node:fs/promises';
import { dirname, extname, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '../..');
const args = process.argv.slice(2), opt = (n, d) => { const i = args.indexOf(n); return i < 0 ? d : args[i + 1]; };
const pixi = Number(opt('--pixi', 8)), frames = Number(opt('--frames', 3600)), warmup = Number(opt('--warmup', 12000));
const castList = String(opt('--casts', '1,3,8')).split(',').map(Number), capture = opt('--capture', null), out = opt('--out', null);
const HEADINGS = [0, 45, 90, 135, 180, 225, 270, 315], VRAM_LIMIT = 26_000_000;
const bundle = await build({
  stdin: { resolveDir: root, loader: 'ts', contents: `
    import * as PIXI from 'pixi.js';
    import { ClimaxPlayback, VanKiemTramMa, decodeClimaxHeading, loadClimaxAtlas, loadVanKiemAtlas, climaxHeadingFile, VK_BEATS } from './runtime/src/index';
    const v8 = Number(PIXI.VERSION.split('.')[0]) >= 8;
    const CMF = Object(PIXI).ColorMatrixFilter ?? Object(PIXI).filters.ColorMatrixFilter;
    let app, textures, art, headings = {}, casts = [], starts = [], t = 0, beatLog = [];
    async function makeApp(width, height) {
      if (v8) { const a = new PIXI.Application(); await a.init({ width, height, preference: 'webgl', autoStart: false, background: 0x14161c }); document.body.appendChild(a.canvas); return a; }
      const a = new PIXI.Application({ width, height, autoStart: false, background: 0x14161c, preserveDrawingBuffer: true }); document.body.appendChild(a.view); return a;
    }
    async function load() {
      textures ??= await loadClimaxAtlas('/staging/climax-sword-impact/atlas-climax-sword.json');
      art ??= await loadVanKiemAtlas('/staging/van-kiem-tram-ma/atlas.json');
      for (const d of ${JSON.stringify(HEADINGS)}) headings[d] ??= decodeClimaxHeading(await (await fetch('/staging/climax-sword-impact/' + climaxHeadingFile(d))).json(), Object.keys(textures));
    }
    function cast(stage, d, x, y, scale, onEvent) {
      const world = new PIXI.Container(), under = new PIXI.Container(), actors = new PIXI.Container(), over = new PIXI.Container();
      world.position.set(x, y); world.addChild(under, actors, over); stage.addChild(world);
      const targets = [0, 1, 2].map(i => { const s = new PIXI.Sprite(PIXI.Texture.WHITE); s.tint = 0x445566; s.width = 40 * scale; s.height = 90 * scale; s.anchor.set(0.5, 1); s.position.set((-160 + i * 160) * scale, 60 * scale); actors.addChild(s); return s; });
      return { world, fx: new VanKiemTramMa({ textures, art, heading: headings[d], impact: { x: 0, y: 0 }, under, over, scale, targets, colorMatrixFilter: CMF, onEvent }) };
    }
    window.setup = async n => {
      if (!app) { app = await makeApp(960, 540); await load(); }
      for (const c of casts) { c.fx.destroy(); c.world.destroy({ children: true }); }
      casts = []; starts = []; t = 0;
      for (let i = 0; i < n; i++) {
        const col = i % 4, row = Math.floor(i / 4);
        casts.push(cast(app.stage, ${JSON.stringify(HEADINGS)}[i % 8], 130 + col * 230, 330 + row * 200, 0.4, null));
        starts.push(-i * 397); // staggered clocks so beats overlap across casts
      }
      return { duration: casts[0].fx.durationMs, timeline: Array.from(casts[0].fx.timeline), version: PIXI.VERSION };
    };
    window.step = n => {
      for (let i = 0; i < n; i++) {
        for (let c = 0; c < casts.length; c++) {
          const local = t - starts[c];
          if (local < 0) continue;
          const fx = casts[c].fx;
          if (!fx.update(local)) { fx.restart(); starts[c] = t; fx.update(0); }
          casts[c].world.position.x += fx.shake[0] * 0; // read the shake like a host camera would
        }
        app.renderer.render(app.stage); t += 1000 / 60;
      }
    };
    // Resident texture sources (RGBA8, allocated mip levels) as the renderer manages them.
    window.vram = () => {
      const managed = (app.renderer.texture && app.renderer.texture.managedTextures) || [];
      let bytes = 0, n = 0;
      for (const src of managed) {
        if (!src || src.destroyed) continue;
        let w = src.pixelWidth ?? src.realWidth, h = src.pixelHeight ?? src.realHeight;
        for (let l = 0, levels = src.mipLevelCount || 1; l < levels; l++) { bytes += w * h * 4; w = Math.max(1, w >> 1); h = Math.max(1, h >> 1); }
        n++;
      }
      return { bytes, n };
    };
    // Beat events, blade/mote/ember counts and the freeze for one cast at 60 Hz.
    window.audit = async () => {
      await load(); const events = [], a = await makeApp(64, 64);
      const { fx } = cast(a.stage, 45, 32, 32, 0.05, e => events.push({ type: e.type, beat: e.beat, tMs: e.tMs, target: e.target }));
      let frozenFrom = -1, frozenTo = -1, maxBlades = 0, maxMotes = 0, maxEmbers = 0, maxTrails = 0;
      for (let tt = 0; ; tt += 1000 / 60) {
        const alive = fx.update(tt);
        if (fx.frozen) { if (frozenFrom < 0) frozenFrom = tt; frozenTo = tt; }
        maxBlades = Math.max(maxBlades, fx.blades.filter(s => s.alpha > 0).length);
        maxTrails = Math.max(maxTrails, fx.trails.filter(r => r.length > 1).length);
        maxMotes = Math.max(maxMotes, fx.motes.filter(s => s.alpha > 0).length);
        maxEmbers = Math.max(maxEmbers, fx.embers.filter(s => s.alpha > 0).length);
        if (!alive) break;
      }
      const out = { events, frozenFrom, frozenTo, maxBlades, maxTrails, maxMotes, maxEmbers, pools: { blades: fx.blades.length, motes: fx.motes.length, embers: fx.embers.length }, timeline: Array.from(fx.timeline) };
      fx.destroy(); a.destroy(true); return out;
    };
    window.contact = async (beatTimes) => {
      await load(); const W = 380, H = 300, a = await makeApp(W, H), sheet = document.createElement('canvas');
      sheet.width = W * beatTimes.length + 70; sheet.height = H * 8 + 30;
      const g = sheet.getContext('2d'); g.fillStyle = '#0b0c10'; g.fillRect(0, 0, sheet.width, sheet.height);
      g.fillStyle = '#e8e0c8'; g.font = '14px sans-serif';
      beatTimes.forEach((b, i) => g.fillText(b.label + ' ' + Math.round(b.t) + ' ms', 75 + i * W, 20));
      const view = v8 ? a.canvas : a.view;
      for (let r = 0; r < 8; r++) {
        const d = ${JSON.stringify(HEADINGS)}[r];
        g.fillText(d + '°', 10, 30 + r * H + H / 2);
        const { world, fx } = cast(a.stage, d, W / 2, H * 0.8, 0.5, null);
        for (let i = 0; i < beatTimes.length; i++) {
          fx.restart();
          for (let tt = 0; tt <= beatTimes[i].t; tt += 1000 / 60) fx.update(tt); // stepped so the ribbons carry history
          fx.update(beatTimes[i].t); a.renderer.render(a.stage);
          g.drawImage(view, 70 + i * W, 30 + r * H);
        }
        fx.destroy(); world.destroy({ children: true });
      }
      return sheet.toDataURL('image/png');
    };
  ` },
  bundle: true, write: false, format: 'iife', platform: 'browser', minify: false, alias: pixi === 7 ? { 'pixi.js': 'pixi7' } : {},
});
const code = bundle.outputFiles[0].text, lines = code.split('\n');
const ranges = [];
for (let i = 0, cur = null; i < lines.length; i++) {
  const m = /^\s*\/\/ (\S+\.(?:ts|js|mjs))$/.exec(lines[i]);
  if (m) { if (cur) cur.end = i; cur = /runtime\/src\/(climax|van-kiem)\.ts$/.test(m[1]) ? { file: m[1], start: i } : null; if (cur) ranges.push(cur); }
}
for (const r of ranges) r.end ??= lines.length;
const fileOf = line => ranges.find(r => line >= r.start && line < r.end)?.file;
if (ranges.length !== 2) throw Error('could not locate climax.ts and van-kiem.ts in the bundle');

const types = { '.json': 'application/json', '.png': 'image/png', '.webp': 'image/webp', '.js': 'text/javascript' };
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
const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', `--js-flags=--expose-gc ${process.env.VK_JS_FLAGS ?? ''}`] });
let ok = true, auditLine = '', browserVersion = browser.version();
const rows = [];
try {
  const page = await browser.newPage();
  page.on('pageerror', e => { ok = false; console.error('page error:', e.message); });
  await page.goto(`http://127.0.0.1:${server.address().port}/`);
  const cdp = await page.context().newCDPSession(page);
  await cdp.send('HeapProfiler.enable');
  async function sample(n) {
    await page.evaluate(() => globalThis.gc?.());
    await cdp.send('HeapProfiler.startSampling', { samplingInterval: 32, includeObjectsCollectedByMajorGC: true, includeObjectsCollectedByMinorGC: true });
    await page.evaluate(k => window.step(k), n);
    const { profile } = await cdp.send('HeapProfiler.stopSampling');
    const byNode = new Map(), walk = x => { byNode.set(x.id, x); x.children.forEach(walk); }; walk(profile.head);
    let total = 0; const runtime = {}, byLine = {};
    for (const s of profile.samples) {
      total += s.size;
      const x = byNode.get(s.nodeId), f = x && x.callFrame.url.endsWith('/bench.js') ? fileOf(x.callFrame.lineNumber) : undefined;
      if (f) { runtime[f] = (runtime[f] ?? 0) + s.size; const key = `${x.callFrame.lineNumber}:${x.callFrame.functionName}`; byLine[key] = (byLine[key] ?? 0) + s.size; }
    }
    if (args.includes('--verbose')) for (const [key, b] of Object.entries(byLine).sort((a, b) => b[1] - a[1]).slice(0, 8))
      console.log(`  ${b} B at ${key}: ${lines[Number(key.split(':')[0])].trim().slice(0, 140)}`);
    return { total, runtime };
  }
  const audit = await page.evaluate(() => window.audit());
  const beats = audit.events.filter(e => e.type === 'beat').map(e => `${e.beat}@${e.tMs.toFixed(1)}`).join(' ');
  const flashes = audit.events.filter(e => e.type === 'flash').map(e => `t${e.target}@${e.tMs.toFixed(1)}`).join(' ');
  const tl = audit.timeline, held = audit.frozenTo - audit.frozenFrom;
  console.log(`Pixi ${pixi}: beats ${beats}; impact ${tl[2].toFixed(1)} release ${tl[3].toFixed(1)} end ${tl[5].toFixed(1)} ms; flashes ${flashes}`);
  console.log(`pools blades ${audit.pools.blades} motes ${audit.pools.motes} embers ${audit.pools.embers}; peak visible blades ${audit.maxBlades} trails ${audit.maxTrails} motes ${audit.maxMotes} embers ${audit.maxEmbers}; frozen frames span ${held.toFixed(1)} ms`);
  const auditOk = audit.pools.blades === 16 && audit.maxBlades === 16 && audit.pools.motes === 36 && audit.maxMotes > 0 && audit.maxEmbers > 0
    && Math.abs(tl[3] - tl[2] - 150) < 1e-9 && held > 150 - 1000 / 60 - 1e-6 && held < 150 && audit.events.filter(e => e.type === 'beat').length === 5;
  console.log(`audit ${auditOk ? 'PASS' : 'FAIL'}`); ok &&= auditOk;
  auditLine = `${auditOk ? 'PASS' : 'FAIL'}: 5 beats, impact ${tl[2].toFixed(1)} ms, release ${tl[3].toFixed(1)} ms (a ${(tl[3] - tl[2]).toFixed(0)} ms freeze), end ${tl[5].toFixed(1)} ms, ${audit.pools.blades} swords with ${audit.maxTrails} trails at peak, ${audit.pools.motes} motes, ${audit.pools.embers} embers`;
  for (const n of castList) {
    const { duration, version } = await page.evaluate(k => window.setup(k), n);
    await page.evaluate(k => window.step(k), warmup);
    const r = await sample(frames);
    const vram = await page.evaluate(() => window.vram());
    const bytes = Object.values(r.runtime).reduce((a, b) => a + b, 0), per = bytes / frames, pass = per < 0.5;
    ok &&= pass && vram.bytes < VRAM_LIMIT;
    rows.push({ version, n, bytes, per, pass, page: r.total / frames, duration, vram });
    console.log(`pixi ${version} casts ${n}: ${bytes} B sampled in van-kiem.ts + climax.ts over ${frames} frames = ${per.toFixed(3)} B/frame [gate < 0.5] ${pass ? 'PASS' : 'FAIL'}; whole page ${(r.total / frames).toFixed(1)} B/frame; cast ${duration.toFixed(1)} ms; resident textures ${vram.bytes} B in ${vram.n} sources [gate < ${VRAM_LIMIT}]`);
  }
  if (capture) {
    const t = audit.timeline, labels = ['1 Buildup', '2 Telegraph', '3 Hold', '4 Hit', '5 Embers'];
    const times = [1100, t[2] - 900, t[2] + 75, t[3] + 180, t[3] + 900].map((x, i) => ({ label: labels[i], t: x }));
    const url = await page.evaluate(b => window.contact(b), times);
    await writeFile(capture, Buffer.from(url.split(',')[1], 'base64'));
    console.log(`contact sheet: ${capture}`);
  }
} finally { await browser.close(); server.close(); }
if (out) {
  const sh = c => { try { return execSync(c, { cwd: root, encoding: 'utf8' }).trim(); } catch { return ''; } };
  const commit = sh('git rev-parse --short HEAD') + (sh('git status --porcelain -- runtime') ? '-dirty' : '');
  const failed = rows.filter(r => !r.pass).length, worst = Math.max(...rows.map(r => r.per));
  const vk = JSON.parse(await readFile(resolve(root, 'staging/van-kiem-tram-ma/atlas.json'), 'utf8'));
  const climaxSheets = JSON.parse(await readFile(resolve(root, 'staging/climax-sword-impact/preflight.json'), 'utf8')).rgba8Bytes;
  const declared = climaxSheets + vk.vramBytes;
  ok &&= declared < VRAM_LIMIT;
  const md = [
    '# Vạn Kiếm Trảm Ma: zero-GC playback gate', '',
    `Generated by \`npm run bench:van-kiem -- --out ${out}\` (\`runtime/test/bench-van-kiem.mjs\`) on ${new Date().toISOString().slice(0, 10)}, commit \`${commit}\`, Pixi ${rows[0]?.version ?? pixi}, Chromium ${browserVersion} (headless, SwiftShader WebGL).`, '',
    `Each row keeps N casts of the full skill live at 60 FPS: \`VanKiemTramMa\` over \`ClimaxPlayback\` (the code the VFX Store preview runs), each on its own heading and staggered clock, looping with \`restart()\`. ${warmup} warm-up frames, then ${frames} measured frames under V8's sampling heap profiler (32 B interval). Gate: bytes attributed to \`runtime/src/van-kiem.ts\` and \`runtime/src/climax.ts\` < 0.5 B/frame. Resident texture sources (\`renderer.texture.managedTextures\`, RGBA8, allocated mip levels) must stay < ${VRAM_LIMIT} B in every row.`, '',
    `Declared climax VRAM (RGBA8, full mip chain on mipmapped pages): climax sheets ${climaxSheets} B + Trảm Ma atlas ${vk.vramBytes} B (${vk.pages.map(p => `${p.name} ${p.width}x${p.height}${p.mipmaps ? ' mipmapped' : ''}`).join(', ')}) = **${declared} B** of ${VRAM_LIMIT} B.`, '',
    `Resident textures after warm-up: ${rows.map(r => `${r.n} casts ${r.vram.bytes} B in ${r.vram.n} sources`).join('; ')}: ${rows.every(r => r.vram.bytes < VRAM_LIMIT) ? 'PASS' : 'FAIL'}.`, '',
    `Audit ${auditLine}.`, '',
    `**Result: ${ok ? 'PASS' : 'FAIL'} (${rows.length - failed} of ${rows.length} rows)**; worst ${worst.toFixed(3)} B/frame.`, '',
    '| Casts | Runtime alloc | Sampled bytes | Page alloc | Cast length | Status |', '|---:|---:|---:|---:|---:|---|',
    ...rows.map(r => `| ${r.n} | ${r.per.toFixed(3)} B/frame | ${r.bytes} B | ${r.page.toFixed(1)} B/frame | ${r.duration.toFixed(1)} ms | ${r.pass ? 'PASS' : 'FAIL'} |`), '',
    'Page alloc includes Pixi\'s render bookkeeping and is reported, not gated. Headless SwiftShader says nothing about A15 Safari residency or frame time. V8 only: WebKit exposes no sampling heap profiler to automation.', '',
  ].join('\n');
  await writeFile(resolve(root, out), md);
  console.log(`wrote ${out}`);
}
console.log(ok ? 'PASS' : 'FAIL');
process.exitCode = ok ? 0 : 1;
