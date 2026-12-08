// The numbers the profile states, gathered at build time (Node). None is typed into the page: each comes from a file that
// is itself the record of a measurement or a release, and the build fails when that record cannot be read.
//   - VFX: the effects vfx.lenhon.dev lists, counted the way the showcase counts them (showcase/src/main.ts, freeCount).
//   - Zero-GC: benchmarks/zero-gc.md, written by `npm run bench:zero-gc`.
//   - Iso Props: src/data/props-facts.json, refreshed from the live catalogue by scripts/sync-props-facts.mjs before each build.
//   - VRAM: src/data/vram-check.json, copied from the Isobaker release check (that repository is private).
import { readFileSync } from 'node:fs';
import propsFacts from './data/props-facts.json' with { type: 'json' };
import vramCheck from './data/vram-check.json' with { type: 'json' };

export interface Facts {
  vfx: { effects: number };
  props: { packs: number; models: number; collections: number; checked: string };
  gc: { gate: number; worst: number; rows: number; runs: number; packs: number; casts: number[]; frames: number; date: string; runtime: string; pixi: string; browser: string };
  vram: { budgetBytes: number; checked: number; under: number; exceptions: number; date: string };
}

const readJson = (url: URL) => JSON.parse(readFileSync(url, 'utf8'));
const match = (text: string, pattern: RegExp, what: string) => {
  const m = pattern.exec(text);
  if (!m) throw new Error(`benchmarks/zero-gc.md: cannot read ${what}`);
  return m;
};

/** Reads benchmarks/zero-gc.md: the gate, the worst row, what was run, and where. Fails on anything but a PASS. */
export function zeroGc(markdown: string): Facts['gc'] {
  const head = match(markdown, /on (\d{4}-\d{2}-\d{2}), commit `[^`]+`, runtime ([\d.]+), Pixi ([\d.]+), (Chromium [\d.]+) \(headless, SwiftShader WebGL\)/, 'the run header');
  const frames = Number(match(markdown, /then (\d+) measured frames/, 'the measured frame count')[1]);
  const gate = Number(match(markdown, /< ([\d.]+) B\/frame, with a positive control/, 'the gate')[1]);
  const result = match(markdown, /\*\*Result: (PASS|FAIL) \((\d+) rows\)\*\*/, 'the result');
  if (result[1] !== 'PASS') throw new Error('benchmarks/zero-gc.md does not record a PASS');
  const rows = [...markdown.matchAll(/^\| (\d+) \| ([\w@.-]+\.vfxb) \| (\d+) \| ([\d.]+) B\/frame \|.*\| PASS \|$/gm)];
  if (rows.length !== Number(result[2])) throw new Error(`benchmarks/zero-gc.md: ${rows.length} PASS rows, the result says ${result[2]}`);
  const worst = Math.max(...rows.map(r => Number(r[4])));
  if (!(worst < gate)) throw new Error('benchmarks/zero-gc.md: a row is over the gate');
  return {
    gate, worst, rows: rows.length, frames, date: head[1], runtime: head[2], pixi: head[3], browser: head[4],
    runs: new Set(rows.map(r => r[1])).size, packs: new Set(rows.map(r => r[2])).size,
    casts: [...new Set(rows.map(r => Number(r[3])))].sort((a, b) => a - b),
  };
}

export function facts(): Facts {
  const catalog = readJson(new URL('../../showcase/src/catalog-data.json', import.meta.url)) as { products: { tier: string }[] };
  const instanced = readJson(new URL('../../showcase/src/instanced-catalog.json', import.meta.url)) as { products: unknown[] };
  const effects = catalog.products.filter(p => p.tier === 'free').length + instanced.products.length;
  if (!(effects > 0)) throw new Error('No free effects in the showcase catalogue');
  const gc = zeroGc(readFileSync(new URL('../../benchmarks/zero-gc.md', import.meta.url), 'utf8'));
  const { packs, models, collections, checked } = propsFacts;
  if (!(packs > 0 && models >= packs && collections > 0)) throw new Error('src/data/props-facts.json is not a usable snapshot');
  const { budgetBytes, checked: atlases, under, exceptions, date } = vramCheck;
  if (under + exceptions !== atlases || budgetBytes !== 45 * 1024 * 1024) throw new Error('src/data/vram-check.json does not add up');
  return {
    vfx: { effects },
    props: { packs, models, collections, checked },
    gc,
    vram: { budgetBytes, checked: atlases, under, exceptions, date },
  };
}
