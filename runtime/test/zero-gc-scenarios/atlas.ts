// Copyright (c) 2026 Le Nhon Studio <contact@lenhon.dev> — https://github.com/lenhonbp/pixijs-skill-vfx
// SPDX-License-Identifier: MIT
// Loads the staged atlases through the gate host, so scenarios read the same cells in Node and in the browser.
import type { Texture } from 'pixi.js';
import { frameTexture } from '../../src/compat';
import type { GateHost } from './types';

/** Climax Sword Impact atlas (staging/climax-sword-impact): every sheet, cell name -> texture, with the cell anchors. */
export async function climaxTextures(host: GateHost): Promise<Record<string, Texture>> {
  const dir = 'staging/climax-sword-impact/', main = await host.readJson(dir + 'atlas-climax-sword.json'), out: Record<string, Texture> = {};
  for (const file of ['atlas-climax-sword.json', ...main.meta.related_multi_packs]) {
    const atlas = file === 'atlas-climax-sword.json' ? main : await host.readJson(dir + file), page = await host.page(dir + atlas.meta.image);
    for (const [name, f] of Object.entries<any>(atlas.frames)) out[name] = frameTexture(page, f.frame.x, f.frame.y, f.frame.w, f.frame.h, f.anchor);
  }
  return out;
}

/** Van Kiem studio atlas (staging/van-kiem-tram-ma/atlas.json, lenhon-spritesheet-atlas-v1). */
export async function vanKiemArt(host: GateHost): Promise<Record<string, Texture>> {
  const dir = 'staging/van-kiem-tram-ma/', atlas = await host.readJson(dir + 'atlas.json'), pages: Record<string, Texture> = {}, out: Record<string, Texture> = {};
  for (const [name, f] of Object.entries<any>(atlas.frames)) {
    pages[f.page] ??= await host.page(dir + f.page);
    out[name] = frameTexture(pages[f.page], f.frame.x, f.frame.y, f.frame.w, f.frame.h, f.pivot);
  }
  return out;
}
