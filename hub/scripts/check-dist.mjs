// Gate on the built site, run by `npm run build`: both pages whole and alike, every local file there, nothing loaded from elsewhere, and a
// size a phone can take.
import { createHash } from 'node:crypto';
import { existsSync, readFileSync, readdirSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { gzipSync } from 'node:zlib';

const dist = new URL('../dist/', import.meta.url).pathname, origin = 'https://lenhon.dev', fail = [];
const need = (ok, what) => { if (!ok) fail.push(what); };
const read = path => readFileSync(join(dist, path), 'utf8');
const files = (dir = '') => readdirSync(join(dist, dir), { withFileTypes: true }).flatMap(e => (e.isDirectory() ? files(join(dir, e.name)) : [join(dir, e.name)]));
const all = files(), size = path => statSync(join(dist, path)).size;

const pages = { en: 'index.html', vi: 'vi/index.html' }, shape = {}, sections = ['vfx', 'props', 'use', 'licences', 'contact'];
for (const [lang, path] of Object.entries(pages)) {
  const html = read(path), url = lang === 'en' ? `${origin}/` : `${origin}/vi/`, where = text => `${path}: ${text}`;
  need(html.startsWith('<!doctype html>') && html.includes(`<html lang="${lang}">`) && !html.includes('<!--page:'), where('not rendered'));
  for (const tag of [`<link rel="canonical" href="${url}">`, `hreflang="en" href="${origin}/"`, `hreflang="vi" href="${origin}/vi/"`, `<meta property="og:url" content="${url}">`, '<meta property="og:image:width" content="1200">']) need(html.includes(tag), where(`head lost ${tag}`));
  const text = attr => new RegExp(`<meta name="${attr}" content="([^"]+)"`).exec(html)?.[1] ?? '';
  need(text('description').length > 60 && text('description').length < 260, where('the description is too short or too long'));
  try { JSON.parse(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/.exec(html)[1]); } catch { fail.push(where('broken structured data')); }
  need((html.match(/<h1[ >]/g) ?? []).length === 1, where('one h1'));
  const at = sections.map(id => html.indexOf(`<section id="${id}"`)); need(at.every((x, i) => x > (at[i - 1] ?? 0)), where('sections missing or out of order'));
  const ids = [...html.matchAll(/\sid="([^"]+)"/g)].map(m => m[1]); need(new Set(ids).size === ids.length, where('an id twice'));
  for (const [, id] of html.matchAll(/(?:href="#|\bfor="|aria-labelledby=")([^"]+)"/g)) need(ids.includes(id), where(`#${id} leads nowhere`));
  for (const [tag] of html.matchAll(/<img [^>]*>/g)) need(/ alt="/.test(tag) && / width="\d+" height="\d+"/.test(tag), where(`picture without alt or size: ${tag.slice(0, 80)}`));
  need(/<video [^>]*muted[^>]*playsinline[^>]*preload="none"/.test(html) && !/<video [^>]*\ssrc=/.test(html), where('the film must wait until it is on screen'));
  // the showpieces: films only, five of them, with no way to a download and said to be outside the free library
  const five = html.slice(html.indexOf('<ul>', html.indexOf('class="wrap five"')), html.indexOf('</ul>', html.indexOf('class="wrap five"')));
  need((five.match(/data-pick/g) ?? []).length === 5 && !/<a |\.vfxb/.test(five) && !/<a [^>]*\sdownload/.test(html), where('the five showpieces are films to watch, nothing else'));
  // every local file exists, and every one under /media carries the hash of its bytes
  for (const [, ref] of html.matchAll(/["\s,](\/(?:media|assets)\/[^"\s,]+|\/og\.jpg[^"\s]*)/g)) {
    const [file, v] = ref.split('?v='); if (!existsSync(join(dist, file))) { fail.push(where(`missing ${file}`)); continue; }
    if (file.startsWith('/media/')) need(v === createHash('sha256').update(readFileSync(join(dist, file))).digest('hex').slice(0, 10), where(`wrong version on ${ref}`));
  }
  for (const [, src] of html.matchAll(/<(?:script|img|link rel="stylesheet"|source|iframe)[^>]*\s(?:src|href)="(https?:[^"]+)"/g)) fail.push(where(`loads ${src}`));
  shape[lang] = { tags: (html.slice(html.indexOf('<body')).match(/<[a-z0-9]+/g) ?? []).join(' '), links: [...html.matchAll(/<a [^>]*href="(https:[^"]+)"/g)].map(m => m[1].replace('?lang=en', '')).join(' ') };
}
need(shape.en.tags === shape.vi.tags, 'the two pages differ in structure'); need(shape.en.links === shape.vi.links, 'the two pages link to different places');

// Weight
const js = all.filter(p => p.endsWith('.js')), css = all.filter(p => p.endsWith('.css')), zipped = list => list.reduce((n, p) => n + gzipSync(readFileSync(join(dist, p))).length, 0);
need(zipped(js) < 8_000, `scripts ${zipped(js)} B gzipped`); need(zipped(css) < 8_000, `styles ${zipped(css)} B gzipped`);
const limit = { '.mp4': 5_400_000, '.webp': 480_000, '.jpg': 300_000 }; for (const p of all) for (const [ext, max] of Object.entries(limit)) if (p.endsWith(ext)) need(size(p) <= max, `${p} is ${size(p)} B`);
need(size('media/five/phoenix-nirvana-1600.webp') < 90_000, 'the first picture is too heavy');
for (const p of all.filter(p => p.endsWith('-960.mp4'))) need(size(p) <= 1_600_000, `${p} is too heavy for a phone`);
const wall = all.filter(p => p.startsWith('media/wall/')); need(wall.reduce((n, p) => n + size(p), 0) < 320_000, 'the wall of effects is too heavy');
const used = Object.values(pages).map(read).join(''); for (const p of all.filter(p => p.startsWith('media/'))) need(used.includes(`/${p}`) || p.startsWith('media/showpieces/'), `${p} is not used`);   // showpieces/ goes up first, the pages move to it next

// What goes with the pages
const headers = read('_headers'); need(/Content-Security-Policy: default-src 'self'/.test(headers) && /\/media\/\*\s+Cache-Control: public, max-age=14400\s/.test(headers), '_headers lost the policy or the cache rule');
need(all.includes('404.html'), '404.html is missing: a missing file would be answered with the front page'); need(read('robots.txt').includes(`Sitemap: ${origin}/sitemap.xml`), 'robots.txt lost the sitemap'); need(read('sitemap.xml').includes(`<loc>${origin}/vi/</loc>`), 'sitemap.xml lost the Vietnamese page');
for (const short of ['/vfx', '/props', '/github', '/docs']) need(new RegExp(`^${short}\\s`, 'm').test(read('_redirects')), `_redirects lost ${short}`);

if (fail.length) { console.error(`check-dist: ${fail.length} problem(s)\n- ${fail.join('\n- ')}`); process.exit(1); }
console.log(`check-dist: ok, ${all.length} files, scripts ${zipped(js)} B and styles ${zipped(css)} B gzipped`);
