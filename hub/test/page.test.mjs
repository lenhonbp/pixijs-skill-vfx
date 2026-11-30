// Copyright (c) 2026 lenhonbp <lenhonbp@gmail.com> — MIT
// The page as it is built: narrative order, one sticky toolbar, glanceable cards with the standard badges and a Specs expander.
// This runs the same template + fill() + Phố Cổ injection the Vite plugin runs (no browser, no network); check-dist gates the real dist.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';
import { build } from 'esbuild';

const src = p => new URL(p, import.meta.url).pathname;
// catalog.ts finds public/ from import.meta.url, so the bundle keeps that file's real location
const load = async entry => {
  const out = await build({ entryPoints: [src(entry)], bundle: true, format: 'esm', write: false, platform: 'node', logLevel: 'silent', define: { 'import.meta.url': JSON.stringify(pathToFileURL(src('../src/data/catalog.ts')).href) } });
  return import('data:text/javascript;base64,' + Buffer.from(out.outputFiles[0].text).toString('base64'));
};
const { facts, fill } = await load('../src/render.ts');
const { addPropsFeature } = await load('../src/data/props-feature.ts');

const release = { base: 'https://cdn.example.test/packs', release: '2026-01-01-test' };
const extra = { heroPoster: '/media/vfx/x.webp', heroReel: '/media/vfx/reel.mp4', heroName: 'Fire Dragon Crossing', heroId: 'hoa-fire-dragon-crossing', cdnMB: 100, cdnFiles: 10, analyticsUrl: '', isoAssets: 1 };
const data = facts(release);
const html = fill(addPropsFeature(readFileSync(src('../index.html'), 'utf8')), data, extra);
const cards = [...html.matchAll(/<article class="card[\s\S]*?<\/article>/g)].map(m => m[0]);

test('the page tells one story: hero, showcase, deep-dive, proof, footer', () => {
  const order = ['id="hero-title"', '<section id="assets"', '<section id="pipeline"', '<section id="proof"', '<footer id="contact"'].map(k => html.indexOf(k));
  assert.ok(order.every(i => i >= 0), 'a section is missing');
  assert.deepEqual([...order].sort((a, z) => a - z), order, 'sections are out of order');
  assert.match(html, /<h1 id="hero-title"[\s\S]*2\.5D isometric VFX[\s\S]*toolchains for mobile and web/);
  assert.ok(!html.includes('principles-title'), 'the old philosophy section is gone');
});

test('Phố Cổ leads the Iso Props tab and is not in the VFX hero', () => {
  const props = html.slice(html.indexOf('id="panel-props"'), html.indexOf('data-empty'));
  const at = props.indexOf('<section id="pho-co"');
  assert.ok(at > 0 && at < props.indexOf('<article class="card'), 'the feature must come first in the Iso Props grid');
  assert.match(props, /<section id="pho-co"[^>]*col-span-full/);
  const hero = html.slice(html.indexOf('id="hero-title"'), html.indexOf('</section>', html.indexOf('id="hero-title"')));
  assert.ok(!hero.includes('props.lenhon.dev/pho-co'), 'Phố Cổ is back in the hero');
  assert.ok(!html.slice(html.indexOf('id="panel-vfx"'), html.indexOf('id="panel-props"')).includes('pho-co'), 'Phố Cổ leaked into the VFX grid');
});

test('the hero offers the showcase and the live demo, and a live capture that opens the inspector', () => {
  const hero = html.slice(html.indexOf('id="hero-title"'), html.indexOf('</section>', html.indexOf('id="hero-title"')));
  assert.match(hero, /href="#assets"[^>]*>\s*Explore the showcase/);
  assert.match(hero, /Live demo/);
  assert.match(hero, /data-open-preview="hoa-fire-dragon-crossing"/);
  for (const stat of ['60–120', '≤65 B', '&lt;45']) assert.ok(hero.includes(stat), `the hero lost ${stat}`);
});

test('one sticky toolbar holds the tabs, the search and the category rail, in that order', () => {
  const bar = html.match(/<div class="toolbar[^"]*" data-toolbar>([\s\S]*?)<div class="shell">/)[1];
  const at = ['role="tablist"', 'data-search', 'data-chips="vfx"', 'data-tier-chip="a15"'].map(k => bar.indexOf(k));
  assert.ok(at.every(i => i >= 0));
  assert.deepEqual([...at].sort((a, z) => a - z), at);
  assert.ok(!html.includes('data-filters'));
});

test('every card glances at tier, 60–120 FPS and Zero-GC, and keeps the rest in Specs & downloads', () => {
  assert.equal(cards.length, data.vfx.length + data.props.length);
  for (const card of cards) {
    const id = card.match(/data-open-preview="([^"]+)"/)[1];
    const perf = [...card.match(/<ul class="card-perf[^>]*>([\s\S]*?)<\/ul>/)[1].matchAll(/<li class="badge[^>]*>([^<]+)</g)].map(m => m[1]);
    assert.ok(['A15 Verified', 'Desktop Tier'].includes(perf[0]), `${id}: tier badge ${perf[0]}`);
    assert.deepEqual(perf.slice(1), ['60–120 FPS', 'Zero-GC'], id);
    const more = card.match(/<details class="card-more[\s\S]*?<\/details>/)[0];
    for (const needle of ['<summary', 'Specs &amp; downloads', '>PixiJS 8.x<', '>WebP Atlas<', 'Frame rate', 'role="meter"', 'Download']) assert.ok(more.includes(needle), `${id}: expander lacks ${needle}`);
    assert.ok(!card.slice(0, card.indexOf('<details')).includes('PixiJS 8.x'), `${id}: engine badge is back in the glance`);
    assert.match(card, /class="card-live[^"]*"[\s\S]*?data-live/);
  }
});

test('the glance tier agrees with the measured VRAM', () => {
  for (const c of [...data.vfx, ...data.props]) {
    const card = cards.find(x => x.includes(`data-open-preview="${c.id}"`));
    const first = card.match(/<ul class="card-perf[^>]*>\s*<li class="badge[^>]*>([^<]+)</)[1];
    assert.equal(first, c.vram.bytes <= 45_000_000 ? 'A15 Verified' : 'Desktop Tier', c.id);
  }
});
