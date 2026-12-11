// Copyright (c) 2026 Le Nhon Studio <contact@lenhon.dev> — https://github.com/lenhonbp/pixijs-skill-vfx
// SPDX-License-Identifier: MIT
// What the zero-GC gate (zero-gc-gate.mjs) and the telemetry runner (telemetry.mjs) share: bundling a scenario
// (runtime/test/zero-gc-scenarios) with real Pixi, attributing a sampling heap profile to modules, the GPU-less render
// group step (--chromium-like), the DOM shims of the Node host, and the static server and Chromium flags of the browser
// host. Moved here from zero-gc-gate.mjs unchanged, so both tools measure the same way.
import { build } from 'esbuild';
import { readFileSync } from 'node:fs';
import { readFile } from 'node:fs/promises';
import { createServer } from 'node:http';
import { dirname, extname, join, relative, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';

export const root = resolve(dirname(fileURLToPath(import.meta.url)), '../../..');
export const SCENARIO_DIR = join(root, 'runtime/test/zero-gc-scenarios');
/** Chromium flags of the browser host: WebGL through SwiftShader (no GPU on CI), `gc()` exposed. */
export const CHROMIUM_ARGS = ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--js-flags=--expose-gc'];

export const HELPER = 'runtime/src/zero-gc.ts', CONTROL_CALLS = 4096, CONTROL_MIN_BYTES = 32 * 1024;
/** Engine core modules (runtime/src/core: pools, frame loop, VRAM manager...) are gated in every scenario that bundles them. */
export const CORE = /^runtime\/src\/core\/[^/]+\.ts$/;
export const gatedFiles = (sc, marks) => [...new Set([...sc.files, HELPER, ...marks.filter(m => CORE.test(m.file)).map(m => m.file)])];

/** Bundles a scenario with real Pixi and the control (iife for Node, the page for Chromium) and maps lines to modules. */
export async function bundle(file, format) {
  const out = await build({
    stdin: { resolveDir: root, loader: 'ts', sourcefile: 'gate-entry.ts', contents: `
      import scenario from ${JSON.stringify('./' + relative(root, file).split(sep).join('/'))};
      import { zeroGcControl } from './runtime/src/zero-gc';
      import * as PIXI from 'pixi.js';
      (globalThis as any).__gate = { scenario, control: zeroGcControl, PIXI };` },
    bundle: true, write: false, format, platform: 'browser', minify: false, logLevel: 'error', nodePaths: [join(root, 'node_modules')],
  });
  const code = out.outputFiles[0].text, lines = code.split('\n'), marks = [];
  // esbuild marks each module with a "// path" comment line; a module's lines run to the next mark.
  for (let i = 0; i < lines.length; i++) { const m = /^\s*\/\/ (\S+\.(?:ts|js|mjs))$/.exec(lines[i]); if (m) marks.push({ file: m[1], start: i }); }
  marks.forEach((m, i) => { m.end = i + 1 < marks.length ? marks[i + 1].start : lines.length; });
  return { code, lines, marks };
}
/**
 * Sums a sampling heap profile by module: bytes whose allocating JS frame is a line of `files` are gated (byFile, bySite);
 * the rest is reported by module and function (outside).
 */
export function attribute(profile, isBundle, marks, files) {
  const byNode = new Map(), walk = n => { byNode.set(n.id, n); n.children.forEach(walk); }; walk(profile.head);
  const ranges = marks.filter(m => files.includes(m.file));
  let total = 0, bytes = 0; const byFile = {}, bySite = {}, outside = {};
  for (const s of profile.samples) {
    total += s.size;
    const n = byNode.get(s.nodeId);
    const inBundle = n && isBundle(n.callFrame.url), line = n ? n.callFrame.lineNumber : -1;
    const r = inBundle ? ranges.find(x => line >= x.start && line < x.end) : undefined;
    if (!r) {
      // Not gated: Pixi, the scenario driver, the host, V8 internals. Reported so a skill's indirect cost stays visible.
      const mod = inBundle ? (marks.find(x => line >= x.start && line < x.end)?.file ?? 'bundle') : (n?.callFrame.url || '(V8 / GC / host)');
      const k = `${mod} ${n?.callFrame.functionName || '(anonymous)'}`; outside[k] = (outside[k] ?? 0) + s.size;
      continue;
    }
    bytes += s.size; byFile[r.file] = (byFile[r.file] ?? 0) + s.size;
    const k = `${n.callFrame.functionName || '(anonymous)'}@${line}`; bySite[k] = (bySite[k] ?? 0) + s.size;
  }
  return { total, bytes, byFile, bySite, outside };
}
/**
 * Steps `n` frames in chunks of CHUNK, from one driver that warmup has already made hot. One long `step(7200)` call is
 * entered in the interpreter and optimized on-stack (OSR) inside the measured window; V8 then finalizes that code on the main
 * thread at the next interrupt check, and the sampling profiler charges those allocations to whichever JS frame is running,
 * often a skill function. A game steps one frame per requestAnimationFrame callback, so chunks are also closer to it.
 */
export const CHUNK = 60;
export async function drive(h, n) { for (let i = 0; i < n; i += CHUNK) await h.step(Math.min(CHUNK, n - i)); }
export const SAMPLING = { samplingInterval: 32, includeObjectsCollectedByMajorGC: true, includeObjectsCollectedByMinorGC: true };

/**
 * --chromium-like: one frame of RenderGroupSystem._updateRenderGroups without a GPU (pixi.js 8.23.0,
 * rendering/renderers/shared/renderGroup/RenderGroupSystem.mjs): onRender hooks, transforms, then the structure / view-update
 * resets, so Pixi setters take the branches they take under a real renderer. Renderable updates go to no-op pipes.
 */
export function renderGroupStep(stage, PIXI, scenario) {
  if (typeof PIXI.updateRenderGroupTransforms !== 'function') throw Error('--chromium-like needs Pixi 8 (updateRenderGroupTransforms)');
  stage.enableRenderGroup();
  const renderer = {}, pipe = { updateRenderable() {}, validateRenderable() { return false; } };
  const pipes = new Proxy({}, { get: () => pipe });
  const clear = (list, from) => { for (let j = from; j < list.length; j++) { if (list[j]) list[j] = null; else break; } };
  const frame = () => {
    const rg = stage.renderGroup;
    rg.runOnRender(renderer); rg.instructionSet.renderPipes = pipes;
    if (rg.structureDidChange) clear(rg.childrenRenderablesToUpdate.list, 0);
    PIXI.updateRenderGroupTransforms(rg, true);
    if (rg.structureDidChange) rg.structureDidChange = false;
    else {
      const { list, index } = rg.childrenRenderablesToUpdate;
      for (let i = 0; i < index; i++) { const c = list[i]; if (c.didViewUpdate && c.globalDisplayStatus >= 7) c.didViewUpdate = false; }
      clear(list, index);
    }
    rg.childrenRenderablesToUpdate.index = 0;
  };
  return n => { for (let i = 0; i < n; i++) { scenario.step(1); frame(); } };
}
/** Canvas and document stand-ins so Pixi 8 loads in Node without a DOM. */
export function installDomShims() {
  class HTMLCanvasElement {
    constructor() { this.width = 1; this.height = 1; this.style = {}; }
    getContext() { const n = () => {}; return new Proxy({ createImageData: (w, h) => ({ width: w, height: h, data: new Uint8ClampedArray(w * h * 4) }), getImageData: (x, y, w, h) => ({ width: w, height: h, data: new Uint8ClampedArray(w * h * 4) }), createRadialGradient: () => ({ addColorStop: n }), createLinearGradient: () => ({ addColorStop: n }), measureText: () => ({ width: 0 }) }, { get: (o, k) => k in o ? o[k] : n, set: () => true }); }
    addEventListener() {} removeEventListener() {}
  }
  globalThis.HTMLCanvasElement ??= HTMLCanvasElement; globalThis.window ??= globalThis;
  globalThis.document ??= { createElement: () => new HTMLCanvasElement(), baseURI: 'http://localhost/', addEventListener() {} };
}
/** Pixel size of a WebP or PNG page from its header (the Node host never decodes images). */
export function imageSize(path) {
  const b = readFileSync(path);
  if (b.toString('ascii', 1, 4) === 'PNG') return { w: b.readUInt32BE(16), h: b.readUInt32BE(20) };
  const c = b.toString('ascii', 12, 16);
  if (c === 'VP8X') return { w: 1 + b.readUIntLE(24, 3), h: 1 + b.readUIntLE(27, 3) };
  if (c === 'VP8L') { const v = b.readUInt32LE(21); return { w: (v & 0x3fff) + 1, h: ((v >> 14) & 0x3fff) + 1 }; }
  return { w: b.readUInt16LE(26) & 0x3fff, h: b.readUInt16LE(28) & 0x3fff };
}

/** Serves the repository (atlas pages, recipes) and `pageJs` at /gate.js, on a free local port. */
export async function servePage(pageJs) {
  const types = { '.json': 'application/json', '.png': 'image/png', '.webp': 'image/webp', '.js': 'text/javascript' };
  const server = createServer(async (req, res) => {
    const u = decodeURIComponent(req.url.split('?')[0]);
    if (u === '/') { res.setHeader('content-type', 'text/html'); return res.end('<!doctype html><body><script src="/gate.js"></script>'); }
    if (u === '/gate.js') { res.setHeader('content-type', 'text/javascript'); return res.end(pageJs); }
    const f = resolve(root, '.' + u);
    if (!f.startsWith(root + sep)) { res.statusCode = 403; return res.end(); }
    try { const body = await readFile(f); res.setHeader('content-type', types[extname(u)] ?? 'application/octet-stream'); res.end(body); } catch { res.statusCode = 404; res.end(); }
  }).listen(0, '127.0.0.1');
  await new Promise(r => server.once('listening', r));
  return { url: `http://127.0.0.1:${server.address().port}/`, close: () => server.close() };
}
