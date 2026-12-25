#!/usr/bin/env node
// Copyright (c) 2026 Le Nhon Studio — MIT
// node scripts/make-release.mjs PACKS FILMS OUT [--draft]: lays out a release (docs/pack-hosting.md) from a directory of packs (ID/ID.vfxb, ID/ID@45.vfxb,
// ID/ID.mp3) and one of films (ID.mp4), checks every file, writes OUT/index.json and notes its SHA-256 in showcase/release.json. --draft lets a draft licence through.
import { existsSync, mkdirSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { readLvfx, validate } from '../runtime/src/format.ts';
import { readClips, readPacks } from '../showcase/build.mjs';
import { LARGEST, filesOf, filmFault, readRelease, sha256 } from '../showcase/release.mjs';

const args = process.argv.slice(2), draft = args.includes('--draft'), [packsDir, filmsDir, out] = args.filter(a => a !== '--draft'); if (!out) throw Error('usage: make-release.mjs PACKS FILMS OUT [--draft]');
if (existsSync(out) && readdirSync(out).length) throw Error(`${out} is not empty: a release is made once`);
const HERE = dirname(fileURLToPath(import.meta.url)), clips = readClips(), packs = readPacks(clips), release = readRelease(), licence = readFileSync(resolve(HERE, '../showcase/PACK-LICENSE.txt'));
if (!draft && /DRAFT|BẢN NHÁP/.test(licence.toString())) throw Error('the licence is still a draft');
// Names of people and machines, notes of the tools that made a file, code.
const NOTE = /\/home\/|\/Users\/|[A-Z]:\\\\|\/tmp\/|lenhonbp|<x:xmpmeta|c2pa|jumb|sourceMappingURL|gl_Position|gl_FragColor|uniform (?:float|vec|sampler)/, SAFE = new Set(['VP8X', 'VP8 ', 'VP8L', 'ALPH']), KNOWN = new Set('format version id name element category fps frameCount durationMs scale origin target anchor groundSquash layers cues direction'.split(' '));
const files = {}, put = (name, bytes) => { if (bytes.length > LARGEST) throw Error(`${name}: ${bytes.length} bytes`); const note = NOTE.exec(bytes.toString('latin1')); if (note) throw Error(`${name} carries a note: ${note[0]}`); mkdirSync(dirname(join(out, name)), { recursive: true }); writeFileSync(join(out, name), bytes); files[name] = { bytes: bytes.length, sha256: sha256(bytes) }; };

for (const c of clips) {
  const p = packs.get(c.id); let sum = 0;
  for (const name of filesOf(p)) {
    if (name.endsWith('.mp4')) { const film = readFileSync(join(filmsDir, `${c.id}.mp4`)), fault = filmFault(film, c.seconds); if (fault) throw Error(`${name}: ${fault}`); put(name, film); continue; }
    const bytes = readFileSync(join(packsDir, name)); if (name.endsWith('.vfxb')) {
      sum += bytes.length; const { manifest: m, sheets } = readLvfx(bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.length)); validate(m); const turn = Number(/@(-?\d+)/.exec(name)?.[1] ?? 0);
      if (m.id !== c.id || (m.direction ?? 0) !== turn || Math.abs(m.durationMs - p.ms) > 1) throw Error(`${name} is ${m.id}, direction ${m.direction ?? 0}, ${m.durationMs} ms`); const more = Object.keys(m).filter(k => !KNOWN.has(k)); if (more.length || NOTE.test(JSON.stringify(m))) throw Error(`${name} says more than a pack should: ${more}`);
      for (const [sheet, s] of sheets) { const b = Buffer.from(s); for (let at = 12; at + 8 <= b.length;) { const kind = b.toString('latin1', at, at + 4), size = b.readUInt32LE(at + 4); if (!SAFE.has(kind)) throw Error(`${name}: ${sheet} holds ${kind}`); at += 8 + size + (size & 1); } }
    } put(name, bytes);
  }
  if (sum !== p.bytes && sum + files[`${c.id}/${c.id}.mp3`].bytes !== p.bytes) throw Error(`packs.json: ${c.id} has ${p.bytes} bytes, the packs ${sum}`);
}
put('LICENSE.txt', licence); const effects = clips.map(c => { const { ms, directions, travel, fixed } = packs.get(c.id); return { id: c.id, name: c.name, grade: c.grade, ms, travel, directions, ...(fixed ? { fixed } : {}) }; });
const index = Buffer.from(`${JSON.stringify({ version: 1, release: release.base.split('/').slice(3).join('/'), license: 'LICENSE.txt', effects, files }, null, 1)}\n`); writeFileSync(join(out, 'index.json'), index);
writeFileSync(resolve(HERE, '../showcase/release.json'), `${JSON.stringify({ base: release.base, index: sha256(index) }, null, 2)}\n`);
const sizes = Object.entries(files), all = sizes.reduce((a, [, f]) => a + f.bytes, 0), [top, { bytes }] = sizes.sort((a, b) => b[1].bytes - a[1].bytes)[0]; console.log(`${sizes.length + 1} files, ${(all / 1e6).toFixed(1)} MB; the largest is ${top}, ${(bytes / 1e6).toFixed(1)} MB; films ${(sizes.filter(([n]) => n.endsWith('.mp4')).reduce((a, [, f]) => a + f.bytes, 0) / 1e6).toFixed(1)} MB`);
