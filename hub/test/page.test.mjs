// Copyright (c) 2026 Le Nhon Studio <contact@lenhon.dev> — MIT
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
const { facts, zeroGc, previewGc } = await load('../src/facts.ts');
const { copy } = await load('../src/content.ts');

const f = facts();
const html = { en: renderPage('en', f), vi: renderPage('vi', f) };
const benchmark = readFileSync(src('../../benchmarks/zero-gc.md'), 'utf8');
const vkBenchmark = readFileSync(src('../../benchmarks/zero-gc-van-kiem.md'), 'utf8');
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
/** The VFX Store card, from its <article> on: the clip comes before the title. */
const vfxCard = page => (section(page, 'work').match(/<article class="card card-lift project"[\s\S]*?<\/article>/g) ?? []).find(a => /class="project-title">VFX Store/.test(a)) ?? '';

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

  test(`${lang}: the founder is named as the language writes it, with the role the studio backs`, () => {
    const name = { en: 'Le Nhon', vi: 'Lê Nhơn' }[lang], other = { en: 'Lê Nhơn', vi: 'Le Nhon' }[lang];
    // Le Nhon Studio is the studio's name in both languages, so it is left out before looking for the other spelling.
    const body = visible(page).replaceAll('Le Nhon Studio', '');
    assert.ok(new RegExp(`<title>${name} · `).test(page), 'the title does not open with the name');
    assert.ok(page.includes(`<meta name="author" content="${name}">`));
    assert.ok(page.includes(`<span class="byline-name">${name}</span>`), 'the hero does not name the founder');
    assert.ok(page.includes(`<h2 id="about-title" class="section-title">${name}</h2>`), 'the About heading is not the name');
    assert.ok(body.includes(`© 2026 ${name}`), 'the footer does not credit the name');
    assert.ok(!body.includes(other), `the visible page uses the other language's spelling, ${other}`);
    const graph = JSON.parse(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/.exec(page)[1])['@graph'];
    const person = graph.find(n => n['@type'] === 'Person'), studio = graph.find(n => n['@type'] === 'Organization');
    assert.equal(person.name, name); assert.deepEqual(person.alternateName, [other, 'Nhon Le']);
    assert.ok(!/Thanh/.test(page), 'the page uses a name the founder did not ask for');
    assert.equal(person.jobTitle, 'Technical Founder & Lead Architect');
    assert.equal(studio.name, 'Le Nhon Studio'); assert.equal(person.worksFor['@id'], studio['@id']); assert.equal(studio.founder['@id'], person['@id']);
    assert.ok(!/graphics engineer|technical artist|kỹ sư đồ họa|kỹ sư đồ hoạ/i.test(page), 'a job title the work does not back came back');
  });

  test(`${lang}: the page says AI agents do the production work and the founder signs off`, () => {
    const c = copy(lang, f, links);
    assert.match(c.hero.lede, /AI agent/); assert.match(c.description, /AI agent/);
    assert.match(c.about.paragraphs.join(' '), lang === 'en' ? /AI agents write the code[\s\S]*nothing ships without passing the gates and my review/ : /AI agent viết code[\s\S]*không gì được phát hành nếu chưa qua các cổng và chưa được tôi duyệt/);
    const studio = section(page, 'studio');
    assert.equal((studio.match(/<li class="card agent/g) ?? []).length, 3);
    assert.equal((studio.match(/class="card agent agent-human"/g) ?? []).length, 1, 'one human architect');
    for (const agent of ['Devin', 'Dot']) assert.ok(visible(studio).includes(agent), `${agent} is missing`);
    assert.equal((between(studio, '<ol class="flow">', '</ol>').match(/<li>/g) ?? []).length, 4);
  });

  test(`${lang}: no claim the code does not back`, () => {
    const text = visible(page);
    // 8 view directions, not 16. No audio buffer pool or named sync protocol exists. Preflight checks footing and seams, not watertightness.
    assert.ok(!/\b16 (directions|views|hướng)|AAA|SFX Sync Protocol|buffer pool|watertight|kín nước/i.test(text), 'a claim without code behind it');
    // Zero bytes per frame is claimed only for the hit-stop clock: the whole runtime is reported as its measured range.
    const zero = [...text.matchAll(/(?<![\d.,])0 B (per frame|mỗi khung hình)/g)];
    assert.equal(zero.length, 1, 'a zero-allocation claim outside the hit-stop row');
    assert.ok(text.includes(lang === 'en' ? 'Hit-stop clock: 0 B per frame' : 'Đồng hồ hit-stop: 0 B mỗi khung hình'));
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
    // value before label in the markup too, so the hero stat reads "45 packs, 308+ samples across 7 collections"
    assert.ok(visible(between(page, '<ul class="stats', '</ul>')).includes(line), `the hero stats lost "${line}"`);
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

  test(`${lang}: private repositories are named, labelled and never linked`, () => {
    assert.ok(!/href="[^"]*(?:iso-prop-tile-baker|pixijs-vfx-factory|isobaker\.pages\.dev)/.test(page), 'a private repository or its preview is linked');
    const repos = between(section(page, 'work'), '<ul class="repos">', '</ul>\n');
    const rows = repos.match(/<li>[\s\S]*?<\/li>/g) ?? [];
    assert.equal(rows.length, 3);
    const byName = name => rows.find(r => r.includes(`<span class="repo-name">${name}`)) ?? '';
    assert.match(byName('pixijs-skill-vfx'), /<a href="https:\/\/github\.com\/lenhonbp\/pixijs-skill-vfx" class="card repo"/);
    assert.match(byName('pixijs-skill-vfx'), /badge-mit/);
    for (const name of ['pixijs-vfx-factory', 'iso-prop-tile-baker']) {
      const row = byName(name);
      assert.match(row, /class="card repo repo-private"/, `${name} is not shown as private`);
      assert.match(row, /class="badge badge-private"/);
      assert.ok(!row.includes('<a '), `${name} links somewhere`);
    }
    // the founder's offer to reviewers, in the founder's words, pointing at Contact
    const access = between(section(page, 'work'), '<p class="repo-access">', '</p>');
    assert.equal(visible(access).trim(), lang === 'en'
      ? 'Evaluation committees may request read-only access to private production repositories by contacting contact@lenhon.dev'
      : 'Hội đồng xét duyệt có thể yêu cầu cấp quyền đọc mã nguồn qua contact@lenhon.dev');
    assert.match(access, /<a href="mailto:contact@lenhon\.dev">contact@lenhon\.dev<\/a>/);
  });

  test(`${lang}: no link-shortener address, the Showcase Runner included`, () => {
    assert.ok(!/view-link\.cx|N5f8zBEVd00|UUM10ah26KU|A94OKRFVASJ/.test(page), 'a view-link.cx address is linked');
  });

  test(`${lang}: the VFX work says it is in development and what it aims for`, () => {
    const card = vfxCard(page);
    assert.match(card, lang === 'vi' ? /class="badge badge-dev">[\s\S]*?Đang phát triển</ : /class="badge badge-dev">[\s\S]*?In active development</);
    assert.ok(visible(card).includes(lang === 'vi' ? 'Mục tiêu: chạy zero-GC trên PixiJS 7 và 8' : 'Target: zero-GC execution on PixiJS 7 and 8'));
    assert.ok(visible(card).includes(n(Number(f.gc.worst.toFixed(3)))) || visible(card).includes(f.gc.worst.toLocaleString(locale[lang], { minimumFractionDigits: 3 })), 'the target lost the measurement so far');
  });

  test(`${lang}: the VFX card plays the studio skill's clip, with its badge pointing at the evidence`, () => {
    const pv = f.preview, card = vfxCard(page);
    const video = /<video ([^>]+)>([\s\S]*?)<\/video>/.exec(card);
    assert.ok(video, 'the VFX card has no clip');
    assert.equal((page.match(/<video /g) ?? []).length, 1, 'one clip on the page, on the VFX card');
    assert.match(video[1], /^data-clip muted loop playsinline preload="none" /, 'the clip must stay muted, looping, inline and unloaded until main.ts plays it');
    assert.ok(video[1].includes(`width="${pv.width}" height="${pv.height}" poster="${pv.files.poster.path}"`), 'the clip lost its size or poster');
    const sources = [...video[2].matchAll(/<source src="([^"]+)" type="([^"]+)">/g)].map(m => [m[1], m[2]]);
    assert.deepEqual(sources, [[pv.files.mp4.path, 'video/mp4'], [pv.files.webm.path, 'video/webm']], 'H.264 first, then VP9');
    assert.ok(video[1].includes(`aria-label="${pv.name[lang]}:`), 'the clip has no description for screen readers');
    // the clip is the store's own page for the skill, recorded as the store serves it
    assert.equal(pv.store.page, `/${pv.skill}/`); assert.equal(pv.store.format, 'lenhon-vfx-staged-preview');
    // the badge is built from the records: the chip from the device string, the frame rate from the device run, and Zero-GC only
    // while the run of the clip's own code (benchmarks/zero-gc-van-kiem.md) is a PASS
    assert.equal(pv.badge.chip, 'A15'); assert.equal(pv.badge.fps, f.factory.device.latestRun.fps);
    // Proof-first: no "A15 Verified" until the run's telemetry JSON is in the repository; the founder's report is not enough.
    assert.equal(pv.badge.deviceVerified, false, 'the device run has no telemetry JSON in this repository yet');
    assert.ok(!page.includes('A15 Verified'), 'the page claims A15 Verified without the A15 telemetry JSON');
    assert.equal(pv.gc.pass, /\*\*Result: PASS/.test(vkBenchmark));
    assert.ok(card.includes(`<a class="badge badge-free clip-badge" href="#standards">⭐ ${pv.gc.pass ? 'Chromium Zero-GC Verified (A15 Hardware Telemetry Pending)' : 'A15 Hardware Telemetry Pending'}</a>`), 'the badge lost its text or its link to the evidence');
    if (!pv.gc.pass) assert.ok(!card.includes('Zero-GC'), 'the clip claims zero-GC while its own run does not pass');
    // The card's zero-GC target speaks for the .vfxb packs it measures, and says where the clip's own skill stands.
    const note = between(card, '<p class="target-note">', '</p>');
    assert.ok(note.includes('.vfxb') && note.includes(lang === 'vi' ? pv.name.vi : pv.name.en), 'the target note no longer says what it measures');
    assert.ok(note.includes(pv.gc.pass ? (lang === 'vi' ? 'dưới ngưỡng' : 'under the gate') : (lang === 'vi' ? 'chưa đạt' : 'not there yet')), 'the target note hides how the clip\'s skill measures');
    // and the evidence the badge links to says how the clip's code did, either way
    assert.ok(visible(section(page, 'standards')).includes(pv.gc.source), "Standards lost the zero-GC run of the clip's code");
    const caption = visible(between(card, '<figcaption', '</figcaption>'));
    assert.ok(caption.includes(pv.name.vi), 'the caption lost the skill name');
    if (lang === 'en') assert.ok(caption.includes(pv.name.en));
    assert.ok(caption.includes(`${n(pv.hitStopMs)} ms`), 'the caption lost the hit-stop');
    assert.ok(caption.includes(lang === 'vi' ? 'chưa có bản tải về' : 'not a download yet'), 'the clip reads as a downloadable effect');
    assert.ok(caption.includes('vfx.lenhon.dev'), 'the caption does not say where the clip was recorded');
    // motion over 5 s can be stopped (WCAG 2.2.2): the script shows a button that pauses and plays it, named in the page's language
    const [pause, play] = lang === 'vi' ? ['Tạm dừng clip', 'Phát clip'] : ['Pause the clip', 'Play the clip'];
    assert.ok(card.includes(`<button type="button" class="clip-toggle" data-clip-toggle data-pause="${pause}" data-play="${play}" aria-label="${pause}" hidden>`), 'the clip has no pause button');
  });

  test(`${lang}: the Showcase Runner opens the store on the clip's skill and aim, or another direct address when one is set`, () => {
    const label = lang === 'vi' ? 'Mở Showcase Runner' : 'Launch Showcase Runner', aim = f.preview.aim ? `?aim=${f.preview.aim}` : '';
    assert.ok(vfxCard(page).includes(`<a href="https://vfx.lenhon.dev/${f.preview.skill}/${aim}" class="btn btn-primary" target="_blank" rel="noopener">${label}`), 'the runner is not the first button, on the skill\'s store page');
    assert.deepEqual(copy(lang, f, links).work.vfx.links[0], [label, `v${f.preview.skill}/${aim}`]);
    assert.deepEqual(copy(lang, f, { ...links, runner: 'https://runner.example' }).work.vfx.links[0], [label, `https://runner.example?skill=${f.preview.skill}`]);
  });

  test(`${lang}: licences are stated as they are`, () => {
    const text = visible(page);
    assert.match(text, /Isobaker Asset License v1\.0/);
    assert.match(visible(between(section(page, 'work'), 'VFX Store', '<ul class="repos">')), /MIT/);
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
    // what is not measured yet, next to the numbers, and the lab caveat under the hero figures
    assert.match(section(page, 'standards'), /<div class="callout">/);
    const note = visible(between(page, '<p class="stats-note">', '</p>'));
    assert.ok(note.includes(f.gc.browser) && note.includes('SwiftShader'), 'the hero note must name the lab environment');
    assert.ok(note.includes(f.factory.device.device), 'the hero note must name the test phone');
    for (const skill of f.factory.device.latestRun.skills[lang]) assert.ok(note.includes(skill), `the hero note must name ${skill}`);
  });

  test(`${lang}: device results are labelled apart from lab results, with the run, its date and its evidence`, () => {
    const cards = section(page, 'standards').match(/<article class="card standard"[\s\S]*?<\/article>/g) ?? [];
    assert.equal(cards.length, 3);
    const [device, audio, hybrid] = cards;
    const dev = f.factory.device, { firstRun: first, latestRun: latest } = dev;
    assert.equal(latest.passed, true); assert.equal(first.passed, false);
    assert.match(device, /class="badge badge-device"/);
    const text = visible(device);
    for (const part of [dev.device, dev.browser, n(dev.runSeconds), n(dev.spikeGateMs), n(dev.driftGateMs), ...latest.skills[lang], ...first.spikesMs.map(n)]) assert.ok(text.includes(part), `the device card lost ${part}`);
    // what is not known is said: the OS version, and that the run file is not published
    assert.match(text, lang === 'vi' ? /Hệ điều hành iOS, chưa ghi lại phiên bản/ : /OS iOS, version not recorded/);
    assert.match(text, lang === 'vi' ? /Báo cáo của nhà sáng lập\. File JSON của lần chạy chưa được công bố\./ : /Founder[’']s report\. The run[’']s JSON file is not published yet\./);
    // no drift figure until the run file is in the repository
    assert.ok(!/\d ms (audio-visual )?drift|drift (of )?[\d.,]+ ms|lệch hình-tiếng [\d.,]+ ms/.test(text), 'a drift figure without its run file');
    assert.ok(!/0[.,]018/.test(visible(page)), 'a figure the founder could not place reached the page');
    assert.match(audio, /class="badge badge-lab"/);
    for (const part of ['LUFS', 'dBTP', n(f.factory.audio.preRollMs), n(dev.audioOffsetMs, 2)]) assert.ok(visible(audio).includes(part), `the audio card lost ${part}`);
    assert.ok(f.factory.audio.truePeakDbtp.every(x => x <= f.factory.audio.peakGateDbtp));
    assert.match(hybrid, /class="badge badge-live"/);
    // the other effects have not run the device gate, and the page says so
    assert.match(visible(between(section(page, 'standards'), '<div class="callout">', '</div></div>')), lang === 'vi' ? /Cổng trên thiết bị cho các hiệu ứng còn lại/ : /The device gate for the other effects/);
  });

  test(`${lang}: the pipeline shows five gates on the canonical camera, with the codes that enforce them`, () => {
    const stages = section(page, 'pipeline').match(/<li class="card stage"[\s\S]*?<\/ul>\s*<\/div>\s*<\/li>/g) ?? [];
    assert.equal(stages.length, 5);
    for (const g of stages) assert.ok((between(g, '<ul class="stage-checks">', '</ul>').match(/<li>/g) ?? []).length >= 2, 'a gate without its checks');
    assert.ok(visible(stages[2]).includes(n(35.264)) && /45°/.test(visible(stages[2])), 'gate 3 lost the camera pitch or yaw');
    assert.match(stages[3], /VRAM_BUDGET/);
    assert.ok(visible(stages[3]).includes(n(f.vram.budgetBytes)), 'gate 4 lost the byte budget');
    assert.match(stages[4], /bench:zero-gc/);
  });

  test(`${lang}: infrastructure names the compute it asks for and what it would deliver`, () => {
    const text = visible(section(page, 'infrastructure'));
    for (const part of ['Cloud Run', 'Compute Engine', 'T4', 'L4', 'A100', 'WebGPU', 'WGSL']) assert.ok(text.includes(part), `infrastructure lost ${part}`);
    assert.equal((between(section(page, 'infrastructure'), '<ul class="deliverables-list">', '</ul>').match(/<li>/g) ?? []).length, 4);
  });

  test(`${lang}: the roadmap is a plan, the device gate for every effect first`, () => {
    const items = between(page, '<ol class="roadmap', '</ol>').match(/<li>[\s\S]*?<\/li>/g) ?? [];
    assert.equal(items.length, 5);
    assert.match(items[0], lang === 'vi' ? /Cổng thiết bị cho mọi hiệu ứng[\s\S]*badge-next/ : /Device gate for every effect[\s\S]*badge-next/);
    for (const li of items.slice(1)) assert.match(li, /<span class="badge badge-planned">(Planned|Dự kiến)<\/span>/);
  });
}

test('the two pages carry the same links, figures and structure', () => {
  assert.deepEqual(outbound(html.vi), outbound(html.en));
  assert.ok(figures(html.en).length >= 10, 'the fact lists are missing figures');
  assert.deepEqual(figures(html.vi), figures(html.en));
  for (const tag of ['<article class="card card-lift project"', '<article class="card measure"', '<article class="card standard"', 'class="card stage"', 'class="card repo', 'class="card agent', 'data-copy=', 'data-spot', 'class="chip', 'class="badge ', '<li>']) {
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
  assert.ok(f.gc.best <= f.gc.worst && f.gc.zeroRows <= f.gc.rows);
  assert.equal(f.factory.hitStop.bytesPerFrame, 0);
  assert.ok(f.factory.device.firstRun.spikesMs.every(ms => ms >= f.factory.device.spikeGateMs), 'a recorded spike under the gate would not explain the failed run');
  assert.ok(f.factory.device.latestRun.date > f.factory.device.firstRun.date);
});

test('previewGc reads the clip code\'s run as it is, and refuses one whose rows and result disagree', () => {
  const pg = previewGc(vkBenchmark);
  assert.equal(pg.casts.length, Number(/of (\d+) rows/.exec(vkBenchmark)[1]));
  assert.ok(pg.best <= pg.worst && pg.frames > 0 && /^\d{4}-\d{2}-\d{2}$/.test(pg.date));
  assert.throws(() => previewGc(vkBenchmark.replace(/\*\*Result: (PASS|FAIL)/, (_, r) => `**Result: ${r === 'PASS' ? 'FAIL' : 'PASS'}`)), /disagree/);
  assert.throws(() => previewGc(vkBenchmark.replace(/\| (PASS|FAIL) \|$/m, (_, r) => `| ${r === 'PASS' ? 'FAIL' : 'PASS'} |`)), /disagree/);
  assert.throws(() => previewGc(vkBenchmark.replace(/worst [\d.]+ B\/frame/, 'worst 0.001 B/frame')), /worst row/);
});

test('zeroGc refuses a benchmark that did not pass', () => {
  assert.equal(zeroGc(benchmark).rows, f.gc.rows);
  assert.throws(() => zeroGc(benchmark.replace('**Result: PASS', '**Result: FAIL')), /does not record a PASS/);
  assert.throws(() => zeroGc(benchmark.replace(/\*\*Result: PASS \((\d+) rows\)\*\*/, (_, n) => `**Result: PASS (${Number(n) + 1} rows)**`)), /PASS rows/);
  const row = benchmark.match(/^\| \d+ \| [\w@.-]+\.vfxb \| \d+ \| ([\d.]+) B\/frame \|.*\| PASS \|$/m);
  assert.throws(() => zeroGc(benchmark.replace(row[0], row[0].replace(`${row[1]} B/frame`, '0.9 B/frame'))), /over the gate/);
  assert.throws(() => zeroGc(benchmark.replace('(headless, SwiftShader WebGL)', '')), /run header/);
});
