import assert from 'node:assert/strict';
import { test } from 'node:test';
import { readFileSync } from 'node:fs';
import { collectionOf } from '../scripts/sync-props-feature.mjs';

const shipped=JSON.parse(readFileSync(new URL('../src/data/props-feature.json',import.meta.url),'utf8'));
const catalog=t=>({version:1,featuredCollections:[t]});
test('features the current Phố Cổ collection without rolling the older walls and fences into its count',()=>{
  const feature=collectionOf(catalog(shipped));
  assert.deepEqual(feature,shipped);
  assert.equal(feature.categories.filter(c=>c.version.startsWith(feature.release+'.')).reduce((n,c)=>n+c.assets,0),feature.assets);
  assert(feature.categories.some(c=>c.id==='walls' && c.route.endsWith('#walls')));
  assert(feature.categories.some(c=>c.id==='fences' && c.route.endsWith('#fences')));
});
test('rejects count drift, duplicate groups and cross-origin links or images',()=>{
  for(const corrupt of [
    t=>{t.assets+=1;},
    t=>{t.categories.push(t.categories[0]);},
    t=>{t.categories[0].route='//elsewhere.test/';},
    t=>{t.categories[0].image='https://elsewhere.test/x.webp';},
    t=>{t.categories[0].image=t.route+'cards/../../x.webp';},
    t=>{t.categories[0].version='0.1.0';},
  ]){
    const row=structuredClone(shipped);
    corrupt(row);
    assert.throws(()=>collectionOf(catalog(row)));
  }
});
