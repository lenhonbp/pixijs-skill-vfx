// Copyright (c) 2026 Le Nhon Studio — MIT
// One stored zip out of files that are already packed: [[name, Uint8Array], ...] in, a Blob out.
const table = Uint32Array.from({ length: 256 }, (_, i) => { let c = i; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ c >>> 1 : c >>> 1; return c; });
const crc = b => { let c = 0xffffffff; for (let i = 0; i < b.length; i++) c = table[(c ^ b[i]) & 255] ^ c >>> 8; return (c ^ 0xffffffff) >>> 0; };

export function zip(files) {
  const parts = [], heads = []; let at = 0;
  for (const [name, bytes] of files) {
    const n = new TextEncoder().encode(name), sum = crc(bytes), local = new Uint8Array(30), head = new Uint8Array(46), h = new DataView(head.buffer);
    const common = v => { v.setUint16(0, 20, true); v.setUint16(2, 0x800, true); v.setUint16(8, 0x5d99, true); v.setUint32(10, sum, true); v.setUint32(14, bytes.length, true); v.setUint32(18, bytes.length, true); v.setUint16(22, n.length, true); };
    new DataView(local.buffer).setUint32(0, 0x04034b50, true); common(new DataView(local.buffer, 4)); h.setUint32(0, 0x02014b50, true); h.setUint16(4, 20, true); common(new DataView(head.buffer, 6)); h.setUint32(42, at, true);
    parts.push(local, n, bytes); heads.push(head, n); at += 30 + n.length + bytes.length;
  }
  const size = heads.reduce((a, b) => a + b.length, 0), end = new Uint8Array(22), v = new DataView(end.buffer); v.setUint32(0, 0x06054b50, true); v.setUint16(8, files.length, true); v.setUint16(10, files.length, true); v.setUint32(12, size, true); v.setUint32(16, at, true);
  return new Blob([...parts, ...heads, end], { type: 'application/zip' });
}

/** What goes along with a pack: how to play it. */
export const howTo = c => `${c.en} / ${c.vi}\n\nnpm install @lenhonbp/pixijs-vfx-runtime pixi.js\n\nimport { VfxPlayer, packDirection } from '@lenhonbp/pixijs-vfx-runtime';\n\nconst player = new VfxPlayer(app);\nconst { direction } = packDirection(from, to, 0.5, [${c.pack.directions.join(', ')}]);\nawait player.load(direction ? \`${c.id}@\${direction}.vfxb\` : '${c.id}.vfxb');\nplayer.on('cue', e => { if (e.type === 'sound') playSound(e.id + '.mp3'); });\nworld.sortableChildren = true; caster.zIndex = target.zIndex = 1;\nplayer.play('${c.id}', { from, to, target, parent: world, zIndex: 1.5 });\n\nThe pack draws below zIndex what lies behind the two (floor, far side) and at zIndex what is in front of them.\nfrom, to: the feet of the caster and of the target.\n`;
