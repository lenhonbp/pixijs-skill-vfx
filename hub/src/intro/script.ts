// The first-load cameo, as data: where the dummy stands, walks and faces at every moment of its ~8 s visit, and what its face and the rift
// are doing. The dummy is small and lives in the header bar: it walks out of the rift toward the viewer (growing and clearing from the dark
// as it comes through), waves, walks to the logo and points at it, then turns its back and walks into the rift, which seals behind it.
// `frameAt(t)` is a pure function of the time since the start (never of earlier frames), so a skipped or dropped frame changes nothing, and
// tests can sample any instant. No DOM and no drawing here: intro/index.ts measures the page and draws these frames.
import { FACES, blend, clamp01, ease } from '../../../showcase/src/stick-core.ts';

/** Where things are on the page, in CSS px from the document's top left (the page is at scroll 0 when the cameo plays). */
export interface Geometry {
  /** Figure scale: the dummy is as tall as the header allows (~43 px of its natural 106). */
  scale: number;
  /** y of the ground the dummy stands on (just above the header's bottom edge), and the bottom of the header. */
  floor: number;
  headerBottom: number;
  /** x of the rift, and where the dummy stops to introduce the logo. */
  rift: number;
  stop: number;
  /** The logo lockup (mark + wordmark) the dummy points at. */
  logo: { left: number; top: number; right: number; bottom: number };
  /** Narrow viewport: the speech bubbles use a smaller type size. */
  compact: boolean;
}

/** Works out the stage from the viewport width, the bottom of the header and the logo lockup's box. */
export function layoutOf(vw: number, headerBottom: number, logo: Geometry['logo']): Geometry {
  const scale = Math.min(0.45, Math.max(0.32, (headerBottom - 14) / 106));
  let stop = logo.right + 26;
  const rift = Math.min(stop + 52, vw - 60);
  stop = Math.min(stop, rift - 52);
  return { scale, floor: headerBottom - 5, headerBottom, rift, stop, logo, compact: vw < 520 };
}

/** What to draw at one instant. `face` is rewritten in place by every call. */
export interface Frame {
  /** The dummy is on stage (it appears inside the rift and is gone once it has gone back in). */
  visible: boolean;
  /** Feet x (CSS px) and heading (degrees, 0 = right, 90 = toward the camera, -90 = away from it). */
  x: number;
  facing: number;
  /** How far back inside the rift it is (0 on the floor, 1 deep in the dark): it is drawn smaller, higher and darker the deeper it is. */
  depth: number;
  /** Overall opacity. */
  alpha: number;
  /** Distance walked so far in figure px (drives the footsteps), and how much stride there is (0 standing .. 1 walking). */
  dist: number;
  gait: number;
  /** Arm waving (0..1) and the time since it started; arm pointing at the logo (0..1) and the target relative to the feet, in figure px. */
  wave: number;
  waveMs: number;
  point: number;
  aimX: number;
  aimY: number;
  /** The expression (stick-core's ten numbers). */
  face: Float64Array;
  /** The rift: how much of its length is torn (0..1), how wide it is open (0..1) and how brightly it glows. */
  rift: { len: number; open: number; glow: number };
  /** The speech bubble: which one (0 none, 1 hello, 2 introduction), characters typed on each line, opacity. */
  caption: { id: number; chars1: number; chars2: number; alpha: number };
  /** Progress (0..1) of the highlight around the logo, or -1 when it is not showing. */
  pulse: number;
}

export const HELLO = 'Hello!', LINE1 = "Hi, I'm Dummy.", LINE2 = 'Welcome to lenhon.dev.';

export interface Script {
  duration: number;
  geometry: Geometry;
  /** Times (ms) the rift throws sparks. */
  bursts: readonly number[];
  frameAt(t: number, out: Frame): void;
}

export function newFrame(): Frame {
  return { visible: false, x: 0, facing: 90, depth: 1, alpha: 0, dist: 0, gait: 0, wave: 0, waveMs: 0, point: 0, aimX: 0, aimY: 0, face: new Float64Array(10), rift: { len: 0, open: 0, glow: 1 }, caption: { id: 0, chars1: 0, chars2: 0, alpha: 0 }, pulse: -1 };
}

/**
 * A stretch of walking: between two x (CSS px) and two depths, over `len` figure px of footsteps. `mode` shapes how x follows the depth: coming
 * out ('out') it stays inside the rift's mouth until it is nearly clear of the dark, going in ('in') it reaches the mouth before it goes deep.
 */
interface Leg { t0: number; t1: number; x0: number; x1: number; d0: number; d1: number; len: number; base: number; mode: 'out' | 'in' | 'walk' }
const lerp = (a: number, b: number, u: number) => a + (b - a) * u;
/** Progress along a leg: constant speed with a short ease at both ends. */
const along = (p: number) => lerp(p, ease(p), 0.4);
const SPEED = 140; // figure px per second

export function buildScript(g: Geometry): Script {
  const s = g.scale;
  const legs: Leg[] = [];
  let base = 0;
  const leg = (t0: number, x0: number, x1: number, d0: number, d1: number, len: number, ms: number, mode: Leg['mode'] = 'walk'): Leg => {
    const l = { t0, t1: t0 + Math.max(500, ms), x0, x1, d0, d1, len, base, mode };
    base += len; legs.push(l); return l;
  };
  const walkMs = (x0: number, x1: number) => Math.abs(x1 - x0) / s / SPEED * 1000;
  // the beats
  const T_OPEN = 700;
  const clear = g.rift - 30;                                                        // where it stands once clear of the rift's mouth
  const emerge = leg(T_OPEN, g.rift, clear, 1, 0, 64, 1000, 'out');                 // walks out of the dark toward the viewer
  const hello = { t0: emerge.t1, t1: emerge.t1 + 1000 };                            // turns to the page and waves
  const toLogo = leg(hello.t1, clear, g.stop, 0, 0, Math.abs(clear - g.stop) / s, walkMs(clear, g.stop)); // walks to the logo
  const intro = { t0: toLogo.t1, t1: toLogo.t1 + 1500 };                            // points at it and introduces the site
  const turnE = { t0: intro.t1, t1: intro.t1 + 300 };                               // turns around
  const back = leg(turnE.t1, g.stop, clear, 0, 0, Math.abs(g.stop - clear) / s, walkMs(g.stop, clear)); // walks back toward the rift
  const turnN = { t0: back.t1, t1: back.t1 + 260 };                                 // turns away from the page
  const enter = leg(turnN.t1, clear, g.rift, 0, 1, 64, 1000, 'in');                 // walks into the dark
  const tEnd = enter.t1, duration = tEnd + 620;
  const tReopen = back.t0 + 60;                                                     // the rift flares open again as it comes back
  const crossIn = emerge.t0 + 640, crossOut = enter.t0 + 300;                       // the moments it crosses the rift's mouth
  const bursts = [160, crossIn, tReopen, crossOut, tEnd + 40];
  // facing: a list of turns (from, to, over a time); between them it holds the last heading (it starts facing the viewer)
  const turns = [
    { t0: emerge.t0 + 150, t1: emerge.t1, from: 90, to: 125 },                      // comes out veering toward the logo
    { t0: hello.t0, t1: hello.t0 + 260, from: 125, to: 90 },
    { t0: toLogo.t0, t1: toLogo.t0 + 280, from: 90, to: 180 },
    { t0: intro.t0, t1: intro.t0 + 260, from: 180, to: 135 },
    { t0: turnE.t0, t1: turnE.t1, from: 135, to: 0 },
    { t0: turnN.t0, t1: turnN.t1, from: 0, to: -45 },
    { t0: enter.t0, t1: enter.t1, from: -45, to: -80 },                             // goes in with its back to the page
  ];
  // faces: [time, face], eased between neighbours
  const faces: [number, Float64Array][] = [
    [0, FACES.calm], [emerge.t0 + 80, FACES.wow], [emerge.t1 - 160, FACES.wow], [hello.t0 + 200, FACES.hello], [hello.t1 - 60, FACES.hello], [toLogo.t0 + 300, FACES.calm],
    [intro.t0 + 200, FACES.proud], [intro.t0 + 1150, FACES.proud], [intro.t0 + 1260, FACES.laugh], [intro.t1 - 60, FACES.laugh], [back.t0 + 220, FACES.calm],
  ];
  const logoX = (g.logo.left + g.logo.right) / 2, logoY = (g.logo.top + g.logo.bottom) / 2;
  const waveT0 = hello.t0 + 180;

  function frameAt(t: number, out: Frame) {
    // where along the path
    let x = g.rift, depth = 1, dist = 0, gait = 0;
    for (const l of legs) {
      if (t < l.t0) break;
      const p = clamp01((t - l.t0) / (l.t1 - l.t0)), a = along(p);
      const q = l.mode === 'out' ? Math.pow(ease(p), 2) : l.mode === 'in' ? 1 - Math.pow(1 - ease(p), 2) : a;
      x = lerp(l.x0, l.x1, q); depth = lerp(l.d0, l.d1, ease(p)); dist = l.base + l.len * a;
      gait = ease(clamp01((t - l.t0) / 140)) * ease(clamp01((l.t1 - t) / 200));
    }
    out.x = x; out.depth = depth; out.dist = dist; out.gait = t >= tEnd ? 0 : gait;
    let facing = 90;
    for (const k of turns) if (t >= k.t0) facing = lerp(k.from, k.to, ease(clamp01((t - k.t0) / (k.t1 - k.t0))));
    out.facing = facing;
    out.visible = t >= T_OPEN && t < tEnd;
    out.alpha = ease(clamp01((t - T_OPEN) / 260)) * ease(clamp01((tEnd - t) / 260));
    // arms
    out.waveMs = t - waveT0;
    out.wave = ease(clamp01((t - waveT0) / 200)) * ease(clamp01((hello.t1 - 20 - t) / 220));
    out.point = ease(clamp01((t - (intro.t0 + 240)) / 360)) * ease(clamp01((intro.t0 + 1280 - t) / 300));
    // a target a full arm's length from the shoulder (80 px above the feet) toward the logo
    const dx = (logoX - x) / s, dy = (logoY - g.floor) / s + 80, norm = Math.hypot(dx, dy) || 1;
    out.aimX = dx / norm * 36; out.aimY = -80 + dy / norm * 36;
    // face
    let i = 0;
    while (i < faces.length - 1 && t >= faces[i + 1][0]) i++;
    const a = faces[i], b = faces[Math.min(i + 1, faces.length - 1)];
    blend(out.face, a[1], b[1], b[0] > a[0] ? ease(clamp01((t - a[0]) / (b[0] - a[0]))) : 1);
    const nod = clamp01((t - (intro.t0 + 820)) / 480); // two nods while it speaks
    if (nod > 0 && nod < 1) out.face[9] += 0.17 * Math.sin(nod * Math.PI * 2);
    // rift: torn open, wide while the dummy comes through, dormant while it is away, flared open to take it back, then sealed
    let open = ease(clamp01((t - 260) / 440)), glow = 1;
    if (t > toLogo.t0) { const u = ease(clamp01((t - toLogo.t0) / 400)); open = lerp(1, 0.22, u); glow = lerp(1, 0.45, u); }
    if (t > tReopen) { const u = ease(clamp01((t - tReopen) / 500)); open = lerp(0.22, 1, u); glow = lerp(0.45, 1, u); }
    let len = ease(clamp01(t / 480));
    if (t > tEnd) { open = lerp(1, 0, ease(clamp01((t - tEnd) / 330))); len = 1 - ease(clamp01((t - tEnd - 150) / 270)); glow = 1 + 0.9 * (1 - clamp01((t - tEnd) / 220)); }
    for (const c of [crossIn, crossOut]) { const u = (t - c) / 170; glow += 0.9 * Math.exp(-u * u); } // the mouth flashes as it crosses
    out.rift.len = len; out.rift.open = open; out.rift.glow = glow;
    // speech bubbles
    const cp = out.caption;
    cp.id = 0; cp.chars1 = 0; cp.chars2 = 0; cp.alpha = 0;
    const helloAt = hello.t0 + 300, helloEnd = toLogo.t0 + 420;
    const l1At = intro.t0 + 300, l1End = l1At + LINE1.length * 34, l2At = l1End + 70, introEnd = back.t0 + 160;
    if (t >= helloAt && t < helloEnd + 240) { cp.id = 1; cp.chars1 = Math.min(HELLO.length, Math.floor((t - helloAt) / 55)); cp.alpha = clamp01((t - helloAt) / 140) * clamp01((helloEnd + 240 - t) / 240); }
    else if (t >= l1At && t < introEnd + 240) {
      cp.id = 2; cp.chars1 = Math.min(LINE1.length, Math.floor((t - l1At) / 34)); cp.chars2 = t >= l2At ? Math.min(LINE2.length, Math.floor((t - l2At) / 30)) : 0;
      cp.alpha = clamp01((t - l1At) / 140) * clamp01((introEnd + 240 - t) / 240);
    }
    // the highlight around the logo while it is introduced
    const pt = t - (intro.t0 + 520);
    out.pulse = pt >= 0 && pt < 900 ? pt / 900 : -1;
  }
  return { duration, geometry: g, bursts, frameAt };
}
