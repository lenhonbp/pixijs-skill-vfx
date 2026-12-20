// Copyright (c) 2026 Le Nhon Studio <contact@lenhon.dev> — https://github.com/lenhonbp/pixijs-skill-vfx
// SPDX-License-Identifier: MIT
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { defineConfig, type Plugin } from 'vite';
import { prerenderFiles } from './scripts/prerender.mjs';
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
// Instanced packs (showcase/src/instanced-catalog.json) and Next-Gen bundles (showcase/src/next-gen-catalog.json) name their own CDN origins.
const instancedOrigins = [
  ...(JSON.parse(readFileSync(fileURLToPath(new URL('./src/instanced-catalog.json', import.meta.url)), 'utf8')).packs as { base: string }[]).map(p => new URL(p.base).origin),
  ...(JSON.parse(readFileSync(fileURLToPath(new URL('./src/next-gen-catalog.json', import.meta.url)), 'utf8')).packs as { url: string }[]).map(p => new URL(p.url).origin),
];

// Response headers for Cloudflare Pages, in step with lenhon.dev. The CSP allows only the R2 CDN origins
// the Free and instanced packs load from (taken from the same release pointer, so it follows a factory release), plus
// Cloudflare Web Analytics: the lenhon.dev zone injects its beacon into every HTML response, which loads from
// static.cloudflareinsights.com and reports to cloudflareinsights.com (no cookies). Pixi runs from the `pixi.js/unsafe-eval`
// build, which is what lets script-src stay at 'self' plus that one origin. Everything under /assets is content-hashed.
const analytics = { script: 'https://static.cloudflareinsights.com', connect: 'https://cloudflareinsights.com' } as const;
function headers(): Plugin {
  return {
    name: 'vfx-store-headers',
    generateBundle() {
      const cdn = [...new Set([...(packs && /^https:\/\//.test(packs) ? [new URL(packs).origin] : []), ...instancedOrigins])];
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
      const instanced = read('./src/instanced-catalog.json'), nextGen = read('./src/next-gen-catalog.json'), staged = read('./src/staged-catalog.json'), catalog = read('./src/catalog-data.json');
      const names = new Map<string, Named['name']>([...read('./public/packs/free/index.json'), ...instanced.packs, ...nextGen.packs, ...staged.packs].map((p: Named) => [p.id, p.name]));
      const effects = [...catalog.products, ...instanced.products, ...nextGen.products, ...staged.products].filter((p: { tier: string }) => p.tier === 'free').map((p: { packId: string; description: string }) => {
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
  ...(packs ? { define: { 'import.meta.env.VITE_PACKS_URL': JSON.stringify(packs) } } : {}),
});
