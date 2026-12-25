// Copyright (c) 2026 Le Nhon Studio — MIT
// npm run check:showcase: the built page holds clips, posters, names and its own page code, and nothing of how the effects are made.
import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, readdirSync, rmSync, statSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, relative } from 'node:path';
import test, { after } from 'node:test';
import { crc32 } from 'node:zlib';
import { GONE, REPO, SITE, buildSite, licencePage, readClips, readPacks } from '../build.mjs';
import { filesOf, filmFault, readRelease } from '../release.mjs';
import { howTo, zip } from '../src/zip.js';

const out = mkdtempSync(join(tmpdir(), 'showcase-')); after(() => rmSync(out, { recursive: true, force: true }));
const PACKS = 'https://packs.example/v1', LIGHT = 'https://light.example/v1';
const clips = readClips(), shown = buildSite(out, clips, { packs: `${PACKS}/`, light: `${LIGHT}/` }), here = new URL('../', import.meta.url).pathname;
const walk = dir => readdirSync(dir, { withFileTypes: true }).flatMap(e => (e.isDirectory() ? walk(join(dir, e.name)) : [join(dir, e.name)])), files = walk(out).map(f => relative(out, f));
const read = (...path) => readFileSync(join(out, ...path), 'utf8'), data = html => JSON.parse(/id="clips">([^<]*)</.exec(html)[1]), words = html => html.replace(/<[^>]*>/g, ' ').replaceAll('&quot;', '"').replace(/\s+/g, ' ').trim();

test('every effect has its film, pictures and page, and nothing lies about unused', () => {
  assert.ok(clips.length > 0); assert.equal(shown.length, clips.length);
  assert.deepEqual(readdirSync(join(here, 'pictures')).sort(), clips.flatMap(c => [`${c.id}.webp`, `${c.id}-960.webp`, `${c.id}-tile.webp`, `${c.id}.jpg`]).sort()); assert.deepEqual(Object.keys(JSON.parse(readFileSync(join(here, 'pictures.json'), 'utf8'))).sort(), clips.map(c => c.id).sort());
  for (const c of shown) {
    const page = read(c.id, 'index.html'); assert.ok(page.includes(`<link rel="canonical" href="${SITE}/${c.id}/">`)); assert.ok(page.includes(`property="og:image" content="${SITE}${c.share}"`)); assert.ok(page.includes(`content="${c.film}"`)); assert.ok(page.includes(`<h1 id="now">${c.en}</h1>`)); assert.equal(page.split('<h1').length, 2); assert.equal(page.split(`data-id="${c.id}"`).length, 2);
    for (const [suffix, most] of [['', 120_000], ['-960', 60_000], ['-tile', 36_000]]) { const p = readFileSync(join(here, 'pictures', `${c.id}${suffix}.webp`)); assert.equal(p.toString('latin1', 8, 12), 'WEBP'); assert.ok(p.length < most, `${c.id}${suffix}: ${p.length} bytes`); }
  }
});
test('the release named in git is one address, and every film, pack and sound is asked for there', () => {
  const live = readRelease(); assert.match(live.base, /^https:.*\/\d+\.\d+\.\d+$/); const known = readPacks(clips), told = data(read('index.html')); assert.equal(told.films, PACKS); assert.equal(told.light, LIGHT);
  for (const c of told.clips) { const list = filesOf(known.get(c.id)); assert.equal(`${c.id}/${c.id}.mp4`, list.at(-1)); assert.deepEqual([...c.turns.map(d => `${c.id}/${c.id}${d ? `@${d}` : ''}.vfxb`), `${c.id}/${c.id}.mp3`], list.slice(0, -1)); assert.equal(c.bytes, known.get(c.id).bytes); assert.ok(Math.abs(c.seconds * 1000 - known.get(c.id).ms) < 600, `${c.id}: film and pack are not the same effect`); }
  const alone = mkdtempSync(join(tmpdir(), 'showcase-')); try { buildSite(alone, clips.slice(0, 2), { packs: PACKS, light: '' }); assert.equal(data(readFileSync(join(alone, 'index.html'), 'utf8')).light, undefined); } finally { rmSync(alone, { recursive: true, force: true }); }
});
test('the lighter films are listed one for one, and are lighter', () => {
  const light = JSON.parse(readFileSync(join(here, 'light.json'), 'utf8')); assert.deepEqual(Object.keys(light), clips.map(c => c.id)); for (const f of Object.values(light)) { assert.match(f.sha256, /^[0-9a-f]{64}$/); assert.ok(f.bytes > 100_000 && f.bytes < 1_500_000); }
});
test('the logo is the one of lenhon.dev, in the header and the footer of every page and in the tab', () => {
  const hub = f => readFileSync(new URL(`../../hub/public/${f}`, import.meta.url)); for (const f of ['favicon-ln.svg', 'favicon-ln-32.png', 'apple-touch-icon-ln.png']) assert.ok(hub(f).equals(readFileSync(join(out, f))), f);
  const mark = /<path[^>]*>/.exec(hub('favicon-ln.svg'))[0]; for (const f of files.filter(f => f.endsWith('.html'))) { const html = read(f); assert.equal(html.split(mark).length, 3, f); assert.ok(html.includes('href="/favicon-ln.svg"'), f); }
});
test('a film that a phone would not play is refused', () => {
  const box = (type, ...parts) => { const body = Buffer.concat(parts), head = Buffer.alloc(8); head.writeUInt32BE(body.length + 8); head.write(type, 4, 'latin1'); return Buffer.concat([head, body]); }, words = (...n) => { const b = Buffer.alloc(n.length * 4); n.forEach((v, i) => b.writeUInt32BE(v, i * 4)); return b; }, text = t => Buffer.from(t, 'latin1');
  const track = (kind, codec, scale, long, frames) => box('trak', box('mdia', box('mdhd', words(0, 0, 0, scale, long, 0)), box('hdlr', words(0, 0), text(kind)), box('minf', box('stbl', box('stsd', words(0, 1, 8), text(codec)), box('stsz', words(0, 0, frames)))))), film = ({ codec = 'avc1', frames = 120, late = false } = {}) => { const list = [box('moov', track('vide', codec, 600, 1200, frames), track('soun', 'mp4a', 48000, 96000, 90)), box('mdat', words(1))]; return Buffer.concat(late ? list.reverse() : list); };
  assert.equal(filmFault(film(), 2), null); assert.match(filmFault(film({ codec: 'hvc1' }), 2), /H\.264/); assert.match(filmFault(film({ frames: 60 }), 2), /60 frames/); assert.match(filmFault(film({ late: true }), 2), /index/); assert.match(filmFault(film(), 3), /long/);
});
test('the page gives away names and films, never how an effect is made', () => {
  for (const f of files) assert.match(f, /(?:\.(?:html|css|js|webp|woff2|svg|png|jpg|ico|txt|xml)|^_headers|^_redirects)$/, `${f} has no place on this page`);
  const SECRET = /\.vfx[a-z]\b|sourceMappingURL|gl_(?:Position|FragColor)|precision (?:high|medium|low)p|uniform\s+\w+\s+u[A-Z]|WebGL|createShader|drawArrays|pixi|\/home\/|\/Users\/|\b[0-9a-f]{40}\b/i;
  for (const f of files.filter(f => /\.(?:html|css|js|txt|xml|svg)$|^_/.test(f))) { const text = readFileSync(join(out, f), 'utf8').replaceAll(REPO, '').replaceAll('frame packs (.vfxb)', '').replaceAll('khung hình (.vfxb)', '').replace(/@lenhonbp\/pixijs-vfx-runtime|npm install \S+ pixi\.js|`\.?\S*\.vfxb`|\.vfxb/g, ''); const m = SECRET.exec(text); assert.ok(!m, `${f}: ${m && text.slice(Math.max(0, m.index - 40), m.index + 40)}`); }
  for (const f of files.filter(f => /\.(?:webp|jpg)$/.test(f))) assert.ok(!/\/home\/|\/Users\/|lenhonbp|<x:xmpmeta/.test(readFileSync(join(out, f)).toString('latin1')), `${f} carries a note`);
});
test('scripts and styles come from the page itself, and links to the effects that are gone lead home', () => {
  const rules = read('_headers'), from = 'https://packs.example https://light.example'; assert.ok(rules.includes(`media-src 'self' ${from};`)); assert.ok(rules.includes(`connect-src 'self' https://cloudflareinsights.com ${from};`)); assert.ok(!/unsafe|blob:/.test(rules));
  for (const f of files.filter(f => f.endsWith('.html'))) { const html = read(f); assert.ok(!/ style=|<script>|<style/.test(html), f); assert.ok(!/%[A-Z]+%/.test(html), f); for (const [, path] of html.matchAll(/(?:src|href)="\/([^"]+\.\w+)"/g)) assert.ok(statSync(join(out, path)).size > 0, path); }
  const redirects = read('_redirects'); for (const id of GONE) { assert.ok(redirects.includes(`/${id}/* / 302`)); assert.ok(!clips.some(c => c.id === id)); }
});
test('the licence is on a page of its own, word for word, and one press away from every effect', () => {
  const source = readFileSync(join(here, 'PACK-LICENSE.txt'), 'utf8'), plain = source.replace(/^(\d+)\. /gm, '').replace(/^-{20,}$/m, ' ').replace(/\s+/g, ' ').trim();
  assert.equal(words(licencePage(source)), plain); assert.ok(words(read('licence/index.html')).includes(plain)); assert.equal(read('licence.txt'), source); for (const c of clips) assert.ok(read(c.id, 'index.html').includes('href="/licence/"'));
});
test('the page asks for no film before somebody wants one', () => {
  const html = read('index.html'); assert.ok(/<video id="film"[^>]*preload="none"/.test(html)); assert.ok(!/<video id="film"[^>]*(?:src|autoplay)/.test(html)); assert.equal(html.replace(/<noscript>.*?<\/noscript>/g, '').split('<video').length, 2);
  const size = f => statSync(join(out, f)).size; assert.ok(files.filter(f => /\.js$/.test(f)).reduce((a, f) => a + size(f), 0) < 16_000); assert.ok(size(files.find(f => /style\./.test(f))) < 16_000);
});
test('a downloaded pack is a zip that opens, and says how to play it', async () => {
  assert.match(howTo(data(read('index.html')).clips[0]), /VfxPlayer/);
  const files = [['a/one.txt', new TextEncoder().encode('một')], ['a/two.bin', Uint8Array.from({ length: 300 }, (_, i) => i & 255)]], b = Buffer.from(await zip(files).arrayBuffer()), end = b.length - 22; assert.equal(b.readUInt32LE(end), 0x06054b50); assert.equal(b.readUInt16LE(end + 10), 2);
  let at = b.readUInt32LE(end + 16); for (const [name, bytes] of files) { assert.equal(b.readUInt32LE(at), 0x02014b50); const n = b.readUInt16LE(at + 28), local = b.readUInt32LE(at + 42); assert.equal(b.toString('utf8', at + 46, at + 46 + n), name); assert.equal(b.readUInt32LE(local), 0x04034b50); const from = local + 30 + n, got = b.subarray(from, from + bytes.length); assert.deepEqual([...got], [...bytes]); assert.equal(b.readUInt32LE(at + 16), crc32(bytes) >>> 0); at += 46 + n; }
});
