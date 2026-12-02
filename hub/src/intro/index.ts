// The first-load cameo (lenhon.dev): the dummy, small enough to live in the header bar, sets a door down beside the logo, walks out of it toward
// the viewer, says hello, walks to the logo and introduces the site, then turns its back and walks in through the door, which closes behind it.
// It is a decoration on one transparent canvas fixed over the sticky header: pointer-events none, aria-hidden, no layout change, and it needs no
// Pixi (the figure is stick-core.ts drawn by stick-canvas.ts), so this whole chunk is a few kB and is fetched only when the cameo is about to play.
// A click or tap, or Escape, ends it; scrolling does not.
import { HR, LF, PH, STRIDE, TW, createFigure, walk, wave } from '../../../showcase/src/stick-core.ts';
import { drawFigure } from '../../../showcase/src/stick-canvas.ts';
import { LINE1, LINE2, SQUASH, buildScript, layoutOf, newFrame, type Frame, type Script } from './script.ts';
import { drawCaption, drawDoorBack, drawDoorLeaf, drawFlash, drawMotes, drawPulse, drawStatic, staticDip } from './door.ts';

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
 * Plays the cameo over the header. The canvas is fixed to the viewport's top, where the sticky header is, so it plays on whatever the visitor does
 * (including scrolling the page). Resolves with a handle once the canvas is up, or with `undefined` when the page has no logo to point at, the viewport
 * is too narrow, or the browser lacks `roundRect`. `paused` draws nothing until `seek()` is called (for tests).
 */
export async function playIntro(options: { paused?: boolean } = {}): Promise<Intro | undefined> {
  active?.stop();
  const header = document.querySelector('header'), link = header?.querySelector<HTMLElement>('a[aria-label="lenhon.dev home"]');
  if (!header || !link || !('roundRect' in CanvasRenderingContext2D.prototype)) return undefined;
  // the geometry of the header, in viewport px (it is sticky at the top, so the same at any scroll position)
  const logo: HTMLElement = link, vw = document.documentElement.clientWidth, box = link.getBoundingClientRect();
  const g = layoutOf(vw, header.getBoundingClientRect().bottom, { left: box.left, top: box.top, right: box.right, bottom: box.bottom });
  if (g.door - g.stop < 40 || g.door > vw - 40) return undefined;
  // the caption's own characters, so the Vietnamese letters of the name load with the face too
  try { await Promise.race([document.fonts.load('500 12.5px "JetBrains Mono Variable"', LINE1 + LINE2), new Promise(r => setTimeout(r, 700))]); } catch { /* the caption falls back to a system mono */ }

  const s = g.scale, left = Math.max(0, Math.floor(g.logo.left - 20)), right = Math.min(vw, Math.ceil(Math.max(g.door + 50, g.stop + 230)));
  const width = right - left, height = Math.ceil(g.headerBottom + 72), dpr = Math.min(window.devicePixelRatio || 1, 2);
  const canvas = document.createElement('canvas');
  canvas.width = Math.round(width * dpr); canvas.height = Math.round(height * dpr);
  canvas.setAttribute('aria-hidden', 'true');
  canvas.style.cssText = `position:fixed;left:${left}px;top:0;width:${width}px;height:${height}px;z-index:45;pointer-events:none;transition:opacity .22s ease-out`;
  const context = canvas.getContext('2d');
  if (!context) return undefined;
  const ctx: CanvasRenderingContext2D = context;
  document.body.appendChild(canvas);
  const fig = createFigure(SQUASH), script: Script = buildScript(g), frame: Frame = newFrame();
  function render(t: number) {
    ctx.setTransform(dpr, 0, 0, dpr, -left * dpr, 0);
    ctx.clearRect(left, 0, width, height);
    script.frameAt(t, frame);
    drawDoorBack(ctx, g, frame, t); // the frame, the lit doorway and the light on the floor are under the dummy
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
      // the dummy stands in the doorway, above the frame and the light, and walks out of it (it fades in and out in the doorway)
      ctx.fillStyle = 'rgba(0,0,0,.45)'; ctx.beginPath(); ctx.ellipse(frame.x, frame.y + 0.5, 21 * s, 21 * s * SQUASH, 0, 0, TAU); ctx.fill();
      drawFigure(ctx, fig, frame.x, frame.y, s);
      ctx.restore();
    }
    drawDoorLeaf(ctx, g, frame, t); // the leaf is hinged on the right and swings toward the viewer, clear of where the dummy walks out
    drawMotes(ctx, g, frame, t, script.bursts);
    drawPulse(ctx, g, frame);
    drawCaption(ctx, g, frame, left, width);
    drawStatic(ctx, g, frame.blur, t); drawFlash(ctx, g, frame);
    soften(frame.blur, t); bloom(frame.bloom);
  }
  // The logo is a real link, so it is only ever softened, never hidden: up to 2.4 px of blur and a little dimming, put back by every way out.
  function soften(b: number, t = 0) {
    logo.style.filter = b > 0.004 ? `blur(${(b * 2.4).toFixed(2)}px)` : '';
    logo.style.opacity = b > 0.004 ? String(((1 - b * 0.42) * (1 - 0.3 * b * staticDip(t))).toFixed(3)) : ''; // dimmed, and flickering like a weak signal
  }
  function bloom(k: number) { if (k > 0.002) logo.style.setProperty('--bloom', k.toFixed(3)); else logo.style.removeProperty('--bloom'); }

  let raf = 0, finish!: () => void, ending = false;
  const done = new Promise<void>(resolve => { finish = resolve; });
  const cleanup = () => {
    cancelAnimationFrame(raf);
    removeEventListener('click', stop, true); removeEventListener('keydown', onKey, true); removeEventListener('resize', onResize); document.removeEventListener('visibilitychange', onHidden);
    soften(0); bloom(0); logo.style.transition = '';
    canvas.remove(); if (active === handle) active = undefined; finish();
  };
  function stop() {
    if (ending) return;
    ending = true; cancelAnimationFrame(raf);
    logo.style.transition = 'filter .22s ease-out, opacity .22s ease-out'; soften(0); bloom(0); // in focus again as it fades
    canvas.style.opacity = '0'; setTimeout(cleanup, 260);
  }
  // A click or tap, or Escape, skips it; scrolling (wheel, touch, keys) does not, and neither does the address bar of a phone growing and shrinking
  // (only a change of width ends it, since the stage was measured for that width).
  const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') stop(); };
  const onResize = () => { if (document.documentElement.clientWidth !== vw) stop(); };
  const onHidden = () => { if (document.hidden) { ending = true; cleanup(); } };
  addEventListener('click', stop, true); addEventListener('keydown', onKey, true); addEventListener('resize', onResize); document.addEventListener('visibilitychange', onHidden);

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
