import assert from 'node:assert/strict';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const props = 'https://props.lenhon.dev';
const snapshot = new URL('../src/data/props-feature.json', import.meta.url);
const media = new URL('../public/media/props/featured/', import.meta.url);
const slug = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
const root = /^\/pho-co\/bo-mo-rong\/v([1-9]\d*)\/$/;
const picture = /^\/pho-co\/bo-mo-rong\/v([1-9]\d*)\/(?:street|cards\/[a-z0-9-]+)\.webp$/;
const inRange = (n, max) => Number.isSafeInteger(n) && n > 0 && n <= max;

export function collectionOf(catalog) {
  assert.equal(catalog?.version, 1, 'Unsupported Iso Props catalogue');
  const featured = catalog.featuredCollections;
  assert(Array.isArray(featured), 'Iso Props has no featured collections');
  const town = featured.filter(x => x && /^pho-co-v[1-9]\d*$/.test(x.id)).sort((a,b) => Number(b.id.slice(8))-Number(a.id.slice(8)))[0];
  assert(town, 'Missing Phố Cổ feature in Iso Props');
  const release = root.exec(town.route)?.[1];
  assert(release && town.id === 'pho-co-v' + release && town.poster === town.route + 'street.webp', 'Invalid Phố Cổ release');
  assert(inRange(town.assets, 1000) && inRange(town.volumes, 100), 'Invalid collection counts');
  assert(Array.isArray(town.categories) && inRange(town.categories.length, 12), 'Invalid Phố Cổ categories');
  const ids = new Set();
  const categories = town.categories.map(c => {
    assert(c && typeof c.id === 'string' && slug.test(c.id) && c.id.length <= 48 && !ids.has(c.id), 'Invalid Phố Cổ category ID');
    ids.add(c.id);
    const [path, anchor, extra] = String(c.route).split('#');
    const version = root.exec(path)?.[1];
    const imageVersion = picture.exec(c.image)?.[1];
    assert(!extra && version && slug.test(anchor ?? '') && imageVersion === version && c.image.startsWith(path+'cards/'), 'Invalid Phố Cổ media/route');
    assert(/^([1-9]\d*)\.\d+\.\d+$/.test(c.version) && c.version.split('.')[0] === version, 'Invalid category version');
    assert(typeof c.label === 'string' && c.label.trim() === c.label && inRange(c.label.length, 80) && inRange(c.assets, 1000), 'Invalid category metadata');
    return {id:c.id,label:c.label,route:c.route,image:c.image,assets:c.assets,version:c.version};
  });
  assert.equal(categories.filter(c => c.version.split('.')[0] === release).reduce((n,c)=>n+c.assets,0), town.assets, 'Phố Cổ count differs from its categories');
  return {id:town.id, route:town.route, poster:town.poster, release, assets:town.assets, volumes:town.volumes, categories};
}

class FetchUnavailable extends Error {}
async function bytes(path, limit) {
  let response;
  try {
    response = await fetch(props+path,{redirect:'error',signal:AbortSignal.timeout(6500)});
    if (!response.ok) throw new Error('HTTP '+response.status);
  } catch (error) { throw new FetchUnavailable(path, {cause:error}); }
  const parts = [];
  let size = 0;
  const reader = response.body.getReader();
  try {
    while (true) {
      const {done,value} = await reader.read().catch(error=>{ throw new FetchUnavailable(path,{cause:error}); });
      if (done) break;
      size += value.byteLength;
      assert(size <= limit, 'Iso Props download too large: '+path);
      parts.push(value);
    }
  } finally { await reader.cancel().catch(()=>{}); }
  return Buffer.concat(parts,size);
}

async function refresh(required) {
  try {
    const catalog = JSON.parse((await bytes('/packs/catalog.json',128_000)).toString('utf8'));
    const town = collectionOf(catalog);
    const rows = [['street',town.poster,96*1024],...town.categories.map(c=>['group-'+c.id,c.image,12*1024])];
    const files = await Promise.all(rows.map(async ([key,path,limit]) => {
      const image = await bytes(path,limit);
      assert(image.length>16 && image.toString('ascii',0,4)==='RIFF' && image.toString('ascii',8,12)==='WEBP','Expected WebP: '+path);
      return [key,image];
    }));
    assert(files.reduce((n,[,b])=>n+b.length,0)<=128*1024,'Phố Cổ feature exceeds 128 KiB of artwork');
    await mkdir(media,{recursive:true});
    await Promise.all(files.map(([key,image])=>writeFile(new URL(key+'.webp',media),image)));
    await writeFile(snapshot,JSON.stringify(town,null,2)+'\n');
    console.log('[hub] Iso Props synchronized:',town.id,town.assets,'assets');
  } catch (error) {
    if (required || !(error instanceof FetchUnavailable)) throw error;
    const saved = JSON.parse(await readFile(snapshot,'utf8'));
    collectionOf({version:1,featuredCollections:[saved]});
    console.warn('[hub] Iso Props unavailable; using last verified snapshot:',saved.id,error.message);
  }
}

if (process.argv[1] && pathToFileURL(resolve(process.argv[1])).href===import.meta.url) {
  const required = process.argv.includes('--fetch');
  if (required || process.env.CF_PAGES==='1') await refresh(required);
}
