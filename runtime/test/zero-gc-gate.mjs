// Copyright (c) 2026 Le Nhon Studio <contact@lenhon.dev> — https://github.com/lenhonbp/pixijs-skill-vfx
// SPDX-License-Identifier: MIT
// Generic zero-GC allocation gate for any skill (ZeroGCPixiHelper, docs/zero-gc-pixi-helper.md).
//
//   npm run gate:zero-gc -- [SCENARIO ...] [--casts 1,3,8] [--warmup 30000] [--frames 7200] [--runs 1] [--flags polish]
//                           [--budget 0.5] [--browser | --chromium-like] [--json REPORT.json] [--verbose] [--no-prime]
//
// A scenario is runtime/test/zero-gc-scenarios/<name>.ts (or a path) that default-exports a GateScenario (types.ts): which
// runtime sources belong to the skill (`files`), how to build N concurrent casts and how to step them. With no SCENARIO the
// gate runs every scenario in that folder. For each scenario and cast count it runs `warmup` unmeasured frames (pools fill,
// V8 tiers up), then `frames` frames under V8's sampling heap profiler (32 B interval, objects already collected by minor and
// major GC included), and sums the sampled bytes whose allocating JS frame is a line of the skill's files or of
// runtime/src/zero-gc.ts or of an engine core module in the bundle (runtime/src/core/*.ts). Gate: that sum / frames <
// budget (0.5 B/frame). A positive control (zeroGcControl allocates a known amount in zero-gc.ts) must then be seen and attributed, or the row fails: an empty profile proves nothing.
//
// Hosts:
//  - Node (default): Node V8 + real Pixi, no renderer (TextureSource without GPU, DOM shims), --single-threaded so the
//    profile is deterministic. Fast; runs in CI with no browser. It measures the skill's JS, not Pixi's render path.
//  - --chromium-like: the Node host as Chromium runs it, for CI with no browser. V8's background compiler stays on (no
//    --single-threaded) and the stage is a Pixi render group whose CPU half of RenderGroupSystem runs every frame (onRender
//    hooks, updateRenderGroupTransforms, the didChange / didViewUpdate resets; no GPU, no instruction build). Without a
//    renderer Pixi never resets `didChange`, so a setter's render-group branch never runs and TurboFan inlines differently:
//    Chromium measured 34-35 B/frame in van-kiem.ts drawSheetFour (Vạn Kiếm polish) that the default Node host saw as 0,
//    and this mode reproduces it (about 1 run in 3 at 3 casts). The background compiler makes a row nondeterministic:
//    run it with --runs 3 or more. It is still not Chromium (no GPU path, different V8): --browser stays the reference.
//  - --browser: headless Chromium (Playwright), WebGL (SwiftShader), app.renderer.render every frame. Needs
//    `npx playwright install chromium`.
// Neither host is the A15: JavaScriptCore does not box doubles the way V8 does and Safari exposes no sampling heap profiler.
// The release gate for iPhone 13 mini (A15) Safari is a device run (docs/zero-gc-pixi-helper.md, "Device gate").
import { spawnSync } from 'node:child_process';
import { mkdtempSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { basename, join, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { CHROMIUM_ARGS, CONTROL_CALLS, CONTROL_MIN_BYTES, HELPER, SAMPLING, SCENARIO_DIR, attribute, bundle, drive, gatedFiles, imageSize, installDomShims, renderGroupStep, root, servePage } from './lib/scenario-host.mjs';
const args = process.argv.slice(2), browserMode = args.includes('--browser'), chromiumLike = args.includes('--chromium-like');
if (browserMode && chromiumLike) throw Error('--browser and --chromium-like are two hosts: pick one');
// The Node host re-executes itself with deterministic V8 flags.
if (!browserMode && !process.execArgv.includes(chromiumLike ? '--expose-gc' : '--single-threaded')) {
  const r = spawnSync(process.execPath, [...(chromiumLike ? [] : ['--single-threaded']), '--expose-gc', ...process.execArgv, fileURLToPath(import.meta.url), ...args], { stdio: 'inherit' });
  process.exit(r.status ?? 1);
}
const prime = !process.argv.includes('--no-prime');
const valued = new Set(['--casts', '--warmup', '--frames', '--runs', '--budget', '--json', '--flags']);
const opt = (n, d) => { const i = args.indexOf(n); return i < 0 ? d : args[i + 1]; };
const names = args.filter((a, i) => !a.startsWith('--') && !valued.has(args[i - 1]));
const casts = String(opt('--casts', '1,3,8')).split(',').map(Number), warmup = +opt('--warmup', 30000), frames = +opt('--frames', 7200);
const runs = +opt('--runs', 1), budget = +opt('--budget', 0.5), json = opt('--json', null), verbose = args.includes('--verbose');
const flags = Object.fromEntries(String(opt('--flags', '')).split(',').filter(Boolean).map(f => [f, true]));
if (casts.some(n => !Number.isSafeInteger(n) || n < 1) || ![warmup, frames, runs].every(n => Number.isSafeInteger(n) && n > 0) || !(budget > 0)) throw Error('Invalid --casts/--warmup/--frames/--runs/--budget');
const dir = SCENARIO_DIR;
const scenarioFiles = (names.length ? names : readdirSync(dir).filter(f => f.endsWith('.ts') && !['types.ts', 'atlas.ts'].includes(f)).map(f => f.slice(0, -3)))
  .map(n => n.endsWith('.ts') ? resolve(n) : join(dir, n + '.ts'));
// ---------- Node host ----------
async function nodeHost(file) {
  const { code, lines, marks } = await bundle(file, 'iife');
  const tmp = join(mkdtempSync(join(tmpdir(), 'zero-gc-gate-')), basename(file, '.ts') + '.bundle.js');
  writeFileSync(tmp, code);
  installDomShims();
  await import(pathToFileURL(tmp).href);
  const { scenario, control, PIXI } = globalThis.__gate;
  const { Session } = await import('node:inspector/promises');
  const session = new Session(); session.connect(); await session.post('HeapProfiler.enable');
  const url = pathToFileURL(tmp).href, isBundle = u => u === url || u === tmp;
  class ColorMatrixFilter { constructor() { this.matrix = []; this.enabled = true; this.alpha = 1; } } // no GL: toggles only
  const stage = new PIXI.Container();
  const step = chromiumLike ? renderGroupStep(stage, PIXI, scenario) : n => { scenario.step(n); stage.updateLocalTransform?.(); };
  const host = {
    stage, ColorMatrixFilter,
    readJson: async p => JSON.parse(readFileSync(join(root, p), 'utf8')),
    page: async p => { const { w, h } = imageSize(join(root, p)); return new PIXI.Texture({ source: new PIXI.TextureSource({ width: w, height: h }) }); },
  };
  return {
    scenario, lines, marks, env: `Node ${process.version} (V8 ${process.versions.v8}), Pixi ${PIXI.VERSION}, ` +
      (chromiumLike ? 'render group emulated (no GPU), concurrent compiler' : 'no renderer, --single-threaded'),
    setup: (n, f) => scenario.setup(host, n, f),
    step,
    teardown: () => scenario.teardown(),
    sample: async run => { globalThis.gc?.(); await session.post('HeapProfiler.startSampling', SAMPLING); await run(); const { profile } = await session.post('HeapProfiler.stopSampling'); return attribute(profile, isBundle, marks, gatedFiles(scenario, marks)); },
    control: n => control(n),
    close: () => session.disconnect(),
  };
}
// ---------- Chromium host ----------
async function browserHost(file) {
  const { chromium } = await import('playwright');
  const { code, lines, marks } = await bundle(file, 'iife');
  const page_ = `${code}
    ;(() => { const { scenario, PIXI } = globalThis.__gate; let app;
      globalThis.__setup = async (n, f) => {
        if (!app) { app = new PIXI.Application(); await app.init({ width: 960, height: 720, background: 0x171922, preference: 'webgl', autoStart: false }); document.body.appendChild(app.canvas); }
        const host = { stage: app.stage, ColorMatrixFilter: PIXI.ColorMatrixFilter,
          readJson: async p => (await fetch('/' + p)).json(), page: async p => PIXI.Assets.load('/' + p) };
        return scenario.setup(host, n, f);
      };
      globalThis.__step = n => { for (let i = 0; i < n; i++) { scenario.step(1); app.renderer.render(app.stage); } };
      globalThis.__teardown = () => scenario.teardown();
      globalThis.__control = n => globalThis.__gate.control(n);
      globalThis.__env = () => { const gl = app.renderer.gl; return 'Chromium ' + navigator.userAgent.match(/Chrome\\/([\\d.]+)/)?.[1] + ', Pixi ' + PIXI.VERSION + ', ' + gl.getParameter(gl.RENDERER); };
    })();`;
  const server = await servePage(page_);
  const browser = await chromium.launch({ args: CHROMIUM_ARGS });
  const page = await browser.newPage();
  page.on('pageerror', e => console.error('page error:', e.message));
  await page.goto(server.url);
  const cdp = await page.context().newCDPSession(page); await cdp.send('HeapProfiler.enable');
  const scenario = { files: await page.evaluate(() => globalThis.__gate.scenario.files), name: await page.evaluate(() => globalThis.__gate.scenario.name) };
  let env = '';
  return {
    scenario, lines, marks, get env() { return env; },
    setup: async (n, f) => { const r = await page.evaluate(([a, b]) => globalThis.__setup(a, b), [n, f]); env = await page.evaluate(() => globalThis.__env()); return r; },
    step: n => page.evaluate(k => globalThis.__step(k), n),
    teardown: () => page.evaluate(() => globalThis.__teardown()),
    sample: async run => { await page.evaluate(() => globalThis.gc?.()); await cdp.send('HeapProfiler.startSampling', SAMPLING); await run(); const { profile } = await cdp.send('HeapProfiler.stopSampling'); return attribute(profile, u => u.endsWith('/gate.js'), marks, gatedFiles(scenario, marks)); },
    control: n => page.evaluate(k => globalThis.__control(k), n),
    close: async () => { await browser.close(); server.close(); },
  };
}

// ---------- gate ----------
const rows = [];
let failed = false;
for (const file of scenarioFiles) {
  const h = browserMode ? await browserHost(file) : await nodeHost(file);
  const sc = h.scenario, files = gatedFiles(sc, h.marks);
  const missing = files.filter(f => !h.marks.some(m => m.file === f));
  if (missing.length) throw Error(`${sc.name}: ${missing.join(', ')} not found in the bundle (check the scenario's files)`);
  // Priming pass, not measured: one full setup/warmup/teardown at the largest cast count, under the profiler. The first
  // configuration in a process otherwise absorbs one-time costs that are not per-frame: the inspector's first sampling
  // session, and TurboFan code that deoptimizes on "code dependencies" when a shape first changes (seen as ~4 KB once in
  // climax pushHead/advance, the same on the unpatched base). Without it the first row's B/frame depends on run order.
  if (prime) {
    await h.setup(Math.max(...casts), flags);
    await h.sample(() => drive(h, warmup));
    await h.teardown();
  }
  for (let run = 1; run <= runs; run++) for (const n of casts) {
    const { durationMs } = await h.setup(n, flags);
    await drive(h, warmup);
    const m = await h.sample(() => drive(h, frames));
    const c = await h.sample(() => h.control(CONTROL_CALLS));
    await h.teardown();
    const perFrame = m.bytes / frames, controlBytes = c.byFile[HELPER] ?? 0, controlOk = controlBytes >= CONTROL_MIN_BYTES;
    const pass = perFrame < budget && controlOk;
    failed ||= !pass;
    const top = Object.entries(m.bySite).sort((a, b) => b[1] - a[1]).slice(0, 6).map(([site, b]) => ({ site, bytes: b, perFrame: +(b / frames).toFixed(3), source: h.lines[+site.split('@').pop()]?.trim().slice(0, 140) }));
    const outside = Object.entries(m.outside).sort((a, b) => b[1] - a[1]).slice(0, 5).map(([site, b]) => ({ site, bytes: b, perFrame: +(b / frames).toFixed(3) }));
    const row = { scenario: sc.name, run, casts: n, flags: Object.keys(flags), env: h.env, warmup, frames, durationMs: +durationMs.toFixed(1),
      bytes: m.bytes, perFrame: +perFrame.toFixed(3), byFile: m.byFile, totalPerFrame: +(m.total / frames).toFixed(1), controlBytes, controlOk, budget, pass, top, outside };
    rows.push(row);
    console.log(`${sc.name}${row.flags.length ? ' [' + row.flags.join(',') + ']' : ''} run ${run} casts ${n}: ${m.bytes} B in ${files.join(' + ')} over ${frames} frames = ${row.perFrame} B/frame ` +
      `[gate < ${budget}] ${pass ? 'PASS' : 'FAIL'}; whole process ${row.totalPerFrame} B/frame; control ${controlBytes} B ${controlOk ? 'seen' : 'NOT SEEN'}`);
    if (verbose || !pass) for (const t of top) console.log(`    ${t.bytes} B (${t.perFrame}/frame) ${t.site}: ${t.source}`);
    if (verbose) for (const t of outside) console.log(`    not gated: ${t.bytes} B (${t.perFrame}/frame) ${t.site}`);
  }
  console.log(`  host: ${h.env}`);
  await h.close();
}
if (json) writeFileSync(resolve(json), JSON.stringify({ generated: new Date().toISOString(), budget, rows }, null, 2));
console.log(failed ? 'ZERO-GC GATE: FAIL' : 'ZERO-GC GATE: PASS');
process.exitCode = failed ? 1 : 0;
