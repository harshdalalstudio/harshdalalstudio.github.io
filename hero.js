// Home scene: a bouquet drawn in text characters. One large flower for each kind of work.
//   opening screen: the stems grow, still in bud, while the page loads
//   hero:           the flowers open; scrolling turns the bouquet once while the hero stays pinned
// Drag to turn it. Point at a flower to light it up, click it to open its page.
// How: the bouquet is a small 3D scene rendered two pixels per character (brightness, which set of characters, which flower),
// then a second pass swaps every cell for a character of matching weight.
import * as THREE from 'three';

const hero = document.querySelector('.hero'), track = hero.parentElement;
const canvas = document.querySelector('.hero-canvas'), label = document.querySelector('.hero-label');
const reduceMotion = matchMedia('(prefers-reduced-motion: reduce)').matches;
const report = p => dispatchEvent(new CustomEvent('hero:progress', { detail: p }));
const WORK = JSON.parse(document.getElementById('cards').textContent), COUNT = WORK.length, STEP = Math.PI * 2 / COUNT;

let renderer;
try {
  renderer = new THREE.WebGLRenderer({ canvas, powerPreference: 'high-performance' });
} catch (e) {
  document.documentElement.classList.add('no-3d');
  report(1); // no WebGL: name, buttons and categories still work
  throw e;
}
renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
renderer.setClearColor(0x000000, 1);
renderer.autoClear = false;

const scene = new THREE.Scene(), garden = new THREE.Scene(), bouquet = new THREE.Group();
garden.add(bouquet);
const camera = new THREE.PerspectiveCamera(35, 1, 0.1, 100);
camera.position.z = 8;

// ---------- Characters: one row per material, light to heavy ----------
const SETS = [
  ' .:-+xo%8@@@', // 0 rose
  ' .:-=+**ooO0', // 1 cherry blossom
  ' .:;+xX%###H', // 2 dahlia
  ' .:-+*%%%&&&', // 3 sunflower
  ' .:~-=+++***', // 4 lily
  " .`':;|/\\\\||", // 5 leaves and stems
  ' ..--::==+++', // 6 paper
  ' ♥♥♥♥♥♥♥♥♥♥♥', // 7 hearts
  ' .::**ooo**+', // 8 small filler flowers
  ' ..::ooo@@@@', // 9 flower centres
  ' -/|\\', // 10 contour lines behind the flowers
  ' .:-=+tTYY##', // 11 anemone
];
const GLYPHS = 12;

// ---------- Contour lines behind the flowers: same terrain as bg.js, typed on the flowers' character grid ----------
const grid = { uCell: { value: new THREE.Vector2() }, uAtlas: { value: null } };
const LINES = 10; // the row of SETS that holds - / | \
const ink = window.INK && new THREE.Mesh(new THREE.PlaneGeometry(2, 2), new THREE.ShaderMaterial({
  uniforms: { ...grid, uRes: { value: new THREE.Vector2() }, uCur: { value: new THREE.Vector2() }, uTime: { value: 0 }, uScroll: { value: 0 }, uInk: { value: window.INK.ink }, uPx: { value: renderer.getPixelRatio() }, uOff: { value: 0 } },
  depthWrite: false,
  vertexShader: 'void main(){ gl_Position = vec4(position.xy, .9999, 1.); }',
  fragmentShader: window.INK.frag.split('void main')[0].replace(/#(extension|define).*\n?/g, '').replace('precision highp float;', '') + `
    uniform vec2 uCell; uniform sampler2D uAtlas;
    float level(vec2 px){ return terrain(px / uRes.y * 2.6 + vec2(0., -uScroll * 1.4)) * 17.; }
    void main(){
      gl_FragColor = vec4(0., 0., 0., 1.);
      vec2 f = fract(gl_FragCoord.xy / uCell), c = (floor(gl_FragCoord.xy / uCell) + .5) * uCell + vec2(0., uOff);
      vec2 sp = c / uRes.y;
      float reveal = 1. - smoothstep(.1, .4, length(sp - uCur * vec2(uRes.x / uRes.y, 1.)) + (noise(sp * 8. + uTime * .15) - .5) * .05);
      reveal *= smoothstep(0., .22, gl_FragCoord.y / uRes.y); // fades out where the page's pen lines begin
      if (reveal < .02) return;
      float v = level(c);
      vec2 g = vec2(level(c + vec2(uCell.x, 0.)), level(c + vec2(0., uCell.y))) - v; // change per character
      if (abs(fract(v) - .5) > .5 * max(abs(g.x), abs(g.y))) return;                 // no line through this character
      vec2 t = vec2(-g.y / uCell.y, g.x / uCell.x);                                  // the way the line runs
      float slope = abs(t.y) / max(abs(t.x), 1e-6);
      float glyph = slope < .45 ? 1. : slope > 2.6 ? 3. : t.x * t.y > 0. ? 2. : 4.;
      float on = texture2D(uAtlas, vec2((glyph + f.x) / ${GLYPHS}., 1. - (${LINES}. + 1. - f.y) / ${SETS.length}.)).r;
      gl_FragColor.rgb = vec3(.13, .36, .78) * on * reveal * uInk;
    }`,
}));
if (ink) { ink.frustumCulled = false; ink.renderOrder = -1; scene.add(ink); }

// ---------- Bouquet ----------
let seed = 7;
const rnd = (a = 0, b = 1) => { seed = (seed * 16807) % 2147483647; return a + (b - a) * seed / 2147483647; };
const V = (x, y, z) => new THREE.Vector3(x, y, z);
const petals = { aP: [], aA: [], aB: [], aHead: [], aAxis: [], aKind: [], index: [] };
// One petal: a strip that bends away from the flower's axis. tilt is its angle from the axis, shut and open.
function petal(head, axis, set, id, { az, len, wide, base = 0, shut, open, bend = 0, shade = 1 }) {
  const NT = 9, NS = 4, o = petals.aP.length / 2;
  for (let i = 0; i <= NT; i++) for (let j = 0; j <= NS; j++) {
    petals.aP.push(i / NT, j / NS * 2 - 1); petals.aA.push(az, len, wide, base); petals.aB.push(shut, open, bend, shade);
    petals.aHead.push(head.x, head.y, head.z); petals.aAxis.push(axis.x, axis.y, axis.z); petals.aKind.push(set, id);
    if (i < NT && j < NS) { const a = o + i * (NS + 1) + j, b = a + NS + 1; petals.index.push(a, b, a + 1, a + 1, b, b + 1); }
  }
}
function whorl(head, axis, set, id, n, size, p, twist = 0) {
  for (let i = 0; i < n; i++) petal(head, axis, set, id, { ...p, len: p.len * size * rnd(.94, 1.06), wide: p.wide * size, base: (p.base || 0) * size, az: twist + i / n * Math.PI * 2 + rnd(-.04, .04), shade: (p.shade || 1) * (i % 2 ? .74 : 1) * rnd(.92, 1) });
}
const FLOWER = {
  cinematic(h, a, id, s) { // rose: few broad petals, each ring tighter and turned half a petal
    whorl(h, a, 0, id, 5, s, { len: .64, wide: .44, shut: .12, open: 1.22, bend: .3, shade: 1 }, .2);
    whorl(h, a, 0, id, 5, s, { len: .46, wide: .34, shut: .1, open: 1.02, bend: .2, shade: .95 }, .83);
    whorl(h, a, 0, id, 3, s, { len: .34, wide: .27, shut: .06, open: .8, bend: .1, shade: 1.05 }, .4);
    whorl(h, a, 9, id, 3, s, { len: .22, wide: .13, shut: .04, open: .62, shade: .9 }, 1.4);
  },
  anime(h, a, id, s) { // cherry blossom
    whorl(h, a, 1, id, 5, s, { len: .62, wide: .36, base: .05, shut: .15, open: 1.2, bend: .25 });
    whorl(h, a, 9, id, 12, s, { len: .24, wide: .022, shut: .05, open: .75, bend: .3, shade: 1.25 });
    whorl(h, a, 9, id, 6, s, { len: .1, wide: .07, shut: .5, open: 1.3, shade: .55 });
  },
  blockout(h, a, id, s) { // dahlia: neat rings, built like a grid
    [[14, .6, 1.38, .9], [14, .5, 1.14, .75], [12, .4, .9, 1], [10, .3, .62, .8], [6, .22, .3, 1]].forEach(([n, len, open, shade], i) =>
      whorl(h, a, 2, id, n, s, { len, wide: .14, shut: .1, open, bend: -.15, shade }, i * .23));
  },
  pixel(h, a, id, s) { // sunflower
    whorl(h, a, 3, id, 17, s, { len: .42, wide: .085, base: .2, shut: .2, open: 1.42, bend: .15 });
    whorl(h, a, 3, id, 15, s, { len: .34, wide: .08, base: .19, shut: .15, open: 1.12, bend: .15, shade: .75 }, .2);
    whorl(h, a, 9, id, 9, s, { len: .25, wide: .11, shut: .5, open: 1.36, shade: .8 }); // the seed head
    whorl(h, a, 9, id, 6, s, { len: .13, wide: .07, shut: .4, open: 1.15, shade: 1.3 }, .3);
  },
  edits(h, a, id, s) { // anemone with one petal swapped: only the chosen thing changes
    for (let i = 0; i < 8; i++) petal(h, a, i === 1 ? 7 : 11, id, { az: i * Math.PI / 4, len: .56 * s, wide: .24 * s, base: .06 * s, shut: .12, open: 1.25, bend: .22, shade: i === 1 ? 1.3 : i % 2 ? .78 : 1 });
    whorl(h, a, 9, id, 12, s, { len: .2, wide: .03, shut: .05, open: .95, bend: .3, shade: 1.2 });
  },
  '3d'(h, a, id, s) { // lily
    whorl(h, a, 4, id, 3, s, { len: .84, wide: .17, shut: .06, open: .5, bend: 1.25 });
    whorl(h, a, 4, id, 3, s, { len: .8, wide: .2, shut: .04, open: .4, bend: 1.2, shade: .85 }, Math.PI / 3);
    whorl(h, a, 9, id, 6, s, { len: .5, wide: .025, shut: .03, open: .28, bend: .3, shade: 1.2 }, .3);
  },
};

const KNOT = V(0, -.98, 0), stems = [];
const stem = (head, r = .03) => {
  const out = V(head.x, 0, head.z), tail = out.clone().multiplyScalar(-.3).setY(-1.86 + rnd(-.1, .1));
  stems.push({ curve: new THREE.CatmullRomCurve3([tail, KNOT.clone().addScaledVector(out, .06), V(head.x * .55, KNOT.y + (head.y - KNOT.y) * .5, head.z * .55), head]), r });
};
const heads = WORK.map((w, i) => {
  const a = i * STEP, y = [.3, .52, .42, .54, .4, .5][i], h = V(Math.sin(a) * .9, y, Math.cos(a) * .9);
  const axis = V(Math.sin(a) * .95, .52, Math.cos(a) * .95).normalize();
  FLOWER[w.id](h, axis, i + 1, [.78, .76, .78, .8, .8, .72][i]); stem(h, .034);
  for (let n = 0; n < 1; n++) petal(h.clone().multiplyScalar(.86).setY(y - .16), V(0, 1, 0), 5, 0, { az: a + (n ? .75 : -.75) + rnd(-.2, .2), len: rnd(.6, .78), wide: .13, shut: .3, open: rnd(1.1, 1.5), bend: .45, shade: .75 }); // three.js x = sin, so az is measured the same way in the shader
  return h;
});
// Filler: small blossoms, tall lavender, outer leaves.
for (let i = 0; i < 6; i++) {
  const a = i * Math.PI / 3 + .5, r = i % 2 ? .34 : .5, h = V(Math.sin(a) * r, i % 2 ? 1.2 : .92, Math.cos(a) * r), axis = V(Math.sin(a) * .7, .8, Math.cos(a) * .7).normalize();
  whorl(h, axis, 8, 0, 6, 1, { len: .27, wide: .1, shut: .1, open: 1.1, bend: .3, shade: .62 }); whorl(h, axis, 9, 0, 4, 1, { len: .07, wide: .05, shut: .3, open: 1, shade: 1.1 }); stem(h, .02);
}
for (let i = 0; i < 5; i++) {
  const a = i * STEP + STEP / 2, r = .62 - (i % 2) * .22, top = V(Math.sin(a) * r, 1.42 + (i % 2) * .22, Math.cos(a) * r), from = V(Math.sin(a) * r * .72, .78, Math.cos(a) * r * .72);
  for (let n = 0; n < 9; n++) { const h = from.clone().lerp(top, n / 8), k = 1 - n / 13; whorl(h, V(0, 1, 0), 8, 0, 5, k, { len: .2, wide: .075, shut: .2, open: .95, shade: .42 + n * .045 }, n); }
  stem(top, .018);
}
for (let i = 0; i < 10; i++) {
  const a = i * Math.PI / 5 + .3; petal(V(Math.sin(a) * .5, -.12, Math.cos(a) * .5), V(0, 1, 0), 5, 0, { az: a, len: rnd(.8, 1.05), wide: .16, shut: .4, open: rnd(.85, 1.25), bend: .5, shade: .7 });
}
// Bow at the knot.
for (const [az, len, open] of [[1.25, .52, 1.3], [-1.25, .52, 1.3]]) petal(KNOT.clone().add(V(0, 0, .2)), V(0, 1, 0), 9, 0, { az, len, wide: .17, shut: open, open, bend: .35, shade: 1.1 });

// Shared by everything in the bouquet: growth from the knot, and a sway that is stronger higher up.
const U = { uGrow: { value: 0 }, uBloom: { value: 0 }, uTime: { value: 0 }, uHot: { value: 0 }, uHeat: { value: 0 }, uWind: { value: 0 } };
const MOVE = `uniform float uGrow, uBloom, uTime, uHot, uHeat, uWind;
  vec3 place(vec3 p){
    vec3 k = vec3(0., -.98, 0.); float up = max(0., p.y - k.y);
    p = k + (p - k) * (p.y > k.y ? uGrow : min(1., uGrow * 3.));
    p.x += up * up * (.012 * sin(uTime * .9 + p.z * 2.) + .03 * uWind); p.z += up * up * .012 * sin(uTime * .7 + p.x * 2.);
    return p;
  }`;
const OUT = `vec4 pack(float b, float set, float id){ return vec4(clamp(b, .09, 1.), (set + .5) / 16., (id + .5) / 16., 1.); }
  float lit(vec3 n){ n = normalize(n); n *= sign(n.z + 1e-4); return .2 + .8 * pow(max(0., dot(n, normalize(vec3(-.45, .65, .62)))), 1.2); }`;
{
  const g = new THREE.BufferGeometry();
  for (const [k, n] of [['aP', 2], ['aA', 4], ['aB', 4], ['aHead', 3], ['aAxis', 3], ['aKind', 2]]) g.setAttribute(k, new THREE.Float32BufferAttribute(petals[k], n));
  g.setAttribute('position', g.attributes.aHead); g.setIndex(petals.index);
  const m = new THREE.Mesh(g, new THREE.ShaderMaterial({
    uniforms: U, side: THREE.DoubleSide,
    vertexShader: `attribute vec2 aP, aKind; attribute vec4 aA, aB; attribute vec3 aHead, aAxis; varying vec3 vN; varying vec4 vI; varying float vHot; ${MOVE}
      void main(){
        float id = aKind.y, hot = abs(id - uHot) < .5 && id > .5 ? uHeat : 0.;
        float b = smoothstep(0., 1., clamp(uBloom * 1.9 - id * .14 - (id < .5 ? .1 : 0.), 0., 1.)), t = aP.x, s = aP.y;
        float a0 = mix(aB.x, aB.y, b * (1. + hot * .1)), k = aB.z * b + 1e-3, a = a0 + k * t, L = aA.y * mix(.72, 1. + hot * .12, b);
        float r = aA.w + L * (cos(a0) - cos(a)) / k, y = L * (sin(a) - sin(a0)) / k;
        float w = aA.z * mix(.55, 1. + hot * .1, b) * pow(t + .02, .6) * sqrt(max(.02, 1. - t * t * t * t));
        vec3 up = normalize(normalMatrix * aAxis);
        if (aKind.x < 4.5 || aKind.x > 7.5) up = normalize(mix(up, vec3(-.1, .32, 1.), .62)); // flowers turn toward you, so none is a thin line
        vec3 side = normalize(cross(vec3(0., 1., .001), up + vec3(1e-3, 0., 0.))), fwd = cross(up, side);
        vec3 rad = fwd * cos(aA.x) + side * sin(aA.x), tan_ = -fwd * sin(aA.x) + side * cos(aA.x);
        vec3 n = -rad * cos(a) + up * sin(a);
        vec3 p = rad * r + up * y + tan_ * s * w + n * s * s * w * .35;
        vN = normalize(n - tan_ * s * .7);
        vHot = id;
        vec4 q = modelViewMatrix * vec4(place(aHead), 1.); q.xyz += p * smoothstep(0., .6, uGrow) * length(modelMatrix[0].xyz);
        vI = vec4(t, s, aB.w * mix(.42, 1., smoothstep(-1., .45, (q.z - modelViewMatrix[3].z) / length(modelMatrix[0].xyz))), aKind.x); // further back is dimmer
        gl_Position = projectionMatrix * q;
      }`,
    fragmentShader: `varying vec3 vN; varying vec4 vI; varying float vHot; ${OUT}
      void main(){
        float b = lit(vN) * vI.z * mix(.22, 1.15, smoothstep(0., .75, vI.x)) * (1. - .75 * smoothstep(.55, .95, abs(vI.y)));
        gl_FragColor = pack(b, vI.w, vHot);
      }`,
  }));
  m.frustumCulled = false; bouquet.add(m);
}
{
  const mat = (set, extra, shade) => new THREE.ShaderMaterial({
    uniforms: U, side: THREE.DoubleSide,
    vertexShader: `varying vec3 vN, vP; varying vec2 vUv; ${MOVE} void main(){ vUv = uv; vP = position; vN = normalMatrix * normal; vec3 q = position; ${extra} gl_Position = projectionMatrix * modelViewMatrix * vec4(place(q), 1.); }`,
    fragmentShader: `varying vec3 vN, vP; varying vec2 vUv; ${OUT} void main(){ float b = lit(vN); ${shade} gl_FragColor = pack(b, ${set}., 0.); }`,
  });
  const stemMat = mat(5, '', 'b *= .75;');
  stems.forEach(s => { const m = new THREE.Mesh(new THREE.TubeGeometry(s.curve, 26, s.r, 5), stemMat); m.frustumCulled = false; bouquet.add(m); });
  // Paper: a pleated cone, open at the top with a wavy edge.
  const paper = new THREE.CylinderGeometry(.86, .13, 1.02, 90, 14, true).translate(0, KNOT.y + .51, 0);
  const m = new THREE.Mesh(paper, mat(6, 'float a = atan(q.x, q.z), h = uv.y; q.xz *= 1. + .09 * h * cos(a * 11.); q.y += .1 * h * h * cos(a * 11.);', 'float a = atan(vP.x, vP.z); b = (.24 + .5 * b) * (.62 + .38 * cos(a * 11.)) * mix(1.15, .7, vUv.y); if (vUv.y > .955) b = .8;'));
  m.frustumCulled = false; bouquet.add(m);
  const band = new THREE.Mesh(new THREE.CylinderGeometry(.17, .15, .17, 20, 1, true).translate(0, KNOT.y, 0), mat(9, '', 'b = .35 + b * .8;'));
  band.frustumCulled = false; bouquet.add(band);
}
// Hearts: one character each, drifting down past the bouquet.
const heartsU = { uTime: U.uTime, uRing: { value: new THREE.Vector4() }, uCells: { value: new THREE.Vector2() }, uShow: { value: 0 } };
{
  const n = 46, g = new THREE.BufferGeometry(), s = [];
  for (let i = 0; i < n; i++) s.push(rnd(), rnd(), rnd());
  g.setAttribute('position', new THREE.Float32BufferAttribute(s, 3));
  const m = new THREE.Points(g, new THREE.ShaderMaterial({
    uniforms: heartsU,
    vertexShader: `uniform float uTime, uShow; uniform vec4 uRing; uniform vec2 uCells; varying float vB;
      void main(){
        float fall = fract(position.y - uTime * (.012 + .022 * position.z)), x = (position.x * 2. - 1.); x = sign(x) * pow(abs(x), .8);
        vec2 p = vec2(uRing.x + x * uRing.z + .035 * sin(uTime * (.4 + position.z) + position.x * 40.), mix(uRing.w, uRing.y, fall));
        p = (floor((p * .5 + .5) * uCells) + .5) / uCells * 2. - 1.;
        vB = mix(.3, 1., position.z) * step(position.z * .6, uShow) * smoothstep(0., .08, fall) * smoothstep(1., .92, fall);
        gl_Position = vec4(p, position.z > .75 ? -.9 : .98, 1.); gl_PointSize = 2.;
      }`,
    fragmentShader: `varying float vB; ${OUT} void main(){ if (vB < .05) discard; gl_FragColor = pack(vB, 7., 0.); }`,
  }));
  m.frustumCulled = false; garden.add(m);
}

// ---------- From pixels to characters ----------
const cells = new THREE.WebGLRenderTarget(4, 4, { minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter });
const ascii = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), new THREE.ShaderMaterial({
  uniforms: { uCells: { value: cells.texture }, uGrid: heartsU.uCells, ...grid, uTime: U.uTime, uHot: U.uHot, uHeat: U.uHeat, uBlue: { value: 0 } },
  transparent: true, depthTest: false, depthWrite: false,
  vertexShader: 'void main(){ gl_Position = vec4(position.xy, 0., 1.); }',
  fragmentShader: `uniform sampler2D uCells, uAtlas; uniform vec2 uGrid, uCell; uniform float uTime, uHot, uHeat, uBlue;
    float hash(vec2 p){ vec3 q = fract(vec3(p.xyx) * .1031); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }
    void main(){
      vec2 cell = floor(gl_FragCoord.xy / uCell), f = fract(gl_FragCoord.xy / uCell);
      float sum = 0., n = 0.; vec2 kind = vec2(0.); float top = -1.;
      for (int i = 0; i < 4; i++) {
        vec4 s = texture2D(uCells, (cell + vec2(mod(float(i), 2.) * .5 + .25, floor(float(i) / 2.) * .5 + .25)) / uGrid);
        if (s.a > .5) { sum += s.r; n += 1.; if (s.r > top) { top = s.r; kind = floor(s.gb * 16.); } }
      }
      if (n < .5) discard;
      float b = sum / n * mix(.7, 1., n / 4.);
      if (kind.x != 7.) b += (hash(cell + floor(uTime * 2.5 + hash(cell) * 9.) * 17.) - .5) * .07; // a slight shimmer, like a terminal redrawing
      b = clamp(b, 0., 1.);
      float g = clamp(1. + floor(b * ${GLYPHS - 1}.), 1., ${GLYPHS - 1}.);
      float ink = texture2D(uAtlas, vec2((g + f.x) / ${GLYPHS}., 1. - (kind.x + 1. - f.y) / ${SETS.length}.)).r;
      vec3 col = mix(vec3(.16, .25, .48), vec3(.96, .98, 1.), smoothstep(.1, .62, b));
      if (kind.x == 5.) col = mix(vec3(.05, .13, .32), vec3(.3, .52, .9), b);
      if (kind.x == 6.) col = mix(vec3(.12, .17, .32), vec3(.6, .68, .86), b);
      if (kind.x == 7. || kind.x == 9.) col = mix(vec3(.08, .3, .7), vec3(.35, .68, 1.), b);
      if (kind.y > .5 && abs(kind.y - uHot) < .5) col = mix(col, mix(vec3(.05, .3, .85), vec3(.5, .8, 1.), smoothstep(.1, .8, b)), uHeat * uBlue);
      else if (kind.y > .5) col *= .88;
      gl_FragColor = vec4(col * ink, 1.);
    }`,
}));
ascii.frustumCulled = false; scene.add(ascii);
function drawAtlas(cw, ch) {
  const cv = document.createElement('canvas'); cv.width = cw * GLYPHS; cv.height = ch * SETS.length;
  const c = cv.getContext('2d'); c.fillStyle = '#fff'; c.textAlign = 'center'; c.textBaseline = 'middle';
  c.font = `700 ${Math.round(ch * .94)}px ui-monospace, "SF Mono", Menlo, Consolas, "DejaVu Sans Mono", monospace`;
  SETS.forEach((set, y) => [...set].forEach((g, x) => { c.save(); c.beginPath(); c.rect(x * cw, y * ch, cw, ch); c.clip(); c.fillText(g, (x + .5) * cw, (y + .54) * ch, cw * 1.05); c.restore(); }));
  const t = new THREE.CanvasTexture(cv); t.minFilter = t.magFilter = THREE.NearestFilter; t.generateMipmaps = false;
  grid.uAtlas.value?.dispose(); grid.uAtlas.value = t;
}

// ---------- Layout ----------
let halfW = 1, halfH = 1, portrait = false, size = 1;
const home = new THREE.Vector3(), start = new THREE.Vector3();
function resize() {
  const w = hero.clientWidth, h = hero.clientHeight, dpr = renderer.getPixelRatio();
  renderer.setSize(w, h, false);
  const W = canvas.width, H = canvas.height; portrait = w / h < 1.1;
  const ch = Math.round((portrait ? 7.5 : Math.max(10, h / 80)) * dpr), cw = Math.round(ch * .6), cols = Math.ceil(W / cw), rows = Math.ceil(H / ch);
  heartsU.uCells.value.set(cols, rows); grid.uCell.value.set(cw, ch); cells.setSize(cols * 2, rows * 2); drawAtlas(cw, ch);
  camera.aspect = W / H; camera.setViewOffset(W, H, 0, H - rows * ch, cols * cw, rows * ch); // the grid can hang over the right and top edges
  halfH = Math.tan(THREE.MathUtils.degToRad(17.5)) * 8; halfW = halfH * camera.aspect;
  if (portrait) { // below the name on phones
    const top = halfH * .4, bottom = -halfH + 124 / h * 2 * halfH; size = Math.min((top - bottom) / 3.75, halfW * 2 / 2.9); home.set(0, (top + bottom) / 2, 0);
  } else { size = Math.min(1.26, halfW * .315); home.set(halfW * .475, -.13, 0); }
  start.set(0, portrait ? .1 : .3, 0);
  heartsU.uRing.value.set(home.x / halfW, portrait ? .36 : .88, portrait ? 1 : .56, portrait ? -.66 : -1); // where hearts may fall: middle, top, half width, bottom
}

// ---------- Pointer: turn the bouquet, light a flower, open its page ----------
const look = new THREE.Vector2(), eased = new THREE.Vector2(), spot = new THREE.Vector3();
let drag = null, hover = -1, entered = document.documentElement.classList.contains('entered');
// The bouquet's angle is spin (drag and clicks) plus sweep (scroll). goal is where spin settles, in flowers.
let spin = 0, speed = 0, goal = 0, sweep = null, sweepTo = 0, still = 0;
const settle = angle => { goal = Math.round(angle / STEP) - sweepTo / STEP; }; // so a flower always ends up in front
const front = () => ((-Math.round(goal + sweepTo / STEP) % COUNT) + COUNT) % COUNT;
const at = i => bouquet.localToWorld(spot.copy(heads[i])); // a flower's place in the scene
const pick = e => {
  const r = canvas.getBoundingClientRect(), x = ((e.clientX - r.left) / r.width * 2 - 1) * halfW, y = (1 - (e.clientY - r.top) / r.height * 2) * halfH;
  let best = -1, near = -9;
  heads.forEach((_h, i) => { const p = at(i), k = 8 / (8 - p.z); if (Math.hypot(p.x * k - x, p.y * k - y) < .5 * size * k && p.z > near) { near = p.z; best = i; } });
  return near > -.35 * size ? best : -1; // flowers at the back are hidden
};
addEventListener('pointermove', e => {
  look.set(e.clientX / innerWidth * 2 - 1, 1 - e.clientY / innerHeight * 2);
  if (!drag || e.pointerId !== drag.id) return;
  const dx = e.clientX - drag.x;
  drag.moved ||= Math.abs(dx) > 6;
  if (!drag.moved) return;
  const next = drag.spin + dx / innerWidth * 2 * halfW / (1.05 * size), dt = Math.max(1, e.timeStamp - drag.t) / 1000;
  speed = speed * .6 + (next - spin) / dt * .4; spin = next; drag.t = e.timeStamp;
}, { passive: true });
// Moving from a flower to its label can cross another flower, so a new one has to be pointed at for a moment.
let swap = 0, next = -1;
const point = (i, now) => {
  next = i;
  if (now || hover < 0 || i === hover) { clearTimeout(swap); swap = 0; hover = i; }
  else swap ||= setTimeout(() => { swap = 0; hover = next; }, 250);
};
canvas.addEventListener('pointermove', e => {
  if (bloom < .9 || drag) return;
  const i = pick(e); point(e.pointerType === 'mouse' ? i : -1); canvas.style.cursor = i < 0 ? 'grab' : 'pointer';
});
canvas.addEventListener('pointerleave', e => { if (!drag) point(label && e.relatedTarget === label ? hover : -1, true); }); // the label belongs to the flower
label?.addEventListener('pointerleave', () => { if (!drag) point(-1, true); });
canvas.addEventListener('pointerdown', e => {
  if (bloom < .9 || e.button || drag) return;
  drag = { id: e.pointerId, i: pick(e), x: e.clientX, spin, t: e.timeStamp, moved: false, mouse: e.pointerType === 'mouse' };
  point(hover, true); speed = 0; canvas.setPointerCapture(e.pointerId); canvas.style.cursor = 'grabbing';
});
function drop(e, tap) {
  const d = drag; if (!d || e.pointerId !== d.id) return;
  drag = null; canvas.style.cursor = '';
  if (d.moved) { if (e.timeStamp - d.t > 80) speed = 0; hover = -1; settle(spin + sweepTo + Math.max(-9, Math.min(9, speed)) * .15); return; }
  if (!tap || d.i < 0) return;
  if (d.mouse || d.i === front()) { location.href = WORK[d.i].file; return; } // a mouse has already seen the label; a finger brings the flower forward first
  let turn = (d.i - front() + COUNT) % COUNT; if (turn > COUNT / 2) turn -= COUNT;
  goal -= turn;
}
canvas.addEventListener('pointerup', e => drop(e, true)); canvas.addEventListener('pointercancel', e => drop(e, false));

// ---------- Animation ----------
let grow = entered || reduceMotion ? 1 : 0, bloom = reduceMotion && entered ? 1 : 0, move = entered ? 1 : 0, visible = true, time = 0, shown = -1, heat = 0;
addEventListener('hero:enter', () => { entered = true; if (reduceMotion) bloom = move = 1; });
new IntersectionObserver(([e]) => { visible = e.isIntersecting; }).observe(hero);
const smooth = x => { x = Math.min(1, Math.max(0, x)); return x * x * (3 - 2 * x); };
const clock = new THREE.Clock();

function frame() {
  requestAnimationFrame(frame);
  const dt = Math.min(clock.getDelta(), .05);
  if (!visible) return;
  time += dt;
  const k = reduceMotion ? 1 : 1 - Math.exp(-dt * 5);
  if (!reduceMotion) { eased.x += (look.x - eased.x) * k; eased.y += (look.y - eased.y) * k; }
  // While the hero is pinned, its track's scroll distance is one full turn.
  const travel = track.offsetHeight - hero.offsetHeight, along = -track.getBoundingClientRect().top;
  const to = travel > 1 ? -Math.min(1, Math.max(0, along / travel)) * Math.PI * 2 : 0, left = Math.max(0, along - travel); // left: pixels scrolled past the pin
  still = to === sweepTo ? still + dt : 0; sweepTo = to;
  sweep = sweep === null || reduceMotion ? to : sweep + (to - sweep) * (1 - Math.exp(-dt * 9));
  if (still > .18 && !drag) settle(goal * STEP + sweepTo);
  if (!drag) {
    if (reduceMotion) { spin = goal * STEP; speed = 0; }
    else for (let n = 0; n < 4; n++) { speed += ((goal * STEP - spin) * 38 - speed * 10.5) * dt / 4; spin += speed * dt / 4; }
  }

  if (grow < 1) { grow = Math.min(1, grow + dt / 1.9); report(Math.min(.99, grow)); if (grow === 1) report(1); }
  if (entered && grow === 1) { move = Math.min(1, move + dt / 1.5); bloom = Math.min(1, bloom + dt / 2.4); }
  const m = smooth(move), wide = smooth(bloom);
  bouquet.position.lerpVectors(start, home, m);
  bouquet.scale.setScalar(size * (portrait ? .92 + .08 * m : .94 + .06 * m));
  bouquet.rotation.set(.32 - eased.y * .1, spin + sweep + eased.x * .16 + (1 - m) * (1.6 + Math.sin(time * .5) * .25), 0);
  bouquet.updateMatrixWorld();
  U.uGrow.value = 1 - Math.pow(1 - grow, 2.2); U.uBloom.value = .55 * grow + .45 * wide; U.uTime.value = reduceMotion ? 6 : time; U.uWind.value = eased.x;
  heartsU.uShow.value = wide;

  // The flower you point at, or the one in front, lights up and shows its name.
  const now = hover >= 0 ? hover : front();
  if (now !== shown && bloom > .9) { if (heat < .05) { shown = now; name(now); } else heat = Math.max(0, heat - dt * 6); }
  else if (bloom > .9) heat = reduceMotion ? 1 : Math.min(1, heat + dt * 3.5);
  U.uHot.value = shown + 1; U.uHeat.value = heat;
  const blue = ascii.material.uniforms.uBlue; blue.value += ((hover >= 0 ? 1 : 0) - blue.value) * k; // neon only while you point at it
  if (shown >= 0 && label) {
    const p = at(shown), z = 8 / (8 - p.z), x = (p.x * z / halfW * .5 + .5) * hero.clientWidth, y = (.5 - (p.y - .6 * size) * z / halfH * .5) * hero.clientHeight;
    label.style.transform = `translate(${Math.round(x)}px, ${Math.round(y)}px) translateX(-50%)`; label.style.opacity = heat;
  }

  if (ink) {
    const u = ink.material.uniforms;
    renderer.getDrawingBufferSize(u.uRes.value);
    u.uCur.value.set(window.INK.x, window.INK.y); u.uTime.value = window.INK.t; u.uScroll.value = scrollY / innerHeight; u.uOff.value = left * u.uPx.value;
  }
  renderer.setRenderTarget(cells); renderer.setClearColor(0, 0); renderer.clear(); renderer.render(garden, camera);
  renderer.setRenderTarget(null); renderer.setClearColor(0, 1); renderer.clear(); renderer.render(scene, camera);
}
function name(i) {
  if (!label) return;
  label.href = WORK[i].file; label.hidden = false;
  label.replaceChildren(WORK[i].short, Object.assign(document.createElement('small'), { textContent: WORK[i].count }));
}

// ---------- Start ----------
resize();
addEventListener('resize', resize);
hero.classList.add('has-3d');
if (grow === 1) report(1);
frame();
