#!/usr/bin/env python3
# Copyright (c) 2026 Le Nhon Studio <contact@lenhon.dev> — https://github.com/lenhonbp/pixijs-skill-vfx
# SPDX-License-Identifier: MIT
"""Repack the pages of a lenhon-spritesheet-atlas-v1 manifest to cut decoded VRAM, pixel-for-pixel.

Every frame is copied byte-exact (RGBA, including RGB under zero alpha) from its current page into a tighter
MaxRects page (no rotation, same gutter), encoded as lossless WebP, decoded again and compared with the source
rectangle; any mismatch aborts before anything is written. Only frame x/y, page sizes, page bytes and vramBytes
change; trims, pivots, spriteSourceSize and sourceSize stay as they are. A page is rewritten only when the
repack shrinks its decoded size (RGBA8, full mip chain when the page is mipmapped) by at least --min-saving.

  python3 scripts/repack-atlas-pages.py path/to/atlas.json [--gutter 2] [--min-saving 0.05] [--dry-run]
"""
import argparse, hashlib, io, json, math, os, sys
from PIL import Image

def vram(w, h, mipmaps):
    total = 0
    while True:
        total += w * h * 4
        if not mipmaps or (w == 1 and h == 1): return total
        w, h = max(1, w // 2), max(1, h // 2)

def maxrects(width, height, items, gutter, rule):
    """Places (key, w, h) items; each cell owns w+gutter by h+gutter, frames sit at +gutter. None if they don't fit."""
    free, out = [(0, 0, width, height)], {}
    for key, w, h in items:
        cw, ch, best = w + gutter, h + gutter, None
        for fx, fy, fw, fh in free:
            if cw > fw or ch > fh: continue
            score = (min(fw - cw, fh - ch), max(fw - cw, fh - ch)) if rule == 'bssf' else \
                    (fw * fh - cw * ch, min(fw - cw, fh - ch)) if rule == 'baf' else (fy + ch, fx)
            if best is None or score < best[0]: best = (score, fx, fy)
        if best is None: return None
        _, x, y = best
        out[key] = (x + gutter, y + gutter)
        split = []
        for f in free:
            fx, fy, fw, fh = f
            if x >= fx + fw or x + cw <= fx or y >= fy + fh or y + ch <= fy: split.append(f); continue
            if x > fx: split.append((fx, fy, x - fx, fh))
            if x + cw < fx + fw: split.append((x + cw, fy, fx + fw - x - cw, fh))
            if y > fy: split.append((fx, fy, fw, y - fy))
            if y + ch < fy + fh: split.append((fx, y + ch, fw, fy + fh - y - ch))
        split = list(dict.fromkeys(split))
        free = [a for a in split if not any(a != b and a[0] >= b[0] and a[1] >= b[1] and
                a[0] + a[2] <= b[0] + b[2] and a[1] + a[3] <= b[1] + b[3] for b in split)]
    return out

def smallest_page(items, gutter, mipmaps):
    """Searches widths and placement rules for the page (with a trailing gutter) of least decoded size."""
    items = sorted(items, key=lambda t: (-max(t[1], t[2]), -t[1] * t[2], t[0]))
    area = sum((w + gutter) * (h + gutter) for _, w, h in items)
    widest = max(w for _, w, _ in items) + gutter
    best = None
    for inner in range(widest, max(widest, int(2 * math.sqrt(area))) + 1, 2):
        for rule in ('bssf', 'baf', 'bl'):
            lo, hi = max(h for _, _, h in items) + gutter, sum(h + gutter for _, _, h in items)
            while lo < hi:
                mid = (lo + hi) // 2
                if maxrects(inner, mid, items, gutter, rule) is None: lo = mid + 1
                else: hi = mid
            w, h = inner + gutter, lo + gutter
            bytes_ = vram(w, h, mipmaps)
            if best is None or bytes_ < best[0]: best = (bytes_, w, h, maxrects(inner, lo, items, gutter, rule))
    return best

def main():
    ap = argparse.ArgumentParser()
    ap.add_argument('atlas'); ap.add_argument('--gutter', type=int, default=2); ap.add_argument('--min-saving', type=float, default=0.05)
    ap.add_argument('--dry-run', action='store_true')
    a = ap.parse_args()
    root = os.path.dirname(os.path.abspath(a.atlas))
    manifest = json.load(open(a.atlas, encoding='utf-8'))
    if manifest.get('format') != 'lenhon-spritesheet-atlas-v1': sys.exit('not a lenhon-spritesheet-atlas-v1 manifest')
    writes = []
    for page in manifest['pages']:
        src = Image.open(os.path.join(root, page['name']))
        icc = src.info.get('icc_profile')
        src = src.convert('RGBA')
        assert src.size == (page['width'], page['height']), page['name']
        keys = [k for k, f in manifest['frames'].items() if f['page'] == page['name']]
        items = [(k, manifest['frames'][k]['frame']['w'], manifest['frames'][k]['frame']['h']) for k in keys]
        bytes_, w, h, slots = smallest_page(items, a.gutter, page['mipmaps'])
        before = vram(page['width'], page['height'], page['mipmaps'])
        if bytes_ > before * (1 - a.min_saving):
            print(f"{page['name']}: {page['width']}x{page['height']} kept ({before} B decoded; best repack {w}x{h}, {bytes_} B)")
            continue
        out = Image.new('RGBA', (w, h), (0, 0, 0, 0))
        crops = {}
        for k in keys:
            r = manifest['frames'][k]['frame']
            crops[k] = src.crop((r['x'], r['y'], r['x'] + r['w'], r['y'] + r['h']))
            out.paste(crops[k], slots[k])
        buf = io.BytesIO()
        out.save(buf, 'WEBP', lossless=True, exact=True, quality=100, method=6, **({'icc_profile': icc} if icc else {}))
        data = buf.getvalue()
        check = Image.open(io.BytesIO(data)).convert('RGBA')
        for k in keys:
            x, y = slots[k]; c = crops[k]
            if check.crop((x, y, x + c.width, y + c.height)).tobytes() != c.tobytes(): sys.exit(f'{k}: repacked pixels differ; nothing written')
        print(f"{page['name']}: {page['width']}x{page['height']} -> {w}x{h}, {before} -> {bytes_} B decoded, "
              f"{page['bytes']} -> {len(data)} B WebP (lossless, {len(keys)} frames byte-identical)")
        writes.append((page, w, h, bytes_, slots, keys, data))
    for page, w, h, bytes_, slots, keys, data in writes:
        page.update(width=w, height=h, bytes=len(data), vramBytes=bytes_)
        for k in keys: manifest['frames'][k]['frame']['x'], manifest['frames'][k]['frame']['y'] = slots[k]
        if not a.dry_run:
            with open(os.path.join(root, page['name']), 'wb') as f: f.write(data)
    manifest['vramBytes'] = sum(p['vramBytes'] for p in manifest['pages'])
    print(f"atlas decoded VRAM: {manifest['vramBytes']} B")
    if writes and not a.dry_run:
        with open(a.atlas, 'w', encoding='utf-8') as f: f.write(json.dumps(manifest, indent=2, ensure_ascii=False) + '\n')

if __name__ == '__main__': main()
