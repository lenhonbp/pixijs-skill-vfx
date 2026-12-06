type Effect = { id: string; name: { en: string; vi: string }; description: string };
export function prerenderFiles(indexHtml: string, effects: Effect[]): [string, string][];
export function effectPage(indexHtml: string, effect: Effect): string;
