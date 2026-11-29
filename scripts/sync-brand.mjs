#!/usr/bin/env node
// Copies the shared lenhon.dev brand files (tokens, chrome markup, self-hosted fonts) from brand/ into another repo.
//   node scripts/sync-brand.mjs ../iso-prop-tile-baker/demo/brand          copy
//   node scripts/sync-brand.mjs --check ../iso-prop-tile-baker/demo/brand  exit 1 if the copy differs
import { cpSync, existsSync, mkdirSync, readFileSync, readdirSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const args = process.argv.slice(2);
const check = args.includes('--check');
const target = args.find(a => !a.startsWith('--'));
if (!target) { console.error('Usage: node scripts/sync-brand.mjs [--check] <target-dir>'); process.exit(2); }
const source = fileURLToPath(new URL('../brand/', import.meta.url));
const files = ['tokens.css', 'chrome.mjs', 'fonts.css', ...readdirSync(join(source, 'fonts')).map(f => `fonts/${f}`)];
const dest = resolve(target);
const stale = files.filter(f => !existsSync(join(dest, f)) || !readFileSync(join(source, f)).equals(readFileSync(join(dest, f))));
if (check) {
  if (stale.length) { console.error(`brand copy in ${dest} is out of date: ${stale.join(', ')}`); process.exit(1); }
  console.log(`brand copy in ${dest} matches.`); process.exit(0);
}
mkdirSync(join(dest, 'fonts'), { recursive: true });
for (const f of files) cpSync(join(source, f), join(dest, f));
console.log(`Copied ${files.length} brand files to ${dest}${stale.length ? ` (${stale.length} changed)` : ' (no change)'}.`);
