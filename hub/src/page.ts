// The profile page, rendered at build time for each language: index.html is English, vi/index.html Vietnamese. Every word
// comes from content.ts and every number from facts.ts, so the two pages carry the same sections, links and figures.
// The output is plain HTML and CSS: src/main.ts only adds the menu, the copy button and the first-load cameo.
import { copy, tools, type Copy, type Lang, type Project } from './content.ts';
import type { Facts } from './facts.ts';
import { site } from './site.config.ts';

const esc = (s: string) => s.replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!);
/** Plain text with the typographic apostrophe (content.ts keeps ASCII quotes so it stays easy to edit). */
const t = (s: string) => esc(s.replace(/'/g, '\u2019'));
const href = (lang: Lang) => (lang === 'vi' ? '/vi/' : '/');
const ext = 'target="_blank" rel="noopener"';
const arrow = '<svg viewBox="0 0 16 16" width="12" height="12" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M5.5 4.5h6v6M11.5 4.5l-7 7"/></svg>';
const mark = '<svg viewBox="0 0 36 36" width="26" height="26" aria-hidden="true" class="shrink-0"><path d="M5 8 11 4l14 16.5V8l6-4v28h-6L11 15.5V26h7l4.75 6H5Z" fill="#d6b477"/></svg>';
const github = '<svg viewBox="0 0 16 16" width="15" height="15" fill="currentColor" aria-hidden="true"><path d="M8 0C3.58 0 0 3.58 0 8c0 3.54 2.29 6.53 5.47 7.59.4.07.55-.17.55-.38 0-.19-.01-.82-.01-1.49-2.01.37-2.53-.49-2.69-.94-.09-.23-.48-.94-.82-1.13-.28-.15-.68-.52-.01-.53.63-.01 1.08.58 1.23.82.72 1.21 1.87.87 2.33.66.07-.52.28-.87.51-1.07-1.78-.2-3.64-.89-3.64-3.95 0-.87.31-1.59.82-2.15-.08-.2-.36-1.02.08-2.12 0 0 .67-.21 2.2.82.64-.18 1.32-.27 2-.27.68 0 1.36.09 2 .27 1.53-1.04 2.2-.82 2.2-.82.44 1.1.16 1.92.08 2.12.51.56.82 1.27.82 2.15 0 3.07-1.87 3.75-3.65 3.95.29.25.54.73.54 1.48 0 1.07-.01 1.93-.01 2.2 0 .21.15.46.55.38A8.013 8.013 0 0 0 16 8c0-4.42-3.58-8-8-8Z"/></svg>';

/** The two project images, with the size they are published at. `media()` adds the content hash (vite.config.ts). */
export const images = {
  props: { path: '/media/props-street.webp', width: 820, height: 530 },
  vfx: { path: '/media/vfx-fire-dragon.webp', width: 800, height: 500 },
  og: { path: '/og.jpg', width: 1200, height: 630 },
} as const;

/** The section anchors, in page order. check-dist and the tests hold both pages to it. */
export const sections = ['work', 'impact', 'evidence', 'roadmap', 'about', 'contact'] as const;

function head(lang: Lang, c: Copy, media: (p: string) => string) {
  const url = site.url + href(lang);
  const og = site.url + media(images.og.path);
  const person = {
    '@type': 'Person', '@id': `${site.url}/#person`, name: site.name, url: `${site.url}/`,
    jobTitle: 'Technical Artist & Graphics Engineer', email: `mailto:${site.email}`, sameAs: [site.github],
    knowsAbout: ['Technical art', 'Isometric game art', 'Visual effects', 'PixiJS', 'Blender', 'WebGL'],
  };
  const graph = {
    '@context': 'https://schema.org',
    '@graph': [
      person,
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
  <meta name="author" content="${esc(site.name)}">
  <meta name="theme-color" content="#0d1117">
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

function header(lang: Lang, c: Copy) {
  const other: Lang = lang === 'en' ? 'vi' : 'en';
  const links = sections.map(id => `<a href="#${id}" class="nav-link">${t(c.nav[id])}</a>`).join('');
  const switcher = (cls: string) => `<a href="${href(other)}" hreflang="${other}" lang="${other}" class="${cls}" title="${t(c.other.name)}">${t(c.other.label)}</a>`;
  return `<header class="sticky top-0 z-40 border-b border-line/80 bg-ink/80 backdrop-blur-md supports-[backdrop-filter]:bg-ink/65">
    <div class="shell flex h-14 items-center justify-between gap-4">
      <a href="${href(lang)}" class="group flex items-center gap-2.5" aria-label="lenhon.dev home">
        <!-- The paint texture is decorative, out of flow, and uses a shorter crop on phones. -->
        <picture class="logo-ink" aria-hidden="true">
          <source media="(max-width: 519px)" srcset="/logo-ink-v2-mobile.webp">
          <img src="/logo-ink-v2.webp" alt="" width="480" height="120" decoding="async" fetchpriority="low">
        </picture>
        ${mark}
        <span class="font-mono text-[15px] font-semibold tracking-tight">lenhon<span class="text-accent">.dev</span></span>
      </a>
      <nav class="hidden items-center gap-1 desk:flex" aria-label="${lang === 'vi' ? 'Điều hướng chính' : 'Primary'}">${links}${switcher('nav-link nav-lang')}</nav>
      <div class="flex items-center gap-2 desk:hidden">
        ${switcher('nav-lang inline-flex h-9 items-center rounded-md border border-line px-2.5 text-[13px] text-muted hover:text-text')}
        <details class="relative" data-menu>
          <summary class="inline-flex size-9 cursor-pointer items-center justify-center rounded-md border border-line bg-surface text-muted" aria-label="${t(c.menu)}">
            <svg viewBox="0 0 16 16" width="16" height="16" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" aria-hidden="true"><path d="M2.5 4.5h11M2.5 8h11M2.5 11.5h11"/></svg>
          </summary>
          <nav class="absolute top-11 right-0 grid w-[min(16rem,calc(100vw-2rem))] rounded-xl border border-line bg-surface p-2 shadow-2xl shadow-black/60" aria-label="${t(c.menu)}">${sections.map(id => `<a href="#${id}" class="menu-link">${t(c.nav[id])}</a>`).join('')}</nav>
        </details>
      </div>
    </div>
  </header>`;
}

const kicker = (s: string) => `<p class="kicker">${t(s)}</p>`;
const factRow = (items: { value: string; label: string }[], cls = '') =>
  `<dl class="facts ${cls}">${items.map(x => `<div><dt>${t(x.label)}</dt><dd>${t(x.value)}</dd></div>`).join('')}</dl>`;

function project(p: Project, image: string, size: { width: number; height: number }) {
  return `<article class="project">
          <img src="${image}" width="${size.width}" height="${size.height}" alt="${t(p.image!.alt)}" loading="lazy" decoding="async" class="project-image">
          <div class="project-body">
            <div class="flex flex-wrap items-center gap-x-3 gap-y-2">
              <h3 class="text-xl font-semibold tracking-tight">${t(p.name)}</h3>
              <span class="font-mono text-[12px] text-faint">${t(p.host!)}</span>
              <span class="ml-auto flex gap-1.5">${p.badges.map(b => `<span class="badge">${t(b)}</span>`).join('')}</span>
            </div>
            <p class="mt-3 text-[15px] leading-relaxed text-muted">${t(p.body)}</p>
            ${factRow(p.facts, 'mt-5')}
            <p class="licence">${t(p.licence!)}</p>
            <p class="mt-5 flex flex-wrap gap-2">${p.links.map(([label, url], i) => `<a href="${esc(url)}" class="btn ${i ? 'btn-ghost' : 'btn-primary'}" ${ext}>${t(label)} ${arrow}</a>`).join('')}</p>
          </div>
        </article>`;
}

function body(lang: Lang, c: Copy, media: (p: string) => string) {
  const w = c.work, e = c.evidence, r = c.roadmap, k = c.contact;
  return `<body class="min-h-dvh">
  <a href="#main" class="skip-link">${t(c.skip)}</a>
  ${header(lang, c)}
  <main id="main">
    <section class="hero border-b border-line" aria-labelledby="hero-title">
      <div class="glow pointer-events-none absolute inset-0" aria-hidden="true"></div>
      <div class="grid-bg pointer-events-none absolute inset-0" aria-hidden="true"></div>
      <div class="shell relative py-14 sm:py-20 lg:py-24">
        ${kicker(c.hero.kicker)}
        <h1 id="hero-title" class="mt-4 max-w-4xl text-[2rem] leading-[1.12] font-semibold tracking-[-0.025em] text-balance sm:text-5xl lg:text-[3.4rem] lg:leading-[1.06]">${t(c.hero.title)}</h1>
        <p class="mt-5 max-w-2xl text-base leading-relaxed text-muted sm:text-lg">${t(c.hero.lede)}</p>
        <p class="mt-7 flex flex-wrap gap-3">
          <a href="#work" class="btn btn-primary h-11 px-4 text-sm">${t(c.hero.primary)}</a>
          <a href="mailto:${esc(site.email)}" class="btn btn-ghost h-11 px-4 font-mono text-[13px]">${esc(site.email)}</a>
        </p>
        ${factRow(c.hero.facts, 'mt-10 max-w-3xl')}
        <p class="mt-3 max-w-3xl font-mono text-[11px] leading-5 text-faint">${t(c.hero.factsNote)}</p>
      </div>
    </section>

    <section id="work" class="section" aria-labelledby="work-title">
      <div class="shell">
        ${kicker(w.kicker)}
        <h2 id="work-title" class="section-title">${t(w.title)}</h2>
        <p class="section-intro">${t(w.intro)}</p>
        <div class="mt-10 grid gap-6 lg:grid-cols-2">
          ${project(w.props, media(images.props.path), images.props)}
          ${project(w.vfx, media(images.vfx.path), images.vfx)}
        </div>
        <article class="project-private mt-6">
          <div class="flex flex-wrap items-center gap-3"><h3 class="text-lg font-semibold tracking-tight">${t(w.baker.name)}</h3>${w.baker.badges.map(b => `<span class="badge">${t(b)}</span>`).join('')}</div>
          <p class="mt-2 max-w-3xl text-[15px] leading-relaxed text-muted">${t(w.baker.body)}</p>
          ${factRow(w.baker.facts, 'mt-5 max-w-2xl')}
        </article>
      </div>
    </section>

    <section id="impact" class="section" aria-labelledby="impact-title">
      <div class="shell">
        ${kicker(c.impact.kicker)}
        <h2 id="impact-title" class="section-title">${t(c.impact.title)}</h2>
        <ul class="mt-10 grid gap-px overflow-hidden rounded-xl border border-line bg-line sm:grid-cols-2">${c.impact.points.map(p => `
          <li class="bg-ink p-6 sm:p-7"><h3 class="text-base font-semibold">${t(p.title)}</h3><p class="mt-2 text-[15px] leading-relaxed text-muted">${t(p.body)}</p></li>`).join('')}
        </ul>
      </div>
    </section>

    <section id="evidence" class="section" aria-labelledby="evidence-title">
      <div class="shell">
        ${kicker(e.kicker)}
        <h2 id="evidence-title" class="section-title">${t(e.title)}</h2>
        <p class="section-intro">${t(e.intro)}</p>
        <div class="mt-10 grid gap-6 lg:grid-cols-2">${e.measures.map(m => `
          <article class="measure">
            <p class="measure-value">${t(m.value)} <span>${t(m.unit)}</span></p>
            <h3 class="mt-1 text-base font-semibold">${t(m.label)}</h3>
            <p class="mt-3 text-[14px] leading-relaxed text-muted">${t(m.detail)}</p>
            <p class="mt-4 font-mono text-[12px] text-faint">${m.sourceHref ? `<a href="${esc(m.sourceHref)}" class="source-link" ${ext}>${t(m.source)} ${arrow}</a>` : t(m.source)}</p>
          </article>`).join('')}
        </div>
        <p class="mt-6 max-w-3xl text-[14px] leading-relaxed text-muted">${t(e.gates)}</p>
      </div>
    </section>

    <section id="roadmap" class="section" aria-labelledby="roadmap-title">
      <div class="shell">
        ${kicker(r.kicker)}
        <h2 id="roadmap-title" class="section-title">${t(r.title)}</h2>
        <p class="section-intro">${t(r.note)}</p>
        <ol class="roadmap mt-10">${r.items.map(i => `
          <li><div class="flex flex-wrap items-center gap-3"><h3 class="text-base font-semibold">${t(i.title)}</h3><span class="badge">${t(r.status)}</span></div><p class="mt-2 text-[15px] leading-relaxed text-muted">${t(i.body)}</p></li>`).join('')}
        </ol>
      </div>
    </section>

    <section id="about" class="section" aria-labelledby="about-title">
      <div class="shell grid gap-10 lg:grid-cols-[minmax(0,1.4fr)_minmax(0,1fr)]">
        <div>
          ${kicker(c.about.kicker)}
          <h2 id="about-title" class="section-title">${esc(site.name)}</h2>
          ${c.about.paragraphs.map(p => `<p class="mt-5 max-w-2xl text-base leading-relaxed text-muted">${t(p)}</p>`).join('')}
        </div>
        <div class="lg:pt-14">
          <h3 class="kicker">${t(c.about.tools)}</h3>
          <ul class="mt-4 flex flex-wrap gap-2">${tools.map(x => `<li class="chip">${esc(x)}</li>`).join('')}</ul>
        </div>
      </div>
    </section>

    <section id="contact" class="section" aria-labelledby="contact-title">
      <div class="shell">
        <div class="contact">
          ${kicker(k.kicker)}
          <h2 id="contact-title" class="section-title">${t(k.title)}</h2>
          <p class="mt-4 max-w-2xl text-base leading-relaxed text-muted">${t(k.body)}</p>
          <div class="mt-7 flex flex-wrap items-center gap-3">
            <a href="mailto:${esc(site.email)}" class="btn btn-primary h-11 px-4 font-mono text-[14px]">${esc(site.email)}</a>
            <button type="button" class="btn btn-ghost h-11 w-28 px-3" data-copy="${esc(site.email)}" data-copied="${t(k.copied)}"><span data-label>${t(k.copy)}</span></button>
            <a href="${site.github}" class="btn btn-ghost h-11 px-4" ${ext}>${github}<span class="font-mono text-[13px]">${esc(site.githubHandle)}</span><span class="sr-only"> · ${t(k.github)}</span></a>
          </div>
        </div>
      </div>
    </section>
  </main>

  <footer class="border-t border-line">
    <div class="shell flex flex-col gap-4 py-8 text-[13px] text-faint sm:flex-row sm:items-center sm:justify-between">
      <p>© 2026 ${esc(site.name)} · <a href="${href(lang === 'en' ? 'vi' : 'en')}" hreflang="${lang === 'en' ? 'vi' : 'en'}" lang="${lang === 'en' ? 'vi' : 'en'}" class="footer-link">${t(c.other.label)}</a></p>
      <nav class="flex flex-wrap items-center gap-x-5 gap-y-1" aria-label="${lang === 'vi' ? 'Chân trang' : 'Footer'}">
        <a href="${site.props}/" class="footer-link">Iso Props</a>
        <a href="${site.vfx}/" class="footer-link">VFX Store</a>
        <a href="${site.github}" class="footer-link" ${ext}>GitHub</a>
        <button type="button" class="footer-link" data-replay-intro>${t(c.footer.replay)}</button>
      </nav>
    </div>
  </footer>
</body>`;
}

/** The whole document for one language. `media` turns a public path into its cache-busted URL. */
export function renderPage(lang: Lang, f: Facts, media: (path: string) => string = p => p): string {
  const c = copy(lang, f, {
    props: lang === 'en' ? `${site.props}/?lang=en` : `${site.props}/`,
    vfx: `${site.vfx}/`, repo: site.repo, npm: site.npm,
    licence: lang === 'en' ? `${site.props}/giay-phep/?lang=en` : `${site.props}/giay-phep/`,
  });
  return `<!doctype html>
<html lang="${lang}">
${head(lang, c, media)}
${body(lang, c, media)}
</html>
`;
}
