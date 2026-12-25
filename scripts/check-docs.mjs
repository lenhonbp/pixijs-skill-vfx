#!/usr/bin/env node
// npm run check:docs: the pages name what is here, link to files that exist, and nothing speaks of the retired floor or its packs.
import { existsSync, readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
const read = file => readFileSync(file, 'utf8'), fail = why => { throw Error(why); };
const PAGES = ['README.md', 'runtime/README.md', 'docs/pack-format.md', 'docs/pack-hosting.md', 'brand/README.md'];
for (const page of PAGES) for (const [, to] of read(page).matchAll(/\]\((?!https?:|mailto:|#)([^)#\s]+)/g)) if (!existsSync(resolve(dirname(page), to))) fail(`${page} links to ${to}, which is not here`);
const readme = read('README.md'), clips = JSON.parse(read('showcase/clips.json')), version = JSON.parse(read('runtime/package.json')).version, index = read('runtime/src/index.ts');
if (!/MIT/.test(readme) || !/showcase/i.test(readme) || !/runtime/i.test(readme)) fail('README must describe the MIT runtime and the showcase');
if (!readme.includes(`: ${clips.length} wuxia skill effects`) || !readme.includes(`Showcase-${clips.length}_effects`)) fail(`README must say how many effects the showcase has: ${clips.length}`);
if (!readme.includes(`The source here is ${version}`)) fail(`README must name the version of the runtime source: ${version}`);
if (!/export const ISO_GROUND_SQUASH = 0\.5;/.test(index)) fail('ISO_GROUND_SQUASH is 0.5: a floor seen from 30 degrees');
for (const file of [...PAGES, 'runtime/src/index.ts', 'runtime/src/format.ts', 'runtime/src/lifecycle-spec.ts']) if (/35\.26|0\.577|sqrt\(3\)/.test(read(file))) fail(`${file} still speaks of the retired floor`);
console.log('Documentation checks passed (links, counts, version, floor angle).');
