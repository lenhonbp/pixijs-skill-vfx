// SPDX-License-Identifier: MIT
type Note = readonly [OscillatorType, number, number, number, number, number, number?];
// type, initial/final frequency, peak gain, attack seconds, decay seconds, offset
const sounds: Readonly<Record<string, readonly Note[]>> = {
  windup: [['sine', 142, 268, .055, .21, .38], ['triangle', 364, 571, .017, .24, .42]],
  'sword-launch-light': [['triangle', 970, 290, .040, .008, .10], ['sine', 320, 149, .036, .01, .11]],
  'sword-launch-mid': [['triangle', 830, 220, .053, .007, .11], ['sine', 245, 105, .055, .012, .14]],
  'sword-launch-heavy': [['triangle', 765, 180, .062, .006, .15], ['sine', 193, 81, .074, .013, .17]],
  'sword-tap': [['triangle', 1780, 760, .038, .004, .057], ['sine', 270, 145, .040, .004, .06]],
  'sword-strike': [['triangle', 1465, 685, .055, .004, .075], ['sine', 240, 104, .061, .004, .09]],
  'sword-heavy': [['triangle', 1300, 580, .075, .004, .085], ['sine', 194, 76, .083, .005, .13]],
  'sword-finisher': [
    ['triangle', 1360, 410, .135, .004, .14],
    ['sine', 178, 50, .195, .008, .23],
    ['triangle', 475, 158, .065, .013, .19, .012],
  ],
  'sword-ground-recoil': [['triangle', 92, 38, .122, .018, .35], ['sine', 61, 34, .068, .051, .39]],
};
/** Schedule a bounded cue, not a per-frame sound. Generic metadata cues are intentionally silent for this cast. */
export function playSwordSound(ctx: BaseAudioContext, id: string | undefined, time = ctx.currentTime, destination: AudioNode = ctx.destination) {
  const notes = id && Object.hasOwn(sounds, id) ? sounds[id] : undefined;
  if (!notes) return;
  for (const [type, from, to, gain, attack, decay, offset = 0] of notes) {
    const t = time + offset, stop = t + decay, o = ctx.createOscillator(), g = ctx.createGain();
    o.type = type; o.frequency.setValueAtTime(from, t); o.frequency.exponentialRampToValueAtTime(to, stop);
    g.gain.setValueAtTime(.0001, t); g.gain.linearRampToValueAtTime(gain, t + attack); g.gain.exponentialRampToValueAtTime(.0001, stop);
    o.connect(g).connect(destination); o.start(t); o.stop(stop + .008);
    o.onended = () => { o.disconnect(); g.disconnect(); };
  }
}
