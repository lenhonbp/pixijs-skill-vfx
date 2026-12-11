// Copyright (c) 2026 Le Nhon Studio <contact@lenhon.dev> — https://github.com/lenhonbp/pixijs-skill-vfx
// SPDX-License-Identifier: MIT
// Driver for runtime/test/scene-diff.mjs. `./runtime/...` imports resolve in the tree being recorded (not this folder).
import * as PIXI from 'pixi.js';
import { VanKiemTramMa, ClimaxPlayback, decodeClimaxHeading, climaxHeadingFile } from './runtime/src/index';
import { frameTexture } from './runtime/src/compat';
declare const __readJson: (p: string) => any, __webpSize: (p: string) => { w: number, h: number };
class CMF { matrix: number[] = []; enabled = true; }
const HEADINGS = [0, 45, 90, 135, 180, 225, 270, 315];
function page(dir: string, file: string) { const { w, h } = __webpSize(dir + file); return new PIXI.Texture({ source: new PIXI.TextureSource({ width: w, height: h }) }); }
const cd = 'staging/climax-sword-impact/', main = __readJson(cd + 'atlas-climax-sword.json'), textures: any = {};
for (const f of ['atlas-climax-sword.json', ...main.meta.related_multi_packs]) { const a = __readJson(cd + f), p = page(cd, a.meta.image); for (const [n, fr] of Object.entries<any>(a.frames)) { const t = frameTexture(p, fr.frame.x, fr.frame.y, fr.frame.w, fr.frame.h, fr.anchor); (t as any).__n = n; textures[n] = t; } }
const vd = 'staging/van-kiem-tram-ma/', atlas = __readJson(vd + 'atlas.json'), pages: any = {}, art: any = {};
for (const [n, f] of Object.entries<any>(atlas.frames)) { pages[f.page] ??= page(vd, f.page); const t = frameTexture(pages[f.page], f.frame.x, f.frame.y, f.frame.w, f.frame.h, f.pivot); (t as any).__n = n; art[n] = t; }
const r = (v: number) => Math.round(v * 1000) / 1000;
function dump(root: PIXI.Container, out: string[]) {
  root.children.forEach((c: any, i: number) => {
    const vis = c.visible && c.alpha > 0;
    if (vis && c instanceof PIXI.Sprite) out.push(`${c.label}#${i}:${r(c.x)},${r(c.y)},${r(c.scale.x)},${r(c.scale.y)},${r(c.rotation)},${r(c.alpha)},${(c.texture as any).__n ?? c.texture.uid}`);
    else if (vis && !(c instanceof PIXI.Container && c.children.length)) out.push(`${c.label}#${i}:${r(c.alpha)}`);
    if (c.visible) dump(c, out);
  });
}
(globalThis as any).run = (kind: string, d: number, polish: boolean) => {
  const stage = new PIXI.Container(), world = new PIXI.Container(), under = new PIXI.Container(), actors = new PIXI.Container(), over = new PIXI.Container();
  world.addChild(under, actors, over); stage.addChild(world);
  const targets = [0, 1, 2].map(i => { const s = new PIXI.Sprite(PIXI.Texture.WHITE); s.width = 16; s.height = 36; s.anchor.set(0.5, 1); s.position.set((-160 + i * 160) * 0.4, 24); actors.addChild(s); return s; });
  const heading = decodeClimaxHeading(__readJson(cd + climaxHeadingFile(d)), Object.keys(textures));
  const frames: string[] = [];
  if (kind === 'climax') {
    const p = new ClimaxPlayback({ textures, heading, impact: { x: 0, y: 0 }, under, over, targets, colorMatrixFilter: CMF as any, onEvent: () => {} } as any);
    for (let c = 0; c < 2; c++) { if (c) p.restart(); for (let t = 0; ; t += 1000 / 60) { p.now[0] = t; const live = p.advance(); const o: string[] = []; dump(stage, o); frames.push(o.join('|')); if (!live) break; } }
  } else {
    const orbit = polish ? actors.addChild(new PIXI.Container()) : undefined;
    const fx = new VanKiemTramMa({ textures, art, heading, impact: { x: 0, y: 0 }, under, over, scale: 0.4, targets, colorMatrixFilter: CMF, orbitBehindActors: orbit } as any);
    for (let c = 0; c < 2; c++) { if (c) fx.restart(); for (let t = 0; ; t += 1000 / 60) { const live = fx.update(t); const o: string[] = []; dump(stage, o); frames.push(o.join('|')); if (!live) break; } }
  }
  return frames;
};
