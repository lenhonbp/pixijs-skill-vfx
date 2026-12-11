#!/usr/bin/env node
// Copyright (c) 2026 Le Nhon Studio <contact@lenhon.dev> — https://github.com/lenhonbp/pixijs-skill-vfx
// SPDX-License-Identifier: MIT
// Scene diff for a zero-GC migration (docs/zero-gc-pixi-helper.md, "Migrating a skill"): plays Climax, Van Kiem and Van Kiem
// polish on the eight headings, two cycles each (the second after restart()), with real Pixi 8 and no renderer, and writes
// every visible sprite's local state per frame (label, x, y, scale, rotation, alpha, texture cell; 1e-3 rounding).
//
//   node runtime/test/scene-diff.mjs ROOT OUT.json      e.g. once on a checkout of the base commit, once on the branch,
//   node runtime/test/scene-diff.mjs --compare A.json B.json   then compare: exit 1 on any differing frame.
import { build } from 'esbuild';
import { readFileSync, writeFileSync, mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';

const args = process.argv.slice(2);
if (args[0] === '--compare') {
  const a = JSON.parse(readFileSync(args[1], 'utf8')), b = JSON.parse(readFileSync(args[2], 'utf8'));
  let bad = 0, n = 0;
  for (const k of new Set([...Object.keys(a), ...Object.keys(b)])) {
    const x = a[k] ?? [], y = b[k] ?? [];
    if (x.length !== y.length) { console.log(`${k}: ${x.length} vs ${y.length} frames`); bad++; continue; }
    for (let f = 0; f < x.length; f++) {
      n++; if (x[f] === y[f]) continue;
      if (++bad <= 5) { const A = x[f].split('|'), B = y[f].split('|'); console.log(`${k} frame ${f}: only A ${A.filter(s => !B.includes(s)).slice(0, 3)} | only B ${B.filter(s => !A.includes(s)).slice(0, 3)}`); }
    }
  }
  console.log(`scene diff: ${n} frames compared, ${bad} differ`);
  process.exit(bad ? 1 : 0);
}
const [rootArg, out] = args;
if (!rootArg || !out) throw Error('usage: scene-diff.mjs ROOT OUT.json | --compare A.json B.json');
const root = resolve(rootArg), here = resolve(new URL('../..', import.meta.url).pathname);
class HTMLCanvasElement { constructor() { this.width = 1; this.height = 1; this.style = {}; }
  getContext() { const n = () => {}; return new Proxy({ createImageData: (w, h) => ({ width: w, height: h, data: new Uint8ClampedArray(w * h * 4) }), getImageData: (x, y, w, h) => ({ width: w, height: h, data: new Uint8ClampedArray(w * h * 4) }), createRadialGradient: () => ({ addColorStop: n }), createLinearGradient: () => ({ addColorStop: n }), measureText: () => ({ width: 0 }) }, { get: (o, k) => k in o ? o[k] : n, set: () => true }); }
  addEventListener() {} removeEventListener() {} }
globalThis.HTMLCanvasElement = HTMLCanvasElement; globalThis.window = globalThis;
globalThis.document = { createElement: () => new HTMLCanvasElement(), baseURI: 'http://localhost/', addEventListener() {} };
globalThis.__readJson = p => JSON.parse(readFileSync(resolve(root, p), 'utf8'));
globalThis.__webpSize = p => { const b = readFileSync(resolve(root, p)), c = b.toString('ascii', 12, 16);
  if (b.toString('ascii', 1, 4) === 'PNG') return { w: b.readUInt32BE(16), h: b.readUInt32BE(20) };
  if (c === 'VP8X') return { w: 1 + b.readUIntLE(24, 3), h: 1 + b.readUIntLE(27, 3) };
  if (c === 'VP8L') { const v = b.readUInt32LE(21); return { w: (v & 0x3fff) + 1, h: ((v >> 14) & 0x3fff) + 1 }; }
  return { w: b.readUInt16LE(26) & 0x3fff, h: b.readUInt16LE(28) & 0x3fff }; };
// The entry is this tree's; its `./runtime/...` imports resolve in ROOT, so the same driver plays both trees.
const b = await build({ entryPoints: [join(here, 'runtime/test/scene-diff-entry.ts')], nodePaths: [join(here, 'node_modules')], bundle: true, write: false, format: 'iife', platform: 'browser', logLevel: 'error',
  plugins: [{ name: 'root', setup(x) { x.onResolve({ filter: /^\.\/runtime\// }, a => ({ path: resolve(root, a.path) + (a.path.endsWith('.ts') ? '' : '.ts') })); } }] });
const file = join(mkdtempSync(join(tmpdir(), 'scene-diff-')), 'bundle.js');
writeFileSync(file, b.outputFiles[0].text); await import(pathToFileURL(file).href);
const res = {};
for (const [kind, polish] of [['climax', false], ['van-kiem', false], ['van-kiem', true]]) for (const d of [0, 45, 90, 135, 180, 225, 270, 315]) res[`${kind}${polish ? '+polish' : ''}@${d}`] = globalThis.run(kind, d, polish);
writeFileSync(resolve(out), JSON.stringify(res));
console.log(`scene diff: wrote ${Object.values(res).reduce((s, f) => s + f.length, 0)} frames from ${root}`);
