// Copyright (c) 2026 Le Nhon Studio <contact@lenhon.dev> — https://github.com/lenhonbp/pixijs-skill-vfx
// SPDX-License-Identifier: MIT
import * as PIXI from 'pixi.js';
export const v8 = Number(PIXI.VERSION.split('.')[0]) >= 8;
export function frameTexture(sheet: PIXI.Texture, x: number, y: number, width: number, height: number, pivot?: PIXI.PointData): PIXI.Texture {
  const rect = new PIXI.Rectangle(x, y, width, height);
  const Texture = PIXI.Texture as any;
  return v8 ? new Texture({ source: sheet.source, frame: rect, defaultAnchor: pivot }) : new Texture((sheet as any).baseTexture, rect, undefined, undefined, 0, pivot);
}
/** Reused for every root: nothing is allocated per frame. An optimized caller fills them and calls applyMatrix, so no
 *  float crosses a call boundary (V8 boxes a fractional argument to a call it does not inline: heap garbage per cast). */
export const scratchMatrix = new PIXI.Matrix(), scratchPosition = { x: 0.5, y: 0.5 }, scratchScale = { x: 0.5, y: 0.5 }, scratchSkew = { x: 0.5, y: 0.5 };
/** Places a root from scratchMatrix, or for an unsheared one from scratchPosition and scratchScale (keeping a mirror's negative scale). */
export function applyMatrix(target: PIXI.Container, sheared: boolean) {
  if (!sheared) { target.position.copyFrom(scratchPosition); target.scale.copyFrom(scratchScale); target.rotation = 0; target.skew.set(0, 0); return; }
  if (v8) (target as any).setFromMatrix(scratchMatrix); else (target as any).transform.setFromMatrix(scratchMatrix);
}
export function setMatrix(target: PIXI.Container, a: number, b: number, c: number, d: number, x: number, y: number) {
  const m = scratchMatrix;
  m.a = scratchScale.x = a; m.b = b; m.c = c; m.d = scratchScale.y = d; m.tx = scratchPosition.x = x; m.ty = scratchPosition.y = y;
  applyMatrix(target, b !== 0 || c !== 0);
}
export function setBlend(sprite: PIXI.Sprite, additive: boolean, screen = false) {
  // v7 BLEND_MODES: NORMAL 0, ADD 1, SCREEN 3.
  sprite.blendMode = (v8 ? additive ? screen ? 'screen' : 'add' : 'normal' : additive ? screen ? 3 : 1 : 0) as any;
}

