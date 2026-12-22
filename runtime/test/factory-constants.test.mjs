// Copyright (c) 2026 Le Nhon Studio <contact@lenhon.dev> — MIT
// runtime/src/factory-constants.ts is generated upstream and is the only definition of what it holds.
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFileSync, readdirSync } from 'node:fs';
import test from 'node:test';
import { build } from 'esbuild';

const src = new URL('../src/', import.meta.url), text = readFileSync(new URL('factory-constants.ts', src), 'utf8');
const names = [...text.matchAll(/^export const (\w+)/gm)].map((m) => m[1]);
const modules = ['portable-effect', 'contacts', 'procedural-ribbon', 'anchors', 'ramp', 'v23-layers', 'sfx-pool'];
const compiled = await build({
  stdin: { resolveDir: src.pathname, loader: 'ts', contents: `export * as shared from './factory-constants';\n${modules.map((m, i) => `export * as m${i} from './${m}';`).join('\n')}` },
  bundle: true, write: false, format: 'esm', platform: 'node',
  plugins: [{ name: 'no-pixi', setup(b) {
    b.onResolve({ filter: /^pixi\.js$/ }, () => ({ path: 'pixi', namespace: 'stub' }));
    b.onLoad({ filter: /.*/, namespace: 'stub' }, () => ({ contents: 'export class Texture {} export class Rectangle {} export class Container {} export class Matrix {} export const VERSION = "8.0.0";', loader: 'js' }));
  } }],
});
const { shared, ...rest } = await import(`data:text/javascript;base64,${Buffer.from(compiled.outputFiles[0].contents).toString('base64')}`);

test('the generated file has not been edited by hand', () => {
  const body = text.slice(text.indexOf('\n\n') + 2);
  assert.equal(createHash('sha256').update(body).digest('hex'), text.match(/^\/\/ body-sha256: ([0-9a-f]{64})$/m)?.[1]);
});

test('every shared constant is the generated object itself, not a second definition', () => {
  for (const name of names) {
    const owners = Object.values(rest).filter((m) => name in m);
    assert.ok(owners.length, `${name} is exported by no runtime module`);
    for (const m of owners) assert.equal(m[name], shared[name], name);
    if (typeof shared[name] === 'object') assert.ok(Object.isFrozen(shared[name]), name);
  }
  // Primitives have no identity, so look for a second declaration as well.
  for (const file of readdirSync(src)) if (file !== 'factory-constants.ts') for (const [, name] of readFileSync(new URL(file, src), 'utf8').matchAll(/^(?:export )?(?:const|let|enum) (\w+)[^=\n]*=(?!>| *(?:shared\.|SHARED_))/gm)) assert.ok(!names.includes(name), `${file} defines ${name} again`);
});

test('contact codes follow the order of the type list, and the ribbon slots fill the uniform buffer', () => {
  assert.deepEqual(shared.CONTACT_TYPES.map((t) => shared.CONTACT_TYPE_CODE[t]), shared.CONTACT_TYPES.map((_, i) => i));
  assert.deepEqual(Object.values(shared.RibbonUniform).sort((a, b) => a - b), Array.from({ length: shared.RIBBON_UNIFORM_FLOATS }, (_, i) => i));
});

test('an uncoloured ribbon carries the shared palette in its own slots', () => {
  const { ProceduralRibbonMeshBuffers } = rest.m2, { RibbonUniform: U, RIBBON_DEFAULT_PALETTE: P } = shared, u = new ProceduralRibbonMeshBuffers(4).uniforms;
  const hex = (r) => [r, r + 1, r + 2].reduce((c, i) => (c << 8) | Math.round(u[i] * 255), 0);
  assert.deepEqual([hex(U.CORE_R), hex(U.MAIN_R), hex(U.RIM_R), u[U.ALPHA]], [P.core, P.main, P.rim, 1]);
});
