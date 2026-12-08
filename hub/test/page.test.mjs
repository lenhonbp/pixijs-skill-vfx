// Copyright (c) 2026 lenhonbp <lenhonbp@gmail.com> — MIT
// The profile as it is built: the same renderPage(lang, facts()) the Vite plugin runs for / and /vi/, with no browser and no
// network. check-dist gates the real dist (head tags, media, budgets); this file holds the words and numbers to their rules.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';
import { build } from 'esbuild';

const src = p => new URL(p, import.meta.url).pathname;
// facts.ts finds the catalogue and the benchmark from import.meta.url, so the bundle keeps that file's real location
const load = async entry => {
  const out = await build({ entryPoints: [src(entry)], bundle: true, format: 'esm', write: false, platform: 'node', logLevel: 'silent', define: { 'import.meta.url': JSON.stringify(pathToFileURL(src('../src/facts.ts')).href) } });
  return import('data:text/javascript;base64,' + Buffer.from(out.outputFiles[0].text).toString('base64'));
};
const { renderPage, sections } = await load('../src/page.ts');
const { facts, zeroGc } = await load('../src/facts.ts');
const { copy } = await load('../src/content.ts');

const f = facts();
const html = { en: renderPage('en', f), vi: renderPage('vi', f) };
const benchmark = readFileSync(src('../../benchmarks/zero-gc.md'), 'utf8');

/** What a reader sees: the body without scripts, tags or entities. */
const visible = page => page.slice(page.indexOf('<body'))
  .replace(/<(script|style)[\s\S]*?<\/\1>/g, ' ').replace(/<[^>]+>/g, ' ')
  .replace(/&amp;/g, '&').replace(/&#39;/g, "'").replace(/&quot;/g, '"').replace(/&lt;/g, '<').replace(/&gt;/g, '>')
  .replace(/\s+/g, ' ');
/** Links that leave the page, with the language query and path folded so the two pages compare. */
const outbound = page => [...new Set([...page.slice(page.indexOf('<body')).matchAll(/href="(https?:\/\/[^"]+|mailto:[^"]+)"/g)]
  .map(m => m[1].replace(/\?lang=en$/, '')))].sort();
/** The figures in the fact lists, written the English way: 6.000 and 6,000 both read 6000, 0,5 reads 0.5. */
const figures = page => [...page.matchAll(/<dd>([^<]+)<\/dd>/g)].map(m => m[1].replace(/(\d)[.,](?=\d{3}\b)/g, '$1').replace(',', '.'));
/** Every string in the copy object, so a rule on the words covers text the template does not happen to show. */
const strings = (v, out = []) => (typeof v === 'string' ? out.push(v) : v && typeof v === 'object' && Object.values(v).forEach(x => strings(x, out)), out);
const links = { props: 'p', vfx: 'v', repo: 'r', npm: 'n', licence: 'l' };
const between = (page, from, to) => page.slice(page.indexOf(from), page.indexOf(to, page.indexOf(from)));

for (const lang of ['en', 'vi']) {
  const page = html[lang];

  test(`${lang}: the sections come in order, each once, after a skip link`, () => {
    const at = sections.map(id => page.indexOf(`<section id="${id}"`));
    assert.ok(at.every(i => i > 0), `missing: ${sections.filter((_, i) => at[i] < 0)}`);
    assert.deepEqual([...at].sort((a, b) => a - b), at, 'sections are out of order');
    for (const id of sections) assert.equal(page.split(`id="${id}"`).length, 2, `#${id} is not unique`);
    assert.match(page, /<a href="#main" class="skip-link">/);
    assert.match(page, /<main id="main">/);
    assert.match(page, new RegExp(`<html lang="${lang}">`));
  });

  test(`${lang}: the site copy has no semicolons`, () => {
    for (const s of strings(copy(lang, f, links))) assert.ok(!s.includes(';'), `semicolon in: ${s}`);
    assert.ok(!visible(page).includes(';'), 'a semicolon reached the page');
  });

  test(`${lang}: contact is the public address, with a copy button`, () => {
    assert.ok((page.match(/href="mailto:contact@lenhon\.dev"/g) ?? []).length >= 2, 'the address is not offered twice');
    assert.match(page, /data-copy="contact@lenhon\.dev"/);
    assert.ok(!/lenhonbp@gmail|lenhon\.vfx@gmail/.test(page), 'a personal address is on the page');
  });

  test(`${lang}: Isobaker is named but never linked`, () => {
    assert.ok(!/iso-prop-tile-baker|isobaker\.pages\.dev/.test(page), 'the private repository or its preview is linked');
    const card = between(page, 'class="project-private', '</article>');
    assert.match(card, /Isobaker/);
    assert.ok(!card.includes('<a '), 'the private project card links somewhere');
  });

  test(`${lang}: licences are stated as they are`, () => {
    const text = visible(page);
    assert.match(text, /Isobaker Asset License v1\.0/);
    assert.match(between(text, 'VFX Store', 'Isobaker '), /MIT/);
    const props = between(text, 'Iso Props', 'VFX Store').replace(/Not open source|Không phải mã nguồn mở/gi, '');
    assert.ok(!/open[- ]source|mã nguồn mở/i.test(props), 'Iso Props is called open source');
  });

  test(`${lang}: every measure says how, where and when it was measured`, () => {
    const measures = [...page.matchAll(/<article class="measure">([\s\S]*?)<\/article>/g)].map(m => visible('<body>' + m[1]));
    assert.equal(measures.length, 2);
    for (const m of measures) {
      assert.ok(m.length > 200, `a measure is missing its method: ${m}`);
      assert.match(m, /2026/, 'a measure has no date');
    }
    const n = x => x.toLocaleString(lang === 'vi' ? 'vi-VN' : 'en-US');
    for (const part of [f.gc.browser, f.gc.runtime, n(f.gc.frames), n(f.gc.rows)]) assert.ok(measures[0].includes(part), `the allocation measure lost ${part}`);
    assert.match(measures[0], /[Hh]eadless/);
    assert.match(measures[1], /Isobaker/);
    for (const part of [f.vram.under, f.vram.checked, f.vram.exceptions]) assert.ok(measures[1].includes(n(part)), `the memory measure lost ${part}`);
  });

  test(`${lang}: the roadmap is a plan, each item marked planned`, () => {
    const items = between(page, '<ol class="roadmap', '</ol>').match(/<li>[\s\S]*?<\/li>/g) ?? [];
    assert.equal(items.length, 4);
    for (const li of items) assert.match(li, /<span class="badge">(Planned|Dự kiến)<\/span>/);
  });
}

test('the two pages carry the same links, figures and structure', () => {
  assert.deepEqual(outbound(html.vi), outbound(html.en));
  assert.ok(figures(html.en).length >= 10, 'the fact lists are missing figures');
  assert.deepEqual(figures(html.vi), figures(html.en));
  for (const tag of ['<article class="project"', '<article class="measure"', 'data-copy=', 'data-replay-intro', 'class="chip']) {
    assert.equal(html.vi.split(tag).length, html.en.split(tag).length, `${tag} differs`);
  }
});

test('numbers follow the reader’s language', () => {
  assert.match(visible(html.en), /< 0\.5 B/);
  assert.match(visible(html.vi), /< 0,5 B/);
  assert.ok(visible(html.en).includes(f.gc.frames.toLocaleString('en-US')));
  assert.ok(visible(html.vi).includes(f.gc.frames.toLocaleString('vi-VN')));
});

test('the facts come from their records', () => {
  assert.equal(f.gc.rows, 30);
  assert.ok(f.gc.worst < f.gc.gate && f.gc.gate === 0.5);
  assert.equal(f.vram.under + f.vram.exceptions, f.vram.checked);
  assert.equal(f.vram.budgetBytes, 47185920);
  assert.ok(f.vfx.effects > 0 && f.props.models >= f.props.packs);
});

test('zeroGc refuses a benchmark that did not pass', () => {
  assert.equal(zeroGc(benchmark).rows, f.gc.rows);
  assert.throws(() => zeroGc(benchmark.replace('**Result: PASS', '**Result: FAIL')), /does not record a PASS/);
  assert.throws(() => zeroGc(benchmark.replace(/\*\*Result: PASS \((\d+) rows\)\*\*/, (_, n) => `**Result: PASS (${Number(n) + 1} rows)**`)), /PASS rows/);
  const row = benchmark.match(/^\| \d+ \| [\w@.-]+\.vfxb \| \d+ \| ([\d.]+) B\/frame \|.*\| PASS \|$/m);
  assert.throws(() => zeroGc(benchmark.replace(row[0], row[0].replace(`${row[1]} B/frame`, '0.9 B/frame'))), /over the gate/);
  assert.throws(() => zeroGc(benchmark.replace('(headless, SwiftShader WebGL)', '')), /run header/);
});
