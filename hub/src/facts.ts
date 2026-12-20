// The numbers the profile states, gathered at build time (Node). None is typed into the page: each comes from a file that
// is itself the record of a measurement or a release, and the build fails when that record cannot be read.
//   - VFX: the effects vfx.lenhon.dev lists, counted the way the showcase counts them (showcase/src/main.ts, freeCount).
//   - Zero-GC: benchmarks/zero-gc.md, written by `npm run bench:zero-gc`.
//   - Iso Props: src/data/props-facts.json, refreshed from the live catalogue by scripts/sync-props-facts.mjs before each build.
//   - VRAM: src/data/vram-check.json, copied from the Isobaker release check (that repository is private).
//   - Device, audio and hit-stop: src/data/factory-facts.json, copied from the VFX factory (also private). Each value names the
//     file it was read from, and the date says when it was copied.
//   - The VFX card's clip: src/data/vfx-preview.json, written with the clip by scripts/vfx-preview.mjs from the store's own page.
//     Its files must match it, and its skill must still be a staged preview in the store and in the device pass. The card's badge
//     says Zero-GC only while benchmarks/zero-gc-van-kiem.md (`npm run bench:van-kiem -- --out …`), the run of the clip's own
//     code, records a PASS.
import { createHash } from 'node:crypto';
import { existsSync, readFileSync } from 'node:fs';
import factoryFacts from './data/factory-facts.json' with { type: 'json' };
import propsFacts from './data/props-facts.json' with { type: 'json' };
import vramCheck from './data/vram-check.json' with { type: 'json' };
import vfxPreview from './data/vfx-preview.json' with { type: 'json' };

export interface Facts {
  vfx: { effects: number };
  props: { packs: number; models: number; collections: number; checked: string };
  gc: { gate: number; worst: number; best: number; zeroRows: number; rows: number; runs: number; effects: number; effectIds: string[]; packs: number; casts: number[]; frames: number; date: string; runtime: string; pixi: string; browser: string };
  vram: { budgetBytes: number; checked: number; under: number; exceptions: number; date: string };
  factory: typeof factoryFacts;
  /** The clip on the VFX card, and its badge: chip, frame rate, device proof and zero-GC, each read from its record. */
  preview: typeof vfxPreview & { badge: { chip: string; fps: number; deviceVerified: boolean }; gc: PreviewGc };
}

/** The zero-GC run of the clip's own code path (VanKiemTramMa, what the store preview plays). */
export interface PreviewGc { pass: boolean; gate: number; best: number; worst: number; casts: number[]; frames: number; date: string; source: string }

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
  const values = rows.map(r => Number(r[4]));
  const worst = Math.max(...values);
  if (!(worst < gate)) throw new Error('benchmarks/zero-gc.md: a row is over the gate');
  return {
    gate, worst, best: Math.min(...values), zeroRows: values.filter(v => v === 0).length, rows: rows.length, frames, date: head[1], runtime: head[2], pixi: head[3], browser: head[4],
    // A pack file is one direction of one effect: van-kiem-tram-ma@45.vfxb is van-kiem-tram-ma at 45 degrees.
    runs: new Set(rows.map(r => r[1])).size, effects: new Set(rows.map(r => r[2].replace(/(@-?\d+)?\.vfxb$/, ''))).size,
    effectIds: [...new Set(rows.map(r => r[2].replace(/(@-?\d+)?\.vfxb$/, '')))].sort(), packs: new Set(rows.map(r => r[2])).size,
    casts: [...new Set(rows.map(r => Number(r[3])))].sort((a, b) => a - b),
  };
}

/** Reads benchmarks/zero-gc-van-kiem.md: the result, the gate, the cast counts, the window and the range. A PASS must hold in every row. */
export function previewGc(markdown: string, source = 'benchmarks/zero-gc-van-kiem.md'): PreviewGc {
  const result = match(markdown, /\*\*Result: (PASS|FAIL) \((\d+) of (\d+) rows\)\*\*; worst ([\d.]+) B\/frame/, 'the result line');
  const gate = Number(match(markdown, /Gate: .*? < ([\d.]+) B\/frame/, 'the gate')[1]);
  const rows = [...markdown.matchAll(/^\| (\d+) \| ([\d.]+) B\/frame \| \d+ B \| [\d.]+ B\/frame \| [\d.]+ ms \| (PASS|FAIL) \|$/gm)];
  if (rows.length !== Number(result[3])) throw new Error(`${source}: ${rows.length} rows, the result says ${result[3]}`);
  const pass = result[1] === 'PASS', passed = rows.filter(r => r[3] === 'PASS' && Number(r[2]) < gate).length;
  if (rows.some(r => (r[3] === 'PASS') !== Number(r[2]) < gate) || passed !== Number(result[2]) || pass !== (passed === rows.length)) throw new Error(`${source}: the rows and the result disagree`);
  const worst = Math.max(...rows.map(r => Number(r[2]))), best = Math.min(...rows.map(r => Number(r[2])));
  if (worst.toFixed(3) !== result[4]) throw new Error(`${source}: the worst row is not the one the result names`);
  return { pass, gate, best, worst, casts: rows.map(r => Number(r[1])), frames: Number(match(markdown, /then (\d+) measured frames/, 'the window')[1]),
    date: match(markdown, / on (\d{4}-\d{2}-\d{2}), commit/, 'the date')[1], source };
}

export function facts(): Facts {
  const catalog = readJson(new URL('../../showcase/src/catalog-data.json', import.meta.url)) as { products: { tier: string }[] };
  const instanced = readJson(new URL('../../showcase/src/instanced-catalog.json', import.meta.url)) as { products: unknown[] };
  const nextGen = readJson(new URL('../../showcase/src/next-gen-catalog.json', import.meta.url)) as { products: unknown[] };
  const staged = readJson(new URL('../../showcase/src/staged-catalog.json', import.meta.url)) as { products: unknown[]; packs: { id: string; format: string; name: { en: string; vi: string } }[] };
  const effects = catalog.products.filter(p => p.tier === 'free').length + instanced.products.length + nextGen.products.length + staged.products.length;
  if (!(effects > 0)) throw new Error('No free effects in the showcase catalogue');
  const gc = zeroGc(readFileSync(new URL('../../benchmarks/zero-gc.md', import.meta.url), 'utf8'));
  const { packs, models, collections, checked } = propsFacts;
  if (!(packs > 0 && models >= packs && collections > 0)) throw new Error('src/data/props-facts.json is not a usable snapshot');
  const { budgetBytes, checked: atlases, under, exceptions, date } = vramCheck;
  if (under + exceptions !== atlases || budgetBytes !== 45 * 1024 * 1024) throw new Error('src/data/vram-check.json does not add up');
  const { device, audio } = factoryFacts;
  // The device gate is reported as it stands. A failed run names its spikes, at or over the gate. A pass names its date, the skills
  // that ran and where the report came from, and comes after the first run.
  const runs = [device.firstRun, device.latestRun] as { date: string; passed: boolean; spikesMs?: number[] }[];
  for (const run of runs) {
    if (run.passed !== false && run.passed !== true) throw new Error('src/data/factory-facts.json: a device run must say passed true or false');
    if (!run.passed && !(run.spikesMs?.length && run.spikesMs.every(ms => ms >= device.spikeGateMs))) throw new Error('src/data/factory-facts.json: a failed device run must list its spikes, each at or over the gate');
  }
  if (device.latestRun.passed && (!device.latestRun.skills.en.length || device.latestRun.skills.en.length !== device.latestRun.skills.vi.length || !device.latestRun.source)) throw new Error('src/data/factory-facts.json: a device pass must name its skills in both languages and its source');
  if (!(device.latestRun.date > device.firstRun.date)) throw new Error('src/data/factory-facts.json: the latest device run must come after the first');
  // 60 FPS on a 60 Hz panel means no frame took two refresh intervals: the spike gate must sit below that, or a pass would not show it.
  if (device.latestRun.passed && !(device.latestRun.fps > 0 && device.spikeGateMs < 2000 / device.latestRun.fps)) throw new Error('src/data/factory-facts.json: the spike gate does not rule out a dropped frame at the reported frame rate');
  const preview = vfxPreview;
  for (const f of Object.values(preview.files)) {
    const url = new URL(`../public${f.path}`, import.meta.url);
    if (!existsSync(url)) throw new Error(`src/data/vfx-preview.json: missing public${f.path}`);
    const bytes = readFileSync(url);
    if (bytes.length !== f.bytes || createHash('sha256').update(bytes).digest('hex') !== f.sha256) throw new Error(`src/data/vfx-preview.json: public${f.path} is not the recorded file`);
  }
  // The clip is the store's preview: the skill must still be one, under the same name, or the card would show what the store no longer does.
  const shown = staged.packs.find(p => p.id === preview.skill);
  if (!shown || shown.format !== preview.store.format || !shown.name.vi.includes(preview.name.vi) || !shown.name.en.includes(preview.name.en)) throw new Error(`src/data/vfx-preview.json: ${preview.skill} is not the store's staged preview any more, record the clip again`);
  if (!(Number.isInteger(preview.aim) && preview.aim % 45 === 0 && preview.aim > -180 && preview.aim <= 180)) throw new Error(`src/data/vfx-preview.json: aim ${preview.aim} is not one of the store's eight aims`);
  const pgc = previewGc(readFileSync(new URL('../../benchmarks/zero-gc-van-kiem.md', import.meta.url), 'utf8'));
  if (!device.latestRun.passed || !device.latestRun.skills.vi.includes(preview.name.vi)) throw new Error(`src/data/vfx-preview.json: ${preview.name.vi} is not in the device pass`);
  const chip = /\((A\d+)\)/.exec(device.device)?.[1];
  if (!chip) throw new Error('src/data/factory-facts.json: the device must name its chip, e.g. "iPhone 13 mini (A15)"');
  // Proof-first: "<chip> Verified" needs the run's telemetry JSON in this repository (latestRun.telemetryJson, a path from the repo
  // root). A founder's report alone is not enough: until the JSON is here the badge says the hardware telemetry is pending.
  const telemetryJson = (device.latestRun as { telemetryJson?: string | null }).telemetryJson;
  const telemetryFile = telemetryJson ? new URL(`../../${telemetryJson}`, import.meta.url) : null;
  const deviceVerified = Boolean(device.latestRun.passed && telemetryFile && existsSync(telemetryFile));
  if (audio.lufs.length !== audio.formats.length || audio.truePeakDbtp.length !== audio.formats.length) throw new Error('src/data/factory-facts.json: one loudness reading per format');
  if (!audio.truePeakDbtp.every(db => db < audio.peakGateDbtp)) throw new Error('src/data/factory-facts.json: a format is over the true-peak gate');
  return {
    vfx: { effects },
    props: { packs, models, collections, checked },
    gc,
    vram: { budgetBytes, checked: atlases, under, exceptions, date },
    factory: factoryFacts,
    preview: { ...preview, badge: { chip, fps: device.latestRun.fps, deviceVerified }, gc: pgc },
  };
}
