import town from './props-feature.json' with { type: 'json' };
import { media } from './catalog.ts';

const origin = 'https://props.lenhon.dev';
const escape = (s: string) => s.replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'})[c]!);
const url = (path: string) => escape(origin + path);
const title = 'Phố Cổ ' + town.release + '.0';
export const featureAssets = town.categories.reduce((n,c)=>n+c.assets,0);

export function addPropsFeature(html: string): string {
  const actions = /<a href="\{\{vfxUrl\}\}"[^>]*>[\s\S]*?<\/a>/;
  // The featured collection follows the live showcase and leads into the technical deep-dive (hero -> showcase -> featured -> deep-dive -> proof).
  const explorer = /<section\s+id="pipeline"(?=\s|>)/;
  // Keep the shared theme/template editable: this change adds only two independent content slots.
  const start = html.indexOf('id="hero-title"');
  const end = html.indexOf('</section>', start);
  const hero = html.slice(start, end);
  if (start < 0 || end < 0 || !actions.test(hero) || !explorer.test(html)) throw new Error('Hub is missing a Phố Cổ feature placement');
  const cards = town.categories.map(c=>`<li class="w-36 shrink-0 snap-start sm:w-auto sm:min-w-0">
    <a href="${url(c.route)}" class="block h-full min-h-11 overflow-hidden rounded-lg border border-line bg-surface hover:border-accent focus-visible:outline-2 focus-visible:outline-accent">
      <img src="${media('/media/props/featured/group-'+c.id+'.webp')}" width="240" height="192" alt="" loading="lazy" decoding="async" class="block w-full bg-ink object-contain">
      <span class="block px-2.5 py-2"><strong lang="vi" class="block text-sm text-text">${escape(c.label)}</strong><small class="mt-1 block text-faint">${c.assets} assets${c.version.split('.')[0]!==town.release?' · v'+escape(c.version.split('.').slice(0,2).join('.')):''}</small></span>
    </a>
  </li>`).join('');
  const section = `<section id="pho-co" aria-labelledby="pho-co-title" class="border-t border-line py-10 sm:py-14">
    <div class="shell">
      <div class="panel grid overflow-hidden md:grid-cols-2 md:items-center">
        <div class="p-4 sm:p-8">
          <p class="kicker">Featured collection · Iso Props</p>
          <h2 id="pho-co-title" lang="vi" class="mt-2 text-2xl font-semibold tracking-tight sm:text-3xl">${title}</h2>
          <p class="mt-3 text-sm leading-relaxed text-muted">${town.assets} isometric buildings, plants, yard objects and ground tiles across ${town.volumes} free volumes. Pick a compact WebP atlas or the full PNG edition. Walls and fences link directly to their separate release.</p>
          <a class="btn btn-primary mt-5 min-h-11 px-4" href="${url(town.route)}">Browse &amp; download ${title} ↗</a>
        </div>
        <a href="${url(town.route)}" aria-label="See the ${title} collection" class="block focus-visible:outline-2 focus-visible:outline-accent">
          <img src="${media('/media/props/featured/street.webp')}" width="820" height="530" alt="A paved Phố Cổ courtyard assembled from the collection’s buildings, plants and yard objects" loading="lazy" decoding="async" class="block h-auto w-full">
        </a>
      </div>
      <ul aria-label="Phố Cổ asset groups" class="rail -mx-4 mt-3 flex scroll-px-4 snap-x snap-mandatory gap-2 overflow-x-auto px-4 pb-1 sm:mx-0 sm:grid sm:snap-none sm:grid-cols-3 sm:overflow-visible sm:px-0 lg:grid-cols-6">${cards}</ul>
    </div>
  </section>
  `;
  return (html.slice(0,start)+hero.replace(actions, m=>m+'\n            <a href="'+url(town.route)+'" class="btn btn-ghost h-11 px-4 text-sm sm:h-10">'+title+' ↗</a>')+html.slice(end))
    .replace(explorer,m=>section+m);
}
