#!/usr/bin/env node
// Copyright (c) 2026 Le Nhon Studio <contact@lenhon.dev> — https://github.com/lenhonbp/pixijs-skill-vfx
// SPDX-License-Identifier: MIT
// Bakes a V23 staged sprite atlas from a recipe: procedural frames painted in headless Chromium (v23-atlas-kinds.js),
// strict alpha clip (alpha < alphaClip -> 0), tight trim, flood-fill RGB dilation under transparent texels, MaxRects
// packing with edge-extruded gutters, straight-alpha WebP via Pillow/libwebp (lossless alpha, exact=True keeps dilated RGB), round-trip
// decode gates, and a <atlas>.atlas.json frame manifest. The atlas id/size must match an entry in the spec's vram.atlases.
//   node showcase/scripts/bake-v23-atlas.mjs <recipe.json>            bake + gate
//   node showcase/scripts/bake-v23-atlas.mjs <recipe.json> --verify   re-decode the shipped WebP and re-run gates only
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = dirname(fileURLToPath(import.meta.url));
const args = process.argv.slice(2);
const verifyOnly = args.includes('--verify');
const recipeArg = args.find(a => !a.startsWith('--'));
if (!recipeArg) { console.error('usage: bake-v23-atlas.mjs <recipe.json> [--verify]'); process.exit(2); }
const recipePath = resolve(recipeArg);
const dir = dirname(recipePath);
const recipe = JSON.parse(readFileSync(recipePath, 'utf8'));
const specPath = resolve(dir, recipe.spec);
const spec = JSON.parse(readFileSync(specPath, 'utf8'));
const { atlas: id, width: W, height: H, padPx = 2, alphaClip = 8, quality = 90, dilateSeedAlpha = 64 } = recipe;
const imagePath = join(dir, `${id}.webp`);
const manifestPath = join(dir, `${id}.atlas.json`);

const declared = spec.vram?.atlases?.find(a => a.id === id);
if (!declared) throw Error(`${id}: not declared in ${recipe.spec} vram.atlases`);
if (declared.width !== W || declared.height !== H) throw Error(`${id}: recipe ${W}x${H} != spec vram ${declared.width}x${declared.height}`);
if (declared.format !== 'rgba8') throw Error(`${id}: WebP decodes to rgba8; declare format "rgba8" so the VRAM estimate matches the GPU upload`);

const sha256 = buf => createHash('sha256').update(buf).digest('hex');

async function renderFrames() {
  const { chromium } = await import('playwright');
  const browser = await chromium.launch();
  try {
    const page = await browser.newPage();
    await page.setContent('<!doctype html><body></body>');
    await page.addScriptTag({ path: join(HERE, 'v23-atlas-kinds.js') });
    const b64 = await page.evaluate(({ frames, palette }) => {
      const { kinds, mulberry } = window.V23_ATLAS_KINDS;
      return frames.map(f => {
        const paint = kinds[f.kind];
        if (!paint) throw Error(`unknown frame kind ${f.kind}`);
        const c = document.createElement('canvas'); c.width = f.w; c.height = f.h;
        const ctx = c.getContext('2d', { willReadFrequently: true });
        paint(ctx, f.w, f.h, f.params ?? {}, mulberry(f.seed ?? 1), palette);
        const data = ctx.getImageData(0, 0, f.w, f.h).data;
        let s = '';
        for (let i = 0; i < data.length; i += 0x8000) s += String.fromCharCode.apply(null, data.subarray(i, i + 0x8000));
        return btoa(s);
      });
    }, { frames: recipe.frames, palette: spec.palette });
    return b64.map(s => new Uint8Array(Buffer.from(s, 'base64')));
  } finally { await browser.close(); }
}

// Every texel below dilateSeedAlpha takes the RGB of its nearest seed texel (4-connected BFS); alpha is untouched. Seeding
// from well-covered texels also replaces the coarse RGB that premultiplied canvas storage leaves in faint edge texels.
function dilate(d, w, h) {
  const n = w * h, q = new Int32Array(n), seen = new Uint8Array(n);
  let head = 0, tail = 0, seedAlpha = dilateSeedAlpha;
  for (let i = 0; i < n; i++) if (d[i * 4 + 3] >= seedAlpha) { seen[i] = 1; q[tail++] = i; }
  if (!tail) { seedAlpha = 1; for (let i = 0; i < n; i++) if (d[i * 4 + 3] > 0) { seen[i] = 1; q[tail++] = i; } }
  while (head < tail) {
    const i = q[head++], x = i % w, y = (i / w) | 0;
    for (let k = 0; k < 4; k++) {
      const nx = x + (k === 0 ? 1 : k === 1 ? -1 : 0), ny = y + (k === 2 ? 1 : k === 3 ? -1 : 0);
      if (nx < 0 || ny < 0 || nx >= w || ny >= h) continue;
      const j = ny * w + nx;
      if (seen[j]) continue;
      seen[j] = 1; d[j * 4] = d[i * 4]; d[j * 4 + 1] = d[i * 4 + 1]; d[j * 4 + 2] = d[i * 4 + 2]; q[tail++] = j;
    }
  }
}

function clipTrimDilate(src, w, h, name) {
  let minX = w, minY = h, maxX = -1, maxY = -1;
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const i = (y * w + x) * 4;
    if (src[i + 3] < alphaClip) { src[i] = src[i + 1] = src[i + 2] = src[i + 3] = 0; continue; }
    if (x < minX) minX = x; if (x > maxX) maxX = x; if (y < minY) minY = y; if (y > maxY) maxY = y;
  }
  if (maxX < 0) throw Error(`${name}: frame is empty after alpha clip`);
  const tw = maxX - minX + 1, th = maxY - minY + 1, out = new Uint8Array(tw * th * 4);
  for (let y = 0; y < th; y++) out.set(src.subarray(((y + minY) * w + minX) * 4, ((y + minY) * w + minX + tw) * 4), y * tw * 4);
  dilate(out, tw, th);
  return { data: out, w: tw, h: th, trimX: minX, trimY: minY };
}

function maxRects(rects) {
  let free = [{ x: 0, y: 0, w: W, h: H }];
  const out = new Array(rects.length);
  const order = rects.map((r, i) => i).sort((a, b) => Math.max(rects[b].w, rects[b].h) - Math.max(rects[a].w, rects[a].h) || rects[b].w * rects[b].h - rects[a].w * rects[a].h);
  const hit = (a, b) => a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;
  const inside = (a, b) => a.x >= b.x && a.y >= b.y && a.x + a.w <= b.x + b.w && a.y + a.h <= b.y + b.h;
  for (const idx of order) {
    const r = rects[idx];
    let best;
    for (const f of free) {
      if (r.w > f.w || r.h > f.h) continue;
      const ss = Math.min(f.w - r.w, f.h - r.h), ls = Math.max(f.w - r.w, f.h - r.h);
      if (!best || ss < best.ss || (ss === best.ss && ls < best.ls)) best = { x: f.x, y: f.y, ss, ls };
    }
    if (!best) throw Error(`${id}: ${W}x${H} too small for frame ${r.name} (${r.w}x${r.h} incl. gutter)`);
    const p = { x: best.x, y: best.y, w: r.w, h: r.h };
    out[idx] = p;
    const next = [];
    for (const f of free) {
      if (!hit(f, p)) { next.push(f); continue; }
      if (p.x > f.x) next.push({ x: f.x, y: f.y, w: p.x - f.x, h: f.h });
      if (p.x + p.w < f.x + f.w) next.push({ x: p.x + p.w, y: f.y, w: f.x + f.w - p.x - p.w, h: f.h });
      if (p.y > f.y) next.push({ x: f.x, y: f.y, w: f.w, h: p.y - f.y });
      if (p.y + p.h < f.y + f.h) next.push({ x: f.x, y: p.y + p.h, w: f.w, h: f.y + f.h - p.y - p.h });
    }
    free = next.filter((a, i) => !next.some((b, j) => j !== i && inside(a, b) && (!inside(b, a) || j < i)));
  }
  return out;
}

function compose(frames, places) {
  const atlas = new Uint8Array(W * H * 4);
  frames.forEach((f, k) => {
    const ox = places[k].x + padPx, oy = places[k].y + padPx;
    for (let y = -padPx; y < f.h + padPx; y++) for (let x = -padPx; x < f.w + padPx; x++) {
      const sx = Math.min(f.w - 1, Math.max(0, x)), sy = Math.min(f.h - 1, Math.max(0, y));
      const si = (sy * f.w + sx) * 4, di = ((oy + y) * W + ox + x) * 4;
      atlas[di] = f.data[si]; atlas[di + 1] = f.data[si + 1]; atlas[di + 2] = f.data[si + 2]; atlas[di + 3] = f.data[si + 3];
    }
  });
  return atlas;
}

function gates(px, manifestFrames, reference) {
  let clip = 0, transparent = 0, undilated = 0, alphaMismatch = 0, used = 0;
  for (let i = 3; i < px.length; i += 4) if (px[i] > 0 && px[i] < alphaClip) clip++;
  if (reference) for (let i = 3; i < px.length; i += 4) if (px[i] !== reference[i]) alphaMismatch++;
  // Dilation coverage: a transparent texel left at pure black inside a frame whose opaque texels are not near-black means
  // bilinear/mip sampling would pull a dark matte into the edge. Near-black frames (e.g. scorch decals) cannot be told apart.
  let darkFrames = 0;
  for (const f of Object.values(manifestFrames)) {
    const { x: fx, y: fy, w: fw, h: fh } = f.frame;
    used += (fw + 2 * padPx) * (fh + 2 * padPx);
    let luma = 0, opaque = 0;
    for (let y = fy; y < fy + fh; y++) for (let x = fx; x < fx + fw; x++) {
      const i = (y * W + x) * 4;
      if (px[i + 3] >= dilateSeedAlpha) { luma += 0.2126 * px[i] + 0.7152 * px[i + 1] + 0.0722 * px[i + 2]; opaque++; }
    }
    const dark = opaque > 0 && luma / opaque < 24;
    if (dark) darkFrames++;
    for (let y = fy - padPx; y < fy + fh + padPx; y++) for (let x = fx - padPx; x < fx + fw + padPx; x++) {
      const i = (y * W + x) * 4;
      if (px[i + 3] !== 0) continue;
      transparent++;
      if (!dark && px[i] <= 1 && px[i + 1] <= 1 && px[i + 2] <= 1) undilated++;
    }
  }
  return { alphaClipViolations: clip, alphaRoundTripMismatches: alphaMismatch, transparentTexelsInFrames: transparent, undilatedTransparentTexels: undilated, nearBlackFrames: darkFrames, occupancy: +(used / (W * H)).toFixed(4) };
}

// libwebp via Pillow: ImageMagick 6 ignores webp:exact and zeroes RGB under alpha 0, which would undo the dilation.
const PY_ENCODE = 'import sys\nfrom PIL import Image\nraw,w,h,out,q=sys.argv[1:]\nim=Image.frombytes("RGBA",(int(w),int(h)),open(raw,"rb").read())\nim.save(out,"WEBP",quality=int(q),method=6,exact=True,alpha_quality=100)';
const PY_DECODE = 'import sys\nfrom PIL import Image\nsys.stdout.buffer.write(Image.open(sys.argv[1]).convert("RGBA").tobytes())';
function decode(path) {
  return new Uint8Array(execFileSync('python3', ['-c', PY_DECODE, path], { maxBuffer: W * H * 4 + 1024 }));
}

function assertGates(g, label) {
  const fails = [];
  if (g.alphaClipViolations) fails.push(`${g.alphaClipViolations} texels with 0 < alpha < ${alphaClip}`);
  if (g.alphaRoundTripMismatches) fails.push(`${g.alphaRoundTripMismatches} alpha texels changed by encoding (alpha must be lossless)`);
  if (g.undilatedTransparentTexels > g.transparentTexelsInFrames * 0.001) fails.push(`${g.undilatedTransparentTexels}/${g.transparentTexelsInFrames} transparent texels without dilated RGB`);
  if (fails.length) throw Error(`${id} ${label} gates failed: ${fails.join('; ')}`);
}

if (verifyOnly) {
  const manifest = JSON.parse(readFileSync(manifestPath, 'utf8'));
  const buf = readFileSync(imagePath);
  if (sha256(buf) !== manifest.sha256 || buf.length !== manifest.bytes) throw Error(`${id}: WebP does not match manifest sha256/bytes`);
  const px = decode(imagePath);
  if (px.length !== W * H * 4) throw Error(`${id}: decoded size mismatch`);
  const g = gates(px, manifest.frames);
  assertGates(g, 'verify');
  console.log(JSON.stringify({ atlas: id, verify: 'ok', bytes: buf.length, ...g }));
} else {
  const raws = await renderFrames();
  const frames = recipe.frames.map((f, k) => ({ ...clipTrimDilate(raws[k], f.w, f.h, f.name), name: f.name, srcW: f.w, srcH: f.h }));
  const places = maxRects(frames.map(f => ({ w: f.w + 2 * padPx, h: f.h + 2 * padPx, name: f.name })));
  const atlas = compose(frames, places);
  const manifestFrames = {};
  frames.forEach((f, k) => {
    manifestFrames[f.name] = {
      frame: { x: places[k].x + padPx, y: places[k].y + padPx, w: f.w, h: f.h },
      sourceSize: { w: f.srcW, h: f.srcH },
      spriteSourceSize: { x: f.trimX, y: f.trimY, w: f.w, h: f.h },
    };
  });
  const pre = gates(atlas, manifestFrames);
  if (pre.undilatedTransparentTexels) console.warn(`${id}: ${pre.undilatedTransparentTexels} transparent texels dilated from pure-black sources`);
  const tmp = mkdtempSync(join(tmpdir(), 'v23-atlas-'));
  try {
    const raw = join(tmp, 'atlas.rgba');
    writeFileSync(raw, atlas);
    execFileSync('python3', ['-c', PY_ENCODE, raw, String(W), String(H), imagePath, String(quality)]);
  } finally { rmSync(tmp, { recursive: true, force: true }); }
  const buf = readFileSync(imagePath);
  const g = gates(decode(imagePath), manifestFrames, atlas);
  assertGates(g, 'round-trip');
  const manifest = {
    atlas: id, image: `${id}.webp`, bytes: buf.length, sha256: sha256(buf), width: W, height: H, format: declared.format, mipmaps: declared.mipmaps,
    premultipliedAlpha: false, alphaClip, rgbDilation: 'flood-nearest-opaque', extrudePx: padPx, recipe: recipePath.slice(dir.length + 1),
    gates: g, frames: manifestFrames,
  };
  writeFileSync(manifestPath, JSON.stringify(manifest, null, 2) + '\n');
  if (recipe.specUvTiles === 'proceduralDebris') {
    const r6 = v => Math.round(v * 1e6) / 1e6;
    spec.proceduralDebris.uvTiles = recipe.frames.map(f => {
      const { x, y, w, h } = manifestFrames[f.name].frame;
      return { u0: r6(x / W), v0: r6(y / H), u1: r6((x + w) / W), v1: r6((y + h) / H) };
    });
    writeFileSync(specPath, JSON.stringify(spec, null, 2) + '\n');
  }
  console.log(JSON.stringify({ atlas: id, bytes: buf.length, frames: frames.length, ...g }));
}
