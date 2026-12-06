import { Texture } from 'pixi.js';

function canvas(w: number, h: number): [HTMLCanvasElement, CanvasRenderingContext2D] {
  const c = document.createElement('canvas');
  c.width = w * 3;
  c.height = h * 3;
  const ctx = c.getContext('2d')!; ctx.scale(3, 3);
  return [c, ctx];
}

function figurePainter(ctx: CanvasRenderingContext2D) {
  const shade = (x: number, y: number, width: number, light: string, mid: string, dark: string) => {
    const g = ctx.createLinearGradient(x, y, x + width, y + width * 0.28);
    g.addColorStop(0, light); g.addColorStop(0.4, mid); g.addColorStop(1, dark);
    return g;
  };
  const shape = (path: string, fill: string | CanvasGradient, edge = '#242431', width = 0.9) => {
    const p = new Path2D(path);
    ctx.fillStyle = fill; ctx.fill(p);
    ctx.strokeStyle = edge; ctx.lineWidth = width; ctx.stroke(p);
  };
  const line = (path: string, color: string, width = 0.7) => {
    ctx.strokeStyle = color; ctx.lineWidth = width; ctx.stroke(new Path2D(path));
  };
  ctx.lineJoin = 'round'; ctx.lineCap = 'round';
  return { shade, shape, line };
}

export function dummyTexture() {
  const [c, ctx] = canvas(80, 120);
  const { shade, shape, line } = figurePainter(ctx);
  const wood = shade(29, 19, 25, '#f0cc8d', '#b78650', '#6b4936');
  const iron = shade(28, 25, 27, '#a9b3b6', '#626e79', '#37404d');
  const peg = shade(40, 40, 26, '#e9c18b', '#b08050', '#70503b');
  // Low mortised stand, with two splayed feet and visible top bevels.
  shape('M20 105 L58 105 L65 113 L60 117 L16 113Z', shade(16, 104, 48, '#b99c74', '#7e6550', '#453e38'));
  shape('M25 101 L31 100 L51 114 L46 118 L21 108Z', shade(21, 101, 30, '#d2b48b', '#907155', '#504236'));
  line('M18 109 L58 113 L62 112 M25 103 L48 115', '#d1ad79', 0.8);
  shape('M33 88 L48 88 L48 110 Q41 114 32 109Z', wood);
  // Continuous lathed post, not a humanoid torso.
  shape('M29 24 Q40 17 52 24 L52 95 Q42 101 29 95Z', wood);
  line('M31 28 L31 92', '#f4d69b', 1.1);
  for (let i = 0; i < 7; i++) {
    const x = 33 + i * 2.5;
    line(`M${x} 29 C${x - 3} 46 ${x + 3} 49 ${x} 64 S${x - 2} 83 ${x} 94`, i % 2 ? '#c89b66' : '#89603f', 0.45);
  }
  shape('M29 24 C29 18 52 18 52 24 C52 30 29 30 29 24Z', '#d9b47b');
  for (const r of [3, 6, 9]) {
    ctx.strokeStyle = '#9b764d'; ctx.lineWidth = 0.55;
    ctx.beginPath(); ctx.ellipse(40.5, 24, r, r * 0.29, 0, 0, Math.PI * 2); ctx.stroke();
  }
  line('M41 24 L47 22 L49 22', '#79573d', 0.6);
  // Forged bands with reflected sky light and individual rivets.
  for (const y of [31, 81]) {
    shape(`M29 ${y} Q40 ${y + 4} 52 ${y} L52 ${y + 5} Q41 ${y + 9} 29 ${y + 5}Z`, iron);
    line(`M30 ${y + 1} Q40 ${y + 4} 51 ${y + 1}`, '#c2bda9', 0.65);
    for (const x of [32, 47]) { ctx.fillStyle = '#d3cbb4'; ctx.beginPath(); ctx.arc(x, y + 3.5, 0.8, 0, Math.PI * 2); ctx.fill(); }
  }
  // Two upper striking arms, one lower arm, and an angled low leg.
  shape('M33 44 L17 38 L9 41 L11 47 L32 51Z', peg);
  shape('M44 43 L65 34 L71 36 L70 42 L48 51Z', peg);
  shape('M40 60 L64 61 L68 65 L65 70 L40 68Z', peg);
  line('M13 42 L29 47 M49 46 L66 38 M45 63 L63 65', '#f6d9a4', 1);
  shape('M38 88 L48 87 L59 98 L65 99 L67 104 L61 107 L53 103Z', peg);
  line('M43 90 L57 101 L63 102', '#e4bc87', 0.9);
  // Peg end grain and socket shadows make the arms read as solid cylinders.
  for (const [x, y, rx, ry] of [[11, 44, 2.7, 3.4], [69, 38, 2.6, 3.5], [65, 65, 2.8, 3.8]]) {
    ctx.fillStyle = '#d6af77'; ctx.strokeStyle = '#715039'; ctx.lineWidth = 0.7;
    ctx.beginPath(); ctx.ellipse(x, y, rx, ry, -0.2, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
    line(`M${x - 0.8} ${y - 1.6} Q${x + 1.6} ${y} ${x - 0.5} ${y + 1.7}`, '#987044', 0.5);
  }
  for (let i = 0; i < 5; i++) line(`M30 ${72 + i * 1.45} Q40 ${76 + i * 1.45} 51 ${72 + i * 1.45}`, i % 2 ? '#e4c392' : '#8e704f', 1);
  line('M34 54 L38 57 M35 57 L39 60 M46 53 L43 56 M35 69 L38 70 M44 91 L46 94', '#f2d5a1', 0.8);
  line('M36 54 L39 56 M44 57 L46 55 M33 91 L35 86', '#79523c', 0.6);
  return Texture.from(c);
}
