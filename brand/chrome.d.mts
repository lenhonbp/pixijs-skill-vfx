export const ecoMark: string;
export const network: { hub: string; sites: { id: string; label: string; href: string }[]; github: { href: string; handle: string } };
export function eco(current: 'hub' | 'vfx' | 'props', options?: { label?: string; compact?: { actionHref: string; actionLabel: string; menuLabel: string } }): string;
export function footer(f: { brand: string; brandAccent?: string; copyright: string; links: Array<[string, string]>; note?: string; label?: string; partOf?: string }): string;
