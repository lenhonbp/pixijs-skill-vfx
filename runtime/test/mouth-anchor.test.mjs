// Copyright (c) 2026 Le Nhon Studio <contact@lenhon.dev> — https://github.com/lenhonbp/pixijs-skill-vfx
// SPDX-License-Identifier: MIT
// The mouth of a rig: its mouth or jaw bone, else the head bone plus an analytic offset, never the top of the head.
import assert from 'node:assert/strict';
import test from 'node:test';
import { build } from 'esbuild';

const compiled = await build({ entryPoints: [new URL('../src/anchors.ts', import.meta.url).pathname], bundle: true, write: false, format: 'esm', platform: 'neutral' });
const { ANCHOR_MAP, SKELETON_ALIASES, anchorsFromSkeleton } = await import(`data:text/javascript;base64,${Buffer.from(compiled.outputFiles[0].contents).toString('base64')}`);

// A standing rig with Mixamo bone names, 180 px tall, facing right: a top-of-head bone, no mouth or jaw bone.
const bones = { 'mixamorig:Head': { x: 409, y: 338 }, 'mixamorig:HeadTop_End': { x: 416, y: 320 }, 'mixamorig:RightHand': { x: 454, y: 388 } };
const pose = { bones, feet: { x: 400, y: 500 }, height: 180 };

test('no alias names a top-of-head bone as the mouth', () => {
  assert.deepEqual(SKELETON_ALIASES.mouth.filter((n) => /top/i.test(n)), []);
});

test('a Mixamo pose: the mouth is in front of and below the head bone, not at the top of the head', () => {
  const out = anchorsFromSkeleton(pose);
  assert.deepEqual(out.head, { x: 0.05, y: 0.9 });
  // Head bone where the default table has the head, so the mouth is the default mouth.
  assert.deepEqual(out.mouth, ANCHOR_MAP.mouth);
});

test('the same pose mirrored to face left gives the same normalized mouth', () => {
  const mirrored = Object.fromEntries(Object.entries(bones).map(([n, p]) => [n, { x: 800 - p.x, y: p.y }]));
  assert.deepEqual(anchorsFromSkeleton({ ...pose, bones: mirrored, facing: -1 }), anchorsFromSkeleton(pose));
});

test('the mouth follows a moving head, and turns with headTilt', () => {
  const crouched = { ...pose, bones: { Head: { x: 436, y: 392 } } };
  assert.deepEqual(anchorsFromSkeleton(crouched).mouth, { x: 0.3, y: 0.55 });
  // Head bone at (0.05, 0.9). A quarter turn forward points the face at the ground, a quarter turn back at the sky.
  assert.deepEqual(anchorsFromSkeleton({ ...pose, headTilt: Math.PI / 2 }).mouth, { x: 0, y: 0.8 });
  assert.deepEqual(anchorsFromSkeleton({ ...pose, headTilt: -Math.PI / 2 }).mouth, { x: 0.1, y: 1 });
  assert.throws(() => anchorsFromSkeleton({ ...pose, headTilt: NaN }), RangeError);
});

test('a mouth or jaw bone wins over the offset, and a rig without a head keeps the default mouth', () => {
  for (const name of ['jaw', 'Mouth']) assert.deepEqual(anchorsFromSkeleton({ ...pose, bones: { ...bones, [name]: { x: 418, y: 344 } }, headTilt: 1 }).mouth, { x: 0.1, y: 0.867 });
  assert.deepEqual(anchorsFromSkeleton({ ...pose, aliases: { mouth: ['mixamorig:RightHand'] } }).mouth, { x: 0.3, y: 0.622 });
  assert.equal('mouth' in anchorsFromSkeleton({ ...pose, bones: { chest: { x: 409, y: 400 } } }), false);
});
