// One building from the Hoi An Quarter pack, drawn from the pictures every prop ships with: colour (with and without the roof), surface
// direction, depth and shadow, in eight views. The light follows the pointer; the eight views lie in one sheet of four by two.
const COLS = 4, VIEWS = 8;

const vertex = 'attribute vec2 p; varying vec2 at; void main() { at = vec2(p.x, 1.0 - p.y); gl_Position = vec4(p * 2.0 - 1.0, 0.0, 1.0); }';
const fragment = `precision highp float;
varying vec2 at;
uniform sampler2D full, open, surface, aux;
uniform vec2 cell, light;
uniform float roof, mode, ratio;
void main() {
  vec2 uv = (cell + at) / vec2(4.0, 2.0);
  vec4 a = mix(texture2D(open, uv), texture2D(full, uv), roof);
  vec3 body = a.a > 0.004 ? a.rgb / a.a : vec3(0.0), more = texture2D(aux, uv).rgb;
  // Under a lifted roof the pack has no surface picture, so the rooms take the light evenly.
  float bare = (1.0 - roof) * smoothstep(0.3, 0.7, more.b);
  vec3 n = normalize(mix(texture2D(surface, uv).xyz * 2.0 - 1.0, vec3(0.0, 0.5, 0.86), bare));
  vec3 shown;
  if (mode < 0.5) {
    vec3 way = vec3((light.x - at.x) * ratio, at.y - light.y, 0.3);
    float far = length(way), lamp = max(dot(n, way / far), 0.0) * 1.0 / (0.35 + far * far * 3.2);
    float sky = 0.5 + 0.5 * dot(n, normalize(vec3(-0.35, 0.8, 0.5)));
    shown = body * (vec3(0.20, 0.27, 0.33) * (0.45 + 0.9 * sky) + vec3(1.35, 0.96, 0.56) * lamp);
    shown = shown / (0.82 + 0.3 * shown);
  } else if (mode < 1.5) shown = body;
  else if (mode < 2.5) shown = n * 0.5 + 0.5;
  else shown = vec3(1.0 - more.r) * 1.15;
  vec2 rim = smoothstep(vec2(0.0), vec2(0.16, 0.05), min(at, 1.0 - at));
  float shade = mode < 1.5 ? more.g * 0.5 * rim.x * rim.y : 0.0;
  // Premultiplied: the building over its shadow on the ground.
  gl_FragColor = vec4(shown * a.a, a.a + shade * (1.0 - a.a));
}`;

export const shaders = { vertex, fragment };

const picture = async (src: string) => { const i = new Image(); i.src = src; await i.decode(); return i; };

export async function open(host: HTMLElement, desk: HTMLFormElement) {
  const room = host.querySelector<HTMLElement>('.room')!, still = room.querySelector('img')!;
  const canvas = document.createElement('canvas'), gl = canvas.getContext('webgl', { premultipliedAlpha: true, antialias: false });
  if (!gl) return;
  const { full, open: bare, normal, aux } = host.dataset as Record<string, string>;
  const sheets = await Promise.all([full, bare, normal, aux].map(picture));
  const w = sheets[0].naturalWidth / COLS, h = sheets[0].naturalHeight / (VIEWS / COLS);
  canvas.width = w; canvas.height = h; canvas.setAttribute('role', 'img'); canvas.setAttribute('aria-label', still.alt);

  const program = gl.createProgram()!;
  for (const [kind, text] of [[gl.VERTEX_SHADER, vertex], [gl.FRAGMENT_SHADER, fragment]] as const) { const s = gl.createShader(kind)!; gl.shaderSource(s, text); gl.compileShader(s); gl.attachShader(program, s); }
  gl.linkProgram(program); if (!gl.getProgramParameter(program, gl.LINK_STATUS)) return;
  gl.useProgram(program); gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer()); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([0, 0, 1, 0, 0, 1, 1, 1]), gl.STATIC_DRAW);
  const corner = gl.getAttribLocation(program, 'p'); gl.enableVertexAttribArray(corner); gl.vertexAttribPointer(corner, 2, gl.FLOAT, false, 0, 0);
  const at = (name: string) => gl.getUniformLocation(program, name);
  sheets.forEach((image, i) => {
    gl.activeTexture(gl.TEXTURE0 + i); gl.bindTexture(gl.TEXTURE_2D, gl.createTexture()); gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, i < 2);
    for (const [k, v] of [[gl.TEXTURE_MIN_FILTER, gl.LINEAR], [gl.TEXTURE_MAG_FILTER, gl.LINEAR], [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE]]) gl.texParameteri(gl.TEXTURE_2D, k, v);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, image); gl.uniform1i(at(['full', 'open', 'surface', 'aux'][i]), i);
  });
  gl.viewport(0, 0, w, h); gl.uniform1f(at('ratio'), w / h);

  let view = 1, x = 0.3, y = 0.42, queued = false;
  const roof = desk.querySelector<HTMLInputElement>('[role=switch]')!, said = desk.querySelector('[data-view]')!;
  const draw = () => {
    queued = false;
    gl.uniform2f(at('cell'), view % COLS, Math.floor(view / COLS)); gl.uniform2f(at('light'), x, y); gl.uniform1f(at('roof'), roof.checked ? 1 : 0);
    gl.uniform1f(at('mode'), Number(new FormData(desk).get('hall'))); gl.clearColor(0, 0, 0, 0); gl.clear(gl.COLOR_BUFFER_BIT); gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
  };
  const ask = () => { if (!queued) { queued = true; requestAnimationFrame(draw); } };
  const turn = (by: number) => { view = (view + by + VIEWS) % VIEWS; said.textContent = `${view + 1} / ${VIEWS}`; ask(); };
  const carry = (e: PointerEvent) => { const r = canvas.getBoundingClientRect(); x = (e.clientX - r.left) / r.width; y = (e.clientY - r.top) / r.height; ask(); };
  canvas.addEventListener('pointermove', carry, { passive: true }); canvas.addEventListener('pointerdown', carry, { passive: true });
  canvas.addEventListener('webglcontextlost', () => { canvas.replaceWith(still); desk.hidden = true; });
  desk.addEventListener('change', ask); desk.addEventListener('submit', e => e.preventDefault());
  desk.addEventListener('click', e => { const b = (e.target as Element).closest<HTMLElement>('[data-turn]'); if (b) turn(Number(b.dataset.turn)); });
  turn(0); draw(); still.replaceWith(canvas); desk.hidden = false;
}
