// Copyright (c) 2026 Le Nhon Studio — MIT
// The page is a shelf of films; where the build was told where the packs lie, the one that is shown can also be played by hand. Without this script
// the cards still open each film's own page.
const $ = id => document.getElementById(id), { clips, stage: hand } = JSON.parse($('clips').textContent), film = $('film'), cards = [...document.querySelectorAll('.card')];
const plain = s => s.toLowerCase().replace(/đ/g, 'd').normalize('NFD').replace(/\p{M}/gu, '');
const GRADES = [['', 'All'], ['light', 'Normal'], ['heavy', 'Heavy'], ['ultimate', 'Ultimate'], ['combo', 'Combo']], still = matchMedia('(prefers-reduced-motion: reduce)').matches;
let now = null, grade = '';
const fromPath = () => clips.find(c => c.id === location.pathname.split('/').filter(Boolean)[0]);

function show(clip, { play = false, push = false } = {}) {
  now = clip; film.poster = clip.poster; film.src = clip.film; film.setAttribute('aria-label', clip.en);
  $('now').textContent = clip.en; $('other').textContent = clip.vi; $('other').lang = 'vi'; $('grade').textContent = `${GRADES.find(g => g[0] === clip.grade)[1]} · ${clip.seconds.toFixed(1)} s`; $('said').textContent = '';
  for (const c of cards) c.setAttribute('aria-current', String(c.dataset.id === clip.id));
  chosen(clip); if (push) { history.pushState(null, '', `/${clip.id}/`); document.title = `${clip.en} • VFX Store`; }
  if (play) start();
}
/** A press by the person lets the sound through; where the browser still says no, the film plays without it and the page says so. */
async function start() {
  halt(); try { film.muted = false; await film.play(); } catch (e) { if (e.name !== 'NotAllowedError') return; film.muted = true; $('said').textContent = 'Sound is off. Use the speaker button on the film.'; await film.play().catch(() => {}); }
}

// The stage a visitor plays on. Its code and the first pack are fetched when he asks for them, not before.
let floor = null, opening = null, again = false, halt = () => {}, chosen = () => {};
if (hand) {
  const ARROWS = [[225, 'Up left'], [270, 'Up'], [315, 'Up right'], [180, 'Left'], null, [0, 'Right'], [135, 'Down left'], [90, 'Down'], [45, 'Down right']], NS = 'http://www.w3.org/2000/svg', tell = t => { $('told').textContent = t; }, on = id => $(id).getAttribute('aria-pressed') === 'true', mb = b => `${(b / 1e6).toFixed(1)} MB`; let turn = 0, code = null, ear = null;
  const wake = () => { try { ear ??= new (window.AudioContext ?? window.webkitAudioContext)(); ear.resume(); } catch { ear = null; } };
  const keys = ARROWS.map(a => {
    if (!a) return document.createElement('span'); const b = document.createElement('button'), svg = document.createElementNS(NS, 'svg'), g = document.createElementNS(NS, 'g'), path = document.createElementNS(NS, 'path'); b.type = 'button'; b.setAttribute('aria-label', a[1]); b.dataset.turn = a[0]; svg.setAttribute('viewBox', '0 0 24 24'); g.setAttribute('transform', `rotate(${a[0]} 12 12)`); path.setAttribute('d', 'M4 12h15M13 6l6 6-6 6'); g.append(path); svg.append(g); b.append(svg); b.onclick = () => strike(a[0]); return b;
  });
  $('pad').append(...keys); const marks = () => { for (const b of keys) if (b.dataset.turn) { b.setAttribute('aria-pressed', String(+b.dataset.turn === turn)); b.disabled = !(now.pack.travel > 0) && +b.dataset.turn !== 0; } };
  const module = () => (code ??= import(new URL(hand.script, document.baseURI).href).catch(e => { code = null; throw e; }));
  const open = () => (opening ??= module().then(m => m.createStage($('floor'), { art: hand.art, packs: hand.packs, tell, ear: () => ear })).then(async f => { floor = f; $('open').hidden = true; await f.show(now.pack, now.grade); return f; }).catch(e => { opening = null; throw e; }));
  const strike = async to => {
    film.pause(); wake(); turn = to; marks(); const clip = now; try { if (!floor) tell('Loading the stage…'); await open(); do { if (!(await floor.strike(turn, { slow: on('slow'), loud: on('loud') })) || now !== clip) return; } while (again); } catch (e) { tell(`This did not load. ${navigator.onLine === false ? 'You are offline.' : 'Try again.'}`); console.error(e); }
  };
  halt = () => floor?.stop();
  chosen = clip => { turn = 0; marks(); tell(''); $('take').textContent = `Download pack, ${mb(clip.pack.bytes)}`; if (floor) floor.show(clip.pack, clip.grade).catch(() => {}); };
  $('open').onclick = $('strike').onclick = () => strike(turn); const flip = (id, then) => { $(id).onclick = () => { $(id).setAttribute('aria-pressed', String(!on(id))); then?.(on(id)); }; }; flip('again', v => { again = v; if (v) strike(turn); }); flip('slow'); flip('loud');
  $('take').onclick = async e => {
    const b = e.currentTarget, clip = now, was = b.textContent; b.disabled = true; try {
      const blob = await (await module()).bundle(clip, { packs: hand.packs, terms: $('terms').textContent, tell: t => { b.textContent = t; } });
      if (globalThis.saveFile) await globalThis.saveFile(`${clip.id}.zip`, blob); else { const a = document.createElement('a'), url = URL.createObjectURL(blob); a.href = url; a.download = `${clip.id}.zip`; a.click(); setTimeout(() => URL.revokeObjectURL(url), 60_000); } tell('Saved.');
    } catch (x) { tell('The download failed. Try again.'); console.error(x); } b.disabled = false; b.textContent = now === clip ? was : `Download pack, ${mb(now.pack.bytes)}`;
  };
  document.addEventListener('visibilitychange', () => { if (document.hidden) halt(); });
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
