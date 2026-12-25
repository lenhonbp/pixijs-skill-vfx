#!/usr/bin/env node
// Copyright (c) 2026 Le Nhon Studio — MIT
// node scripts/make-pictures.mjs FILMS [ID ...]: the still pictures of the site, out of the films (FILMS/ID/ID.mp4 or FILMS/ID.mp4), with ffmpeg.
// showcase/pictures.json says for each effect at which second the picture is taken, and which square of it goes on the shelf. Written are
// showcase/pictures/ID.webp (1440 x 1080), ID-960.webp and ID-tile.webp (480 x 480). The pictures for
// shared links are made from these by scripts/make-share-pictures.mjs.
import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';

const HERE = resolve(import.meta.dirname, '../showcase'), OUT = join(HERE, 'pictures'), [films, ...only] = process.argv.slice(2);
if (!films) throw Error('usage: make-pictures.mjs FILMS [ID ...]');
const plan = JSON.parse(readFileSync(join(HERE, 'pictures.json'), 'utf8'));
const shot = (film, at, filter, out, ...codec) => execFileSync('ffmpeg', ['-v', 'error', '-y', '-ss', String(at), '-i', film, '-frames:v', '1', '-vf', filter, '-map_metadata', '-1', '-fflags', '+bitexact', '-flags:v', '+bitexact', ...codec, join(OUT, out)]);

mkdirSync(OUT, { recursive: true });
for (const [id, { at, left, top, side }] of Object.entries(plan)) {
  if (only.length && !only.includes(id)) continue;
  const film = [join(films, id, `${id}.mp4`), join(films, `${id}.mp4`)].find(existsSync); if (!film) throw Error(`no film of ${id} in ${films}`);
  const webp = q => ['-c:v', 'libwebp', '-quality', String(q), '-compression_level', '6'];
  shot(film, at, 'null', `${id}.webp`, ...webp(80));
  shot(film, at, 'scale=960:-2:flags=lanczos', `${id}-960.webp`, ...webp(78));
  shot(film, at, `crop=${side}:${side}:${left}:${top},scale=480:480:flags=lanczos`, `${id}-tile.webp`, ...webp(78));
}
