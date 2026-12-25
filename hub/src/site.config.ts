// Every address the site links to. Read at build time.
const env = (name: string, fallback = ''): string => (process.env[name] ?? fallback).trim();

export const site = {
  url: 'https://lenhon.dev',
  props: 'https://props.lenhon.dev',
  vfx: 'https://vfx.lenhon.dev',
  repo: 'https://github.com/lenhonbp/pixijs-skill-vfx',
  npm: 'https://www.npmjs.com/package/@lenhonbp/pixijs-vfx-runtime',
  email: env('HUB_CONTACT_EMAIL', 'contact@lenhon.dev'),
} as const;
