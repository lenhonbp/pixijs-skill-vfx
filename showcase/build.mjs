#!/usr/bin/env node
// Copyright (c) 2026 Le Nhon Studio — MIT
// npm run build:showcase: writes showcase/dist, a static page of clips for Cloudflare Pages. It needs nothing but Node.
// What goes in is showcase/clips.json (id, names, grade, seconds) with one ID.mp4 and one ID.webp each, the page, and the brand files.
// Every effect also gets its own page (/ID/), so a crawler or a link preview reads its name and sees its poster.
import { createHash } from 'node:crypto';
import { cpSync, mkdirSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { footer } from '../brand/chrome.mjs';

const HERE = dirname(fileURLToPath(import.meta.url)), BRAND = resolve(HERE, '../brand');
export const SITE = 'https://vfx.lenhon.dev';
/** Pages of the effects that were here before the clips; old links and search results lead home. */
export const GONE = ['cu-kiem', 'hoa-long-pha-thien', 'loi-than-giang-the-nextgen', 'bang-phong-kiem-vu', 'kim-chung-tran-ma', 'phong-loi-than-kich', 'van-kiem-tram-ma', 'loi-than-giang-the', 'han-bang-kiem-tran', 'xich-viem-doat-menh'];
const GRADES = { light: 'Normal', heavy: 'Heavy', ultimate: 'Ultimate', combo: 'Combo' };
const esc = s => String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);

export function readClips(file = join(HERE, 'clips.json')) {
  const clips = JSON.parse(readFileSync(file, 'utf8')), ids = new Set();
  for (const c of clips) {
    if (!/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(c.id) || ids.has(c.id)) throw Error(`clips.json: invalid or repeated id ${c.id}`); ids.add(c.id);
    if (!c.name?.en || !c.name?.vi || !GRADES[c.grade] || !(c.seconds > 0)) throw Error(`clips.json: ${c.id} needs name.en, name.vi, a grade (${Object.keys(GRADES).join(', ')}) and seconds`);
    const extra = Object.keys(c).filter(k => !['id', 'name', 'grade', 'seconds'].includes(k)); if (extra.length) throw Error(`clips.json: ${c.id} says more than a page may show: ${extra.join(', ')}`);
  }
  return clips;
}

/** Cloudflare Web Analytics is put into every page of the zone, hence its two hosts. Nothing else is loaded from elsewhere. */
export const HEADERS = `/*
  X-Content-Type-Options: nosniff
  Referrer-Policy: strict-origin-when-cross-origin
  Permissions-Policy: camera=(), microphone=(), geolocation=(), interest-cohort=()
  X-Frame-Options: DENY
  Content-Security-Policy: default-src 'none'; script-src 'self' https://static.cloudflareinsights.com; style-src 'self'; img-src 'self'; media-src 'self'; font-src 'self'; connect-src 'self' https://cloudflareinsights.com; base-uri 'self'; form-action 'none'; frame-ancestors 'none'

/assets/*
  Cache-Control: public, max-age=31536000, immutable
`;

const once = (html, from, to) => { if (html.split(from).length !== 2) throw Error(`index.html must hold ${from} exactly once`); return html.replace(from, () => to); };
const meta = (html, key, value) => html.replace(new RegExp(`(<meta (?:name|property)="${key}" content=")[^"]*`), (_, a) => a + esc(value));

export function buildSite(out = join(HERE, 'dist'), clips = readClips()) {
  rmSync(out, { recursive: true, force: true }); mkdirSync(join(out, 'assets'), { recursive: true });
  const put = (name, bytes) => { const [, stem, ext] = /^(.*)(\.\w+)$/.exec(name), path = `assets/${stem}.${createHash('sha256').update(bytes).digest('hex').slice(0, 10)}${ext}`; writeFileSync(join(out, path), bytes); return path; };
  let fonts = readFileSync(join(BRAND, 'fonts.css'), 'utf8'); for (const f of readdirSync(join(BRAND, 'fonts')).filter(f => f.endsWith('.woff2'))) fonts = fonts.replaceAll(`./fonts/${f}`, `/${put(f, readFileSync(join(BRAND, 'fonts', f)))}`);
  const style = put('style.css', Buffer.from([fonts, readFileSync(join(BRAND, 'tokens.css'), 'utf8'), readFileSync(join(HERE, 'src/style.css'), 'utf8')].join('\n').replace(/\/\*[\s\S]*?\*\//g, ''))), script = put('app.js', readFileSync(join(HERE, 'src/app.js')));
  const shown = clips.map(c => ({ id: c.id, en: c.name.en, vi: c.name.vi, grade: c.grade, seconds: c.seconds, film: `/${put(`${c.id}.mp4`, readFileSync(join(HERE, 'clips', `${c.id}.mp4`)))}`, poster: `/${put(`${c.id}.webp`, readFileSync(join(HERE, 'clips', `${c.id}.webp`)))}` }));
  const card = c => `<li><a class="card" href="/${c.id}/" data-id="${c.id}"><span><img src="${c.poster}" alt="" width="960" height="720" loading="lazy" decoding="async"></span><b>${esc(c.en)}</b><small lang="vi">${esc(c.vi)}</small></a></li>`;
  let home = readFileSync(join(HERE, 'index.html'), 'utf8').replaceAll('%COUNT%', String(clips.length));
  for (const [from, to] of [['%STYLE%', style], ['%SCRIPT%', script], ['%CARDS%', shown.map(card).join('\n')], ['%CLIPS%', JSON.stringify(shown).replace(/</g, '\\u003c')],
    ['%FOOTER%', footer({ brand: 'VFX', brandAccent: 'Store', copyright: '© 2026 Le Nhon Studio', links: [['GitHub', 'https://github.com/lenhonbp/pixijs-skill-vfx'], ['Get in touch', 'mailto:contact@lenhon.dev']], note: 'Clips, posters and character artwork © 2026 Le Nhon Studio.' })]]) home = once(home, from, to);
  writeFileSync(join(out, 'index.html'), home);
  for (const c of shown) {
    const title = `${c.en} • VFX Store`, text = `${c.en} (${c.vi}), ${/^[aeiou]/i.test(GRADES[c.grade]) ? 'an' : 'a'} ${GRADES[c.grade].toLowerCase()} wuxia skill effect for 2.5D games. ${c.seconds.toFixed(1)} s at 60 frames a second, with sound.`, url = `${SITE}/${c.id}/`;
    let page = home.replace(/<title>[^<]*/, () => `<title>${esc(title)}`).replace(/(<link rel="canonical" href=")[^"]*/, (_, a) => a + url);
    for (const [key, value] of [['description', text], ['og:title', title], ['og:description', text], ['og:url', url], ['og:image', SITE + c.poster], ['og:image:width', 960], ['og:image:height', 720], ['og:image:alt', c.en]]) page = meta(page, key, value);
    page = once(page, '<meta name="twitter:card"', `<meta property="og:video" content="${SITE}${c.film}">\n<meta property="og:video:type" content="video/mp4">\n<meta name="twitter:card"`);
    page = once(page, '<video id="film"', `<noscript><video src="${c.film}" poster="${c.poster}" controls playsinline></video></noscript><video id="film"`);
    mkdirSync(join(out, c.id)); writeFileSync(join(out, c.id, 'index.html'), page);
  }
  cpSync(join(HERE, 'public'), out, { recursive: true });
  writeFileSync(join(out, '_headers'), HEADERS); writeFileSync(join(out, '_redirects'), GONE.map(id => `/${id}/* / 302\n`).join(''));
  writeFileSync(join(out, 'robots.txt'), `User-agent: *\nAllow: /\n\nSitemap: ${SITE}/sitemap.xml\n`);
  writeFileSync(join(out, 'sitemap.xml'), `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${['', ...clips.map(c => `${c.id}/`)].map(p => `  <url><loc>${SITE}/${p}</loc></url>\n`).join('')}</urlset>\n`);
  writeFileSync(join(out, '404.html'), `<!doctype html>\n<html lang="en"><head><meta charset="UTF-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="robots" content="noindex"><title>Page not found • VFX Store</title></head>\n<body><h1>Page not found</h1><p><a href="${SITE}/">Browse the VFX Store effects</a></p></body></html>\n`);
  return shown;
}
if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) console.log(`${buildSite().length} clips in showcase/dist`);
