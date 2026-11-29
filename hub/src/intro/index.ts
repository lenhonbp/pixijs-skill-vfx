// The first-load cameo (lenhon.dev): the dummy, small enough to live in the header bar, tears the space open beside the logo, walks out of it
// toward the viewer, says hello, walks to the logo and introduces the site, then turns its back and walks into the rift, which seals behind it.
// It is a decoration on one transparent canvas laid over the top of the page: pointer-events none, aria-hidden, no layout change, and it needs no
// Pixi (the figure is stick-core.ts drawn by stick-canvas.ts), so this whole chunk is a few kB and is fetched only when the cameo is about to play.
// Any click, key, wheel, scroll or resize ends it at once.
import { HR, LF, PH, STRIDE, TW, createFigure, walk, wave } from '../../../showcase/src/stick-core.ts';
import { drawFigure } from '../../../showcase/src/stick-canvas.ts';
import { SQUASH, buildScript, layoutOf, newFrame, type Frame, type Script } from './script.ts';
import { clipInsideRift, clipOutsideRift, drawCaption, drawPulse, drawRiftBack, drawRiftEdges, drawSparks, shapeRift } from './rift.ts';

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
  if (g.rift - g.stop < 40 || g.rift > vw - 40) return undefined;
  try { await Promise.race([document.fonts.load('500 12.5px "JetBrains Mono Variable"'), new Promise(r => setTimeout(r, 700))]); } catch { /* the caption falls back to a system mono */ }

  const s = g.scale, left = Math.max(0, Math.floor(g.logo.left - 20)), right = Math.min(vw, Math.ceil(Math.max(g.rift + 50, g.stop + 230)));
  const width = right - left, height = Math.ceil(g.headerBottom + 72), dpr = Math.min(window.devicePixelRatio || 1, 2);
  const canvas = document.createElement('canvas');
  canvas.width = Math.round(width * dpr); canvas.height = Math.round(height * dpr);
  canvas.setAttribute('aria-hidden', 'true');
  canvas.style.cssText = `position:absolute;left:${left}px;top:0;width:${width}px;height:${height}px;z-index:45;pointer-events:none;transition:opacity .22s ease-out`;
  const context = canvas.getContext('2d');
  if (!context) return undefined;
  const ctx: CanvasRenderingContext2D = context;
  document.body.appendChild(canvas);
  // the dummy is drawn into a small buffer first while it is in the rift's mouth, so the dark can be laid over it (and only over it)
  const BUF = 96, FEET = 78;
  const buffer = document.createElement('canvas');
  buffer.width = buffer.height = Math.round(BUF * dpr);
  const bctx = buffer.getContext('2d')!;

  const fig = createFigure(SQUASH), script: Script = buildScript(g), frame: Frame = newFrame();
  function render(t: number) {
    ctx.setTransform(dpr, 0, 0, dpr, -left * dpr, 0);
    ctx.clearRect(left, 0, width, height);
    script.frameAt(t, frame);
    shapeRift(g, frame);
    drawRiftBack(ctx, g, frame);
    drawRiftEdges(ctx, g, frame); // the rim is under the dummy: it steps over it, it is never crossed by it
    if (frame.visible) {
      const p = fig.pose;
      walk(p, frame.dist, frame.gait);
      p[PH] += Math.sin(t * 0.0027) * 0.7 * (1 - frame.gait); // breathing while it stands
      if (frame.wave > 0) wave(p, frame.waveMs, frame.wave);
      if (frame.point > 0) { const k = frame.point; for (let i = 0; i < 3; i++) p[HR + i] += (POINTING[i] - p[HR + i]) * k; p[TW] -= 0.25 * k; p[LF] += 3 * k; }
      fig.bounce = frame.dist / STRIDE * TAU * 2; fig.bounceAmp = 0.7 * frame.gait; // the ponytail bounces with the steps
      fig.look.set(frame.face);
      fig.setFacing(frame.facing); fig.clock = t;
      fig.solve(frame.point > 0 ? frame.aimX : Number.NaN, frame.aimY, frame.point);
      ctx.save();
      ctx.globalAlpha = frame.alpha;
      const shadow = () => { ctx.fillStyle = 'rgba(0,0,0,.45)'; ctx.beginPath(); ctx.ellipse(frame.x, frame.y + 0.5, 21 * s, 21 * s * SQUASH, 0, 0, TAU); ctx.fill(); };
      if (frame.depth > 0.001 && frame.rift.open > 0.05) {
        // in the rift's mouth: what is inside it is dark (drawn into a small buffer so the dark covers only the dummy), what is outside is clean,
        // and the clean part also covers the rim for a couple of px inward, so the rim is stepped over rather than drawn across the body
        bctx.setTransform(dpr, 0, 0, dpr, 0, 0); bctx.clearRect(0, 0, BUF, BUF);
        drawFigure(bctx, fig, BUF / 2, FEET, s);
        bctx.globalCompositeOperation = 'source-atop'; bctx.fillStyle = 'rgba(5,9,15,.8)'; bctx.fillRect(0, 0, BUF, BUF); bctx.globalCompositeOperation = 'source-over';
        ctx.save(); clipInsideRift(ctx); ctx.drawImage(buffer, 0, 0, buffer.width, buffer.height, frame.x - BUF / 2, frame.y - FEET, BUF, BUF); ctx.restore();
        ctx.save(); clipOutsideRift(ctx, 2.5, left, width, height); shadow(); drawFigure(ctx, fig, frame.x, frame.y, s); ctx.restore();
      } else { shadow(); drawFigure(ctx, fig, frame.x, frame.y, s); }
      ctx.restore();
    }
    drawSparks(ctx, g, frame, t, script.bursts);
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
