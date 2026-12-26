import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

import { defineConfig, type Plugin } from 'vite';
import { facts } from './src/facts.ts';
import { renderPage } from './src/page.ts';

const { base: packs } = JSON.parse(readFileSync(fileURLToPath(new URL('../showcase/release.json', import.meta.url)), 'utf8')) as { base: string };

const here = (p: string) => fileURLToPath(new URL(p, import.meta.url));

/** A public file's URL with a content hash, so the year-long cache on /media can never serve a stale image. */
const versions = new Map<string, string>();
export function media(path: string): string {
  let v = versions.get(path);
  if (!v) {
    v = createHash('sha256').update(readFileSync(here('./public' + path))).digest('hex').slice(0, 10);
    versions.set(path, v);
  }
  return `${path}?v=${v}`;
}

// Response headers for Cloudflare Pages. /assets holds Vite's hashed files, cached for a year. /media is kept for four hours only: in the
// seconds while a deployment spreads, an edge can answer for a file it does not have yet, and a year would keep that wrong answer. The page's own code calls no outside origin. The one exception is Cloudflare Web Analytics: the
// lenhon.dev zone injects its beacon into every HTML response, which loads from static.cloudflareinsights.com and reports to
// cloudflareinsights.com (no cookies). 
const analytics = { script: 'https://static.cloudflareinsights.com', connect: 'https://cloudflareinsights.com' } as const;
const headers = `/*
  X-Content-Type-Options: nosniff
  Referrer-Policy: strict-origin-when-cross-origin
  Permissions-Policy: camera=(), microphone=(), geolocation=(), interest-cohort=()
  X-Frame-Options: DENY
  Content-Security-Policy: ${[
    "default-src 'self'", `script-src 'self' ${analytics.script}`, "style-src 'self'", "style-src-attr 'unsafe-inline'", "img-src 'self' data:",
    "font-src 'self'", `connect-src 'self' ${analytics.connect}`, "object-src 'none'", "base-uri 'self'", "form-action 'none'", "frame-ancestors 'none'",
  ].join('; ')}

/assets/*
  Cache-Control: public, max-age=31536000, immutable

/media/*
  Cache-Control: public, max-age=14400
`;

// Each HTML entry is only a marker: the whole document is rendered from src/content.ts and src/facts.ts for its language.
function pages(): Plugin {
  const data = facts();
  return {
    name: 'lenhon-pages',
    generateBundle() { this.emitFile({ type: 'asset', fileName: '_headers', source: headers }); },
    transformIndexHtml: {
      order: 'pre',
      handler(html, ctx) {
        const lang = /<!--page:(en|vi)-->/.exec(html)?.[1] as 'en' | 'vi' | undefined;
        if (!lang) throw new Error(`${ctx.path} has no <!--page:en--> or <!--page:vi--> marker`);
        return renderPage(lang, data, media, packs);
      },
    },
  };
}

export default defineConfig({
  plugins: [pages()],
  build: {
    target: 'es2022', assetsInlineLimit: 0, cssMinify: true,
    rollupOptions: { input: { en: here('./index.html'), vi: here('./vi/index.html') } },
  },
});
