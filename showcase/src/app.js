// Copyright (c) 2026 Le Nhon Studio — MIT
// The page is a shelf of films: it shows clips and names. Without this script the cards still open each film's own page.
const $ = id => document.getElementById(id), clips = JSON.parse($('clips').textContent), film = $('film'), cards = [...document.querySelectorAll('.card')];
const plain = s => s.toLowerCase().replace(/đ/g, 'd').normalize('NFD').replace(/\p{M}/gu, '');
const GRADES = [['', 'All'], ['light', 'Normal'], ['heavy', 'Heavy'], ['ultimate', 'Ultimate'], ['combo', 'Combo']], still = matchMedia('(prefers-reduced-motion: reduce)').matches;
let now = null, grade = '';
const fromPath = () => clips.find(c => c.id === location.pathname.split('/').filter(Boolean)[0]);

function show(clip, { play = false, push = false } = {}) {
  now = clip; film.poster = clip.poster; film.src = clip.film; film.setAttribute('aria-label', clip.en);
  $('now').textContent = clip.en; $('other').textContent = clip.vi; $('other').lang = 'vi'; $('grade').textContent = `${GRADES.find(g => g[0] === clip.grade)[1]} · ${clip.seconds.toFixed(1)} s`; $('said').textContent = '';
  for (const c of cards) c.setAttribute('aria-current', String(c.dataset.id === clip.id));
  if (push) { history.pushState(null, '', `/${clip.id}/`); document.title = `${clip.en} • VFX Store`; }
  if (play) start();
}
/** A press by the person lets the sound through; where the browser still says no, the film plays without it and the page says so. */
async function start() {
  try { film.muted = false; await film.play(); } catch (e) { if (e.name !== 'NotAllowedError') return; film.muted = true; $('said').textContent = 'Sound is off. Use the speaker button on the film.'; await film.play().catch(() => {}); }
}
$('play').onclick = () => { film.currentTime = 0; start(); };
$('loop').onclick = e => { film.loop = !film.loop; e.currentTarget.setAttribute('aria-pressed', String(film.loop)); };
$('link').onclick = async () => { const url = `${location.origin}/${now.id}/`; try { await navigator.clipboard.writeText(url); $('said').textContent = 'Link copied.'; } catch { $('said').textContent = url; } };

function sift() {
  const words = plain($('find').value).split(/\s+/).filter(Boolean); let n = 0;
  for (const c of cards) { const clip = clips.find(x => x.id === c.dataset.id), on = (!grade || clip.grade === grade) && words.every(w => plain(`${clip.en} ${clip.vi}`).includes(w)); c.parentElement.hidden = !on; n += on; }
  $('none').hidden = n > 0;
}
$('find').oninput = sift;
for (const [id, label] of GRADES.filter(([id]) => !id || clips.some(c => c.grade === id))) {
  const b = document.createElement('button'); b.type = 'button'; b.textContent = id ? label : `${label} ${clips.length}`; b.setAttribute('aria-pressed', String(!id));
  b.onclick = () => { grade = id; for (const x of $('chips').children) x.setAttribute('aria-pressed', String(x === b)); sift(); }; $('chips').append(b);
}
for (const card of cards) {
  const clip = clips.find(c => c.id === card.dataset.id);
  card.onclick = e => { if (e.metaKey || e.ctrlKey || e.shiftKey || e.button) return; e.preventDefault(); show(clip, { play: true, push: true }); $('film').scrollIntoView({ behavior: still ? 'auto' : 'smooth', block: 'nearest' }); };
  if (still || !matchMedia('(hover: hover)').matches) continue; // a phone loads one film at a time, the one asked for
  let peek = null;
  card.onpointerenter = () => { peek = Object.assign(document.createElement('video'), { src: clip.film, muted: true, loop: true, playsInline: true }); card.querySelector('span').append(peek); peek.play().catch(() => {}); };
  card.onpointerleave = () => { peek?.remove(); peek = null; };
}
addEventListener('popstate', () => show(fromPath() ?? clips[0]));
show(fromPath() ?? clips[0]);
