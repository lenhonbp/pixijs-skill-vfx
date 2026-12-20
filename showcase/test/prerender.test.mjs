// Copyright (c) 2026 lenhonbp — MIT
import assert from 'node:assert/strict';
import test from 'node:test';
import { effectPage, prerenderFiles } from '../scripts/prerender.mjs';

const home = `<!doctype html>
<html lang="en">
<head>
<title>VFX Store • Game-Ready PixiJS Skill Effects</title>
<meta name="description" content="10 free effects.">
<link rel="icon" href="./favicon.svg" type="image/svg+xml">
<link rel="canonical" href="https://vfx.lenhon.dev/">
<meta property="og:url" content="https://vfx.lenhon.dev/">
<meta property="og:title" content="VFX Store">
<meta property="og:description" content="10 effects.">
<meta property="og:image:alt" content="Live 2.5D skill VFX preview">
<meta name="twitter:title" content="VFX Store">
<meta name="twitter:description" content="10 effects.">
  <script type="module" crossorigin src="./assets/index-abc.js"></script>
  <link rel="stylesheet" crossorigin href="./assets/index-abc.css">
</head>
<body><div id="app"></div></body>
</html>`;
const frost = { id: 'han-bang-kiem-tran', name: { en: 'Frost Sword Formation', vi: 'Hàn Băng Kiếm Trận' }, description: 'A ring of "ice" & frost.' };

test('an effect page carries that effect\'s title, canonical and share tags', () => {
  const html = effectPage(home, frost);
  assert.match(html, /<title>Frost Sword Formation • VFX Store<\/title>/);
  assert.match(html, /<link rel="canonical" href="https:\/\/vfx\.lenhon\.dev\/han-bang-kiem-tran\/">/);
  assert.match(html, /<meta property="og:url" content="https:\/\/vfx\.lenhon\.dev\/han-bang-kiem-tran\/">/);
  assert.match(html, /<meta property="og:title" content="Frost Sword Formation • VFX Store">/);
  assert.match(html, /<meta name="twitter:title" content="Frost Sword Formation • VFX Store">/);
  assert.match(html, /<meta name="description" content="Frost Sword Formation \(Hàn Băng Kiếm Trận\): A ring of &quot;ice&quot; &amp; frost\. Live 2\.5D preview/);
  assert.ok(!html.includes('10 effects'), 'no home-page text is left behind');
});

test('asset links move up one directory and a noscript summary is added', () => {
  const html = effectPage(home, frost);
  assert.match(html, /href="\.\.\/favicon\.svg"/);
  assert.match(html, /src="\.\.\/assets\/index-abc\.js"/);
  assert.match(html, /href="\.\.\/assets\/index-abc\.css"/);
  assert.ok(!/(?:href|src)="\.\//.test(html));
  assert.match(html, /<body><noscript><h1>Frost Sword Formation \(Hàn Băng Kiếm Trận\)<\/h1><p>A ring of &quot;ice&quot; &amp; frost\.<\/p>/);
});

test('an effect whose Vietnamese name equals the English one is not named twice', () => {
  const html = effectPage(home, { ...frost, name: { en: 'Giant Sword', vi: 'Giant Sword' } });
  assert.match(html, /<noscript><h1>Giant Sword<\/h1>/);
  assert.match(html, /content="Giant Sword: A ring/);
});

test('a template that lost a tag fails the build instead of shipping the home page\'s tag', () => {
  assert.throws(() => effectPage(home.replace(/<link rel="canonical"[^>]*>\n/, ''), frost), /canonical link.*found 0/);
  assert.throws(() => effectPage(home + '<title>again</title>', frost), /<title>.*found 2/);
});

test('the build writes one page per effect plus sitemap, robots and 404', () => {
  const files = new Map(prerenderFiles(home, [frost, { ...frost, id: 'cu-kiem', name: { en: 'Giant Sword', vi: 'Cự Kiếm' } }]));
  assert.deepEqual([...files.keys()], ['han-bang-kiem-tran/index.html', 'cu-kiem/index.html', 'sitemap.xml', 'robots.txt', '404.html']);
  assert.match(files.get('sitemap.xml'), /<loc>https:\/\/vfx\.lenhon\.dev\/<\/loc>[\s\S]*<loc>https:\/\/vfx\.lenhon\.dev\/cu-kiem\/<\/loc>/);
  assert.match(files.get('robots.txt'), /Sitemap: https:\/\/vfx\.lenhon\.dev\/sitemap\.xml/);
  assert.match(files.get('404.html'), /noindex/);
});

test('ids must be unique slugs', () => {
  assert.throws(() => prerenderFiles(home, [frost, frost]), /duplicate/);
  assert.throws(() => prerenderFiles(home, [{ ...frost, id: '../evil' }]), /invalid/);
});
