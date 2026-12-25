#!/usr/bin/env node
// Copyright (c) 2026 Le Nhon Studio — MIT
// node scripts/put-release.mjs DIR BUCKET [--go]: uploads a release to an R2 bucket with wrangler, signed in beforehand (docs/pack-hosting.md). Without --go it only
// says what it would do. It never writes over a file: a release that is there stops it, and so does a file of another size. A broken upload is taken up
// again by the same command. index.json goes last, so a release without one is not whole.
import { execFile } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { promisify } from 'node:util';
import { FOREVER, WRANGLER, readRelease, sha256, typeOf } from '../showcase/release.mjs';
const args = process.argv.slice(2), go = args.includes('--go'), [dir, bucket] = args.filter(a => a !== '--go'); if (!bucket || !/^[a-z0-9-]+$/.test(bucket)) throw Error('usage: put-release.mjs DIR BUCKET [--go]');
const release = readRelease(), key = release.base.split('/').slice(3).join('/'), index = readFileSync(join(dir, 'index.json')); if (sha256(index) !== release.index) throw Error('this is not the release named in showcase/release.json');
const files = Object.entries(JSON.parse(index).files); for (const [name, f] of files) if (sha256(readFileSync(join(dir, name))) !== f.sha256) throw Error(`${name} is not the file index.json names`);
console.log(`${files.length + 1} files, all as index.json says, for ${bucket}/${key}/`);
if (/DRAFT|BẢN NHÁP/.test(readFileSync(join(dir, 'LICENSE.txt'), 'utf8'))) throw Error('the licence is still a draft: this release cannot be uploaded');

const many = async (list, n, work) => { const queue = [...list]; await Promise.all(Array.from({ length: n }, async () => { for (let x; (x = queue.shift());) await work(x); })); };
// Asked with a new query each time, so no cache answers and none keeps a "not found".
const lies = async name => { const r = await fetch(`${release.base}/${name}?before=${Date.now()}`, { method: 'HEAD', headers: { 'Accept-Encoding': 'identity' } }); if (r.status === 404) return null; if (!r.ok) throw Error(`${name}: ${release.base} answers ${r.status}`); return Number(r.headers.get('content-length')); };
if (await lies('index.json') !== null) throw Error(`${release.base} is there already; a new release needs a new number`);
const left = []; await many(files, 8, async ([name, f]) => { const size = await lies(name); if (size === null) left.push(name); else if (size !== f.bytes) throw Error(`${name} is there already with ${size} bytes, not ${f.bytes}`); });
console.log(`${files.length - left.length} files are there from an earlier try, ${left.length} and index.json are to go`); if (!go) { console.log('Nothing was uploaded. Add --go to do it.'); process.exit(0); }

const run = promisify(execFile), put = async name => { for (let n = 0; ; n++) try { return await run('npx', ['--yes', `wrangler@${WRANGLER}`, 'r2', 'object', 'put', `${bucket}/${key}/${name}`, '--file', join(dir, name), '--content-type', typeOf(name), '--cache-control', FOREVER, '--remote']); } catch (e) { if (n === 2) throw Error(`${name}: ${e.stderr || e.message}`); } };
let done = 0; if (left.length) await put(left.shift()), done++; await many(left, 4, async name => { await put(name); if (++done % 20 === 0) console.log(`${done} uploaded`); });
await put('index.json'); console.log(`${done + 1} files uploaded. Now: node scripts/check-release.mjs --full`);
