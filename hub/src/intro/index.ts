// The first-load cameo (lenhon.dev): the dummy tears the space open beside the logo, steps out, says hello, walks to the logo and introduces
// the site, then walks back into the rift, which seals behind it. It is a decoration on one transparent canvas laid over the top of the page:
// pointer-events none, aria-hidden, no layout change, and it needs no Pixi (the figure is stick-core.ts drawn by stick-canvas.ts), so this
// whole chunk is a few kB and is fetched only when the cameo is about to play. Any click, key, wheel, scroll or resize ends it at once.
import { HR, LF, PH, TW, createFigure, walk, wave } from '../../../showcase/src/stick-core.ts';
import { drawFigure } from '../../../showcase/src/stick-canvas.ts';
import { buildScript, layoutOf, newFrame, type Frame, type Script } from './script.ts';
import { clipOutsideRift, drawCaption, drawPulse, drawRiftBack, drawRiftFront, shapeRift } from './rift.ts';

const SQUASH = 1 / Math.sqrt(3); // the packs' isometric ground ratio (ISO_GROUND_SQUASH in the runtime)
const TAU = Math.PI * 2;
const POINTING = [22, 6, 96]; // the right hand's pose while it points at the logo; the pointing target pulls it the rest of the way

export interface Intro {
  /** Length of the visit in ms. */
  duration: number;
  /** Draws the moment `ms` into the visit (and nothing moves by itself afterwards when started `paused`). */
  seek(ms: number): void;
  /** Ends it now: a short fade, then the canvas is gone. */
  stop(): void;
  /** Settles when the canvas has been removed. */
  done: Promise<void>;
}

let active: Intro | undefined;

/**
 * Plays the cameo over the page's top. Resolves with a handle once the canvas is up, or with `undefined` when the page has no logo to point at,
 * the viewport is too narrow, or the browser lacks `roundRect`. `paused` draws nothing until `seek()` is called (for tests).
 */
export async function playIntro(options: { paused?: boolean } = {}): Promise<Intro | undefined> {
  active?.stop();
  if (scrollY > 24) return undefined; // the cameo belongs to the top of the page
  const header = document.querySelector('header'), link = header?.querySelector<HTMLElement>('a[aria-label="lenhon.dev home"]');
  if (!header || !link || !('roundRect' in CanvasRenderingContext2D.prototype)) return undefined;
  // the geometry of the page at scroll 0
  const vw = document.documentElement.clientWidth, top0 = scrollY, box = link.getBoundingClientRect();
  const g = layoutOf(vw, header.getBoundingClientRect().bottom + top0, { left: box.left + scrollX, top: box.top + top0, right: box.right + scrollX, bottom: box.bottom + top0 });
  if (g.rift - g.stop < 90 * g.scale) return undefined;
  try { await Promise.race([document.fonts.load('500 12.5px "JetBrains Mono Variable"'), new Promise(r => setTimeout(r, 700))]); } catch { /* the caption falls back to a system mono */ }

  const s = g.scale, left = Math.max(0, Math.floor(Math.min(g.logo.left, g.stop) - 60 * s)), right = Math.min(vw, Math.ceil(g.rift + 70 * s));
  const width = right - left, height = Math.ceil(g.floor + 36 * s), dpr = Math.min(window.devicePixelRatio || 1, 2);
  const canvas = document.createElement('canvas');
  canvas.width = Math.round(width * dpr); canvas.height = Math.round(height * dpr);
  canvas.setAttribute('aria-hidden', 'true');
  canvas.style.cssText = `position:absolute;left:${left}px;top:0;width:${width}px;height:${height}px;z-index:45;pointer-events:none;transition:opacity .22s ease-out`;
  const context = canvas.getContext('2d');
  if (!context) return undefined;
  const ctx: CanvasRenderingContext2D = context;
  document.body.appendChild(canvas);

  const fig = createFigure(SQUASH), script: Script = buildScript(g), frame: Frame = newFrame();
  function render(t: number) {
    ctx.setTransform(dpr, 0, 0, dpr, -left * dpr, 0);
    ctx.clearRect(left, 0, width, height);
    script.frameAt(t, frame);
    shapeRift(g, frame);
    drawRiftBack(ctx, g, frame);
    if (frame.visible) {
      ctx.save();
      clipOutsideRift(ctx, g, width, height, left);
      ctx.fillStyle = 'rgba(0,0,0,.45)'; ctx.beginPath(); ctx.ellipse(frame.x, g.floor + 1, 21 * s, 21 * s * SQUASH, 0, 0, TAU); ctx.fill();
      const p = fig.pose;
      walk(p, frame.dist, frame.gait);
      p[PH] += Math.sin(t * 0.0027) * 0.7 * (1 - frame.gait); // breathing while it stands
      if (frame.wave > 0) wave(p, frame.waveMs, frame.wave);
      if (frame.point > 0) { const k = frame.point; for (let i = 0; i < 3; i++) p[HR + i] += (POINTING[i] - p[HR + i]) * k; p[TW] -= 0.25 * k; p[LF] += 3 * k; }
      fig.look.set(frame.face);
      fig.setFacing(frame.facing); fig.clock = t;
      fig.solve(frame.point > 0 ? frame.aimX : Number.NaN, frame.aimY, frame.point);
      drawFigure(ctx, fig, frame.x, g.floor, s);
      ctx.restore();
    }
    drawRiftFront(ctx, g, frame, t, script.bursts);
    drawPulse(ctx, g, frame);
    drawCaption(ctx, g, frame, left, width);
  }

  let raf = 0, finish!: () => void, ending = false;
  const done = new Promise<void>(resolve => { finish = resolve; });
  const events = ['pointerdown', 'keydown', 'wheel', 'touchstart'] as const;
  const cleanup = () => {
    cancelAnimationFrame(raf);
    for (const e of events) removeEventListener(e, skip, true);
    removeEventListener('scroll', onScroll); removeEventListener('resize', stop); document.removeEventListener('visibilitychange', onHidden);
    canvas.remove(); if (active === handle) active = undefined; finish();
  };
  function stop() {
    if (ending) return;
    ending = true; cancelAnimationFrame(raf);
    canvas.style.opacity = '0'; setTimeout(cleanup, 260);
  }
  const skip = () => stop();
  const onScroll = () => { if (scrollY > 24) stop(); };
  const onHidden = () => { if (document.hidden) { ending = true; cleanup(); } };
  for (const e of events) addEventListener(e, skip, { capture: true, passive: true });
  addEventListener('scroll', onScroll, { passive: true }); addEventListener('resize', stop); document.addEventListener('visibilitychange', onHidden);

  const handle: Intro = { duration: script.duration, seek: render, stop, done };
  active = handle;
  if (!options.paused) {
    const t0 = performance.now();
    const tick = (now: number) => {
      const t = now - t0;
      if (t >= script.duration) { ending = true; cleanup(); return; }
      render(t); raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
  }
  return handle;
}
