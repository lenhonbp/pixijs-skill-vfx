// Copyright (c) 2026 lenhonbp <lenhonbp@gmail.com> — https://github.com/lenhonbp/pixijs-skill-vfx
// SPDX-License-Identifier: MIT
import { existsSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { defineConfig, type Plugin } from 'vite';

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

// Response headers for Cloudflare Pages, in step with lenhon.dev. The CSP allows the R2 CDN the Free packs load from (taken
// from the same release pointer, so it follows a factory release) and Cloudflare Web Analytics: the Pages project has it
// on, so Cloudflare injects its beacon script into the HTML, which posts page views to cloudflareinsights.com (without
// these two origins the beacon is blocked, logs a CSP error on every load and records nothing). Pixi runs from the
// `pixi.js/unsafe-eval` build, which is what lets script-src stay at 'self'. Everything under /assets is content-hashed.
const webAnalytics = { script: 'https://static.cloudflareinsights.com', beacon: 'https://cloudflareinsights.com' };
function headers(): Plugin {
  return {
    name: 'vfx-store-headers',
    generateBundle() {
      const cdn = packs && /^https:\/\//.test(packs) ? [new URL(packs).origin] : [];
      const csp = [
        "default-src 'self'", `script-src 'self' ${webAnalytics.script}`, "style-src 'self'", "style-src-attr 'unsafe-inline'",
        "img-src 'self' data: blob:", "media-src 'self' blob:", "font-src 'self'", `connect-src ${["'self'", ...cdn, webAnalytics.beacon].join(' ')}`,
        "worker-src 'self' blob:", "object-src 'none'", "base-uri 'self'", "form-action 'none'", "frame-ancestors 'none'",
      ].join('; ');
      this.emitFile({ type: 'asset', fileName: '_headers', source: `/*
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
// The search and share descriptions say how many effects there are; that number is the catalog's own count (the same one the page
// headline uses), filled in at build time, so a release that adds an effect cannot leave a stale figure in a link preview.
function collectionCount(): Plugin {
  const catalog = JSON.parse(readFileSync(fileURLToPath(new URL('./src/catalog-data.json', import.meta.url)), 'utf8'));
  const count = String(catalog.products.filter((p: { tier: string }) => p.tier === 'free').length);
  return { name: 'vfx-store-count', transformIndexHtml: { order: 'pre', handler: html => html.replaceAll('{{freeCount}}', count) } };
}
export default defineConfig({
  root: 'showcase', base: './', plugins: [collectionCount(), headers()], build: { target: 'es2022', outDir: 'dist', emptyOutDir: true },
  ...(packs ? { define: { 'import.meta.env.VITE_PACKS_URL': JSON.stringify(packs) } } : {}),
});
