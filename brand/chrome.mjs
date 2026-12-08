// @ts-check
// Shared lenhon.dev chrome markup: the footer. Styles live in tokens.css.
// Source of truth: pixijs-skill-vfx/brand/. iso-prop-tile-baker/demo/brand/ holds a checked copy (scripts/sync-brand.mjs).
// Each site stands on its own: no cross-site strip, no links to the other sites. The only shared link is the maker
// credit at the end of every footer, which points to lenhon.dev.

const esc = (/** @type {string} */ s) => s.replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c] ?? c);

/** Who makes the sites, and where that person is introduced. */
export const maker = { name: 'Le Nhon', href: 'https://lenhon.dev/' };

/**
 * The shared footer shape.
 * @param {{ brand: string, brandAccent?: string, copyright: string, links: Array<[string, string]>, note?: string, label?: string, credit?: string }} f
 *   links are [text, href]. The maker credit (default "A project by Le Nhon", linking to lenhon.dev) is appended after them;
 *   pass `credit` to give it in another language.
 */
export function footer(f) {
  const links = f.links.map(([text, href]) => `<a href="${esc(href)}">${esc(text)}</a>`).join('')
    + `<a class="lh-footer-credit" href="${maker.href}">${esc(f.credit ?? `A project by ${maker.name}`)}</a>`;
  return `<footer class="lh-footer"><div class="lh-footer-main"><span class="lh-footer-brand">${esc(f.brand)}${f.brandAccent ? ` <b>${esc(f.brandAccent)}</b>` : ''}<small>${esc(f.copyright)}</small></span>`
    + `<nav aria-label="${esc(f.label ?? 'Footer navigation')}">${links}</nav></div>${f.note ? `<p>${esc(f.note)}</p>` : ''}</footer>`;
}
