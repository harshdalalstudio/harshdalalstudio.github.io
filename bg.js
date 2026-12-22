// Background: black. Around the cursor, fine-pen contour lines
// (like a hand-inked topographic map) glow neon blue and fade back into the black.
// Plain WebGL, one full-screen shader.
(() => {
  const canvas = document.querySelector('.relief');
  if (!canvas) return;
  const gl = canvas.getContext('webgl', { antialias: false, alpha: false, powerPreference: 'low-power' });
  if (!gl) { canvas.remove(); return; }
  const reduceMotion = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const touch = matchMedia('(hover: none)').matches;
  const deriv = gl.getExtension('OES_standard_derivatives');

  const vert = `attribute vec2 p; void main(){ gl_Position = vec4(p, 0., 1.); }`;
  const frag = `
${deriv ? '#extension GL_OES_standard_derivatives : enable\n#define HAS_DERIV' : ''}
precision highp float;
uniform vec2 uRes;
uniform vec2 uCur;       // cursor, 0..1
uniform float uTime;
uniform float uScroll;   // pixels scrolled / viewport height
uniform float uInk;      // ink strength (lighter on touch screens)
uniform float uPx;       // canvas pixels per CSS pixel
uniform float uOff;      // home only: canvas pixels the hero has scrolled up

float hash(vec2 p){ p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
float noise(vec2 p){
  vec2 i = floor(p), f = fract(p);
  vec2 u = f * f * (3. - 2. * f);
  return mix(mix(hash(i), hash(i + vec2(1, 0)), u.x), mix(hash(i + vec2(0, 1)), hash(i + vec2(1, 1)), u.x), u.y);
}

// Terrain the contours follow: hills and valleys at a small scale.
float terrain(vec2 p){
  vec2 w = vec2(noise(p * .7 + 3.1), noise(p * .7 + 9.7)) - .5;
  vec2 q = p + w * .9;
  return noise(q) * .62 + noise(q * 2.1 + 5.) * .28 + noise(q * 4.3 + 11.) * .1;
}

void main(){
  float aspect = uRes.x / uRes.y;
  vec2 uv = gl_FragCoord.xy / uRes;
  vec2 sp = vec2(uv.x * aspect, uv.y);
  vec3 paper = vec3(0.);     // the page colour
  vec3 col = paper;

  vec2 cp = vec2(uCur.x * aspect, uCur.y);
  float dist = length(sp - cp);
  // Soft, slightly uneven edge to the revealed area.
  float reveal = 1. - smoothstep(.08, .34, dist + (noise(sp * 8. + uTime * .15) - .5) * .05);
  if (uOff > 0.) reveal *= 1. - smoothstep(uOff - .22 * uRes.y, uOff, gl_FragCoord.y); // fade in below the opening, whose lines are typed

  if (reveal > .002) {
    vec2 p = sp * 2.6 + vec2(0., -uScroll * 1.4);   // drifts with the page
    float topo = terrain(p);
    const float LEVELS = 34.;
    // A fine pen wavers only a little.
    float v = topo * LEVELS + (noise(sp * 120.) - .5) * .04;
    float idx = floor(v);
    float f = abs(fract(v) - .5);
    #ifdef HAS_DERIV
      float px = fwidth(v);
    #else
      float px = .02;
    #endif
    float d = f / max(px, 1e-4);           // distance to the line, in canvas pixels
    // Fine nib: under a pixel wide, a touch heavier every fifth line, slight pressure change.
    float press = .8 + .4 * noise(p * 3. + idx * 1.7);
    float w = (mod(idx, 5.) == 0. ? .95 : .6) * press * uPx;
    float ink = 1. - smoothstep(w * .5, w * .5 + .8 * uPx, d);
    // Ink skips now and then, as a pen does on paper.
    ink *= mix(.55, 1., smoothstep(.1, .3, noise(p * vec2(30., 10.) + idx * 3.1)));
    vec3 inkCol = vec3(.13, .56, 1.);      // neon blue
    float halo = exp(-d / (2.2 * uPx)) * .22;   // tight glow that hugs each line
    col += (inkCol * (ink + halo) + vec3(.25) * ink * reveal) * reveal * uInk;
  }
  gl_FragColor = vec4(col, 1.);
}`;

  const heroInk = document.querySelector('.hero') && (window.INK = { frag, x: .7, y: .65, t: 0, ink: touch ? .45 : .95 });

  const sh = (t, s) => { const o = gl.createShader(t); gl.shaderSource(o, s); gl.compileShader(o); return o; };
  const prog = gl.createProgram();
  gl.attachShader(prog, sh(gl.VERTEX_SHADER, vert));
  gl.attachShader(prog, sh(gl.FRAGMENT_SHADER, frag));
  gl.linkProgram(prog);
  if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) { canvas.remove(); return; }
  gl.useProgram(prog);
  const buf = gl.createBuffer();
  gl.bindBuffer(gl.ARRAY_BUFFER, buf);
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
  const loc = gl.getAttribLocation(prog, 'p');
  gl.enableVertexAttribArray(loc);
  gl.vertexAttribPointer(loc, 2, gl.FLOAT, false, 0, 0);
  const U = n => gl.getUniformLocation(prog, n);
  const uRes = U('uRes'), uCur = U('uCur'), uTime = U('uTime'), uScroll = U('uScroll'), uInk = U('uInk'), uPx = U('uPx'), uOff = U('uOff');

  // Full resolution so the pen lines stay crisp.
  function resize() {
    const pr = Math.min(devicePixelRatio || 1, 2);
    canvas.width = Math.round(innerWidth * pr);
    canvas.height = Math.round(innerHeight * pr);
    gl.viewport(0, 0, canvas.width, canvas.height);
    gl.uniform2f(uRes, canvas.width, canvas.height);
    gl.uniform1f(uPx, pr);
    if (reduceMotion) draw(0);
  }

  const rest = heroInk ? .55 : .2; // category pages keep the lines low, away from the intro text
  const target = { x: .7, y: heroInk ? .65 : rest }, cur = { ...target };
  let lastMove = 0;
  addEventListener('pointermove', e => {
    target.x = e.clientX / innerWidth;
    target.y = 1 - e.clientY / innerHeight;
    lastMove = performance.now();
    if (reduceMotion) draw(0);
  }, { passive: true });

  let visible = true;
  document.addEventListener('visibilitychange', () => { visible = !document.hidden; });

  const hero = document.querySelector('.hero');
  function draw(t) {
    // Phones (no cursor): the revealed patch drifts slowly on its own.
    if (touch || (!reduceMotion && performance.now() - lastMove > 4000)) {
      target.x = .5 + Math.cos(t * .00025) * .35;
      target.y = rest + Math.sin(t * .00031) * (heroInk ? .3 : .12);
    }
    const k = reduceMotion ? 1 : .12;
    cur.x += (target.x - cur.x) * k;
    cur.y += (target.y - cur.y) * k;
    const past = hero ? Math.max(0, -hero.getBoundingClientRect().top) / innerHeight : 0; // how far the pinned opening has left
    if (heroInk) {   // the home scene types the same lines behind the bouquet
      heroInk.x = cur.x; heroInk.y = cur.y; heroInk.t = reduceMotion ? 0 : t / 1000;
      if (!past && hero.classList.contains('has-3d')) return;
    }
    gl.uniform2f(uCur, cur.x, cur.y);
    gl.uniform1f(uTime, reduceMotion ? 0 : t / 1000);
    gl.uniform1f(uScroll, scrollY / innerHeight);
    gl.uniform1f(uOff, hero && hero.classList.contains('has-3d') ? past * canvas.height : 0);
    const quiet = heroInk ? Math.min(1, past * 1.4) : 1; // full strength only behind the opening
    gl.uniform1f(uInk, touch ? .45 - quiet * .15 : .95 - quiet * .57);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
  }

  resize();
  addEventListener('resize', resize);
  if (reduceMotion) {
    addEventListener('scroll', () => draw(0), { passive: true });
    draw(0);
  } else {
    (function loop(t) { if (visible) draw(t); requestAnimationFrame(loop); })(0);
  }
  document.documentElement.classList.add('has-relief');
})();
