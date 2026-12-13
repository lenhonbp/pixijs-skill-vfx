// Copyright (c) 2026 Le Nhon Studio <contact@lenhon.dev> — https://github.com/lenhonbp/pixijs-skill-vfx
// SPDX-License-Identifier: MIT
import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import type { Plugin } from 'vite';

// Staged preview assets declared in showcase/src/staged-catalog.json: served from staging/ under /fx in dev and emitted on build.
const catalogPath = fileURLToPath(new URL('./src/staged-catalog.json', import.meta.url));
const fxPath = (dir: string, f = '') => fileURLToPath(new URL(`../staging/${dir}/${f}`, import.meta.url));
const FX_FILE_RE = /^(atlas.*\.json|.*\.atlas\.json|heading-\d{3}\.json|.*\.skill\.v2\.json|.*\.webp|[a-z0-9-]+-[a-f0-9]{12}\.wav)$/;

function stagedDirs(): string[] {
  const catalog = JSON.parse(readFileSync(catalogPath, 'utf8')) as { packs?: { files?: { file: string }[] }[] };
  const dirs = new Set<string>();
  for (const pack of catalog.packs ?? []) {
    for (const entry of pack.files ?? []) {
      const dir = entry.file.split('/')[0];
      if (dir && existsSync(fxPath(dir))) dirs.add(dir);
    }
  }
  return [...dirs];
}

const fxFiles = (dir: string) => readdirSync(fxPath(dir)).filter(f => FX_FILE_RE.test(f));

export function stagedFx(): Plugin {
  const dirs = stagedDirs();
  return {
    name: 'staged-fx',
    configureServer(server) {
      server.middlewares.use('/fx', (req, res, next) => {
        const [, dir, f] = (req.url ?? '').split('?')[0].split('/');
        if (!dir || !f || !dirs.includes(dir) || !fxFiles(dir).includes(f)) return next();
        res.setHeader('Content-Type', f.endsWith('.json') ? 'application/json' : f.endsWith('.mp3') ? 'audio/mpeg' : f.endsWith('.wav') ? 'audio/wav' : 'image/webp');
        res.end(readFileSync(fxPath(dir, f)));
      });
    },
    generateBundle() {
      for (const dir of dirs) for (const f of fxFiles(dir)) this.emitFile({ type: 'asset', fileName: `fx/${dir}/${f}`, source: readFileSync(fxPath(dir, f)) });
    },
  };
}
