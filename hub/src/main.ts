// What moves on the page. Every word and link is already in the HTML; without this script the film and the demonstrations stay still.
import './style.css';

const $ = <T extends Element = HTMLElement>(sel: string, from: ParentNode = document) => from.querySelector<T>(sel);
const calm = matchMedia('(prefers-reduced-motion: reduce)').matches;
const saving = (navigator as Navigator & { connection?: { saveData?: boolean } }).connection?.saveData === true;
/** Calls `then` once, shortly before `el` comes into view. */
const near = (el: Element, then: () => void) => {
  const io = new IntersectionObserver(seen => { if (seen.some(e => e.isIntersecting)) { io.disconnect(); then(); } }, { rootMargin: '600px 0px' });
  io.observe(el);
};

// ───────────── The film ─────────────
// Loaded only once it may play, played only while it is on screen. The button holds it.
const film = $<HTMLVideoElement>('[data-film]'), hold = $<HTMLButtonElement>('[data-film-toggle]'), now = $<HTMLAnchorElement>('[data-now]');
if (film && hold && now) {
  const reel = JSON.parse($('[data-reel]')!.textContent!) as [number, string, string][];
  let held = calm || saving, seen = false, last = -1;
  const run = () => {
    hold.toggleAttribute('data-held', held);
    hold.setAttribute('aria-label', (held ? hold.dataset.play : hold.dataset.pause)!);
    if (seen && !held) {
      if (!film.src) film.src = (innerWidth * Math.min(devicePixelRatio, 2) > 1100 ? film.dataset.large : film.dataset.small)!;
      film.play().catch(() => { /* the browser wants a press first: the poster and the button stay */ });
    } else film.pause();
  };
  hold.addEventListener('click', () => { held = !held; run(); });
  film.addEventListener('timeupdate', () => {
    const at = reel.findLastIndex(([t]) => film.currentTime >= t);
    if (at !== last && reel[at]) { last = at; now.textContent = reel[at][1]; now.href = reel[at][2]; }
  });
  new IntersectionObserver(([e]) => { seen = e.isIntersecting; run(); }, { threshold: 0.15 }).observe(film);
  hold.hidden = false;
}

// ───────────── The strike, moment by moment ─────────────
const strike = $('[data-strike]');
if (strike) {
  const COLS = 8, ROWS = 5, STEP = 0.1;
  const frame = $('.frame', strike)!, slider = $<HTMLInputElement>('input', strike)!, marks = [...document.querySelectorAll<HTMLButtonElement>('.phases button')];
  near(strike, () => { frame.style.backgroundImage = `url("${frame.dataset.sheet}")`; });
  const show = () => {
    const i = Number(slider.value), t = i * STEP;
    frame.style.backgroundPosition = `${i % COLS / (COLS - 1) * 100}% ${Math.floor(i / COLS) / (ROWS - 1) * 100}%`;
    slider.style.setProperty('--at', `${i / (COLS * ROWS - 1) * 100}%`);
    const on = marks.findLast(b => t >= Number(b.dataset.at) - 1e-6);
    for (const b of marks) if (b === on) b.setAttribute('aria-current', 'step'); else b.removeAttribute('aria-current');
    slider.setAttribute('aria-valuetext', `${t.toLocaleString(document.documentElement.lang, { maximumFractionDigits: 1 })} ${slider.dataset.unit}, ${on?.firstElementChild?.textContent ?? ''}`);
  };
  slider.addEventListener('input', show);
  for (const b of marks) b.addEventListener('click', () => { slider.value = String(Math.round(Number(b.dataset.at) / STEP)); show(); });
  show();
}

// ───────────── The building ─────────────
const hall = $('[data-hall]'), desk = $<HTMLFormElement>('[data-desk]');
if (hall && desk) near(hall, () => { import('./hall.ts').then(m => m.open(hall, desk)).catch(() => { /* no WebGL or no network: the still picture stays */ }); });

// ───────────── Copy buttons ─────────────
const said = $('[data-said]');
for (const b of document.querySelectorAll<HTMLButtonElement>('[data-copy]')) {
  const idle = b.textContent;
  b.addEventListener('click', async () => {
    const text = b.dataset.copy === 'code' ? $('[data-code]')!.textContent! : b.dataset.copy!;
    try { await navigator.clipboard.writeText(text); } catch { return; }
    b.textContent = b.dataset.copied!; if (said) said.textContent = b.dataset.copied!;
    setTimeout(() => { b.textContent = idle; if (said) said.textContent = ''; }, 1800);
  });
}
