#!/usr/bin/env node
// Copyright (c) 2026 Le Nhon Studio <contact@lenhon.dev> — https://github.com/lenhonbp/pixijs-skill-vfx
// SPDX-License-Identifier: MIT
// Hot-region lint for ZeroGCPixiHelper (docs/zero-gc-pixi-helper.md, rules Z1-Z9).
//
//   node scripts/lint-zero-gc.mjs [FILE.ts ...]      (default: runtime/src/**/*.ts and runtime/examples/**/*.ts)
//
// A hot region is the code between `/* zero-gc:begin NAME */` and `/* zero-gc:end */` (per-frame draw code), or between
// `/* zero-gc:flush NAME */` and `/* zero-gc:end */` (a table flush: the one place allowed to call Pixi setters).
// Inside a region it rejects syntax that allocates or boxes for certain in V8, and Pixi setters outside a flush.
// A line can opt out with a trailing `// zero-gc-ok: <reason>`; the reason is printed so review sees it.
// What it cannot see: a double passed to or returned from a call V8 does not inline (the main source of boxing). Only the
// allocation gate (runtime/test/zero-gc-gate.mjs) measures that, which is why both run in CI.
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join, relative, resolve } from 'node:path';

const root = resolve(new URL('..', import.meta.url).pathname);
const RULES = [
  ['Z1', /\bnew\s+[A-Za-z_$]/, 'object allocation (`new`) in a hot region: preallocate at construction'],
  ['Z1', /(^|[(,:?]|(?<![=!<>])=|\breturn)\s*\[/, 'array literal in a hot region: preallocate a typed array'],
  ['Z1', /(^|[(,:?]|(?<![=!<>])=|\breturn)\s*\{/, 'object literal in a hot region: write fields of a preallocated record'],
  ['Z2', /=>/, 'closure in a hot region: build passes once (FramePasses) and call methods'],
  ['Z2', /\.\.\./, 'spread / rest in a hot region'],
  ['Z2', /`/, 'template literal in a hot region'],
  ['Z2', /(['"])\s*\+|\+\s*(['"])/, 'string concatenation in a hot region'],
  ['Z3', /\bfor\s*\([^;]*\b(of|in)\b/, 'for-of / for-in in a hot region: use an index loop'],
  ['Z3', /\.(slice|map|filter|forEach|reduce|some|every|find|findIndex|concat|splice|push|unshift|join|split|bind|apply|call|fill|from|entries|keys|values)\(/, 'array/string builtin that allocates or calls back in a hot region'],
  ['Z4', /Math\.hypot\(/, 'Math.hypot allocates its argument list in V8: use Math.sqrt(dx * dx + dy * dy)'],
  ['Z4', /\.copyWithin\(/, 'copyWithin boxed its length argument in TurboFan: use an index loop or TypedRing'],
  ['Z4', /\barguments\b/, '`arguments` in a hot region'],
  ['Z5', /\.anchor\.(set\(|[xy]\s*=(?!=))/, 'anchor write in a hot region: register frame anchors in a SpriteTable (anchorMode fold) or use one sprite per pose'],
];
// Pixi setters: allowed only inside a flush region.
const SETTER = /\.(position|scale|skew|pivot)\.(set|copyFrom)\(|\.(alpha|rotation|visible|texture|tint|width|height|x|y)\s*=(?![=>])/;

function files(dir) {
  const out = [];
  for (const name of readdirSync(dir)) { const p = join(dir, name); if (statSync(p).isDirectory()) out.push(...files(p)); else if (p.endsWith('.ts')) out.push(p); }
  return out;
}
const targets = process.argv.slice(2).length ? process.argv.slice(2).map(f => resolve(f))
  : [...files(join(root, 'runtime/src')), ...files(join(root, 'runtime/examples'))];
// Blanks comments and string contents (keeping the quotes and line structure) so rules see code only.
function codeOnly(line, state) {
  let out = '', i = 0;
  while (i < line.length) {
    if (state.block) { const e = line.indexOf('*/', i); if (e < 0) return out; state.block = false; i = e + 2; continue; }
    const c = line[i], d = line[i + 1];
    if (c === '/' && d === '/') break;
    if (c === '/' && d === '*') { state.block = true; i += 2; continue; }
    if (c === "'" || c === '"') { const e = line.indexOf(c, i + 1); out += c + c; i = e < 0 ? line.length : e + 1; continue; }
    out += c; i++;
  }
  return out;
}

let problems = 0, regions = 0, waivers = 0;
for (const file of targets) {
  const lines = readFileSync(file, 'utf8').split('\n'), rel = relative(root, file), state = { block: false };
  let region = null, kind = null, start = 0;
  lines.forEach((line, n) => {
    const open = /\/\*\s*zero-gc:(begin|flush)\s+([^*]+?)\s*\*\//.exec(line);
    if (open) {
      if (region) { console.error(`${rel}:${n + 1}: zero-gc:${open[1]} inside region ${region}`); problems++; }
      region = open[2]; kind = open[1]; start = n + 1; regions++; return;
    }
    if (/\/\*\s*zero-gc:end\s*\*\//.test(line)) {
      if (!region) { console.error(`${rel}:${n + 1}: zero-gc:end without begin`); problems++; }
      region = null; return;
    }
    const code = codeOnly(line, state);
    if (!region) return;
    const waiver = /\/\/\s*zero-gc-ok:\s*(.+)$/.exec(line);
    const hits = RULES.filter(([, re]) => re.test(code)).map(([id, , why]) => `${id} ${why}`);
    if (kind !== 'flush' && SETTER.test(code)) hits.push('Z6 Pixi setter outside a flush region: write the table and let SpriteTable.flush() set it');
    if (!hits.length) return;
    if (waiver) { waivers++; console.log(`${rel}:${n + 1}: waived (${waiver[1].trim()}): ${hits.join('; ')}`); return; }
    for (const h of hits) { console.error(`${rel}:${n + 1} [${region}]: ${h}\n    ${line.trim()}`); problems++; }
  });
  if (region) { console.error(`${rel}:${start}: region ${region} is not closed`); problems++; }
}
console.log(`zero-gc lint: ${regions} hot regions in ${targets.length} files, ${waivers} waived lines, ${problems} problems`);
process.exitCode = problems ? 1 : 0;
