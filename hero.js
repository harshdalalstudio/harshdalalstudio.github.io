// Home scene. Two states share it:
//   opening screen: five cased cards shuffle in the middle while the page loads
//   hero:           the deck lifts away and the cards drop one by one into a turning 3D carousel (ring.js)
// Drag to spin it. Click a side card to bring it forward, click the front card to open its page.
import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { COUNT, STEP, place } from './ring.js';

const hero = document.querySelector('.hero');
const canvas = document.querySelector('.hero-canvas');
const reduceMotion = matchMedia('(prefers-reduced-motion: reduce)').matches;
const report = p => dispatchEvent(new CustomEvent('hero:progress', { detail: p }));
const CARDS = JSON.parse(document.getElementById('cards').textContent);
const FONT = '"Public Sans", system-ui, sans-serif';

let renderer;
try {
  renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
} catch (e) {
  report(1); // no WebGL: name, buttons and categories still work
  throw e;
}
renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.setClearColor(0x000000, 1);

const scene = new THREE.Scene();
const camera = new THREE.PerspectiveCamera(35, 1, 0.1, 100);
camera.position.z = 8;

// ---------- Studio: dark room with strip lights, for clean glass edges ----------
{
  const room = new THREE.Scene();
  const strip = (color, power, x, y, z, w, h) => {
    const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshBasicMaterial({ color: new THREE.Color(color).multiplyScalar(power), side: THREE.DoubleSide }));
    m.position.set(x, y, z); m.lookAt(0, 0, 0); room.add(m);
  };
  strip('#ffffff', 9, 0, 6, 3, 7, 1);
  strip('#ffffff', 5, -6, 1, 3, .8, 5);
  strip('#2b95ff', 12, 6, 0, 2, 1.4, 6);
  strip('#2b95ff', 7, 0, -6, 2, 7, 1);
  strip('#9fd0ff', 3, 3, 3, 7, 2, .5);
  scene.environment = new THREE.PMREMGenerator(renderer).fromScene(room, 0.02).texture;
}

// ---------- Neon ink lines (shader shared with bg.js), behind everything so the glass bends them ----------
const ink = window.INK && new THREE.Mesh(new THREE.PlaneGeometry(2, 2), new THREE.ShaderMaterial({
  uniforms: { uRes: { value: new THREE.Vector2() }, uCur: { value: new THREE.Vector2() }, uTime: { value: 0 }, uScroll: { value: 0 }, uInk: { value: window.INK.ink }, uPx: { value: renderer.getPixelRatio() }, uOff: { value: 0 } },
  depthWrite: false,
  vertexShader: 'void main(){ gl_Position = vec4(position.xy, .9999, 1.); }',
  fragmentShader: window.INK.frag.replace(/#extension.*\n/, '').replace('precision highp float;', '').replace('#define HAS_DERIV', '')
    .replace(/^/, '#define HAS_DERIV\n')
    .replace('gl_FragColor = vec4(col, 1.);', 'gl_FragColor = vec4(pow(min(col, 1.), vec3(2.2)), 1.);\n#include <colorspace_fragment>'),
}));
if (ink) { ink.frustumCulled = false; ink.renderOrder = -1; scene.add(ink); }

// ---------- Loading ----------
const manager = new THREE.LoadingManager();
const loadImage = src => new Promise(res => new THREE.ImageLoader(manager).load(src, res, undefined, () => res(null)));
manager.onProgress = (_u, done, total) => { progress = done / total; report(Math.min(progress, .99)); };
let progress = 0;

// ---------- Drawing helpers ----------
const makeCanvas = (w, h) => { const c = document.createElement('canvas'); c.width = w; c.height = h; return [c, c.getContext('2d')]; };
const texture = c => { const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8; return t; };
const box = (c, x, y, w, h, r) => { c.beginPath(); c.roundRect(x, y, w, h, r); };
// Shrinks text until it fits, so nothing is ever cut off.
function fit(c, text, x, y, max, size, weight) {
  do { c.font = `${weight} ${size}px ${FONT}`; size -= 1; } while (c.measureText(text).width > max && size > 10);
  c.fillText(text, x, y);
}

// ---------- Cased cards ----------
// Full-art cards: the picture is the card. [image, how far across to crop]
const LOOK = {
  cinematic: ['images/posters/ninety-six-tiles.jpg', .53],
  anime: ['images/posters/little-spy.jpg', .5],
  blockout: ['images/posters/landscape-run.jpg', .6],
  pixel: ['images/posters/ember-cat-pixel.jpg', .5],
  '3d': ['images/native.jpg', .5],
};
const W = 700, H = 1180; // insert: label on top, card below

function drawInsert(card, img) {
  const [cv, c] = makeCanvas(W, H), focus = LOOK[card.id][1];
  c.textBaseline = 'alphabetic';
  c.fillStyle = '#0b1322'; box(c, 10, 10, W - 20, 170, 22); c.fill();
  c.fillStyle = '#fff'; fit(c, card.short, 44, 130, W - 88, 112, 640);
  const top = 215, h = H - top - 10, g = c.createLinearGradient(0, top, W, H);
  ['#eaf4ff', '#7fa9d6', '#ffffff', '#5f8fc4', '#dcebff'].forEach((v, i) => g.addColorStop(i / 4, v)); // brushed silver
  c.fillStyle = g; box(c, 10, top, W - 20, h, 38); c.fill();
  const x = 30, y = top + 20, w = W - 60, t = h - 40;
  c.save(); box(c, x, y, w, t, 22); c.clip();
  c.fillStyle = '#0b1322'; c.fillRect(x, y, w, t);
  if (img) {
    const k = Math.max(w / img.width, t / img.height), sw = w / k, sh = t / k;
    c.drawImage(img, Math.min(img.width - sw, Math.max(0, img.width * focus - sw / 2)), (img.height - sh) / 2, sw, sh, x, y, w, t);
  }
  const shade = c.createLinearGradient(0, y + t * .72, 0, y + t);
  shade.addColorStop(0, 'rgba(2,6,14,0)'); shade.addColorStop(1, 'rgba(2,6,14,.85)');
  c.fillStyle = shade; c.fillRect(x, y, w, t); c.restore();
  c.fillStyle = '#fff'; c.font = `600 62px ${FONT}`; c.fillText(card.count, x + 34, y + t - 40);
  return texture(cv);
}

// Printed card with a foil that shifts as the case tilts.
const foil = map => new THREE.ShaderMaterial({
  uniforms: { map: { value: map }, uTilt: { value: new THREE.Vector2() }, uHot: { value: 0 }, uDim: { value: 1 } },
  alphaToCoverage: true,
  vertexShader: `varying vec2 vUv; varying vec3 vN; varying vec3 vV;
    void main(){ vUv = uv; vec4 p = modelViewMatrix * vec4(position, 1.); vN = normalMatrix * normal; vV = -p.xyz; gl_Position = projectionMatrix * p; }`,
  fragmentShader: `uniform sampler2D map; uniform vec2 uTilt; uniform float uHot, uDim; varying vec2 vUv; varying vec3 vN; varying vec3 vV;
    float hash(vec2 p){ return fract(sin(dot(p, vec2(41.3, 289.1))) * 43758.5); }
    void main(){
      vec4 t = texture2D(map, vUv);
      if (t.a < .5) discard;
      vec3 col = t.rgb;
      if (vUv.y > .82) col = mix(vec3(.004, .009, .02), col, smoothstep(.36, .75, uDim)); // names fade on the far side
      if (vUv.y < .82) {                                   // the card, not its label
        float view = dot(normalize(vN).xy, vec2(1.)) * 2. + dot(normalize(vV).xy, vec2(1.2, .8)) + dot(uTilt, vec2(.6, .4));
        float x = vUv.x * .8 + vUv.y * 1.1 + view * 1.6;
        vec3 rainbow = mix(vec3(.45, .72, 1.), .5 + .5 * cos(6.2832 * (x * 1.3 + vec3(0., .33, .67))), .45); // mostly ice blue
        float band = pow(.5 + .5 * cos(6.2832 * x), 5.);
        vec2 cell = floor(vUv * vec2(230., 388.));
        float glint = step(.982, hash(cell)) * pow(.5 + .5 * cos(6.2832 * (hash(cell + 7.) + view * 2.)), 12.);
        float lum = dot(col, vec3(.3, .6, .1));
        col += rainbow * (band * (.03 + .32 * lum) + glint * .7) * (.75 + uHot * .8);
      }
      gl_FragColor = vec4(col * uDim, 1.);
      #include <colorspace_fragment>
    }`,
});

const caseGeo = new RoundedBoxGeometry(.93, 1.48, .12, 8, .055);
const insertGeo = new THREE.PlaneGeometry(.77, .77 * H / W);
const caseMat = new THREE.MeshPhysicalMaterial({
  transmission: 1, thickness: .1, ior: 1.4, dispersion: 4, roughness: 0, clearcoat: 1, clearcoatRoughness: 0, envMapIntensity: 1.1,
});
// Glare that slides across the clear front, and a bright bevel around it.
const glareU = { value: new THREE.Vector2() };
const glare = new THREE.ShaderMaterial({
  uniforms: { uTilt: glareU }, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
  vertexShader: 'varying vec2 v; void main(){ v = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }',
  fragmentShader: `uniform vec2 uTilt; varying vec2 v;
    void main(){
      vec2 p = (v - .5) * vec2(.89, 1.44), q = abs(p) - vec2(.445, .72) + .05;
      float d = length(max(q, 0.)) + min(max(q.x, q.y), 0.) - .05;
      if (d > 0.) discard;
      float s = p.x + p.y * .45 + uTilt.x * .5 - uTilt.y * .2;
      float sheen = smoothstep(.0, .02, s + .1) * (1. - smoothstep(.12, .14, s)) * .1 + smoothstep(.0, .01, s - .18) * (1. - smoothstep(.03, .04, s - .18)) * .13;
      float edge = smoothstep(-.012, -.004, d) * (.25 + .5 * smoothstep(-.4, .9, p.y - p.x));
      gl_FragColor = vec4(vec3(.82, .92, 1.) * (sheen + edge), 1.);
    }`,
});
const glareGeo = new THREE.PlaneGeometry(.89, 1.44);
const cards = CARDS.map((data, i) => {
  const g = new THREE.Group();
  const insert = new THREE.Mesh(insertGeo, foil(null));
  const shell = new THREE.Mesh(caseGeo, caseMat);
  shell.userData.card = i;
  const front = new THREE.Mesh(glareGeo, glare);
  insert.position.z = .0615; front.position.z = .066;
  g.add(insert, shell, front); scene.add(g);
  return { g, insert, data, slot: i, was: i, hot: 0 };
});

// ---------- Opening screen: the name moving behind the deck ----------
const words = new THREE.Group(); scene.add(words);
function wordRow(text, y, dir) {
  const [probe, pc] = makeCanvas(8, 8); void probe;
  const font = `820 300px ${FONT}`; pc.font = font; pc.letterSpacing = '-14px';
  const w = Math.ceil(pc.measureText(text).width), [cv, c] = makeCanvas(w, 340);
  c.font = font; c.letterSpacing = '-14px'; c.textBaseline = 'middle';
  c.fillStyle = '#f4f7ff'; c.fillText(text, 0, 180);
  const t = texture(cv); t.wrapS = THREE.RepeatWrapping;
  const m = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), new THREE.MeshBasicMaterial({ map: t, alphaTest: .35, alphaToCoverage: true, toneMapped: false }));
  m.userData = { y, dir, ratio: w / 340 }; words.add(m);
}
words.position.z = -2;
// ---------- Layout ----------
let halfW = 1, halfH = 1, portrait = false, CS = 1;
const ring = new THREE.Vector3();
function resize() {
  const w = hero.clientWidth, h = hero.clientHeight;
  renderer.setSize(w, h, false);
  camera.aspect = w / h; camera.updateProjectionMatrix();
  halfH = Math.tan(THREE.MathUtils.degToRad(17.5)) * 8; halfW = halfH * camera.aspect;
  portrait = w / h < 1.1;
  // The ring is about 2.9 cards wide. It takes the space right of the name, or below it on phones.
  if (portrait) {
    const top = halfH * .36, bottom = -halfH + 132 / h * 2 * halfH;
    CS = Math.min(halfW * 2 / 2.75, (top - bottom) / 2.0);
    ring.set(0, (top + bottom) / 2, 0);
  } else {
    CS = Math.min(1.66, halfW * 1.17 / 2.95);
    ring.set(halfW * .455, -.08, 0);
  }
  words.children.forEach(m => {
    const rowH = Math.min(halfH * 1.05, halfW * .95), full = halfW * 2.7;
    m.scale.set(full, rowH, 1);
    m.material.map.repeat.x = full / (rowH * m.userData.ratio);
  });
}

// ---------- Pointer: spin the ring, bring a card forward, open the front one ----------
const mouse = new THREE.Vector2(9, 9), look = new THREE.Vector2(), eased = new THREE.Vector2();
const ray = new THREE.Raycaster();
let drag = null, hoverCard = -1, entered = document.documentElement.classList.contains('entered');
let spin = 0, speed = 0, goal = 0, touched = false, nextTurn = 4; // goal: how many cards the ring has turned
const front = () => ((-goal % COUNT) + COUNT) % COUNT;
const pick = e => {
  const r = canvas.getBoundingClientRect();
  mouse.set((e.clientX - r.left) / r.width * 2 - 1, 1 - (e.clientY - r.top) / r.height * 2);
  ray.setFromCamera(mouse, camera);
  return ray.intersectObjects(cards.map(c => c.g.children[1]), false)[0]?.object.userData.card ?? -1;
};
addEventListener('pointermove', e => {
  look.set(e.clientX / innerWidth * 2 - 1, 1 - e.clientY / innerHeight * 2);
  if (!drag || e.pointerId !== drag.id) return;
  const dx = e.clientX - drag.x;
  drag.moved ||= Math.abs(dx) > 6;
  if (!drag.moved) return;
  const next = drag.spin + dx / innerWidth * 2 * halfW / (1.05 * CS), dt = Math.max(1, e.timeStamp - drag.t) / 1000;
  speed = speed * .6 + (next - spin) / dt * .4; spin = next; drag.t = e.timeStamp;
}, { passive: true });
canvas.addEventListener('pointermove', e => {
  if (deal < 1 || drag) return;
  const card = pick(e);
  hoverCard = e.pointerType === 'mouse' ? card : -1;
  canvas.style.cursor = card < 0 ? '' : 'pointer';
});
canvas.addEventListener('pointerleave', () => { if (!drag) hoverCard = -1; });
canvas.addEventListener('pointerdown', e => {
  if (deal < 1 || e.button || drag) return;
  drag = { id: e.pointerId, card: pick(e), x: e.clientX, spin, t: e.timeStamp, moved: false };
  touched = true; speed = 0;
  canvas.setPointerCapture(e.pointerId); canvas.style.cursor = 'grabbing';
});
function drop(e, tap) {
  const d = drag; if (!d || e.pointerId !== d.id) return;
  drag = null; canvas.style.cursor = ''; hoverCard = -1;
  if (d.moved) { if (e.timeStamp - d.t > 80) speed = 0; goal = Math.round((spin + Math.max(-9, Math.min(9, speed)) * .15) / STEP); return; }
  if (!tap || d.card < 0) return;
  if (d.card === front()) { location.href = cards[d.card].data.file; return; }
  let turn = (d.card - front() + COUNT) % COUNT; if (turn > COUNT / 2) turn -= COUNT; // the short way round
  goal -= turn;
}
canvas.addEventListener('pointerup', e => drop(e, true)); canvas.addEventListener('pointercancel', e => drop(e, false));

// ---------- Animation ----------
let deal = entered ? 1 : 0, leaving = false, toss = 1, nextToss = 1.2, visible = true;
const DEAL = 2.8; // seconds
addEventListener('hero:enter', () => { entered = true; leaving = true; });
new IntersectionObserver(([e]) => { visible = e.isIntersecting; }).observe(hero);
const smooth = x => { x = Math.min(1, Math.max(0, x)); return x * x * (3 - 2 * x); };
const mix = THREE.MathUtils.lerp;
let time = 0;
const clock = new THREE.Clock(), deckTurn = new THREE.Euler(), local = new THREE.Vector3();
const ORDER = [4, 2, 0, 1, 3]; // the back cards land first, the front one last
const land = x => { x = Math.min(1, Math.max(0, x)) - 1; return 1 + 1.9 * x * x * x + .9 * x * x; }; // falls, dips a little, settles

function frame() {
  requestAnimationFrame(frame);
  const dt = Math.min(clock.getDelta(), .05);
  if (!visible) return;
  time += dt;
  const t = reduceMotion ? 0 : time, k = reduceMotion ? 1 : 1 - Math.exp(-dt * 5);
  eased.x += (look.x - eased.x) * k; eased.y += (look.y - eased.y) * k;
  const scrolled = Math.min(scrollY / innerHeight, 1);

  // Shuffle: the front card slides clear of the deck, moves back a layer at a time, then slides in behind.
  toss = Math.min(1, toss + dt / (leaving ? .4 : 1.05));
  if (!entered && !reduceMotion && toss === 1 && time > nextToss) {
    nextToss = time + 1.35; toss = 0;
    cards.forEach(c => { c.was = c.slot; c.slot = c.slot ? c.slot - 1 : cards.length - 1; });
  }
  if (entered && deal < 1 && toss === 1) deal = reduceMotion ? 1 : Math.min(1, deal + dt / DEAL); // finish the shuffle first

  const deckS = portrait ? Math.min(1.62, halfW * 1.4) : Math.min(2.05, halfW * .7), deckY = portrait ? .25 : .2, layer = .16 * deckS;
  if (deal < .3) {
    // The whole deck turns as one, so its cards stay parallel. On enter it lifts out of the top.
    const lift = Math.pow(deal / .3, 2) * (halfH + deckS * 1.6);
    deckTurn.set(-eased.y * .32 + Math.sin(t * .7) * .04, eased.x * .32 + Math.sin(t * .55) * .16, 0);
    cards.forEach(c => {
      const o = c.slot, last = c.was === 0 && toss < 1, from = mix(c.was, o, smooth((toss - .38) / .24));
      const out = last ? (smooth(toss / .38) - smooth((toss - .62) / .38)) * (deckS * 1.12 + .12) : 0;
      local.set(out + from * .05, from * .035, -from * layer).applyEuler(deckTurn);
      c.g.position.set(local.x, local.y + deckY + lift, local.z);
      c.g.rotation.set(deckTurn.x, deckTurn.y, -out * .025 + (o % 2 ? .02 : -.015) * from);
      c.g.scale.setScalar(deckS);
      c.insert.material.uniforms.uHot.value = 1; c.insert.material.uniforms.uDim.value = 1;
    });
  } else {
    // Until someone touches it, the ring turns one card every few seconds.
    if (deal === 1 && !touched && !reduceMotion && hoverCard < 0 && (nextTurn -= dt) < 0) { nextTurn = 4; goal--; }
    if (!drag) {
      if (reduceMotion) { spin = goal * STEP; speed = 0; }
      else for (let n = 0; n < 4; n++) { speed += ((goal * STEP - spin) * 38 - speed * 10.5) * dt / 4; spin += speed * dt / 4; }
    }
    const arrive = (deal - .3) / .7, wind = reduceMotion ? 0 : -2.6 * Math.pow(1 - arrive, 3);
    deckTurn.set(.05 - eased.y * .1, eased.x * .13 + Math.sin(t * .4) * .03, 0); // the ring tilts as one piece, so cards never cross
    cards.forEach((c, i) => {
      const at = place(i, spin + wind + scrolled * 1.1);
      const drop = (1 - land((arrive - ORDER[i] * .13) / .46)) * (halfH * 2 + CS * 1.6);
      c.hot += ((hoverCard === i ? 1 : 0) - c.hot) * k * 1.5;
      local.set(at.x * CS, at.y * CS, (at.z - 1) * CS).applyEuler(deckTurn);
      c.g.position.set(ring.x + local.x, ring.y + local.y + drop + scrolled * .6, local.z);
      c.g.rotation.set(deckTurn.x, deckTurn.y + at.yaw, 0);
      c.g.scale.setScalar(CS * (1 + c.hot * .05));
      const u = c.insert.material.uniforms;
      u.uHot.value = Math.max(c.hot, at.near * .4); u.uDim.value = Math.min(1, .3 + at.near * .75 + c.hot * .3);
    });
  }
  cards.forEach(c => c.insert.material.uniforms.uTilt.value.copy(eased)); glareU.value.copy(eased);

  // Opening words slide apart on enter.
  words.visible = deal < .6;
  if (words.visible) {
    const away = smooth(deal * 3);
    words.children.forEach(m => {
      m.position.y = deckY + away * halfH * 2.4;
      m.material.map.offset.x = (reduceMotion ? 0 : time * .035 * m.userData.dir);
    });
  }
  if (ink) {
    const u = ink.material.uniforms, s = scrollY / innerHeight;
    renderer.getDrawingBufferSize(u.uRes.value);
    u.uCur.value.set(window.INK.x, window.INK.y); u.uTime.value = window.INK.t; u.uScroll.value = s; u.uOff.value = scrollY * u.uPx.value;
  }
  renderer.render(scene, camera);
}

// ---------- Start ----------
await Promise.race([document.fonts.load(`820 100px "Public Sans"`), new Promise(r => setTimeout(r, 3000))]);
cards.forEach(c => { c.insert.material.uniforms.map.value = drawInsert(c.data, null); });
wordRow('Harsh Dalal  ', 0, 1);
resize();
addEventListener('resize', resize);
hero.classList.add('has-3d');
frame();
await Promise.all(cards.map(async c => {
  const img = await loadImage(LOOK[c.data.id][0]), u = c.insert.material.uniforms.map;
  u.value.dispose(); u.value = drawInsert(c.data, img);
}));
progress = 1; report(1);
