// The contract between the preview modal and whatever draws the asset (PixiJS runtime or 2D turntable).
export type Background = 'studio' | 'grid' | 'scorch';
export type Variant = 'desktop' | 'mobile';

/** The eight ground directions an effect can be cast along, as angles on the ground (0 right, 90 toward the camera, y down). */
export const AIMS: readonly { deg: number; name: string; compass: string }[] = [
  { deg: -135, name: 'up-left', compass: 'NW' }, { deg: -90, name: 'up', compass: 'N' }, { deg: -45, name: 'up-right', compass: 'NE' },
  { deg: 180, name: 'left', compass: 'W' }, { deg: 0, name: 'right', compass: 'E' },
  { deg: 135, name: 'down-left', compass: 'SW' }, { deg: 90, name: 'down', compass: 'S' }, { deg: 45, name: 'down-right', compass: 'SE' },
];
export const compassOf = (deg: number) => AIMS.find(a => a.deg === deg)?.compass ?? '';

/** The baked direction an aim plays (the runtime's packDirection on the stage gives the same answer): left casts mirror the right-hand bakes. */
export function bakeFor(bakes: readonly number[], aim: number): number {
  const a = aim * Math.PI / 180, ground = Math.atan2(Math.sin(a), Math.abs(Math.cos(a))) * 180 / Math.PI;
  let best = bakes[0];
  for (const b of bakes) if (Math.abs(b - ground) < Math.abs(best - ground)) best = b;
  return best;
}

/** File name, URL and size of one baked direction of a pack (0 is the base pack: `<id>.vfxb`, `<id>@45.vfxb` for the others). */
export function packFile(p: { id: string; dirs: Record<string, { desktop: number; mobile: number }>; packs: Record<Variant, { url: string; bytes: number }> }, variant: Variant, dir: number) {
  const base = p.packs[variant], mobile = variant === 'mobile' ? '.m' : '';
  if (dir === 0) return { name: `${p.id}${mobile}.vfxb`, url: base.url, bytes: base.bytes };
  const name = `${p.id}@${dir}${mobile}.vfxb`;
  return { name, url: base.url.slice(0, base.url.lastIndexOf('/') + 1) + name, bytes: p.dirs[String(dir)]?.[variant] ?? 0 };
}

/**
 * Colours shared by both engines so a background looks the same for effects and props.
 * The scorch stage is darker than the neutral scorch core (#2b231a, baker/ground-palette.mjs) so a scorch decal reads as a
 * separate mark on the stage instead of vanishing into it.
 */
export const BACKGROUNDS: Record<Background, { fill: number; css: string; line: number; mark: number }> = {
  studio: { fill: 0x0d1117, css: '#0d1117', line: 0x21262d, mark: 0x30363d },
  grid: { fill: 0x10141b, css: '#10141b', line: 0x2a313b, mark: 0x3d4652 },
  scorch: { fill: 0x17120d, css: '#17120d', line: 0x3a2f23, mark: 0x4a3c2c },
};

export interface Loaded {
  frames: number;
  /** Per-frame HUD strings, built once at load so a playing frame only swaps references and allocates nothing. */
  frameLabels: readonly string[];
  timeLabels: readonly string[];
  dimLabels: readonly string[];
  runtime: string;
  source: string;
  vramBytes: number;
  sheets: string;
  /** The cast direction as the HUD shows it, e.g. "SW · 45° bake, mirrored". */
  cast: string;
}

export interface Engine {
  load(variant: Variant): Promise<Loaded>;
  setPlaying(on: boolean): void;
  setSpeed(speed: number): void;
  seek(frame: number): void;
  setBackground(bg: Background): void;
  /** Aim along one of the eight ground directions (effects only): moves the stations; `load()` then brings in the matching bake. */
  setAim?(deg: number): void;
  /** Actor Dummy at the caster and target stations (effects only). */
  setDummy?(on: boolean): Promise<void>;
  /** GPU textures the renderer currently holds, for the HUD (effects only). */
  gpuTextures?(): number;
  /** Start drawing (modal visible). */
  start(): void;
  /** Stop the frame loop (modal hidden); the loaded asset stays ready. */
  stop(): void;
  /** Drop the loaded asset (GPU textures for effects). */
  release(): void;
  /** Called with the frame index whenever it changes. */
  onFrame: (frame: number) => void;
}

export const pad3 = (n: number) => (n < 10 ? '00' : n < 100 ? '0' : '') + n;
