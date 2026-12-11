#!/usr/bin/env node
// Copyright (c) 2026 Le Nhon Studio <contact@lenhon.dev> — https://github.com/lenhonbp/pixijs-skill-vfx
// SPDX-License-Identifier: MIT
// Telemetry runner: one JSON file per run with frame time, heap delta, GC events and attributed allocation for each
// scenario of runtime/test/zero-gc-scenarios (the zero-GC gate's scenarios), for CI artifacts and benchmark comparison.
//
//   npm run telemetry -- [SCENARIO ...] [--browser | --chromium-like] [--casts 1,3,8] [--warmup 30000] [--frames 3600]
//                        [--runs 1] [--flags polish] [--out test-artifacts/telemetry.json] [--gate]
//
// Per scenario, cast count and run: setup, `warmup` frames unmeasured (pools fill, V8 tiers up), then three windows of
// `frames` frames each, so that no probe disturbs another:
//  1. Allocation window, driven exactly as the gate drives it (60-frame chunks): V8's sampling heap profiler (32 B
//     interval, collected objects included), attributed by module: `alloc.gatedPerFrame` counts the scenario's files,
//     runtime/src/zero-gc.ts and runtime/src/core/*.ts. It runs first: a change of driver right before it (one frame per
//     call in the timing window) makes V8 re-optimize the scenario inside the window, which the profile would charge to it.
//  2. Control: zeroGcControl must show up in the profile (an empty profile proves nothing).
//  3. Timing window, no profiler, one frame per call like requestAnimationFrame: wall time of each frame (scenario step,
//     plus the render-group CPU pass with --chromium-like, plus app.renderer.render with --browser), heap used before and
//     after (no GC: `heap.deltaBytes`, garbage plus growth, including the timer calls of the loop itself, measured alone as
//     `heap.harnessDeltaBytes`), then after a forced full GC (`heap.retainedDeltaBytes`: what the window kept), and the
//     GC events that ran inside it (Node: PerformanceObserver 'gc'; Chromium: trace events MinorGC / MajorGC).
// Then the scenario's own `stats()` (e.g. the VRAM ledger) is added to the row.
// --gate: exit 1 when a row's gated allocation is not below 0.5 B/frame, its control is not seen, or a VRAM peak in its
// stats is not below 45,000,000 B. Frame times and heap deltas are reported, never gated (they depend on the machine).
//
// Hosts (same as the gate, same V8 flags): Node V8 (default, --single-threaded), --chromium-like (background compiler on,
// Pixi's render group CPU pass), --browser (headless Chromium via Playwright, WebGL on SwiftShader: `npx playwright install chromium` first).
// None is the A15: Safari has no sampling heap profiler and JavaScriptCore boxes differently. Numbers here are V8 numbers
// on the machine named in `host`; the device gate for iPhone 13 mini (A15) Safari is a separate run.
import { spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { cpus, platform, release, tmpdir } from 'node:os';
import { basename, dirname, join, resolve } from 'node:path';
import { constants as perfConstants, PerformanceObserver, performance } from 'node:perf_hooks';
import { fileURLToPath, pathToFileURL } from 'node:url';
import v8 from 'node:v8';
import { CHROMIUM_ARGS, CONTROL_CALLS, CONTROL_MIN_BYTES, HELPER, SAMPLING, SCENARIO_DIR, attribute, bundle, drive, gatedFiles, imageSize, installDomShims, renderGroupStep, root, servePage } from './lib/scenario-host.mjs';

const SCHEMA = 'lenhon-telemetry/1', ZERO_GC_BUDGET = 0.5, VRAM_BUDGET = 45_000_000;
const args = process.argv.slice(2), browserMode = args.includes('--browser'), chromiumLike = args.includes('--chromium-like');
if (browserMode && chromiumLike) throw Error('--browser and --chromium-like are two hosts: pick one');
// The Node host re-executes itself with the gate's V8 flags: --single-threaded (deterministic) unless --chromium-like.
if (!browserMode && !process.execArgv.includes('--expose-gc')) {
  const r = spawnSync(process.execPath, [...(chromiumLike ? [] : ['--single-threaded']), '--expose-gc', ...process.execArgv, fileURLToPath(import.meta.url), ...args], { stdio: 'inherit' });
  process.exit(r.status ?? 1);
}
const valued = new Set(['--casts', '--warmup', '--frames', '--runs', '--flags', '--out']);
const opt = (n, d) => { const i = args.indexOf(n); return i < 0 ? d : args[i + 1]; };
const names = args.filter((a, i) => !a.startsWith('--') && !valued.has(args[i - 1]));
const casts = String(opt('--casts', '1,3,8')).split(',').map(Number), warmup = +opt('--warmup', 30000), frames = +opt('--frames', 3600);
const runs = +opt('--runs', 1), out = resolve(opt('--out', 'test-artifacts/telemetry.json')), gate = args.includes('--gate');
const flags = Object.fromEntries(String(opt('--flags', '')).split(',').filter(Boolean).map(f => [f, true]));
if (casts.some(n => !Number.isSafeInteger(n) || n < 1) || ![warmup, frames, runs].every(n => Number.isSafeInteger(n) && n > 0)) throw Error('Invalid --casts/--warmup/--frames/--runs');
const scenarioFiles = (names.length ? names : readdirSync(SCENARIO_DIR).filter(f => f.endsWith('.ts') && !['types.ts', 'atlas.ts'].includes(f)).map(f => f.slice(0, -3)))
  .map(n => n.endsWith('.ts') ? resolve(n) : join(SCENARIO_DIR, n + '.ts'));

/** Frame-time summary in ms (nearest-rank percentiles). */
function frameStats(times) {
  const s = Float64Array.from(times).sort(), n = s.length, at = q => s[Math.min(n - 1, Math.max(0, Math.ceil(q * n) - 1))];
  let sum = 0, over16 = 0, over33 = 0;
  for (const t of times) { sum += t; if (t > 1000 / 60) over16++; if (t > 1000 / 30) over33++; }
  const r = x => +x.toFixed(4);
  return { mean: r(sum / n), p50: r(at(0.5)), p95: r(at(0.95)), p99: r(at(0.99)), max: r(s[n - 1]), over16_7ms: over16, over33_3ms: over33 };
}
function gcSummary(events) {
  const byType = {};
  let totalMs = 0, maxMs = 0, minor = 0, major = 0;
  for (const e of events) {
    byType[e.type] = (byType[e.type] ?? 0) + 1; totalMs += e.ms; if (e.ms > maxMs) maxMs = e.ms;
    if (e.minor) minor++; else major++;
  }
  return { events: events.length, minor, major, totalMs: +totalMs.toFixed(3), maxMs: +maxMs.toFixed(3), byType };
}
function git(...a) { const r = spawnSync('git', a, { cwd: root, encoding: 'utf8' }); return r.status === 0 ? r.stdout.trim() : null; }

// ---------- Node host ----------
const NODE_GC_KIND = { [perfConstants.NODE_PERFORMANCE_GC_MINOR]: 'minor', [perfConstants.NODE_PERFORMANCE_GC_MAJOR]: 'major',
  [perfConstants.NODE_PERFORMANCE_GC_INCREMENTAL]: 'incremental', [perfConstants.NODE_PERFORMANCE_GC_WEAKCB]: 'weakcb' };
async function nodeHost(file) {
  const { code, lines, marks } = await bundle(file, 'iife');
  const tmp = join(mkdtempSync(join(tmpdir(), 'telemetry-')), basename(file, '.ts') + '.bundle.js');
  writeFileSync(tmp, code);
  installDomShims();
  await import(pathToFileURL(tmp).href);
  const { scenario, control, PIXI } = globalThis.__gate;
  const { Session } = await import('node:inspector/promises');
  const session = new Session(); session.connect(); await session.post('HeapProfiler.enable');
  const url = pathToFileURL(tmp).href, isBundle = u => u === url || u === tmp;
  class ColorMatrixFilter { constructor() { this.matrix = []; this.enabled = true; this.alpha = 1; } }
  const stage = new PIXI.Container();
  const step = chromiumLike ? renderGroupStep(stage, PIXI, scenario) : n => { scenario.step(n); stage.updateLocalTransform?.(); };
  const gateHost = {
    stage, ColorMatrixFilter,
    readJson: async p => JSON.parse(readFileSync(join(root, p), 'utf8')),
    page: async p => { const { w, h } = imageSize(join(root, p)); return new PIXI.Texture({ source: new PIXI.TextureSource({ width: w, height: h }) }); },
  };
  const used = () => v8.getHeapStatistics().used_heap_size;
  return {
    scenario, lines, marks, env: {
      host: chromiumLike ? 'node-chromium-like' : 'node',
      engine: `Node ${process.version} (V8 ${process.versions.v8})`, pixi: PIXI.VERSION,
      renderer: chromiumLike ? 'render group CPU pass emulated, no GPU' : 'none (no GPU, no render group)',
      v8Flags: process.execArgv.slice(),
    },
    setup: (n, f) => scenario.setup(gateHost, n, f),
    step,
    /** The timing loop with nothing in it: what the loop's own timer calls leave on the heap. */
    harness(n) {
      globalThis.gc(); const before = used(), times = new Float64Array(n);
      for (let f = 0; f < n; f++) { const t0 = performance.now(); times[f] = performance.now() - t0; }
      return used() - before;
    },
    async timed(n) {
      globalThis.gc(); const before = used();
      const events = [], obs = new PerformanceObserver(list => { for (const e of list.getEntries()) events.push({ type: NODE_GC_KIND[e.detail?.kind ?? e.kind] ?? 'other', minor: (e.detail?.kind ?? e.kind) === perfConstants.NODE_PERFORMANCE_GC_MINOR, ms: e.duration }); });
      obs.observe({ entryTypes: ['gc'] });
      const times = new Float64Array(n);
      for (let f = 0; f < n; f++) { const t0 = performance.now(); step(1); times[f] = performance.now() - t0; }
      const after = used();
      await new Promise(r => setImmediate(r)); obs.disconnect();
      globalThis.gc(); const retained = used();
      return { times, heap: { beforeBytes: before, afterBytes: after, deltaBytes: after - before, retainedDeltaBytes: retained - before }, gc: events };
    },
    sample: async run => { globalThis.gc(); await session.post('HeapProfiler.startSampling', SAMPLING); await run(); const { profile } = await session.post('HeapProfiler.stopSampling'); return attribute(profile, isBundle, marks, gatedFiles(scenario, marks)); },
    control: n => control(n),
    stats: () => scenario.stats?.() ?? null,
    teardown: () => scenario.teardown(),
    close: () => session.disconnect(),
  };
}

// ---------- Chromium host ----------
const GC_TRACE = ['devtools.timeline', 'disabled-by-default-v8.gc'];
async function browserHost(file) {
  let chromium;
  try { ({ chromium } = await import('playwright')); } catch { throw Error('--browser needs Playwright (npm ci) and Chromium (npx playwright install chromium)'); }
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
      globalThis.__harness = n => { const t = new Float64Array(n); for (let i = 0; i < n; i++) { const t0 = performance.now(); t[i] = performance.now() - t0; } return t.length; };
      globalThis.__timed = n => { const t = new Float64Array(n); for (let i = 0; i < n; i++) { const t0 = performance.now(); scenario.step(1); app.renderer.render(app.stage); t[i] = performance.now() - t0; } return Array.from(t); };
      globalThis.__teardown = () => scenario.teardown();
      globalThis.__control = n => globalThis.__gate.control(n);
      globalThis.__stats = () => scenario.stats ? scenario.stats() : null;
      globalThis.__env = () => { const gl = app.renderer.gl; return { ua: navigator.userAgent, chromium: navigator.userAgent.match(/Chrome\\/([\\d.]+)/)?.[1], pixi: PIXI.VERSION, gpu: gl.getParameter(gl.RENDERER) }; };
    })();`;
  const server = await servePage(page_);
  const browser = await chromium.launch({ args: CHROMIUM_ARGS });
  const page = await browser.newPage();
  page.on('pageerror', e => console.error('page error:', e.message));
  await page.goto(server.url);
  const cdp = await page.context().newCDPSession(page);
  await cdp.send('HeapProfiler.enable');
  const scenario = { files: await page.evaluate(() => globalThis.__gate.scenario.files), name: await page.evaluate(() => globalThis.__gate.scenario.name) };
  const used = async () => (await cdp.send('Runtime.getHeapUsage')).usedSize;
  const fullGc = () => cdp.send('HeapProfiler.collectGarbage');
  const env = { host: 'chromium-headless', engine: '', pixi: '', renderer: '', v8Flags: ['--expose-gc'], chromiumArgs: CHROMIUM_ARGS };
  return {
    scenario, lines, marks, env,
    setup: async (n, f) => {
      const r = await page.evaluate(([a, b]) => globalThis.__setup(a, b), [n, f]);
      const e = await page.evaluate(() => globalThis.__env());
      Object.assign(env, { engine: `Chromium ${e.chromium}`, pixi: e.pixi, renderer: `WebGL ${e.gpu}, app.renderer.render every frame`, userAgent: e.ua });
      return r;
    },
    step: n => page.evaluate(k => globalThis.__step(k), n),
    async harness(n) { await fullGc(); const before = await used(); await page.evaluate(k => globalThis.__harness(k), n); return (await used()) - before; },
    async timed(n) {
      await fullGc(); const before = await used();
      const trace = [];
      const onData = d => { for (const e of d.value) if (e.name === 'MinorGC' || e.name === 'MajorGC' || /^V8\.GC/.test(e.name)) trace.push(e); };
      cdp.on('Tracing.dataCollected', onData);
      const done = new Promise(r => cdp.once('Tracing.tracingComplete', r));
      await cdp.send('Tracing.start', { traceConfig: { includedCategories: GC_TRACE }, transferMode: 'ReportEvents' });
      const times = await page.evaluate(k => globalThis.__timed(k), n);
      const after = await used();
      await cdp.send('Tracing.end'); await done; cdp.off('Tracing.dataCollected', onData);
      await fullGc(); const retained = await used();
      // Timeline MinorGC / MajorGC are the GC pauses (complete events, µs); V8.GC* are their phases, counted by name only.
      const events = trace.filter(e => (e.name === 'MinorGC' || e.name === 'MajorGC') && e.ph === 'X').map(e => ({ type: e.name, minor: e.name === 'MinorGC', ms: (e.dur ?? 0) / 1000 }));
      const phases = {};
      for (const e of trace) if (/^V8\.GC/.test(e.name)) phases[e.name] = (phases[e.name] ?? 0) + 1;
      return { times, heap: { beforeBytes: before, afterBytes: after, deltaBytes: after - before, retainedDeltaBytes: retained - before }, gc: events, gcPhases: phases };
    },
    sample: async run => { await fullGc(); await cdp.send('HeapProfiler.startSampling', SAMPLING); await run(); const { profile } = await cdp.send('HeapProfiler.stopSampling'); return attribute(profile, u => u.endsWith('/gate.js'), marks, gatedFiles(scenario, marks)); },
    control: n => page.evaluate(k => globalThis.__control(k), n),
    stats: () => page.evaluate(() => globalThis.__stats()),
    teardown: () => page.evaluate(() => globalThis.__teardown()),
    close: async () => { await browser.close(); server.close(); },
  };
}

// ---------- runner ----------
const rows = [];
let failed = false, env = null;
for (const file of scenarioFiles) {
  const h = browserMode ? await browserHost(file) : await nodeHost(file);
  const sc = h.scenario, files = gatedFiles(sc, h.marks);
  const missing = files.filter(f => !h.marks.some(m => m.file === f));
  if (missing.length) throw Error(`${sc.name}: ${missing.join(', ')} not found in the bundle (check the scenario's files)`);
  // Priming pass, not recorded (see the gate): the first configuration otherwise absorbs one-time costs.
  await h.setup(Math.max(...casts), flags); await h.sample(() => drive(h, warmup)); await h.teardown();
  for (let run = 1; run <= runs; run++) for (const n of casts) {
    await h.setup(n, flags);
    await drive(h, warmup);
    const a = await h.sample(() => drive(h, frames));
    const c = await h.sample(() => h.control(CONTROL_CALLS));
    const harnessBytes = await h.harness(frames);
    const t = await h.timed(frames);
    const stats = await h.stats();
    await h.teardown();
    env ??= { ...h.env };
    const gatedPerFrame = a.bytes / frames, controlBytes = c.byFile[HELPER] ?? 0, controlOk = controlBytes >= CONTROL_MIN_BYTES;
    const vramOk = !stats || stats.vramPeakBytes === undefined || stats.vramPeakBytes < VRAM_BUDGET;
    const pass = gatedPerFrame < ZERO_GC_BUDGET && controlOk && vramOk;
    failed ||= !pass;
    const top = Object.entries(a.bySite).sort((x, y) => y[1] - x[1]).slice(0, 5).map(([site, b]) => ({ site, bytes: b, perFrame: +(b / frames).toFixed(3), source: h.lines[+site.split('@').pop()]?.trim().slice(0, 140) }));
    const outside = Object.entries(a.outside).sort((x, y) => y[1] - x[1]).slice(0, 5).map(([site, b]) => ({ site, bytes: b, perFrame: +(b / frames).toFixed(3) }));
    const row = {
      scenario: sc.name, casts: n, run, flags: Object.keys(flags), warmupFrames: warmup, frames,
      frameTimeMs: frameStats(t.times),
      heap: { ...t.heap, deltaPerFrame: +(t.heap.deltaBytes / frames).toFixed(3), harnessDeltaBytes: harnessBytes,
        netDeltaPerFrame: +((t.heap.deltaBytes - harnessBytes) / frames).toFixed(3), retainedDeltaPerFrame: +(t.heap.retainedDeltaBytes / frames).toFixed(3) },
      gc: { ...gcSummary(t.gc), ...(t.gcPhases ? { phases: t.gcPhases } : {}) },
      alloc: { gatedFiles: files, gatedBytes: a.bytes, gatedPerFrame: +gatedPerFrame.toFixed(3), wholePerFrame: +(a.total / frames).toFixed(1), byFile: a.byFile, top, outside, controlBytes, controlOk },
      stats, pass,
    };
    rows.push(row);
    const ft = row.frameTimeMs;
    console.log(`${sc.name}${row.flags.length ? ' [' + row.flags.join(',') + ']' : ''} run ${run} casts ${n}: frame ${ft.mean} ms mean, p99 ${ft.p99}, max ${ft.max}; ` +
      `heap ${row.heap.netDeltaPerFrame} B/frame net of the timer loop (retained ${row.heap.retainedDeltaPerFrame}); GC ${row.gc.minor} minor / ${row.gc.major} other, ${row.gc.totalMs} ms; ` +
      `gated ${row.alloc.gatedPerFrame} B/frame, control ${controlOk ? 'seen' : 'NOT SEEN'}${stats?.vramPeakBytes !== undefined ? `; VRAM peak ${stats.vramPeakBytes} B` : ''} ${pass ? 'PASS' : 'FAIL'}`);
  }
  await h.close();
}
const report = {
  schema: SCHEMA,
  generated: new Date().toISOString(),
  git: { commit: git('rev-parse', 'HEAD'), branch: git('rev-parse', '--abbrev-ref', 'HEAD'), dirty: (git('status', '--porcelain') ?? '') !== '' },
  host: { ...env, os: `${platform()} ${release()}`, cpu: cpus()[0]?.model ?? 'unknown', cpuCount: cpus().length, ci: !!process.env.CI },
  budgets: { zeroGcBytesPerFrame: ZERO_GC_BUDGET, vramBytes: VRAM_BUDGET },
  methodology: {
    warmupFrames: warmup, frames, runs, casts,
    frameTime: 'wall time of one scenario step per frame (plus the render-group CPU pass or app.renderer.render, per host); GPU time not included',
    heap: 'used heap after a forced GC before the timing window; deltaBytes = after the window without GC (garbage plus growth, timer loop included); harnessDeltaBytes = the same loop with no frame in it; netDeltaPerFrame = (deltaBytes - harnessDeltaBytes) / frames, an estimate (the two loops can compile differently); retainedDeltaBytes = after a forced GC',
    gc: browserMode ? 'Chromium trace events MinorGC / MajorGC (complete events) during the timing window; V8.GC* phases counted by name' : 'Node PerformanceObserver gc entries during the timing window',
    alloc: 'V8 sampling heap profiler, 32 B interval, collected objects included, in a separate window; gated = allocating frame in the scenario files, runtime/src/zero-gc.ts or runtime/src/core/*.ts',
    gate: gate ? 'exit 1 unless every row: gated < 0.5 B/frame, control seen, VRAM peak (if reported) < 45,000,000 B' : 'not applied (report only)',
    notA15: 'V8 numbers on this host. Not iPhone 13 mini (A15) Safari: JavaScriptCore has no sampling heap profiler and boxes differently.',
  },
  rows,
  pass: !failed,
};
mkdirSync(dirname(out), { recursive: true });
writeFileSync(out, JSON.stringify(report, null, 2) + '\n');
console.log(`telemetry: ${rows.length} rows, ${failed ? 'some FAIL' : 'all PASS'} -> ${out}`);
if (gate && failed) process.exitCode = 1;
