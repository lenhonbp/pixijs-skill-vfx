#!/usr/bin/env node
// Copyright (c) 2026 Le Nhon Studio — MIT
// npm run build:showcase: writes showcase/dist, a static page of films for Cloudflare Pages.
// What goes in is showcase/clips.json (id, names, grade, seconds), showcase/packs.json (directions and size of each pack), the still pictures
// (scripts/make-pictures.mjs), the page and the studio's fonts. Films, packs and sounds are not here: the page loads them from the release named in
// showcase/release.json (docs/pack-hosting.md). VFX_PACKS and VFX_LIGHT, addresses or paths of the site, stand in for it in a trial.
// Every effect also gets its own page (/ID/), so a crawler or a link preview reads its name and sees its picture.
import { createHash } from 'node:crypto';
import { cpSync, mkdirSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildSync } from 'esbuild';
import { readRelease } from './release.mjs';
import { GRADES, factsOf, gradeOf, sizeOf, waysOf } from './src/words.js';

const HERE = dirname(fileURLToPath(import.meta.url)), BRAND = resolve(HERE, '../brand');
export const SITE = 'https://vfx.lenhon.dev', REPO = 'https://github.com/lenhonbp/pixijs-skill-vfx';
/** Pages of the effects that were here before; old links and search results lead home. */
export const GONE = ['cu-kiem', 'hoa-long-pha-thien', 'loi-than-giang-the-nextgen', 'bang-phong-kiem-vu', 'kim-chung-tran-ma', 'phong-loi-than-kich', 'van-kiem-tram-ma', 'loi-than-giang-the', 'han-bang-kiem-tran', 'xich-viem-doat-menh'];
const esc = s => String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);
const text = (...path) => readFileSync(join(HERE, ...path), 'utf8');

export function readClips(file = join(HERE, 'clips.json')) {
  const clips = JSON.parse(readFileSync(file, 'utf8')), ids = new Set();
  for (const c of clips) {
    if (!/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(c.id) || ids.has(c.id)) throw Error(`clips.json: invalid or repeated id ${c.id}`); ids.add(c.id);
    if (!c.name?.en || !c.name?.vi || !GRADES.some(g => g[0] === c.grade) || !(c.seconds > 0)) throw Error(`clips.json: ${c.id} needs name.en, name.vi, a grade (${GRADES.map(g => g[0]).join(', ')}) and seconds`);
    const extra = Object.keys(c).filter(k => !['id', 'name', 'grade', 'seconds'].includes(k)); if (extra.length) throw Error(`clips.json: ${c.id} says more than a page may show: ${extra.join(', ')}`);
  }
  return clips;
}

/** What is known of every pack. The page shows its size and its directions; the rest is for making a release. */
export function readPacks(clips, file = join(HERE, 'packs.json')) {
  const packs = new Map(JSON.parse(readFileSync(file, 'utf8')).map(p => [p.id, p]));
  for (const { id } of clips) { const p = packs.get(id); if (!p || !(p.ms > 0) || !(p.travel >= 0) || !p.directions?.includes(0) || !(p.bytes > 0)) throw Error(`packs.json: ${id} needs ms, travel, directions and bytes`); const extra = Object.keys(p).filter(k => !['id', 'ms', 'travel', 'directions', 'bytes', 'fixed', 'touch'].includes(k)); if (extra.length) throw Error(`packs.json: ${id} says more than a page may show: ${extra.join(', ')}`); }
  return packs;
}

/** Cloudflare Web Analytics is put into every page of the zone, hence its two hosts. Beside it only the release is loaded from elsewhere. */
export const headers = (...from) => { const hosts = [...new Set(from.filter(p => /^https:/.test(p)).map(p => ` ${new URL(p).origin}`))].join(''); return `/*
  X-Content-Type-Options: nosniff
  Referrer-Policy: strict-origin-when-cross-origin
  Permissions-Policy: camera=(), microphone=(), geolocation=(), interest-cohort=()
  X-Frame-Options: DENY
  Content-Security-Policy: default-src 'none'; script-src 'self' https://static.cloudflareinsights.com; style-src 'self'; img-src 'self'; media-src 'self'${hosts}; font-src 'self'; connect-src 'self' https://cloudflareinsights.com${hosts}; base-uri 'self'; form-action 'none'; frame-ancestors 'none'

/assets/*
  Cache-Control: public, max-age=31536000, immutable
`; };

/** The studio's gold mark, as on lenhon.dev, and this site's name beside it: in the header, the footer and the pictures of shared links. */
export const logo = () => `${text('public/favicon-ln.svg').trim().replace(' xmlns="http://www.w3.org/2000/svg"', '').replace('<svg', '<svg width="22" height="22" aria-hidden="true"')}<span>VFX <b>Store</b></span>`;
const HOME = `<a class="mark" href="/">${logo()}</a>`;
const HEADER = `<header class="top">${HOME}<nav aria-label="Site"><a href="/licence/">Licence</a><a href="${REPO}">GitHub</a></nav></header>`;
const FOOTER = `<footer class="end"><div>${HOME}<p>© 2026 Le Nhon Studio</p></div><nav aria-label="Footer"><a href="/licence/">Licence</a><a href="${REPO}">GitHub</a><a href="mailto:contact@lenhon.dev">Contact</a><a href="https://lenhon.dev/">lenhon.dev</a></nav></footer>`;

/** The licence as a page: the words of PACK-LICENSE.txt and no others, the English part and then the Vietnamese one. */
export function licencePage(source) {
  const part = (lines, lang) => {
    let html = '', list = 0; const close = () => { if (list) html += '</ol>'; list = 0; };
    for (const line of lines) {
      const item = /^(\d+)\. (.*)$/.exec(line);
      if (item) { if (!list) html += `<ol start="${item[1]}">`; else html += '</li>'; list = 1; html += `<li>${esc(item[2])}`; continue; }
      if (/^ {3}/.test(line) && list) { html += `<br>${esc(line.trim())}`; continue; }
      if (!line.trim()) { if (list) { html += '</li>'; close(); } continue; }
      if (!html) html += `<h1>${esc(line)}</h1>`; else html += line.length < 32 && !/[.:]$/.test(line) ? `<h2>${esc(line)}</h2>` : `<p>${esc(line)}</p>`;
    }
    if (list) { html += '</li>'; close(); } return `<article lang="${lang}">${html}</article>`;
  };
  const [en, vi] = source.trim().split(/\n-{20,}\n/); return part(en.split('\n'), 'en') + part(vi.trim().split('\n'), 'vi');
}

const once = (html, from, to) => { if (html.split(from).length !== 2) throw Error(`index.html must hold ${from} exactly once`); return html.replace(from, () => to); };
const meta = (html, key, value) => { const to = html.replace(new RegExp(`(<meta (?:name|property)="${key}" content=")[^"]*`), (_, a) => a + esc(value)); if (to === html && !html.includes(esc(value))) throw Error(`index.html has no ${key}`); return to; };

export function buildSite(out = join(HERE, 'dist'), clips = readClips(), { packs = process.env.VFX_PACKS || readRelease().base, light = process.env.VFX_LIGHT || readRelease().light } = {}) {
  packs = packs.replace(/\/$/, ''); light = light?.replace(/\/$/, ''); rmSync(out, { recursive: true, force: true }); mkdirSync(join(out, 'assets'), { recursive: true });
  const put = (name, bytes) => { const [, stem, ext] = /^(.*)(\.\w+)$/.exec(name), path = `assets/${stem}.${createHash('sha256').update(bytes).digest('hex').slice(0, 10)}${ext}`; writeFileSync(join(out, path), bytes); return path; };
  const code = file => buildSync({ entryPoints: [join(HERE, 'src', file)], bundle: true, minify: true, format: 'esm', target: 'safari15', write: false, legalComments: 'none' }).outputFiles[0].contents;
  const picture = name => `/${put(name, readFileSync(join(HERE, 'pictures', name)))}`;

  let fonts = readFileSync(join(BRAND, 'fonts.css'), 'utf8').match(/@font-face \{[^}]*Inter Variable[^}]*\}/g).join('\n'); // the page has no code to show, so no typewriter letters but the wordmark's
  for (const [, f] of [...fonts.matchAll(/\.\/fonts\/([\w-]+\.woff2)/g)]) { const path = put(f, readFileSync(join(BRAND, 'fonts', f))); fonts = fonts.replaceAll(`./fonts/${f}`, `/${path}`); }
  const mark = put('wordmark.woff2', readFileSync(join(HERE, 'src/wordmark.woff2'))); // JetBrains Mono (OFL 1.1), only the letters of the name
  const style = put('style.css', buildSync({ stdin: { contents: `${fonts}\n@font-face { font-family: Wordmark; font-weight: 600; font-display: block; src: url(/${mark}) format('woff2'); }\n${text('src/style.css')}`, loader: 'css' }, minify: true, target: 'safari15', write: false, legalComments: 'none' }).outputFiles[0].contents), script = put('app.js', code('app.js')), download = put('download.js', code('download.js')), plainStyle = put('plain.css', Buffer.from('.tap,.line,.tools,#play,#take{display:none}')); // without script the browser's own player stands in

  const known = readPacks(clips);
  const shown = clips.map(c => ({ id: c.id, en: c.name.en, vi: c.name.vi, grade: c.grade, seconds: c.seconds, bytes: known.get(c.id).bytes, turns: known.get(c.id).directions, large: picture(`${c.id}.webp`), small: picture(`${c.id}-960.webp`) }));
  const film = c => `${packs}/${c.id}/${c.id}.mp4`, share = Object.fromEntries(clips.map(c => [c.id, picture(`${c.id}.jpg`)]));
  const still = c => `<img id="still" src="${c.large}" srcset="${c.small} 960w, ${c.large} 1440w" sizes="(max-width: 899px) 100vw, 62vw" alt="${esc(c.en)}" width="1440" height="1080" fetchpriority="high">`;
  const tile = c => `<li><a href="/${c.id}/" data-id="${c.id}"><span><img src="${picture(`${c.id}-tile.webp`)}" alt="" width="480" height="480" loading="lazy" decoding="async"></span>${esc(c.en)}</a></li>`;
  const fill = (html, words) => { for (const [from, to] of Object.entries(words)) html = once(html, from, to); return html; }, frame = { '%STYLE%': style, '%HEADER%': HEADER, '%FOOTER%': FOOTER };

  const [lead] = shown, bare = fill(text('index.html').replaceAll('%COUNT%', String(clips.length)), { ...frame, '%SCRIPT%': script, '%CODE%': download, '%PLAIN%': plainStyle, '%TILES%': shown.map(tile).join('\n'), '%CLIPS%': JSON.stringify({ films: packs, ...(light ? { light } : {}), clips: shown }).replace(/</g, '\\u003c') });
  const page = c => fill(bare, { '%STILL%': `${still(c)}<noscript><video src="${film(c)}" poster="${c.large}" controls playsinline></video></noscript>`, '%NAME%': esc(c.en), '%VI%': esc(c.vi), '%FACTS%': factsOf(c), '%WAYS%': waysOf(c), '%SIZE%': sizeOf(c) });
  writeFileSync(join(out, 'index.html'), page(lead));
  for (const c of shown) {
    const title = `${c.en} • VFX Store`, grade = gradeOf(c.grade).toLowerCase(), words = `${c.en} (${c.vi}), ${/^[aeiou]/.test(grade) ? 'an' : 'a'} ${grade} wuxia skill effect for 2.5D games. ${c.seconds.toFixed(1)} s at 60 frames a second, with sound. Free to use with credit.`, url = `${SITE}/${c.id}/`;
    let own = page(c).replace(/<title>[^<]*/, () => `<title>${esc(title)}`).replace(/(<link rel="canonical" href=")[^"]*/, (_, a) => a + url);
    for (const [key, value] of [['description', words], ['og:title', title], ['og:description', words], ['og:url', url], ['og:image', SITE + share[c.id]], ['og:image:alt', c.en]]) own = meta(own, key, value);
    own = once(own, '<meta name="twitter:card"', `<meta property="og:video" content="${/^https:/.test(packs) ? '' : SITE}${film(c)}">\n<meta property="og:video:type" content="video/mp4">\n<meta property="og:video:width" content="1440">\n<meta property="og:video:height" content="1080">\n<meta name="twitter:card"`);
    // Here the effect is what the page is about; at home it is the collection.
    own = own.replace(/<h2 id="now">(.*?)<\/h2>/, '<h1 id="now">$1</h1>').replace(/<h1 id="title">(.*?)<\/h1>/, '<h2 id="title">$1</h2>');
    mkdirSync(join(out, c.id)); writeFileSync(join(out, c.id, 'index.html'), own);
  }
  cpSync(join(HERE, 'public'), out, { recursive: true });

  const licence = text('PACK-LICENSE.txt'), plain = (title, body, more = '') => fill(`<!doctype html>\n<html lang="en">\n<head>\n<meta charset="UTF-8">\n<meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover">\n<meta name="theme-color" content="#0c0f13">\n<title>${title}</title>\n${more}<link rel="icon" href="/favicon-ln.svg" type="image/svg+xml">\n<link rel="icon" href="/favicon-ln-32.png" sizes="32x32" type="image/png">\n<link rel="stylesheet" href="/%STYLE%">\n</head>\n<body>\n%HEADER%\n<main class="text">${body}</main>\n%FOOTER%\n</body>\n</html>\n`, frame);
  mkdirSync(join(out, 'licence')); writeFileSync(join(out, 'licence.txt'), licence);
  writeFileSync(join(out, 'licence/index.html'), plain('Pack licence • VFX Store', licencePage(licence), `<meta name="description" content="The licence of the effect packs of Le Nhon Studio: free to use, commercial work included, with credit.">\n<link rel="canonical" href="${SITE}/licence/">\n`));
  writeFileSync(join(out, '404.html'), plain('Page not found • VFX Store', '<h1>There is no page here</h1><p>The effect may have been taken out, or the address has a typing error.</p><a class="btn gold" href="/">See all effects</a>', '<meta name="robots" content="noindex">\n'));
  writeFileSync(join(out, '_headers'), headers(packs, light ?? '')); writeFileSync(join(out, '_redirects'), `${GONE.map(id => `/${id}/* / 302\n`).join('')}/license/* /licence/ 301\n`);
  writeFileSync(join(out, 'robots.txt'), `User-agent: *\nAllow: /\n\nSitemap: ${SITE}/sitemap.xml\n`);
  writeFileSync(join(out, 'sitemap.xml'), `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${['', ...clips.map(c => `${c.id}/`), 'licence/'].map(p => `  <url><loc>${SITE}/${p}</loc></url>\n`).join('')}</urlset>\n`);
  return shown.map(c => ({ ...c, film: film(c), share: share[c.id] }));
}
if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) console.log(`${buildSite().length} effects in showcase/dist`);
