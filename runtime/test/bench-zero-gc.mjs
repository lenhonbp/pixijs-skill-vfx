// Copyright (c) 2026 Le Nhon Studio <contact@lenhon.dev> — https://github.com/lenhonbp/pixijs-skill-vfx
// SPDX-License-Identifier: MIT
// Strict zero-GC playback gate: bytes the runtime's own source allocates per frame while 1 and 10 casts of a baked pack play
// at once, gated at < 0.5 B/frame. Not part of `check:runtime` (about 40 s per pack and cast count).
//
//   npm run bench:zero-gc [-- PACK.vfxb ...] [--instanced ID,...] [--casts 1,10] [--runs 1] [--frames 6000] [--warmup 1800]
//                         [--jit-warmup 3600] [--budget 0.5] [--out benchmarks/zero-gc.md | --no-write] [--json REPORT.json]
//
// Without PACK or --instanced arguments it runs the Free packs in showcase/public/packs/free (fetch them first, see README).
// --instanced ID runs every direction of that instanced pack (format lenhon-vfx-instanced) from showcase/src/instanced-catalog.json:
// read from INSTANCED_DIR when set, else from its immutable CDN release, and checked against the catalogue's SHA-256. An instanced
// pack plays through InstancedPlayback, one playback per live cast, each re-placed every frame (as when the camera or target moves)
// and reused when its cast ends (its cast clock rewinds to 0 and place() moves it to the next pre-built anchors), with the
// catalogue's runtime hit-stop and camera shake. Each other pack is loaded
// on its own page with the zero-GC player configuration (recycled handles, reused events, hit-stop, native ground dissolve where
// the GPU has it, one resident direction) and kept at N live casts: the frame a cast ends, the next one starts, from a fixed set of
// pre-built cast options, so the harness allocates nothing itself. After an unmeasured JIT warm-up (once-per-cast code needs many
// casts before V8 optimizes it) and a warm-up, V8's sampling heap profiler (128 B interval, objects collected by minor and major GC
// included) records the measured frames; samples whose allocating frame is a line of `runtime/src` are the runtime's bytes.
// A positive control (getManifest() clones the manifest) must then be attributed to the runtime, or the row fails: an empty
// profile proves nothing.
// The default window is 6,000 frames (100 s of play): one 12 B sample at the 128 B interval scales to ~132 B, so a 1,200-frame
// window resolves only 0.11 B/frame and a handful of one-off V8 tier-up/deopt samples decides a < 0.5 gate. Pooled objects made
// from scratch inside the window are counted too (expected 0).
import { build } from 'esbuild';
import { chromium } from 'playwright';
import { readFile, readdir, writeFile, mkdir } from 'node:fs/promises';
import { existsSync, readFileSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { createServer } from 'node:http';
import { basename, dirname, join, resolve, relative } from 'node:path';
import { createHash } from 'node:crypto';
import { fileURLToPath } from 'node:url';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '../..');
const args = process.argv.slice(2), valued = new Set(['--casts', '--runs', '--frames', '--warmup', '--jit-warmup', '--budget', '--out', '--json', '--instanced']);
const opt = name => { const i = args.indexOf(name); return i < 0 ? undefined : args[i + 1]; };
const files = args.filter((a, i) => !a.startsWith('--') && !valued.has(args[i - 1]));
const casts = (opt('--casts') ?? '1,10').split(',').map(Number), runs = Number(opt('--runs') ?? 1);
const FRAMES = Number(opt('--frames') ?? 6000), WARMUP = Number(opt('--warmup') ?? 1800), JIT_WARMUP = Number(opt('--jit-warmup') ?? 3600);
const verbose = args.includes('--verbose'), budget = Number(opt('--budget') ?? 0.5), FPS = 60, SAMPLE_INTERVAL = 128, CONTROL_CALLS = 64;
const out = args.includes('--no-write') ? null : resolve(root, opt('--out') ?? 'benchmarks/zero-gc.md'), json = opt('--json');
if (!casts.length || casts.some(n => !Number.isSafeInteger(n) || n < 1)) throw Error('--casts takes positive integers');
if (![runs, FRAMES, WARMUP].every(n => Number.isSafeInteger(n) && n > 0) || !(JIT_WARMUP >= 0) || !(budget > 0)) throw Error('Invalid --runs/--frames/--warmup/--jit-warmup/--budget');
const free = resolve(root, 'showcase/public/packs/free'), instancedIds = (opt('--instanced') ?? '').split(',').filter(Boolean);
// A pack: its file name, its bytes, and (instanced only) the catalogue's runtime hit-stop.
const local = f => ({ name: basename(f), path: f, read: () => readFile(f) });
const packs = files.length || instancedIds.length ? files.map(f => local(resolve(f)))
  : existsSync(free) ? (await readdir(free)).filter(f => f.endsWith('.vfxb') && !f.endsWith('.m.vfxb')).sort().map(f => local(resolve(free, f))) : [];
for (const p of packs) if (!existsSync(p.path)) throw Error(`Missing pack ${p.path}`);
if (instancedIds.length) {
  const catalog = JSON.parse(readFileSync(resolve(root, 'showcase/src/instanced-catalog.json'), 'utf8'));
  for (const id of instancedIds) {
    const entry = catalog.packs.find(p => p.id === id);
    if (!entry) throw Error(`--instanced ${id}: not in showcase/src/instanced-catalog.json`);
    for (const { file, sha256 } of [entry, ...Object.values(entry.directions ?? {})]) {
      const url = `${entry.base.replace(/\/+$/, '')}/${entry.release}/${file}`;
      const bytes = process.env.INSTANCED_DIR ? await readFile(join(process.env.INSTANCED_DIR, file))
        : await fetch(url).then(async r => { if (!r.ok) throw Error(`${url}: HTTP ${r.status}`); return Buffer.from(await r.arrayBuffer()); });
      if (createHash('sha256').update(bytes).digest('hex') !== sha256) throw Error(`${file}: SHA-256 does not match the catalogue`);
      packs.push({ name: file, read: async () => bytes, hitStopMs: entry.hitStopMs ?? 0 });
    }
  }
}
if (!packs.length) throw Error('No packs: pass PACK.vfxb files or --instanced ID, or run node skills/lenhon-vfx/scripts/fetch-packs.mjs --all --out showcase/public/packs/free');

const bundle = await build({
  stdin: { resolveDir: root, contents: `
    import { Application, Container } from 'pixi.js';
    import { VfxPlayer, GroundDissolveFilter } from './runtime/src/index';
    import { readContainer, readLvfx } from './runtime/src/format';
    import { InstancedPack, InstancedPlayback, isInstancedManifest, readInstancedContainer } from './runtime/src/instanced';
    let app, vfx, id, dt, count, options, next = 0, made = 0;
    let playbacks, clocks, placed, ended, under, over, buffer;
    window.setup = async (url, instances, fps, hitStopMs) => {
      app = new Application();
      await app.init({ width: 320, height: 180, background: 0x171922, preference: 'webgl', autoStart: false });
      document.body.appendChild(app.canvas);
      const stage = new Container(); stage.scale.set(0.46); app.stage.addChild(stage);
      buffer = await (await fetch(url)).arrayBuffer();
      if (isInstancedManifest(readLvfx(buffer).manifest)) return setupInstanced(url, stage, instances, fps, hitStopMs);
      const dissolve = GroundDissolveFilter.supported(app);
      vfx = new VfxPlayer(app, { hitstop: true, recycleHandles: true, reuseEvents: true, maxResidentDirections: 1,
        groundDissolve: dissolve ? { filter: GroundDissolveFilter } : undefined });
      // Counts pooled objects made from scratch, so a sampled allocation can be told apart from a pool growing.
      for (const k of ['actives', 'plans', 'quadRefs', 'sprites', 'roots']) { const pool = vfx[k], make = pool?.make; if (!make) continue; pool.make = () => (made++, make()); }
      id = readContainer(buffer).manifest.id;
      await vfx.load(url);
      dt = 1000 / fps; count = instances;
      // Built once: varied distances and both facings, so placement, mirroring and fitDistance all run.
      options = Array.from({ length: Math.max(10, instances) }, (_, k) => {
        const x = 350 + (k * 29) % 100, y = 120 + (k * 37) % 100;
        return { from: { x, y }, to: { x: x + ((k & 1) ? -1 : 1) * (160 + (k * 31) % 130), y: y + (k * 17) % 130 - 65 }, fitDistance: true, parent: stage };
      });
      const gl = app.renderer.gl;
      return { id, dissolve, renderer: gl.getParameter(gl.VERSION) + ' / ' + gl.getParameter(gl.RENDERER) };
    };
    window.run = frames => {
      let started = 0, live = 0;
      const made0 = made;
      for (let i = 0; i < frames; i++) {
        while (vfx.playing < count) { vfx.play(id, options[next]); next = (next + 1) % options.length; started++; }
        live += vfx.playing;
        vfx.update(dt); app.render();
      }
      return { started, live: live / frames, grown: made - made0 };
    };
    window.control = n => { let k = 0; for (let i = 0; i < n; i++) if (vfx.getManifest(id)) k++; return k; };
    // Instanced: one InstancedPlayback per live cast, staggered over the cast and reused when it ends.
    async function setupInstanced(url, stage, instances, fps, hitStopMs) {
      const pack = await InstancedPack.load(url);
      id = pack.manifest.id; dt = 1000 / fps; count = instances;
      under = new Container(); over = new Container(); stage.addChild(under, over);
      options = Array.from({ length: Math.max(10, instances) }, (_, k) => {
        const x = 300 + (k * 29) % 100, y = 200 + (k * 37) % 100;
        return { caster: { x, y }, target: { x: x + ((k & 1) ? -1 : 1) * (160 + (k * 31) % 130), y: y + (k * 17) % 130 - 65 }, viewport: { x: 348, y: 196 }, shake: 1 };
      });
      playbacks = Array.from({ length: instances }, (_, k) => new InstancedPlayback(pack, { ...options[k % options.length], under, over, hitStopMs }));
      clocks = Float64Array.from(playbacks, (p, k) => k * p.castMs / instances);
      placed = Int32Array.from(playbacks, (p, k) => k % options.length); ended = new Uint8Array(instances);
      window.run = runInstanced; window.control = controlInstanced;
      const gl = app.renderer.gl;
      return { id, dissolve: false, renderer: gl.getParameter(gl.VERSION) + ' / ' + gl.getParameter(gl.RENDERER) };
    }
    function runInstanced(frames) {
      let started = 0, live = 0;
      const sprites0 = under.children.length + over.children.length;
      for (let i = 0; i < frames; i++) {
        for (let k = 0; k < count; k++) {
          const p = playbacks[k];
          // A cast that ended last frame starts again at the next pre-built anchors.
          if (ended[k]) { ended[k] = 0; clocks[k] = 0; placed[k] = next; next = (next + 1) % options.length; started++; }
          // Re-placed every frame from this one call, as a game loop does while the camera or the target moves.
          p.place(options[placed[k]]);
          if (p.update(clocks[k])) live++; else ended[k] = 1;
          clocks[k] += dt;
        }
        app.render();
      }
      return { started, live: live / frames, grown: under.children.length + over.children.length - sprites0 };
    }
    // Positive control: decoding the container again allocates in runtime/src (the manifest, the sheet map).
    function controlInstanced(n) { let k = 0; for (let i = 0; i < n; i++) if (readInstancedContainer(buffer).manifest) k++; return k; }
  ` },
  bundle: true, format: 'esm', write: false, sourcemap: false, logLevel: 'error',
});
const code = bundle.outputFiles[0].text;
// Which bundle lines are the runtime's own source: esbuild marks every module with "// <path>" (the harness is "// <stdin>").
const runtimeLines = new Set(); let inRuntime = false;
code.split('\n').forEach((line, i) => { const m = line.match(/^\/\/ (<stdin>|\S+\.(?:ts|js|mjs))$/); if (m) inRuntime = m[1].startsWith('runtime/src/'); if (inRuntime) runtimeLines.add(i); });

const server = createServer(async (req, res) => {
  const p = new URL(req.url, 'http://x').pathname, m = p.match(/^\/pack-(\d+)\.vfxb$/);
  if (p === '/') { res.setHeader('Content-Type', 'text/html'); return res.end('<script type="module" src="/b.js"></script>'); }
  if (p === '/b.js') { res.setHeader('Content-Type', 'text/javascript'); return res.end(code); }
  if (p === '/favicon.ico') return res.writeHead(204).end(); // the browser's own request, not a page error
  if (m && packs[+m[1]]) return res.end(await packs[+m[1]].read());
  res.writeHead(404).end();
});
await new Promise(ok => server.listen(0, '127.0.0.1', ok));
const origin = `http://127.0.0.1:${server.address().port}`;

function attribute(profile) {
  let own = 0, page = 0; const by = new Map(), sites = new Map(), siteOf = new Map(), sizes = new Map();
  const walk = node => {
    page += node.selfSize;
    const f = node.callFrame;
    if (node.selfSize && f.url === origin + '/b.js' && runtimeLines.has(f.lineNumber)) { own += node.selfSize; const k = f.functionName || '(anon)'; by.set(k, (by.get(k) ?? 0) + node.selfSize);
      const site = `${k} ${f.lineNumber}:${f.columnNumber}`; sites.set(site, (sites.get(site) ?? 0) + node.selfSize); siteOf.set(node.id, site); }
    node.children.forEach(walk);
  };
  walk(profile.head);
  // Raw object sizes behind each sampled runtime site (a 12 B sample is a boxed double under pointer compression).
  for (const s of profile.samples ?? []) { const site = siteOf.get(s.nodeId); if (site) sizes.set(site, [...(sizes.get(site) ?? []), s.size]); }
  return { own, page, top: [...by].sort((a, b) => b[1] - a[1]).slice(0, 4), sites, sizes };
}

const bundleLines = code.split('\n');
// --verbose: every sampled runtime allocation site with its bundle line. BENCH_JS_FLAGS passes V8 flags (e.g. --trace-deopt).
const jsFlags = process.env.BENCH_JS_FLAGS ? [`--js-flags=${process.env.BENCH_JS_FLAGS}`] : [];
const browser = await chromium.launch({ args: ['--enable-unsafe-swiftshader', '--use-angle=swiftshader', ...jsFlags] });
const rows = [];
let instancedRows = false;
try {
  for (let run = 1; run <= runs; run++) for (let i = 0; i < packs.length; i++) for (const n of casts) {
    const page = await browser.newPage(), errors = [];
    page.on('pageerror', e => errors.push(e.message));
    page.on('console', msg => { if (msg.type() === 'error') errors.push(`${msg.text()} ${msg.location()?.url ?? ''}`); });
    try {
      await page.goto(origin + '/'); await page.waitForFunction(() => window.setup);
      const info = await page.evaluate(([u, n, f, h]) => window.setup(u, n, f, h), [`/pack-${i}.vfxb`, n, FPS, packs[i].hitStopMs ?? 0]);
      if (packs[i].hitStopMs !== undefined) instancedRows = true;
      if (JIT_WARMUP) await page.evaluate(k => window.run(k), JIT_WARMUP);
      await page.evaluate(k => window.run(k), WARMUP);
      const cdp = await page.context().newCDPSession(page);
      await cdp.send('HeapProfiler.enable'); await cdp.send('HeapProfiler.collectGarbage');
      const sample = async (fn, k) => {
        await cdp.send('HeapProfiler.startSampling', { samplingInterval: SAMPLE_INTERVAL, includeObjectsCollectedByMajorGC: true, includeObjectsCollectedByMinorGC: true });
        const result = await page.evaluate(([fn, k]) => window[fn](k), [fn, k]);
        return { result, ...attribute((await cdp.send('HeapProfiler.stopSampling')).profile) };
      };
      if (jsFlags.length) console.error(`== measure begin ${packs[i].name} x${n} run ${run}`);
      const measured = await sample('run', FRAMES);
      if (jsFlags.length) console.error('== measure end');
      const control = await sample('control', CONTROL_CALLS);
      const row = { run, pack: packs[i].name, id: info.id, casts: n, dissolve: info.dissolve, renderer: info.renderer,
        started: measured.result.started, live: measured.result.live, poolGrowth: measured.result.grown, runtimeBytes: measured.own, perFrame: measured.own / FRAMES,
        pagePerFrame: measured.page / FRAMES, controlBytes: control.own, top: measured.top, errors };
      row.fail = [row.perFrame >= budget && `runtime ${row.perFrame.toFixed(3)} B/frame >= ${budget}`,
        row.live < n - 0.5 && `only ${row.live.toFixed(1)} of ${n} casts live`, row.started < n && 'no recast in the measured window',
        control.own < 1024 && `positive control not attributed (${control.own} B)`, errors.length && `${errors.length} page errors`].filter(Boolean);
      rows.push(row);
      console.log(`${row.fail.length ? 'FAIL' : 'PASS'} run ${run} ${row.pack} x${n}: ${row.perFrame.toFixed(3)} B/frame runtime` +
        (row.top.length ? ` [${row.top.map(([k, v]) => `${k} ${v} B`).join(', ')}]` : '') + `, page ${row.pagePerFrame.toFixed(0)} B/frame, ` +
        `${row.started} casts started, ${row.poolGrowth} pooled objects made, control ${control.own} B${row.fail.length ? ' -> ' + row.fail.join('; ') : ''}`);
      if (verbose) for (const [site, bytes] of measured.sites) {
        const [, line, col] = site.match(/ (\d+):(\d+)$/).map(Number);
        console.log(`  ${bytes} B at ${site} (objects: ${(measured.sizes.get(site) ?? []).join(', ')} B): ${bundleLines[line].slice(Math.max(0, col - 60), col + 80).trim()}`);
      }
      if (errors.length) console.log(errors.join('\n'));
    } finally { await page.close(); }
  }
} finally { await browser.close(); server.close(); }

const failed = rows.filter(r => r.fail.length);
const git = (...a) => { try { return execFileSync('git', a, { cwd: root, encoding: 'utf8' }).trim(); } catch { return 'unknown'; } };
const version = p => JSON.parse(readFileSync(resolve(root, p), 'utf8')).version;
const max = n => Math.max(0, ...rows.filter(r => r.casts === n).map(r => r.perFrame));
const md = [
  '# Runtime benchmark: strict zero-GC playback gate', '',
  `Generated by \`npm run bench:zero-gc\` (\`runtime/test/bench-zero-gc.mjs\`) on ${new Date().toISOString().slice(0, 10)}, commit \`${git('describe', '--always', '--dirty', '--exclude', '*')}\`, ` +
  `runtime ${version('runtime/package.json')}, Pixi ${version('node_modules/pixi.js/package.json')}, Chromium ${browser.version()} (headless, SwiftShader WebGL).`, '',
  `Each row keeps N casts of one pack live at ${FPS} FPS, rendering every frame: ${JIT_WARMUP} JIT warm-up frames and ${WARMUP} warm-up frames, then ${FRAMES} measured frames ` +
  `under V8's sampling heap profiler (${SAMPLE_INTERVAL} B interval). Gate: bytes attributed to \`runtime/src\` < ${budget} B/frame, with a positive control.`, '',
  ...(instancedRows ? ['Instanced packs (`lenhon-vfx-instanced`) play through `InstancedPlayback` with the catalogue\'s runtime hit-stop and camera shake: one playback per live cast, ' +
    're-placed every frame (as when the camera or the target moves) and reused when its cast ends (the cast clock rewinds to 0 and `place()` moves it). ' +
    'Pool growth counts sprites added in the window. ' +
    'Constructing a playback creates its sprites and is setup, outside the window. The control decodes the container again.', ''] : []),
  `**Result: ${failed.length ? `FAIL (${failed.length} of ${rows.length} rows)` : `PASS (${rows.length} rows)`}**; worst ${casts.map(n => `${n} cast${n > 1 ? 's' : ''} ${max(n).toFixed(3)} B/frame`).join(', ')}.`, '',
  '| Run | Pack | Casts | Runtime alloc | Top runtime sites | Page alloc | Casts started | Pool growth | Control | Status |', '|---:|---|---:|---:|---|---:|---:|---:|---:|---|',
  ...rows.map(r => `| ${r.run} | ${r.pack} | ${r.casts} | ${r.perFrame.toFixed(3)} B/frame | ${r.top.map(([k, v]) => `${k} ${v} B`).join(', ') || '-'} | ${r.pagePerFrame.toFixed(0)} B/frame | ${r.started} | ${r.poolGrowth} | ${r.controlBytes} B | ${r.fail.length ? 'FAIL: ' + r.fail.join('; ') : 'PASS'} |`),
  '', 'Page alloc includes Pixi\'s render bookkeeping and is reported, not gated. V8 only: WebKit exposes no sampling heap profiler to automation.', '',
];
if (out) { await mkdir(dirname(out), { recursive: true }); await writeFile(out, md.join('\n')); console.log(`wrote ${relative(root, out)}`); }
if (json) await writeFile(resolve(json), JSON.stringify({ budget, frames: FRAMES, warmup: WARMUP, jitWarmup: JIT_WARMUP, samplingInterval: SAMPLE_INTERVAL, browser: browser.version(), rows }, null, 2) + '\n');
if (failed.length) { console.log(`FAIL: ${failed.length} of ${rows.length} rows at or over ${budget} B/frame`); process.exitCode = 1; }
