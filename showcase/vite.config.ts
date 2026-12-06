// Copyright (c) 2026 lenhonbp <lenhonbp@gmail.com> — https://github.com/lenhonbp/pixijs-skill-vfx
// SPDX-License-Identifier: MIT
import { existsSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { defineConfig, type Plugin } from 'vite';
import { stagedFx } from './staged-fx';

// Where the Free packs are served from. Precedence: VITE_PACKS_URL, then the release pointer written by
// the factory's release workflow (public/packs-release.json), else same-origin packs/free/ (the default).
function packsUrl(): string | undefined {
  const override = process.env.VITE_PACKS_URL?.trim();
  if (override) return override;
  const file = fileURLToPath(new URL('./public/packs-release.json', import.meta.url));
  if (!existsSync(file)) return undefined;
  const pointer = JSON.parse(readFileSync(file, 'utf8'));
  if (pointer?.version !== 1 || typeof pointer.base !== 'string' || !/^https:\/\/[^\s?#]+$/.test(pointer.base) || typeof pointer.release !== 'string' || !/^[A-Za-z0-9][A-Za-z0-9._-]{2,63}$/.test(pointer.release))
    throw new Error('Invalid showcase/public/packs-release.json');
  return `${pointer.base.replace(/\/+$/, '')}/${pointer.release}`;
}
const packs = packsUrl();
// Instanced packs (showcase/src/instanced-catalog.json) name their own immutable release on the same kind of CDN.
const instancedOrigins = (JSON.parse(readFileSync(fileURLToPath(new URL('./src/instanced-catalog.json', import.meta.url)), 'utf8')).packs as { base: string }[])
  .map(p => new URL(p.base).origin);

// Response headers for Cloudflare Pages, in step with lenhon.dev. The CSP allows only the R2 CDN origins
// the Free and instanced packs load from (taken from the same release pointer, so it follows a factory release). Pixi runs from the
// `pixi.js/unsafe-eval` build, which is what lets script-src stay at 'self'. Everything under /assets is content-hashed.
function headers(): Plugin {
  return {
    name: 'vfx-store-headers',
    generateBundle() {
      const cdn = [...new Set([...(packs && /^https:\/\//.test(packs) ? [new URL(packs).origin] : []), ...instancedOrigins])];
      const csp = [
        "default-src 'self'", "script-src 'self'", "style-src 'self'", "style-src-attr 'unsafe-inline'",
        "img-src 'self' data: blob:", "media-src 'self' blob:", "font-src 'self'", `connect-src ${["'self'", ...cdn].join(' ')}`,
        "worker-src 'self' blob:", "object-src 'none'", "base-uri 'self'", "form-action 'none'", "frame-ancestors 'none'",
      ].join('; ');
      this.emitFile({ type: 'asset', fileName: '_headers', source: `/*
  Cross-Origin-Opener-Policy: same-origin
  Cross-Origin-Embedder-Policy: require-corp
  X-Robots-Tag: noindex, nofollow
  X-Content-Type-Options: nosniff
  Referrer-Policy: strict-origin-when-cross-origin
  Permissions-Policy: camera=(), microphone=(), geolocation=(), interest-cohort=()
  X-Frame-Options: DENY
  Content-Security-Policy: ${csp}

/assets/*
  Cache-Control: public, max-age=31536000, immutable
` });
    },
  };
}
export default defineConfig({
  root: 'showcase', base: './', publicDir: false, plugins: [headers(), stagedFx()], build: { target: 'es2022', outDir: 'dist', emptyOutDir: true },
  server: { headers: { 'Cross-Origin-Opener-Policy':'same-origin', 'Cross-Origin-Embedder-Policy':'require-corp' } },
  preview: { headers: { 'Cross-Origin-Opener-Policy':'same-origin', 'Cross-Origin-Embedder-Policy':'require-corp' } },
  define: { __QA_BUILD__: JSON.stringify(process.env.CF_PAGES_COMMIT_SHA ?? 'local') },
});
