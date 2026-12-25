#!/usr/bin/env node
// Copyright (c) 2026 Le Nhon Studio — MIT
// node scripts/put-release.mjs DIR BUCKET [--go]: uploads a release to an R2 bucket with wrangler, signed in beforehand with `npx wrangler login`. Without --go it only
// says what it would do. It never touches a release that is already there; index.json goes last, so a release without one is not whole.
import { execFile } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { promisify } from 'node:util';
import { FOREVER, readRelease, sha256, typeOf } from '../showcase/release.mjs';
const args = process.argv.slice(2), go = args.includes('--go'), [dir, bucket] = args.filter(a => a !== '--go'); if (!bucket || !/^[a-z0-9-]+$/.test(bucket)) throw Error('usage: put-release.mjs DIR BUCKET [--go]');
const release = readRelease(), key = release.base.split('/').slice(3).join('/'), index = readFileSync(join(dir, 'index.json')); if (sha256(index) !== release.index) throw Error('this is not the release named in showcase/release.json');
const files = Object.entries(JSON.parse(index).files); for (const [name, f] of files) if (sha256(readFileSync(join(dir, name))) !== f.sha256) throw Error(`${name} is not the file index.json names`);
if (/DRAFT|BẢN NHÁP/.test(readFileSync(join(dir, 'LICENSE.txt'), 'utf8'))) { if (go) throw Error('the licence is still a draft'); console.log('The licence is still a draft: this release cannot be uploaded.'); }
console.log(`${files.length + 1} files to ${bucket}/${key}/`); if (!go) { console.log('Nothing was uploaded. Add --go to do it.'); process.exit(0); }
const there = await fetch(`${release.base}/index.json`, { method: 'HEAD' }); if (there.status !== 404) throw Error(`${release.base}/index.json answers ${there.status}; a new release needs a place where nothing lies`);
const run = promisify(execFile), put = async name => { for (let n = 0; ; n++) try { return await run('npx', ['wrangler', 'r2', 'object', 'put', `${bucket}/${key}/${name}`, '--file', join(dir, name), '--content-type', typeOf(name), '--cache-control', FOREVER, '--remote']); } catch (e) { if (n === 2) throw Error(`${name}: ${e.stderr || e.message}`); } };
const queue = files.map(([name]) => name); let done = 0; await Promise.all(Array.from({ length: 4 }, async () => { for (let name; (name = queue.shift());) { await put(name); if (++done % 20 === 0) console.log(`${done} of ${files.length}`); } }));
await put('index.json'); console.log('Uploaded. Now: node scripts/check-release.mjs --full');
