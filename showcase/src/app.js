// Copyright (c) 2026 Le Nhon Studio — MIT
// One player and a shelf. A film is fetched when it is to play, one at a time; everywhere else stand still pictures. Without this script every effect
// still has its own page with the browser's own player.
import { GRADES, factsOf, sizeOf, waysOf } from './words.js';

const $ = id => document.getElementById(id), { films, light, clips } = JSON.parse($('clips').textContent);
const box = $('watch'), film = $('film'), still = $('still'), line = $('line'), tiles = [...document.querySelectorAll('.tiles a')];
const narrow = matchMedia('(max-width: 899px)'), calm = matchMedia('(prefers-reduced-motion: reduce)').matches, saver = navigator.connection?.saveData === true;
/** A phone, and anyone who saves data, gets the lighter film, where there is one. */
const filmOf = clip => light && (narrow.matches || saver) ? `${light}/${clip.id}.mp4` : `${films}/${clip.id}/${clip.id}.mp4`;
const say = text => { $('said').textContent = text; }, state = (name, on) => box.classList.toggle(name, on);
let now = null, loud = false, slow = false, wish = false, held = false, late = 0;

const offer = (clip, busy = '') => { $('get').textContent = busy || 'Download pack'; $('size').textContent = busy ? '' : sizeOf(clip); };

function choose(clip, { play = false, push = false } = {}) {
  const first = !now; now = clip; stop(); say('');
  for (const t of tiles) t.setAttribute('aria-current', String(t.dataset.id === clip.id));
  offer(clip);
  if (!first) {
    $('now').textContent = clip.en; $('vi').textContent = clip.vi; $('facts').textContent = factsOf(clip); $('ways').textContent = waysOf(clip);
    still.classList.add('off'); if (clip.small) still.srcset = `${clip.small} 960w, ${clip.large} 1440w`; still.src = clip.large; still.alt = clip.en;
    if (push) history.pushState(null, '', `/${clip.id}/`); document.title = `${clip.en} • VFX Store`;
  }
  if (play) start();
}
still.onload = () => { if (!box.classList.contains('playing')) still.classList.remove('off'); };

function stop() { wish = false; film.pause(); film.removeAttribute('src'); film.load(); line.disabled = true; at(0); state('playing', false); state('waiting', false); clearTimeout(late); }
/** A press lets the sound through. Where the browser still says no, the film plays without it. */
async function start() {
  const clip = now; wish = true; say(''); state('seen', true); if (!film.getAttribute('src')) { film.src = filmOf(clip); film.preload = 'auto'; }
  film.muted = !loud || slow; film.defaultPlaybackRate = film.playbackRate = slow ? 0.25 : 1; clearTimeout(late); late = setTimeout(() => state('waiting', wish && film.readyState < 3), 250);
  try { await film.play(); } catch (e) {
    if (clip !== now || e.name === 'AbortError') return;
    if (e.name === 'NotAllowedError' && !film.muted) { sound(false); return start(); }
    wish = false; state('waiting', false); if (e.name !== 'NotAllowedError') fail();
  }
}
function fail() { stop(); still.classList.remove('off'); say(navigator.onLine === false ? 'You are offline.' : 'This film did not load. Press play to try again.'); }
const toggle = () => { if (wish && !film.paused) { wish = false; film.pause(); } else start(); };
const label = on => $('play').setAttribute('aria-label', on ? 'Pause' : 'Play');

film.onplaying = () => { clearTimeout(late); state('waiting', false); state('playing', true); still.classList.add('off'); line.disabled = false; label(true); tick(); };
film.onpause = () => { state('playing', false); label(false); };
film.onwaiting = () => { if (wish) state('waiting', true); };
film.onerror = () => { if (film.getAttribute('src')) fail(); };
$('play').onclick = $('tap').onclick = toggle;

// The line under the film
function at(part) { line.value = String(Math.round(part * 1000)); line.style.setProperty('--at', `${part * 100}%`); }
let ticking = false;
function tick() { if (ticking) return; ticking = true; const step = () => { if (film.paused) { ticking = false; return; } if (!held && film.duration) at(film.currentTime / film.duration); requestAnimationFrame(step); }; step(); }
line.oninput = () => { if (!film.duration) return; if (!held) { held = true; film.pause(); } const part = line.value / 1000; at(part); film.currentTime = part * film.duration; still.classList.add('off'); };
line.onchange = () => { if (held) { held = false; if (wish) film.play().catch(() => {}); } };

function sound(on) { loud = on; $('sound').setAttribute('aria-pressed', String(on)); $('sound').lastElementChild.textContent = on ? 'Sound on' : 'Sound off'; film.muted = !loud || slow; }
$('sound').onclick = () => { sound(!loud); if (loud && slow) pace(false); if (loud && !wish) start(); };
/** Slow motion is a quarter of the speed, without the sound. */
function pace(on) { slow = on; $('slow').setAttribute('aria-pressed', String(on)); film.defaultPlaybackRate = film.playbackRate = on ? 0.25 : 1; film.muted = !loud || slow; }
$('slow').onclick = () => { pace(!slow); if (slow && !wish) start(); };

$('full').onclick = async () => {
  if (document.fullscreenElement) return document.exitFullscreen();
  if (box.requestFullscreen) return box.requestFullscreen().catch(() => {});
  if (!film.webkitEnterFullscreen) return; if (!wish) start(); // an iPhone shows a film alone, once it knows its size
  if (film.readyState >= 1) film.webkitEnterFullscreen(); else film.addEventListener('loadedmetadata', () => { try { film.webkitEnterFullscreen(); } catch { /* it plays in the page */ } }, { once: true });
};
document.addEventListener('visibilitychange', () => { if (document.hidden) film.pause(); else if (wish) film.play().catch(() => {}); });

// The shelf
for (const [id, text] of [['', 'All'], ...GRADES]) {
  const b = document.createElement('button'); b.type = 'button'; b.className = 'pill'; b.textContent = text; b.setAttribute('aria-pressed', String(!id));
  b.onclick = () => { for (const x of $('grades').children) x.setAttribute('aria-pressed', String(x === b)); tiles.forEach((t, i) => { t.parentElement.hidden = Boolean(id) && clips[i].grade !== id; }); };
  $('grades').append(b);
}
tiles.forEach((tile, i) => { tile.onclick = e => { if (e.metaKey || e.ctrlKey || e.shiftKey || e.button) return; e.preventDefault(); if (clips[i] === now && wish) return; choose(clips[i], { play: true, push: clips[i] !== now }); }; });

$('take').onclick = async e => {
  const b = e.currentTarget, clip = now; b.disabled = true; say('');
  try {
    const { bundle } = await import(new URL(b.dataset.code, document.baseURI).href), blob = await bundle(clip, films, t => offer(clip, t)), a = document.createElement('a'), url = URL.createObjectURL(blob);
    a.href = url; a.download = `${clip.id}.zip`; a.click(); setTimeout(() => URL.revokeObjectURL(url), 60_000); say(`${clip.en} is saved.`);
  } catch (x) { console.error(x); say('The download failed. Press the button to try again.'); }
  b.disabled = false; offer(now);
};

const fromPath = () => clips.find(c => c.id === location.pathname.split('/').filter(Boolean)[0]) ?? clips[0];
addEventListener('popstate', () => { if (fromPath() !== now) choose(fromPath()); });
choose(fromPath());
// On a large screen the first film runs by itself, without sound, once the page is there. A phone waits for a press, so a visit costs no film.
if (!narrow.matches && !calm && !saver) { const go = () => { if (!wish && !document.hidden) start(); }; if (document.readyState === 'complete') go(); else addEventListener('load', go, { once: true }); }
