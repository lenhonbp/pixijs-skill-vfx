// Progressive enhancement only: every word, number and link is already in the HTML (src/page.ts renders it at build time).
// This adds the mobile menu's closing rules, the Copy buttons beside the email address, the VFX clip and the card spotlight.
import './style.css';

const $ = <T extends Element = HTMLElement>(sel: string) => document.querySelector<T>(sel);

// ───────────── Copy the email address ─────────────
// The icon turns into a check and a polite live region says so. Without the async clipboard (an http preview, an old
// browser) a hidden textarea and execCommand do the same. The address is also a mailto link and plain text beside it.
const status = $('[data-copy-status]');
function writeText(text: string): Promise<void> {
  if (navigator.clipboard?.writeText) return navigator.clipboard.writeText(text);
  return new Promise((resolve, reject) => {
    const area = Object.assign(document.createElement('textarea'), { value: text });
    area.setAttribute('readonly', '');
    area.style.cssText = 'position:fixed;top:0;left:0;opacity:0';
    document.body.append(area);
    area.select();
    const ok = document.execCommand('copy');
    area.remove();
    if (ok) resolve(); else reject(new Error('copy refused'));
  });
}
document.addEventListener('click', e => {
  const button = (e.target as Element).closest<HTMLButtonElement>('button[data-copy]');
  if (!button) return;
  const label = button.querySelector('[data-label]');
  const idle = label?.textContent ?? '';
  writeText(button.dataset.copy!).then(() => {
    button.dataset.state = 'copied';
    if (label) label.textContent = button.dataset.copied ?? idle;
    if (status) status.textContent = button.dataset.copied ?? '';
    setTimeout(() => {
      delete button.dataset.state;
      if (label) label.textContent = idle;
      if (status) status.textContent = '';
    }, 1800);
  }, () => { /* no clipboard permission: the mailto link beside it still works */ });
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

// ───────────── VFX clip ─────────────
// Loaded and played only while on screen, paused off it. The button holds it paused (or, with reduced motion, where it starts
// held on the poster, lets it play). Without the script the button stays hidden and the poster stays.
const clip = $<HTMLVideoElement>('video[data-clip]'), toggle = $<HTMLButtonElement>('[data-clip-toggle]');
if (clip && toggle && 'IntersectionObserver' in window) {
  let held = matchMedia('(prefers-reduced-motion: reduce)').matches, seen = false;
  const run = () => {
    toggle.toggleAttribute('data-held', held);
    toggle.setAttribute('aria-label', (held ? toggle.dataset.play : toggle.dataset.pause)!);
    if (seen && !held) clip.play().catch(() => {}); else clip.pause();
  };
  toggle.addEventListener('click', () => { held = !held; run(); });
  new IntersectionObserver(([e]) => { seen = e.isIntersecting; run(); }, { threshold: 0.25 }).observe(clip);
  toggle.hidden = false;
}

// ───────────── Card spotlight ─────────────
// With a mouse, the glow inside a card and on its edge follows the pointer. One passive listener, at most one style write per
// frame, on the card under the pointer only. Touch screens and reduced motion keep the static cards.
if (matchMedia('(hover: hover) and (pointer: fine)').matches && !matchMedia('(prefers-reduced-motion: reduce)').matches) {
  let card: HTMLElement | null = null, x = 0, y = 0, queued = false;
  const paint = () => {
    queued = false;
    if (!card) return;
    const r = card.getBoundingClientRect();
    card.style.setProperty('--mx', `${x - r.left}px`);
    card.style.setProperty('--my', `${y - r.top}px`);
  };
  document.addEventListener('pointermove', e => {
    card = (e.target as Element).closest<HTMLElement>('[data-spot]');
    if (!card) return;
    x = e.clientX; y = e.clientY;
    if (!queued) { queued = true; requestAnimationFrame(paint); }
  }, { passive: true });
}
