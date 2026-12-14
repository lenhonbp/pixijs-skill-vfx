// Copyright (c) 2026 Le Nhon Studio <contact@lenhon.dev> — https://github.com/lenhonbp/pixijs-skill-vfx
// SPDX-License-Identifier: MIT
// Procedural frame kinds for bake-v23-atlas.mjs. Runs inside a headless browser page (Canvas 2D); each kind paints one
// straight-alpha frame centred in a w×h canvas. Kinds are generic building blocks; recipes pick kinds, sizes and seeds.
(() => {
  const TAU = Math.PI * 2;
  const rgb = hex => { const n = parseInt(hex.replace('#', ''), 16); return [(n >> 16) & 255, (n >> 8) & 255, n & 255]; };
  const rgba = (hex, a) => { const [r, g, b] = rgb(hex); return `rgba(${r},${g},${b},${a})`; };
  const mix = (h1, h2, t) => { const a = rgb(h1), b = rgb(h2); return '#' + a.map((v, i) => Math.round(v + (b[i] - v) * t).toString(16).padStart(2, '0')).join(''); };
  const mulberry = seed => () => { seed |= 0; seed = (seed + 0x6d2b79f5) | 0; let t = Math.imul(seed ^ (seed >>> 15), 1 | seed); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };

  function glow(ctx, color, blur, fn) { ctx.save(); ctx.shadowColor = color; ctx.shadowBlur = blur; fn(); ctx.restore(); }
  function ring(ctx, cx, cy, r, width, color, glowColor, blur) {
    glow(ctx, glowColor, blur, () => { ctx.strokeStyle = color; ctx.lineWidth = width; ctx.beginPath(); ctx.arc(cx, cy, r, 0, TAU); ctx.stroke(); });
  }
  // Polar polyline: pts in cell space (u along angle, v along radius) -> curved stroke.
  function polarPath(ctx, cx, cy, pts, a0, a1, r0, r1) {
    ctx.beginPath();
    for (let i = 0; i < pts.length; i++) {
      const [u0, v0] = pts[Math.max(0, i - 1)], [u1, v1] = pts[i];
      const steps = i === 0 ? 1 : 6;
      for (let s = i === 0 ? 0 : 1; s <= steps; s++) {
        const u = u0 + (u1 - u0) * (s / steps), v = v0 + (v1 - v0) * (s / steps);
        const a = a0 + (a1 - a0) * u, r = r0 + (r1 - r0) * v;
        const x = cx + Math.cos(a) * r, y = cy + Math.sin(a) * r;
        if (i === 0 && s === 0) ctx.moveTo(x, y); else ctx.lineTo(x, y);
      }
    }
  }
  const MEANDER = [[0.08, 0.1], [0.92, 0.1], [0.92, 0.9], [0.24, 0.9], [0.24, 0.32], [0.72, 0.32], [0.72, 0.7], [0.44, 0.7], [0.44, 0.5]];

  // Jagged radial crack tree shared by crater (dark) and crater-glow (emissive) so both align when stacked.
  function crackTree(seed, R, count) {
    const rnd = mulberry(seed);
    const out = [];
    for (let i = 0; i < count; i++) {
      let a = (i / count) * TAU + (rnd() - 0.5) * 0.35;
      let r = R * (0.16 + rnd() * 0.06);
      const end = R * (0.7 + rnd() * 0.28);
      const pts = [[Math.cos(a) * r, Math.sin(a) * r]];
      const branches = [];
      while (r < end) {
        r += R * (0.045 + rnd() * 0.05);
        a += (rnd() - 0.5) * 0.16;
        pts.push([Math.cos(a) * r, Math.sin(a) * r]);
        if (rnd() < 0.18 && r < end * 0.85) branches.push([r, a]);
      }
      out.push({ pts, w: 1 });
      for (const [br, ba] of branches) {
        let r2 = br, a2 = ba;
        const side = rnd() < 0.5 ? -1 : 1;
        const bp = [[Math.cos(a2) * r2, Math.sin(a2) * r2]];
        const n = 2 + Math.floor(rnd() * 4);
        for (let k = 0; k < n; k++) { r2 += R * (0.03 + rnd() * 0.04); a2 += side * (0.08 + rnd() * 0.12); bp.push([Math.cos(a2) * r2, Math.sin(a2) * r2]); }
        out.push({ pts: bp, w: 0.55 });
      }
    }
    return out;
  }

  const kinds = {
    // Xianxia thunder seal: leiwen meander band, eight trigrams (Zhen ☳ lit), central bolt rune.
    'thunder-seal'(ctx, w, h, p, rnd, pal) {
      const cx = w / 2, cy = h / 2, R = w * 0.47;
      const disc = ctx.createRadialGradient(cx, cy, 0, cx, cy, R);
      disc.addColorStop(0, rgba(pal.main, 0.16)); disc.addColorStop(0.55, rgba(pal.main, 0.08));
      disc.addColorStop(0.82, rgba(pal.main, 0.2)); disc.addColorStop(0.94, rgba(pal.main, 0.06)); disc.addColorStop(1, rgba(pal.main, 0));
      ctx.fillStyle = disc; ctx.beginPath(); ctx.arc(cx, cy, R, 0, TAU); ctx.fill();
      for (const [f, wd] of [[0.985, 3.2], [0.93, 1.6], [0.70, 2.4], [0.665, 1.2], [0.39, 2.4], [0.355, 1.2]]) ring(ctx, cx, cy, R * f, wd, pal.core, pal.main, 10);
      const cells = p.meanderCells ?? 20;
      glow(ctx, pal.main, 8, () => {
        ctx.strokeStyle = rgba(mix(pal.main, pal.core, 0.35), 0.95); ctx.lineWidth = 2.2; ctx.lineJoin = 'miter';
        for (let i = 0; i < cells; i++) {
          const a0 = (i / cells) * TAU + 0.012, a1 = ((i + 1) / cells) * TAU - 0.012;
          const pts = i % 2 ? MEANDER.map(([u, v]) => [1 - u, 1 - v]) : MEANDER;
          polarPath(ctx, cx, cy, pts, a0, a1, R * 0.715, R * 0.915); ctx.stroke();
        }
      });
      // Later-heaven trigram ring, bits bottom(inner)->top(outer); Zhen (thunder) is highlighted.
      const TRI = [['li', 0b101], ['kun', 0b000], ['dui', 0b011], ['qian', 0b111], ['kan', 0b010], ['gen', 0b100], ['zhen', 0b001], ['xun', 0b110]];
      TRI.forEach(([name, bits], i) => {
        const ac = -Math.PI / 2 + (i / 8) * TAU, span = 0.2, gap = 0.05;
        const hot = name === 'zhen';
        glow(ctx, hot ? pal.core : pal.main, hot ? 22 : 9, () => {
          ctx.strokeStyle = hot ? pal.core : rgba(pal.main, 0.95); ctx.lineWidth = R * 0.034; ctx.lineCap = 'butt';
          for (let k = 0; k < 3; k++) {
            const r = R * (0.455 + k * 0.07);
            const solid = (bits >> k) & 1;
            ctx.beginPath();
            if (solid) ctx.arc(cx, cy, r, ac - span, ac + span);
            else { ctx.arc(cx, cy, r, ac - span, ac - gap); ctx.moveTo(cx + Math.cos(ac + gap) * r, cy + Math.sin(ac + gap) * r); ctx.arc(cx, cy, r, ac + gap, ac + span); }
            ctx.stroke();
          }
        });
      });
      glow(ctx, pal.main, 6, () => {
        ctx.strokeStyle = rgba(pal.core, 0.85); ctx.lineWidth = 1.6;
        for (let i = 0; i < 48; i++) {
          const a = (i / 48) * TAU, r0 = R * (i % 4 ? 0.935 : 0.92), r1 = R * 0.975;
          ctx.beginPath(); ctx.moveTo(cx + Math.cos(a) * r0, cy + Math.sin(a) * r0); ctx.lineTo(cx + Math.cos(a) * r1, cy + Math.sin(a) * r1); ctx.stroke();
        }
      });
      // Four small square-spiral leiwen glyphs on diagonals of the inner disc.
      glow(ctx, pal.main, 6, () => {
        ctx.strokeStyle = rgba(pal.main, 0.9); ctx.lineWidth = 2;
        for (let i = 0; i < 4; i++) {
          const a = Math.PI / 4 + (i * Math.PI) / 2, gx = cx + Math.cos(a) * R * 0.25, gy = cy + Math.sin(a) * R * 0.25, s = R * 0.085;
          ctx.beginPath(); MEANDER.forEach(([u, v], k) => { const x = gx + (u - 0.5) * 2 * s, y = gy + (v - 0.5) * 2 * s; k ? ctx.lineTo(x, y) : ctx.moveTo(x, y); }); ctx.stroke();
        }
      });
      const B = [[-0.07, -0.3], [0.13, -0.3], [0.03, -0.06], [0.15, -0.06], [-0.1, 0.31], [-0.02, 0.03], [-0.14, 0.03]];
      glow(ctx, pal.main, 26, () => {
        ctx.fillStyle = pal.core; ctx.beginPath(); B.forEach(([x, y], k) => { const X = cx + x * R, Y = cy + y * R; k ? ctx.lineTo(X, Y) : ctx.moveTo(X, Y); }); ctx.closePath(); ctx.fill();
      });
    },

    // Heavy impact crater (normal blend): irregular scorched apron, lit raised rim, broken slabs, dark radial fractures.
    crater(ctx, w, h, p, rnd, pal) {
      const cx = w / 2, cy = h / 2, R = w * 0.48;
      const ph = [rnd() * TAU, rnd() * TAU, rnd() * TAU];
      const rad = a => R * (0.9 + 0.05 * Math.sin(5 * a + ph[0]) + 0.035 * Math.sin(9 * a + ph[1]) + 0.025 * Math.sin(17 * a + ph[2]));
      const blob = (scale) => { ctx.beginPath(); for (let i = 0; i <= 180; i++) { const a = (i / 180) * TAU, r = rad(a) * scale; i ? ctx.lineTo(cx + Math.cos(a) * r, cy + Math.sin(a) * r) : ctx.moveTo(cx + Math.cos(a) * r, cy + Math.sin(a) * r); } ctx.closePath(); };
      const scorch = pal.scorch ?? '#241e18', rim = mix(scorch, '#9a8a74', 0.55), deep = mix(scorch, '#000000', 0.7);
      const apron = ctx.createRadialGradient(cx, cy, 0, cx, cy, R);
      apron.addColorStop(0, rgba(deep, 0.97)); apron.addColorStop(0.42, rgba(deep, 0.95)); apron.addColorStop(0.56, rgba(scorch, 0.95));
      apron.addColorStop(0.64, rgba(rim, 0.96)); apron.addColorStop(0.72, rgba(scorch, 0.9)); apron.addColorStop(0.86, rgba(scorch, 0.55)); apron.addColorStop(1, rgba(scorch, 0));
      ctx.fillStyle = apron; blob(1); ctx.fill();
      // Directional rim lighting (top-left lit, bottom-right in shadow).
      ctx.save(); blob(0.76); ctx.clip();
      const lit = ctx.createLinearGradient(cx - R * 0.6, cy - R * 0.6, cx + R * 0.6, cy + R * 0.6);
      lit.addColorStop(0, rgba('#c9b89c', 0.42)); lit.addColorStop(0.5, rgba('#000000', 0)); lit.addColorStop(1, rgba('#000000', 0.5));
      ctx.fillStyle = lit; ctx.beginPath(); ctx.arc(cx, cy, R * 0.76, 0, TAU); ctx.arc(cx, cy, R * 0.55, 0, TAU, true); ctx.fill();
      ctx.restore();
      // Inner basin wall shading (opposite of rim: bottom-right inner wall catches light).
      const wall = ctx.createLinearGradient(cx - R * 0.5, cy - R * 0.5, cx + R * 0.5, cy + R * 0.5);
      wall.addColorStop(0, rgba('#000000', 0.55)); wall.addColorStop(1, rgba(rim, 0.25));
      ctx.fillStyle = wall; ctx.beginPath(); ctx.arc(cx, cy, R * 0.55, 0, TAU); ctx.fill();
      // Broken rim slabs.
      for (let i = 0; i < (p.slabs ?? 30); i++) {
        const a = rnd() * TAU, rr = R * (0.56 + rnd() * 0.24), s = R * (0.035 + rnd() * 0.05);
        const x = cx + Math.cos(a) * rr, y = cy + Math.sin(a) * rr, n = 4 + Math.floor(rnd() * 3), rot = rnd() * TAU;
        const poly = []; for (let k = 0; k < n; k++) { const t = rot + (k / n) * TAU, q = s * (0.6 + rnd() * 0.5); poly.push([x + Math.cos(t) * q, y + Math.sin(t) * q]); }
        const path = (dx, dy) => { ctx.beginPath(); poly.forEach(([px, py], k) => k ? ctx.lineTo(px + dx, py + dy) : ctx.moveTo(px + dx, py + dy)); ctx.closePath(); };
        ctx.fillStyle = rgba('#000000', 0.55); path(s * 0.25, s * 0.3); ctx.fill();
        const shade = 0.35 + 0.5 * Math.max(0, -Math.cos(a - Math.PI * 1.25));
        ctx.fillStyle = mix(scorch, '#a89880', shade * 0.8); path(0, 0); ctx.fill();
        ctx.strokeStyle = rgba('#d8c8ae', 0.35 * shade); ctx.lineWidth = 1.2; ctx.stroke();
      }
      // Dark fractures (aligned with crater-glow via shared seed).
      for (const c of crackTree(p.crackSeed ?? 7, R, p.cracks ?? 14)) {
        ctx.strokeStyle = rgba('#050403', 0.92); ctx.lineCap = 'round'; ctx.lineJoin = 'round';
        for (let k = 1; k < c.pts.length; k++) {
          const f = k / c.pts.length;
          ctx.lineWidth = Math.max(0.8, (5 - f * 4) * c.w);
          ctx.beginPath(); ctx.moveTo(cx + c.pts[k - 1][0], cy + c.pts[k - 1][1]); ctx.lineTo(cx + c.pts[k][0], cy + c.pts[k][1]); ctx.stroke();
        }
      }
      // Ejecta pebbles.
      for (let i = 0; i < 520; i++) {
        const a = rnd() * TAU, rr = R * (0.5 + Math.pow(rnd(), 0.6) * 0.45), s = 0.6 + rnd() * 2.2;
        ctx.fillStyle = rnd() < 0.5 ? rgba('#0a0807', 0.8) : rgba(rim, 0.7);
        ctx.beginPath(); ctx.arc(cx + Math.cos(a) * rr, cy + Math.sin(a) * rr, s, 0, TAU); ctx.fill();
      }
    },

    // Emissive layer for the crater (additive): plasma pool + glowing fracture tree.
    'crater-glow'(ctx, w, h, p, rnd, pal) {
      const cx = w / 2, cy = h / 2, R = w * 0.48;
      const pool = ctx.createRadialGradient(cx, cy, 0, cx, cy, R * 0.46);
      pool.addColorStop(0, rgba(pal.core, 1)); pool.addColorStop(0.18, rgba(pal.core, 0.85)); pool.addColorStop(0.4, rgba(pal.main, 0.55));
      pool.addColorStop(0.75, rgba(pal.main, 0.14)); pool.addColorStop(1, rgba(pal.main, 0));
      ctx.fillStyle = pool; ctx.beginPath(); ctx.arc(cx, cy, R * 0.46, 0, TAU); ctx.fill();
      const tree = crackTree(p.crackSeed ?? 7, R, p.cracks ?? 14);
      ctx.lineCap = 'round'; ctx.lineJoin = 'round';
      for (const pass of [{ c: pal.main, w: 7, a: 0.4, blur: 14 }, { c: pal.core, w: 2.2, a: 1, blur: 4 }]) {
        glow(ctx, pal.main, pass.blur, () => {
          for (const c of tree) for (let k = 1; k < c.pts.length; k++) {
            const f = k / c.pts.length;
            ctx.strokeStyle = rgba(pass.c, pass.a * (1 - f * 0.75));
            ctx.lineWidth = Math.max(0.8, pass.w * c.w * (1 - f * 0.55));
            ctx.beginPath(); ctx.moveTo(cx + c.pts[k - 1][0], cy + c.pts[k - 1][1]); ctx.lineTo(cx + c.pts[k][0], cy + c.pts[k][1]); ctx.stroke();
          }
        });
      }
    },

    // Broken shock ring: annulus with angular breakup.
    'shock-ring'(ctx, w, h, p, rnd, pal) {
      const cx = w / 2, cy = h / 2, R = w * 0.49, seg = 160;
      for (let i = 0; i < seg; i++) {
        const a0 = (i / seg) * TAU, a1 = ((i + 1.08) / seg) * TAU;
        const k = 0.45 + 0.55 * Math.abs(Math.sin(i * 0.37 + rnd() * 0.6)) * (0.7 + rnd() * 0.3);
        const g = ctx.createRadialGradient(cx, cy, R * 0.62, cx, cy, R);
        g.addColorStop(0, rgba(pal.main, 0)); g.addColorStop(0.55, rgba(pal.main, 0.22 * k)); g.addColorStop(0.84, rgba(pal.core, k));
        g.addColorStop(0.92, rgba(pal.main, 0.55 * k)); g.addColorStop(1, rgba(pal.main, 0));
        ctx.fillStyle = g; ctx.beginPath(); ctx.arc(cx, cy, R, a0, a1); ctx.arc(cx, cy, R * 0.62, a1, a0, true); ctx.closePath(); ctx.fill();
      }
    },

    // Thunder-drum aureole (vertical, behind target): flame rays, double ring, twelve thunder drums.
    'drum-aureole'(ctx, w, h, p, rnd, pal) {
      const cx = w / 2, cy = h / 2, R = w * 0.49, drums = p.drums ?? 12, rd = R * 0.56;
      for (let i = 0; i < 60; i++) {
        const a = (i / 60) * TAU + (rnd() - 0.5) * 0.03, len = R * (i % 2 ? 0.74 + rnd() * 0.1 : 0.86 + rnd() * 0.14), half = i % 2 ? 0.035 : 0.05;
        const g = ctx.createLinearGradient(cx + Math.cos(a) * R * 0.5, cy + Math.sin(a) * R * 0.5, cx + Math.cos(a) * len, cy + Math.sin(a) * len);
        g.addColorStop(0, rgba(pal.main, 0.75)); g.addColorStop(0.5, rgba(pal.main, 0.32)); g.addColorStop(1, rgba(pal.main, 0));
        ctx.fillStyle = g; ctx.beginPath();
        ctx.moveTo(cx + Math.cos(a - half) * R * 0.5, cy + Math.sin(a - half) * R * 0.5); ctx.lineTo(cx + Math.cos(a) * len, cy + Math.sin(a) * len);
        ctx.lineTo(cx + Math.cos(a + half) * R * 0.5, cy + Math.sin(a + half) * R * 0.5); ctx.closePath(); ctx.fill();
      }
      ring(ctx, cx, cy, rd, 4, pal.core, pal.main, 16); ring(ctx, cx, cy, R * 0.47, 1.6, rgba(pal.core, 0.8), pal.main, 8);
      const inner = ctx.createRadialGradient(cx, cy, 0, cx, cy, R * 0.47);
      inner.addColorStop(0, rgba(pal.main, 0)); inner.addColorStop(0.7, rgba(pal.main, 0.05)); inner.addColorStop(1, rgba(pal.main, 0.18));
      ctx.fillStyle = inner; ctx.beginPath(); ctx.arc(cx, cy, R * 0.47, 0, TAU); ctx.fill();
      for (let i = 0; i < drums; i++) {
        const a = (i / drums) * TAU - Math.PI / 2, x = cx + Math.cos(a) * rd, y = cy + Math.sin(a) * rd, r = R * 0.075;
        const body = ctx.createRadialGradient(x, y, 0, x, y, r);
        body.addColorStop(0, rgba(pal.core, 0.95)); body.addColorStop(0.45, rgba(pal.main, 0.8)); body.addColorStop(1, rgba(pal.dark, 0.9));
        ctx.fillStyle = body; ctx.beginPath(); ctx.arc(x, y, r, 0, TAU); ctx.fill();
        ring(ctx, x, y, r, 2.4, pal.core, pal.main, 12); ring(ctx, x, y, r * 0.62, 1.4, rgba(pal.core, 0.85), pal.main, 4);
        ctx.fillStyle = pal.core;
        for (let k = 0; k < 8; k++) { const t = (k / 8) * TAU; ctx.beginPath(); ctx.arc(x + Math.cos(t) * r * 0.82, y + Math.sin(t) * r * 0.82, 1.4, 0, TAU); ctx.fill(); }
        // Tomoe-like swirl on the drum head.
        ctx.strokeStyle = rgba(pal.core, 0.9); ctx.lineWidth = 1.6; ctx.beginPath();
        for (let k = 0; k <= 24; k++) { const t = (k / 24) * TAU * 1.2, q = r * 0.5 * (k / 24); k ? ctx.lineTo(x + Math.cos(t + a) * q, y + Math.sin(t + a) * q) : ctx.moveTo(x, y); }
        ctx.stroke();
      }
    },

    // Plasma column: hot core with drifting filaments, soft top fade (anchor bottom-centre at runtime).
    'plasma-column'(ctx, w, h, p, rnd, pal) {
      const g = ctx.createLinearGradient(0, 0, w, 0);
      g.addColorStop(0, rgba(pal.main, 0)); g.addColorStop(0.16, rgba(pal.main, 0.18)); g.addColorStop(0.36, rgba(pal.main, 0.62));
      g.addColorStop(0.46, rgba(pal.core, 0.95)); g.addColorStop(0.5, rgba(pal.core, 1)); g.addColorStop(0.54, rgba(pal.core, 0.95));
      g.addColorStop(0.64, rgba(pal.main, 0.62)); g.addColorStop(0.84, rgba(pal.main, 0.18)); g.addColorStop(1, rgba(pal.main, 0));
      ctx.fillStyle = g; ctx.fillRect(0, 0, w, h);
      glow(ctx, pal.main, 6, () => {
        for (let i = 0; i < 14; i++) {
          const x0 = w * (0.3 + rnd() * 0.4), amp = w * (0.03 + rnd() * 0.06), ph = rnd() * TAU, fr = 2 + rnd() * 4;
          ctx.strokeStyle = rgba(i % 3 ? pal.main : pal.core, 0.35 + rnd() * 0.4); ctx.lineWidth = 1 + rnd() * 1.8;
          ctx.beginPath(); for (let y = 0; y <= h; y += 6) { const x = x0 + Math.sin((y / h) * fr * TAU + ph) * amp; y ? ctx.lineTo(x, y) : ctx.moveTo(x, y); } ctx.stroke();
        }
      });
      ctx.globalCompositeOperation = 'destination-in';
      const v = ctx.createLinearGradient(0, 0, 0, h);
      v.addColorStop(0, 'rgba(0,0,0,0)'); v.addColorStop(0.22, 'rgba(0,0,0,0.85)'); v.addColorStop(0.5, 'rgba(0,0,0,1)'); v.addColorStop(1, 'rgba(0,0,0,1)');
      ctx.fillStyle = v; ctx.fillRect(0, 0, w, h);
      ctx.globalCompositeOperation = 'source-over';
    },

    // Plasma orb with faint starburst.
    'plasma-orb'(ctx, w, h, p, rnd, pal) {
      const cx = w / 2, cy = h / 2, R = w / 2;
      const g = ctx.createRadialGradient(cx, cy, 0, cx, cy, R);
      g.addColorStop(0, rgba(pal.core, 1)); g.addColorStop(0.08, rgba(pal.core, 0.95)); g.addColorStop(0.2, rgba(pal.main, 0.7));
      g.addColorStop(0.42, rgba(pal.main, 0.26)); g.addColorStop(0.7, rgba(pal.main, 0.07)); g.addColorStop(1, rgba(pal.main, 0));
      ctx.fillStyle = g; ctx.fillRect(0, 0, w, h);
      for (let i = 0; i < 8; i++) {
        const a = (i / 8) * TAU + rnd() * 0.2, len = R * (i % 2 ? 0.6 : 0.95), half = 0.05;
        const rg = ctx.createRadialGradient(cx, cy, 0, cx, cy, len);
        rg.addColorStop(0, rgba(pal.core, 0.55)); rg.addColorStop(1, rgba(pal.core, 0));
        ctx.fillStyle = rg; ctx.beginPath(); ctx.moveTo(cx + Math.cos(a - half) * 6, cy + Math.sin(a - half) * 6);
        ctx.lineTo(cx + Math.cos(a) * len, cy + Math.sin(a) * len); ctx.lineTo(cx + Math.cos(a + half) * 6, cy + Math.sin(a + half) * 6); ctx.closePath(); ctx.fill();
      }
    },

    // Tintable white profiles (runtime tint supplies palette colour).
    'flare-streak'(ctx, w, h) {
      const gx = ctx.createLinearGradient(0, 0, w, 0);
      gx.addColorStop(0, 'rgba(255,255,255,0)'); gx.addColorStop(0.35, 'rgba(255,255,255,0.35)'); gx.addColorStop(0.5, 'rgba(255,255,255,1)');
      gx.addColorStop(0.65, 'rgba(255,255,255,0.35)'); gx.addColorStop(1, 'rgba(255,255,255,0)');
      ctx.fillStyle = gx; ctx.fillRect(0, 0, w, h);
      ctx.globalCompositeOperation = 'destination-in';
      const gy = ctx.createLinearGradient(0, 0, 0, h);
      gy.addColorStop(0, 'rgba(0,0,0,0)'); gy.addColorStop(0.3, 'rgba(0,0,0,0.25)'); gy.addColorStop(0.5, 'rgba(0,0,0,1)'); gy.addColorStop(0.7, 'rgba(0,0,0,0.25)'); gy.addColorStop(1, 'rgba(0,0,0,0)');
      ctx.fillStyle = gy; ctx.fillRect(0, 0, w, h);
      ctx.globalCompositeOperation = 'source-over';
    },
    'beam-profile'(ctx, w, h, p) {
      const g = ctx.createLinearGradient(0, 0, 0, h);
      for (const [o, a] of p.stops ?? [[0, 0], [0.5, 1], [1, 0]]) g.addColorStop(o, `rgba(255,255,255,${a})`);
      ctx.fillStyle = g; ctx.fillRect(0, 0, w, h);
    },
    'star-spark'(ctx, w, h) {
      const cx = w / 2, cy = h / 2, R = w / 2;
      const g = ctx.createRadialGradient(cx, cy, 0, cx, cy, R * 0.45);
      g.addColorStop(0, 'rgba(255,255,255,1)'); g.addColorStop(0.3, 'rgba(255,255,255,0.6)'); g.addColorStop(1, 'rgba(255,255,255,0)');
      ctx.fillStyle = g; ctx.fillRect(0, 0, w, h);
      for (const a of [0, Math.PI / 2]) {
        ctx.save(); ctx.translate(cx, cy); ctx.rotate(a); ctx.scale(1, 0.09);
        const s = ctx.createRadialGradient(0, 0, 0, 0, 0, R);
        s.addColorStop(0, 'rgba(255,255,255,1)'); s.addColorStop(0.5, 'rgba(255,255,255,0.35)'); s.addColorStop(1, 'rgba(255,255,255,0)');
        ctx.fillStyle = s; ctx.beginPath(); ctx.arc(0, 0, R, 0, TAU); ctx.fill(); ctx.restore();
      }
    },

    // Storm vortex seen from the iso camera (normal blend): spiral of soft puffs around a dark eye.
    'storm-vortex'(ctx, w, h, p, rnd, pal) {
      const cx = w / 2, cy = h / 2, n = p.puffs ?? 150;
      const body = mix(pal.dark, '#05070d', 0.35), top = mix(pal.dark, pal.main, 0.28);
      for (let pass = 0; pass < 2; pass++) {
        const r2 = mulberry(p.seed ?? 3);
        for (let i = 0; i < n; i++) {
          const t = i / n, a = t * TAU * 1.75 + r2() * 0.5, rr = 0.12 + 0.36 * t + (r2() - 0.5) * 0.05;
          const x = cx + Math.cos(a) * rr * w, y = cy + Math.sin(a) * rr * h * 1.8 * 0.5, s = w * (0.05 + 0.06 * (1 - t * 0.6)) * (0.7 + r2() * 0.6);
          const ox = pass ? -s * 0.25 : 0, oy = pass ? -s * 0.3 : 0, ss = pass ? s * 0.55 : s;
          const g = ctx.createRadialGradient(x + ox, y + oy, 0, x + ox, y + oy, ss);
          const c = pass ? top : body, a0 = pass ? 0.22 : 0.55 * (1 - t * 0.35);
          g.addColorStop(0, rgba(c, a0)); g.addColorStop(0.6, rgba(c, a0 * 0.55)); g.addColorStop(1, rgba(c, 0));
          ctx.fillStyle = g; ctx.beginPath(); ctx.arc(x + ox, y + oy, ss, 0, TAU); ctx.fill();
        }
      }
      ctx.globalCompositeOperation = 'destination-in';
      ctx.save(); ctx.translate(cx, cy); ctx.scale(1, h / w);
      const fade = ctx.createRadialGradient(0, 0, 0, 0, 0, w / 2);
      fade.addColorStop(0, 'rgba(0,0,0,1)'); fade.addColorStop(0.72, 'rgba(0,0,0,1)'); fade.addColorStop(1, 'rgba(0,0,0,0)');
      ctx.fillStyle = fade; ctx.fillRect(-w / 2, -w / 2, w, w); ctx.restore();
      ctx.globalCompositeOperation = 'source-over';
    },
    // Lightning-lit underside of the vortex (additive), same puff layout seed.
    'storm-glow'(ctx, w, h, p, rnd, pal) {
      const cx = w / 2, cy = h / 2, n = p.puffs ?? 150, r2 = mulberry(p.seed ?? 3);
      for (let i = 0; i < n; i++) {
        const t = i / n, a = t * TAU * 1.75 + r2() * 0.5, rr = 0.12 + 0.36 * t + (r2() - 0.5) * 0.05;
        const x = cx + Math.cos(a) * rr * w, y = cy + Math.sin(a) * rr * h * 0.9, s = w * (0.05 + 0.06 * (1 - t * 0.6)) * (0.7 + r2() * 0.6);
        r2();
        if (i % 3) continue;
        const g = ctx.createRadialGradient(x, y + s * 0.3, 0, x, y + s * 0.3, s * 0.7);
        g.addColorStop(0, rgba(pal.main, 0.4 * (1 - t * 0.5))); g.addColorStop(1, rgba(pal.main, 0));
        ctx.fillStyle = g; ctx.beginPath(); ctx.arc(x, y + s * 0.3, s * 0.7, 0, TAU); ctx.fill();
      }
      ctx.save(); ctx.translate(cx, cy); ctx.scale(1, h / w);
      const eye = ctx.createRadialGradient(0, 0, 0, 0, 0, w * 0.2);
      eye.addColorStop(0, rgba(pal.core, 0.95)); eye.addColorStop(0.35, rgba(pal.main, 0.55)); eye.addColorStop(1, rgba(pal.main, 0));
      ctx.fillStyle = eye; ctx.beginPath(); ctx.arc(0, 0, w * 0.2, 0, TAU); ctx.fill(); ctx.restore();
    },

    // Faceted rock chunk with optional emissive scar (debris micro-atlas tile).
    'rock-chunk'(ctx, w, h, p, rnd, pal) {
      const cx = w / 2, cy = h / 2, R = Math.min(w, h) * 0.4, n = 6 + Math.floor(rnd() * 4);
      const pts = []; for (let k = 0; k < n; k++) { const a = (k / n) * TAU + (rnd() - 0.5) * 0.5, r = R * (0.62 + rnd() * 0.38); pts.push([cx + Math.cos(a) * r, cy + Math.sin(a) * r * (0.75 + rnd() * 0.25)]); }
      const ax = cx - R * 0.18, ay = cy - R * 0.22, lx = -0.6, ly = -0.8;
      const scorch = pal.scorch ?? '#241e18';
      for (let k = 0; k < n; k++) {
        const [x0, y0] = pts[k], [x1, y1] = pts[(k + 1) % n];
        const mx = (x0 + x1) / 2 - cx, my = (y0 + y1) / 2 - cy, ml = Math.hypot(mx, my) || 1;
        const lit = Math.max(0, (mx / ml) * lx + (my / ml) * ly);
        ctx.fillStyle = mix(mix(scorch, '#000000', 0.3), '#a69580', 0.15 + lit * 0.7);
        ctx.beginPath(); ctx.moveTo(ax, ay); ctx.lineTo(x0, y0); ctx.lineTo(x1, y1); ctx.closePath(); ctx.fill();
        ctx.strokeStyle = 'rgba(0,0,0,0.25)'; ctx.lineWidth = 0.8; ctx.stroke();
      }
      ctx.strokeStyle = '#0b0908'; ctx.lineWidth = 1.6; ctx.beginPath(); pts.forEach(([x, y], k) => k ? ctx.lineTo(x, y) : ctx.moveTo(x, y)); ctx.closePath(); ctx.stroke();
      if (p.emissive) {
        glow(ctx, pal.main, 5, () => {
          ctx.strokeStyle = pal.core; ctx.lineWidth = 1.3; ctx.beginPath();
          let x = cx - R * 0.55, y = cy + (rnd() - 0.5) * R * 0.5; ctx.moveTo(x, y);
          for (let k = 0; k < 4; k++) { x += R * 0.28; y += (rnd() - 0.5) * R * 0.45; ctx.lineTo(x, y); }
          ctx.stroke();
        });
      }
    },

    // --- Frost / Sword-Array / Crystalline frame kinds (anti-monotony: distinct silhouette, facet & rim language) ---

    // Hexagonal Xianxia frost sword-array seal: cyan/silver rings, cold-gold sword-compass filigree, 6-fold ice star.
    'frost-array-seal'(ctx, w, h, p, rnd, pal) {
      const cx = w / 2, cy = h / 2, R = w * 0.47;
      const gold = pal.accent ?? '#e8d8a8';
      const silver = pal.scorch ?? '#c9e6f2';
      const disc = ctx.createRadialGradient(cx, cy, 0, cx, cy, R);
      disc.addColorStop(0, rgba(pal.core, 0.22));
      disc.addColorStop(0.45, rgba(pal.main, 0.14));
      disc.addColorStop(0.78, rgba(pal.main, 0.22));
      disc.addColorStop(0.93, rgba(gold, 0.12));
      disc.addColorStop(1, rgba(pal.main, 0));
      ctx.fillStyle = disc; ctx.beginPath(); ctx.arc(cx, cy, R, 0, TAU); ctx.fill();

      // Concentric beveled rings (ice silver + cold gold accent ring)
      for (const [f, wd, col] of [
        [0.98, 2.8, pal.core], [0.92, 1.8, gold], [0.76, 2.2, pal.main],
        [0.72, 1.2, silver], [0.46, 2.0, pal.core], [0.42, 1.4, gold],
      ]) ring(ctx, cx, cy, R * f, wd, col, pal.main, 10);

      // Interlocking rotated hexagons (sword-array geometric lattice)
      const poly = (sides, rad, rot, col, wd, blur) => {
        glow(ctx, pal.main, blur, () => {
          ctx.strokeStyle = col; ctx.lineWidth = wd; ctx.beginPath();
          for (let i = 0; i <= sides; i++) {
            const a = rot + (i / sides) * TAU;
            const x = cx + Math.cos(a) * rad, y = cy + Math.sin(a) * rad;
            i ? ctx.lineTo(x, y) : ctx.moveTo(x, y);
          }
          ctx.stroke();
        });
      };
      poly(6, R * 0.91, 0, rgba(pal.core, 0.9), 2.2, 10);
      poly(6, R * 0.91, Math.PI / 6, rgba(gold, 0.85), 1.8, 8);
      poly(12, R * 0.74, 0, rgba(silver, 0.75), 1.4, 6);

      // 12 radial sword-point compass medallions around the outer ring
      const points = p.points ?? 12;
      for (let i = 0; i < points; i++) {
        const a = (i / points) * TAU;
        const hot = i % 2 === 0;
        const r0 = R * 0.76, r1 = R * (hot ? 0.97 : 0.91);
        const rm = (r0 + r1) * 0.5, hw = hot ? 0.045 : 0.028;
        glow(ctx, hot ? pal.core : gold, hot ? 12 : 7, () => {
          ctx.fillStyle = hot ? pal.core : gold;
          ctx.beginPath();
          ctx.moveTo(cx + Math.cos(a) * r1, cy + Math.sin(a) * r1);
          ctx.lineTo(cx + Math.cos(a + hw) * rm, cy + Math.sin(a + hw) * rm);
          ctx.lineTo(cx + Math.cos(a) * r0, cy + Math.sin(a) * r0);
          ctx.lineTo(cx + Math.cos(a - hw) * rm, cy + Math.sin(a - hw) * rm);
          ctx.closePath();
          ctx.fill();
        });
      }

      // 6-fold crystalline snowflake star in the center
      glow(ctx, pal.main, 16, () => {
        ctx.strokeStyle = pal.core; ctx.lineWidth = 2.8; ctx.lineCap = 'round';
        for (let i = 0; i < 6; i++) {
          const a = (i / 6) * TAU - Math.PI / 2;
          const ex = cx + Math.cos(a) * R * 0.42, ey = cy + Math.sin(a) * R * 0.42;
          ctx.beginPath(); ctx.moveTo(cx, cy); ctx.lineTo(ex, ey); ctx.stroke();
          for (const frac of [0.22, 0.33]) {
            const bx = cx + Math.cos(a) * R * frac, by = cy + Math.sin(a) * R * frac;
            const bLen = R * (frac < 0.28 ? 0.11 : 0.075);
            for (const side of [-1, 1]) {
              const ba = a + side * 0.62;
              ctx.beginPath(); ctx.moveTo(bx, by); ctx.lineTo(bx + Math.cos(ba) * bLen, by + Math.sin(ba) * bLen); ctx.stroke();
            }
          }
        }
      });
      // Center cold-gold diamond core
      glow(ctx, pal.core, 18, () => {
        ctx.fillStyle = pal.core;
        ctx.beginPath();
        for (let i = 0; i < 6; i++) {
          const a = (i / 6) * TAU;
          const r = R * (i % 2 ? 0.08 : 0.14);
          const x = cx + Math.cos(a) * r, y = cy + Math.sin(a) * r;
          i ? ctx.lineTo(x, y) : ctx.moveTo(x, y);
        }
        ctx.closePath(); ctx.fill();
      });
    },

    // Translucent hoarfrost & fractured glacier crust (normal blend, distinct from dark scorch crater).
    'ground-freeze'(ctx, w, h, p, rnd, pal) {
      const cx = w / 2, cy = h / 2, R = w * 0.47;
      const silver = pal.scorch ?? '#c9e6f2';
      // Jagged crystalline frost perimeter
      const rimPts = [];
      const sides = 24;
      for (let i = 0; i < sides; i++) {
        const a = (i / sides) * TAU;
        const r = R * (0.76 + (i % 2 ? 0.21 : 0.04) * (0.7 + rnd() * 0.45));
        rimPts.push([cx + Math.cos(a) * r, cy + Math.sin(a) * r]);
      }
      const g = ctx.createRadialGradient(cx, cy, R * 0.06, cx, cy, R);
      g.addColorStop(0, rgba(pal.core, 0.78));
      g.addColorStop(0.32, rgba(silver, 0.72));
      g.addColorStop(0.68, rgba(pal.main, 0.48));
      g.addColorStop(0.92, rgba(pal.dark, 0.34));
      g.addColorStop(1, rgba(pal.dark, 0));
      ctx.fillStyle = g;
      ctx.beginPath();
      rimPts.forEach(([x, y], i) => i ? ctx.lineTo(x, y) : ctx.moveTo(x, y));
      ctx.closePath(); ctx.fill();

      // Faceted ice plates radiating from center
      const plates = p.plates ?? 20;
      for (let i = 0; i < plates; i++) {
        const a = (i / plates) * TAU + (rnd() - 0.5) * 0.2;
        const r0 = R * (0.12 + rnd() * 0.25);
        const r1 = r0 + R * (0.22 + rnd() * 0.32);
        const da = 0.12 + rnd() * 0.14;
        const lit = 0.25 + rnd() * 0.65;
        ctx.fillStyle = rgba(mix(pal.dark, pal.core, lit), 0.42 + lit * 0.32);
        ctx.beginPath();
        ctx.moveTo(cx + Math.cos(a - da * 0.5) * r0, cy + Math.sin(a - da * 0.5) * r0);
        ctx.lineTo(cx + Math.cos(a - da) * r1, cy + Math.sin(a - da) * r1);
        ctx.lineTo(cx + Math.cos(a + da * 0.7) * (r1 * 0.92), cy + Math.sin(a + da * 0.7) * (r1 * 0.92));
        ctx.lineTo(cx + Math.cos(a + da * 0.4) * r0, cy + Math.sin(a + da * 0.4) * r0);
        ctx.closePath(); ctx.fill();
        ctx.strokeStyle = rgba(pal.core, 0.55); ctx.lineWidth = 1.1; ctx.stroke();
      }

      // Sharp crystalline fracture lines (aligned with ground-freeze-glow via fractureSeed)
      const tree = crackTree(p.fractureSeed ?? 31, R, p.cracks ?? 16);
      ctx.lineCap = 'round';
      for (const c of tree) {
        ctx.strokeStyle = rgba(pal.dark, 0.78);
        ctx.lineWidth = 2.8 * c.w;
        ctx.beginPath();
        c.pts.forEach(([x, y], k) => k ? ctx.lineTo(cx + x, cy + y) : ctx.moveTo(cx + x, cy + y));
        ctx.stroke();
      }
    },

    // Emissive cyan/white-cyan crystalline fracture veins & cold-gold refraction glints.
    'ground-freeze-glow'(ctx, w, h, p, rnd, pal) {
      const cx = w / 2, cy = h / 2, R = w * 0.47;
      const gold = pal.accent ?? '#e8d8a8';
      const tree = crackTree(p.fractureSeed ?? 31, R, p.cracks ?? 16);
      ctx.lineCap = 'round';
      for (const [col, wd, blur] of [[rgba(pal.main, 0.85), 6.5, 16], [rgba(pal.core, 1), 2.4, 8]]) {
        glow(ctx, pal.main, blur, () => {
          ctx.strokeStyle = col;
          for (const c of tree) {
            ctx.lineWidth = wd * c.w;
            ctx.beginPath();
            c.pts.forEach(([x, y], k) => k ? ctx.lineTo(cx + x, cy + y) : ctx.moveTo(cx + x, cy + y));
            ctx.stroke();
          }
        });
      }
      // Cold-gold crystalline refraction glints along inner ring
      glow(ctx, gold, 12, () => {
        ctx.fillStyle = gold;
        for (let i = 0; i < 8; i++) {
          const a = (i / 8) * TAU + 0.25;
          const r = R * (0.24 + (i % 2) * 0.18);
          const x = cx + Math.cos(a) * r, y = cy + Math.sin(a) * r;
          ctx.beginPath(); ctx.arc(x, y, 3.2, 0, TAU); ctx.fill();
        }
      });
    },

    // Xianxia spirit-ice flying sword pointing along +X: faceted cyan/silver blade, cold-gold guard/pommel, luminous core.
    'frost-sword'(ctx, w, h, p, rnd, pal) {
      const cy = h / 2;
      const gold = pal.accent ?? '#e8d8a8';
      const silver = pal.scorch ?? '#c9e6f2';
      const tipX = w * 0.96, guardX = w * 0.26, hiltX = w * 0.08;
      const bladeHalfH = h * 0.21;

      // Outer icy aura along the blade
      glow(ctx, pal.main, 12, () => {
        const bg = ctx.createLinearGradient(guardX, cy, tipX, cy);
        bg.addColorStop(0, rgba(pal.main, 0.92));
        bg.addColorStop(0.55, rgba(silver, 0.96));
        bg.addColorStop(1, rgba(pal.core, 1));
        ctx.fillStyle = bg;
        ctx.beginPath();
        ctx.moveTo(guardX, cy - bladeHalfH);
        ctx.lineTo(w * 0.78, cy - bladeHalfH * 0.72);
        ctx.lineTo(tipX, cy);
        ctx.lineTo(w * 0.78, cy + bladeHalfH * 0.72);
        ctx.lineTo(guardX, cy + bladeHalfH);
        ctx.closePath(); ctx.fill();
      });

      // Lower shadow facet for crisp metallic-ice bevel
      ctx.fillStyle = rgba(pal.dark, 0.42);
      ctx.beginPath();
      ctx.moveTo(guardX, cy);
      ctx.lineTo(tipX, cy);
      ctx.lineTo(w * 0.78, cy + bladeHalfH * 0.72);
      ctx.lineTo(guardX, cy + bladeHalfH);
      ctx.closePath(); ctx.fill();

      // Razor-bright glacial white spine/fuller
      glow(ctx, pal.core, 6, () => {
        ctx.strokeStyle = pal.core; ctx.lineWidth = Math.max(2, h * 0.075); ctx.lineCap = 'round';
        ctx.beginPath(); ctx.moveTo(guardX + 4, cy); ctx.lineTo(tipX - 3, cy); ctx.stroke();
      });

      // Ornate cold-gold crossguard + grip + pommel
      glow(ctx, gold, 6, () => {
        ctx.fillStyle = gold;
        ctx.beginPath();
        ctx.moveTo(guardX + 4, cy);
        ctx.lineTo(guardX - 4, cy - h * 0.4);
        ctx.lineTo(guardX - 9, cy - h * 0.3);
        ctx.lineTo(guardX - 3, cy);
        ctx.lineTo(guardX - 9, cy + h * 0.3);
        ctx.lineTo(guardX - 4, cy + h * 0.4);
        ctx.closePath(); ctx.fill();

        ctx.fillStyle = mix(gold, pal.dark, 0.35);
        ctx.fillRect(hiltX, cy - h * 0.08, guardX - hiltX - 2, h * 0.16);
        ctx.fillStyle = gold;
        ctx.beginPath(); ctx.arc(hiltX, cy, h * 0.13, 0, TAU); ctx.fill();
      });
    },

    // Faceted hexagonal glacial crystal spire (anchored at bottom center).
    'ice-spire'(ctx, w, h, p, rnd, pal) {
      const cx = w / 2, baseY = h * 0.96, tipY = h * 0.04;
      const gold = pal.accent ?? '#e8d8a8';
      const silver = pal.scorch ?? '#c9e6f2';
      const hw = w * 0.34;
      const midY = h * 0.34;

      // Left lit facet
      glow(ctx, pal.main, 14, () => {
        const lg = ctx.createLinearGradient(cx - hw, midY, cx, tipY);
        lg.addColorStop(0, rgba(pal.main, 0.88));
        lg.addColorStop(0.55, rgba(silver, 0.95));
        lg.addColorStop(1, rgba(pal.core, 1));
        ctx.fillStyle = lg;
        ctx.beginPath();
        ctx.moveTo(cx, tipY);
        ctx.lineTo(cx - hw * 0.82, midY);
        ctx.lineTo(cx - hw, baseY);
        ctx.lineTo(cx, baseY - h * 0.04);
        ctx.closePath(); ctx.fill();
      });

      // Right deep arctic facet
      const rg = ctx.createLinearGradient(cx, tipY, cx + hw, baseY);
      rg.addColorStop(0, rgba(pal.core, 0.92));
      rg.addColorStop(0.4, rgba(pal.main, 0.78));
      rg.addColorStop(1, rgba(pal.dark, 0.88));
      ctx.fillStyle = rg;
      ctx.beginPath();
      ctx.moveTo(cx, tipY);
      ctx.lineTo(cx + hw * 0.82, midY);
      ctx.lineTo(cx + hw, baseY);
      ctx.lineTo(cx, baseY - h * 0.04);
      ctx.closePath(); ctx.fill();

      // Secondary side crystal shard
      ctx.fillStyle = rgba(silver, 0.72);
      ctx.beginPath();
      ctx.moveTo(cx + hw * 0.52, h * 0.44);
      ctx.lineTo(cx + hw * 1.12, h * 0.64);
      ctx.lineTo(cx + hw * 0.78, baseY);
      ctx.lineTo(cx + hw * 0.25, baseY);
      ctx.closePath(); ctx.fill();

      // Specular center ridge + cold-gold refraction streak
      glow(ctx, pal.core, 10, () => {
        ctx.strokeStyle = pal.core; ctx.lineWidth = 3.2; ctx.lineCap = 'round';
        ctx.beginPath(); ctx.moveTo(cx, tipY + 2); ctx.lineTo(cx, baseY - h * 0.08); ctx.stroke();
      });
      ctx.strokeStyle = rgba(gold, 0.75); ctx.lineWidth = 1.6;
      ctx.beginPath(); ctx.moveTo(cx - hw * 0.35, midY + 12); ctx.lineTo(cx - hw * 0.1, baseY - 22); ctx.stroke();
    },

    // Smooth tapered silk-ice orbital ribbon profile (horizontal, zero jagged lightning).
    'ribbon-trail'(ctx, w, h, p, rnd, pal) {
      const cy = h / 2;
      const gx = ctx.createLinearGradient(0, cy, w, cy);
      gx.addColorStop(0, rgba(pal.main, 0));
      gx.addColorStop(0.35, rgba(pal.main, 0.55));
      gx.addColorStop(0.75, rgba(pal.core, 0.92));
      gx.addColorStop(1, rgba(pal.core, 1));
      ctx.fillStyle = gx;
      ctx.beginPath();
      ctx.moveTo(0, cy);
      ctx.quadraticCurveTo(w * 0.55, cy - h * 0.46, w, cy - h * 0.14);
      ctx.lineTo(w, cy + h * 0.14);
      ctx.quadraticCurveTo(w * 0.55, cy + h * 0.46, 0, cy);
      ctx.closePath(); ctx.fill();
      // Bright inner core ribbon
      ctx.fillStyle = rgba(pal.core, 0.95);
      ctx.beginPath();
      ctx.moveTo(w * 0.18, cy);
      ctx.quadraticCurveTo(w * 0.65, cy - h * 0.16, w, cy - h * 0.04);
      ctx.lineTo(w, cy + h * 0.04);
      ctx.quadraticCurveTo(w * 0.65, cy + h * 0.16, w * 0.18, cy);
      ctx.closePath(); ctx.fill();
    },

    // Razor-sharp sword-barrage lattice streak (white-cyan core + cyan outer bloom + cold-gold glint).
    'slash-streak'(ctx, w, h, p, rnd, pal) {
      const cy = h / 2;
      const gold = pal.accent ?? '#e8d8a8';
      const gx = ctx.createLinearGradient(0, cy, w, cy);
      gx.addColorStop(0, rgba(pal.main, 0));
      gx.addColorStop(0.25, rgba(pal.main, 0.65));
      gx.addColorStop(0.55, rgba(pal.core, 1));
      gx.addColorStop(0.85, rgba(gold, 0.72));
      gx.addColorStop(1, rgba(pal.core, 0));
      ctx.fillStyle = gx;
      ctx.beginPath();
      ctx.moveTo(0, cy);
      ctx.quadraticCurveTo(w * 0.5, cy - h * 0.44, w, cy);
      ctx.quadraticCurveTo(w * 0.5, cy + h * 0.44, 0, cy);
      ctx.closePath(); ctx.fill();

      ctx.fillStyle = rgba(pal.core, 1);
      ctx.beginPath();
      ctx.moveTo(w * 0.06, cy);
      ctx.quadraticCurveTo(w * 0.52, cy - h * 0.14, w * 0.96, cy);
      ctx.quadraticCurveTo(w * 0.52, cy + h * 0.14, w * 0.06, cy);
      ctx.closePath(); ctx.fill();
    },

    // Faceted 12-sided crystalline shockwave ring with radial ice needles.
    'frost-ring'(ctx, w, h, p, rnd, pal) {
      const cx = w / 2, cy = h / 2, R = w * 0.46;
      const gold = pal.accent ?? '#e8d8a8';
      const sides = 12;
      for (const [rad, wd, col, blur] of [
        [R * 0.92, 6, rgba(pal.main, 0.85), 16],
        [R * 0.92, 2.6, pal.core, 8],
        [R * 0.78, 1.8, rgba(gold, 0.8), 6],
      ]) {
        glow(ctx, pal.main, blur, () => {
          ctx.strokeStyle = col; ctx.lineWidth = wd; ctx.beginPath();
          for (let i = 0; i <= sides; i++) {
            const a = (i / sides) * TAU;
            const x = cx + Math.cos(a) * rad, y = cy + Math.sin(a) * rad;
            i ? ctx.lineTo(x, y) : ctx.moveTo(x, y);
          }
          ctx.stroke();
        });
      }
      // Radial crystal needles on vertices
      glow(ctx, pal.core, 8, () => {
        ctx.fillStyle = pal.core;
        for (let i = 0; i < sides; i++) {
          const a = (i / sides) * TAU;
          const r0 = R * 0.82, r1 = R * 1.02;
          const hw = 0.04;
          ctx.beginPath();
          ctx.moveTo(cx + Math.cos(a) * r1, cy + Math.sin(a) * r1);
          ctx.lineTo(cx + Math.cos(a + hw) * r0, cy + Math.sin(a + hw) * r0);
          ctx.lineTo(cx + Math.cos(a - hw) * r0, cy + Math.sin(a - hw) * r0);
          ctx.closePath(); ctx.fill();
        }
      });
    },

    // High-luma radial crystalline star-burst flash for Phase 3 climax shatter.
    'crystal-burst'(ctx, w, h, p, rnd, pal) {
      const cx = w / 2, cy = h / 2, R = w * 0.48;
      const gold = pal.accent ?? '#e8d8a8';
      const bg = ctx.createRadialGradient(cx, cy, 0, cx, cy, R);
      bg.addColorStop(0, rgba(pal.core, 1));
      bg.addColorStop(0.28, rgba(pal.core, 0.96));
      bg.addColorStop(0.56, rgba(pal.main, 0.74));
      bg.addColorStop(0.84, rgba(pal.main, 0.24));
      bg.addColorStop(1, rgba(pal.main, 0));
      ctx.fillStyle = bg; ctx.beginPath(); ctx.arc(cx, cy, R, 0, TAU); ctx.fill();

      // 12 crystalline starburst rays (alternating pure white-cyan and cold-gold)
      for (let i = 0; i < 12; i++) {
        const a = (i / 12) * TAU;
        const len = R * (i % 2 === 0 ? 1.0 : 0.72);
        const half = i % 2 === 0 ? 0.14 : 0.09;
        const col = i % 3 === 0 ? gold : pal.core;
        const rg = ctx.createRadialGradient(cx, cy, 0, cx, cy, len);
        rg.addColorStop(0, rgba(pal.core, 1));
        rg.addColorStop(0.55, rgba(col, 0.65));
        rg.addColorStop(1, rgba(col, 0));
        ctx.fillStyle = rg;
        ctx.beginPath();
        ctx.moveTo(cx + Math.cos(a - half) * R * 0.12, cy + Math.sin(a - half) * R * 0.12);
        ctx.lineTo(cx + Math.cos(a) * len, cy + Math.sin(a) * len);
        ctx.lineTo(cx + Math.cos(a + half) * R * 0.12, cy + Math.sin(a + half) * R * 0.12);
        ctx.closePath(); ctx.fill();
      }
    },

    // Sharp 6-point ice crystal diamond sparkle mote.
    'crystal-mote'(ctx, w, h, p, rnd, pal) {
      const cx = w / 2, cy = h / 2, R = w * 0.46;
      const g = ctx.createRadialGradient(cx, cy, 0, cx, cy, R * 0.55);
      g.addColorStop(0, rgba(pal.core, 1));
      g.addColorStop(0.45, rgba(pal.main, 0.65));
      g.addColorStop(1, rgba(pal.main, 0));
      ctx.fillStyle = g; ctx.fillRect(0, 0, w, h);
      ctx.fillStyle = pal.core;
      for (let i = 0; i < 3; i++) {
        ctx.save(); ctx.translate(cx, cy); ctx.rotate((i * Math.PI) / 3);
        ctx.beginPath();
        ctx.moveTo(0, -R); ctx.lineTo(R * 0.13, 0); ctx.lineTo(0, R); ctx.lineTo(-R * 0.13, 0);
        ctx.closePath(); ctx.fill();
        ctx.restore();
      }
    },

    // Faceted translucent/emissive glacial ice shard (micro-atlas debris tile).
    'ice-shard'(ctx, w, h, p, rnd, pal) {
      const cx = w / 2, cy = h / 2, R = Math.min(w, h) * 0.42;
      const gold = pal.accent ?? '#e8d8a8';
      const silver = pal.scorch ?? '#c9e6f2';
      // Sharp elongated prism silhouette (4-6 vertices)
      const ang = (rnd() - 0.5) * 0.7;
      const len = R * (0.82 + rnd() * 0.24);
      const wid = R * (0.32 + rnd() * 0.26);
      const pts = [
        [cx + Math.cos(ang) * len, cy + Math.sin(ang) * len],
        [cx + Math.cos(ang + 1.35) * wid, cy + Math.sin(ang + 1.35) * wid],
        [cx - Math.cos(ang) * len * 0.86, cy - Math.sin(ang) * len * 0.86],
        [cx + Math.cos(ang - 1.35) * wid * 0.92, cy + Math.sin(ang - 1.35) * wid * 0.92],
      ];
      const ax = cx - Math.cos(ang) * len * 0.15, ay = cy - Math.sin(ang) * len * 0.15;
      for (let k = 0; k < pts.length; k++) {
        const [x0, y0] = pts[k], [x1, y1] = pts[(k + 1) % pts.length];
        const lit = k === 0 || k === 3 ? 0.85 : 0.35;
        ctx.fillStyle = mix(pal.dark, k === 0 ? pal.core : silver, lit);
        ctx.beginPath(); ctx.moveTo(ax, ay); ctx.lineTo(x0, y0); ctx.lineTo(x1, y1); ctx.closePath(); ctx.fill();
      }
      ctx.strokeStyle = rgba(pal.core, 0.9); ctx.lineWidth = 1.4;
      ctx.beginPath(); pts.forEach(([x, y], k) => k ? ctx.lineTo(x, y) : ctx.moveTo(x, y)); ctx.closePath(); ctx.stroke();
      if (p.emissive) {
        glow(ctx, pal.main, 5, () => {
          ctx.strokeStyle = p.gold ? gold : pal.core; ctx.lineWidth = 1.6;
          ctx.beginPath(); ctx.moveTo(pts[0][0], pts[0][1]); ctx.lineTo(pts[2][0], pts[2][1]); ctx.stroke();
        });
      }
    },
  };

  window.V23_ATLAS_KINDS = { kinds, mulberry };
})();
