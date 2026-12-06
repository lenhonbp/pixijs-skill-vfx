// Copyright (c) 2026 lenhonbp — MIT
// Per-effect search/share text. One source for the page the browser updates after a selection (src/main.ts) and the
// static pages written at build time (scripts/prerender.mjs), so a crawler and a visitor read the same words.

export const SITE = 'https://vfx.lenhon.dev';

/** `Fireball • VFX Store` */
export const effectTitle = name => `${name} • VFX Store`;

/** `Fireball (Hỏa Cầu Thuật): A charged fireball … Live 2.5D preview and free download for PixiJS 7 and 8.` */
export const effectDescription = (en, vi, description) =>
  `${en}${vi === en ? '' : ` (${vi})`}: ${description} Live 2.5D preview and free download for PixiJS 7 and 8.`;

/** Public path of an effect under the app root, with the trailing slash static hosts need to serve `<id>/index.html`. */
export const effectPath = id => `${id}/`;
