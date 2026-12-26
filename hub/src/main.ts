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

// ───────────── The five showpieces ─────────────
// One film after another in one player, each loaded only when its turn comes, and only while the player is on screen. Muted until the
// visitor asks for sound. A pick shows its still at once and the film as soon as it runs.
const stage = $('[data-film]'), now = $('[data-now]');
if (stage && now) {
  type Full = HTMLVideoElement & { webkitEnterFullscreen?: () => void };
  const film = $<Full>('video', stage)!, still = $<HTMLImageElement>('img', stage)!, picks = [...document.querySelectorAll<HTMLButtonElement>('[data-pick]')];
  const hold = $<HTMLButtonElement>('[data-hold]', now)!, sound = $<HTMLButtonElement>('[data-sound]', now)!;
  let held = calm || saving, seen = false, loaded = -1, at = 0;   // loaded: whose film is in the player, at: whose turn it is
  const label = () => {
    hold.toggleAttribute('data-held', held); hold.setAttribute('aria-label', (held ? hold.dataset.play : hold.dataset.pause)!);
    sound.toggleAttribute('data-loud', !film.muted); sound.lastElementChild!.textContent = (film.muted ? sound.dataset.off : sound.dataset.on)!;
  };
  const start = () => film.play().catch((e: DOMException) => {
    if (e.name !== 'NotAllowedError') return;
    if (film.muted) held = true; else { film.muted = true; void start(); }   // the browser wants a press first
    label();
  });
  const run = () => {
    label();
    if (!seen || held || document.hidden) { film.pause(); return; }
    if (loaded !== at) { loaded = at; const d = picks[at].dataset; film.src = (innerWidth * Math.min(devicePixelRatio, 2) > 1100 ? d.large : d.small)!; }
    void start();
  };
  /** Between two films the last picture stays until the next one runs. */
  const last = document.createElement('canvas'); last.width = 960; last.height = 540; stage.append(last);
  const turn = (i: number, picked: boolean) => {
    at = i;
    const b = picks[i], name = b.lastElementChild!.textContent!;
    for (const x of picks) { if (x === b) x.setAttribute('aria-current', 'true'); else x.removeAttribute('aria-current'); x.style.removeProperty('--at'); }
    $('[data-name]', now)!.textContent = name; $('[data-line]', now)!.textContent = b.dataset.line!;
    film.setAttribute('aria-label', name);
    if (picked) { still.alt = name; still.srcset = b.dataset.still!; stage.dataset.show = 'still'; } else { last.getContext('2d')?.drawImage(film, 0, 0, 960, 540); stage.dataset.show = 'last'; }
    const row = b.closest('ul')!; row.scrollTo({ left: b.offsetLeft - (row.clientWidth - b.clientWidth) / 2, behavior: calm ? 'auto' : 'smooth' });
    loaded = -1; run();
  };
  picks.forEach((b, i) => b.addEventListener('click', () => {
    held = false; if (!seen) stage.scrollIntoView({ block: 'center' });
    if (i === loaded) { film.currentTime = 0; run(); } else { film.pause(); turn(i, true); }
  }));
  hold.addEventListener('click', () => { held = !held; run(); });
  sound.addEventListener('click', () => { film.muted = !film.muted; if (!film.muted) held = false; run(); });
  $('[data-full]', now)!.addEventListener('click', () => {
    held = false; run();
    if (film.requestFullscreen) film.requestFullscreen().catch(() => { /* not allowed here: the film stays on the page */ }); else film.webkitEnterFullscreen?.();
  });
  document.addEventListener('fullscreenchange', () => { film.controls = document.fullscreenElement === film; if (!film.controls) { held = film.paused; run(); } });
  film.addEventListener('webkitendfullscreen', () => setTimeout(run, 300));   // an iPhone stops the film when it leaves full screen
  film.addEventListener('volumechange', label);
  film.addEventListener('timeupdate', () => {
    if (loaded !== at || !film.duration) return;
    if (film.currentTime > 0.05) stage.dataset.show = 'film';
    picks[at].style.setProperty('--at', String(film.currentTime / film.duration));
  });
  film.addEventListener('ended', () => turn((at + 1) % picks.length, false));
  document.addEventListener('visibilitychange', run);
  new IntersectionObserver(([e]) => { seen = e.isIntersecting; run(); }, { threshold: 0.15 }).observe(stage);
  now.hidden = false;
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
