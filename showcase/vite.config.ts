// Copyright (c) 2026 Le Nhon Studio <contact@lenhon.dev> — https://github.com/lenhonbp/pixijs-skill-vfx
// SPDX-License-Identifier: MIT
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { defineConfig, type Plugin } from 'vite';
import { prerenderFiles } from './scripts/prerender.mjs';
import { stagedFx } from './staged-fx';

// Instanced packs (showcase/src/instanced-catalog.json) and Next-Gen bundles (showcase/src/next-gen-catalog.json) name their own CDN origins.
const instancedOrigins = [
  ...(JSON.parse(readFileSync(fileURLToPath(new URL('./src/instanced-catalog.json', import.meta.url)), 'utf8')).packs as { base: string }[]).map(p => new URL(p.base).origin),
  ...(JSON.parse(readFileSync(fileURLToPath(new URL('./src/next-gen-catalog.json', import.meta.url)), 'utf8')).packs as { url: string }[]).map(p => new URL(p.url).origin),
];

// Response headers for Cloudflare Pages, in step with lenhon.dev. The CSP allows only the R2 CDN origins
// the active instanced and Next-Gen packs load from, plus Cloudflare Web Analytics: the lenhon.dev zone
// injects its beacon into every HTML response, which loads from static.cloudflareinsights.com and reports
// to cloudflareinsights.com (no cookies). Pixi runs from the `pixi.js/unsafe-eval` build, which is what
// lets script-src stay at 'self' plus that one origin. Everything under /assets is content-hashed.
const analytics = { script: 'https://static.cloudflareinsights.com', connect: 'https://cloudflareinsights.com' } as const;
function headers(): Plugin {
  return {
    name: 'vfx-store-headers',
    generateBundle() {
      const cdn = [...new Set(instancedOrigins)];
      const csp = [
        "default-src 'self'", `script-src 'self' ${analytics.script}`, "style-src 'self'", "style-src-attr 'unsafe-inline'",
        "img-src 'self' data: blob:", "media-src 'self' blob:", "font-src 'self'", `connect-src ${["'self'", ...cdn, analytics.connect].join(' ')}`,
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

// The "N free effects" in the page metadata comes from the catalogs, so adding or removing an effect needs no edit here.
function effectCount(): Plugin {
  const read = (file: string) => JSON.parse(readFileSync(fileURLToPath(new URL(file, import.meta.url)), 'utf8'));
  return {
    name: 'vfx-store-effect-count',
    transformIndexHtml(html) {
      const free = [...read('./src/instanced-catalog.json').products, ...read('./src/next-gen-catalog.json').products, ...read('./src/staged-catalog.json').products].filter((p: { tier: string }) => p.tier === 'free').length;
      return html.replaceAll('%FREE_COUNT%', String(free));
    },
  };
}

// One static page per free effect (see scripts/prerender.mjs): crawlers and link previews read the right title and canonical URL.
function prerender(): Plugin {
  let out = '';
  const read = (file: string) => JSON.parse(readFileSync(fileURLToPath(new URL(file, import.meta.url)), 'utf8'));
  type Named = { id: string; name: { en: string; vi: string } };
  return {
    name: 'vfx-store-prerender',
    apply: 'build',
    configResolved(config) { out = resolve(config.root, config.build.outDir); },
    writeBundle() {
      const instanced = read('./src/instanced-catalog.json'), nextGen = read('./src/next-gen-catalog.json'), staged = read('./src/staged-catalog.json');
      const names = new Map<string, Named['name']>([...instanced.packs, ...nextGen.packs, ...staged.packs].map((p: Named) => [p.id, p.name]));
      const effects = [...instanced.products, ...nextGen.products, ...staged.products].filter((p: { tier: string }) => p.tier === 'free').map((p: { packId: string; description: string }) => {
        const name = names.get(p.packId);
        if (!name) throw new Error(`prerender: free product ${p.packId} has no pack in the collection index`);
        return { id: p.packId, name, description: p.description };
      });
      for (const [file, contents] of prerenderFiles(readFileSync(resolve(out, 'index.html'), 'utf8'), effects)) {
        const target = resolve(out, file);
        mkdirSync(dirname(target), { recursive: true }); writeFileSync(target, contents);
      }
    },
  };
}
export default defineConfig({
  root: 'showcase', base: './', plugins: [effectCount(), headers(), prerender(), stagedFx()], build: { target: 'es2022', outDir: 'dist', emptyOutDir: true },
});
