// The numbers the site states, read at build time from the files that record them. None is typed into the copy, and the build fails
// when a record cannot be read.
//   VFX      showcase/clips.json and showcase/packs.json, the lists vfx.lenhon.dev is built from
//   Props    src/data/props-facts.json, refreshed from the live library by scripts/sync-props-facts.mjs before each build
import { readFileSync } from 'node:fs';
import props from './data/props-facts.json' with { type: 'json' };

export type Grade = 'light' | 'heavy' | 'ultimate' | 'combo';
export interface Clip { id: string; name: { en: string; vi: string }; grade: Grade; seconds: number }
interface Pack { id: string; ms: number; directions: number[] }
export interface Facts {
  clips: Clip[];
  vfx: { effects: number; shortest: number; longest: number; turned: number };
  props: { packs: number; items: number; checked: string };
}

const read = (path: string) => readFileSync(new URL(path, import.meta.url), 'utf8');

export function facts(): Facts {
  const clips = JSON.parse(read('../../showcase/clips.json')) as Clip[], packs = JSON.parse(read('../../showcase/packs.json')) as Pack[];
  if (!clips.length || clips.length !== packs.length || clips.some(c => !packs.some(p => p.id === c.id))) throw new Error('showcase: clips.json and packs.json list different effects');
  const seconds = clips.map(c => c.seconds);
  return {
    clips,
    vfx: { effects: clips.length, shortest: Math.min(...seconds), longest: Math.max(...seconds), turned: packs.filter(p => p.directions.length > 1).length },
    props: { packs: props.packs, items: props.items, checked: props.checked },
  };
}
