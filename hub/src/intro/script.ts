// The first-load cameo, as data: where the dummy stands, walks and faces at every moment of its ~7.5 s visit, and what its face and the rift
// are doing. `frameAt(t)` is a pure function of the time since the start (never of earlier frames), so a skipped or dropped frame changes
// nothing, and tests can sample any instant. No DOM and no drawing here: intro/index.ts measures the page and draws these frames.
import { FACES, blend, clamp01, ease } from '../../../showcase/src/stick-core.ts';

/** Where things are on the page, in CSS px from the document's top left (the page is at scroll 0 when the cameo plays). */
export interface Geometry {
  /** Figure scale (1 at full size). */
  scale: number;
  /** y of the ground the dummy stands on, and the lowest y a caption may start at (the bottom of the header). */
  floor: number;
  minTop: number;
  /** x of the rift, and where the dummy stops to introduce the logo. */
  rift: number;
  stop: number;
  /** The logo lockup (mark + wordmark) the dummy points at. */
  logo: { left: number; top: number; right: number; bottom: number };
}

/** Works out the stage from the viewport width, the bottom of the header and the logo lockup's box. */
export function layoutOf(vw: number, headerBottom: number, logo: Geometry['logo']): Geometry {
  const scale = vw < 520 ? 0.85 : 1;
  const logoX = (logo.left + logo.right) / 2;
  let stop = logoX + 46 * scale;
  const rift = Math.min(Math.max(stop + 150 * scale, logo.right + 120 * scale), vw - 48 * scale);
  if (rift - stop < 110 * scale) stop = Math.max(logo.left + 20 * scale, rift - 110 * scale);
  return { scale, floor: headerBottom + (114 + 8) * scale, minTop: headerBottom + 6, rift, stop, logo };
}

/** What to draw at one instant. `face` is rewritten in place by every call. */
export interface Frame {
  /** The dummy is on stage (not still inside the rift, not gone). */
  visible: boolean;
  /** Feet x (CSS px) and heading (degrees, 0 = right, 90 = toward the camera). */
  x: number;
  facing: number;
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
  return { visible: false, x: 0, facing: 180, dist: 0, gait: 0, wave: 0, waveMs: 0, point: 0, aimX: 0, aimY: 0, face: new Float64Array(10), rift: { len: 0, open: 0, glow: 1 }, caption: { id: 0, chars1: 0, chars2: 0, alpha: 0 }, pulse: -1 };
}

interface Leg { t0: number; t1: number; x0: number; x1: number; base: number }
const lerp = (a: number, b: number, u: number) => a + (b - a) * u;
/** Progress along a walking leg: constant speed with a short ease at both ends. */
const along = (p: number) => lerp(p, ease(p), 0.4);

export function buildScript(g: Geometry): Script {
  const s = g.scale, SLOW = 104 * s, SPEED = 130 * s; // px per second
  const legs: Leg[] = [];
  let base = 0;
  const leg = (t0: number, x0: number, x1: number, speed: number): Leg => {
    const l = { t0, t1: t0 + Math.max(500, Math.abs(x1 - x0) / speed * 1000), x0, x1, base };
    base += Math.abs(x1 - x0); legs.push(l); return l;
  };
  // the beats
  const T_OPEN = 760;
  const out = leg(T_OPEN, g.rift + 26 * s, g.rift - 52 * s, SLOW);                    // steps out of the rift
  const hello = { t0: out.t1, t1: out.t1 + 1250 };                                    // turns to the page and waves
  const toLogo = leg(hello.t1, g.rift - 52 * s, g.stop, SPEED);                       // walks to the logo
  const intro = { t0: toLogo.t1, t1: toLogo.t1 + 1900 };                              // points at it and introduces the site
  const turn = { t0: intro.t1, t1: intro.t1 + 300 };                                  // turns around
  const back = leg(turn.t1, g.stop, g.rift + 8 * s, SPEED);                           // walks back into the rift
  const tEnd = back.t1, duration = tEnd + 620;
  const tReopen = turn.t0 + 80;                                                       // the rift flares open again as it turns
  const bursts = [160, tReopen, tEnd + 40];
  // facing: a list of turns (from, to, over a time); between them it holds the last heading
  const turns = [
    { t0: hello.t0, t1: hello.t0 + 320, from: 180, to: 90 },
    { t0: toLogo.t0, t1: toLogo.t0 + 300, from: 90, to: 180 },
    { t0: intro.t0, t1: intro.t0 + 300, from: 180, to: 135 },
    { t0: turn.t0, t1: turn.t1, from: 135, to: 0 },
  ];
  // faces: [time, face], eased between neighbours
  const faces: [number, Float64Array][] = [
    [0, FACES.calm], [out.t0 + 160, FACES.wow], [out.t1 - 120, FACES.wow], [hello.t0 + 260, FACES.hello], [hello.t1 - 80, FACES.hello], [toLogo.t0 + 300, FACES.calm],
    [intro.t0 + 220, FACES.proud], [intro.t0 + 1450, FACES.proud], [intro.t0 + 1560, FACES.laugh], [intro.t1 - 80, FACES.laugh], [back.t0 + 220, FACES.calm],
  ];
  const logoX = (g.logo.left + g.logo.right) / 2, logoY = (g.logo.top + g.logo.bottom) / 2;
  const waveT0 = hello.t0 + 250;

  function frameAt(t: number, out2: Frame) {
    // where along the path
    let x = g.rift + 26 * s, dist = 0, gait = 0;
    for (const l of legs) {
      if (t < l.t0) break;
      const p = clamp01((t - l.t0) / (l.t1 - l.t0));
      x = lerp(l.x0, l.x1, along(p)); dist = l.base + Math.abs(x - l.x0);
      gait = ease(clamp01((t - l.t0) / 160)) * ease(clamp01((l.t1 - t) / 160));
    }
    out2.x = x; out2.dist = dist / s; out2.gait = t >= legs[legs.length - 1].t1 ? 0 : gait;
    let facing = 180;
    for (const k of turns) if (t >= k.t0) facing = lerp(k.from, k.to, ease(clamp01((t - k.t0) / (k.t1 - k.t0))));
    out2.facing = facing;
    out2.visible = t >= T_OPEN && t < tEnd + 40;
    // arms
    out2.waveMs = t - waveT0;
    out2.wave = ease(clamp01((t - waveT0) / 200)) * ease(clamp01((hello.t1 - 20 - t) / 220));
    out2.point = ease(clamp01((t - (intro.t0 + 260)) / 380)) * ease(clamp01((intro.t0 + 1560 - t) / 320));
    // a target a full arm's length from the shoulder (80 px above the feet) toward the logo
    const dx = (logoX - x) / s, dy = (logoY - g.floor) / s + 80, norm = Math.hypot(dx, dy) || 1;
    out2.aimX = dx / norm * 36; out2.aimY = -80 + dy / norm * 36;
    // face
    let i = 0;
    while (i < faces.length - 1 && t >= faces[i + 1][0]) i++;
    const a = faces[i], b = faces[Math.min(i + 1, faces.length - 1)];
    blend(out2.face, a[1], b[1], b[0] > a[0] ? ease(clamp01((t - a[0]) / (b[0] - a[0]))) : 1);
    const nod = clamp01((t - (intro.t0 + 1000)) / 560); // two nods while it speaks
    if (nod > 0 && nod < 1) out2.face[9] += 0.17 * Math.sin(nod * Math.PI * 2);
    // rift: torn open, dormant while the dummy is out, flared open to take it back, then sealed
    let open = ease(clamp01((t - 260) / 500)), glow = 1;
    if (t > out.t1) { const u = ease(clamp01((t - out.t1) / 400)); open = lerp(1, 0.22, u); glow = lerp(1, 0.45, u); }
    if (t > tReopen) { const u = ease(clamp01((t - tReopen) / 500)); open = lerp(0.22, 1, u); glow = lerp(0.45, 1, u); }
    let len = ease(clamp01(t / 520));
    if (t > tEnd) { open = lerp(1, 0, ease(clamp01((t - tEnd) / 330))); len = 1 - ease(clamp01((t - tEnd - 150) / 270)); glow = 1 + 0.9 * (1 - clamp01((t - tEnd) / 220)); }
    out2.rift.len = len; out2.rift.open = open; out2.rift.glow = glow;
    // speech bubbles
    const c = out2.caption;
    c.id = 0; c.chars1 = 0; c.chars2 = 0; c.alpha = 0;
    const helloAt = hello.t0 + 380, helloEnd = toLogo.t0 + 420;
    const l1At = intro.t0 + 380, l1End = l1At + LINE1.length * 38, l2At = l1End + 80, introEnd = back.t0 + 160;
    if (t >= helloAt && t < helloEnd + 240) { c.id = 1; c.chars1 = Math.min(HELLO.length, Math.floor((t - helloAt) / 55)); c.alpha = clamp01((t - helloAt) / 140) * clamp01((helloEnd + 240 - t) / 240); }
    else if (t >= l1At && t < introEnd + 240) {
      c.id = 2; c.chars1 = Math.min(LINE1.length, Math.floor((t - l1At) / 38)); c.chars2 = t >= l2At ? Math.min(LINE2.length, Math.floor((t - l2At) / 34)) : 0;
      c.alpha = clamp01((t - l1At) / 140) * clamp01((introEnd + 240 - t) / 240);
    }
    // the highlight around the logo while it is introduced
    const pt = t - (intro.t0 + 620);
    out2.pulse = pt >= 0 && pt < 900 ? pt / 900 : -1;
  }
  return { duration, geometry: g, bursts, frameAt };
}
