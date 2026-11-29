// @ts-check
// Shared lenhon.dev chrome markup: the network strip and the footer. Styles live in tokens.css.
// Source of truth: pixijs-skill-vfx/brand/. iso-prop-tile-baker/demo/brand/ holds a checked copy (scripts/sync-brand.mjs).

const esc = (/** @type {string} */ s) => s.replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c] ?? c);

export const ecoMark = '<svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linejoin="round" aria-hidden="true"><path d="M12 3 20 7.5v9L12 21 4 16.5v-9z"/><path d="M12 12 20 7.5M12 12v9M12 12 4 7.5" opacity=".6"/></svg>';
const ghMark = '<svg viewBox="0 0 16 16" width="13" height="13" fill="currentColor" aria-hidden="true"><path d="M8 0C3.58 0 0 3.58 0 8c0 3.54 2.29 6.53 5.47 7.59.4.07.55-.17.55-.38 0-.19-.01-.82-.01-1.49-2.01.37-2.53-.49-2.69-.94-.09-.23-.48-.94-.82-1.13-.28-.15-.68-.52-.01-.53.63-.01 1.08.58 1.23.82.72 1.21 1.87.87 2.33.66.07-.52.28-.87.51-1.07-1.78-.2-3.64-.89-3.64-3.95 0-.87.31-1.59.82-2.15-.08-.2-.36-1.02.08-2.12 0 0 .67-.21 2.2.82.64-.18 1.32-.27 2-.27.68 0 1.36.09 2 .27 1.53-1.04 2.2-.82 2.2-.82.44 1.1.16 1.92.08 2.12.51.56.82 1.27.82 2.15 0 3.07-1.87 3.75-3.65 3.95.29.25.54.73.54 1.48 0 1.07-.01 1.93-.01 2.2 0 .21.15.46.55.38A8.013 8.013 0 0 0 16 8c0-4.42-3.58-8-8-8Z"/></svg>';

export const network = {
  hub: 'https://lenhon.dev/',
  sites: [
    { id: 'vfx', label: 'VFX Store', href: 'https://vfx.lenhon.dev/' },
    { id: 'props', label: 'Iso Props', href: 'https://props.lenhon.dev/' },
  ],
  github: { href: 'https://github.com/lenhonbp', handle: '@lenhonbp' },
};

/**
 * The strip every site carries.
 * @param {'hub' | 'vfx' | 'props'} current the site this page belongs to (marked aria-current)
 * @param {{ label?: string }} [options] label: accessible name of the nav (localised by Vietnamese pages)
 */
export function eco(current, options = {}) {
  const label = esc(options.label ?? 'lenhon.dev network');
  const links = network.sites.map(s =>
    `<a href="${s.href}" data-site="${s.id}"${s.id === current ? ' aria-current="page"' : ''}><i aria-hidden="true"></i><span>${s.label}</span></a>`).join('');
  return `<nav class="eco" aria-label="${label}"><a class="eco-home" href="${network.hub}"${current === 'hub' ? ' aria-current="page"' : ''}>${ecoMark}<span>lenhon<b>.dev</b></span></a>`
    + `<span class="eco-links">${links}<a class="eco-gh" href="${network.github.href}" rel="noopener" aria-label="GitHub ${network.github.handle}">${ghMark}<span>${network.github.handle}</span></a></span></nav>`;
}

/**
 * The shared footer shape.
 * @param {{ brand: string, brandAccent?: string, copyright: string, links: Array<[string, string]>, note?: string, label?: string, partOf?: string }} f
 *   links are [text, href]; the "Part of lenhon.dev" link is appended automatically.
 */
export function footer(f) {
  const links = [...f.links, [f.partOf ?? 'Part of lenhon.dev', network.hub]]
    .map(([text, href]) => `<a href="${esc(href)}">${esc(text)}</a>`).join('');
  return `<footer class="lh-footer"><div class="lh-footer-main"><span class="lh-footer-brand">${esc(f.brand)}${f.brandAccent ? ` <b>${esc(f.brandAccent)}</b>` : ''}<small>${esc(f.copyright)}</small></span>`
    + `<nav aria-label="${esc(f.label ?? 'Footer navigation')}">${links}</nav></div>${f.note ? `<p>${esc(f.note)}</p>` : ''}</footer>`;
}
