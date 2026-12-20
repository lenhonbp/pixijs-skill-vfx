// Copyright (c) 2026 Le Nhon Studio <contact@lenhon.dev> — MIT
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { build } from 'esbuild';

async function loadCatalog(data) {
  const compiled = await build({
    entryPoints: ['showcase/src/catalog.ts'], bundle: true, write: false, format: 'esm', platform: 'node',
    plugins: data ? [{ name: 'catalog-data-fixture', setup(builder) {
      builder.onLoad({ filter: /catalog-data\.json$/ }, () => ({ contents: JSON.stringify(data), loader: 'json' }));
    } }] : [],
  });
  return import(`data:text/javascript;base64,${Buffer.from(compiled.outputFiles[0].contents).toString('base64')}`);
}
const { collections, productDefinitions, resolveCatalog, getProductAction, filterProducts, validateCatalogData, splitSeal } = await loadCatalog();
const catalogData = JSON.parse(readFileSync('showcase/src/catalog-data.json', 'utf8'));
const instancedCatalog = JSON.parse(readFileSync('showcase/src/instanced-catalog.json', 'utf8'));
const nextGenCatalog = JSON.parse(readFileSync('showcase/src/next-gen-catalog.json', 'utf8'));
const stagedCatalog = JSON.parse(readFileSync('showcase/src/staged-catalog.json', 'utf8'));
const activePacks = [...instancedCatalog.packs, ...nextGenCatalog.packs, ...stagedCatalog.packs];
const activeDefinitions = [...instancedCatalog.products, ...nextGenCatalog.products, ...stagedCatalog.products];
const fresh = () => structuredClone(activeDefinitions);
const fixtureCollection = {
  id: 'fixture-premium', name: 'Synthetic premium collection', description: 'Test-only collection metadata.',
  accent: '#d6b477', symbol: '✧',
};
const fixtureCollections = [...collections, fixtureCollection];
const premiumDefinition = () => ({
  id: 'fixture-premium', collectionId: fixtureCollection.id, tier: 'premium', status: 'coming-soon',
  name: { en: 'Synthetic collection', vi: 'Bộ hiệu ứng thử nghiệm' },
  description: 'Test-only future Premium metadata, independent of the published catalog.',
  includes: [], compatibility: [],
});
function mutatePremium(change) {
  const premium = premiumDefinition();
  change(premium);
  return [...fresh(), premium];
}
const resolveFixture = definitions => resolveCatalog(activePacks, definitions, fixtureCollections);

test('active production catalog references all 10 modern & Next-Gen free skills with zero legacy entries', () => {
  assert.equal(productDefinitions.length, 0);
  const products = resolveCatalog(activePacks, activeDefinitions);
  const free = products.filter(p => p.tier === 'free');
  assert.equal(free.length, 10);
  assert.deepEqual(free.map(p => p.packId), activePacks.map(p => p.id));
  for (const product of free) {
    assert.deepEqual(product.name, activePacks.find(p => p.id === product.packId).name);
    assert.equal(getProductAction(product).kind, 'download');
    assert.equal(product.collectionId, 'free-collection');
    assert.ok(product.description);
    assert.match(product.includes.join(' '), /README/);
    assert.match(product.compatibility.join(' '), /separately/);
  }
});

test('imported catalog data validates version, collection identity and supported fields', () => {
  const valid = validateCatalogData(catalogData);
  assert.equal(valid.version, 1);
  assert.equal(valid.products.length, 0);
  assert.throws(() => validateCatalogData({ ...catalogData, version: 2 }), /unsupported data version/);
  assert.throws(() => validateCatalogData({ ...catalogData, version: '1' }), /unsupported data version/);
  assert.throws(() => validateCatalogData({ ...catalogData, sourcePath: '/private/recipes' }), /unsupported fields/);
  assert.throws(() => validateCatalogData({ ...catalogData, collections: [] }), /nonempty list/);
  assert.throws(() => validateCatalogData({ ...catalogData, collections: [...catalogData.collections, catalogData.collections[0]] }), /duplicate collection/);
  const invalid = structuredClone(catalogData);
  invalid.collections[0].accent = 'url(https://media.test/theme)';
  assert.throws(() => validateCatalogData(invalid), /hex color/);
});

test('Free metadata requires descriptions and rejects duplicate or playback fields', () => {
  const invalid = { ...structuredClone(catalogData), products: fresh() };
  delete invalid.products[0].description;
  assert.throws(() => validateCatalogData(invalid), /description must be nonempty/);
  assert.throws(() => validateCatalogData({ ...catalogData, products: [...fresh(), fresh()[0]] }), /duplicate product/);
  invalid.products[0] = { ...fresh()[0], name: { en: 'Wrong name', vi: 'Wrong name' } };
  assert.throws(() => validateCatalogData(invalid), /unsupported fields in free definition/);
  const badStatus = { ...structuredClone(catalogData), collections: fixtureCollections,
    products: mutatePremium(p => { p.status = ['available']; }) };
  assert.throws(() => validateCatalogData(badStatus), /tier or status/);
});

test('a data-only export update reaches the catalog without editing TypeScript', async () => {
  const updated = { ...structuredClone(catalogData), products: fresh() };
  const effect = updated.products.find(p => p.id === 'cu-kiem');
  effect.description = 'Updated release description supplied through the data fixture.';
  updated.collections[0].name = 'Updated collection in data fixture';
  const imported = await loadCatalog(updated);
  const product = imported.resolveCatalog(activePacks).find(p => p.id === 'cu-kiem');
  assert.equal(product.description, effect.description);
  assert.equal(product.collection.name, updated.collections[0].name);
  assert.deepEqual(product.name, activePacks.find(p => p.id === 'cu-kiem').name);
  assert.equal(product.element, activePacks.find(p => p.id === 'cu-kiem').element);
  assert.equal(imported.getProductAction(product).kind, 'download');
  assert.equal(imported.resolveCatalog(activePacks).length, 10);
});

test('the published catalog contains only the 10 Free effects and their used collection', () => {
  const products = resolveCatalog(activePacks, activeDefinitions);
  assert.equal(products.length, 10);
  assert.deepEqual([...new Set(products.map(product => product.tier))], ['free']);
  assert.deepEqual(collections.map(collection => collection.id), ['free-collection']);
  for (const product of products) {
    assert.deepEqual(getProductAction(product), { kind: 'download', stores: [] });
    assert.equal(product.status, 'available');
    assert.equal(product.stores, undefined);
    assert.equal(product.preview, undefined);
  }
});

test('missing, duplicate and unlisted packs fail before rendering a broken catalog', () => {
  assert.throws(() => resolveCatalog(activePacks.slice(1), activeDefinitions), /missing free pack/);
  assert.throws(() => resolveCatalog([...activePacks, activePacks[0]], activeDefinitions), /duplicate pack/);
  assert.throws(() => resolveCatalog(activePacks, activeDefinitions.slice(1)), /has no product entry/);
  assert.throws(() => resolveCatalog(activePacks, [...fresh(), fresh()[0]]), /duplicate product/);
  const definitions = fresh();
  definitions[1].packId = definitions[0].packId;
  assert.throws(() => resolveCatalog(activePacks, definitions), /duplicate pack reference/);
});

test('premium release requires a supported product URL and coming-soon gates prepared links', () => {
  assert.throws(() => resolveFixture(mutatePremium(p => { p.status = 'available'; })), /need a store URL/);
  const definitions = mutatePremium(p => {
    p.stores = [{ store: 'itch', url: 'https://fixture-studio.itch.io/vfx-collection' },
      { store: 'gumroad', url: 'https://fixture-studio.gumroad.com/l/vfx-collection' }];
  });
  let product = resolveFixture(definitions).find(p => p.tier === 'premium');
  assert.deepEqual(getProductAction(product), { kind: 'coming-soon', stores: [] });
  const released = definitions.find(p => p.tier === 'premium');
  released.status = 'available';
  released.includes = []; released.compatibility = [];
  assert.throws(() => resolveFixture(definitions), /confirmed contents and compatibility/);
  released.includes = ['Synthetic test bundle'];
  released.compatibility = ['Synthetic test target'];
  product = resolveFixture(definitions).find(p => p.tier === 'premium');
  assert.equal(getProductAction(product).kind, 'purchase');
  assert.equal(getProductAction(product).stores.length, 2);
});

test('unsafe, placeholder and non-product checkout URLs are rejected', () => {
  for (const url of ['javascript:alert(1)', 'http://fixture.itch.io/vfx', '#itch-link-tbd',
    'https://example.itch.io/vfx', 'https://fixture.itch.io/vfx#buy', 'https://fixture.itch.io/',
    'https://fixture.itch.io.evil.test/vfx', 'https://user:pass@fixture.itch.io/vfx', 'https://fixture.itch.io/%E0%A4%A']) {
    assert.throws(() => resolveFixture(mutatePremium(p => { p.stores = [{ store: 'itch', url }]; })), /Catalog:/, url);
  }
  assert.throws(() => resolveFixture(mutatePremium(p => { p.stores = [{ store: 'gumroad', url: 'https://gumroad.com/discover' }]; })), /product/);
});

test('premium video previews accept media assets and reject full packs or executable URLs', () => {
  const definitions = mutatePremium(p => { p.preview = { type: 'video', src: 'previews/launch.mp4', poster: 'previews/launch.webp' }; });
  assert.ok(resolveFixture(definitions).find(p => p.tier === 'premium').preview);
  for (const src of ['javascript:alert(1)', 'data:video/mp4;base64,AAA', '../private/launch.mp4',
    'packs/premium/launch.vfxb', 'https://media.test/launch.vfxb', 'https://media.test/placeholder.mp4']) {
    assert.throws(() => resolveFixture(mutatePremium(p => { p.preview = { type: 'video', src }; })), /Catalog:/, src);
  }
  assert.throws(() => resolveFixture(mutatePremium(p => { p.packId = 'cu-kiem'; })), /premium definitions/);
});

test('invalid product metadata is rejected and discovery supports tier, collection and Vietnamese names', () => {
  assert.throws(() => resolveFixture(mutatePremium(p => { p.collectionId = 'missing'; })), /unknown collection/);
  assert.throws(() => resolveFixture(mutatePremium(p => { p.status = 'unpublished'; })), /status/);
  assert.throws(() => resolveFixture(mutatePremium(p => { p.description = ''; })), /nonempty/);
  const products = resolveCatalog(activePacks, activeDefinitions);
  assert.equal(filterProducts(products, { tier: 'premium' }).length, 0);
  assert.equal(filterProducts(products, { tier: 'free', element: 'hoa' }).length, 2);
  assert.equal(filterProducts(products, { collectionId: 'free-collection' }).length, 10);
  assert.equal(filterProducts(products, { query: 'cu kiem' })[0].id, 'cu-kiem');
  assert.equal(filterProducts(products, { query: 'van kiem tram ma' })[0].id, 'van-kiem-tram-ma');
  assert.deepEqual(filterProducts(products, { query: 'Han Bang Kiem Tran' }).map(product => product.id), ['han-bang-kiem-tran']);
  assert.equal(filterProducts(products, { query: 'missing effect' }).length, 0);
  const syntheticProducts = resolveFixture(mutatePremium(p => { p.includes = ['Ánh Sáng Thử Nghiệm — Test Spark']; }));
  assert.deepEqual(filterProducts(syntheticProducts, { tier: 'premium' }).map(product => product.id), ['fixture-premium']);
  assert.deepEqual(filterProducts(syntheticProducts, { collectionId: 'fixture-premium' }).map(product => product.id), ['fixture-premium']);
  for (const query of ['Bộ hiệu ứng thử nghiệm', 'bo hieu ung thu nghiem', 'Ánh Sáng Thử Nghiệm', 'anh sang thu nghiem', 'Test Spark']) {
    assert.deepEqual(filterProducts(syntheticProducts, { query }).map(product => product.id), ['fixture-premium']);
  }
});

test('staged previews list exactly the QA assets they play, by size and SHA-256', async () => {
  const { createHash } = await import('node:crypto');
  const { readdirSync } = await import('node:fs');
  assert.ok(stagedCatalog.packs.length >= 1);
  assert.deepEqual(stagedCatalog.products.map(p => p.packId), stagedCatalog.packs.map(p => p.id));
  // The same filter showcase/staged-fx.ts emits under fx/.
  const fxFilter = /^(atlas.*\.json|.*\.atlas\.json|heading-\d{3}\.json|.*\.skill\.v2\.json|.*\.webp|[a-z0-9-]+-[a-f0-9]{12}\.wav)$/;
  for (const pack of stagedCatalog.packs) {
    assert.equal(pack.format, 'lenhon-vfx-staged-preview');
    const dirs = [...new Set(pack.files.map(f => f.file.split('/')[0]))];
    const served = dirs.flatMap(dir => readdirSync(`staging/${dir}`).filter(f => fxFilter.test(f)).map(f => `${dir}/${f}`));
    assert.deepEqual(pack.files.map(f => f.file).sort(), served.sort(), pack.id);
    for (const { file, bytes, sha256 } of pack.files) {
      const data = readFileSync(`staging/${file}`);
      assert.equal(data.length, bytes, file);
      assert.equal(createHash('sha256').update(data).digest('hex'), sha256, file);
    }
    assert.equal(pack.bytes, pack.files.reduce((n, f) => n + f.bytes, 0), pack.id);
    if (pack.sound) {
      const audio = JSON.parse(readFileSync(pack.sound.metadata, 'utf8'));
      const soundDir = pack.sound.file.split('/')[0];
      assert.equal(pack.sound.file, `${soundDir}/${audio.file}`);
      assert.equal(pack.files.find(f => f.file === pack.sound.file).sha256, audio.sha256);
    }
  }
  const products = resolveCatalog(activePacks, activeDefinitions);
  for (const pack of stagedCatalog.packs) assert.equal(products.find(p => p.id === pack.id).name.en, pack.name.en);
});

test('a bracketed seal is shown apart from the name, with the star, and plain names pass through', () => {
  assert.deepEqual(splitSeal('⭐ Giant Sword [A15 Hardware Telemetry Pending]'), { name: 'Giant Sword', seal: '⭐ A15 Hardware Telemetry Pending' });
  assert.deepEqual(splitSeal('⭐ Vạn Kiếm Trảm Ma [Chromium Zero-GC Verified (A15 Hardware Telemetry Pending)]'), { name: 'Vạn Kiếm Trảm Ma', seal: '⭐ Chromium Zero-GC Verified (A15 Hardware Telemetry Pending)' });
  assert.deepEqual(splitSeal('Frost Sword Formation [Beta]'), { name: 'Frost Sword Formation', seal: 'Beta' });
  for (const plain of ['Giant Sword', 'Cự Kiếm', '⭐ Star Fall']) assert.deepEqual(splitSeal(plain), { name: plain, seal: '' });
  // Every published name splits into a non-empty name, so no card or title is ever left blank.
  for (const pack of activePacks)
    for (const name of [pack.name.en, pack.name.vi]) assert.ok(splitSeal(name).name.length > 0, name);
});

test('the 5 Next-Gen R2 packs resolve cleanly in the showcase catalog with 8 directions and 4-phase lifecycle metadata', () => {
  const expectedIds = [
    'hoa-long-pha-thien',
    'loi-than-giang-the-nextgen',
    'bang-phong-kiem-vu',
    'kim-chung-tran-ma',
    'phong-loi-than-kich',
  ];
  assert.deepEqual(nextGenCatalog.packs.map(p => p.id), expectedIds);
  assert.deepEqual(nextGenCatalog.products.map(p => p.packId), expectedIds);
  for (const pack of nextGenCatalog.packs) {
    assert.equal(pack.format, 'lenhon-nextgen-direction-bundle');
    assert.match(pack.url, /^https:\/\/pub-7fe121e57ee84d0085a3e618f4424634\.r2\.dev\/skills\/next-gen\/[a-z0-9-]+\.vfxb$/);
    assert.equal(pack.audioSyncOffsetMs, 19.44);
    assert.equal(pack.lifecycle.impact.audio.syncOffsetMs, 19.44);
    assert.deepEqual(Object.keys(pack.directions).map(Number).sort((a, b) => a - b), [45, 90, 135, 180, 225, 270, 315]);
    assert.ok(pack.rgba8Cap <= 45000000);
  }
  const products = resolveCatalog(activePacks, activeDefinitions);
  assert.equal(products.length, 10);
});
