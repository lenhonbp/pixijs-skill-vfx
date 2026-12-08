// The profile page, rendered at build time for each language: index.html is English, vi/index.html Vietnamese. Every word
// comes from content.ts and every number from facts.ts, so the two pages carry the same sections, links and figures.
// The output is plain HTML and CSS: src/main.ts only adds the menu, the copy buttons and the card spotlight.
import { copy, names, sections, studioName, westernName, tools, type Badge, type Copy, type Fact, type Lang, type Project, type SplitRow, type Standard } from './content.ts';
import type { Facts } from './facts.ts';
import { site } from './site.config.ts';

const esc = (s: string) => s.replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!);
/** Plain text with the typographic apostrophe (content.ts keeps ASCII quotes so it stays easy to edit). */
const t = (s: string) => esc(s.replace(/'/g, '\u2019'));
const href = (lang: Lang) => (lang === 'vi' ? '/vi/' : '/');
const ext = 'target="_blank" rel="noopener"';

// 16 × 16 stroke icons, drawn for this page.
const paths = {
  arrow: '<path d="M3.5 8h9M8.5 4l4 4-4 4"/>',
  out: '<path d="M5.5 4.5h6v6M11.5 4.5l-7 7"/>',
  copy: '<rect x="5.5" y="5.5" width="8" height="8" rx="1.5"/><path d="M10.5 5.5V4A1.5 1.5 0 0 0 9 2.5H4A1.5 1.5 0 0 0 2.5 4v5A1.5 1.5 0 0 0 4 10.5h1.5"/>',
  check: '<path d="m3.5 8.5 3 3 6-7"/>',
  mail: '<rect x="2" y="3.5" width="12" height="9" rx="1.5"/><path d="m2.5 4.5 5.5 4 5.5-4"/>',
  lock: '<rect x="3" y="7" width="10" height="7" rx="1.5"/><path d="M5.5 7V5a2.5 2.5 0 0 1 5 0v2"/>',
  target: '<circle cx="8" cy="8" r="6"/><circle cx="8" cy="8" r="3"/><path d="M8 7.5v1"/>',
  box: '<path d="M8 1.5 14 4.75v6.5L8 14.5 2 11.25v-6.5Z"/><path d="M2 4.75 8 8l6-3.25M8 8v6.5"/>',
  spark: '<path d="M8 1.5v3M8 11.5v3M1.5 8h3M11.5 8h3M3.4 3.4l2.1 2.1M10.5 10.5l2.1 2.1M12.6 3.4l-2.1 2.1M5.5 10.5l-2.1 2.1"/>',
  code: '<path d="M5.5 4.5 2 8l3.5 3.5M10.5 4.5 14 8l-3.5 3.5"/>',
  coin: '<circle cx="8" cy="8" r="6.25"/><path d="M10 5.75H7.25a1.25 1.25 0 0 0 0 2.5h1.5a1.25 1.25 0 0 1 0 2.5H6M8 4.5v1.25M8 10.75V12"/>',
  phone: '<rect x="4.5" y="1.5" width="7" height="13" rx="1.75"/><path d="M7 12.25h2"/>',
  pin: '<path d="M8 14.5s4.75-4.1 4.75-7.75a4.75 4.75 0 0 0-9.5 0C3.25 10.4 8 14.5 8 14.5Z"/><circle cx="8" cy="6.75" r="1.75"/>',
  open: '<rect x="3" y="7" width="10" height="7" rx="1.5"/><path d="M5.5 7V5a2.5 2.5 0 0 1 4.85-.85"/>',
  menu: '<path d="M2.5 5h11M2.5 11h11"/>',
  pause: '<path d="M6 4v8M10 4v8"/>',
  play: '<path d="M5.5 3.75v8.5L12.5 8Z"/>',
  bot: '<rect x="2.5" y="5" width="11" height="8" rx="2"/><path d="M8 5V2.5M5.75 9h.01M10.25 9h.01"/>',
  user: '<circle cx="8" cy="5.5" r="2.75"/><path d="M2.75 14a5.25 5.25 0 0 1 10.5 0"/>',
  repo: '<path d="M4 2.5h8.5v11H4A1.5 1.5 0 0 1 2.5 12V4A1.5 1.5 0 0 1 4 2.5Z"/><path d="M2.5 12A1.5 1.5 0 0 1 4 10.5h8.5"/>',
  gpu: '<rect x="3.5" y="3.5" width="9" height="9" rx="1.5"/><rect x="6" y="6" width="4" height="4" rx=".5"/><path d="M6 1.5v2M10 1.5v2M6 12.5v2M10 12.5v2M1.5 6h2M1.5 10h2M12.5 6h2M12.5 10h2"/>',
  globe: '<circle cx="8" cy="8" r="6.25"/><path d="M1.75 8h12.5M8 1.75c1.75 1.75 2.5 3.9 2.5 6.25S9.75 12.5 8 14.25C6.25 12.5 5.5 10.35 5.5 8S6.25 3.5 8 1.75Z"/>',
  heart: '<path d="M8 13.5S2 10 2 5.9A3.1 3.1 0 0 1 8 4.4a3.1 3.1 0 0 1 6 1.5C14 10 8 13.5 8 13.5Z"/>',
  gauge: '<path d="M2.5 11a5.5 5.5 0 1 1 11 0"/><path d="m8 11 2.5-3.5"/>',
  wave: '<path d="M1.5 8h1.5l1.5-4 2 8 2-10 2 9 1.5-3h2.5"/>',
  layers: '<path d="m8 2 6 3.25L8 8.5 2 5.25Z"/><path d="m2 8 6 3.25L14 8M2 10.75 8 14l6-3.25"/>',
  key: '<circle cx="5.25" cy="10.75" r="2.75"/><path d="m7.25 8.75 6-6M11.5 4.5l1.75 1.75M9.75 6.25 11 7.5"/>',
} as const;
const icon = (name: keyof typeof paths, size = 16, cls = '') =>
  `<svg viewBox="0 0 16 16" width="${size}" height="${size}" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"${cls ? ` class="${cls}"` : ''}>${paths[name]}</svg>`;
const mark = '<svg viewBox="0 0 36 36" width="22" height="22" aria-hidden="true" class="shrink-0"><path d="M5 8 11 4l14 16.5V8l6-4v28h-6L11 15.5V26h7l4.75 6H5Z" fill="#d6b477"/></svg>';
const github = '<svg viewBox="0 0 16 16" width="15" height="15" fill="currentColor" aria-hidden="true"><path d="M8 0C3.58 0 0 3.58 0 8c0 3.54 2.29 6.53 5.47 7.59.4.07.55-.17.55-.38 0-.19-.01-.82-.01-1.49-2.01.37-2.53-.49-2.69-.94-.09-.23-.48-.94-.82-1.13-.28-.15-.68-.52-.01-.53.63-.01 1.08.58 1.23.82.72 1.21 1.87.87 2.33.66.07-.52.28-.87.51-1.07-1.78-.2-3.64-.89-3.64-3.95 0-.87.31-1.59.82-2.15-.08-.2-.36-1.02.08-2.12 0 0 .67-.21 2.2.82.64-.18 1.32-.27 2-.27.68 0 1.36.09 2 .27 1.53-1.04 2.2-.82 2.2-.82.44 1.1.16 1.92.08 2.12.51.56.82 1.27.82 2.15 0 3.07-1.87 3.75-3.65 3.95.29.25.54.73.54 1.48 0 1.07-.01 1.93-.01 2.2 0 .21.15.46.55.38A8.013 8.013 0 0 0 16 8c0-4.42-3.58-8-8-8Z"/></svg>';

/** The two project images, with the size they are published at. `media()` adds the content hash (vite.config.ts). */
export const images = {
  props: { path: '/media/props-street.webp', width: 820, height: 530 },
  vfx: { path: '/media/vfx-fire-dragon.webp', width: 800, height: 500 },
  og: { path: '/og.jpg', width: 1200, height: 630 },
} as const;

export { sections };
/** The header carries the main stops only. The menu on phones lists every section. */
const headerNav = ['studio', 'work', 'pipeline', 'standards', 'infrastructure'] as const;

function head(lang: Lang, c: Copy, media: (p: string) => string) {
  const url = site.url + href(lang);
  const og = site.url + media(images.og.path);
  const person = {
    '@type': 'Person', '@id': `${site.url}/#person`, name: c.name, alternateName: [names[lang === 'en' ? 'vi' : 'en'], westernName],
    jobTitle: 'Technical Founder & Lead Architect', worksFor: { '@id': `${site.url}/#studio` },
    url: `${site.url}/`, email: `mailto:${site.email}`, sameAs: [site.github],
    knowsAbout: ['Real-time graphics', 'Isometric game art', 'Visual effects', 'PixiJS', 'WebGL', 'WebGPU', 'Blender', 'AI agent orchestration'],
  };
  const graph = {
    '@context': 'https://schema.org',
    '@graph': [
      person,
      { '@type': 'Organization', '@id': `${site.url}/#studio`, name: studioName, url: `${site.url}/`, founder: { '@id': `${site.url}/#person` }, email: `mailto:${site.email}` },
      { '@type': 'ProfilePage', '@id': `${url}#page`, url, name: c.title, description: c.description, inLanguage: lang, mainEntity: { '@id': `${site.url}/#person` } },
      { '@type': 'WebSite', name: 'Iso Props', url: `${site.props}/`, creator: { '@id': `${site.url}/#person` }, license: `${site.props}/giay-phep/` },
      { '@type': 'WebSite', name: 'VFX Store', url: `${site.vfx}/`, creator: { '@id': `${site.url}/#person` } },
      { '@type': 'SoftwareSourceCode', name: 'PixiJS VFX runtime', codeRepository: site.repo, programmingLanguage: 'TypeScript', license: 'https://opensource.org/license/mit', author: { '@id': `${site.url}/#person` } },
    ],
  };
  const other: Lang = lang === 'en' ? 'vi' : 'en';
  return `<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <title>${t(c.title)}</title>
  <meta name="description" content="${t(c.description)}">
  <meta name="author" content="${esc(c.name)}">
  <meta name="theme-color" content="#0a0d12">
  <meta name="color-scheme" content="dark">
  <link rel="canonical" href="${url}">
  <link rel="alternate" hreflang="${lang}" href="${url}">
  <link rel="alternate" hreflang="${other}" href="${site.url}${href(other)}">
  <link rel="alternate" hreflang="x-default" href="${site.url}/">
  <link rel="icon" href="/favicon-ln-32.png" type="image/png" sizes="32x32">
  <link rel="icon" href="/favicon-ln.svg" type="image/svg+xml" sizes="any">
  <link rel="apple-touch-icon" href="/apple-touch-icon-ln.png" sizes="180x180">
  <meta property="og:type" content="profile">
  <meta property="og:site_name" content="lenhon.dev">
  <meta property="og:url" content="${url}">
  <meta property="og:title" content="${t(c.title)}">
  <meta property="og:description" content="${t(c.description)}">
  <meta property="og:locale" content="${c.locale}">
  <meta property="og:locale:alternate" content="${lang === 'en' ? 'vi_VN' : 'en_US'}">
  <meta property="og:image" content="${og}">
  <meta property="og:image:width" content="${images.og.width}">
  <meta property="og:image:height" content="${images.og.height}">
  <meta property="og:image:alt" content="${t(c.ogAlt)}">
  <meta property="profile:first_name" content="Nhon">
  <meta property="profile:last_name" content="Le">
  <meta name="twitter:card" content="summary_large_image">
  <meta name="twitter:title" content="${t(c.title)}">
  <meta name="twitter:description" content="${t(c.description)}">
  <meta name="twitter:image" content="${og}">
  <meta name="twitter:image:alt" content="${t(c.ogAlt)}">
  <script type="application/ld+json">${JSON.stringify(graph).replace(/</g, '\\u003c')}</script>
  <script type="module" src="/src/main.ts"></script>
</head>`;
}

const dotted = new Set(['live', 'dev', 'next', 'device']);
const badge = (b: Badge) =>
  `<span class="badge badge-${b.kind}">${b.kind === 'private' ? icon('lock', 11) : dotted.has(b.kind) ? '<span class="badge-dot" aria-hidden="true"></span>' : ''}${t(b.label)}</span>`;
/** Figures read value first ("45 packs, 308+ samples"), in the markup as on screen, so text and screen readers never pair a
 *  number with the next item's label. */
const facts = (items: Fact[], cls: string) =>
  `<ul class="${cls}">${items.map(x => `<li><span class="fig">${t(x.value)}</span> <span class="fig-label">${t(x.label)}</span></li>`).join('')}</ul>`;
const heading = (id: string, kicker: string, title: string, intro?: string) => `<div class="section-head">
          <p class="kicker">${t(kicker)}</p>
          <h2 id="${id}-title" class="section-title">${t(title)}</h2>${intro ? `
          <p class="section-intro">${t(intro)}</p>` : ''}
        </div>`;
const copyButton = (c: Copy, cls: string, label: boolean) =>
  `<button type="button" class="copy-btn ${cls}" data-copy="${esc(site.email)}" data-copied="${t(c.contact.copied)}" aria-label="${t(c.contact.copyLabel)}">${icon('copy', 15, 'i-copy')}${icon('check', 15, 'i-check')}<span data-label class="${label ? '' : 'sr-only'}">${t(c.contact.copy)}</span></button>`;

function header(lang: Lang, c: Copy) {
  const other: Lang = lang === 'en' ? 'vi' : 'en';
  const code = (l: Lang) => (l === 'en' ? 'EN' : 'VI');
  const langSwitch = `<div class="lang-switch" role="group" aria-label="${lang === 'vi' ? 'Ngôn ngữ' : 'Language'}">
          <span aria-current="true" lang="${lang}">${code(lang)}</span>
          <a href="${href(other)}" hreflang="${other}" lang="${other}" title="${t(c.other.name)}">${code(other)}</a>
        </div>`;
  return `<header class="site-header">
    <div class="shell flex h-14 items-center justify-between gap-4">
      <a href="${href(lang)}" class="brand" aria-label="${t(c.home)}">${mark}<span>lenhon<span class="text-accent">.dev</span></span></a>
      <nav class="hidden items-center gap-1 desk:flex" aria-label="${t(c.primaryNav)}">${headerNav.map(id => `<a href="#${id}" class="nav-link">${t(c.nav[id])}</a>`).join('')}</nav>
      <div class="flex items-center gap-2">
        ${langSwitch}
        <a href="#contact" class="btn btn-primary btn-sm max-sm:hidden">${t(c.nav.contact)}</a>
        <details class="relative desk:hidden" data-menu>
          <summary class="menu-button" aria-label="${t(c.menu)}">${icon('menu', 16)}</summary>
          <nav class="menu-panel" aria-label="${t(c.menu)}">${sections.map(id => `<a href="#${id}" class="menu-link">${t(c.nav[id])}</a>`).join('')}</nav>
        </details>
      </div>
    </div>
  </header>`;
}

function splitRow(r: SplitRow, glyph: keyof typeof paths) {
  const inner = `<span class="split-icon">${icon(glyph, 15)}</span><span class="min-w-0 flex-1"><span class="split-name">${t(r.name)}</span><span class="split-meta">${t(r.meta)}</span></span>${badge(r.badge)}`;
  return `<li>${r.href ? `<a href="${esc(r.href)}" class="split-row" ${ext}>${inner}</a>` : `<div class="split-row">${inner}</div>`}</li>`;
}

function hero(c: Copy) {
  const h = c.hero, s = h.split;
  return `<section class="hero" aria-labelledby="hero-title">
      <div class="hero-bg" aria-hidden="true"></div>
      <div class="shell relative pt-14 pb-16 sm:pt-24 sm:pb-20 lg:pt-28">
        <div class="grid grid-cols-1 items-center gap-12 lg:grid-cols-[minmax(0,1.3fr)_minmax(0,1fr)] lg:gap-16">
          <div>
            <a href="#contact" class="pill rise">
              <span class="pill-dot" aria-hidden="true"></span>${t(h.pill)}${icon('arrow', 13, 'arrow')}
            </a>
            <p class="byline rise"><span class="byline-name">${esc(c.name)}</span><span class="byline-role">${t(h.role)}</span></p>
            <h1 id="hero-title" class="hero-title"><span>${t(h.title[0])}</span> <span class="hero-accent">${t(h.title[1])}</span></h1>
            <p class="hero-lede rise rise-1">${t(h.lede)}</p>
            <div class="rise rise-2 mt-9 flex flex-wrap items-center gap-3">
              <a href="#work" class="btn btn-primary btn-lg">${t(h.primary)}${icon('arrow', 15, 'arrow')}</a>
              <div class="email-chip">
                <a href="mailto:${esc(site.email)}">${icon('mail', 15)}<span>${esc(site.email)}</span></a>
                ${copyButton(c, '', false)}
              </div>
            </div>
          </div>
          <aside class="card split rise rise-3" data-spot aria-labelledby="split-title">
            <p id="split-title" class="split-title">${t(s.title)}</p>
            <p class="split-group"><span class="split-swatch free" aria-hidden="true"></span>${t(s.free)}</p>
            <ul class="split-list">${s.rows.map((r, i) => splitRow(r, (['box', 'spark', 'code'] as const)[i] ?? 'box')).join('')}</ul>
            <p class="split-group"><span class="split-swatch private" aria-hidden="true"></span>${t(s.private)}</p>
            <ul class="split-list">${s.privateRows.map(r => splitRow(r, 'lock')).join('')}</ul>
          </aside>
        </div>
        ${facts(h.stats, 'stats rise rise-3')}
        <p class="stats-note">${t(h.note)}</p>
      </div>
    </section>`;
}

/** The VFX card's clip: muted and looping, loaded and played by src/main.ts only once it is on screen (with reduced motion only
 *  when asked). MP4 (H.264) comes first: it plays everywhere and is the smaller file. The badge links to the evidence in
 *  Standards. The button pauses and plays it (WCAG 2.2.2: motion that lasts over 5 s can be stopped), shown once the script runs. */
function clip(p: NonNullable<Project['preview']>, f: Facts['preview'], media: (path: string) => string) {
  return `<figure class="project-clip">
              <div class="project-media">
                <video data-clip muted loop playsinline preload="none" width="${f.width}" height="${f.height}" poster="${media(f.files.poster.path)}" aria-label="${t(p.label)}">
                  <source src="${media(f.files.mp4.path)}" type="video/mp4">
                  <source src="${media(f.files.webm.path)}" type="video/webm">
                </video>
                <a class="badge badge-free clip-badge" href="#standards">${esc(p.badge)}</a>
                <button type="button" class="clip-toggle" data-clip-toggle data-pause="${t(p.pause)}" data-play="${t(p.play)}" aria-label="${t(p.pause)}" hidden>${icon('pause', 16, 'i-pause')}${icon('play', 16, 'i-play')}</button>
              </div>
              <figcaption class="clip-caption"><span class="clip-title">${t(p.title)}</span> <span class="clip-note">${t(p.note)}</span></figcaption>
            </figure>`;
}

function project(p: Project, image: string, size: { width: number; height: number }, preview?: string) {
  return `<article class="card card-lift project" data-spot>
            ${preview ?? `<div class="project-media"><img src="${image}" width="${size.width}" height="${size.height}" alt="${t(p.image.alt)}" loading="lazy" decoding="async"></div>`}
            <div class="project-body">
              <div class="flex flex-wrap items-center gap-2">${p.badges.map(badge).join('')}</div>
              <h3 class="project-title">${t(p.name)}</h3>
              <p class="project-host">${t(p.host)}</p>
              <p class="project-text">${t(p.body)}</p>${p.target ? `
              <div class="target">${icon('target', 18)}<div><p class="target-label">${t(p.target.label)}</p><p class="target-note">${t(p.target.note)}</p></div></div>` : ''}
              ${facts(p.facts, 'facts')}
              <p class="licence">${t(p.licence)}</p>
              <p class="project-links">${p.links.map(([label, url], i) => `<a href="${esc(url)}" class="btn ${i ? 'btn-ghost' : 'btn-primary'}" ${ext}>${t(label)}${icon('out', 13, 'arrow')}</a>`).join('')}</p>
            </div>
          </article>`;
}

function studio(c: Copy) {
  const s = c.studio;
  return `<section id="studio" class="section" aria-labelledby="studio-title">
      <div class="shell">
        ${heading('studio', s.kicker, s.title, s.intro)}
        <ul class="mt-14 grid grid-cols-1 gap-5 lg:grid-cols-3">${s.agents.map(a => `
          <li class="card agent${a.human ? ' agent-human' : ''}" data-spot>
            <div class="flex items-center gap-3"><span class="feature-icon">${icon(a.human ? 'user' : 'bot', 18)}</span><div><h3 class="agent-name">${esc(a.name)}</h3><p class="agent-role">${t(a.role)}</p></div></div>
            <p class="agent-body">${t(a.body)}</p>
          </li>`).join('')}
        </ul>
        <ol class="flow">${s.flow.map(x => `<li>${t(x)}</li>`).join('')}</ol>
        <p class="flow-rule">${icon('lock', 14)}${t(s.rule)}</p>
      </div>
    </section>`;
}

function work(c: Copy, f: Facts, media: (p: string) => string) {
  const w = c.work;
  return `<section id="work" class="section" aria-labelledby="work-title">
      <div class="shell">
        ${heading('work', w.kicker, w.title, w.intro)}
        <p class="group-label"><span class="split-swatch free" aria-hidden="true"></span>${t(w.productsGroup)}</p>
        <div class="grid grid-cols-1 gap-5 lg:grid-cols-2">
          ${project(w.props, media(images.props.path), images.props)}
          ${project(w.vfx, media(images.vfx.path), images.vfx, w.vfx.preview && clip(w.vfx.preview, f.preview, media))}
        </div>
        <p class="group-label">${icon('repo', 13)}${t(w.reposGroup)}</p>
        <ul class="repos">${w.repos.map(r => {
          const inner = `<span class="repo-icon">${icon(r.href ? 'repo' : 'lock', 15)}</span><span class="min-w-0 flex-1"><span class="flex flex-wrap items-center gap-2"><span class="repo-name">${esc(r.name)}</span>${badge(r.badge)}</span><span class="repo-meta">${t(r.meta)}</span><span class="repo-body">${t(r.body)}</span></span>`;
          return `
          <li>${r.href ? `<a href="${esc(r.href)}" class="card repo" data-spot ${ext}>${inner}${icon('out', 14, 'repo-out')}</a>` : `<div class="card repo repo-private" data-spot>${inner}</div>`}</li>`;
        }).join('')}
        </ul>
        <p class="gates">${t(w.reposNote)}</p>
        <p class="repo-access">${icon('key', 15)}<span>${t(w.access[0])}<a href="mailto:${esc(site.email)}">${esc(site.email)}</a>${t(w.access[1])}</span></p>
      </div>
    </section>`;
}

function pipeline(c: Copy) {
  const p = c.pipeline;
  return `<section id="pipeline" class="section" aria-labelledby="pipeline-title">
      <div class="shell">
        ${heading('pipeline', p.kicker, p.title, p.intro)}
        <ol class="stage-gates">${p.gates.map((g, i) => `
          <li class="card stage" data-spot>
            <div>
              <p class="stage-num">${t(p.gate)} ${String(i + 1).padStart(2, '0')}</p>
              <h3 class="stage-name">${t(g.name)}</h3>
              <p class="stage-label">${t(g.label)}</p>
            </div>
            <div>
              <p class="stage-body">${t(g.body)}</p>
              <ul class="stage-checks">${g.checks.map(x => `<li>${esc(x)}</li>`).join('')}</ul>
            </div>
          </li>`).join('')}
        </ol>
        <p class="gates">${t(p.note)}</p>
      </div>
    </section>`;
}

function standard(s: Standard, glyph: keyof typeof paths) {
  return `<article class="card standard" data-spot>
            <div class="flex flex-wrap items-center justify-between gap-3"><span class="feature-icon">${icon(glyph, 18)}</span>${badge(s.badge)}</div>
            <h3 class="standard-title">${t(s.title)}</h3>
            <p class="standard-body">${t(s.body)}</p>
            <dl class="spec spec-compact">${s.rows.map(([k, v]) => `<div><dt>${t(k)}</dt><dd>${t(v)}</dd></div>`).join('')}</dl>
            <p class="measure-source">${icon(s.source.includes('MIT') ? 'code' : 'lock', 12)}${t(s.source)}</p>
          </article>`;
}

function standards(c: Copy) {
  const e = c.standards;
  return `<section id="standards" class="section" aria-labelledby="standards-title">
      <div class="shell">
        ${heading('standards', e.kicker, e.title, e.intro)}
        <div class="mt-14 grid grid-cols-1 gap-5 lg:grid-cols-2">${e.measures.map(m => `
          <article class="card measure" data-spot>
            <h3 class="measure-label">${t(m.label)}</h3>
            <p class="measure-value">${t(m.value)}<span>${t(m.unit)}</span></p>
            <p class="measure-summary">${t(m.summary)}</p>
            <dl class="spec">${m.rows.map(([k, v]) => `<div><dt>${t(k)}</dt><dd>${t(v)}</dd></div>`).join('')}</dl>
            <p class="measure-source">${m.sourceHref ? `<a href="${esc(m.sourceHref)}" ${ext}>${t(m.source)}${icon('out', 12)}</a>` : `${icon('lock', 12)}${t(m.source)}`}</p>
          </article>`).join('')}
        </div>
        <div class="mt-5 grid grid-cols-1 gap-5 lg:grid-cols-3">
          ${e.items.map((s, i) => standard(s, (['gauge', 'wave', 'layers'] as const)[i] ?? 'gauge')).join('\n          ')}
        </div>
        <div class="callout">${icon('phone', 20)}<div><p class="callout-title">${t(e.callout.title)}</p><p class="callout-body">${t(e.callout.body)}</p></div></div>
      </div>
    </section>`;
}

function infrastructure(c: Copy) {
  const x = c.infrastructure;
  const glyphs = ['gpu', 'globe', 'heart'] as const;
  return `<section id="infrastructure" class="section" aria-labelledby="infrastructure-title">
      <div class="shell">
        ${heading('infrastructure', x.kicker, x.title, x.intro)}
        <ul class="mt-14 grid grid-cols-1 gap-5 lg:grid-cols-3">${x.needs.map((p, i) => `
          <li class="card feature${i ? '' : ' feature-lead'}" data-spot><span class="feature-icon">${icon(glyphs[i] ?? 'globe', 18)}</span><h3>${t(p.title)}</h3><p>${t(p.body)}</p></li>`).join('')}
        </ul>
        <div class="card deliverables" data-spot>
          <h3 class="split-title">${t(x.deliverables.title)}</h3>
          <ul class="deliverables-list">${x.deliverables.items.map(i => `<li>${icon('check', 15)}<span>${t(i)}</span></li>`).join('')}</ul>
        </div>
      </div>
    </section>`;
}

function roadmap(c: Copy) {
  const r = c.roadmap;
  return `<section id="roadmap" class="section" aria-labelledby="roadmap-title">
      <div class="shell">
        ${heading('roadmap', r.kicker, r.title, r.note)}
        <ol class="roadmap">${r.items.map((i, n) => `
          <li><div class="card roadmap-card" data-spot><div class="flex flex-wrap items-center gap-3"><span class="roadmap-num">${String(n + 1).padStart(2, '0')}</span><h3>${t(i.title)}</h3>${badge(n ? { kind: 'planned', label: r.planned } : { kind: 'next', label: r.next })}</div><p>${t(i.body)}</p></div></li>`).join('')}
        </ol>
      </div>
    </section>`;
}

function about(c: Copy) {
  return `<section id="about" class="section" aria-labelledby="about-title">
      <div class="shell grid grid-cols-1 gap-12 lg:grid-cols-[minmax(0,1.35fr)_minmax(0,1fr)] lg:gap-16">
        <div>
          <p class="kicker">${t(c.about.kicker)}</p>
          <h2 id="about-title" class="section-title">${esc(c.name)}</h2>
          ${c.about.paragraphs.map(p => `<p class="about-text">${t(p)}</p>`).join('')}
        </div>
        <div class="card tools lg:mt-14" data-spot>
          <h3 class="split-title">${t(c.about.tools)}</h3>
          <ul class="mt-5 flex flex-wrap gap-2">${tools.map(x => `<li class="chip">${esc(x)}</li>`).join('')}</ul>
        </div>
      </div>
    </section>`;
}

function contact(c: Copy) {
  const k = c.contact;
  return `<section id="contact" class="section" aria-labelledby="contact-title">
      <div class="shell">
        <div class="card contact">
          <div class="contact-bg" aria-hidden="true"></div>
          <p class="kicker justify-center">${t(k.kicker)}</p>
          <h2 id="contact-title" class="section-title mx-auto">${t(k.title)}</h2>
          <p class="contact-body">${t(k.body)}</p>
          <div class="contact-email">
            <a href="mailto:${esc(site.email)}">${esc(site.email)}</a>
            ${copyButton(c, 'btn btn-ghost btn-sm', true)}
          </div>
          <p class="mt-6 flex flex-wrap justify-center gap-3">
            <a href="mailto:${esc(site.email)}" class="btn btn-primary btn-lg">${icon('mail', 15)}${t(k.mail)}</a>
            <a href="${site.github}" class="btn btn-ghost btn-lg" ${ext}>${github}<span class="font-mono text-[13px]">${esc(site.githubHandle)}</span><span class="sr-only"> · ${t(k.github)}</span></a>
          </p>
        </div>
      </div>
    </section>`;
}

function footer(lang: Lang, c: Copy) {
  const other: Lang = lang === 'en' ? 'vi' : 'en';
  return `<footer class="site-footer">
    <div class="shell flex flex-col gap-6 py-10 sm:flex-row sm:items-center sm:justify-between">
      <div>
        <a href="${href(lang)}" class="brand">${mark}<span>lenhon<span class="text-accent">.dev</span></span></a>
        <p class="mt-2 text-[13px] text-faint">${t(c.footer.tagline)} © 2026 ${esc(c.name)}</p>
      </div>
      <nav class="flex flex-wrap items-center gap-x-6 gap-y-1" aria-label="${t(c.footerNav)}">
        <a href="${site.props}/" class="footer-link">Iso Props</a>
        <a href="${site.vfx}/" class="footer-link">VFX Store</a>
        <a href="${site.github}" class="footer-link" ${ext}>GitHub</a>
        <a href="${href(other)}" hreflang="${other}" lang="${other}" class="footer-link">${t(c.other.label)}</a>
      </nav>
    </div>
  </footer>`;
}

function body(lang: Lang, c: Copy, f: Facts, media: (p: string) => string) {
  return `<body>
  <a href="#main" class="skip-link">${t(c.skip)}</a>
  ${header(lang, c)}
  <main id="main">
    ${hero(c)}
    ${studio(c)}
    ${work(c, f, media)}
    ${pipeline(c)}
    ${standards(c)}
    ${infrastructure(c)}
    ${roadmap(c)}
    ${about(c)}
    ${contact(c)}
  </main>
  ${footer(lang, c)}
  <p class="sr-only" aria-live="polite" data-copy-status></p>
</body>`;
}

/** The whole document for one language. `media` turns a public path into its cache-busted URL. */
export function renderPage(lang: Lang, f: Facts, media: (path: string) => string = p => p): string {
  const c = copy(lang, f, {
    props: lang === 'en' ? `${site.props}/?lang=en` : `${site.props}/`,
    vfx: `${site.vfx}/`, repo: site.repo, npm: site.npm, runner: site.runner || undefined,
    licence: lang === 'en' ? `${site.props}/giay-phep/?lang=en` : `${site.props}/giay-phep/`,
  });
  return `<!doctype html>
<html lang="${lang}">
${head(lang, c, media)}
${body(lang, c, f, media)}
</html>
`;
}
