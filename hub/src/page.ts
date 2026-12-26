// The two pages (English at /, Vietnamese at /vi/), rendered to plain HTML at build time. Every word comes from content.ts, every number
// from facts.ts. Without the script the page is complete: the film stays on its poster and the demonstrations stay on a still.
import { copy, type Lang } from './content.ts';
import type { Facts } from './facts.ts';
import { site } from './site.config.ts';

const esc = (s: string) => s.replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]!).replace(/'/g, '\u2019');
const out = 'target="_blank" rel="noopener"';
export const sections = ['vfx', 'props', 'use', 'licences', 'contact'];

const paused = '<svg class="i-pause" viewBox="0 0 16 16" aria-hidden="true"><path d="M5 3v10M11 3v10"/></svg><svg class="i-play" viewBox="0 0 16 16" aria-hidden="true"><path d="M4.5 2.5v11l9-5.5z"/></svg>';
const speaker = '<svg class="i-off" viewBox="0 0 16 16" aria-hidden="true"><path d="M2 6v4h2.6L8 13V3L4.6 6zM11 6.2l3.6 3.6M14.6 6.2 11 9.8"/></svg><svg class="i-on" viewBox="0 0 16 16" aria-hidden="true"><path d="M2 6v4h2.6L8 13V3L4.6 6zM10.8 5.8a3.2 3.2 0 0 1 0 4.4M12.8 3.8a6 6 0 0 1 0 8.4"/></svg>';
const corners = '<svg viewBox="0 0 16 16" aria-hidden="true"><path d="M2.5 6V2.5H6M10 2.5h3.5V6M13.5 10v3.5H10M6 13.5H2.5V10"/></svg>';
const arrow = (d: string) => `<svg viewBox="0 0 16 16" aria-hidden="true"><path d="${d}"/></svg>`;
const rose = `<svg viewBox="-50 -50 100 100" aria-hidden="true">${[0, 45, 90, 135, 180, 225, 270, 315].map(a => `<g transform="rotate(${a})"><path d="M14 0h22M30 -5l7 5-7 5"/></g>`).join('')}</svg>`;

/** The site's logo: the gold mark of favicon-ln.svg and the name beside it. Header, footer and share card carry the same one. */
const logo = '<svg viewBox="0 0 36 36" width="22" height="22" aria-hidden="true"><path d="M5 8 11 4l14 16.5V8l6-4v28h-6L11 15.5V26h7l4.75 6H5Z" fill="#d6b477"/></svg><span>lenhon<b>.dev</b></span>';

export function renderPage(lang: Lang, f: Facts, media: (path: string) => string = p => p, packs = ''): string {
  const c = copy(lang, f), url = lang === 'vi' ? `${site.url}/vi/` : `${site.url}/`, other = lang === 'vi' ? '/' : '/vi/';
  const m = (name: string) => media(`/media/${name}`), props = lang === 'en' ? '?lang=en' : '';
  const five = c.hero.five.list, still = (id: string) => `${m(`showpieces/${id}-960.webp`)} 960w, ${m(`showpieces/${id}-1600.webp`)} 1600w`, sizes = '(max-width: 900px) 100vw, 88vw';
  const link = (href: string, text: string, cls = 'more') => `<a class="${cls}" href="${href}" ${out}>${esc(text)}</a>`;
  const { hero, vfx, props: p, use, licences: l, contact } = c;
  const terms: Record<string, string> = { pack: `${packs}/LICENSE.txt`, props: `${site.props}/giay-phep/${props}`, mit: `${site.repo}/blob/main/LICENSE` };
  const home = lang === 'vi' ? '/vi/' : '/';
  const code = `<i>import</i> { VfxPlayer } <i>from</i> '@lenhonbp/pixijs-vfx-runtime';\n\n<i>const</i> vfx = <i>await</i> VfxPlayer.create(app, {\n  packs: ['ember-palm.vfxb'],\n});\nvfx.play('ember-palm', { from: caster, to: target });`;
  const ld = { '@context': 'https://schema.org', '@graph': [
    { '@type': 'Organization', '@id': `${site.url}/#studio`, name: 'Le Nhon Studio', url: `${site.url}/`, logo: `${site.url}/apple-touch-icon-ln.png`, email: site.email, founder: { '@type': 'Person', name: lang === 'vi' ? 'Lê Nhơn' : 'Le Nhon' }, sameAs: ['https://github.com/lenhonbp'] },
    { '@type': 'WebSite', '@id': `${site.url}/#site`, name: 'Le Nhon Studio', url: `${site.url}/`, inLanguage: ['en', 'vi'], publisher: { '@id': `${site.url}/#studio` } },
    { '@type': 'WebPage', '@id': `${url}#page`, url, name: c.title, description: c.description, inLanguage: lang, isPartOf: { '@id': `${site.url}/#site` }, about: [{ '@type': 'WebSite', name: 'VFX Store', url: `${site.vfx}/` }, { '@type': 'WebSite', name: 'Iso Props', url: `${site.props}/` }] },
  ] };

  return `<!doctype html>
<html lang="${lang}">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${esc(c.title)}</title>
<meta name="description" content="${esc(c.description)}">
<meta name="theme-color" content="#0c0f13">
<link rel="canonical" href="${url}">
<link rel="alternate" hreflang="en" href="${site.url}/">
<link rel="alternate" hreflang="vi" href="${site.url}/vi/">
<link rel="alternate" hreflang="x-default" href="${site.url}/">
<link rel="icon" href="/favicon-ln.svg" type="image/svg+xml">
<link rel="icon" href="/favicon-ln-32.png" sizes="32x32" type="image/png">
<link rel="apple-touch-icon" href="/apple-touch-icon-ln.png">
<meta property="og:type" content="website">
<meta property="og:site_name" content="Le Nhon Studio">
<meta property="og:title" content="${esc(c.title)}">
<meta property="og:description" content="${esc(c.description)}">
<meta property="og:url" content="${url}">
<meta property="og:locale" content="${lang === 'vi' ? 'vi_VN' : 'en_US'}">
<meta property="og:image" content="${site.url}${media('/og.jpg')}">
<meta property="og:image:width" content="1200">
<meta property="og:image:height" content="630">
<meta property="og:image:alt" content="${esc(hero.title)}">
<meta name="twitter:card" content="summary_large_image">
<link rel="preload" as="image" href="${m(`showpieces/${five[0][0]}-1600.webp`)}" imagesrcset="${still(five[0][0])}" imagesizes="${sizes}" fetchpriority="high">
<script type="application/ld+json">${JSON.stringify(ld).replace(/</g, '\\u003c')}</script>
<script type="module" src="/src/main.ts"></script>
</head>
<body>
<a class="skip" href="#main">${esc(c.skip)}</a>
<header class="top">
  <a class="mark" href="${home}">${logo}</a>
  <nav aria-label="${esc(c.nav.label)}">${c.nav.items.map(([id, text]) => `<a href="#${id}">${esc(text)}</a>`).join('')}</nav>
  <a class="lang" href="${other}" hreflang="${lang === 'vi' ? 'en' : 'vi'}" lang="${lang === 'vi' ? 'en' : 'vi'}">${c.nav.other}</a>
</header>

<main id="main">
<section class="hero" aria-labelledby="hero-title">
  <div class="film" data-film data-show="still">
    <video muted playsinline preload="none" controlslist="nodownload" width="1600" height="900" aria-label="${esc(five[0][1])}"></video>
    <img data-still src="${m(`showpieces/${five[0][0]}-1600.webp`)}" srcset="${still(five[0][0])}" sizes="${sizes}" alt="${esc(five[0][1])}" width="1600" height="900" fetchpriority="high">
  </div>
  <div class="now" data-now hidden>
    <p><b data-name>${esc(five[0][1])}</b><span data-line>${esc(five[0][2])}</span></p>
    <button type="button" class="btn" data-sound data-on="${esc(hero.mute)}" data-off="${esc(hero.sound)}">${speaker}<span>${esc(hero.sound)}</span></button>
    <button type="button" class="round" data-hold data-pause="${esc(hero.pause)}" data-play="${esc(hero.play)}" aria-label="${esc(hero.pause)}">${paused}</button>
    <button type="button" class="round" data-full aria-label="${esc(hero.full)}">${corners}</button>
  </div>
  <div class="wrap five">
    <p><b>${esc(hero.five.title)}</b> ${esc(hero.five.text)}</p>
    <ul>${five.map(([id, name, line], i) => `<li><button type="button" data-pick data-line="${esc(line)}" data-still="${still(id)}" data-large="${m(`showpieces/${id}-1600.mp4`)}" data-small="${m(`showpieces/${id}-960.mp4`)}"${i ? '' : ' aria-current="true"'}><img src="${m(`showpieces/${id}-tile.webp`)}" alt="" width="480" height="270" decoding="async"><i aria-hidden="true"></i><span>${esc(name)}</span></button></li>`).join('')}</ul>
  </div>
  <div class="hero-text">
    <h1 id="hero-title">${esc(hero.title)}</h1>
    <p class="lede">${esc(hero.lede)}</p>
    <p class="go"><a class="btn gold" href="${site.vfx}/" ${out}>${esc(hero.vfx)}</a><a class="btn" href="${site.props}/${props}" ${out}>${esc(hero.props)}</a></p>
  </div>
</section>

<section id="vfx" aria-labelledby="vfx-title">
  <div class="wrap opening">
    <h2 id="vfx-title">${esc(vfx.title)}</h2>
    <p class="lede">${esc(vfx.lede)}</p>
  </div>
  <ul class="wall">${f.clips.map(e => `<li><a href="${site.vfx}/${e.id}/" ${out}><img src="${m(`wall/${e.id}.webp`)}" alt="" width="240" height="240" loading="lazy" decoding="async"><span>${esc(e.name[lang])}</span></a></li>`).join('')}<li class="all"><a href="${site.vfx}/" ${out}><span>${esc(vfx.all)}</span></a></li></ul>

  <div class="wrap show wide-left">
    <figure class="strike" data-strike>
      <div class="frame" role="img" aria-label="${esc(vfx.strike.alt)}" data-sheet="${m('strike.webp')}"></div>
      <div class="scrub"><input type="range" id="strike-time" min="0" max="39" value="23" step="1" aria-label="${esc(vfx.strike.slider)}" data-unit="${esc(vfx.strike.unit)}"><i class="hit" aria-hidden="true"></i></div>
    </figure>
    <div class="say">
      <h3>${esc(vfx.strike.title)}</h3>
      <p>${esc(vfx.strike.text)}</p>
      <ol class="phases">${vfx.strike.phases.map(([t, text]) => `<li><button type="button" data-at="${t}"${t === 2.3 ? ' aria-current="step"' : ''}><span>${esc(text)}</span><time>${t.toLocaleString(lang === 'vi' ? 'vi-VN' : 'en-US', { minimumFractionDigits: 1 })} ${esc(vfx.strike.unit)}</time></button></li>`).join('')}</ol>
    </div>
  </div>

  <div class="wrap show wide-right">
    <figure class="layers">
      ${vfx.layers.names.map(([id]) => `<input type="checkbox" id="layer-${id}" checked>`).join('')}
      <div class="stack" role="img" aria-label="${esc(vfx.layers.alt)}">${['floor', 'light', 'ground', 'back', 'guard', 'front'].map(id => `<img class="l-${id}" src="${m(`layer-${id}.webp`)}" alt="" width="1040" height="780" loading="lazy" decoding="async">`).join('')}</div>
      <p class="switches" role="group" aria-label="${esc(vfx.layers.legend)}">${vfx.layers.names.map(([id, text]) => `<label for="layer-${id}">${esc(text)}</label>`).join('')}</p>
    </figure>
    <div class="say">
      <h3>${esc(vfx.layers.title)}</h3>
      <p>${esc(vfx.layers.text)}</p>
    </div>
  </div>

  <div class="wrap show wide-left last">
    <figure class="ways"><img src="${m('eight-ways.webp')}" alt="${esc(vfx.ways.alt)}" width="960" height="960" loading="lazy" decoding="async">${rose}</figure>
    <div class="say">
      <h3>${esc(vfx.ways.title)}</h3>
      <p>${esc(vfx.ways.text)}</p>
    </div>
  </div>
</section>

<section id="props" class="green" aria-labelledby="props-title">
  <div class="city">
    <img src="${m('city-1720.webp')}" srcset="${m('city-960.webp')} 960w, ${m('city-1720.webp')} 1720w" sizes="(min-width: 1100px) 1180px, 118vw" alt="${esc(p.alt)}" width="1720" height="1360" loading="lazy" decoding="async">
    <div class="wrap opening">
      <h2 id="props-title">${esc(p.title)}</h2>
      <div><p class="lede">${esc(p.lede)}</p>
      <p class="go"><a class="btn gold" href="${site.props}/${props}" ${out}>${esc(p.browse)}</a><a class="btn" href="${site.props}/studio/${props}" ${out}>${esc(p.studio)}</a></p></div>
    </div>
  </div>

  <div class="line">
    <div class="wrap opening"><h3>${esc(p.line.title)}</h3><p>${esc(p.line.text)}</p></div>
    <div class="row" tabindex="0" role="group" aria-label="${esc(p.line.title)}"><img src="${m('lineup.webp')}" alt="${esc(p.line.alt)}" width="2253" height="626" loading="lazy" decoding="async"></div>
  </div>

  <div class="wrap show wide-left last">
    <figure class="hall" data-hall data-full="${m('hall-full.webp')}" data-open="${m('hall-open.webp')}" data-normal="${m('hall-normal.webp')}" data-aux="${m('hall-aux.webp')}">
      <div class="room"><img src="${m('hall-still.webp')}" alt="${esc(p.hall.alt)}" width="640" height="635" loading="lazy" decoding="async"></div>
      <figcaption>${esc(p.hall.credit)}</figcaption>
    </figure>
    <div class="say">
      <h3>${esc(p.hall.title)}</h3>
      <p>${esc(p.hall.text)}</p>
      <form class="desk" data-desk hidden>
        <p class="turn"><span>${esc(p.hall.turn)}</span><button type="button" data-turn="-1" aria-label="${esc(p.hall.prev)}">${arrow('M10 3 5 8l5 5')}</button><output data-view>1 / 8</output><button type="button" data-turn="1" aria-label="${esc(p.hall.next)}">${arrow('m6 3 5 5-5 5')}</button></p>
        <p class="roof"><label for="hall-roof">${esc(p.hall.roof)}</label><input type="checkbox" role="switch" id="hall-roof" checked></p>
        <fieldset><legend>${esc(p.hall.show)}</legend>${p.hall.modes.map(([id, text], i) => `<input type="radio" name="hall" id="hall-${id}" value="${i}"${i ? '' : ' checked'}><label for="hall-${id}">${esc(text)}</label>`).join('')}</fieldset>
        <p class="hint">${esc(p.hall.hint)}</p>
      </form>
    </div>
  </div>
</section>

<section id="use" aria-labelledby="use-title">
  <div class="wrap opening"><h2 id="use-title">${esc(use.title)}</h2><p class="lede">${esc(use.lede)}</p></div>
  <div class="wrap use">
    <div>
      <div class="code"><pre tabindex="0" aria-label="${esc(use.code)}"><code data-code>${code}</code></pre><button type="button" class="btn" data-copy="code" data-copied="${esc(use.copied)}">${esc(use.copy)}</button></div>
      <p class="links">${link(site.repo, use.github)}${link(site.npm, use.npm)}</p>
    </div>
    <dl>${use.facts.map(([a, b]) => `<div><dt>${esc(a)}</dt><dd>${esc(b)}</dd></div>`).join('')}</dl>
  </div>
  <p class="wrap aside">${esc(use.note)}</p>
</section>

<section id="licences" aria-labelledby="licences-title">
  <div class="wrap">
    <h2 id="licences-title">${esc(l.title)}</h2>
    <table><thead><tr>${l.head.map(h => `<th scope="col">${esc(h)}</th>`).join('')}</tr></thead><tbody>${l.rows.map(r => `<tr><th scope="row">${esc(r.name)}<a href="${terms[r.link]}" ${out}>${esc(l.read)}<span class="vh">: ${esc(r.name)}</span></a></th>${r.cells.map((x, i) => `<td data-l="${esc(l.head[i + 1])}">${esc(x)}</td>`).join('')}</tr>`).join('')}</tbody></table>
    <p class="aside">${esc(l.note)}</p>
  </div>
</section>

<section id="contact" aria-labelledby="contact-title">
  <div class="wrap">
    <h2 id="contact-title">${esc(contact.title)}</h2>
    <p class="lede">${esc(contact.text)}</p>
    <p class="mail"><a href="mailto:${site.email}">${site.email}</a><button type="button" class="btn" data-copy="${site.email}" data-copied="${esc(contact.copied)}">${esc(contact.copy)}</button></p>
    <p class="aside">${esc(contact.founder)}</p>
  </div>
</section>
</main>

<footer class="wrap end">
  <div><a class="mark" href="${home}">${logo}</a><p>${esc(c.footer)}</p></div>
  <nav aria-label="${lang === 'vi' ? 'Chân trang' : 'Footer'}">${link(`${site.vfx}/`, 'VFX Store', '')}${link(`${site.props}/${props}`, 'Iso Props', '')}${link(site.repo, 'GitHub', '')}<a href="${other}" lang="${lang === 'vi' ? 'en' : 'vi'}">${c.nav.other}</a></nav>
</footer>
<p class="vh" aria-live="polite" data-said></p>
</body>
</html>
`;
}
