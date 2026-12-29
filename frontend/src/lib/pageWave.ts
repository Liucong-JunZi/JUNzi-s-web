// One fragment per tile. The browser scales the small transparent layer with
// nearest-neighbour sampling while the view transition reveals the new page.
const vertex = `#version 300 es
void main() {
  vec2 corner = vec2(gl_VertexID == 1 ? 2. : 0., gl_VertexID == 2 ? 2. : 0.);
  gl_Position = vec4(2. * corner - 1., 0., 1.);
}`;
const fragment = `#version 300 es
precision highp float;
uniform vec2 origin, tile;
uniform float radius;
out vec4 pixel;
void main() {
  vec2 v = gl_FragCoord.xy * tile - origin;
  float angle = atan(v.y, v.x);
  float seed = fract(52.982 * fract(dot(gl_FragCoord.xy, vec2(.06711, .00584))));
  float peak = pow(.5 + .5 * cos(5. * angle + 1.5708), 4.);
  float offset = length(v) - radius;
  float spread = 32. + 56. * peak;
  float band = 1. - smoothstep(0., spread, abs(offset));
  float alpha = band * step(seed, .18 + .73 * band);
  vec3 ink = mix(vec3(.23, .48, .97), vec3(.38, .94, 1.), seed + peak * .26);
  pixel = vec4(ink * alpha, alpha);
}`;

function makePixels(x: number, y: number) {
  const canvas = document.createElement('canvas');
  const size = innerWidth < 640 ? 5 : 8;
  canvas.width = Math.ceil(innerWidth / size);
  canvas.height = Math.ceil(innerHeight / size);
  const gl = canvas.getContext('webgl2', { antialias: false, failIfMajorPerformanceCaveat: true });
  if (!gl) return;
  const release = () => {
    canvas.remove();
    gl.getExtension('WEBGL_lose_context')?.loseContext();
  };
  const program = gl.createProgram();
  if (!program) return release();
  for (const [type, source] of [[gl.VERTEX_SHADER, vertex], [gl.FRAGMENT_SHADER, fragment]] as const) {
    const shader = gl.createShader(type);
    if (!shader) return release();
    gl.shaderSource(shader, source);
    gl.compileShader(shader);
    gl.attachShader(program, shader);
    gl.deleteShader(shader);
  }
  gl.linkProgram(program);
  if (!gl.getProgramParameter(program, gl.LINK_STATUS)) return release();
  gl.useProgram(program);
  gl.uniform2f(gl.getUniformLocation(program, 'origin'), x, innerHeight - y);
  gl.uniform2f(gl.getUniformLocation(program, 'tile'), innerWidth / canvas.width, innerHeight / canvas.height);
  const radius = gl.getUniformLocation(program, 'radius');
  canvas.className = 'page-pixels';
  canvas.setAttribute('aria-hidden', 'true');
  document.body.append(canvas);
  return {
    draw(r: number) {
      gl.uniform1f(radius, r);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
    },
    release,
  };
}

let interrupt: (() => void) | undefined;

export function revealPage(x: number, y: number, navigate: () => void) {
  if (interrupt) {
    interrupt();
    navigate();
    return;
  }
  const root = document.documentElement;
  const reach = Math.hypot(Math.max(x, innerWidth - x), Math.max(y, innerHeight - y));
  let pixels: ReturnType<typeof makePixels>;
  let frame = 0;
  let reveal: Animation | undefined;
  let superseded = false;
  root.dataset.pageWave = '';
  const transition = document.startViewTransition(() => {
    // A skipped transition still runs its update callback, possibly after a second click.
    if (superseded) return;
    navigate();
    pixels = makePixels(x, y);
  });
  interrupt = () => {
    superseded = true;
    transition.skipTransition();
  };
  const preference = matchMedia('(prefers-reduced-motion: reduce)');
  const skip = () => transition.skipTransition();
  preference.addEventListener('change', skip);
  const cleanup = () => {
    cancelAnimationFrame(frame);
    preference.removeEventListener('change', skip);
    reveal?.cancel();
    pixels?.release();
    delete root.dataset.pageWave;
    interrupt = undefined;
  };
  transition.finished.then(cleanup, cleanup);
  transition.ready.then(() => {
    const duration = 520;
    reveal = root.animate({
      clipPath: [0, reach].map(r => `circle(${r}px at ${x}px ${y}px)`),
    }, { duration, fill: 'both', easing: 'ease-out', pseudoElement: '::view-transition-new(root)' });
    const tick = () => {
      const progress = reveal?.effect?.getComputedTiming().progress ?? 1;
      pixels?.draw(progress * reach);
      if (progress < 1) frame = requestAnimationFrame(tick);
    };
    if (pixels) tick();
  }).catch(skip);
}
