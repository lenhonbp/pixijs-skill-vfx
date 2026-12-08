// Progressive enhancement only: every word, number and link is already in the HTML (src/page.ts renders it at build time).
// This adds the mobile menu's closing rules, the Copy button beside the email address, and the first-load cameo.
import './style.css';

const $ = <T extends Element = HTMLElement>(sel: string) => document.querySelector<T>(sel);
const reducedMotion = matchMedia('(prefers-reduced-motion: reduce)');

// ───────────── Copy the email address ─────────────
document.addEventListener('click', e => {
  const button = (e.target as Element).closest<HTMLButtonElement>('button[data-copy]');
  if (!button) return;
  const label = button.querySelector('[data-label]') ?? button;
  const idle = label.textContent;
  navigator.clipboard.writeText(button.dataset.copy!).then(
    () => { label.textContent = button.dataset.copied ?? idle; },
    () => { /* no clipboard permission: the address is a mailto link and plain text right beside the button */ },
  );
  setTimeout(() => { label.textContent = idle; }, 1800);
});

// ───────────── Mobile menu ─────────────
// Closes after choosing a link, on Escape (focus returns to the button), on a tap outside it, and when the window grows to the desktop layout.
const menu = $<HTMLDetailsElement>('[data-menu]');
if (menu) {
  menu.addEventListener('click', e => { if ((e.target as Element).closest('a')) menu.open = false; });
  document.addEventListener('keydown', e => {
    if (e.key === 'Escape' && menu.open) { menu.open = false; menu.querySelector('summary')?.focus(); }
  });
  document.addEventListener('pointerdown', e => { if (menu.open && !menu.contains(e.target as Node)) menu.open = false; });
  // Same rule as the `desk` variant in style.css.
  matchMedia('(min-width: 1280px), (min-width: 1024px) and (pointer: fine)').addEventListener('change', e => { if (e.matches) menu.open = false; });
}

// ───────────── First-load cameo (src/intro/) ─────────────
// Bon, the dummy, opens a door beside the logo, says hello, introduces the site and goes back in (about 15 s, a decoration over the header;
// it keeps playing while the page is scrolled). It plays once per browser session, on the first load only, and never with reduced motion,
// Save-Data, a deep link (#section), back/forward navigation or browser automation. `#hello` and the footer button play it on demand.
// The chunk is fetched only when it is about to play, so the page itself carries just this gate.
const INTRO_KEY = 'lenhon.intro';
function playIntro() {
  const go = () => void import('./intro/index.ts').then(m => m.playIntro()).catch(() => {});
  // a tab opened in the background waits until it is looked at, or the cameo would run unseen
  const wait = () => { if (document.hidden) return; document.removeEventListener('visibilitychange', wait); go(); };
  if (document.hidden) document.addEventListener('visibilitychange', wait); else go();
}
function firstLoadIntro() {
  const nav = performance.getEntriesByType('navigation')[0] as PerformanceNavigationTiming | undefined;
  const saveData = (navigator as Navigator & { connection?: { saveData?: boolean } }).connection?.saveData;
  if (reducedMotion.matches || saveData || navigator.webdriver || location.hash.length > 1 || nav?.type === 'back_forward') return;
  try { if (sessionStorage.getItem(INTRO_KEY)) return; sessionStorage.setItem(INTRO_KEY, '1'); } catch { return; }
  if ('requestIdleCallback' in window) requestIdleCallback(playIntro, { timeout: 3000 }); else setTimeout(playIntro, 1500);
}
function replayIntro() { requestAnimationFrame(playIntro); }
if (location.hash === '#hello') { history.replaceState(null, '', location.pathname + location.search); replayIntro(); }
else firstLoadIntro();
$('[data-replay-intro]')?.addEventListener('click', replayIntro);
