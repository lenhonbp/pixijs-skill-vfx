// The first-load cameo, as data: where the dummy stands, walks and faces at every moment of its ~15 s visit, and what its face and the rift
// are doing. The dummy is small and lives in the header bar. It steps out of the rift the way it would on a real floor (the rift stands at the
// back of the stage, the dummy walks from it toward the front along the packs' isometric ground, fogged by the dark until it is through),
// waves, walks to the logo and points at it, then walks back the same way and goes into the rift, which seals behind it. Every step is taken
// at a walking pace and the footsteps follow the distance covered, so a foot on the ground never slides.
// `frameAt(t)` is a pure function of the time since the start (never of earlier frames), so a skipped or dropped frame changes nothing, and
// tests can sample any instant. No DOM and no drawing here: intro/index.ts measures the page and draws these frames.
import { FACES, blend, clamp01, ease } from '../../../showcase/src/stick-core.ts';

/** The packs' isometric ground ratio (ISO_GROUND_SQUASH in the runtime). */
export const SQUASH = 1 / Math.sqrt(3);

/** Where things are on the page, in CSS px from the document's top left (the page is at scroll 0 when the cameo plays). */
export interface Geometry {
  /** Figure scale: the dummy is as tall as the header allows (~43 px of its natural 106). */
  scale: number;
  /** y of the front of the floor the dummy stands on (just above the header's bottom edge), and the bottom of the header. */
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

/** How far the back of the floor is behind the front, in px on the screen: the rift stands there. */
export const FLOOR_DEPTH = 10;

/** Works out the stage from the viewport width, the bottom of the header and the logo lockup's box. */
export function layoutOf(vw: number, headerBottom: number, logo: Geometry['logo']): Geometry {
  const scale = Math.min(0.45, Math.max(0.32, (headerBottom - 14) / 106));
  let stop = logo.right + 26;
  const rift = Math.min(stop + 64, vw - 60);
  stop = Math.min(stop, rift - 64);
  return { scale, floor: headerBottom - 5, headerBottom, rift, stop, logo, compact: vw < 520 };
}

/** What to draw at one instant. `face` is rewritten in place by every call. */
export interface Frame {
  /** The dummy is on stage (it appears inside the rift and is gone once it has gone back in). */
  visible: boolean;
  /** Feet position (CSS px) and heading (degrees, 0 = right, 90 = toward the camera, -45 = away to the right). */
  x: number;
  y: number;
  facing: number;
  /** How deep in the dark of the rift it is (0 in the open, 1 hidden in it): the dark is laid over it by this much. */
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
  return { visible: false, x: 0, y: 0, facing: 135, depth: 1, alpha: 0, dist: 0, gait: 0, wave: 0, waveMs: 0, point: 0, aimX: 0, aimY: 0, face: new Float64Array(10), rift: { len: 0, open: 0, glow: 1 }, caption: { id: 0, chars1: 0, chars2: 0, alpha: 0 }, pulse: -1 };
}

/** A stretch of walking in a straight line on the ground, with the dark laid over the dummy by `fog0` -> `fog1`. */
interface Leg { t0: number; t1: number; x0: number; y0: number; x1: number; y1: number; fog0: number; fog1: number; len: number; base: number }
const lerp = (a: number, b: number, u: number) => a + (b - a) * u;
/** Progress along a leg: constant speed with a short ease at both ends. */
const along = (p: number) => lerp(p, ease(p), 0.35);

export function buildScript(g: Geometry): Script {
  const s = g.scale, back = g.floor - FLOOR_DEPTH, slant = FLOOR_DEPTH / SQUASH; // slant: how far left or right it moves on screen while crossing the depth at 45 degrees
  const legs: Leg[] = [];
  let base = 0;
  const WALK = 62, CAREFUL = 44; // figure px per second: a walking pace, and the slower pace through the mouth of the rift
  const leg = (t0: number, x0: number, y0: number, x1: number, y1: number, speed: number, fog0 = 0, fog1 = 0): Leg => {
    const len = Math.hypot(x1 - x0, (y1 - y0) / SQUASH) / s; // ground distance, in figure px
    const l = { t0, t1: t0 + Math.max(400, len / speed * 1000), x0, y0, x1, y1, fog0, fog1, len, base };
    base += len; legs.push(l); return l;
  };
  const clear = g.rift - 28, mouth = g.rift + 6 - slant;                            // clear of the rift's mouth; where the slanted walk meets the floor
  // the beats
  const T_OPEN = 1100;
  const out1 = leg(T_OPEN, g.rift + 6, back, mouth, g.floor, CAREFUL, 1, 0);        // steps out of the dark, toward the front and to the left
  const out2 = leg(out1.t1, mouth, g.floor, clear, g.floor, WALK);                  // walks on, clear of the rift
  const turnS = { t0: out2.t1, t1: out2.t1 + 350 };                                 // turns to the page
  const hello = { t0: turnS.t1, t1: turnS.t1 + 1750 };                              // waves
  const turnW = { t0: hello.t1, t1: hello.t1 + 350 };                               // turns to the logo
  const toLogo = leg(turnW.t1, clear, g.floor, g.stop, g.floor, WALK);              // walks to it
  const turnSW = { t0: toLogo.t1, t1: toLogo.t1 + 350 };                            // turns toward the page, the logo on its left
  const intro = { t0: turnSW.t1, t1: turnSW.t1 + 2600 };                            // points at it and introduces the site
  const turnE = { t0: intro.t1, t1: intro.t1 + 450 };                               // turns around
  const home = leg(turnE.t1, g.stop, g.floor, mouth, g.floor, WALK);                // walks back to the rift
  const turnNE = { t0: home.t1, t1: home.t1 + 300 };                                // turns away from the page
  const in1 = leg(turnNE.t1, mouth, g.floor, g.rift + 6, back, CAREFUL, 0, 1);      // walks into the dark, away and to the right
  const tEnd = in1.t1, duration = tEnd + 1000;
  const tReopen = home.t1 - 1300;                                                   // the rift flares open again as it comes back
  const crossIn = out1.t0 + (out1.t1 - out1.t0) * 0.55, crossOut = in1.t0 + (in1.t1 - in1.t0) * 0.45; // the moments it crosses the rift's mouth
  const bursts = [200, crossIn, tReopen, crossOut, tEnd + 60];
  // facing: a list of turns (from, to, over a time); between them it holds the last heading. It steps out heading down-left (135) and in heading up-right (-45).
  const turns = [
    { t0: out2.t0, t1: out2.t0 + 300, from: 135, to: 180 },
    { t0: turnS.t0, t1: turnS.t1, from: 180, to: 90 },
    { t0: turnW.t0, t1: turnW.t1, from: 90, to: 180 },
    { t0: turnSW.t0, t1: turnSW.t1, from: 180, to: 135 },
    { t0: turnE.t0, t1: turnE.t1, from: 135, to: 0 },
    { t0: turnNE.t0, t1: turnNE.t1, from: 0, to: -45 },
  ];
  // faces: [time, face], eased between neighbours
  const faces: [number, Float64Array][] = [
    [0, FACES.calm], [out1.t0 + 150, FACES.wow], [out1.t1, FACES.wow], [out2.t0 + 500, FACES.calm], [hello.t0 + 150, FACES.hello], [hello.t1 - 100, FACES.hello], [toLogo.t0 + 400, FACES.calm],
    [intro.t0 + 300, FACES.proud], [intro.t0 + 1900, FACES.proud], [intro.t0 + 2050, FACES.laugh], [intro.t1 - 100, FACES.laugh], [home.t0 + 500, FACES.calm],
    [in1.t0 + 100, FACES.proud],
  ];
  const logoX = (g.logo.left + g.logo.right) / 2, logoY = (g.logo.top + g.logo.bottom) / 2;
  const waveT0 = hello.t0 + 120;
  const pointT0 = intro.t0 + 450, pointT1 = intro.t0 + 2100;

  function frameAt(t: number, out: Frame) {
    // where along the path
    let x = g.rift + 6, y = back, depth = 1, dist = 0, gait = 0;
    for (const l of legs) {
      if (t < l.t0) break;
      const p = clamp01((t - l.t0) / (l.t1 - l.t0)), a = along(p);
      x = lerp(l.x0, l.x1, a); y = lerp(l.y0, l.y1, a); depth = lerp(l.fog0, l.fog1, a); dist = l.base + l.len * a;
      gait = ease(clamp01((t - l.t0) / 220)) * ease(clamp01((l.t1 - t) / 260));
    }
    out.x = x; out.y = y; out.depth = depth; out.dist = dist; out.gait = t >= tEnd ? 0 : gait;
    let facing = 135;
    for (const k of turns) if (t >= k.t0) facing = lerp(k.from, k.to, ease(clamp01((t - k.t0) / (k.t1 - k.t0))));
    out.facing = facing;
    out.visible = t >= T_OPEN && t < tEnd;
    out.alpha = ease(clamp01((t - T_OPEN) / 500)) * ease(clamp01((tEnd - t) / 500));
    // arms
    out.waveMs = t - waveT0;
    out.wave = ease(clamp01((t - waveT0) / 260)) * ease(clamp01((hello.t1 - 40 - t) / 320));
    out.point = ease(clamp01((t - pointT0) / 500)) * ease(clamp01((pointT1 - t) / 450));
    // a target a full arm's length from the shoulder (80 px above the feet) toward the logo
    const dx = (logoX - x) / s, dy = (logoY - g.floor) / s + 80, norm = Math.hypot(dx, dy) || 1;
    out.aimX = dx / norm * 36; out.aimY = -80 + dy / norm * 36;
    // face
    let i = 0;
    while (i < faces.length - 1 && t >= faces[i + 1][0]) i++;
    const a = faces[i], b = faces[Math.min(i + 1, faces.length - 1)];
    blend(out.face, a[1], b[1], b[0] > a[0] ? ease(clamp01((t - a[0]) / (b[0] - a[0]))) : 1);
    const nod = clamp01((t - (intro.t0 + 1300)) / 700); // two slow nods while it speaks
    if (nod > 0 && nod < 1) out.face[9] += 0.17 * Math.sin(nod * Math.PI * 2);
    // rift: torn open, wide while the dummy comes through, dormant while it is away, flared open to take it back, then sealed
    let open = ease(clamp01((t - 500) / 600)), glow = 1;
    if (t > toLogo.t0) { const u = ease(clamp01((t - toLogo.t0) / 600)); open = lerp(1, 0.22, u); glow = lerp(1, 0.45, u); }
    if (t > tReopen) { const u = ease(clamp01((t - tReopen) / 700)); open = lerp(0.22, 1, u); glow = lerp(0.45, 1, u); }
    let len = ease(clamp01(t / 900));
    if (t > tEnd) { open = lerp(1, 0, ease(clamp01((t - tEnd) / 500))); len = 1 - ease(clamp01((t - tEnd - 250) / 450)); glow = 1 + 0.9 * (1 - clamp01((t - tEnd) / 300)); }
    for (const c of [crossIn, crossOut]) { const u = (t - c) / 240; glow += 0.9 * Math.exp(-u * u); } // the mouth flashes as it crosses
    out.rift.len = len; out.rift.open = open; out.rift.glow = glow;
    // speech bubbles
    const cp = out.caption;
    cp.id = 0; cp.chars1 = 0; cp.chars2 = 0; cp.alpha = 0;
    const helloAt = hello.t0 + 400, helloEnd = turnW.t1 + 300;
    const l1At = intro.t0 + 500, l1End = l1At + LINE1.length * 55, l2At = l1End + 150, introEnd = turnE.t1 + 200;
    if (t >= helloAt && t < helloEnd + 300) { cp.id = 1; cp.chars1 = Math.min(HELLO.length, Math.floor((t - helloAt) / 90)); cp.alpha = clamp01((t - helloAt) / 200) * clamp01((helloEnd + 300 - t) / 300); }
    else if (t >= l1At && t < introEnd + 300) {
      cp.id = 2; cp.chars1 = Math.min(LINE1.length, Math.floor((t - l1At) / 55)); cp.chars2 = t >= l2At ? Math.min(LINE2.length, Math.floor((t - l2At) / 45)) : 0;
      cp.alpha = clamp01((t - l1At) / 200) * clamp01((introEnd + 300 - t) / 300);
    }
    // the highlight around the logo while it is introduced
    const pt = t - (intro.t0 + 750);
    out.pulse = pt >= 0 && pt < 1300 ? pt / 1300 : -1;
  }
  return { duration, geometry: g, bursts, frameAt };
}
