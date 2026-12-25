// Copyright (c) 2026 Le Nhon Studio — MIT
// Loaded when somebody presses Download: the pack as one zip, with its files under the names the runtime looks for, the sound, how to play it, the licence.
import { howTo, zip } from './zip.js';

export async function bundle(clip, base, tell = () => {}) {
  const { id, turns } = clip, files = [], text = t => new TextEncoder().encode(t), list = [...turns.map(d => `${id}${d ? `@${d}` : ''}.vfxb`), `${id}.mp3`];
  const take = async url => { const r = await fetch(url); if (!r.ok) throw Error(`${url}: ${r.status}`); return new Uint8Array(await r.arrayBuffer()); };
  for (const name of list) { tell(`Packing ${files.length + 1} of ${list.length}`); files.push([`${id}/${name}`, await take(`${base}/${id}/${name}`)]); }
  return zip([...files, [`${id}/README.txt`, text(howTo(clip))], [`${id}/LICENSE.txt`, await take('/licence.txt')]]);
}
