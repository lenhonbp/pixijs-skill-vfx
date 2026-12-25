#!/usr/bin/env node
// Copyright (c) 2026 Le Nhon Studio — MIT
// node scripts/check-release.mjs [BASE] [--full]: the release as a visitor gets it. index.json is the one git knows; every file is there with its size, type, long
// life and leave to be read by other sites; films can be asked for in parts. The same for the lighter films, as showcase/light.json lists them. --full also downloads everything and compares it byte for byte (SHA-256).
import { readFileSync } from 'node:fs';
import { FOREVER, readRelease, sha256, typeOf } from '../showcase/release.mjs';
const args = process.argv.slice(2), full = args.includes('--full'), release = readRelease(), base = (args.find(a => a !== '--full') ?? release.base).replace(/\/$/, ''), Origin = 'https://vfx.lenhon.dev', faults = [];
const at = name => name.startsWith('https:') ? name : `${base}/${name}`, ask = async (name, method, more = {}) => { for (let n = 0; ; n++) try { return await fetch(at(name), { method, headers: { Origin, 'Accept-Encoding': 'identity', ...more } }); } catch (e) { if (n === 2) throw Error(`${name}: ${e.cause?.message ?? e.message}`); } };
const rules = (name, r) => { const h = k => r.headers.get(k) ?? 'nothing', say = why => faults.push(`${name}: ${why}`); if (!r.ok) return say(`status ${r.status}`); if (!['*', Origin].includes(h('access-control-allow-origin'))) say(`other sites may not read it (${h('access-control-allow-origin')})`); if (h('content-type').split(';')[0] !== typeOf(name).split(';')[0]) say(`type ${h('content-type')}`); if (h('cache-control') !== FOREVER) say(`cache-control ${h('cache-control')}`); return true; };

const top = await ask('index.json', 'GET'); if (!rules('index.json', top)) throw Error(faults[0]); const body = Buffer.from(await top.arrayBuffer()); if (sha256(body) !== release.index) throw Error('index.json is not the one named in showcase/release.json');
const light = release.light && base === release.base ? Object.entries(JSON.parse(readFileSync(new URL('../showcase/light.json', import.meta.url), 'utf8'))).map(([id, f]) => [`${release.light}/${id}.mp4`, f]) : [];
const list = [...Object.entries(JSON.parse(body).files), ...light], queue = [...list]; let got = 0;
await Promise.all(Array.from({ length: 6 }, async () => { for (let next; (next = queue.shift());) {
  const [name, { bytes, sha256: sum }] = next, r = await ask(name, full ? 'GET' : 'HEAD'); if (!rules(name, r)) continue;
  if (full) { const b = Buffer.from(await r.arrayBuffer()); got += b.length; if (b.length !== bytes || sha256(b) !== sum) faults.push(`${name}: other bytes`); } else if (Number(r.headers.get('content-length')) !== bytes) faults.push(`${name}: ${r.headers.get('content-length')} bytes, not ${bytes}`);
  if (name.endsWith('.mp4')) { const part = await ask(name, 'GET', { Range: 'bytes=0-99' }); if (part.status !== 206 || (await part.arrayBuffer()).byteLength !== 100) faults.push(`${name}: not sent in parts (${part.status})`); }
} }));
if (faults.length) { console.error(faults.slice(0, 40).join('\n')); console.error(`${faults.length} faults`); process.exit(1); } console.log(`${base}: ${list.length + 1 - light.length} files are right, and ${light.length} lighter films${full ? `, ${(got / 1e6).toFixed(1)} MB compared` : ''}`);
