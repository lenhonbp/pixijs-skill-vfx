#!/usr/bin/env node
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
const files = ['README.md', 'runtime/README.md', 'docs/pack-format.md', 'showcase/index.html', 'skills/lenhon-vfx/SKILL.md'];
for (const file of files) readFileSync(file);
const readme = readFileSync('README.md', 'utf8');
if (!/MIT/i.test(readme) || !/showcase/i.test(readme) || !/runtime/i.test(readme)) throw new Error('README must describe the MIT runtime and showcase');
const skill = readFileSync('skills/lenhon-vfx/SKILL.md', 'utf8');
if (!/^---\nname: lenhon-vfx\ndescription: .+\n/.test(skill)) throw new Error('Agent skill needs name and description frontmatter');
const ids = JSON.parse(readFileSync('showcase/public/packs/free/index.json', 'utf8')).map(p => p.id);
const listed = [...skill.matchAll(/^\| `([a-z-]+)` \|/gm)].map(m => m[1]);
if (listed.join() !== ids.join()) throw new Error('Agent skill pack table must list exactly the free collection, in index order');
const contract = readFileSync('docs/iso-map-contract.md', 'utf8');
const runtimeSrc = readFileSync('runtime/src/index.ts', 'utf8');
if (!/export const ISO_GROUND_SQUASH = 1 \/ Math\.sqrt\(3\);/.test(runtimeSrc)) throw new Error('ISO_GROUND_SQUASH must stay 1 / Math.sqrt(3) (docs/iso-map-contract.md)');
for (const term of [String(1 / Math.sqrt(3)), '35.26439', 'feet_ground', 'se e ne n nw w sw s', 'ISO_GROUND_SQUASH'])
  if (!contract.includes(term)) throw new Error(`docs/iso-map-contract.md must state ${term}`);
// Studio index: every relative link in AGENTS.md and docs/studio/*.md points at a file or folder in this repository, and the
// gate numbers stay as the Founder & CTO set them (docs/studio/gates.md).
const indexDocs = ['AGENTS.md', ...readdirSync('docs/studio').filter(f => f.endsWith('.md')).map(f => `docs/studio/${f}`)];
for (const file of indexDocs) {
  const text = readFileSync(file, 'utf8');
  for (const [, target] of text.matchAll(/\]\(([^)#\s]+)(?:#[^)]*)?\)/g)) {
    if (/^[a-z]+:/i.test(target)) continue;
    if (!existsSync(join(dirname(file), target))) throw new Error(`${file} links to missing ${target}`);
  }
}
const gates = readFileSync('docs/studio/gates.md', 'utf8');
for (const term of ['0.5 B/frame', '45,000,000 B', '47,185,920 B', '19.44', 'Merge', 'Request Changes', 'Reject'])
  if (!gates.includes(term)) throw new Error(`docs/studio/gates.md must state ${term}`);
console.log('Documentation checks passed (runtime README, pack format, showcase docs, agent skill catalog, iso map contract, studio index).');
