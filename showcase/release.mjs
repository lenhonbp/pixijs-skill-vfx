// Copyright (c) 2026 Le Nhon Studio — MIT
// A release: every pack, sound and film of the page in one directory that never changes again. It lies on the packs' host, not in git.
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = dirname(fileURLToPath(import.meta.url));
export const TYPES = { '.vfxb': 'application/octet-stream', '.mp3': 'audio/mpeg', '.mp4': 'video/mp4', '.json': 'application/json; charset=utf-8', '.txt': 'text/plain; charset=utf-8' };
/** The upload tool, one version, so that it does the same everywhere. */
export const WRANGLER = '4.177.0';
export const FOREVER = 'public, max-age=31536000, immutable', LARGEST = 25 * 1024 * 1024;
export const sha256 = bytes => createHash('sha256').update(bytes).digest('hex');
export const typeOf = name => TYPES[/\.\w+$/.exec(name)?.[0]] ?? (() => { throw Error(`${name}: no type for this file`); })();
/** The files of one effect: a pack for each direction that is drawn, its sound, its film. */
export const filesOf = ({ id, directions }) => [...directions.map(d => `${id}/${id}${d ? `@${d}` : ''}.vfxb`), `${id}/${id}.mp3`, `${id}/${id}.mp4`];

/** showcase/release.json: `base`, the address of the release that is live, and `index`, the SHA-256 of its index.json. `light`, if there is one, is the
 * address of smaller films for phones (ID.mp4, scripts/make-light-films.mjs); without it a phone gets the same films as everyone. */
export function readRelease(file = join(HERE, 'release.json')) {
  const r = JSON.parse(readFileSync(file, 'utf8')), ADDRESS = /^https:\/\/[a-z0-9.-]+\/[a-z0-9./-]+[a-z0-9]$/; if (!ADDRESS.test(r.base) || !/^[0-9a-f]{64}$/.test(r.index) || (r.light !== undefined && !ADDRESS.test(r.light))) throw Error('release.json needs base (https, no slash at the end) and index (SHA-256)'); return r;
}

const boxes = (b, from = 0, to = b.length) => { const list = []; for (let at = from; at + 8 <= to;) { let size = b.readUInt32BE(at), head = 8; if (size === 1) { size = Number(b.readBigUInt64BE(at + 8)); head = 16; } if (!size) size = to - at; list.push({ type: b.toString('latin1', at + 4, at + 8), at: at + head, end: at + size }); at += size; } return list; };
const inside = (b, path) => path.reduce((all, type) => all.flatMap(x => boxes(b, x.at, x.end).filter(y => y.type === type)), [{ at: 0, end: b.length }]);
/** What is wrong with a film, or null: H.264 with sound, 60 frames a second, as long as `seconds`, and able to start before it is whole. */
export function filmFault(b, seconds) {
  const top = boxes(b).map(x => x.type); if (!(top.indexOf('moov') >= 0 && top.indexOf('moov') < top.indexOf('mdat'))) return 'the index must stand before the film';
  const kinds = inside(b, ['moov', 'trak', 'mdia', 'minf', 'stbl', 'stsd']).map(x => b.toString('latin1', x.at + 12, x.at + 16)).sort().join(); if (kinds !== 'avc1,mp4a') return `holds ${kinds}, not H.264 and AAC`;
  for (const m of inside(b, ['moov', 'trak', 'mdia'])) {
    const at = t => boxes(b, m.at, m.end).find(x => x.type === t).at; if (b.toString('latin1', at('hdlr') + 8, at('hdlr') + 12) !== 'vide') continue;
    const h = at('mdhd'), long = b.readUInt32BE(h + 16) / b.readUInt32BE(h + 12), sizes = boxes(b, m.at, m.end).filter(x => x.type === 'minf').flatMap(x => boxes(b, x.at, x.end)).filter(x => x.type === 'stbl').flatMap(x => boxes(b, x.at, x.end)).find(x => x.type === 'stsz');
    if (Math.abs(b.readUInt32BE(sizes.at + 8) / long - 60) > 0.01) return 'not 60 frames a second'; if (Math.abs(long - seconds) > 0.06) return `${long} s long, clips.json says ${seconds}`; return null;
  }
  return 'no picture';
}
