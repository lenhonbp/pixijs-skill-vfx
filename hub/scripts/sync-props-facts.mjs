// Refreshes src/data/props-facts.json from the live Iso Props library before a build (npm `prebuild`), so the site states the packs and
// items props.lenhon.dev lists. Offline, or if the lists look wrong, the committed snapshot stays. `--fetch` makes a failure fatal.
import assert from 'node:assert/strict';
import { readFile, writeFile } from 'node:fs/promises';

const source = 'https://props.lenhon.dev/packs/';
const snapshot = new URL('../src/data/props-facts.json', import.meta.url);

/** Every pack of the library once, and every item once (a few packs share an item). */
export function factsOf(catalog, index) {
  assert.equal(catalog?.version, 1, 'unknown catalogue version');
  assert.equal(index?.version, 1, 'unknown item index version');
  assert(Array.isArray(catalog.library) && catalog.library.length > 0, 'the catalogue has no library');
  const packs = new Set(catalog.library.flatMap(section => section.packs.map(pack => pack.id ?? pack.route)));
  const items = new Set(index.items.map(item => item.id));
  assert(packs.size > 0 && items.size >= packs.size && items.size < 10000, 'the counts look wrong');
  return { packs: packs.size, items: items.size };
}

async function main() {
  const load = async name => {
    const response = await fetch(source + name, { redirect: 'error', signal: AbortSignal.timeout(8000) });
    assert(response.ok, `${name} answered ${response.status}`);
    return response.json();
  };
  try {
    const next = factsOf(...await Promise.all([load('catalog.json'), load('items.json')]));
    const old = JSON.parse(await readFile(snapshot, 'utf8'));
    if (old.packs === next.packs && old.items === next.items) return console.log(`Iso Props unchanged: ${next.packs} packs, ${next.items} items`);
    await writeFile(snapshot, JSON.stringify({ source, checked: new Date().toISOString().slice(0, 10), ...next }, null, 2) + '\n');
    console.log(`Iso Props refreshed: ${next.packs} packs, ${next.items} items`);
  } catch (error) {
    if (process.argv.includes('--fetch')) throw error;
    console.warn(`[hub] Iso Props library unavailable (${error.message}), using the committed snapshot`);
  }
}

if (import.meta.url === `file://${process.argv[1]}`) await main();
