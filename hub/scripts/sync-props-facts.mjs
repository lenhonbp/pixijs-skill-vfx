// Refreshes src/data/props-facts.json from the live Iso Props catalogue before a build (npm `prebuild`), so the profile states
// the packs and models props.lenhon.dev actually lists. Offline, or if the catalogue looks wrong, the committed snapshot stays
// and the build goes on with it (the page then shows the counts of the last good refresh). `--fetch` makes a failure fatal.
import assert from 'node:assert/strict';
import { readFile, writeFile } from 'node:fs/promises';

const source = 'https://props.lenhon.dev/packs/catalog.json';
const snapshot = new URL('../src/data/props-facts.json', import.meta.url);

/** Totals from the catalogue's library sections: every downloadable pack once, and the models it holds. */
export function factsOf(catalog) {
  assert.equal(catalog?.version, 1, 'Unsupported Iso Props catalogue');
  assert(Array.isArray(catalog.library) && catalog.library.length > 0, 'Iso Props catalogue has no library');
  const packs = new Map();
  for (const section of catalog.library) {
    assert(Array.isArray(section.packs) && section.packs.length > 0, `empty library section ${section.id}`);
    for (const pack of section.packs) {
      const id = pack.id ?? pack.route;
      assert(typeof id === 'string' && id && Number.isSafeInteger(pack.assets) && pack.assets > 0 && pack.assets < 1000, `bad pack in ${section.id}`);
      packs.set(id, pack.assets);
    }
  }
  return { packs: packs.size, models: [...packs.values()].reduce((n, a) => n + a, 0), collections: catalog.library.length };
}

async function main() {
  const required = process.argv.includes('--fetch');
  try {
    const response = await fetch(source, { redirect: 'error', signal: AbortSignal.timeout(8000) });
    assert(response.ok, `${source} answered ${response.status}`);
    const facts = factsOf(await response.json());
    const old = JSON.parse(await readFile(snapshot, 'utf8'));
    const next = { source, checked: new Date().toISOString().slice(0, 10), ...facts };
    if (old.packs === next.packs && old.models === next.models && old.collections === next.collections) {
      console.log(`Iso Props facts unchanged: ${facts.packs} packs, ${facts.models} models, ${facts.collections} collections`);
      return;
    }
    await writeFile(snapshot, JSON.stringify(next, null, 2) + '\n');
    console.log(`Iso Props facts refreshed: ${facts.packs} packs, ${facts.models} models, ${facts.collections} collections`);
  } catch (error) {
    if (required) throw error;
    console.warn(`[hub] Iso Props catalogue unavailable (${error.message}), using the committed snapshot`);
  }
}

if (import.meta.url === `file://${process.argv[1]}`) await main();
