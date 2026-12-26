// Copyright (c) 2026 Le Nhon Studio <contact@lenhon.dev> — MIT
// The pages as they are built, with no browser and no network: the numbers come from their records and the words keep to what is so.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';
import { build } from 'esbuild';
import { factsOf } from '../scripts/sync-props-facts.mjs';

const src = p => new URL(p, import.meta.url).pathname;
const load = async entry => {
  const out = await build({ entryPoints: [src(entry)], bundle: true, format: 'esm', write: false, platform: 'node', logLevel: 'silent', define: { 'import.meta.url': JSON.stringify(pathToFileURL(src('../src/facts.ts')).href) } });
  return import('data:text/javascript;base64,' + Buffer.from(out.outputFiles[0].text).toString('base64'));
};
const { renderPage } = await load('../src/page.ts'), { facts } = await load('../src/facts.ts'), { copy } = await load('../src/content.ts');
const f = facts(), packs = 'https://packs.example.com/wuxia/1.0.0', html = { en: renderPage('en', f, p => p, packs), vi: renderPage('vi', f, p => p, packs) };
const clips = JSON.parse(readFileSync(src('../../showcase/clips.json'), 'utf8'));
const words = v => (typeof v === 'string' ? [v] : v && typeof v === 'object' ? Object.values(v).flatMap(words) : []);

test('the numbers are the ones on record', () => {
  assert.equal(f.vfx.effects, clips.length); assert.ok(f.props.items >= f.props.packs && f.props.packs > 0);
  for (const page of Object.values(html)) for (const n of [f.vfx.effects, f.props.items, f.props.packs]) assert.ok(page.includes(String(n)));
});

test('packs and items are counted once', () => {
  const catalog = { version: 1, library: [{ packs: [{ id: 'a' }, { id: 'b' }] }, { packs: [{ route: '/c/' }] }] };
  assert.deepEqual(factsOf(catalog, { version: 1, items: [{ id: '1' }, { id: '2' }, { id: '2' }, { id: '3' }] }), { packs: 3, items: 3 });
  assert.throws(() => factsOf({ version: 1, library: [] }, { version: 1, items: [] }));
});

test('every effect is on the wall once and leads to its own page', () => {
  for (const page of Object.values(html)) for (const c of clips) assert.equal(page.split(`<li><a href="https://vfx.lenhon.dev/${c.id}/"`).length, 2, c.id);
});

test('the five showpieces are films only, and the page says they are not free to take', () => {
  const ids = ['phoenix-nirvana', 'azure-dragon', 'sealing-tower', 'life-death-board', 'loom-umbrella'];
  for (const id of ids) assert.ok(!clips.some(c => c.id === id), id);
  for (const [lang, said] of [['en', 'They are not in the free library.'], ['vi', 'không nằm trong thư viện miễn phí']]) {
    const page = html[lang], part = page.slice(page.indexOf('<div class="wrap five">'), page.indexOf('<div class="hero-text">'));
    for (const id of ids) assert.equal(part.split(`/media/showpieces/${id}-960.mp4`).length, 2, id);
    assert.ok(part.includes(said)); assert.ok(!/<a\s|\.vfxb/.test(part));
    assert.ok(page.slice(page.indexOf('</table>')).includes(lang === 'en' ? 'The five showpieces at the top' : 'Năm chiêu hoành tráng ở đầu trang'));
  }
});

test('each licence is stated as it is, and leads to its text', () => {
  for (const page of Object.values(html)) {
    const table = page.slice(page.indexOf('<table>'), page.indexOf('</table>'));
    assert.match(table, /VFX: Le Nhon Studio, https:\/\/vfx\.lenhon\.dev/); assert.match(table, /MIT/);
    for (const to of [`${packs}/LICENSE.txt`, 'https://props.lenhon.dev/giay-phep/', 'https://github.com/lenhonbp/pixijs-skill-vfx/blob/main/LICENSE']) assert.ok(table.includes(to), to);
  }
});

test('the words: no semicolons, no dashes, nothing promised that is not there', () => {
  for (const lang of ['en', 'vi']) for (const s of words(copy(lang, f))) {
    assert.ok(!/[;–—]/.test(s), s);
    assert.ok(!/\bAAA\b|zero[- ]GC|hand[- ](drawn|made|painted)|world[- ]class|cutting[- ]edge|next[- ]gen|vẽ tay|đẳng cấp/i.test(s), s);
  }
});

test('contact is the public address', () => {
  for (const page of Object.values(html)) { assert.ok(page.includes('href="mailto:contact@lenhon.dev"')); assert.ok(!/@gmail/.test(page)); }
});

test('the logo stands in the header and the footer, drawn as in the tab icon', () => {
  const path = /<path d="([^"]+)"/.exec(readFileSync(src('../public/favicon-ln.svg'), 'utf8'))[1];
  for (const page of Object.values(html)) {
    assert.equal(page.split(path).length, 3); assert.equal(page.split('<span>lenhon<b>.dev</b></span>').length, 3);
    for (const icon of ['favicon-ln.svg', 'favicon-ln-32.png', 'apple-touch-icon-ln.png']) assert.ok(page.includes(icon));
  }
});
