// Copyright (c) 2026 lenhonbp — MIT
// Static pages for the public effect URLs. The app is a single-page script, so a crawler or a link-preview bot that does not
// run it would see one page for every effect. At build time each free effect gets `<id>/index.html`: the built index.html
// with that effect's title, description, canonical and share tags, a <noscript> summary, and its asset links moved up one
// directory. The script still selects the effect from the path when it runs. Also written: sitemap.xml, robots.txt, 404.html.
import { SITE, effectDescription, effectPath, effectTitle } from '../src/seo.mjs';

const escape = text => String(text).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

/** Run a replacement that must match exactly once, so a template change cannot leave a page with the home page's tag. */
function once(html, pattern, replace, what) {
  const count = html.match(new RegExp(pattern.source, 'g'))?.length ?? 0;
  if (count !== 1) throw new Error(`prerender: expected one ${what} in index.html, found ${count}`);
  return html.replace(pattern, replace);
}
const setContent = (html, key, value) =>
  once(html, new RegExp(`(<meta (?:name|property)="${key}" content=")[^"]*(")`), (_, before, after) => before + escape(value) + after, key);

/**
 * One effect's page, derived from the built home page.
 * @param {string} indexHtml the built index.html
 * @param {{ id: string; name: { en: string; vi: string }; description: string }} effect
 */
export function effectPage(indexHtml, { id, name, description }) {
  const title = effectTitle(name.en), text = effectDescription(name.en, name.vi, description), url = `${SITE}/${effectPath(id)}`;
  let html = once(indexHtml, /<title>[^<]*<\/title>/, `<title>${escape(title)}</title>`, '<title>');
  html = setContent(html, 'description', text);
  html = setContent(html, 'og:title', title); html = setContent(html, 'twitter:title', title);
  html = setContent(html, 'og:description', text); html = setContent(html, 'twitter:description', text);
  html = setContent(html, 'og:url', url);
  html = setContent(html, 'og:image:alt', 'The VFX Store preview stage');
  html = once(html, /(<link rel="canonical" href=")[^"]*(")/, (_, before, after) => before + url + after, 'canonical link');
  // The page sits one directory below the app root, so its relative asset links go up one level.
  html = html.replace(/(\s(?:href|src)=")\.\//g, '$1../');
  const summary = `<noscript><h1>${escape(name.en)}${name.vi === name.en ? '' : ` (${escape(name.vi)})`}</h1><p>${escape(description)}</p><p><a href="../">Browse all effects</a></p></noscript>`;
  return once(html, /<body>/, `<body>${summary}`, '<body>');
}

export const notFoundPage = `<!doctype html>
<html lang="en"><head><meta charset="UTF-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="robots" content="noindex"><title>Page not found • VFX Store</title></head>
<body><h1>Page not found</h1><p><a href="${SITE}/">Browse the VFX Store effects</a></p></body></html>
`;

export const robotsTxt = `User-agent: *\nAllow: /\n\nSitemap: ${SITE}/sitemap.xml\n`;

export const sitemapXml = effects => `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${
  [`${SITE}/`, ...effects.map(effect => `${SITE}/${effectPath(effect.id)}`)].map(loc => `  <url><loc>${escape(loc)}</loc></url>\n`).join('')
}</urlset>\n`;

/** Everything the build writes next to index.html, as `[relative path, contents]` pairs. */
export function prerenderFiles(indexHtml, effects) {
  const ids = new Set();
  for (const effect of effects) {
    if (!/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(effect.id) || ids.has(effect.id)) throw new Error(`prerender: invalid or duplicate effect id ${effect.id}`);
    ids.add(effect.id);
  }
  return [
    ...effects.map(effect => [`${effectPath(effect.id)}index.html`, effectPage(indexHtml, effect)]),
    ['sitemap.xml', sitemapXml(effects)], ['robots.txt', robotsTxt], ['404.html', notFoundPage],
  ];
}
