// Copyright (c) 2026 lenhonbp <lenhonbp@gmail.com> — https://github.com/lenhonbp/pixijs-skill-vfx
// SPDX-License-Identifier: MIT
import { readFileSync, readdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import type { Plugin } from 'vite';

// Staged climax packs the Vạn Kiếm Trảm Ma demo (van-kiem.html) plays: served from staging/ under /fx in dev, copied to fx/ when `emit`.
const FX_DIRS = ['climax-sword-impact', 'van-kiem-tram-ma'];
const fxPath = (dir: string, f = '') => fileURLToPath(new URL(`../staging/${dir}/${f}`, import.meta.url));
const fxFiles = (dir: string) => readdirSync(fxPath(dir)).filter(f => /^(atlas.*\.json|heading-\d{3}\.json|.*\.webp)$/.test(f));
export function stagedFx(emit: boolean): Plugin {
  return {
    name: 'staged-fx',
    configureServer(server) {
      server.middlewares.use('/fx', (req, res, next) => {
        const [, dir, f] = (req.url ?? '').split('?')[0].split('/');
        if (!FX_DIRS.includes(dir) || !fxFiles(dir).includes(f)) return next();
        res.setHeader('Content-Type', f.endsWith('.json') ? 'application/json' : 'image/webp');
        res.end(readFileSync(fxPath(dir, f)));
      });
    },
    generateBundle() {
      if (emit) for (const dir of FX_DIRS) for (const f of fxFiles(dir)) this.emitFile({ type: 'asset', fileName: `fx/${dir}/${f}`, source: readFileSync(fxPath(dir, f)) });
    },
  };
}
