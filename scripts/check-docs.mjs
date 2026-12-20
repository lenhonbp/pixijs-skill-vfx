#!/usr/bin/env node
import { readFileSync } from 'node:fs';
const files = ['README.md', 'runtime/README.md', 'docs/pack-format.md', 'showcase/index.html', 'skills/lenhon-vfx/SKILL.md'];
for (const file of files) readFileSync(file);
const readme = readFileSync('README.md', 'utf8');
if (!/MIT/i.test(readme) || !/showcase/i.test(readme) || !/runtime/i.test(readme)) throw new Error('README must describe the MIT runtime and showcase');
const skill = readFileSync('skills/lenhon-vfx/SKILL.md', 'utf8');
if (!/^---\nname: lenhon-vfx\ndescription: .+\n/.test(skill)) throw new Error('Agent skill needs name and description frontmatter');
const readPacks = file => JSON.parse(readFileSync(file, 'utf8')).packs;
const ids = [
  ...readPacks('showcase/src/instanced-catalog.json'),
  ...readPacks('showcase/src/next-gen-catalog.json'),
  ...readPacks('showcase/src/staged-catalog.json'),
].map(p => p.id);
const listed = [...skill.matchAll(/^\| `([a-z0-9-]+)` \|/gm)].map(m => m[1]);
if (listed.join() !== ids.join()) throw new Error('Agent skill pack table must list exactly the active free collection, in catalog order');
const contract = readFileSync('docs/iso-map-contract.md', 'utf8');
const runtimeSrc = readFileSync('runtime/src/index.ts', 'utf8');
if (!/export const ISO_GROUND_SQUASH = 1 \/ Math\.sqrt\(3\);/.test(runtimeSrc)) throw new Error('ISO_GROUND_SQUASH must stay 1 / Math.sqrt(3) (docs/iso-map-contract.md)');
for (const term of [String(1 / Math.sqrt(3)), '35.26439', 'feet_ground', 'se e ne n nw w sw s', 'ISO_GROUND_SQUASH'])
  if (!contract.includes(term)) throw new Error(`docs/iso-map-contract.md must state ${term}`);
console.log('Documentation checks passed (runtime README, pack format, showcase docs, agent skill catalog, iso map contract).');
