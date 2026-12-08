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
const locale = { en: 'en-US', vi: 'vi-VN' };

/** What a reader sees: the body (or the fragment) without scripts, tags or entities. */
const visible = page => page.slice(Math.max(0, page.indexOf('<body')))
  .replace(/<(script|style)[\s\S]*?<\/\1>/g, ' ').replace(/<[^>]+>/g, ' ')
  .replace(/&amp;/g, '&').replace(/&#39;/g, "'").replace(/&quot;/g, '"').replace(/&lt;/g, '<').replace(/&gt;/g, '>')
  .replace(/\s+/g, ' ');
/** Links that leave the page, with the language query folded so the two pages compare. */
const outbound = page => [...new Set([...page.slice(page.indexOf('<body')).matchAll(/href="(https?:\/\/[^"]+|mailto:[^"]+)"/g)]
  .map(m => m[1].replace(/\?lang=en$/, '')))].sort();
/** The figures in the hero stats and the project fact rows, written the English way: 6.000 and 6,000 both read 6000. */
const figures = page => [...(page.match(/<ul class="(?:stats|facts)[^"]*">[\s\S]*?<\/ul>/g) ?? []).join('').matchAll(/<span class="fig">([^<]+)<\/span>/g)]
  .map(m => m[1].replace(/(\d)[.,](?=\d{3}\b)/g, '$1').replace(',', '.'));
/** Every string in the copy object, so a rule on the words covers text the template does not happen to show. */
const strings = (v, out = []) => (typeof v === 'string' ? out.push(v) : v && typeof v === 'object' && Object.values(v).forEach(x => strings(x, out)), out);
const links = { props: 'p', vfx: 'v', repo: 'r', npm: 'n', licence: 'l' };
const between = (page, from, to) => page.slice(page.indexOf(from), page.indexOf(to, page.indexOf(from)));
const section = (page, id) => between(page, `<section id="${id}"`, '</section>');

for (const lang of ['en', 'vi']) {
  const page = html[lang];
  const n = x => x.toLocaleString(locale[lang]);

  test(`${lang}: the hero comes first, then the sections in order, each once, after a skip link`, () => {
    const at = sections.map(id => page.indexOf(`<section id="${id}"`));
    assert.ok(at.every(i => i > 0), `missing: ${sections.filter((_, i) => at[i] < 0)}`);
    assert.deepEqual([...at].sort((a, b) => a - b), at, 'sections are out of order');
    assert.ok(page.indexOf('id="hero-title"') < at[0], 'the hero is not first');
    for (const id of sections) assert.equal(page.split(`id="${id}"`).length, 2, `#${id} is not unique`);
    assert.match(page, /<a href="#main" class="skip-link">/);
    assert.match(page, /<main id="main">/);
    assert.match(page, new RegExp(`<html lang="${lang}">`));
  });

  test(`${lang}: no intro stands between the visitor and the hero`, () => {
    assert.ok(!/data-replay-intro|#hello|logo-ink|lenhon\.intro/.test(page), 'a trace of the retired intro');
    assert.equal((page.match(/<script type="module"/g) ?? []).length, 1);
  });

  test(`${lang}: the maker is named as the language writes it, with no job title the work does not back`, () => {
    const name = { en: 'Le Nhon', vi: 'Lê Nhơn' }[lang], other = { en: 'Lê Nhơn', vi: 'Le Nhon' }[lang];
    const body = visible(page);
    assert.ok(new RegExp(`<title>${name} · `).test(page), 'the title does not open with the name');
    assert.ok(page.includes(`<meta name="author" content="${name}">`));
    assert.ok(page.includes(`<h2 id="about-title" class="section-title">${name}</h2>`), 'the About heading is not the name');
    assert.ok(body.includes(`© 2026 ${name}`), 'the footer does not credit the name');
    assert.ok(!body.includes(other), `the visible page uses the other language's spelling, ${other}`);
    const ld = JSON.parse(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/.exec(page)[1])['@graph'][0];
    assert.equal(ld.name, name); assert.equal(ld.alternateName, other); assert.equal(ld.jobTitle, undefined);
    assert.ok(!/graphics engineer|technical artist|kỹ sư đồ họa|kỹ sư đồ hoạ/i.test(page), 'a job title came back');
  });

  test(`${lang}: the page says the work is made with AI tools and reviewed by the maker`, () => {
    const c = copy(lang, f, links);
    assert.match(c.hero.lede, /AI/); assert.match(c.description, /AI/);
    assert.match(c.about.paragraphs.join(' '), lang === 'en' ? /build with AI[\s\S]*decide what ships/ : /làm cùng AI[\s\S]*quyết định cái gì được phát hành/);
  });

  test(`${lang}: the site copy has no semicolons`, () => {
    for (const s of strings(copy(lang, f, links))) assert.ok(!s.includes(';'), `semicolon in: ${s}`);
    assert.ok(!visible(page).includes(';'), 'a semicolon reached the page');
  });

  test(`${lang}: the Iso Props numbers have one wording everywhere`, () => {
    const line = lang === 'vi'
      ? `${n(f.props.packs)} pack, ${n(f.props.models)}+ mẫu trong ${n(f.props.collections)} bộ sưu tập`
      : `${n(f.props.packs)} packs, ${n(f.props.models)}+ samples across ${n(f.props.collections)} collections`;
    assert.ok(visible(section(page, 'work')).includes(line), `the Iso Props card lost "${line}"`);
    assert.ok(page.match(/<meta name="description" content="([^"]+)"/)[1].includes(line), 'the description lost the standard wording');
    // value before label in the markup too, so the hero reads "45 packs, 308+ samples across 7 collections"
    const hero = visible(between(page, '<ul class="stats', '</ul>'));
    assert.ok(hero.startsWith(` ${line}`) || hero.startsWith(line), `the hero does not open with "${line}": ${hero.slice(0, 80)}`);
    const models = n(f.props.models);
    assert.ok(!new RegExp(`${models}\\+? (collections|bộ sưu tập|models)`).test(visible(page)), 'the sample count is called collections or models');
  });

  test(`${lang}: contact is the public address, with a copy button and a mailto link`, () => {
    assert.ok((page.match(/href="mailto:contact@lenhon\.dev"/g) ?? []).length >= 3, 'the address is not offered in the hero and the contact card');
    assert.equal((page.match(/data-copy="contact@lenhon\.dev"/g) ?? []).length, 2);
    assert.match(page, /aria-live="polite" data-copy-status/);
    assert.ok(!/lenhonbp@gmail|lenhon\.vfx@gmail/.test(page), 'a personal address is on the page');
  });

  test(`${lang}: free and private are told apart`, () => {
    const split = between(page, '<aside class="card split', '</aside>');
    const [free, priv] = split.split('class="split-swatch private"');
    assert.equal((free.match(/<a href="https:[^"]+" class="split-row"/g) ?? []).length, 3, 'the free column must link its three projects');
    assert.match(priv, /Isobaker/);
    assert.ok(!priv.includes('<a '), 'the private row links somewhere');
    assert.match(priv, /class="badge badge-private"/);
  });

  test(`${lang}: Isobaker is private tooling, named but never linked`, () => {
    assert.ok(!/iso-prop-tile-baker|isobaker\.pages\.dev/.test(page), 'the private repository or its preview is linked');
    const card = between(page, 'class="card project-private', '</article>');
    assert.match(card, /Isobaker/);
    assert.match(card, lang === 'vi' ? /badge-private">[\s\S]*?Công cụ nội bộ</ : /badge-private">[\s\S]*?Private tooling</);
    assert.match(visible(card), lang === 'vi' ? /nội bộ độc quyền/ : /proprietary, in-house/);
    assert.ok(!card.includes('<a '), 'the private project card links somewhere');
  });

  test(`${lang}: the VFX work says it is in development and what it aims for`, () => {
    const card = between(section(page, 'work'), 'VFX Store', '</article>');
    assert.match(card, lang === 'vi' ? /class="badge badge-dev">[\s\S]*?Đang phát triển</ : /class="badge badge-dev">[\s\S]*?In active development</);
    assert.ok(visible(card).includes(lang === 'vi' ? 'Mục tiêu: chạy zero-GC trên PixiJS 7 và 8' : 'Target: zero-GC execution on PixiJS 7 and 8'));
    assert.ok(visible(card).includes(n(Number(f.gc.worst.toFixed(3)))) || visible(card).includes(f.gc.worst.toLocaleString(locale[lang], { minimumFractionDigits: 3 })), 'the target lost the measurement so far');
  });

  test(`${lang}: licences are stated as they are`, () => {
    const text = visible(page);
    assert.match(text, /Isobaker Asset License v1\.0/);
    assert.match(between(visible(section(page, 'work')), 'VFX Store', 'Isobaker '), /MIT/);
    const props = between(text, 'Iso Props', 'VFX Store').replace(/Not open source|Không phải mã nguồn mở/gi, '');
    assert.ok(!/open[- ]source|mã nguồn mở/i.test(props), 'Iso Props is called open source');
  });

  test(`${lang}: every measurement says how, where and when, and that it is not a phone yet`, () => {
    const measures = [...page.matchAll(/<article class="card measure"[^>]*>([\s\S]*?)<\/article>/g)].map(m => visible('<body>' + m[1]));
    assert.equal(measures.length, 2);
    for (const m of measures) {
      assert.ok(m.length > 250, `a measure is missing its method: ${m}`);
      assert.match(m, /2026/, 'a measure has no date');
    }
    for (const part of [f.gc.browser, f.gc.runtime, `PixiJS ${f.gc.pixi}`, 'SwiftShader WebGL', n(f.gc.frames), n(f.gc.rows)]) assert.ok(measures[0].includes(part), `the allocation measure lost ${part}`);
    assert.match(measures[0], /[Hh]eadless/);
    assert.match(measures[1], /Isobaker/);
    for (const part of [f.vram.under, f.vram.checked, f.vram.exceptions]) assert.ok(measures[1].includes(n(part)), `the memory measure lost ${part}`);
    // the lab-only caveat, next to the numbers and under the hero figures
    assert.match(section(page, 'evidence'), /<div class="callout">/);
    const note = visible(between(page, '<p class="stats-note">', '</p>'));
    assert.ok(note.includes(f.gc.browser) && note.includes('SwiftShader'), 'the hero note must name the lab environment');
    assert.match(note, lang === 'vi' ? /thiết bị thật nằm trong lộ trình/ : /Real-device testing is on the roadmap/);
  });

  test(`${lang}: the roadmap is a plan, real-device testing first`, () => {
    const items = between(page, '<ol class="roadmap', '</ol>').match(/<li>[\s\S]*?<\/li>/g) ?? [];
    assert.equal(items.length, 4);
    assert.match(items[0], lang === 'vi' ? /Kiểm thử trên thiết bị thật[\s\S]*badge-next/ : /Real-device testing[\s\S]*badge-next/);
    for (const li of items.slice(1)) assert.match(li, /<span class="badge badge-planned">(Planned|Dự kiến)<\/span>/);
  });
}

test('the two pages carry the same links, figures and structure', () => {
  assert.deepEqual(outbound(html.vi), outbound(html.en));
  assert.ok(figures(html.en).length >= 13, 'the fact lists are missing figures');
  assert.deepEqual(figures(html.vi), figures(html.en));
  for (const tag of ['<article class="card card-lift project"', '<article class="card measure"', 'data-copy=', 'data-spot', 'class="chip', 'class="badge ', '<li>']) {
    assert.equal(html.vi.split(tag).length, html.en.split(tag).length, `${tag} differs`);
  }
});

test('numbers follow the reader’s language', () => {
  assert.match(visible(html.en), /0\.293 B/);
  assert.match(visible(html.vi), /0,293 B/);
  assert.ok(visible(html.en).includes(f.gc.frames.toLocaleString('en-US')));
  assert.ok(visible(html.vi).includes(f.gc.frames.toLocaleString('vi-VN')));
});

test('the facts come from their records', () => {
  assert.equal(f.gc.rows, 30);
  assert.ok(f.gc.worst < f.gc.gate && f.gc.gate === 0.5);
  assert.match(f.gc.pixi, /^8\.\d+\.\d+$/);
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
