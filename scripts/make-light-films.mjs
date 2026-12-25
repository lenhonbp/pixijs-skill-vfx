#!/usr/bin/env node
// Copyright (c) 2026 Le Nhon Studio — MIT
// node scripts/make-light-films.mjs FILMS OUT: the films for phones, OUT/ID.mp4 (960 x 720, 60 frames a second, H.264 and AAC), made with ffmpeg out of
// FILMS/ID/ID.mp4 or FILMS/ID.mp4. They go to a directory of their own on the packs' host, and `light` in showcase/release.json
// names it. Their sizes and SHA-256 go into showcase/light.json, by which scripts/check-release.mjs looks at them there.
import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { readClips } from '../showcase/build.mjs';
import { filmFault, sha256 } from '../showcase/release.mjs';

const [films, out] = process.argv.slice(2); if (!out) throw Error('usage: make-light-films.mjs FILMS OUT'); if (existsSync(out) && readdirSync(out).length) throw Error(`${out} is not empty`); mkdirSync(out, { recursive: true });
let sum = 0; const lines = [];
for (const { id, seconds } of readClips()) {
  const film = [join(films, id, `${id}.mp4`), join(films, `${id}.mp4`)].find(existsSync), to = join(out, `${id}.mp4`); if (!film) throw Error(`no film of ${id}`);
  execFileSync('ffmpeg', ['-v', 'error', '-i', film, '-map', '0:v', '-map', '0:a', '-vf', 'scale=960:720:flags=lanczos', '-c:v', 'libx264', '-preset', 'slow', '-crf', '24', '-profile:v', 'high', '-pix_fmt', 'yuv420p', '-g', '60', '-c:a', 'aac', '-b:a', '128k', '-movflags', '+faststart', '-map_metadata', '-1', to]);
  const bytes = readFileSync(to), fault = filmFault(bytes, seconds); if (fault) throw Error(`${id}: ${fault}`); sum += bytes.length; lines.push(`  "${id}": ${JSON.stringify({ bytes: bytes.length, sha256: sha256(bytes) }).replace(/([:,])/g, '$1 ')}`);
}
writeFileSync(resolve(import.meta.dirname, '../showcase/light.json'), `{\n${lines.join(',\n')}\n}\n`);
console.log(`${(sum / 1e6).toFixed(1)} MB in ${out}`);
