// Post-build gate: the two profile pages (English at /, Vietnamese at /vi/) must be complete, self-contained, honest about their
// numbers and identical in structure before they reach Cloudflare Pages. Run by `npm run build`.
import { createHash } from 'node:crypto';
import { existsSync, readFileSync, readdirSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { gzipSync } from 'node:zlib';

const dist = new URL('../dist/', import.meta.url).pathname;
const fail = [];
const read = p => readFileSync(join(dist, p), 'utf8');
const pages = { en: read('index.html'), vi: read('vi/index.html') };
const origin = 'https://lenhon.dev';
const sections = ['studio', 'work', 'pipeline', 'standards', 'infrastructure', 'roadmap', 'about', 'contact'];
/** The markup of one section, from its opening tag to the next section. */
const section = (html, id) => { const from = html.indexOf(`<section id="${id}"`); const to = html.indexOf('<section id=', from + 1); return from < 0 ? '' : html.slice(from, to < 0 ? undefined : to); };
/** The words a visitor reads: no scripts, styles, tags or entities. */
const visible = html => html.replace(/<script[\s\S]*?<\/script>|<style[\s\S]*?<\/style>/g, ' ').replace(/<[^>]+>/g, ' ').replace(/&[#\w]+;/g, ' ');
const attr = (html, name, key = 'property') => html.match(new RegExp(`<meta ${key}="${name}" content="([^"]*)"`))?.[1];

const versioned = new Set();
function checkMedia(url) {
  if (versioned.has(url)) return;
  versioned.add(url);
  const m = url.match(/^(\/media\/[^?]+|\/og\.jpg)\?v=([0-9a-f]{10})$/);
  if (!m) { fail.push(`unversioned media reference ${url}`); return; }
  if (!existsSync(join(dist, m[1]))) { fail.push(`missing ${m[1]}`); return; }
  if (createHash('sha256').update(readFileSync(join(dist, m[1]))).digest('hex').slice(0, 10) !== m[2]) fail.push(`stale version on ${url}`);
}

const shape = {};
for (const [lang, html] of Object.entries(pages)) {
  const where = lang === 'en' ? 'index.html' : 'vi/index.html';
  const self = lang === 'en' ? `${origin}/` : `${origin}/vi/`;
  if (/<!--profile:|\{\{\w+\}\}/.test(html)) fail.push(`${where}: unrendered template`);
  if (!html.startsWith('<!doctype html>') || !html.includes(`<html lang="${lang}">`)) fail.push(`${where}: wrong doctype or lang`);

  // Head: canonical, both languages, a complete link preview, structured data that names the person and the contact address.
  if (!html.includes(`<link rel="canonical" href="${self}">`)) fail.push(`${where}: canonical is not ${self}`);
  for (const [l, u] of [['en', `${origin}/`], ['vi', `${origin}/vi/`], ['x-default', `${origin}/`]]) {
    if (!html.includes(`<link rel="alternate" hreflang="${l}" href="${u}">`)) fail.push(`${where}: no hreflang ${l}`);
  }
  for (const p of ['og:type', 'og:url', 'og:title', 'og:description', 'og:image', 'og:image:width', 'og:image:height', 'og:image:alt', 'og:locale']) {
    if (!attr(html, p)) fail.push(`${where}: no ${p}`);
  }
  for (const p of ['twitter:card', 'twitter:title', 'twitter:description', 'twitter:image', 'twitter:image:alt']) {
    if (!attr(html, p, 'name')) fail.push(`${where}: no ${p}`);
  }
  if (attr(html, 'og:url') !== self) fail.push(`${where}: og:url is not ${self}`);
  const og = attr(html, 'og:image') ?? '';
  if (!og.startsWith(`${origin}/og.jpg?v=`)) fail.push(`${where}: og:image must be the versioned ${origin}/og.jpg`);
  else checkMedia(og.slice(origin.length));
  const description = html.match(/<meta name="description" content="([^"]+)"/)?.[1] ?? '';
  if (description.length < 80 || description.length > 260) fail.push(`${where}: meta description is ${description.length} characters`);
  const ld = html.match(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/g) ?? [];
  if (ld.length !== 1) fail.push(`${where}: expected one JSON-LD block`);
  else {
    const graph = JSON.parse(ld[0].replace(/^<script[^>]*>|<\/script>$/g, ''))['@graph'] ?? [];
    const person = graph.find(n => n['@type'] === 'Person');
    if (!person?.name || !/^mailto:[^@\s]+@[^@\s]+$/.test(person.email ?? '') || !person.sameAs?.length) fail.push(`${where}: JSON-LD Person needs a name, an email and sameAs`);
    const studio = graph.find(n => n['@type'] === 'Organization');
    if (!studio?.name || person?.worksFor?.['@id'] !== studio['@id']) fail.push(`${where}: JSON-LD Person must work for the studio Organization`);
    if (!graph.some(n => n['@type'] === 'ProfilePage' && n.url === self)) fail.push(`${where}: JSON-LD ProfilePage must name ${self}`);
  }

  // One story, in one order, on both pages.
  const at = ['id="hero-title"', ...sections.map(id => `<section id="${id}"`)].map(k => html.indexOf(k));
  if (at.some(i => i < 0)) fail.push(`${where}: a section is missing`);
  else if (at.some((i, n) => n && i < at[n - 1])) fail.push(`${where}: sections are out of order`);
  for (const id of sections) if (html.split(`id="${id}"`).length !== 2) fail.push(`${where}: #${id} must appear once`);
  if (html.split('<h1').length !== 2) fail.push(`${where}: one h1`);
  if (!html.includes('href="#main"') || html.split('<main').length !== 2) fail.push(`${where}: skip link or main landmark missing`);

  // Contact: the address is a mailto link in the hero and the contact card, and a Copy button carries it.
  const email = html.match(/href="mailto:([^"]+)"/)?.[1];
  if (!email || !html.includes(`data-copy="${email}"`) || html.split(`href="mailto:${email}"`).length < 3) fail.push(`${where}: contact address missing from the hero, the contact card or the Copy button`);

  // Honesty rules: every measurement shows its method and source, private repositories are named but never linked,
  // and lab and device results carry different labels.
  const measures = html.match(/<article class="card measure"[\s\S]*?<\/article>/g) ?? [];
  if (measures.length < 2) fail.push(`${where}: Standards lost a measurement`);
  for (const m of measures) {
    const spec = m.match(/<dl class="spec">([\s\S]*?)<\/dl>/)?.[1] ?? '';
    if ((spec.match(/<dt>/g) ?? []).length < 4 || visible(spec).replace(/\s+/g, ' ').length < 120 || !/class="measure-source"/.test(m)) fail.push(`${where}: a measurement without its method or source`);
  }
  const work = section(html, 'work');
  if (!work.includes('class="badge badge-dev"') || !work.includes('<div class="target">')) fail.push(`${where}: the VFX project must carry its development status and its zero-GC target`);
  const repos = work.match(/<ul class="repos">[\s\S]*?<\/ul>/)?.[0] ?? '';
  const privateRepos = repos.match(/<div class="card repo repo-private"[\s\S]*?<\/li>/g) ?? [];
  if (privateRepos.length !== 2 || privateRepos.some(r => !r.includes('class="badge badge-private"') || r.includes('<a '))) fail.push(`${where}: the two private repositories must be labelled private and never linked`);
  if (/href="[^"]*(?:iso-prop-tile-baker|pixijs-vfx-factory|isobaker\.pages\.dev)/.test(html)) fail.push(`${where}: links a private repository or its sandbox host`);
  const stages = section(html, 'pipeline').match(/<li class="card stage"[\s\S]*?<\/ul>\s*<\/div>\s*<\/li>/g) ?? [];
  if (stages.length !== 5 || stages.some(g => (g.match(/<ul class="stage-checks">([\s\S]*?)<\/ul>/)?.[1].match(/<li>/g) ?? []).length < 2)) fail.push(`${where}: the pipeline must show five gates, each with the checks that enforce it`);
  const standardsHtml = section(html, 'standards');
  const cards = standardsHtml.match(/<article class="card standard"[\s\S]*?<\/article>/g) ?? [];
  if (cards.length !== 3 || !cards.some(c => /class="badge badge-(?:dev|device)"/.test(c)) || !cards.some(c => c.includes('class="badge badge-lab"'))) fail.push(`${where}: Standards must keep the device result apart from the lab measurements`);
  if (!/<div class="callout">/.test(standardsHtml)) fail.push(`${where}: Standards must say what is not measured yet`);
  if (!/headless Chromium [\d.]+|Chromium [\d.]+ headless/.test(visible(html))) fail.push(`${where}: the allocation figure must name the browser it was measured in`);
  if (!/T4|L4|A100/.test(section(html, 'infrastructure'))) fail.push(`${where}: Infrastructure must say which GPUs the bake would use`);
  if (!html.includes('Isobaker Asset License v1.0') || !/>MIT</.test(html)) fail.push(`${where}: the project licences must be named`);
  const text = visible(html);
  if (text.includes(';')) fail.push(`${where}: a semicolon in the copy: …${text.slice(Math.max(0, text.indexOf(';') - 60), text.indexOf(';') + 10).replace(/\s+/g, ' ')}…`);

  // Every same-origin reference exists, and /media is always versioned by content.
  for (const m of html.matchAll(/\s(?:src|href|srcset|poster)="(\/[^"#?]*)(\?[^"#]*)?"/g)) {
    const path = m[1].endsWith('/') ? join(m[1], 'index.html') : m[1];
    if (!existsSync(join(dist, path))) fail.push(`${where}: missing ${m[1]}`);
    if (m[1].startsWith('/media/')) checkMedia(m[1] + (m[2] ?? ''));
  }
  for (const m of html.matchAll(/<(script|link)\b[^>]*\b(?:src|href)="(https?:[^"]+)"/g)) {
    if (m[1] === 'script' || /stylesheet|preload|modulepreload|icon/.test(m[0])) fail.push(`${where}: external ${m[1]} ${m[2]}`);
  }

  // What the two pages must share: outbound links, figures and the number of roadmap items.
  const links = [...html.matchAll(/<a [^>]*href="(https?:[^"]+)"/g)].map(m => m[1].replace(/\?lang=en$/, ''));
  // Figures are the values in the hero stats and the project fact rows (the spec sheets are prose, worded per language).
  const figureLists = (html.match(/<ul class="(?:stats|facts)[^"]*">[\s\S]*?<\/ul>/g) ?? []).join('');
  const figures = [...figureLists.matchAll(/<span class="fig">([^<]+)<\/span>/g)].map(m => m[1].replace(/(\d)[.,](?=\d{3}\b)/g, '$1').replace(',', '.'));
  shape[lang] = {
    links: [...new Set(links)].sort().join(' '), figures: figures.join(' | '),
    roadmap: (html.match(/<ol class="roadmap[\s\S]*?<\/ol>/)?.[0].match(/<li>/g) ?? []).length,
  };
}
if (shape.en.links !== shape.vi.links) fail.push(`the pages link to different places:\n  en ${shape.en.links}\n  vi ${shape.vi.links}`);
if (shape.en.figures !== shape.vi.figures) fail.push(`the pages state different figures:\n  en ${shape.en.figures}\n  vi ${shape.vi.figures}`);
if (shape.en.roadmap !== shape.vi.roadmap || shape.en.roadmap < 3) fail.push('the roadmaps differ or are too short');

// Link preview image: a 1200 × 630 JPEG.
const og = readFileSync(join(dist, 'og.jpg'));
let sof = -1;
for (let i = 2; i < og.length - 9; i++) if (og[i] === 0xff && (og[i + 1] === 0xc0 || og[i + 1] === 0xc2)) { sof = i; break; }
if (og[0] !== 0xff || og[1] !== 0xd8 || sof < 0 || og.readUInt16BE(sof + 5) !== 630 || og.readUInt16BE(sof + 7) !== 1200) fail.push('og.jpg must be a 1200 × 630 JPEG');
if (og.length > 300_000) fail.push(`og.jpg is ${og.length} B (budget 300 kB)`);

// The VFX clip: loaded only on screen, but each file still has a ceiling, and the poster must stay light (it is the first paint).
for (const [name, max] of [['vfx-van-kiem-tram-ma.mp4', 400_000], ['vfx-van-kiem-tram-ma.webm', 400_000], ['vfx-van-kiem-tram-ma.webp', 40_000]]) {
  const file = join(dist, 'media', name);
  if (!existsSync(file)) fail.push(`media/${name} is missing`);
  else if (readFileSync(file).length > max) fail.push(`media/${name} is ${readFileSync(file).length} B (budget ${max} B)`);
}
for (const [lang, html] of Object.entries(pages)) {
  const card = html.slice(html.indexOf('<figure class="project-clip">'), html.indexOf('</figure>', html.indexOf('<figure class="project-clip">')));
  if (!/<video data-clip muted loop playsinline preload="none"/.test(card)) fail.push(`${lang}: the VFX clip must be muted, looping, inline and not preloaded`);
  if (!/<a class="badge badge-free clip-badge" href="#standards">/.test(card)) fail.push(`${lang}: the clip badge must link to its evidence in Standards`);
  if (/view-link\.cx/.test(html)) fail.push(`${lang}: a link-shortener address is on the page`);
}

// Cloudflare headers: the CSP allows this site plus the Cloudflare Web Analytics beacon the zone injects, and no other origin.
// A year of cache only for hashed paths. Sitemap and robots name both pages.
const headers = existsSync(join(dist, '_headers')) ? read('_headers') : '';
const csp = /Content-Security-Policy: (.+)/.exec(headers)?.[1] ?? '';
const directive = name => (new RegExp(`(?:^|; )${name} ([^;]+)`).exec(csp)?.[1] ?? '').trim();
const expect = { 'default-src': "'self'", 'script-src': "'self' https://static.cloudflareinsights.com", 'connect-src': "'self' https://cloudflareinsights.com", 'frame-ancestors': "'none'", 'object-src': "'none'" };
for (const [k, v] of Object.entries(expect)) if (directive(k) !== v) fail.push(`_headers: CSP ${k} is "${directive(k)}", expected "${v}"`);
const origins = csp.match(/https?:\/\/[^\s;]+/g) ?? [];
if (origins.some(o => !Object.values(expect).join(' ').includes(o))) fail.push(`_headers: CSP names an outside origin other than the analytics beacon: ${origins.join(', ')}`);
for (const p of ['/assets/*', '/media/*']) if (!headers.includes(`${p}\n  Cache-Control: public, max-age=31536000, immutable`)) fail.push(`_headers: no immutable cache for ${p}`);
const sitemap = existsSync(join(dist, 'sitemap.xml')) ? read('sitemap.xml') : '';
for (const u of [`${origin}/`, `${origin}/vi/`]) if (!sitemap.includes(`<loc>${u}</loc>`)) fail.push(`sitemap.xml lacks ${u}`);
if (!read('robots.txt').includes(`Sitemap: ${origin}/sitemap.xml`)) fail.push('robots.txt does not name the sitemap');

// The page opens straight on the hero: no intro animation, no replay control, no leftover assets from it.
for (const [lang, html] of Object.entries(pages)) {
  if (/data-replay-intro|#hello|logo-ink/.test(html)) fail.push(`${lang}: a trace of the retired intro`);
}
for (const name of ['logo-ink-v2.webp', 'logo-ink-v2-mobile.webp']) if (existsSync(join(dist, name))) fail.push(`${name} is no longer used`);

// Budget: the page is HTML and CSS. Its one script adds the menu, Copy and the card spotlight.
const assets = readdirSync(join(dist, 'assets'));
const size = f => statSync(join(dist, 'assets', f)).size;
const entry = pages.en.match(/<script type="module"[^>]*src="\/assets\/([^"]+\.js)"/)?.[1];
if (entry !== pages.vi.match(/<script type="module"[^>]*src="\/assets\/([^"]+\.js)"/)?.[1]) fail.push('the two pages load different scripts');
const css = assets.filter(f => f.endsWith('.css')).reduce((n, f) => n + size(f), 0);
if (!entry || size(entry) > 4_000) fail.push(`entry script ${entry ?? '(none)'} is ${entry ? size(entry) : 0} B (budget 4 kB)`);
// What travels is the gzipped file. On 8 Dec 2026, with the studio, pipeline, standards and infrastructure sections, 60.4 kB raw and
// 10.2 kB gzipped: mostly the expanded component classes, about 200 B for each colour-mix fallback, and six @font-face rules
// (src/fonts.css: Latin, Latin Extended and Vietnamese only). The raw ceiling went from 60 to 64 kB with those sections, the gzip one stays.
const cssGzip = assets.filter(f => f.endsWith('.css')).reduce((n, f) => n + gzipSync(readFileSync(join(dist, 'assets', f))).length, 0);
if (css > 64_000 || cssGzip > 11_000) fail.push(`CSS is ${css} B, ${cssGzip} B gzipped (budget 64 kB, 11 kB gzipped)`);
for (const f of assets.filter(f => /cyrillic|greek/.test(f))) fail.push(`${f}: a font subset neither page uses`);
for (const f of assets.filter(f => f.endsWith('.js'))) if (f !== entry) fail.push(`unexpected script chunk ${f}`);

if (fail.length) {
  console.error('Hub dist check failed:\n- ' + fail.join('\n- '));
  process.exit(1);
}
console.log(`Hub dist OK: / and /vi/ share ${shape.en.links.split(' ').length} outbound links and ${shape.en.figures.split(' | ').length} figures, entry JS ${size(entry)} B, CSS ${css} B (${cssGzip} B gzipped), HTML ${Buffer.byteLength(pages.en)} + ${Buffer.byteLength(pages.vi)} B`);
