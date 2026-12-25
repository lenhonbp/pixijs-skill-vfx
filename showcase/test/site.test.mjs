// Copyright (c) 2026 Le Nhon Studio — MIT
// npm run check:showcase: the built page holds clips, posters, names and its own page code, and nothing of how the effects are made.
import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, readdirSync, rmSync, statSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, relative } from 'node:path';
import test, { after } from 'node:test';
import { crc32 } from 'node:zlib';
import { GONE, SITE, buildSite, readClips, readPacks } from '../build.mjs';
import { filesOf, filmFault, readRelease } from '../release.mjs';
import { zip } from '../src/zip.js';

const out = mkdtempSync(join(tmpdir(), 'showcase-')); after(() => rmSync(out, { recursive: true, force: true }));
const PACKS = 'https://packs.example/v1';
const clips = readClips(), shown = buildSite(out, clips, `${PACKS}/`), here = new URL('../', import.meta.url).pathname;
const walk = dir => readdirSync(dir, { withFileTypes: true }).flatMap(e => (e.isDirectory() ? walk(join(dir, e.name)) : [join(dir, e.name)])), files = walk(out).map(f => relative(out, f));
const packUrl = new Function(`${/export (const packUrl = .*;)/.exec(readFileSync(new URL('../src/stage.js', import.meta.url), 'utf8'))[1]} return packUrl;`)();

test('every clip has its film, poster and page, and nothing lies about unused', () => {
  assert.ok(clips.length > 0); assert.equal(shown.length, clips.length);
  assert.deepEqual(readdirSync(join(here, 'clips')).sort(), clips.map(c => `${c.id}.webp`).sort());
  for (const c of shown) { const page = readFileSync(join(out, c.id, 'index.html'), 'utf8'); assert.ok(page.includes(`<link rel="canonical" href="${SITE}/${c.id}/">`)); assert.ok(page.includes(`content="${SITE}${c.poster}"`)); assert.ok(page.includes(`content="${c.film}"`)); }
});
test('the release named in git is one address, and every film, pack and sound is asked for there', () => {
  const live = readRelease(); assert.match(live.base, /^https:.*\/\d+\.\d+\.\d+$/); const known = readPacks(clips);
  for (const c of shown) { assert.equal(c.film, `${PACKS}/${filesOf(known.get(c.id)).at(-1)}`); assert.equal(packUrl(PACKS, c.id, 0), `${PACKS}/${c.id}/${c.id}.vfxb`); for (const d of known.get(c.id).directions) assert.ok(filesOf(known.get(c.id)).includes(packUrl('', c.id, d).slice(1)), `${c.id} ${d}`); }
  for (const c of clips) { const poster = readFileSync(join(here, 'clips', `${c.id}.webp`)); assert.equal(poster.toString('latin1', 8, 12), 'WEBP'); assert.ok(poster.length < 200_000); }
});
test('a film that a phone would not play is refused', () => {
  const box = (type, ...parts) => { const body = Buffer.concat(parts), head = Buffer.alloc(8); head.writeUInt32BE(body.length + 8); head.write(type, 4, 'latin1'); return Buffer.concat([head, body]); }, words = (...n) => { const b = Buffer.alloc(n.length * 4); n.forEach((v, i) => b.writeUInt32BE(v, i * 4)); return b; }, text = t => Buffer.from(t, 'latin1');
  const track = (kind, codec, scale, long, frames) => box('trak', box('mdia', box('mdhd', words(0, 0, 0, scale, long, 0)), box('hdlr', words(0, 0), text(kind)), box('minf', box('stbl', box('stsd', words(0, 1, 8), text(codec)), box('stsz', words(0, 0, frames)))))), film = ({ codec = 'avc1', frames = 120, late = false } = {}) => { const list = [box('moov', track('vide', codec, 600, 1200, frames), track('soun', 'mp4a', 48000, 96000, 90)), box('mdat', words(1))]; return Buffer.concat(late ? list.reverse() : list); };
  assert.equal(filmFault(film(), 2), null); assert.match(filmFault(film({ codec: 'hvc1' }), 2), /H\.264/); assert.match(filmFault(film({ frames: 60 }), 2), /60 frames/); assert.match(filmFault(film({ late: true }), 2), /index/); assert.match(filmFault(film(), 3), /long/);
});
test('the page gives away names and films, never how an effect is made', () => {
  for (const f of files) assert.match(f, /(?:\.(?:html|css|js|webp|woff2|svg|png|jpg|txt|xml)|^_headers|^_redirects)$/, `${f} has no place on this page`);
  const SECRET = /\.vfx[a-z]\b|sourceMappingURL|gl_(?:Position|FragColor)|precision (?:high|medium|low)p|uniform\s+\w+\s+u[A-Z]|WebGL|createShader|drawArrays|pixi|\/home\/|\/Users\/|\b[0-9a-f]{40}\b/i;
  for (const f of files.filter(f => /\.(?:html|css|js|txt|xml|svg)$|^_/.test(f) && !/\/stage\./.test(f))) { const text = readFileSync(join(out, f), 'utf8').replaceAll('https://github.com/lenhonbp/pixijs-skill-vfx', '').replaceAll('frame packs (.vfxb)', '').replaceAll('khung hình (.vfxb)', ''); const m = SECRET.exec(text); assert.ok(!m, `${f}: ${m && text.slice(Math.max(0, m.index - 40), m.index + 40)}`); }
  for (const f of files.filter(f => /\.webp$/.test(f))) assert.ok(!/\/home\/|\/Users\/|lenhonbp|<x:xmpmeta/.test(readFileSync(join(out, f)).toString('latin1')), `${f} carries a note`);
});
test('scripts and styles come from the page itself, and links to the effects that are gone lead home', () => {
  const headers = readFileSync(join(out, '_headers'), 'utf8'); assert.ok(headers.includes("media-src 'self' https://packs.example;")); assert.ok(!headers.includes('unsafe'));
  const home = readFileSync(join(out, 'index.html'), 'utf8'); assert.ok(!/ style=|<script>|<style/.test(home)); for (const [, path] of home.matchAll(/(?:src|href)="\/([^"]+\.\w+)"/g)) assert.ok(statSync(join(out, path)).size > 0, path); assert.ok(!/%[A-Z]+%/.test(home));
  const redirects = readFileSync(join(out, '_redirects'), 'utf8'); for (const id of GONE) { assert.ok(redirects.includes(`/${id}/* / 302`)); assert.ok(!clips.some(c => c.id === id)); }
});
test('the page has the stage to play the packs on', () => {
  const at = dir => readFileSync(join(dir, 'index.html'), 'utf8'), data = html => JSON.parse(/id="clips">([^<]*)</.exec(html)[1]), full = at(out), { stage, clips: list } = data(full);
  assert.equal(stage.packs, PACKS); for (const id of ['try', 'floor', 'open', 'pad', 'strike', 'again', 'slow', 'loud', 'told', 'take', 'terms']) assert.equal(full.split(`id="${id}"`).length, 2, id); assert.ok(!/%[A-Z]+%/.test(full)); assert.ok(!/ style=|<script>|<style/.test(full));
  const names = ['floor', ...[0, 45, 90, 135, 180, 225, 270, 315].flatMap(a => [`guard-${a}`, `shadow-${a}`])].sort(); assert.deepEqual(Object.keys(stage.art).sort(), names); for (const p of [stage.script, ...Object.values(stage.art)]) assert.ok(statSync(join(out, p)).size > 0);
  const known = readPacks(clips); for (const c of list) { const p = known.get(c.id); assert.deepEqual(c.pack, p); assert.ok(Math.abs(c.seconds * 1000 - p.ms) < 600, `${c.id}: film and pack are not the same effect`); }
  const rules = readFileSync(join(out, '_headers'), 'utf8'); assert.ok(rules.includes("img-src 'self' blob:;")); assert.ok(rules.includes('connect-src \'self\' https://cloudflareinsights.com https://packs.example;')); assert.ok(!rules.includes('unsafe'));
  // The player is the public one and the stage is this page's own: nothing here knows how a pack is painted.
  const code = readFileSync(join(out, stage.script), 'utf8'), m = /sourceMappingURL|\/home\/|\/Users\//.exec(code); assert.ok(!m, m && code.slice(Math.max(0, m.index - 40), m.index + 40)); assert.ok(code.length < 800_000);
});
test('a downloaded pack is a zip that opens', async () => {
  const files = [['a/one.txt', new TextEncoder().encode('một')], ['a/two.bin', Uint8Array.from({ length: 300 }, (_, i) => i & 255)]], b = Buffer.from(await zip(files).arrayBuffer()), end = b.length - 22; assert.equal(b.readUInt32LE(end), 0x06054b50); assert.equal(b.readUInt16LE(end + 10), 2);
  let at = b.readUInt32LE(end + 16); for (const [name, bytes] of files) { assert.equal(b.readUInt32LE(at), 0x02014b50); const n = b.readUInt16LE(at + 28), local = b.readUInt32LE(at + 42); assert.equal(b.toString('utf8', at + 46, at + 46 + n), name); assert.equal(b.readUInt32LE(local), 0x04034b50); const from = local + 30 + n, got = b.subarray(from, from + bytes.length); assert.deepEqual([...got], [...bytes]); assert.equal(b.readUInt32LE(at + 16), crc32(bytes) >>> 0); at += 46 + n; }
});
