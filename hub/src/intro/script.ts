// The first-load cameo, as data: where the dummy stands, walks and faces at every moment of its ~15 s visit, and what its face and the door
// are doing. The dummy is small and lives in the header bar. It steps out of the door the way it would on a real floor (the door stands at the
// back of the stage, the dummy walks from it toward the front along the packs' isometric ground, fogged by the dark until it is through),
// waves, walks to the logo and points at it, then walks back the same way and goes in through the door, which closes behind it. Every step is taken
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
  /** y of the front of the floor the dummy stands on (on the header's bottom edge), and the bottom of the header. */
  floor: number;
  headerBottom: number;
  /** x of the door, and where the dummy stops to introduce the logo. */
  door: number;
  stop: number;
  /** The logo lockup (mark + wordmark) the dummy points at. */
  logo: { left: number; top: number; right: number; bottom: number };
  /** Narrow viewport: the speech bubbles use a smaller type size. */
  compact: boolean;
}

/** How far the back of the floor is behind the front, in px on the screen: the door stands there. */
export const FLOOR_DEPTH = 6;

/** Works out the stage from the viewport width, the bottom of the header and the logo lockup's box. */
export function layoutOf(vw: number, headerBottom: number, logo: Geometry['logo']): Geometry {
  const scale = Math.min(0.45, Math.max(0.32, (headerBottom - 14) / 106));
  let stop = logo.right + 26;
  const door = Math.min(stop + 64, vw - 60);
  stop = Math.min(stop, door - 64);
  return { scale, floor: headerBottom - 2, headerBottom, door, stop, logo, compact: vw < 520 };
}

/** What to draw at one instant. `face` is rewritten in place by every call. */
export interface Frame {
  /** The dummy is on stage (it appears in the doorway and is gone once it has gone back in). */
  visible: boolean;
  /** Feet position (CSS px) and heading (degrees, 0 = right, 90 = toward the camera, -45 = away to the right). */
  x: number;
  y: number;
  facing: number;
  /** How much of the dummy is still in the doorway (0 all in the open, 1 all inside it). */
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
  /** The door: how far it has risen into place (0..1), how far its leaf is swung open (0 shut .. 1 wide open) and how brightly its light glows. */
  door: { rise: number; open: number; glow: number };
  /** The speech bubble: whether it is up (0 none, 1 the introduction), characters typed on each of its two lines, opacity. */
  caption: { id: number; chars1: number; chars2: number; alpha: number };
  /** Progress (0..1) of the highlight around the logo, or -1 when it is not showing. */
  pulse: number;
  /** How far the ink wash behind the logo has bloomed (0 at rest, up to 1 while Bon's hand is on the logo). */
  bloom: number;
  /** How out of focus the logo is (0 sharp .. 1 softest): it softens as Bon sets off for it and snaps into focus the instant Bon touches it. */
  blur: number;
  /** The flash at that touch (1 at the instant, 0 after a fifth of a second), drawn over the logo as it snaps sharp. */
  flash: number;
}

export const LINE1 = "Hi, I'm Nhơn.", LINE2 = 'Welcome to lenhon.dev';
/** How long the first line takes to type (ms): fixed, so the second line starts at the same moment however long the name is. */
const LINE1_MS = 660;

export interface Script {
  duration: number;
  geometry: Geometry;
  /** Times (ms) the door throws light and dust (when it flings open, when the dummy crosses the threshold, when it slams). */
  bursts: readonly number[];
  frameAt(t: number, out: Frame): void;
}

export function newFrame(): Frame {
  return { visible: false, x: 0, y: 0, facing: 135, depth: 1, alpha: 0, dist: 0, gait: 0, wave: 0, waveMs: 0, point: 0, aimX: 0, aimY: 0, face: new Float64Array(10), door: { rise: 0, open: 0, glow: 1 }, caption: { id: 0, chars1: 0, chars2: 0, alpha: 0 }, pulse: -1, blur: 0, flash: 0, bloom: 0 };
}

/** A stretch of walking in a straight line on the ground. */
interface Leg { t0: number; t1: number; x0: number; y0: number; x1: number; y1: number; len: number; base: number }
const lerp = (a: number, b: number, u: number) => a + (b - a) * u;
/** Progress along a leg: constant speed with a short ease at both ends. */
const along = (p: number) => lerp(p, ease(p), 0.35);

export function buildScript(g: Geometry): Script {
  const s = g.scale, back = g.floor - FLOOR_DEPTH, slant = FLOOR_DEPTH / SQUASH; // slant: how far left or right it moves on screen while crossing the depth at 45 degrees
  const legs: Leg[] = [];
  let base = 0;
  const WALK = 62, CAREFUL = 44; // figure px per second: a walking pace, and the slower pace through the doorway
  const leg = (t0: number, x0: number, y0: number, x1: number, y1: number, speed: number): Leg => {
    const len = Math.hypot(x1 - x0, (y1 - y0) / SQUASH) / s; // ground distance, in figure px
    const l = { t0, t1: t0 + Math.max(400, len / speed * 1000), x0, y0, x1, y1, len, base };
    base += len; legs.push(l); return l;
  };
  const inside = g.door + 2, clear = g.door - 28, mouth = inside - slant;             // where it stands in the doorway, where it is clear of it, and where the slanted walk meets the floor
  // the beats
  const T_OPEN = 1100;
  const out1 = leg(T_OPEN, inside, back, mouth, g.floor, CAREFUL);                  // steps out of the dark, toward the front and to the left
  const out2 = leg(out1.t1, mouth, g.floor, clear, g.floor, WALK);                  // walks on, clear of the door
  const turnS = { t0: out2.t1, t1: out2.t1 + 350 };                                 // turns to the page
  const hello = { t0: turnS.t1, t1: turnS.t1 + 1750 };                              // waves
  const turnW = { t0: hello.t1, t1: hello.t1 + 350 };                               // turns to the logo
  const toLogo = leg(turnW.t1, clear, g.floor, g.stop, g.floor, WALK);              // walks to it
  const turnSW = { t0: toLogo.t1, t1: toLogo.t1 + 350 };                            // turns toward the page, the logo on its left
  const intro = { t0: turnSW.t1, t1: turnSW.t1 + 2600 };                            // points at it and introduces the site
  const turnE = { t0: intro.t1, t1: intro.t1 + 450 };                               // turns around
  const home = leg(turnE.t1, g.stop, g.floor, mouth, g.floor, WALK);                // walks back to the door
  const turnNE = { t0: home.t1, t1: home.t1 + 300 };                                // turns away from the page
  const in1 = leg(turnNE.t1, mouth, g.floor, inside, back, CAREFUL);                // walks into the dark, away and to the right
  const tEnd = in1.t1, duration = tEnd + 1000;
  const tReopen = home.t1 - 1300;                                                   // the door swings open again as it comes back
  const crossIn = out1.t0 + (out1.t1 - out1.t0) * 0.8, crossOut = in1.t0 + (in1.t1 - in1.t0) * 0.2;  // the moments it crosses the threshold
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
  const tTouch = intro.t0 + 750;                                                    // the instant Bon's hand reaches the logo: the gold frame starts and the logo snaps into focus

  function frameAt(t: number, out: Frame) {
    // where along the path
    let x = inside, y = back, dist = 0, gait = 0;
    for (const l of legs) {
      if (t < l.t0) break;
      const p = clamp01((t - l.t0) / (l.t1 - l.t0)), a = along(p);
      x = lerp(l.x0, l.x1, a); y = lerp(l.y0, l.y1, a); dist = l.base + l.len * a;
      gait = ease(clamp01((t - l.t0) / 220)) * ease(clamp01((l.t1 - t) / 260));
    }
    out.x = x; out.y = y; out.depth = clamp01((x - (g.door - 20)) / 14); out.dist = dist; out.gait = t >= tEnd ? 0 : gait;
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
    // door: rises into place, swings wide open for the dummy to come through, stands ajar while it is away, swings open again to take it back, then shuts and sinks
    let open = ease(clamp01((t - 500) / 600)), glow = 1;
    if (t > toLogo.t0) { const u = ease(clamp01((t - toLogo.t0) / 600)); open = lerp(1, 0.22, u); glow = lerp(1, 0.45, u); }
    if (t > tReopen) { const u = ease(clamp01((t - tReopen) / 700)); open = lerp(0.22, 1, u); glow = lerp(0.45, 1, u); }
    let rise = ease(clamp01(t / 600));
    if (t > tEnd) { open = lerp(1, 0, ease(clamp01((t - tEnd) / 500))); rise = 1 - ease(clamp01((t - tEnd - 250) / 450)); glow = 1 + 0.9 * (1 - clamp01((t - tEnd) / 300)); }
    for (const c of [crossIn, crossOut]) { const u = (t - c) / 240; glow += 0.9 * Math.exp(-u * u); } // the mouth flashes as it crosses
    out.door.rise = rise; out.door.open = open; out.door.glow = glow;
    // speech bubbles
    const cp = out.caption;
    cp.id = 0; cp.chars1 = 0; cp.chars2 = 0; cp.alpha = 0;
    // one bubble only: the introduction. Bon waves without a word first.
    const l1At = intro.t0 + 500, l1End = l1At + LINE1_MS, l2At = l1End + 150, introEnd = turnE.t1 + 200;
    if (t >= l1At && t < introEnd + 300) {
      cp.id = 1; cp.chars1 = Math.min(LINE1.length, Math.floor((t - l1At) / (LINE1_MS / LINE1.length))); cp.chars2 = t >= l2At ? Math.min(LINE2.length, Math.floor((t - l2At) / 45)) : 0;
      cp.alpha = clamp01((t - l1At) / 200) * clamp01((introEnd + 300 - t) / 300);
    }
    // the highlight around the logo while it is introduced
    const pt = t - (intro.t0 + 750);
    out.pulse = pt >= 0 && pt < 1300 ? pt / 1300 : -1;
    // the ink wash behind the logo blooms with the highlight and settles back to rest
    const bp = (t - (intro.t0 + 650)) / 1700;
    out.bloom = bp > 0 && bp < 1 ? Math.sin(Math.PI * bp) : 0;
    // the logo goes out of focus like a television losing its picture as Bon sets off for it, stays that way, and snaps sharp the instant its hand touches it,
    // with a flash (never before Bon is on stage, never after it has left)
    out.blur = t < tTouch ? ease(clamp01((t - turnW.t0) / 700)) : 0;
    out.flash = t >= tTouch && t < tTouch + 220 ? Math.pow(1 - (t - tTouch) / 220, 2) : 0;
  }
  return { duration, geometry: g, bursts, frameAt };
}
