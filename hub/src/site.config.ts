// Every address the profile links to lives here. Evaluated at build time (Node), so the contact address can also be set
// from a Cloudflare Pages environment variable without a code change.
const env = (name: string, fallback = ''): string => (process.env[name] ?? fallback).trim();

export const site = {
  domain: 'lenhon.dev',
  url: 'https://lenhon.dev',
  /** Iso Props, Cloudflare Pages project `isobaker`. Its catalogue (`/packs/catalog.json`) gives the counts on the page. */
  props: 'https://props.lenhon.dev',
  /** VFX Store, Cloudflare Pages project `vfx-store` (this repository's showcase). */
  vfx: 'https://vfx.lenhon.dev',
  github: 'https://github.com/lenhonbp',
  githubHandle: '@lenhonbp',
  repo: 'https://github.com/lenhonbp/pixijs-skill-vfx',
  npm: 'https://www.npmjs.com/package/@lenhonbp/pixijs-vfx-runtime',
  /**
   * The Showcase Runner. Empty (the default): the VFX card's runner button opens the VFX Store on the clip's skill,
   * https://vfx.lenhon.dev/<skill>/. Set it to another runner's own address (the card adds `?skill=<id>`), never a link
   * shortener: hub/test refuses view-link.cx and the like, since a reviewer cannot see where they lead.
   */
  runner: env('HUB_SHOWCASE_RUNNER', ''),
  /** The address grant reviewers and partners write to. Cloudflare Email Routing forwards it. */
  email: env('HUB_CONTACT_EMAIL', 'contact@lenhon.dev'),
} as const;
