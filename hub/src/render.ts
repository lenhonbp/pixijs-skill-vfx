// Build-time HTML for the Asset Explorer. Vite's index.html transform calls `fill()`, so the
// deployed page ships every card as static markup; main.ts only adds tabs, filters, previews and downloads.
import { type Card, type Release, type Spec, FEATURED, HERO_VFX, TARGET_FPS, propsCards, vfxCards } from './data/catalog.ts';
import { site } from './site.config.ts';

const esc = (s: string | number) => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!);

export const icon = {
  out: '<svg viewBox="0 0 16 16" width="12" height="12" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M5.5 4.5h6v6M11.5 4.5l-7 7"/></svg>',
  down: '<svg viewBox="0 0 16 16" width="12" height="12" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M8 2.5v8M4.5 7 8 10.5 11.5 7M3 13.5h10"/></svg>',
  play: '<svg viewBox="0 0 16 16" width="10" height="10" fill="currentColor" aria-hidden="true"><path d="M4 2.8v10.4L13 8z"/></svg>',
  expand: '<svg viewBox="0 0 16 16" width="11" height="11" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M9.5 2.5h4v4M6.5 13.5h-4v-4M13.5 2.5 9 7M2.5 13.5 7 9"/></svg>',
  spin: '<svg viewBox="0 0 16 16" width="11" height="11" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" aria-hidden="true"><path d="M13 8a5 5 0 1 1-1.5-3.6M13 2.5v2.5h-2.5"/></svg>',
};

const tone: Record<NonNullable<Spec['tone']>, string> = {
  plain: 'border-line text-muted',
  accent: 'border-accent/30 text-accent bg-accent/5',
  ok: 'border-ok/30 text-ok bg-ok/5',
  warn: 'border-warn/35 text-warn bg-warn/5',
};

function badge(s: Spec, extra = ''): string {
  return `<li class="badge${extra ? ` ${extra}` : ''} ${tone[s.tone ?? 'plain']}"${s.title ? ` title="${esc(s.title)}"` : ''}>${esc(s.label)}</li>`;
}

/**
 * The glance row of a card: the three standard performance badges, tier first. The tier badge is the one that varies (A15 Verified or
 * Desktop Tier), so it is the only one a phone tile keeps; PixiJS 8.x and WebP Atlas move into the card's Specs expander.
 */
function perf(c: Card): string {
  const zeroGc = c.badges.find(b => b.label === 'Zero-GC'), tier = c.badges[3];
  if (!zeroGc || !tier) throw new Error(`${c.id}: the catalog must supply the Zero-GC and tier badges`);
  return [badge(tier), badge({ label: `${TARGET_FPS} FPS`, tone: 'accent', title: c.fps.title }, 'card-perf-x'), badge(zeroGc, 'card-perf-x')].join('');
}

/** "the 1 heavier one ships" / "the N heavier ones ship": the noun and verb agree with the count. */
export function heavyPhrase(n: number): string {
  return n === 1 ? 'the 1 heavier one ships' : `the ${n} heavier ones ship`;
}

function preview(card: Card, index: number): string {
  const eager = card.kind === 'vfx' && index < 3; // props start in a hidden tab
  const img = `<img src="${card.poster.src}" width="${card.poster.width}" height="${card.poster.height}" alt="${esc(card.poster.alt)}" ${eager ? 'fetchpriority="high"' : 'loading="lazy"'} decoding="async" class="absolute inset-0 size-full object-cover transition duration-500 group-hover:scale-[1.03]">`;
  let hover = '';
  if (card.hover?.type === 'video') {
    hover = `<video class="preview-media absolute inset-0 size-full object-cover opacity-0 transition-opacity duration-300" data-src="${card.hover.src}" muted loop playsinline preload="none" aria-hidden="true"></video>`;
  } else if (card.hover?.type === 'spin') {
    hover = `<div class="preview-media spin absolute inset-0 grid place-items-center bg-ink/80 opacity-0 backdrop-blur-sm transition-opacity duration-300" aria-hidden="true">
        <div class="spin-strip" data-spin="${card.hover.src}" style="--frames:${card.hover.frames}"></div>
        <span class="absolute bottom-2.5 left-3 inline-flex items-center gap-1.5 font-mono text-[10px] tracking-wider whitespace-nowrap text-muted uppercase">${icon.spin} 8 facings · ${esc(card.hover.label)}</span>
      </div>`;
  }
  return `<div class="preview relative aspect-[16/10] overflow-hidden bg-[#0a0d12]" data-preview${card.hover ? ` data-hover="${card.hover.type}"` : ''}>
      ${img}
      ${hover}
      <span class="pointer-events-none absolute top-2.5 left-2.5 inline-flex items-center gap-1.5 rounded-full border border-white/10 bg-ink/70 px-2 py-1 font-mono text-[10px] uppercase tracking-wider text-text backdrop-blur"><i class="size-1.5 rounded-full" style="background:${card.color}"></i>${esc(card.groupLabel)}</span>
      <span class="card-free pointer-events-none absolute top-2.5 right-2.5 rounded-full border border-ok/30 bg-ink/70 px-2 py-1 font-mono text-[10px] uppercase tracking-wider text-ok backdrop-blur">Free</span>
      <button type="button" class="preview-open absolute inset-0 z-10" data-open-preview="${esc(card.id)}" aria-haspopup="dialog" aria-label="Open interactive preview: ${esc(card.title)}">
        <span class="hint card-hint pointer-events-none absolute right-2.5 bottom-2.5 inline-flex items-center gap-1.5 rounded-full border border-white/10 bg-ink/70 px-2 py-1 font-mono text-[10px] tracking-wide text-muted backdrop-blur transition-colors">${icon.expand} Inspect</span>
      </button>
    </div>`;
}

/**
 * A card is a glance: poster (with its element), name, the three standard badges and Test Live, which opens the asset in its store,
 * where the downloads, every cast direction and the full collection live. The poster opens the quick inspector.
 */
function card(c: Card, index: number): string {
  const store = c.kind === 'vfx' ? 'VFX Store' : 'Iso Props';
  return `<article class="card group" data-card data-kind="${c.kind}" data-group="${esc(c.group)}" data-tier="${c.vram.tier}">
    ${preview(c, index)}
    <div class="card-body flex flex-1 flex-col p-4">
      <h3 class="text-[15px] font-semibold tracking-tight text-text">${esc(c.title)}</h3>
      <p class="card-native mt-0.5 truncate text-xs text-faint">${esc(c.native)}</p>
      <ul class="card-perf mt-2.5 flex flex-wrap gap-1.5" aria-label="Performance">${perf(c)}</ul>
      <div class="card-live mt-auto pt-4">
        <a class="btn btn-primary w-full" href="${esc(c.live.href)}" target="_blank" rel="noopener" data-live title="Test it live and download it on ${store}">${c.live.label} <span class="font-mono text-[11px] font-normal opacity-60">${esc(new URL(c.live.href).host)}</span> ${icon.out}</a>
      </div>
    </div>
  </article>`;
}

/** The last tile of a curated grid: how much more there is, and where. */
function more(kind: 'vfx' | 'props', shown: number, total: number): string {
  const vfx = kind === 'vfx';
  const href = vfx ? site.vfx : `${site.props}/packs/`;
  const kicker = vfx ? `${shown} of ${total} effects shown` : `${shown} classic packs shown`;
  const title = vfx ? `Browse all ${total} on VFX Store` : 'Browse the full Iso Props library';
  return `<a class="catalog-more" href="${esc(href)}" data-more="${kind}">
    <span class="kicker">${kicker}</span>
    <span class="catalog-more-title">${title} ${icon.out}</span>
    <span class="catalog-more-note">${vfx ? 'Every effect with its downloads (.vfxb, JSON + WebP), all eight cast directions and the Actor Dummy.' : 'Classic packs and new collections, with eight-facing previews and each pack’s available downloads.'}</span>
    <span class="catalog-more-host">${esc(new URL(href).host)}</span>
  </a>`;
}

export interface Facts { release: Release; vfx: Card[]; props: Card[]; shown: { vfx: Card[]; props: Card[] } }

const pick = (cards: Card[], ids: readonly string[]) => ids.map(id => {
  const c = cards.find(x => x.id === id);
  if (!c) throw new Error(`Featured asset ${id} is not in the collection`);
  return c;
});

export function facts(release: Release): Facts {
  const vfx = vfxCards(release), props = propsCards();
  return { release, vfx, props, shown: { vfx: pick(vfx, FEATURED.vfx), props: pick(props, FEATURED.props) } };
}

/**
 * Preview data for the modal, as inert JSON (never executed; `<` escaped so it cannot close the tag): the shown cards and the hero's
 * effect. `live` maps every other asset to its store page, so an old `/#inspect/<id>` link still lands somewhere useful.
 */
function data(f: Facts): string {
  const shown = [...f.shown.vfx, ...f.shown.props, ...pick(f.vfx, [HERO_VFX])];
  const previews = Object.fromEntries(shown.map(c => [c.id, c.preview]));
  const live = Object.fromEntries([...f.vfx, ...f.props].filter(c => !(c.id in previews)).map(c => [c.id, c.live.href]));
  const json = JSON.stringify({ release: f.release.release, previews, live }).replace(/</g, '\\u003c');
  return `<script type="application/json" id="hub-data">${json}</script>`;
}

/** Replaces `<!--hub:name-->` slots and `{{token}}` placeholders in index.html. */
export function fill(html: string, f: Facts, extra: Record<string, string | number>): string {
  const isoAssets = f.props.reduce((n, c) => n + Number(c.meta[0].split(' ')[0]), 0);
  const heavyTier = f.vfx.filter(c => c.vram.tier === 'heavy').length;
  const slots: Record<string, string> = {
    'vfx-cards': [...f.shown.vfx.map(card), more('vfx', f.shown.vfx.length, f.vfx.length)].join('\n'),
    'props-cards': [...f.shown.props.map(card), more('props', f.shown.props.length, f.props.length)].join('\n'),
    data: data(f),
  };
  const tokens: Record<string, string | number> = {
    vfxCount: f.vfx.length,
    propsCount: f.props.length,
    vfxShown: f.shown.vfx.length,
    propsShown: f.shown.props.length,
    mobileTier: f.vfx.filter(c => c.vram.tier === 'mobile').length,
    heavyTier,
    heavyPhrase: heavyPhrase(heavyTier),
    isoAssets,
    vfxUrl: site.vfx,
    vfxHost: new URL(site.vfx).host,
    propsUrl: site.props,
    propsHost: new URL(site.props).host,
    github: site.github,
    githubHandle: site.githubHandle,
    repo: site.repo,
    contact: site.contact,
    contactLabel: site.contact.replace(/^mailto:/, ''),
    gumroad: site.gumroad,
    cdn: `${f.release.base.replace(/\/+$/, '')}/${f.release.release}/index.json`,
    cdnShort: new URL(f.release.base).host.replace(/^(pub-[0-9a-f]{6})[0-9a-f]+(\.r2\.dev)$/, '$1…$2'),
    release: f.release.release,
    year: new Date().getUTCFullYear(),
    ...extra,
  };
  const gumroadState = site.gumroad ? 'live' : 'soon';
  return html
    .replace(/<!--hub:([a-z-]+)-->/g, (_, name: string) => {
      if (!(name in slots)) throw new Error(`Unknown hub slot ${name}`);
      return slots[name];
    })
    .replace(/<!--gumroad:(live|soon)-->([\s\S]*?)<!--\/gumroad-->/g, (_, state: string, body: string) => (state === gumroadState ? body : ''))
    .replace(/\{\{(\w+)\}\}/g, (_, name: string) => {
      if (!(name in tokens)) throw new Error(`Unknown hub token {{${name}}}`);
      return esc(tokens[name]);
    });
}
