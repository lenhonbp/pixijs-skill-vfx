// Copyright (c) 2026 Le Nhon Studio — MIT
// npm run check:showcase: the built page holds clips, posters, names and its own page code, and nothing of how the effects are made.
import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, readdirSync, rmSync, statSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, relative } from 'node:path';
import test, { after } from 'node:test';
import { GONE, SITE, buildSite, readClips } from '../build.mjs';

const out = mkdtempSync(join(tmpdir(), 'showcase-')); after(() => rmSync(out, { recursive: true, force: true }));
const clips = readClips(), shown = buildSite(out, clips), here = new URL('../', import.meta.url).pathname;
const walk = dir => readdirSync(dir, { withFileTypes: true }).flatMap(e => (e.isDirectory() ? walk(join(dir, e.name)) : [join(dir, e.name)])), files = walk(out).map(f => relative(out, f));
const LARGEST = 25 * 1024 * 1024; // Cloudflare Pages takes no larger file

/** The boxes at the top of an mp4, and those inside the ones asked for. */
function boxes(b, from = 0, to = b.length) { const list = []; for (let at = from; at + 8 <= to;) { let size = b.readUInt32BE(at), head = 8; if (size === 1) { size = Number(b.readBigUInt64BE(at + 8)); head = 16; } if (!size) size = to - at; list.push({ type: b.toString('latin1', at + 4, at + 8), at: at + head, end: at + size }); at += size; } return list; }
const inside = (b, path) => path.reduce((all, type) => all.flatMap(x => boxes(b, x.at, x.end).filter(y => y.type === type)), [{ at: 0, end: b.length }]);

test('every clip has its film, poster and page, and nothing lies about unused', () => {
  assert.ok(clips.length > 0); assert.equal(shown.length, clips.length);
  assert.deepEqual(readdirSync(join(here, 'clips')).sort(), clips.flatMap(c => [`${c.id}.mp4`, `${c.id}.webp`]).sort());
  for (const c of shown) { const page = readFileSync(join(out, c.id, 'index.html'), 'utf8'); assert.ok(page.includes(`<link rel="canonical" href="${SITE}/${c.id}/">`)); assert.ok(page.includes(`content="${SITE}${c.poster}"`)); assert.ok(page.includes(`content="${SITE}${c.film}"`)); }
});
test('each film is H.264 that Safari plays at 60 frames a second, starts before it is whole, and fits the host', () => {
  for (const c of clips) {
    const b = readFileSync(join(here, 'clips', `${c.id}.mp4`)), top = boxes(b).map(x => x.type); assert.ok(b.length < LARGEST, `${c.id}: ${b.length} bytes`);
    assert.ok(top.indexOf('moov') < top.indexOf('mdat'), `${c.id}: the index must stand before the film`);
    const entries = inside(b, ['moov', 'trak', 'mdia', 'minf', 'stbl', 'stsd']).map(x => b.toString('latin1', x.at + 12, x.at + 16)).sort(); assert.deepEqual(entries, ['avc1', 'mp4a'], `${c.id}: ${entries}`);
    const tracks = inside(b, ['moov', 'trak', 'mdia']).map(m => { const at = t => boxes(b, m.at, m.end).find(x => x.type === t).at, h = at('mdhd'); return { kind: b.toString('latin1', at('hdlr') + 8, at('hdlr') + 12), scale: b.readUInt32BE(h + 12), length: b.readUInt32BE(h + 16), m }; });
    const film = tracks.find(t => t.kind === 'vide'), sizes = boxes(b, film.m.at, film.m.end).filter(x => x.type === 'minf').flatMap(x => boxes(b, x.at, x.end)).filter(x => x.type === 'stbl').flatMap(x => boxes(b, x.at, x.end)).find(x => x.type === 'stsz');
    const seconds = film.length / film.scale; assert.ok(Math.abs(b.readUInt32BE(sizes.at + 8) / seconds - 60) < 0.01, `${c.id}: not 60 frames a second`); assert.ok(Math.abs(seconds - c.seconds) < 0.06, `${c.id}: ${seconds} s, clips.json says ${c.seconds}`);
    const poster = readFileSync(join(here, 'clips', `${c.id}.webp`)); assert.equal(poster.toString('latin1', 8, 12), 'WEBP'); assert.ok(poster.length < 200_000);
  }
});
test('the page gives away names and films, never how an effect is made', () => {
  for (const f of files) assert.match(f, /(?:\.(?:html|css|js|mp4|webp|woff2|svg|png|jpg|txt|xml)|^_headers|^_redirects)$/, `${f} has no place on this page`);
  const SECRET = /\.vfx[a-z]\b|sourceMappingURL|gl_(?:Position|FragColor)|precision (?:high|medium|low)p|uniform\s+\w+\s+u[A-Z]|WebGL|createShader|drawArrays|pixi|-factory|\/home\/|\/Users\/|motifs|drawCalls|\b[0-9a-f]{40}\b/i;
  for (const f of files.filter(f => /\.(?:html|css|js|txt|xml|svg)$|^_/.test(f))) { const text = readFileSync(join(out, f), 'utf8').replaceAll('https://github.com/lenhonbp/pixijs-skill-vfx', ''); const m = SECRET.exec(text); assert.ok(!m, `${f}: ${m && text.slice(Math.max(0, m.index - 40), m.index + 40)}`); }
  for (const f of files.filter(f => /\.(?:mp4|webp)$/.test(f))) assert.ok(!/\/home\/|-factory|lenhonbp|<x:xmpmeta/.test(readFileSync(join(out, f)).toString('latin1')), `${f} carries a note`);
});
test('scripts and styles come from the page itself, and links to the effects that are gone lead home', () => {
  const headers = readFileSync(join(out, '_headers'), 'utf8'); assert.ok(headers.includes("media-src 'self'")); assert.ok(!headers.includes('unsafe'));
  const home = readFileSync(join(out, 'index.html'), 'utf8'); assert.ok(!/ style=|<script>|<style/.test(home)); for (const [, path] of home.matchAll(/(?:src|href)="\/([^"]+\.\w+)"/g)) assert.ok(statSync(join(out, path)).size > 0, path); assert.ok(!/%[A-Z]+%/.test(home));
  const redirects = readFileSync(join(out, '_redirects'), 'utf8'); for (const id of GONE) { assert.ok(redirects.includes(`/${id}/* / 302`)); assert.ok(!clips.some(c => c.id === id)); }
});
