// Copyright (c) 2026 Le Nhon Studio — MIT
// The floor on which a visitor plays an effect himself, in eight directions. It is loaded when somebody asks for it. The effect is a pack of
// pictures played by the public runtime; what happens to the one who is hit (a step back, a tint, the floor a little darker) is drawn here.
import 'pixi.js/unsafe-eval';
import { Application, Container, Rectangle, Sprite, Texture } from 'pixi.js';
import { VfxPlayer } from '../../runtime/src/index.ts';
import { howTo, zip } from './zip.js';

const ZOOM = { light: 0.8, heavy: 0.76, ultimate: 0.66, combo: 0.56 }, DIM = { light: 0.95, heavy: 0.88, ultimate: 0.78, combo: 0.76 };
/** What stays on the one who was hit: the colour his clothes take, the light that lies on them, how long it lasts in ms. */
const TOUCH = { burn: { cloth: 0x9a6a58, light: 0xff6a1e, much: 0.5, ms: 1500 }, ice: { cloth: 0xa9d8f5, light: 0x2f86c8, much: 0.55, ms: 1700 }, poison: { cloth: 0x9fc886, light: 0x3f8f1e, much: 0.5, ms: 1900 } };
const STANCES = 14, STAND = 5, wrap = d => ((d + 180) % 360 + 360) % 360 - 180, unit = v => Math.min(1, Math.max(0, v)), ease = v => { v = unit(v); return v * v * (3 - 2 * v); };
const mix = (a, b, f) => { let c = 0; for (const s of [16, 8, 0]) c |= Math.round((a >> s & 255) + ((b >> s & 255) - (a >> s & 255)) * f) << s; return c; };
/** Facing left the runtime turns the picture of the right over, so only five of the eight are files. */
export const aimOf = (pack, turn) => { const a = wrap(Math.cos(turn * Math.PI / 180) >= -1e-6 ? turn : 180 - turn); return pack.directions.includes(a) ? a : 0; };
export const packUrl = (base, id, aim) => `${base}/${id}/${id}${aim ? `@${aim}` : ''}.vfxb`;

/**
 * `art`: address of every picture of the stage by name. `packs`: where the packs lie. `tell(text)` gets what the page should say. `ear()` gives the
 * page's AudioContext, or null; the page makes it in a press, because a phone keeps one silent that was made at any other time.
 */
export async function createStage(host, { art, packs, tell = () => {}, ear = () => null }) {
  const app = new Application(); await app.init({ width: 400, height: 300, resolution: Math.min(3, devicePixelRatio || 1) * Math.max(1, host.clientWidth / 400), background: 0x0d1012, antialias: false, preference: 'webgl' }); host.append(app.canvas);
  const picture = async name => { const i = new Image(); i.src = art[name]; await i.decode(); return Texture.from(i); }, kept = new Map(), get = name => { if (!kept.has(name)) kept.set(name, picture(name)); return kept.get(name); };
  const world = new Container(); world.sortableChildren = true; app.stage.addChild(world); const calm = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const floor = new Sprite(await get('floor')); floor.anchor.set(0.5); floor.scale.set(0.5); floor.zIndex = -100; const shadow = new Sprite(); shadow.anchor.set(48 / 184, 0.7); shadow.scale.set(0.5); shadow.zIndex = -99;
  const guard = new Container(); guard.zIndex = 5; const [near, next, light] = Array.from({ length: 3 }, () => { const s = new Sprite(); s.anchor.set(0.5, 118 / 144); s.scale.set(1 / 3); guard.addChild(s); return s; }); light.blendMode = 'add'; light.alpha = 0; world.addChild(floor, shadow, guard);
  const player = new VfxPlayer(app, { ...(calm ? {} : { shake: { target: world } }), maxResidentDirections: 2 });

  let pack = null, grade = 'light', turn = 0, sheet = null, now = null, run = 0, speed = 1, clock = -1, hitAt = -1, sound = null, sounding = null; const stand = { x: 0, y: 0 }, away = { x: 0, y: 0 };
  /** One of the painted stances, or between two of them: 0 on his knees, 5 upright, 13 bent back. */
  const pose = v => { const i = Math.min(STANCES - 2, Math.floor(v)), f = v - i; near.texture = sheet[i]; next.texture = sheet[i + 1]; next.alpha = Math.min(1, f * 2); near.alpha = Math.min(1, 2 - f * 2); light.texture = sheet[Math.round(v)]; };
  const place = async () => {
    const facing = ((Math.round((pack.travel ? turn + 180 : turn) / 45) % 8) + 8) % 8 * 45, [men, dark] = await Promise.all([get(`guard-${facing}`), get(`shadow-${facing}`)]), w = men.width / STANCES, a = turn * Math.PI / 180;
    men.cut ??= Array.from({ length: STANCES }, (_, i) => new Texture({ source: men.source, frame: new Rectangle(i * w, 0, w, men.height) })); sheet = men.cut; shadow.texture = dark;
    away.x = Math.cos(a); away.y = Math.sin(a) / 2; stand.x = away.x * pack.travel / 2; stand.y = away.y * pack.travel / 2; guard.position.copyFrom(stand); shadow.position.copyFrom(stand); floor.position.copyFrom(stand); world.scale.set(ZOOM[grade]); world.position.set(200, 200); pose(STAND);
  };
  const frame = () => {
    if (!sheet) return; if (clock >= 0) clock += app.ticker.deltaMS * speed; if (hitAt >= 0) hitAt += app.ticker.deltaMS * speed;
    const length = pack.ms, deep = clock < 0 ? 0 : ease(clock / Math.min(500, length * 0.25)) * (1 - ease((clock - length * 0.75) / (length * 0.25))); floor.tint = mix(0xffffff, 0x000000, (1 - DIM[grade]) * deep);
    // Struck: back at once, then slowly upright again. A heavy blow presses him down.
    const back = hitAt < 0 || !pack.travel ? 0 : hitAt < 60 ? hitAt / 60 : 1 - ease((hitAt - 160) / 420), heavy = grade === 'ultimate' || grade === 'combo'; pose(STAND + back * (heavy ? -STAND : STANCES - 1 - STAND)); guard.x = stand.x + away.x * 5 * back; guard.y = stand.y + away.y * 5 * back;
    const t = TOUCH[pack.touch], left = t && hitAt >= 0 ? unit(hitAt / 90) * (1 - ease((hitAt - t.ms * 0.45) / (t.ms * 0.55))) : 0, live = t === TOUCH.burn ? 0.8 + 0.2 * Math.sin(hitAt / 47) * Math.sin(hitAt / 31) : 1; near.tint = next.tint = t ? mix(0xffffff, t.cloth, left) : 0xffffff; 
    const glint = hitAt >= 0 && pack.travel && !t ? 0.3 * (1 - unit(hitAt / 130)) : 0; light.tint = t?.light ?? 0xffffff; light.alpha = t ? left * t.much * live : glint;
  };
  app.ticker.add(frame); player.on('cue', e => { if (e.type === 'hit') hitAt = 0; });
  const hush = () => { try { sounding?.stop(); } catch { /* it has ended */ } sounding = null; }, stop = () => { run++; now?.stop(); now = null; clock = hitAt = -1; hush(); };
  return {
    get turn() { return turn; }, stop,
    /** Whether that way is made: a ward has none, and an effect that looks the same from all sides has all. */
    has: d => !pack || pack.travel > 0 && (pack.fixed || pack.directions.includes(wrap(Math.cos(d * Math.PI / 180) >= -1e-6 ? d : 180 - d))),
    async show(next_, of) { stop(); if (pack && pack !== next_) player.unload(pack.id); pack = next_; grade = of; turn = 0; sound = null; await place(); },
    async hear() { const mine = pack, audio = ear(); if (!audio || sound) return; try { const r = await fetch(`${packs}/${mine.id}/${mine.id}.mp3`), b = await audio.decodeAudioData(await r.arrayBuffer()); if (pack === mine) sound = b; } catch { sound = null; } },
    /** Plays it once; resolves to true when it has run to its end, to false when something else took its place. */
    async strike(to = turn, { slow = false, loud = true } = {}) {
      stop(); const mine = run; turn = to; tell('Loading…'); await Promise.all([player.load(packUrl(packs, pack.id, aimOf(pack, turn))), loud && !slow ? this.hear() : null, place()]); if (mine !== run) return false; tell(''); speed = slow ? 0.25 : 1; clock = 0; hitAt = -1;
      const audio = ear(); if (loud && !slow && audio && sound) { sounding = audio.createBufferSource(); sounding.buffer = sound; sounding.connect(audio.destination); sounding.start(); }
      now = player.play(pack.id, pack.travel ? { from: { x: -stand.x, y: -stand.y }, to: { ...stand }, parent: world, zIndex: 5.5, target: guard, flash: false, speed, impulse: calm ? false : grade === 'light' ? 2 : grade === 'heavy' ? 3 : 4.5 } : { from: { x: 0, y: 0 }, parent: world, zIndex: 5.5, speed });
      return new Promise(ok => { const seen = () => { if (mine !== run) { app.ticker.remove(seen); ok(false); } else if (clock >= pack.ms + 250) { app.ticker.remove(seen); now = null; clock = -1; ok(true); } }; app.ticker.add(seen); });
    },
  };
}

/** The pack as one zip: its files under the names the runtime looks for, the sound, how to play it, the licence. */
export async function bundle(clip, { packs, terms, tell = () => {} }) {
  const { id, pack } = clip, list = [...pack.directions.map(d => [`${id}/${id}${d ? `@${d}` : ''}.vfxb`, packUrl(packs, id, d)]), [`${id}/${id}.mp3`, `${packs}/${id}/${id}.mp3`]], files = [], text = t => new TextEncoder().encode(t);
  for (const [name, url] of list) { tell(`Packing ${files.length + 1} of ${list.length}`); const r = await fetch(url); if (!r.ok) throw Error(`${name} did not load`); files.push([name, new Uint8Array(await r.arrayBuffer())]); }
  return zip([...files, [`${id}/README.txt`, text(howTo(clip))], [`${id}/LICENSE.txt`, text(terms)]]);
}
