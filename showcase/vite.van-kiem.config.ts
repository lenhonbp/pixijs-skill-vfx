// Copyright (c) 2026 lenhonbp <lenhonbp@gmail.com> — https://github.com/lenhonbp/pixijs-skill-vfx
// SPDX-License-Identifier: MIT
// Second showcase build: the Vạn Kiếm Trảm Ma demo page. A separate build keeps index.html's chunks (and its first-load budget in
// runtime/test/smoke.mjs) exactly as they are; it runs after vite.config.ts and adds van-kiem.html, assets/vk/ and fx/ to dist.
import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vite';
import { stagedFx } from './staged-fx';

export default defineConfig({
  root: 'showcase', base: './', publicDir: false, plugins: [stagedFx(true)],
  build: { target: 'es2022', outDir: 'dist', emptyOutDir: false, assetsDir: 'assets/vk', rollupOptions: { input: fileURLToPath(new URL('./van-kiem.html', import.meta.url)) } },
});
