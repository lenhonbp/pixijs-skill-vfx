// Post-build gate: the static page must be complete, self-contained and consistent before it reaches Pages.
import { createHash } from 'node:crypto';
import { existsSync, readFileSync, readdirSync, statSync } from 'node:fs';
import { join } from 'node:path';

const dist = new URL('../dist/', import.meta.url).pathname;
const html = readFileSync(join(dist, 'index.html'), 'utf8');
const fail = [];

if (/\{\{\w+\}\}|<!--hub:|<!--gumroad:/.test(html)) fail.push('unfilled template token in index.html');

// Every same-origin reference (src, href, lazy data-src / data-spin) must exist in dist.
const refs = new Set([...html.matchAll(/\s(?:src|href|data-src|data-spin)="(\/[^"#?]*)(?:\?[^"#]*)?"/g)].map(m => m[1]));
for (const ref of refs) {
  if (!existsSync(join(dist, ref === '/' ? 'index.html' : ref))) fail.push(`missing ${ref}`);
}

// Media is served immutable for a year, so every /media reference (markup and preview data) must carry ?v=<hash>
// and the hash must match the file that actually ships; otherwise a changed poster could be served stale.
const versioned = new Set();
const checkVersion = (url) => {
  if (versioned.has(url)) return;
  versioned.add(url);
  const m = url.match(/^(\/media\/[^?]+)\?v=([0-9a-f]{10})$/);
  if (!m) { fail.push(`unversioned media reference ${url}`); return; }
  const file = join(dist, m[1]);
  if (!existsSync(file)) { fail.push(`missing ${m[1]}`); return; }
  if (createHash('sha256').update(readFileSync(file)).digest('hex').slice(0, 10) !== m[2]) fail.push(`stale version on ${url}`);
};
for (const m of html.matchAll(/\s(?:src|href|data-src|data-spin)="(\/media\/[^"#]*)"/g)) checkVersion(m[1]);

// Phố Cổ links and artwork come from the verified upstream catalogue, not the retired starter card.
const feature = JSON.parse(readFileSync(new URL('../src/data/props-feature.json', import.meta.url), 'utf8'));
const site = 'https://props.lenhon.dev';
const direct = site + feature.route;
if (!html.includes('id="pho-co-title"') || html.split('href="' + direct + '"').length < 3) fail.push('missing Phố Cổ featured section or its direct links');
{
  const props = html.match(/<div id="panel-props"[\s\S]*?<section id="pipeline"/)?.[0] ?? '';
  const feature = props.indexOf('id="pho-co"');
  if (feature < 0 || !/<section id="pho-co"[^>]*col-span-full/.test(props) || feature > props.indexOf('<article class="card')) fail.push('the Phố Cổ feature must lead the Iso Props grid');
  const hero = html.slice(html.indexOf('id="hero-title"'), html.indexOf('</section>', html.indexOf('id="hero-title"')));
  if (hero.includes(direct)) fail.push('Phố Cổ is Iso Props content and must not be in the VFX hero');
}
for (const c of feature.categories) {
  if (!html.includes('href="' + site + c.route + '"')) fail.push('missing collection group ' + c.id);
}
if (html.includes('data-open-preview="pho-co"') || existsSync(join(dist, 'media/props/pho-co.webp')))
  fail.push('retired Phố Cổ starter card still ships');

// No third-party code or fonts: scripts, styles and fonts are bundled.
for (const m of html.matchAll(/<(script|link)\b[^>]*\b(?:src|href)="(https?:[^"]+)"/g)) {
  if (m[1] === 'script' || /stylesheet|preload|modulepreload/.test(m[0])) fail.push(`external ${m[1]}: ${m[2]}`);
}

// Preview data for the inspector: every card has an entry and every lazily loaded media file exists.
const json = html.match(/<script type="application\/json" id="hub-data">([\s\S]*?)<\/script>/);
const previews = json ? JSON.parse(json[1]).previews : {};
const cardIds = [...html.matchAll(/data-open-preview="([^"]+)"/g)].map(m => m[1]);
for (const id of cardIds) if (!previews[id]) fail.push(`no preview data for ${id}`);
for (const p of Object.values(previews)) {
  for (const src of [p.turntable?.src, p.poster, p.spin].filter(Boolean)) checkVersion(src);
}

// Cast directions: an effect that says it is directional lists exactly its four extra bakes with download sizes (an omni effect lists
// none). The Hub's quick inspector plays the straight cast; picking a direction is the VFX Store's job, so the Hub has no aim buttons.
if (/data-pv-aim=|data-pv-dummy|data-pv-packs/.test(html)) fail.push('the quick inspector must not repeat the Store controls (aims, Actor Dummy, pack switch)');
for (const p of Object.values(previews)) {
  if (p.kind !== 'vfx') continue;
  const keys = Object.keys(p.dirs ?? {}).map(Number).sort((a, z) => a - z);
  const sized = keys.every(k => p.dirs[k].desktop > 0 && p.dirs[k].mobile > 0);
  if (p.directions > 1 ? keys.join() !== '-90,-45,45,90' || !sized : keys.length) fail.push(`${p.id}: ${p.directions} bake(s) but dirs lists ${keys.join(',') || 'none'}`);
}

// Card badges. A card is a glance: exactly the three standard performance badges (the tier badge, which must agree with the measured
// VRAM, then 60–120 FPS and Zero-GC) and Test Live. Downloads live on the stores, never on a Hub card.
const A15 = 45_000_000;
const cards = [...html.matchAll(/<article class="card[\s\S]*?<\/article>/g)].map(m => m[0]);
for (const card of cards) {
  const id = card.match(/data-open-preview="([^"]+)"/)?.[1];
  const perf = card.match(/<ul class="card-perf[^"]*"[^>]*>([\s\S]*?)<\/ul>/)?.[1] ?? '';
  const badges = [...perf.matchAll(/<li class="badge[^"]*"[^>]*>([^<]+)<\/li>/g)].map(m => m[1]);
  const tier = badges[0];
  if (badges.slice(1).join() !== '60–120 FPS,Zero-GC' || !['A15 Verified', 'Desktop Tier'].includes(tier)) fail.push(`${id}: non-standard glance badges ${badges.join(' | ')}`);
  if (!/class="card-live[^"]*"[\s\S]*?data-live/.test(card)) fail.push(`${id}: Test Live is missing from the glance`);
  if (/<a\b(?:[^>"]|"[^"]*")*?\sdownload(?=[\s>=])|data-export|<details/.test(card)) fail.push(`${id}: a Hub card carries downloads or an expander (those live on the stores)`);
  const p = previews[id];
  if (!p) continue;
  const vram = p.kind === 'vfx' ? p.packs.mobile.vram : p.vram;
  const expected = vram <= A15 ? 'A15 Verified' : 'Desktop Tier';
  if (tier !== expected || p.tier !== (vram <= A15 ? 'mobile' : 'heavy')) fail.push(`${id}: tier badge "${tier}" contradicts ${(vram / 1e6).toFixed(1)} MB`);
}
const vfx = cards.filter(c => c.includes('data-kind="vfx"')).length, props = cards.length - vfx;
if (vfx < 1 || props < 1) fail.push(`expected cards in both tabs, found vfx=${vfx} props=${props}`);
// A curated selection: at most 12 effects and 6 packs, each grid ending with the way to its whole collection.
if (vfx > 12 || props > 6) fail.push(`the showcase is meant to be a selection, found vfx=${vfx} props=${props}`);
for (const [kind, host] of [['vfx', 'vfx.lenhon.dev'], ['props', 'props.lenhon.dev']]) {
  const tile = html.match(new RegExp(`<a class="catalog-more" href="([^"]+)" data-more="${kind}">`));
  if (!tile || !tile[1].includes(host)) fail.push(`the ${kind} grid lacks its "Browse all" tile to ${host}`);
}
const hubData = json ? JSON.parse(json[1]) : {};
if (!hubData.live || Object.keys(hubData.live).length < 1) fail.push('hub-data lacks the store links for the assets the Hub does not show');
const heavy = cards.filter(c => c.includes('data-tier="heavy"')).map(c => c.match(/data-open-preview="([^"]+)"/)[1]);

// Inspector Actor Dummy: the target training post is one vector asset, hashed by Vite into /assets, loaded only on demand and
// under 100 kB. The caster is a procedural stick figure drawn from code (preview/stick.ts), so no caster asset may ship.
const built = readdirSync(join(dist, 'assets'));
for (const name of ['actor-target']) {
  const file = built.find(f => new RegExp(`^${name}-[\\w-]+\\.svg$`).test(f));
  if (!file) fail.push(`missing hashed assets/${name}-*.svg`);
  else if (statSync(join(dist, 'assets', file)).size >= 100_000) fail.push(`${file} is ${statSync(join(dist, 'assets', file)).size} B (budget 100 kB)`);
}
for (const f of built) if (/^actor-caster-/.test(f)) fail.push(`stale caster asset assets/${f}`);
// No character asset may ship under /media (old single-model dummy, showcase swordsman) or as a sprite sheet.
const media = (dir) => (existsSync(join(dist, dir)) ? readdirSync(join(dist, dir)) : []);
for (const f of [...media('media'), ...media('actors')]) if (/^actor-|swordsman|son-ha-kiem/.test(f)) fail.push(`stale character asset ${f}`);
if (existsSync(join(dist, 'actors'))) fail.push('stale actors/ directory in dist');

// Cloudflare headers: the CSP must let the inspector reach the pack CDN (and nothing else outside).
const headers = existsSync(join(dist, '_headers')) ? readFileSync(join(dist, '_headers'), 'utf8') : '';
const cdn = Object.values(previews).find(p => p.kind === 'vfx')?.packs.desktop.url;
if (!cdn || !headers.includes(`connect-src 'self' ${new URL(cdn).origin}`)) fail.push('_headers CSP does not allow the pack CDN');

// Narrative order: hero -> live showcase (Phố Cổ leads its Iso Props tab) -> technical deep-dive -> spec proof -> footer. The showcase must come
// before any explanatory section, so a phone reaches it without scrolling past the philosophy.
const at = (needle) => html.indexOf(needle);
const order = ['id="hero-title"', '<section id="assets"', '<section id="pipeline"', '<section id="proof"', '<footer id="contact"'];
const positions = order.map(at);
if (positions.some(i => i < 0) || positions.some((p, i) => i > 0 && p <= positions[i - 1])) fail.push(`sections are missing or out of narrative order: ${order.map((o, i) => `${o}@${positions[i]}`).join(' ')}`);
if (!/<h1 id="hero-title"[^>]*>[\s\S]*2\.5D isometric VFX[\s\S]*toolchains for mobile and web/.test(html)) fail.push('the hero headline lost the value proposition');
// The showcase bar is the two tabs and a link to the whole collection; filtering and search belong to the stores.
if (!/role="tablist"[\s\S]*?data-catalog-link/.test(html.match(/<section id="assets"[\s\S]*?<\/section>/)?.[0] ?? '')) fail.push('the showcase bar lacks its tabs or its catalogue link');
if (/data-search|data-chips=|data-filters|data-toolbar/.test(html)) fail.push('search, chips or the sticky toolbar are back on the Hub');
if (!/<table[\s\S]*?<th scope="col"[\s\S]*?<th scope="row"/.test(html.match(/<div class="matrix[\s\S]*?<\/table>/)?.[0] ?? '')) fail.push('the feature matrix table is missing');

// A closed inspector must not render: `display` may be set only on [open] (a bare `.inspector{display:flex}` showed the viewer after the footer on phones).
{
  const css = readdirSync(join(dist, 'assets')).filter(f => f.endsWith('.css')).map(f => readFileSync(join(dist, 'assets', f), 'utf8')).join('\n');
  if (!/\.inspector:not\(\[open\]\)\{display:none\}/.test(css)) fail.push('a closed inspector is not display:none');
  if (/\.inspector\{[^}]*display:\s*(flex|grid)/.test(css)) fail.push('.inspector sets display outside [open]');
}

// Bundle budget: the page itself stays tiny; the inspector (PixiJS + runtime) loads only on demand.
const assets = built;
const size = f => statSync(join(dist, 'assets', f)).size;
const entry = html.match(/<script type="module"[^>]*src="\/assets\/([^"]+\.js)"/)?.[1];
const entryJs = entry ? size(entry) : 0;
const lazyJs = assets.filter(f => f.endsWith('.js') && f !== entry).reduce((n, f) => n + size(f), 0);
const css = assets.filter(f => f.endsWith('.css')).reduce((n, f) => n + size(f), 0);
// The first-load cameo (src/intro/) is a separate lazy chunk: small, no PixiJS (the figure is drawn with Canvas2D), and not part of the entry.
const introChunk = assets.find(f => f.endsWith('.js') && readFileSync(join(dist, 'assets', f), 'utf8').includes('Welcome to lenhon.dev'));
if (!introChunk) fail.push('the first-load cameo chunk is missing');
else {
  if (introChunk === entry) fail.push('the first-load cameo is inside the entry script instead of its own lazy chunk');
  if (size(introChunk) > 20_000) fail.push(`cameo chunk ${introChunk} is ${size(introChunk)} B (budget 20 kB)`);
  if (/WebGLRenderer|ShaderSystem|BatcherPipe/.test(readFileSync(join(dist, 'assets', introChunk), 'utf8'))) fail.push(`cameo chunk ${introChunk} pulls in PixiJS`);
}
if (entry && !readFileSync(join(dist, 'assets', entry), 'utf8').includes('lenhon.intro')) fail.push('the cameo gate (session flag) is missing from the entry');
if (!html.includes('data-replay-intro')) fail.push('the footer replay button is missing');
// Use new icon URLs so browsers do not reuse the former cube from their icon cache.
for (const name of ['favicon-ln-32.png', 'favicon-ln.svg', 'apple-touch-icon-ln.png']) {
  if (!html.includes('href="/' + name + '"') || !existsSync(join(dist, name))) fail.push('missing versioned LN icon: ' + name);
}
// The ink wash behind the header logo: one decorative picture inside the logo link, driven by --bloom (set by the cameo), never taking space.
{
  const link = html.match(/<a href="\/"[^>]*aria-label="lenhon\.dev home">[\s\S]*?<\/a>/)?.[0] ?? '';
  if ((link.match(/class="logo-ink"/g) ?? []).length !== 1 || !/class="logo-ink"[^>]*aria-hidden="true"/.test(link)) fail.push('the header logo needs exactly one aria-hidden ink wash');
  const css = readdirSync(join(dist, 'assets')).filter(f => f.endsWith('.css')).map(f => readFileSync(join(dist, 'assets', f), 'utf8')).join('\n');
  const ink = css.match(/\.logo-ink\{[^}]*\}/)?.[0] ?? '';
  if (!ink.includes('position:absolute') || !ink.includes('pointer-events:none') || !ink.includes('var(--bloom')) fail.push('the ink wash lost its out-of-flow styling or its --bloom hook');
  for (const name of ['logo-ink-v2.webp', 'logo-ink-v2-mobile.webp']) {
    const path = join(dist, name);
    if (!link.includes('/' + name) || !existsSync(path) || readFileSync(path).length > 20_000) fail.push('missing or oversized header ink texture: ' + name);
  }
}
if (!entry) fail.push('no entry script');
if (entryJs > 20_000) fail.push(`entry JS ${entryJs} B exceeds 20 kB`);
if (lazyJs > 900_000) fail.push(`lazy JS ${lazyJs} B exceeds 900 kB`);
if (css > 70_000) fail.push(`CSS bundle ${css} B exceeds 70 kB`);

// Not a failure, but loud: the specs and media are a snapshot of one Free release; if the showcase index has moved on
// (a new release was pointed at), the numbers on the cards no longer match what the CDN serves.
const indexFile = new URL('../../showcase/public/packs/free/index.json', import.meta.url).pathname;
if (existsSync(indexFile)) {
  const index = JSON.parse(readFileSync(indexFile, 'utf8'));
  const drift = index.filter(e => {
    const v = previews[e.id];
    if (!v && hubData.live?.[e.id]) return false; // not shown on the Hub, so no card or media to go stale
    return !v || v.packs.desktop.bytes !== e.desktopBytes || v.packs.mobile.bytes !== e.mobileBytes;
  }).map(e => e.id);
  if (drift.length) console.warn(`WARNING: the card specs and media are stale for ${drift.length} effect(s) (${drift.slice(0, 4).join(', ')}${drift.length > 4 ? ', …' : ''}); regenerate them (see "Keeping up with a Free release" in hub/README.md).`);
}

if (fail.length) {
  console.error('Hub dist check failed:\n  ' + fail.join('\n  '));
  process.exit(1);
}
console.log(`Hub dist OK: ${vfx} VFX + ${props} props cards (heavy tier: ${heavy.join(', ') || 'none'}), ${refs.size} local refs, entry JS ${entryJs} B, lazy JS ${lazyJs} B, CSS ${css} B, HTML ${Buffer.byteLength(html)} B`);
