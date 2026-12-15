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

    // --- Thermobaric Fire / Dash-Slash kinds (organic fBM flame turbulence, dark carbon/soot framing, heavy physical stone with recessed internal magma glow) ---

    // Directional lava fissure (normal blend): heavy chiseled basalt plates, dark soot crust, recessed internal magma cavity (not neon lines).
    'directional-lava-fissure'(ctx, w, h, p, rnd, pal) {
      const cy = h / 2;
      const seed = p.seed ?? 71;
      const soot = '#110907';
      const coreMark = '#2b231a';
      const basaltDark = '#1c1512';
      const basaltMid = '#302620';
      const basaltLit = '#4a3c34';
      const ashEdge = '#66544a';
      const emberRim = '#7a2410';
      const deepMagma = '#8c1705';
      const burntOrange = '#d9450c';
      const hotPocket = '#ffba3b';
      const tree = directionalFissureTree(seed, w, h, p.cracks ?? 14);

      // 1. Irregular charred soot & ash bed (GROUND_MARK_CORE #2b231a + dark soot #110907, ragged fBM edge)
      const img = ctx.createImageData(w, h);
      const d = img.data;
      for (let y = 0; y < h; y++) {
        for (let x = 0; x < w; x++) {
          const u = x / w;
          const dx = (u - 0.5) * 2.16;
          const env = Math.max(0, 1 - dx * dx);
          if (env <= 0.001) continue;
          const n = fbm2(x * 0.038, y * 0.055, seed + 3);
          const halfH = h * (0.42 * Math.pow(env, 0.58)) * (0.72 + 0.58 * n);
          const dy = Math.abs(y - cy + (n - 0.5) * 16 * env);
          if (dy < halfH) {
            const edge = (1 - dy / halfH) * Math.min(1, env * 4.5);
            const grain = fbm2(x * 0.14, y * 0.14, seed + 19);
            const alpha = Math.min(1, Math.max(0, (edge * 2.6 - 0.12) * (0.75 + 0.4 * grain)));
            if (alpha > 0.06) {
              const i = (y * w + x) * 4;
              const t = Math.min(1, edge * 1.4);
              // Soot outer rim -> #2b231a neutral dark ground mark core
              d[i] = Math.round(17 + t * 26 + (grain - 0.5) * 10);
              d[i + 1] = Math.round(9 + t * 24 + (grain - 0.5) * 8);
              d[i + 2] = Math.round(7 + t * 18 + (grain - 0.5) * 6);
              d[i + 3] = Math.round(alpha * 242);
            }
          }
        }
      }
      ctx.putImageData(img, 0, 0);

      // 2. Deeply recessed internal magma chasm (drawn BEFORE overhanging stone slabs so rock physically frames it)
      ctx.save();
      ctx.beginPath();
      tree.trenchUpper.forEach(([x, y], k) => k ? ctx.lineTo(x, y) : ctx.moveTo(x, y));
      for (let i = tree.trenchLower.length - 1; i >= 0; i--) ctx.lineTo(tree.trenchLower[i][0], tree.trenchLower[i][1]);
      ctx.closePath();
      ctx.fillStyle = '#0c0504';
      ctx.fill();
      ctx.clip();

      // Recessed molten magma gradient inside the cavity (deep crimson walls -> burnt orange -> broken incandescent pockets)
      const lg = ctx.createLinearGradient(0, cy - 26, 0, cy + 26);
      lg.addColorStop(0.0, '#2a0703');
      lg.addColorStop(0.18, deepMagma);
      lg.addColorStop(0.42, burntOrange);
      lg.addColorStop(0.50, '#ff8e24');
      lg.addColorStop(0.58, burntOrange);
      lg.addColorStop(0.82, deepMagma);
      lg.addColorStop(1.0, '#2a0703');
      ctx.fillStyle = lg;
      ctx.fillRect(0, 0, w, h);

      // Cooling dark crust bridges floating over the magma channel so it never reads as a uniform neon stripe
      for (let i = 0; i < 16; i++) {
        const u = 0.1 + (i / 15) * 0.8;
        const si = Math.min(tree.spine.length - 1, Math.floor(u * (tree.spine.length - 1)));
        const [sx, sy] = tree.spine[si];
        const bx = sx + (rnd() - 0.5) * 20;
        const by = sy + (rnd() - 0.5) * 10;
        const rx = 8 + rnd() * 14;
        const ry = 3 + rnd() * 6;
        ctx.fillStyle = i % 2 === 0 ? basaltDark : '#290d06';
        ctx.beginPath();
        for (let v = 0; v < 5; v++) {
          const a = (v / 5) * TAU + (rnd() - 0.5) * 0.5;
          const vx = bx + Math.cos(a) * rx * (0.7 + rnd() * 0.4);
          const vy = by + Math.sin(a) * ry * (0.7 + rnd() * 0.4);
          v === 0 ? ctx.moveTo(vx, vy) : ctx.lineTo(vx, vy);
        }
        ctx.closePath();
        ctx.fill();
      }

      // Tiny localized focal magma pockets along the deepest spine (NOT a solid white neon line)
      for (let i = 1; i < tree.spine.length - 1; i += 2) {
        const [sx, sy] = tree.spine[i];
        const [nx, ny] = tree.spine[Math.min(tree.spine.length - 1, i + 1)];
        const mx = (sx + nx) * 0.5;
        const my = (sy + ny) * 0.5;
        ctx.strokeStyle = hotPocket;
        ctx.lineWidth = 2.6 + rnd() * 1.4;
        ctx.beginPath();
        ctx.moveTo(sx, sy);
        ctx.lineTo(mx, my);
        ctx.stroke();
        if (i % 4 === 1) {
          ctx.strokeStyle = '#fff5d1';
          ctx.lineWidth = 1.2;
          ctx.beginPath();
          ctx.moveTo(sx + (mx - sx) * 0.2, sy + (my - sy) * 0.2);
          ctx.lineTo(sx + (mx - sx) * 0.8, sy + (my - sy) * 0.8);
          ctx.stroke();
        }
      }
      ctx.restore();

      // 3. Heavy multi-bevel physical basalt plates heaved up along both flanks (overlapping trench rim for real stone depth)
      const plateCount = p.plates ?? 28;
      for (let i = 0; i < plateCount; i++) {
        const u = 0.08 + (i / (plateCount - 1)) * 0.84;
        const side = i % 2 === 0 ? -1 : 1;
        const si = Math.min(tree.spine.length - 1, Math.floor(u * (tree.spine.length - 1)));
        const [sx, sy] = tree.spine[si];
        const env = Math.sin(u * Math.PI);
        const offset = (13 + rnd() * 34) * (0.42 + 0.58 * env);
        const px = sx + (rnd() - 0.5) * 18;
        const py = sy + side * offset;
        const rx = 16 + rnd() * 26;
        const ry = (9 + rnd() * 16) * (0.48 + 0.52 * env);
        const verts = 5 + Math.floor(rnd() * 3);
        const poly = [];
        for (let v = 0; v < verts; v++) {
          const a = (v / verts) * TAU + (rnd() - 0.5) * 0.42;
          const r = 0.68 + rnd() * 0.36;
          poly.push([px + Math.cos(a) * rx * r, py + Math.sin(a) * ry * r]);
        }
        // Ambient occlusion drop shadow under heaved stone plate
        ctx.fillStyle = '#070303';
        ctx.beginPath();
        poly.forEach(([x, y], k) => k ? ctx.lineTo(x + 3, y + 4) : ctx.moveTo(x + 3, y + 4));
        ctx.closePath();
        ctx.fill();

        // Dark vertical stone wall thickness
        ctx.fillStyle = basaltDark;
        ctx.beginPath();
        poly.forEach(([x, y], k) => k ? ctx.lineTo(x + 1, y + 2) : ctx.moveTo(x + 1, y + 2));
        ctx.closePath();
        ctx.fill();

        // Chiseled top basalt face
        ctx.fillStyle = i % 3 === 0 ? basaltMid : mix(coreMark, basaltDark, 0.55);
        ctx.beginPath();
        poly.forEach(([x, y], k) => k ? ctx.lineTo(x, y) : ctx.moveTo(x, y));
        ctx.closePath();
        ctx.fill();

        // Secondary lit facet plane (chiseled rock bevel)
        ctx.fillStyle = i % 2 === 0 ? basaltLit : basaltMid;
        ctx.beginPath();
        ctx.moveTo(px - rx * 0.12, py - ry * 0.15);
        ctx.lineTo(poly[0][0], poly[0][1]);
        ctx.lineTo(poly[1][0], poly[1][1]);
        ctx.lineTo(poly[2][0], poly[2][1]);
        ctx.closePath();
        ctx.fill();

        // Subtle heat-reflected underside edge facing the magma trench + dry stone top bevel
        ctx.strokeStyle = offset < 22 ? rgba(emberRim, 0.85) : ashEdge;
        ctx.lineWidth = 1.4;
        ctx.beginPath();
        ctx.moveTo(poly[0][0], poly[0][1]);
        ctx.lineTo(poly[1][0], poly[1][1]);
        ctx.stroke();
      }

      // 4. Secondary recessed stress fractures in the surrounding rock (deep dark crack first, faint internal magma ember inside)
      ctx.lineCap = 'butt';
      ctx.lineJoin = 'miter';
      for (const b of tree.branches) {
        ctx.strokeStyle = soot;
        ctx.lineWidth = 5.2 * b.w;
        ctx.beginPath();
        b.pts.forEach(([x, y], k) => k ? ctx.lineTo(x, y) : ctx.moveTo(x, y));
        ctx.stroke();

        // Internal magma only in the inner 65% closest to the main trench (tapers to cold dark stone fracture at tips)
        const hotLen = Math.max(2, Math.floor(b.pts.length * 0.65));
        ctx.strokeStyle = deepMagma;
        ctx.lineWidth = 2.4 * b.w;
        ctx.beginPath();
        for (let k = 0; k < hotLen; k++) {
          const [x, y] = b.pts[k];
          k === 0 ? ctx.moveTo(x, y) : ctx.lineTo(x, y);
        }
        ctx.stroke();

        ctx.strokeStyle = burntOrange;
        ctx.lineWidth = 1.1 * b.w;
        ctx.beginPath();
        for (let k = 0; k < Math.max(2, hotLen - 1); k++) {
          const [x, y] = b.pts[k];
          k === 0 ? ctx.moveTo(x, y) : ctx.lineTo(x, y);
        }
        ctx.stroke();
      }
    },

    // Aligned recessed magma glow for directional-lava-fissure (subtle deep crimson/orange internal glow, tiny focal pockets).
    'directional-lava-fissure-glow'(ctx, w, h, p, rnd, pal) {
      const tree = directionalFissureTree(p.seed ?? 71, w, h, p.cracks ?? 14);
      ctx.lineCap = 'round';
      ctx.lineJoin = 'miter';
      // Deep internal ember red radiation inside the trench cavity (restrained alpha, no neon stripe)
      ctx.strokeStyle = rgba('#9e1b06', 0.72);
      ctx.lineWidth = 11;
      ctx.beginPath();
      tree.spine.forEach(([x, y], k) => k ? ctx.lineTo(x, y) : ctx.moveTo(x, y));
      ctx.stroke();

      ctx.strokeStyle = rgba('#e04b0e', 0.85);
      ctx.lineWidth = 4.6;
      ctx.stroke();

      // Intermittent hot molten pockets along the deepest fissure seams
      for (let i = 1; i < tree.spine.length - 1; i += 2) {
        const [x0, y0] = tree.spine[i];
        const [x1, y1] = tree.spine[i + 1];
        ctx.strokeStyle = rgba('#ffb838', 0.9);
        ctx.lineWidth = 2.0;
        ctx.beginPath();
        ctx.moveTo(x0, y0);
        ctx.lineTo(x0 + (x1 - x0) * 0.55, y0 + (y1 - y0) * 0.55);
        ctx.stroke();
      }

      // Faint smoldering roots of secondary cracks (fade out into dark stone)
      for (const b of tree.branches) {
        const hotLen = Math.max(2, Math.floor(b.pts.length * 0.55));
        ctx.strokeStyle = rgba('#b82808', 0.65);
        ctx.lineWidth = 2.6 * b.w;
        ctx.beginPath();
        for (let k = 0; k < hotLen; k++) {
          const [x, y] = b.pts[k];
          k === 0 ? ctx.moveTo(x, y) : ctx.lineTo(x, y);
        }
        ctx.stroke();
      }
    },

    // Phase 1 Telegraph: Directional charred soot/ash scorch scar pointing along +X (GROUND_MARK_CORE #2b231a + recessed burnt-ember cracks, NO circular seal, NO neon chevrons).
    'directional-scorch-trail'(ctx, w, h, p, rnd, pal) {
      const cy = h / 2;
      const seed = p.seed ?? 37;
      // 1. Ragged fBM-sculpted charred soot & scorched-earth directional wake
      const img = ctx.createImageData(w, h);
      const d = img.data;
      for (let y = 0; y < h; y++) {
        for (let x = 0; x < w; x++) {
          const u = x / w;
          if (u < 0.03 || u > 0.97) continue;
          const env = Math.sin(((u - 0.03) / 0.94) * Math.PI * 0.92) * (1 - 0.28 * u);
          const n = fbm2(x * 0.045, y * 0.075, seed);
          const fine = fbm2(x * 0.16, y * 0.16, seed + 13);
          const halfH = h * (0.06 + 0.30 * env) * (0.62 + 0.68 * n);
          const dy = Math.abs(y - cy + (n - 0.5) * 14);
          if (dy < halfH) {
            const edge = 1 - dy / halfH;
            const alpha = Math.min(1, Math.max(0, (edge * 2.4 - 0.15) * (0.68 + 0.45 * fine)));
            if (alpha > 0.06) {
              const i = (y * w + x) * 4;
              // Neutral dark #2b231a core -> deep charred soot #120907 edges
              const coreMix = Math.min(1, edge * 1.5);
              d[i] = Math.round(18 + coreMix * 25 + (fine - 0.5) * 10);
              d[i + 1] = Math.round(9 + coreMix * 26 + (fine - 0.5) * 8);
              d[i + 2] = Math.round(7 + coreMix * 19 + (fine - 0.5) * 6);
              d[i + 3] = Math.round(alpha * 228);
            }
          }
        }
      }
      ctx.putImageData(img, 0, 0);

      // 2. Chipped charred stone gravel & soot streaks dragged along +X
      for (let i = 0; i < 22; i++) {
        const u = 0.08 + rnd() * 0.82;
        const x = w * u;
        const y = cy + (rnd() - 0.5) * h * 0.38 * Math.sin(u * Math.PI);
        const rx = 3 + rnd() * 7;
        const ry = 2 + rnd() * 4;
        ctx.fillStyle = i % 2 === 0 ? '#120a08' : '#332822';
        ctx.beginPath();
        ctx.moveTo(x - rx, y);
        ctx.lineTo(x, y - ry);
        ctx.lineTo(x + rx, y + (rnd() - 0.5) * 2);
        ctx.lineTo(x, y + ry);
        ctx.closePath();
        ctx.fill();
      }

      // 3. Recessed smoldering ember cracks (GROUND_RESIDUE_RIM #7a2410 -> deep burnt orange, tiny focal glints)
      ctx.lineCap = 'butt';
      ctx.lineJoin = 'miter';
      const spine = [];
      for (let i = 0; i <= 16; i++) {
        const u = i / 16;
        const x = w * (0.06 + u * 0.88);
        const y = cy + (i === 0 || i === 16 ? 0 : (rnd() - 0.5) * 14);
        spine.push([x, y]);
      }
      // Dark crack trench
      ctx.strokeStyle = '#0c0605';
      ctx.lineWidth = 5.4;
      ctx.beginPath();
      spine.forEach(([x, y], k) => k ? ctx.lineTo(x, y) : ctx.moveTo(x, y));
      ctx.stroke();

      // Deep ember residue inside crack
      ctx.strokeStyle = '#7a2410';
      ctx.lineWidth = 2.8;
      ctx.stroke();

      // Broken smoldering burnt-orange pockets
      for (let i = 1; i < spine.length - 2; i += 2) {
        ctx.strokeStyle = '#d9450c';
        ctx.lineWidth = 1.6;
        ctx.beginPath();
        ctx.moveTo(spine[i][0], spine[i][1]);
        ctx.lineTo(spine[i + 1][0], spine[i + 1][1]);
        ctx.stroke();
        if (i % 4 === 1) {
          ctx.strokeStyle = '#ffb838';
          ctx.lineWidth = 0.9;
          ctx.stroke();
        }
      }

      // Short jagged lateral scorch cracks (dark stone + faint ember root)
      for (let i = 2; i < spine.length - 2; i += 2) {
        const side = i % 4 === 0 ? -1 : 1;
        const [sx, sy] = spine[i];
        const ex = sx - 12 - rnd() * 14;
        const ey = sy + side * (12 + rnd() * 20);
        ctx.strokeStyle = '#120806';
        ctx.lineWidth = 2.6;
        ctx.beginPath();
        ctx.moveTo(sx, sy);
        ctx.lineTo((sx + ex) * 0.5 + (rnd() - 0.5) * 5, (sy + ey) * 0.5);
        ctx.lineTo(ex, ey);
        ctx.stroke();
        ctx.strokeStyle = rgba('#9e2408', 0.78);
        ctx.lineWidth = 1.2;
        ctx.beginPath();
        ctx.moveTo(sx, sy);
        ctx.lineTo((sx + ex) * 0.5, (sy + ey) * 0.5);
        ctx.stroke();
      }
    },

    // Phase 1 & 2: Superheated blade with dark carbon-soot framing, jagged turbulent flame tongues, deep ember-red/burnt-orange sheath, and razor-thin white-yellow core.
    'superheated-blade'(ctx, w, h, p, rnd, pal) {
      const cy = h / 2;
      const seed = p.seed ?? 53;
      const img = ctx.createImageData(w, h);
      const d = img.data;
      for (let y = 0; y < h; y++) {
        for (let x = 0; x < w; x++) {
          const u = x / w;
          if (u < 0.03 || u > 0.98) continue;
          // Forged blade profile: widens from hilt (u=0.08), swells at mid-blade, tapers sharply to tip (u=0.96)
          const tipTaper = u > 0.72 ? Math.max(0, (0.97 - u) / 0.25) : Math.min(1, (u - 0.04) / 0.14);
          // Turbulent jagged flame tongues streaming backward (-X) off the blade edges
          const turb = fbm2(x * 0.045 + u * 2.4, y * 0.09, seed);
          const licks = fbm2(x * 0.11, y * 0.15, seed + 29);
          const dy = Math.abs(y - cy + (turb - 0.5) * h * 0.10 * (1 - u * 0.5));
          const maxHalf = h * (0.10 + 0.30 * tipTaper) * (0.62 + 0.74 * turb);
          if (dy > maxHalf) continue;
          const norm = dy / Math.max(1, maxHalf);
          // Heat field: 1.0 at razor center spine, 0.0 at torn outer flame tongue
          const heat = Math.max(0, (1 - norm) * (0.82 + 0.36 * licks) * (0.65 + 0.35 * tipTaper));
          if (heat < 0.06) continue;

          let r, g, b, a;
          if (heat > 0.78) {
            // Tiny incandescent white-yellow focal core spine
            const t = (heat - 0.78) / 0.22;
            r = 255; g = Math.round(228 + t * 27); b = Math.round(145 + t * 105); a = 255;
          } else if (heat > 0.52) {
            // Burnt orange -> golden ember bevel
            const t = (heat - 0.52) / 0.26;
            r = Math.round(224 + t * 31); g = Math.round(78 + t * 142); b = Math.round(14 + t * 110); a = 248;
          } else if (heat > 0.24) {
            // Deep ember red turbulent flame tongues
            const t = (heat - 0.24) / 0.28;
            r = Math.round(115 + t * 109); g = Math.round(18 + t * 60); b = Math.round(6 + t * 8); a = Math.round(185 + t * 60);
          } else {
            // Dark carbonized soot framing around outer flame tongues
            const t = (heat - 0.06) / 0.18;
            r = Math.round(22 + t * 72); g = Math.round(9 + t * 10); b = Math.round(7 + t * 3); a = Math.round(t * 175);
          }
          const idx = (y * w + x) * 4;
          d[idx] = r; d[idx + 1] = g; d[idx + 2] = b; d[idx + 3] = a;
        }
      }
      ctx.putImageData(img, 0, 0);

      // High-contrast crisp forge sparks detached around the blade edges
      for (let i = 0; i < 14; i++) {
        const sx = w * (0.12 + rnd() * 0.76);
        const sy = cy + (rnd() - 0.5) * h * 0.76;
        const sr = 1.2 + rnd() * 2.2;
        ctx.fillStyle = i % 3 === 0 ? '#fff6d1' : '#ff731c';
        ctx.beginPath();
        ctx.moveTo(sx + sr * 2.2, sy);
        ctx.lineTo(sx, sy - sr * 0.7);
        ctx.lineTo(sx - sr * 1.4, sy);
        ctx.lineTo(sx, sy + sr * 0.7);
        ctx.closePath();
        ctx.fill();
      }
    },

    // Phase 1 Target Lock-On: Directional thermal pinning barb with dark soot rim, deep ember-red body, tiny hot tip.
    'directional-pin-barb'(ctx, w, h, p, rnd, pal) {
      const cy = h / 2;
      // Dark carbonized soot outer framing
      ctx.fillStyle = '#1a0a07';
      ctx.beginPath();
      ctx.moveTo(w * 0.97, cy);
      ctx.lineTo(w * 0.14, cy - h * 0.44);
      ctx.lineTo(w * 0.34, cy);
      ctx.lineTo(w * 0.14, cy + h * 0.44);
      ctx.closePath();
      ctx.fill();

      // Deep ember-red jagged barb
      ctx.fillStyle = '#a81e07';
      ctx.beginPath();
      ctx.moveTo(w * 0.94, cy);
      ctx.lineTo(w * 0.22, cy - h * 0.36);
      ctx.lineTo(w * 0.40, cy);
      ctx.lineTo(w * 0.22, cy + h * 0.36);
      ctx.closePath();
      ctx.fill();

      // Burnt orange inner bevel
      ctx.fillStyle = '#eb5814';
      ctx.beginPath();
      ctx.moveTo(w * 0.90, cy);
      ctx.lineTo(w * 0.36, cy - h * 0.20);
      ctx.lineTo(w * 0.50, cy);
      ctx.lineTo(w * 0.36, cy + h * 0.20);
      ctx.closePath();
      ctx.fill();

      // Tiny white-yellow focal core tip
      ctx.fillStyle = '#fff3c4';
      ctx.beginPath();
      ctx.moveTo(w * 0.87, cy);
      ctx.lineTo(w * 0.56, cy - h * 0.07);
      ctx.lineTo(w * 0.64, cy);
      ctx.lineTo(w * 0.56, cy + h * 0.07);
      ctx.closePath();
      ctx.fill();
    },

    // Phase 2 Dash/Slash: Organic turbulent plasma mesh ribbon (jagged flame tongues, dark carbon-crimson outer edge, deep burnt-orange body, thin white-yellow focal filament).
    'plasma-ribbon'(ctx, w, h, p, rnd, pal) {
      const seed = p.seed ?? 89;
      const cy = h / 2;
      const img = ctx.createImageData(w, h);
      const d = img.data;
      for (let y = 0; y < h; y++) {
        for (let x = 0; x < w; x++) {
          const u = x / w;
          // Longitudinal taper: ragged flame tail on left (u->0), razor tip on right (u->1)
          const tailEnv = Math.min(1, Math.pow(u / 0.28, 0.85));
          const tipEnv = Math.min(1, Math.pow((1 - u) / 0.14, 0.7));
          const lenEnv = Math.min(tailEnv, tipEnv);
          if (lenEnv < 0.02) continue;

          // Multi-octave turbulent shear along flow direction (+X)
          const n1 = fbm2(x * 0.024, y * 0.075, seed);
          const n2 = fbm2(x * 0.068, y * 0.14, seed + 31);
          const warpY = (n1 - 0.5) * h * 0.22;
          const dy = Math.abs((y - cy) + warpY);
          const halfH = h * (0.24 + 0.26 * n1) * (0.45 + 0.55 * lenEnv);
          if (dy >= halfH) continue;

          const radial = 1 - dy / halfH;
          // Carve jagged flame tongues into outer rim with high-frequency turbulence
          const energy = radial * (0.68 + 0.58 * n2) * lenEnv;
          if (energy < 0.08) continue;

          let r, g, b, a;
          if (energy > 0.76) {
            // Narrow incandescent white-yellow core filament (~14% thickness)
            const t = Math.min(1, (energy - 0.76) / 0.24);
            r = 255; g = Math.round(218 + t * 37); b = Math.round(118 + t * 128); a = 255;
          } else if (energy > 0.46) {
            // Burnt orange turbulent plasma body
            const t = (energy - 0.46) / 0.30;
            r = Math.round(212 + t * 43); g = Math.round(64 + t * 145); b = Math.round(10 + t * 96); a = 244;
          } else if (energy > 0.20) {
            // Deep ember-red jagged flame tongues
            const t = (energy - 0.20) / 0.26;
            r = Math.round(108 + t * 104); g = Math.round(16 + t * 48); b = Math.round(5 + t * 5); a = Math.round(165 + t * 76);
          } else {
            // Dark carbonized soot/crimson singed outer fringe
            const t = (energy - 0.08) / 0.12;
            r = Math.round(38 + t * 64); g = Math.round(8 + t * 8); b = Math.round(5 + t * 2); a = Math.round(t * 155);
          }
          const idx = (y * w + x) * 4;
          d[idx] = r; d[idx + 1] = g; d[idx + 2] = b; d[idx + 3] = a;
        }
      }
      ctx.putImageData(img, 0, 0);

      // Detached high-contrast ember sparks shearing off the turbulent edges
      for (let i = 0; i < 20; i++) {
        const sx = w * (0.12 + rnd() * 0.78);
        const sy = h * (0.12 + rnd() * 0.76);
        const len = 5 + rnd() * 14;
        ctx.strokeStyle = i % 3 === 0 ? '#fff2be' : '#ff6b1a';
        ctx.lineWidth = i % 3 === 0 ? 1.6 : 1.1;
        ctx.beginPath();
        ctx.moveTo(sx, sy);
        ctx.lineTo(Math.min(w - 2, sx + len), sy + (rnd() - 0.5) * 3);
        ctx.stroke();
      }
    },

    // Phase 2 Dash/Slash: Razor-sharp fire slash wake streak with deep ember-red edges and tiny hot core.
    'fire-dash-streak'(ctx, w, h, p, rnd, pal) {
      const cy = h / 2;
      ctx.fillStyle = '#991a06';
      ctx.beginPath();
      ctx.moveTo(w * 0.02, cy);
      ctx.lineTo(w * 0.72, cy - h * 0.36);
      ctx.lineTo(w * 0.98, cy);
      ctx.lineTo(w * 0.72, cy + h * 0.36);
      ctx.closePath();
      ctx.fill();

      ctx.fillStyle = '#e85312';
      ctx.beginPath();
      ctx.moveTo(w * 0.14, cy);
      ctx.lineTo(w * 0.76, cy - h * 0.20);
      ctx.lineTo(w * 0.94, cy);
      ctx.lineTo(w * 0.76, cy + h * 0.20);
      ctx.closePath();
      ctx.fill();

      ctx.fillStyle = '#fff2be';
      ctx.beginPath();
      ctx.moveTo(w * 0.34, cy);
      ctx.lineTo(w * 0.80, cy - h * 0.07);
      ctx.lineTo(w * 0.91, cy);
      ctx.lineTo(w * 0.80, cy + h * 0.07);
      ctx.closePath();
      ctx.fill();
    },

    // Phase 3 Climax: Heavy physical chiseled volcanic basalt monolith with rough stone grain and recessed internal magma glow (NOT neon lines).
    'volcanic-rock-slab'(ctx, w, h, p, rnd, pal) {
      const cx = w / 2;
      const seed = p.seed ?? 61;
      const soot = '#0f0908';
      const basaltDark = '#1c1512';
      const basaltMid = '#2f2520';
      const basaltLit = '#473a33';
      const stoneRim = '#68564c';

      const pts = [
        [cx - w * 0.08, h * 0.05],
        [cx + w * 0.26, h * 0.20],
        [cx + w * 0.42, h * 0.58],
        [cx + w * 0.33, h * 0.94],
        [cx - w * 0.35, h * 0.94],
        [cx - w * 0.41, h * 0.54],
        [cx - w * 0.25, h * 0.19],
      ];

      ctx.save();
      ctx.beginPath();
      pts.forEach(([x, y], k) => k ? ctx.lineTo(x, y) : ctx.moveTo(x, y));
      ctx.closePath();
      ctx.fillStyle = soot;
      ctx.fill();
      ctx.clip();

      // 4-plane chiseled physical rock shading
      // Right shadowed cliff face
      ctx.fillStyle = basaltDark;
      ctx.beginPath();
      ctx.moveTo(pts[0][0], pts[0][1]);
      ctx.lineTo(pts[1][0], pts[1][1]);
      ctx.lineTo(pts[2][0], pts[2][1]);
      ctx.lineTo(pts[3][0], pts[3][1]);
      ctx.lineTo(cx + w * 0.03, h * 0.56);
      ctx.closePath();
      ctx.fill();

      // Left mid-lit basalt slab face
      ctx.fillStyle = basaltMid;
      ctx.beginPath();
      ctx.moveTo(pts[0][0], pts[0][1]);
      ctx.lineTo(cx + w * 0.03, h * 0.56);
      ctx.lineTo(pts[4][0], pts[4][1]);
      ctx.lineTo(pts[5][0], pts[5][1]);
      ctx.lineTo(pts[6][0], pts[6][1]);
      ctx.closePath();
      ctx.fill();

      // Upper-left chiseled bevel catching light
      ctx.fillStyle = basaltLit;
      ctx.beginPath();
      ctx.moveTo(pts[0][0], pts[0][1]);
      ctx.lineTo(cx - w * 0.02, h * 0.34);
      ctx.lineTo(pts[5][0], pts[5][1]);
      ctx.lineTo(pts[6][0], pts[6][1]);
      ctx.closePath();
      ctx.fill();

      // Rough chipped stone surface grain speckles
      for (let i = 0; i < 65; i++) {
        const gx = rnd() * w;
        const gy = rnd() * h;
        const n = fbm2(gx * 0.15, gy * 0.15, seed);
        ctx.fillStyle = n > 0.55 ? rgba(stoneRim, 0.28) : rgba('#080403', 0.35);
        ctx.fillRect(gx, gy, 2 + rnd() * 4, 2 + rnd() * 3);
      }

      // Recessed internal magma glow rising from the fractured underside cavity (deep crimson -> burnt orange -> tiny focal root glint)
      const rootGlow = ctx.createRadialGradient(cx - w * 0.05, h * 0.94, 2, cx - w * 0.05, h * 0.88, w * 0.42);
      rootGlow.addColorStop(0.0, rgba('#d9450c', 0.85));
      rootGlow.addColorStop(0.45, rgba('#7a1606', 0.58));
      rootGlow.addColorStop(1.0, rgba('#7a1606', 0));
      ctx.fillStyle = rootGlow;
      ctx.fillRect(0, h * 0.45, w, h * 0.55);

      // Deep dark stone fracture crevice with internal magma peeking inside
      ctx.lineJoin = 'miter';
      ctx.strokeStyle = '#090403';
      ctx.lineWidth = 6.2;
      ctx.beginPath();
      ctx.moveTo(cx - w * 0.14, h * 0.94);
      ctx.lineTo(cx + w * 0.03, h * 0.56);
      ctx.lineTo(cx + w * 0.16, h * 0.40);
      ctx.stroke();

      ctx.strokeStyle = '#9e1c07';
      ctx.lineWidth = 3.0;
      ctx.beginPath();
      ctx.moveTo(cx - w * 0.14, h * 0.94);
      ctx.lineTo(cx + w * 0.03, h * 0.56);
      ctx.stroke();

      ctx.strokeStyle = '#ea5c14';
      ctx.lineWidth = 1.4;
      ctx.beginPath();
      ctx.moveTo(cx - w * 0.14, h * 0.94);
      ctx.lineTo(cx - w * 0.05, h * 0.74);
      ctx.stroke();

      // Dry stone chiseled ridge highlight
      ctx.strokeStyle = stoneRim;
      ctx.lineWidth = 1.8;
      ctx.beginPath();
      ctx.moveTo(pts[6][0], pts[6][1]);
      ctx.lineTo(pts[0][0], pts[0][1]);
      ctx.lineTo(pts[1][0], pts[1][1]);
      ctx.stroke();
      ctx.restore();
    },

    // Phase 3 Climax: Turbulent organic thermobaric detonation with dark carbon/soot outer framing, jagged flame tongues, deep ember-red -> burnt-orange body, and tight white-yellow focal core.
    'thermobaric-burst'(ctx, w, h, p, rnd, pal) {
      const cx = w / 2, cy = h / 2, R = w * 0.48;
      const seed = p.seed ?? 107;
      const img = ctx.createImageData(w, h);
      const d = img.data;
      for (let y = 0; y < h; y++) {
        for (let x = 0; x < w; x++) {
          const dx = x - cx, dy = y - cy;
          const dist = Math.hypot(dx, dy);
          if (dist >= R) continue;
          const ang = Math.atan2(dy, dx);
          // Multi-frequency jagged angular flame tongues + 2D fBM turbulence (NO smooth circular radial blob!)
          const tongue = 0.5 + 0.28 * Math.sin(ang * 7 + 0.6) + 0.18 * Math.cos(ang * 13 - 1.1) + 0.12 * Math.sin(ang * 21 + 2.3);
          const n1 = fbm2(x * 0.022, y * 0.022, seed);
          const n2 = fbm2(x * 0.062, y * 0.062, seed + 41);
          const maxR = R * (0.42 + 0.34 * tongue + 0.34 * n1);
          if (dist >= maxR) continue;
          const radial = 1 - dist / maxR;
          const heat = radial * (0.72 + 0.52 * n2);
          if (heat < 0.06) continue;

          let r, g, b, a;
          if (heat > 0.78) {
            // Tight incandescent white-yellow focal core (~18% radius)
            const t = Math.min(1, (heat - 0.78) / 0.22);
            r = 255; g = Math.round(224 + t * 31); b = Math.round(135 + t * 115); a = 255;
          } else if (heat > 0.48) {
            // Burnt orange turbulent inner blast
            const t = (heat - 0.48) / 0.30;
            r = Math.round(218 + t * 37); g = Math.round(68 + t * 146); b = Math.round(12 + t * 105); a = 242;
          } else if (heat > 0.22) {
            // Deep ember-red jagged flame tongues
            const t = (heat - 0.22) / 0.26;
            r = Math.round(108 + t * 110); g = Math.round(16 + t * 52); b = Math.round(5 + t * 7); a = Math.round(168 + t * 70);
          } else {
            // Dark carbonized soot/smoke outer framing wisps
            const t = (heat - 0.06) / 0.16;
            r = Math.round(24 + t * 62); g = Math.round(9 + t * 8); b = Math.round(7 + t * 2); a = Math.round(t * 165);
          }
          const idx = (y * w + x) * 4;
          d[idx] = r; d[idx + 1] = g; d[idx + 2] = b; d[idx + 3] = a;
        }
      }
      ctx.putImageData(img, 0, 0);

      // High-contrast crisp ember streaks & sparks bursting outward through the soot frame
      for (let i = 0; i < 24; i++) {
        const a = (i / 24) * TAU + (rnd() - 0.5) * 0.22;
        const r0 = R * (0.28 + rnd() * 0.26);
        const r1 = r0 + R * (0.14 + rnd() * 0.26);
        ctx.strokeStyle = i % 3 === 0 ? '#fff3c4' : '#ff6a18';
        ctx.lineWidth = i % 3 === 0 ? 2.2 : 1.3;
        ctx.beginPath();
        ctx.moveTo(cx + Math.cos(a) * r0, cy + Math.sin(a) * r0);
        ctx.lineTo(cx + Math.cos(a) * Math.min(R * 0.96, r1), cy + Math.sin(a) * Math.min(R * 0.96, r1));
        ctx.stroke();
      }
    },

    // Crisp faceted high-contrast ember spark (deep ember-red outer, burnt-orange body, tiny white-yellow core).
    'ember-flake'(ctx, w, h, p, rnd, pal) {
      const cx = w / 2, cy = h / 2, R = w * 0.44;
      ctx.fillStyle = '#9e1c07';
      ctx.beginPath();
      ctx.moveTo(cx + R, cy);
      ctx.lineTo(cx, cy - R * 0.40);
      ctx.lineTo(cx - R * 0.88, cy);
      ctx.lineTo(cx, cy + R * 0.40);
      ctx.closePath();
      ctx.fill();

      ctx.fillStyle = '#eb5814';
      ctx.beginPath();
      ctx.moveTo(cx + R * 0.72, cy);
      ctx.lineTo(cx, cy - R * 0.24);
      ctx.lineTo(cx - R * 0.60, cy);
      ctx.lineTo(cx, cy + R * 0.24);
      ctx.closePath();
      ctx.fill();

      ctx.fillStyle = '#fff5d1';
      ctx.beginPath();
      ctx.moveTo(cx + R * 0.36, cy);
      ctx.lineTo(cx, cy - R * 0.11);
      ctx.lineTo(cx - R * 0.28, cy);
      ctx.lineTo(cx, cy + R * 0.11);
      ctx.closePath();
      ctx.fill();
    },

    // Phase 1 Implosion: Dark carbonized charcoal/soot flake with deep smoldering ember rim.
    'charcoal-flake'(ctx, w, h, p, rnd, pal) {
      const cx = w / 2, cy = h / 2, R = w * 0.40;
      const pts = [];
      for (let i = 0; i < 6; i++) {
        const a = (i / 6) * TAU + (rnd() - 0.5) * 0.42;
        const r = R * (0.62 + rnd() * 0.38);
        pts.push([cx + Math.cos(a) * r, cy + Math.sin(a) * r]);
      }
      ctx.fillStyle = '#120a08';
      ctx.beginPath();
      pts.forEach(([x, y], k) => k ? ctx.lineTo(x, y) : ctx.moveTo(x, y));
      ctx.closePath();
      ctx.fill();
      ctx.fillStyle = '#291f1a';
      ctx.beginPath();
      ctx.moveTo(cx, cy);
      ctx.lineTo(pts[0][0], pts[0][1]);
      ctx.lineTo(pts[1][0], pts[1][1]);
      ctx.closePath();
      ctx.fill();
      ctx.strokeStyle = '#b82808';
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      ctx.moveTo(pts[0][0], pts[0][1]);
      ctx.lineTo(pts[1][0], pts[1][1]);
      ctx.stroke();
    },

    // Micro-atlas debris: heavy chiseled volcanic basalt chunk with optional recessed internal magma crack (not neon).
    'volcanic-chunk'(ctx, w, h, p, rnd, pal) {
      const cx = w / 2, cy = h / 2, R = Math.min(w, h) * 0.42;
      const n = 5 + Math.floor(rnd() * 2);
      const pts = [];
      for (let i = 0; i < n; i++) {
        const a = (i / n) * TAU + (rnd() - 0.5) * 0.42;
        const r = R * (0.66 + rnd() * 0.34);
        pts.push([cx + Math.cos(a) * r, cy + Math.sin(a) * r]);
      }
      // Dark soot base stone
      ctx.fillStyle = '#140e0c';
      ctx.beginPath();
      pts.forEach(([x, y], k) => k ? ctx.lineTo(x, y) : ctx.moveTo(x, y));
      ctx.closePath();
      ctx.fill();
      // Mid basalt facet
      ctx.fillStyle = '#2d231e';
      ctx.beginPath();
      ctx.moveTo(cx - R * 0.1, cy - R * 0.1);
      ctx.lineTo(pts[0][0], pts[0][1]);
      ctx.lineTo(pts[1][0], pts[1][1]);
      ctx.lineTo(pts[2][0], pts[2][1]);
      ctx.closePath();
      ctx.fill();
      // Lit top rock bevel
      ctx.fillStyle = '#473a32';
      ctx.beginPath();
      ctx.moveTo(cx - R * 0.1, cy - R * 0.1);
      ctx.lineTo(pts[0][0], pts[0][1]);
      ctx.lineTo(pts[1][0], pts[1][1]);
      ctx.closePath();
      ctx.fill();
      ctx.strokeStyle = '#635248';
      ctx.lineWidth = 1.2;
      ctx.beginPath();
      ctx.moveTo(pts[0][0], pts[0][1]);
      ctx.lineTo(pts[1][0], pts[1][1]);
      ctx.stroke();
      if (p.molten) {
        // Recessed dark fracture with deep crimson/orange internal magma glow
        ctx.strokeStyle = '#090403';
        ctx.lineWidth = 3.2;
        ctx.beginPath();
        ctx.moveTo(pts[1][0], pts[1][1]);
        ctx.lineTo(cx, cy);
        ctx.lineTo(pts[3][0], pts[3][1]);
        ctx.stroke();
        ctx.strokeStyle = '#a81e07';
        ctx.lineWidth = 1.8;
        ctx.stroke();
        ctx.strokeStyle = '#eb5814';
        ctx.lineWidth = 0.9;
        ctx.beginPath();
        ctx.moveTo(cx - (cx - pts[1][0]) * 0.45, cy - (cy - pts[1][1]) * 0.45);
        ctx.lineTo(cx, cy);
        ctx.stroke();
      }
    },
  };

  // Deterministic 2D value noise + 3-octave fBM for organic flame tongues, soot wisps, and volcanic rock grain.
  function hash2(ix, iy, seed) {
    let h = Math.imul(ix, 374761393) ^ Math.imul(iy, 668265263) ^ Math.imul(seed, 1442695041);
    h = Math.imul(h ^ (h >>> 13), 1274126177);
    return ((h ^ (h >>> 16)) >>> 0) / 4294967295;
  }
  function vnoise2(x, y, seed) {
    const ix = Math.floor(x), iy = Math.floor(y);
    const fx = x - ix, fy = y - iy;
    const ux = fx * fx * (3 - 2 * fx), uy = fy * fy * (3 - 2 * fy);
    const a = hash2(ix, iy, seed);
    const b = hash2(ix + 1, iy, seed);
    const c = hash2(ix, iy + 1, seed);
    const d = hash2(ix + 1, iy + 1, seed);
    return a + (b - a) * ux + (c - a) * uy + (a - b - c + d) * ux * uy;
  }
  function fbm2(x, y, seed) {
    return (
      0.55 * vnoise2(x, y, seed) +
      0.30 * vnoise2(x * 2.03, y * 2.03, seed + 17) +
      0.15 * vnoise2(x * 4.07, y * 4.07, seed + 37)
    );
  }

  // Deterministic directional lava fissure geometry shared between normal-blend rock trench and additive molten veins.
  function directionalFissureTree(seed, w, h, branchCount) {
    const rnd = mulberry(seed);
    const cy = h / 2;
    const spine = [];
    const trenchUpper = [];
    const trenchLower = [];
    const outerUpper = [];
    const outerLower = [];
    const steps = 18;
    for (let i = 0; i <= steps; i++) {
      const u = i / steps;
      const x = w * (0.06 + u * 0.88);
      const env = Math.sin(u * Math.PI);
      const kink = i === 0 || i === steps ? 0 : (rnd() - 0.5) * h * 0.11 * (0.4 + 0.6 * env);
      const sy = cy + kink;
      const halfTrench = (3 + 16 * env) * (0.75 + rnd() * 0.45);
      const halfOuter = (14 + h * 0.34 * env) * (0.72 + rnd() * 0.42);
      spine.push([x, sy]);
      trenchUpper.push([x, sy - halfTrench]);
      trenchLower.push([x, sy + halfTrench]);
      outerUpper.push([x, sy - halfOuter]);
      outerLower.push([x, sy + halfOuter]);
    }
    const outerHull = [...outerUpper, ...outerLower.reverse()];
    const branches = [];
    for (let i = 0; i < branchCount; i++) {
      const idx = 2 + Math.floor(rnd() * (steps - 4));
      const [sx, sy] = spine[idx];
      const side = i % 2 === 0 ? -1 : 1;
      let a = side * (0.48 + rnd() * 0.85) + (rnd() - 0.5) * 0.35;
      let px = sx, py = sy;
      const pts = [[px, py]];
      const segs = 3 + Math.floor(rnd() * 3);
      for (let s = 0; s < segs; s++) {
        const len = 14 + rnd() * 24;
        a += (rnd() - 0.5) * 0.42;
        px += Math.cos(a) * len;
        py += Math.sin(a) * len;
        pts.push([px, py]);
      }
      branches.push({ pts, w: 0.6 + rnd() * 0.55 });
    }
    return { spine, trenchUpper, trenchLower, outerHull, branches };
  }

  window.V23_ATLAS_KINDS = { kinds, mulberry };
})();
