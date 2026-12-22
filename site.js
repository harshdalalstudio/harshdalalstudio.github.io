// Shared behaviour for every page. Each block only runs where its section exists.
const $ = (s, r = document) => r.querySelector(s);
const $$ = (s, r = document) => [...r.querySelectorAll(s)];
const reduceMotion = matchMedia('(prefers-reduced-motion: reduce)').matches;
const hover = matchMedia('(hover: hover) and (pointer: fine)').matches;
const store = { get: k => { try { return sessionStorage[k]; } catch { return null; } }, set: (k, v) => { try { sessionStorage[k] = v; } catch {} } };

// ---------- Clips and sound ----------
// Only one clip is "live" at a time; that is the one the sound switch controls.
let soundOn = store.get('sound') === '1';
let live = null;
function play(v, isLive = false) {
  if (!v) return;
  if (!v.getAttribute('src') && v.dataset.src) v.src = v.dataset.src;
  if (isLive) { if (live && live !== v) live.muted = true; live = v; }
  v.muted = !(isLive && soundOn);
  if (reduceMotion) return;
  v.play().catch(e => { if (e.name === 'NotAllowedError' && !v.muted) { v.muted = true; v.play().catch(() => {}); } }); // browsers may refuse sound before a click
}
const stop = v => { v.pause(); if (live === v) { v.muted = true; live = null; } };
const soundBtn = $('.sound-toggle');
function setSound(on) {
  soundOn = on; store.set('sound', on ? '1' : '0');
  soundBtn.setAttribute('aria-pressed', String(on));
  if (live) live.muted = !on;
}
setSound(soundOn);
soundBtn.addEventListener('click', () => setSound(!soundOn));

// The menu bar gets a dark fade once content can pass under it, and the phone menu closes when a link is used.
const pinned = $('.hero'); // home: the opening stays put for a while, so wait until it moves
const bar = () => document.documentElement.classList.toggle('scrolled', pinned ? pinned.getBoundingClientRect().top < -12 : scrollY > 12);
addEventListener('scroll', bar, { passive: true }); bar();
$('.menu').addEventListener('click', e => { if (e.target.closest('a')) $('.menu').hidePopover(); });

// Pause anything that scrolls out of view.
const onScreen = (node, enter, leave, threshold = .25) =>
  new IntersectionObserver(([e]) => e.isIntersecting ? enter() : leave(), { threshold }).observe(node);

// ---------- Full-film player ----------
const dlg = $('dialog.player'), dVid = $('video', dlg);
let opener = null, resume = null;
const FILMS = JSON.parse($('#films')?.textContent || '{}'); // story and steps for each film
document.addEventListener('click', e => {
  const t = e.target.closest('[data-full]');
  if (!t) return;
  opener = t; resume = live; live?.pause();
  $('#player-title').textContent = t.dataset.title;
  const f = FILMS[t.dataset.film];
  dVid.poster = f?.img || ''; dVid.src = t.dataset.full;
  $('.notes', dlg).hidden = !f; dlg.classList.toggle('tall', !!f?.tall);
  if (f) {
    $('.story', dlg).textContent = f.story; $('.tools', dlg).textContent = f.tools;
    $('.flow', dlg).replaceChildren(...f.made.map(([name, text]) => {
      const li = document.createElement('li'), b = document.createElement('b'), p = document.createElement('p');
      b.textContent = name; p.textContent = text; li.append(b, p); return li;
    }));
  }
  dlg.showModal(); dlg.scrollTop = 0;
  dVid.play().catch(() => {});
});
dlg.addEventListener('close', () => { dVid.pause(); dVid.removeAttribute('src'); dVid.load(); opener?.focus(); if (resume) play(resume, true); });
$('.player-close').addEventListener('click', () => dlg.close());
dlg.addEventListener('click', e => { if (e.target === dlg) dlg.close(); });

// ---------- Home: loader ----------
const loader = $('.loader');
if (loader) {
  if (document.documentElement.classList.contains('entered')) loader.remove();
  else {
    const num = $('.loader-count span', loader);
    let target = 0, shown = 0;
    addEventListener('hero:progress', e => { target = Math.max(target, e.detail); });
    setTimeout(() => { target = 1; }, 8000); // never wait forever
    (function count() {
      shown += (target - shown) * (reduceMotion ? 1 : .08);
      if (target >= 1 && shown > .995) shown = 1;
      num.textContent = Math.round(shown * 100);
      if (shown < 1) return requestAnimationFrame(count);
      loader.classList.add('ready');
      $('[data-enter="sound"]', loader).focus({ preventScroll: true });
    })();
    document.body.style.overflow = 'hidden';
    const behind = $$('body > *').filter(n => n !== loader); // keep the keyboard on the loader
    behind.forEach(n => { n.inert = true; });
    $$('[data-enter]', loader).forEach(b => b.addEventListener('click', () => {
      setSound(b.dataset.enter === 'sound');
      store.set('entered', '1');
      loader.classList.add('done');
      document.documentElement.classList.add('dealing');
      dispatchEvent(new Event('hero:enter'));
      document.body.style.overflow = '';
      behind.forEach(n => { n.inert = false; });
      setTimeout(() => { loader.remove(); document.documentElement.classList.add('entered'); }, 1400);
      $('.brand').focus({ preventScroll: true });
    }));
  }
}

// ---------- Home: the index. Point at a category or a frame and its films are wired together ----------
const index = $('.index');
if (index) {
  const groups = $$('.group', index), path = $('.wire path', index), ports = $('.ports g', index);
  const vid = $('.preview video', index), still = $('.preview img', index);
  const wide = matchMedia('(min-width: 861px)');
  let on = null, inView = false, clipOf = null;
  function draw(animate) {
    if (!wide.matches || !on) return;
    const o = index.getBoundingClientRect(), at = (n, x, y) => { const r = n.getBoundingClientRect(); return [r.left - o.left + r.width * x, r.top - o.top + r.height * y]; };
    const h = at($('h2 a', on), 1, .5); h[0] += 14;
    // Plugs in at the left of each frame and leaves from the right, like a patch cable.
    const stops = $$('li img', on).map(i => [at(i, 0, .5), at(i, 1, .5)]).sort((a, b) => a[0][0] - b[0][0]);
    let from = h, d = '', dots = [h];
    stops.forEach(([a, b], n) => {
      const dx = a[0] - from[0], k = Math.abs(a[1] - from[1]) < 60 && dx > 0 ? dx * .5 : Math.max(46, Math.abs(dx) * .5);
      d += `M${from}C${from[0] + k} ${from[1]} ${a[0] - k} ${a[1]} ${a}`;
      dots.push(a); if (n < stops.length - 1) dots.push(b); from = b;
    });
    path.setAttribute('d', d);
    ports.replaceChildren(...dots.map(([x, y]) => { const c = document.createElementNS('http://www.w3.org/2000/svg', 'circle'); c.setAttribute('cx', x); c.setAttribute('cy', y); c.setAttribute('r', 4); return c; }));
    if (animate && !reduceMotion) path.animate([{ strokeDashoffset: 1 }, { strokeDashoffset: 0 }], { duration: 900, easing: 'cubic-bezier(.23,1,.32,1)' });
  }
  function preview(a) {
    if (!wide.matches || clipOf === a) return;
    clipOf = a; still.src = $('img', a).src; vid.classList.remove('ready'); vid.pause();
    if (a.dataset.clip && inView && !reduceMotion) { vid.src = a.dataset.clip; play(vid, true); }
  }
  vid.addEventListener('playing', () => vid.classList.add('ready'));
  function activate(g, a) {
    if (g !== on) { on = g; groups.forEach(x => x.classList.toggle('on', x === g)); draw(true); }
    preview(a || $('li a', g));
  }
  groups.forEach(g => {
    const from = t => activate(g, t.closest('li a'));
    g.addEventListener('pointerover', e => { if (e.pointerType === 'mouse') from(e.target); });
    g.addEventListener('focusin', e => from(e.target));
  });
  onScreen(index, () => { inView = true; clipOf = null; activate(on || groups[0]); }, () => { inView = false; stop(vid); }, .3);
  addEventListener('resize', () => draw()); addEventListener('load', () => draw());
  document.fonts?.ready.then(() => draw());
}

// ---------- Home: the statement lights up as you scroll ----------
const fill = $('.fill');
if (fill && !reduceMotion) {
  fill.innerHTML = fill.textContent.split(' ').map(w => `<span>${w}</span>`).join(' ');
  const words = $$('span', fill);
  const paint = () => {
    const r = fill.getBoundingClientRect(), p = (innerHeight * .85 - r.top) / (r.height + innerHeight * .3);
    words.forEach((w, i) => { w.style.opacity = Math.min(1, Math.max(.22, p * (words.length + 3) - i)); });
  };
  addEventListener('scroll', paint, { passive: true }); addEventListener('resize', paint); paint();
}

// ---------- Cinematic: screening room ----------
const screen_ = $('.screening');
if (screen_) {
  const vid = $('video', screen_), frame = $('.screen-frame', screen_);
  const h = $('.screen-foot h2', screen_), p = $('.screen-foot p', screen_), act = $('.screen-actions', screen_);
  const btns = $$('.playlist button', screen_);
  let shown = false;
  function select(b, fromUser) {
    btns.forEach(x => x.setAttribute('aria-pressed', String(x === b)));
    const d = b.dataset, name = $('b', b).textContent;
    h.textContent = name; p.textContent = d.note;
    act.replaceChildren();
    const w = document.createElement('button');
    w.type = 'button'; w.className = 'btn'; w.textContent = 'Watch film';
    w.dataset.full = `videos/full/${d.slug}.mp4`; w.dataset.title = name; w.dataset.film = d.slug;
    act.append(w);
    vid.poster = d.img; vid.src = `videos/hq/${d.slug}.mp4`;
    if (shown) play(vid, true);
    if (!reduceMotion) frame.animate([{ opacity: .2 }, { opacity: 1 }], { duration: 350, easing: 'ease-out' });
    if (fromUser) {
      history.replaceState(null, '', '#' + d.slug);
      if (frame.getBoundingClientRect().top < 0) frame.scrollIntoView({ block: 'center', behavior: reduceMotion ? 'auto' : 'smooth' });
    }
  }
  btns.forEach(b => b.addEventListener('click', () => select(b, true)));
  select(btns.find(b => '#' + b.dataset.slug === location.hash) || btns[0]);
  frame.addEventListener('click', () => act.firstElementChild?.click());
  onScreen(frame, () => { shown = true; if (vid.getAttribute('src')) play(vid, true); }, () => { shown = false; stop(vid); });
}

// ---------- Anime: opening panels ----------
const panels = $('.panels');
if (panels) {
  const all = $$('.panel', panels);
  let inView = false;
  const open = x => all.forEach(q => {
    const on = q === x;
    q.classList.toggle('open', on);
    $('.panel-open', q).setAttribute('aria-expanded', String(on));
    $('.panel-more', q).inert = !on;
    on && inView ? play($('video', q), true) : stop($('video', q));
  });
  all.forEach(q => {
    if (hover) q.addEventListener('pointerenter', () => { if (!q.classList.contains('open')) open(q); });
    $('.panel-open', q).addEventListener('click', () => q.classList.contains('open') ? $('[data-full]', q).click() : open(q));
  });
  open(all.find(q => '#' + q.id === location.hash) || all[0]);
  onScreen(panels, () => { inView = true; open($('.panel.open', panels)); }, () => { inView = false; $$('video', panels).forEach(stop); });
}

// ---------- Comparison (blockout and pixel pages) ----------
$$('.compare').forEach(cmp => {
  const range = $('input', cmp), a = $('.cmp-block', cmp), b = $('.cmp-final', cmp);
  range.addEventListener('input', () => cmp.style.setProperty('--split', range.value + '%'));
  let on = false;
  const start = () => { if (on) { play(a); play(b); } };
  b.addEventListener('timeupdate', () => { if (Math.abs(a.currentTime - b.currentTime) > .08 && a.readyState > 1) a.currentTime = b.currentTime; });
  onScreen(cmp, () => { on = true; if (b.getAttribute('src')) start(); }, () => { on = false; a.pause(); b.pause(); });
  // With a mouse, the divider follows the cursor.
  if (hover) cmp.addEventListener('pointermove', e => {
    const r = cmp.getBoundingClientRect();
    range.value = Math.round((e.clientX - r.left) / r.width * 100);
    range.dispatchEvent(new Event('input'));
  });
  const shots = $$('.shots button');
  if (!shots.length) return;
  const pick = s => {
    shots.forEach(x => x.setAttribute('aria-pressed', String(x === s)));
    b.poster = s.dataset.img; a.src = s.dataset.a; b.src = s.dataset.b;
    $('.bench-now').innerHTML = `<b></b> from ${s.dataset.film}`;
    $('.bench-now b').textContent = $('span', s).textContent;
    start();
  };
  shots.forEach(s => s.addEventListener('click', () => pick(s)));
  pick(shots.find(s => s.getAttribute('aria-pressed') === 'true'));
});

$$('.clip.auto').forEach(v => onScreen(v, () => play(v), () => v.pause()));
