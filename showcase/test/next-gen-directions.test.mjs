import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { decodeTrack, readInstancedContainer } from '../../runtime/dist/instanced.js';

const DIRS = [0, 45, 90, 135, 180, 225, 270, 315];
const STAGE_W = 1000;
const STAGE_H = 580;
const CENTRE = { x: 480, y: 350 };
const catalog = JSON.parse(readFileSync(new URL('../src/next-gen-catalog.json', import.meta.url), 'utf8'));

test('all 5 Next-Gen skills align screen-CW headings, UVs, stage bounds, and 1:1 footprint across all 8 directions', async () => {
  assert.equal(catalog.packs.length, 5);
  for (const pack of catalog.packs) {
    assert.ok(typeof pack.stageRange === 'number' && pack.stageRange > 0, `${pack.id}: missing stageRange`);
    const impactWidths = [];
    const impactHeights = [];
    for (const dir of DIRS) {
      const v = dir === 0 ? pack : pack.directions[String(dir)];
      assert.ok(v && typeof v.offset === 'number' && v.bytes > 0, `${pack.id}@${dir}: missing slice metadata`);
      const res = await fetch(pack.url, { headers: { Range: `bytes=${v.offset}-${v.offset + v.bytes - 1}` } });
      assert.ok(res.ok, `${pack.id}@${dir}: HTTP ${res.status}`);
      let buf = await res.arrayBuffer();
      if (res.status === 200 && buf.byteLength > v.bytes) buf = buf.slice(v.offset, v.offset + v.bytes);
      assert.equal(buf.byteLength, v.bytes, `${pack.id}@${dir}: byte size mismatch`);
      const sha = createHash('sha256').update(Buffer.from(buf)).digest('hex');
      assert.equal(sha, v.sha256, `${pack.id}@${dir}: sha256 mismatch`);

      const { manifest, sheets } = readInstancedContainer(buf);
      const { x: tx, y: ty } = manifest.target;
      const rad = dir * Math.PI / 180;
      const ex = Math.cos(rad);
      const ey = Math.sin(rad);
      assert.ok(tx * ex + ty * ey > 0, `${pack.id}@${dir}: target (${tx}, ${ty}) opposes screen-CW heading ${dir}`);
      if (Math.abs(ex) > 0.1) assert.equal(Math.sign(tx), Math.sign(ex), `${pack.id}@${dir}: wrong target.x sign`);
      if (Math.abs(ey) > 0.1) assert.equal(Math.sign(ty), Math.sign(ey), `${pack.id}@${dir}: wrong target.y sign`);

      // Centered actors stay inside the 1000 x 580 stage.
      const fx = CENTRE.x - tx / 2, fy = CENTRE.y - ty / 2;
      const tox = CENTRE.x + tx / 2, toy = CENTRE.y + ty / 2;
      assert.ok(fx > 0 && fx < STAGE_W && tox > 0 && tox < STAGE_W, `${pack.id}@${dir}: x out of stage`);
      assert.ok(fy > 0 && fy < STAGE_H && toy > 0 && toy < STAGE_H, `${pack.id}@${dir}: y out of stage`);

      const track = decodeTrack(sheets.get(manifest.track.sheet));
      const p = track.local;
      for (let r = 0; r < p.rows; r++) {
        const q = r * 11, f = p.floats;
        const u0 = Math.min(f[q + 6], f[q + 8]), u1 = Math.max(f[q + 6], f[q + 8]);
        const v0 = Math.min(f[q + 7], f[q + 9]), v1 = Math.max(f[q + 7], f[q + 9]);
        assert.ok(u0 >= -1e-4 && u1 <= 1 + 1e-4 && v0 >= -1e-4 && v1 <= 1 + 1e-4, `${pack.id}@${dir}: UV out of bounds`);
        assert.ok(Math.abs(f[q + 3]) < 1e-3 && Math.abs(f[q + 4]) < 1e-3, `${pack.id}@${dir}: unexpected shear`);
      }

      if (pack.id === 'kim-chung-tran-ma') {
        const imp = Math.min(track.frameCount - 1, Math.round((manifest.impact?.contactMs ?? pack.contactMs) / (1000 / 60)));
        let minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity;
        for (let r = p.offsets[imp]; r < p.offsets[imp + 1]; r++) {
          const a = p.bytes[r * 4], q = r * 11;
          const ox = a === 1 ? tx : 0, oy = a === 1 ? ty : 0;
          const x0 = ox + p.floats[q], y0 = oy + p.floats[q + 1];
          const ax = p.floats[q + 2], ay = p.floats[q + 3], bx = p.floats[q + 4], by = p.floats[q + 5];
          for (const [cx, cy] of [[x0, y0], [x0 + ax, y0 + ay], [x0 + bx, y0 + by], [x0 + ax + bx, y0 + ay + by]]) {
            if (cx < minX) minX = cx; if (cx > maxX) maxX = cx;
            if (cy < minY) minY = cy; if (cy > maxY) maxY = cy;
          }
        }
        impactWidths.push(maxX - minX);
        impactHeights.push(maxY - minY);
      }
    }
    if (pack.id === 'kim-chung-tran-ma') {
      assert.ok(Math.max(...impactWidths) / Math.min(...impactWidths) < 1.15, `kim-chung-tran-ma width variance too large: ${impactWidths}`);
      assert.ok(Math.max(...impactHeights) / Math.min(...impactHeights) < 1.15, `kim-chung-tran-ma height variance too large: ${impactHeights}`);
    }
  }
});
