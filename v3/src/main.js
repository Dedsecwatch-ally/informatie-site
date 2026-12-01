import { gsap } from 'gsap';
import Lenis from 'lenis';
import { $, $$, root, isStatic, fine, mobile, clamp } from './ui/dom.js';
import { rolls, loader, menu, news, cursor, soundToggle, routes, turnPages, landing } from './ui/chrome.js';
import { sound } from './ui/sound.js';
import { whatPage } from './ui/what.js';
import { workPage } from './ui/work.js';
import { deckPage } from './ui/deck.js';
import { scrollfx } from './ui/scrollfx.js';
import { watchLinks } from './ui/prefetch.js';

window.__booted = true;
const coarse = matchMedia('(pointer: coarse)').matches, low = mobile;
const ss = (a, b, x) => { const t = clamp((x - a) / (b - a)); return t * t * (3 - 2 * t); };
const PAGE = root.dataset.page, debug = import.meta.env.DEV || /[?&]capture/.test(location.search);
let progress = 0.02, onOpen = null;
const opening = PAGE === 'home' && root.classList.contains('loading');
// On home the count follows the work itself: each job moves it by its weight as it finishes.
const job = (w, p) => Promise.resolve(p).catch(console.error).then((r) => { progress = Math.min(1, progress + w * 0.98); return r; });
if (PAGE === 'home' && !isStatic()) ['stage', 'page', 'hero', 'cine'].forEach((n) => ({ stage: () => import('./gl/stage.js'), page: () => import('./gl/page.js'), hero: () => Promise.all([import('./gl/hero.js'), import('@dimforge/rapier3d-compat')]), cine: () => import('./gl/cine.js') })[n]().catch(() => {}));
loader(() => progress, () => onOpen?.()); rolls(); news(); soundToggle();
let lenis = null;
// A hard flick cannot rush the page: the target may run only RUSH screens ahead of the view, and the glide covers about six times that lead each second.
const RUSH = 0.28;
const pace = (d) => { if (!lenis || !d.deltaY || !d.event.type.includes('wheel')) return; const s = Math.sign(d.deltaY), room = innerHeight * RUSH - s * (lenis.targetScroll - lenis.animatedScroll); d.deltaY = s * Math.min(Math.abs(d.deltaY), Math.max(0.01, room)); }; // never 0: Lenis would hand the event back to the browser
if (!isStatic()) { lenis = new Lenis({ lerp: 0.1, wheelMultiplier: 0.9, virtualScroll: pace }); gsap.ticker.add((t) => lenis?.raf(t * 1000)); gsap.ticker.lagSmoothing(0); }
const nav = menu(lenis), route = routes(lenis, () => nav.close()); turnPages(route); landing(lenis); cursor(); if (!isStatic()) watchLinks();

// Text split into lines and words: a plain copy for assistive tech, a split copy for the eye
$$('[data-lines]').forEach((el) => {
  const sr = document.createElement('span'), vis = document.createElement('span'); sr.className = 'sr'; sr.textContent = $$('.ln', el).map((l) => l.textContent).join(' '); vis.setAttribute('aria-hidden', 'true');
  $$('.ln', el).forEach((l) => { const mark = $('.swoosh-at', l), t = l.textContent.trim().split(/\s+/); l.replaceChildren(...t.flatMap((w, i) => { const s = document.createElement('span'); s.className = mark ? 'w swoosh-at' : 'w'; s.textContent = w; return i ? [' ', s] : [s]; })); vis.append(l, ' '); }); el.replaceChildren(sr, vis);
});

// Dialogs
const dlg = $('.case'); if (dlg) { $$('.card-btn').forEach((b) => b.addEventListener('click', () => { $('#case-t').textContent = b.dataset.title; $('#case-g').textContent = b.dataset.tags; $('#case-x').textContent = b.dataset.text; dlg.showModal(); lenis?.stop(); })); dlg.addEventListener('close', () => lenis?.start()); dlg.addEventListener('click', (e) => { if (e.target === dlg) dlg.close(); }); }
const player = $('.player'), film = player && $('video', player); let reelSeen = false, reelPage = null, opening3 = null;
if (player) {
  // a real film plays in the dialog; without one, the artwork itself grows to fill the screen behind it
  const grow = (to) => { if (film || !reelPage) return; opening3?.kill(); root.classList.toggle('reel-full', to === 1); opening3 = gsap.to(reelPage, { full: to, duration: 1.1, ease: 'expo.inOut' }); };
  $('.reel-play').addEventListener('click', () => { player.showModal(); lenis?.stop(); if (film) { film.currentTime = 0; film.play().catch(() => {}); } else { player.classList.add('art'); grow(1); } }); player.addEventListener('close', () => { film?.pause(); grow(0); lenis?.start(); });
  new IntersectionObserver(([e]) => { reelSeen = e.isIntersecting; sync(); }, { rootMargin: '4% 0px' }).observe($('.reel'));
}
function sync() { if (reelPage) { reelPage.reelOn = reelSeen && !document.hidden; } }

// Card colour wipe: opens from where the pointer enters, closes to where it leaves
$$('.vivid .card-btn').forEach((b) => {
  const md = $('.media', b), at = (x, y) => { const w = md.offsetWidth, h = md.offsetHeight; md.style.setProperty('--wx', x.toFixed(1) + 'px'); md.style.setProperty('--wy', y.toFixed(1) + 'px'); md.style.setProperty('--wr', (Math.hypot(Math.max(x, w - x), Math.max(y, h - y)) + 2).toFixed(1)); };
  const from = (e) => { const r = md.getBoundingClientRect(); at(clamp(e.clientX - r.left, 0, r.width), clamp(e.clientY - r.top, 0, r.height)); }, open = () => +getComputedStyle(md).getPropertyValue('--wipe') || 0;
  b.addEventListener('pointerenter', (e) => { if (open() < 0.02) from(e); }); b.addEventListener('pointerleave', (e) => { if (open() > 0.98) from(e); }); b.addEventListener('focus', () => { if (open() < 0.02) at(md.offsetWidth / 2, md.offsetHeight / 2); });
});

// Team
const teamBtn = $('.next-person'); let person = 0, onPerson = null;
const showPerson = (i) => { person = i; ['.who-l', '.who-r', '.team-stills'].forEach((s) => $$(`${s} > :is(.person,.still)`).forEach((p, k) => p.classList.toggle('on', k === i))); $('.person-line i').style.setProperty('--p', (i + 1) / 4); };
if (teamBtn) { showPerson(0); teamBtn.addEventListener('click', () => { showPerson((person + 1) % 4); onPerson?.(person); }); }

/* ---------- scroll choreography in the DOM ---------- */
const cineEnd = $('.cine-end');
const head = $('.work-head'), headS = head && $('h2 span', head), grid = $('.work-grid'), bar = $('.work-bar'), barS = bar && $('span', bar), cards = $$('.card'), cine = $('.cine'), hello = $('.hello'), phil = $('.phil'), phLead = $('.phil-pin .lead'), site = $('.site') || $('.next'), tick = $('.tick');
const cineBits = cine && { h: $('.cine-h'), w: $('.cine-word'), l: $$('.cine-lines li'), g: $('.cine-go'), s: $$('.cine-stills .still') };
const voy = $('.voyage') && { el: $('.voyage'), a: $$('.planet-a .w'), b: $$('.planet-b .w'), A: $('.line-a'), B: $('.line-b'), la: $$('.line-a .w'), lb: $$('.line-b .w'), mark: $('.swoosh-at'), cue: $('.cue.right'), two: $('.v-two'), three: $('.v-three'), team: $('.team') };
const pin = (el) => { const r = el.getBoundingClientRect(); return clamp(-r.top / Math.max(1, r.height - innerHeight)); };
let deckUI = null;
const S = { reel: false, cine: 0, k: 9, horizon: 0, cineOn: false, v: 0, team: 0, out: 0, sw: { x: 0, y: 0, w: 1 }, lit: 0.5, spark: 0 };
const CH = [0.28, 0.385, 0.49, 0.595, 0.7], set = (el, k, v) => { if (el['_' + k] !== v) { el['_' + k] = v; el.style.setProperty(k, v); } };
// Elements the frame loop reads are looked up once, not every frame.
const nextEl = $('.next'), reelEl = $('.reel'), reelPlay = $('.reel-play'), reelSlot = $('.reel-slot'), reelSpans = reelPlay ? $$('span', reelPlay) : [], reelPluses = $$('.reel-plus');
let headM = null, voyGeo = null; const voyReset = () => { voyGeo = null; }; addEventListener('resize', voyReset); document.fonts?.ready.then(voyReset);
// Every layout read happens first, before any style is written, so the browser lays the page out once per frame instead of once per section.
function dom() {
  const vh = innerHeight, y = scrollY, still = isStatic();
  const gR = head && !still ? grid.getBoundingClientRect() : null, cR = cine ? cine.getBoundingClientRect() : null, sR = site.getBoundingClientRect(), nR = nextEl.getBoundingClientRect(), hR = hello ? hello.getBoundingClientRect() : null;
  const rR = !still && cineBits && reelEl ? reelEl.getBoundingClientRect() : null, slR = rR ? reelSlot.getBoundingClientRect() : null, vR = voy ? voy.el.getBoundingClientRect() : null, tR = voy ? voy.team.getBoundingClientRect() : null;
  let hA = null, hB = null, hK = 1; if (gR && !(gR.top <= 0 && gR.bottom > 0) && gR.top < vh) { hA = headS.parentElement.getBoundingClientRect(); hB = barS.getBoundingClientRect(); hK = barS.offsetHeight / headS.offsetHeight; }
  if (voy && !still && !voyGeo) voyGeo = { ax: voy.A.offsetLeft + Math.max(...voy.la.map((w) => w.offsetLeft + w.offsetWidth)) + 48, bl: voy.B.offsetLeft };
  S.siteTop = sR.top;
  if (gR) { // the title shrinks into its own bar, and is only pinned once the grid begins
    const g = gR, on = g.top <= 0 && g.bottom > 0, e = on ? 1 : ss(0, 1, (vh * 0.55 - g.top) / (vh * 0.55)); bar.classList.toggle('on', on); head.classList.toggle('docked', on);
    if (!headM?.isConnected) headM = $('.line-mask', headS); if (!on && e > 0 && g.top < vh && hA) { const a = hA, b = hB, k = hK, dx = headM ? +gsap.getProperty(headM, 'x') || 0 : 0; set(headS, 'transform', `translate(${((b.left - a.left) * e - dx * e * (1 + (k - 1) * e)).toFixed(1)}px,${((b.bottom - a.bottom) * e).toFixed(1)}px) scale(${(1 + (k - 1) * e).toFixed(4)})`); } else if (e === 0) set(headS, 'transform', 'none');
  }
  set(tick, '--p', (y / Math.max(1, document.documentElement.scrollHeight - vh)).toFixed(4));
  let dark = PAGE === 'who';
  if (cine) {
    const r = cR, p = clamp(-r.top / Math.max(1, r.height - vh)); S.cine = p; const k = r.top / vh; S.k = k; S.cineOn = k < (still ? 0.28 : 0.4); S.horizon = ss(-0.16, 0.42, k); const b = cineBits;
    root.classList.toggle('in-room', !still && p > 0.705 && p < 0.965 && S.cineOn); set(b.h, '--o', (S.cineOn ? ss(0.015, 0.06, p) * (1 - ss(0.112, 0.142, p)) : 0).toFixed(3));
    set(b.w, '--o', (still ? ss(0.15, 0.17, p) * (1 - ss(0.27, 0.31, p)) : 0).toFixed(3));
    b.l.forEach((l, i) => { const m = (CH[i] + CH[i + 1]) / 2, k = 1 - ss(0.024, 0.05, Math.abs(p - m)); set(l, '--o', k.toFixed(3)); set(l, '--ty', ((m - p) * 400).toFixed(1) + 'px'); set(l, 'visibility', k > 0.01 ? 'visible' : 'hidden'); });
    const go = ss(0.987, 0.996, p); set(b.g, '--o', go.toFixed(3)); set(b.g, '--v', go > 0.02 ? 'visible' : 'hidden');
    const e1 = ss(0.968, 0.984, p), e2 = ss(0.974, 0.99, p);
    set(cineEnd, '--o', Math.max(e1, still ? ss(0.97, 0.99, p) : 0).toFixed(3)); set(cineEnd, '--o1', e1.toFixed(3)); set(cineEnd, '--o2', e2.toFixed(3)); set(cineEnd, '--v', e1 > 0.01 || still ? 'visible' : 'hidden');
    if (still) { const at = [0.25, 0.33, 0.44, 0.545, 0.65, 0.78, 0.91, 0.99]; b.s.forEach((im, i) => { const lo = i ? (at[i - 1] + at[i]) / 2 : -1, hi = i < 7 ? (at[i] + at[i + 1]) / 2 : 2; set(im, '--o', (ss(lo - 0.02, lo + 0.02, p) * (1 - ss(hi - 0.02, hi + 0.02, p))).toFixed(3)); }); }
    dark = k < 0.82 && r.bottom > 80;
    if (p < 0.97) set(cineBits.g, '--v', 'hidden');
  }
  const sr = sR, nr = nR; if (sr.top < 60) dark = false; if (nr.top < 60) dark = true; root.classList.toggle('over-foot', sr.top < 60 && nr.top >= 60 && !nav.isOpen());
  if (nav.isOpen()) dark = false;
  if (hello) root.classList.toggle('in-field', !nav.isOpen() && hR.bottom > 46);
  else if (deckUI) root.classList.toggle('in-field', !nav.isOpen() && sr.top >= 60 && nr.top >= 60 && deckUI.onField());
  if (root.dataset.tone !== (dark ? 'dark' : 'light')) root.dataset.tone = dark ? 'dark' : 'light';
  if (voy) {
    const v = S.v = clamp(-vR.top / Math.max(1, vR.height - vh)) * 6, W = innerWidth, tt = tR.top; S.team = tt < vh * 0.55 ? ss(vh * 0.55, 0, tt) + 0.002 : 0; S.out = ss(vh, vh * 0.58, tt);
    if (!still) {
      const show = (el, on) => set(el, 'visibility', on ? 'visible' : 'hidden'); set(voy.cue, 'opacity', (1 - ss(0.05, 0.3, v)).toFixed(3)); show(voy.cue, v < 0.35); show(voy.two, v > 0.8 && v < 3.1); show(voy.three, v > 3.4);
      // scene 2: the left block leaves first, then the right, word by word
      [[voy.a, 2.0, -1], [voy.b, 2.48, 1]].forEach(([ws, at, dir]) => ws.forEach((w, i) => { const q = ss(0, 1, (v - at - (i / ws.length) * 0.3) / 0.22), n = ss(0, 1, (v - 0.95 - (i / ws.length) * 0.16) / 0.22); set(w, 'opacity', (n * (1 - q)).toFixed(3)); set(w, 'transform', `translate(${(dir * q * 110).toFixed(1)}px,${((1 - n) * 24).toFixed(1)}px)`); }));
      if (v > 0.1 && v < 2.2) { const r = voy.mark.getBoundingClientRect(), y0 = r.bottom; S.sw.x = r.left; S.sw.y = y0; S.sw.w = r.width; }
      // scene 3: two lines light up, then travel left together
      const go = ss(4.95, 5.92, v); set(voy.three, 'opacity', ss(3.42, 3.62, v).toFixed(3)); let lit = -1, edge = 0.5;
      voy.la.forEach((w, i) => set(w, '--o', ss(0, 1, (v - 3.6 - (i / voy.la.length) * 0.62) / 0.16).toFixed(3)));
      voy.lb.forEach((w, i) => { const o = ss(0, 1, (v - 4.36 - (i / voy.lb.length) * 0.56) / 0.14); set(w, '--o', o.toFixed(3)); if (o > 0.02) lit = i; });
      const { ax, bl } = voyGeo; set(voy.A, 'transform', `translateX(${(-go * ax).toFixed(1)}px)`);
      const enter = 1 - ss(4.22, 4.95, v), bx = enter * (W - bl + 30) + go * (W * (W > 860 ? 0.2 : 0.06) - bl); set(voy.B, 'transform', `translateX(${bx.toFixed(1)}px)`);
      if (lit >= 0) { const r = voy.lb[lit].getBoundingClientRect(); edge = clamp((r.left + r.width / 2) / W); } S.lit += (edge - S.lit) * 0.12; S.spark = ss(4.3, 4.5, v) * (1 - ss(4.98, 5.3, v));
    }
  }
  if (rR) { const sl = reelPlay, r = rR, k = clamp(1 - Math.abs(r.top) / (vh * 0.7)) ; const on = r.top <= 0 ? 1 : ss(0.1, 1, k); set(sl, '--x', '0px'); reelSpans.forEach((s, i) => set(s, '--x', `${((1 - on) * (i ? 26 : -26)).toFixed(2)}vw`)); set(sl, 'opacity', on.toFixed(3)); reelPluses.forEach((p) => set(p, 'opacity', ss(0.8, 1, on).toFixed(3))); S.reel = r.top < vh * 0.3 && r.bottom > 0; const sb = slR; root.classList.toggle('over-reel', r.top <= 0 && sb.top < 30 && sb.bottom > 52 && !nav.isOpen()); }
}
const workUI = workPage(lenis);
scrollfx(lenis);
if (!lenis) { addEventListener('scroll', dom, { passive: true }); dom(); }

deckUI = deckPage(() => lenis); const whatUI = whatPage(isStatic() ? null : deckUI);
/* ---------- WebGL ---------- */
function bail(e) { console.error(e); root.classList.add('static', 'no-gl'); root.classList.remove('reel-full', 'gl-cards', 'arriving', 'loading'); lenis?.destroy(); lenis = null; addEventListener('scroll', dom, { passive: true }); dom(); }
// Contact needs no 3D stage, only the heap of shapes.
async function bootField() {
  const { Field } = await import('./gl/field.js'); await document.fonts.ready; const f = new Field(hello, $('canvas', hello), low); let rz, lw = innerWidth, first = true;
  addEventListener('resize', () => { clearTimeout(rz); rz = setTimeout(() => { if (coarse && innerWidth === lw) return; lw = innerWidth; if (isStatic()) f.still(); else f.resize(); }, 120); });
  progress = 1; if (isStatic()) { f.still(); return; } if (debug) window.__field = f;
  addEventListener('pointermove', (e) => { if (e.pointerType !== 'touch') f.point(e.clientX, e.clientY); }, { passive: true }); document.addEventListener('mouseleave', () => f.leave());
  addEventListener('touchmove', (e) => f.point(e.touches[0].clientX, e.touches[0].clientY), { passive: true }); ['touchend', 'touchcancel'].forEach((n) => addEventListener(n, () => f.leave(), { passive: true }));
  document.addEventListener('visibilitychange', () => { if (document.hidden) { gsap.ticker.sleep(); sound.pause(); } else { gsap.ticker.wake(); sound.resume(); } });
  gsap.ticker.add((t, ms) => { if (document.hidden) return; dom(); if (first) { first = false; route.arrive(); } if (!root.classList.contains('loading') && !nav.isOpen()) f.update(Math.min(0.05, ms / 1000)); });
}
async function boot() {
  if (hello) { bootField().catch(bail); return; }
  if (isStatic()) { progress = 1; return; }
  let what = null, globe = null, fluid = null, stage, win = null, page = null, hero = null, cin = null, who = null, cinLoading = null;
  try {
    const { Stage } = await import('./gl/stage.js'); if (opening) job(0.12); else progress = 0.35; stage = new Stage($('#gl'), { low, coarse, msaaCanvas: PAGE !== 'who', ...(PAGE === 'who' && { budget: 1.35e6, samples: 2 }) }); stage.time = 0;
    if (PAGE === 'who') { const { Who } = await import('./gl/who.js'); who = new Who(stage); await who.init(); onPerson = (i) => who.show(i); }
    else { const { Page } = await import('./gl/page.js'); page = new Page(stage); }
    if (!opening) progress = 0.6;
    if (PAGE === 'home') {
      const { Hero } = await import('./gl/hero.js'); hero = new Hero(stage); page.addCloth($('[data-hero]'), $('[data-slot]')); reelPage = page; sync(); if (import.meta.env.DEV && /[?&]export\b/.test(location.search)) import('./gl/reel-export.js').then((x) => x.reelExport()); win = new (await import('./gl/window.js')).Window(stage, $('.win'), $('.phil-stage'));
      page.addRibbon($('.reel'), [[0.75, -0.25, -0.125], [0.42, 0.12, -0.105], [-0.1, 0.3, -0.075], [-0.48, 0.56, -0.06], [-0.34, 0.86, -0.05], [0.02, 0.8, -0.07], [0.36, 0.5, -0.085], [0.95, 0.3, -0.125]], { radius: 0.0135, fly: true }); // only while the card is in flight
      page.addRibbon(phil, [[-0.72, 0.3, -0.025], [-0.4, 0.34, -0.025], [-0.12, 0.5, 0.0225], [0.1, 0.72, 0.0175], [0.3, 0.64, -0.0225], [0.26, 0.4, -0.025], [0.04, 0.44, 0.0225], [-0.12, 0.74, 0.025], [-0.3, 1.0, -0.02], [-0.16, 1.2, -0.025], [0.0, 1.3, 0.02], [0.02, 1.62, 0.015], [-0.2, 1.8, -0.02], [-0.4, 1.66, -0.025], [-0.75, 1.9, -0.05]], { radius: 0.011, from: 0.14, to: 0.74 });
    }
    if (page && fine && $('.cards')) { root.classList.add('gl-cards'); page.addCards($$('.media')); }
    if (whatUI) { const { What } = await import('./gl/what.js'); what = new What(stage, whatUI); await what.init(); whatUI.bind(what); if (/[?&]capture/.test(location.search)) window.__what = what; }
    if (workUI) { const { Globe } = await import('./gl/globe.js'); const g = new Globe(stage, workUI); await g.init(); workUI.bind(g); globe = g; if (/[?&]capture/.test(location.search)) window.__globe = g; }
    page?.resize();
  } catch (e) { bail(e); return; }
  if (debug) Object.assign(window, { __stage: stage, __S: S, __dom: dom, __get: () => ({ page, hero, cin, who }), __loadCine: () => loadCine() });
  $('#gl').addEventListener('webglcontextlost', (e) => { e.preventDefault(); bail('WebGL context lost'); });
  const sizeHero = () => { if (!hero) return; const r = $('[data-hero]').getBoundingClientRect(); hero.resize(r.width / r.height, r.width * Math.min(stage.dpr, 1.5), r.height * Math.min(stage.dpr, 1.5)); };
  sizeHero(); const heroUp = hero ? hero.init().catch(console.error) : Promise.resolve();
  const loadCine = () => (cinLoading ||= import('./gl/cine.js').then(async ({ Cine }) => { const c = new Cine(stage); await c.init(); cin = c; return c; }).catch(console.error));
  if (cine) new IntersectionObserver(([e], o) => { if (e.isIntersecting) { o.disconnect(); loadCine(); } }, { rootMargin: '350% 0px' }).observe(cine);
  let rz, lw = innerWidth; const onSize = () => { stage.resize(); page?.resize(); sizeHero(); }; addEventListener('resize', () => { clearTimeout(rz); rz = setTimeout(() => { if (coarse && innerWidth === lw) return; lw = innerWidth; onSize(); }, 120); });
  // liquid trail: every hover pointer, in its lighter form on tablets
  if (fine) import('./gl/fluid.js').then(({ Fluid }) => { const f = new Fluid(stage, PAGE === 'who' ? 16 : 20, low ? 1 : 0), skip = (t) => S.reel || page?.full > 0 || nav.isOpen() || !!t?.closest?.('input,textarea,select,video,dialog,.menu,.field,.reel-play'); fluid = f; (window.requestIdleCallback || setTimeout)(() => f.warm()); addEventListener('pointermove', (e) => { if (e.pointerType === 'mouse' || e.pointerType === 'pen') f.move(e.clientX, e.clientY, skip(e.target)); }, { passive: true }); document.addEventListener('mouseleave', () => f.leave()); if (debug) window.__fluid = f; }).catch(console.error);
  // pointer and touch
  let nx = 0, ny = 0, tilt = 0; const card = $('[data-hero]');
  const move = (x, y) => { nx = (x / innerWidth) * 2 - 1; ny = 1 - (y / innerHeight) * 2; cin?.ptr.set(nx, ny); who?.point(nx, ny); what?.ptr.set(nx, ny); if (hero && card) { const r = card.getBoundingClientRect(), u = (x - r.left) / r.width, v = 1 - (y - r.top) / r.height; if (u > 0 && u < 1 && v > 0 && v < 1) hero.pointer(u, v); else hero.pointer(null); } };
  addEventListener('pointermove', (e) => { if (e.pointerType !== 'touch') { move(e.clientX, e.clientY); page?.pointReel(e.clientX, e.clientY, !!e.target.closest?.('.reel-btn')); } }, { passive: true }); document.addEventListener('mouseleave', () => { hero?.pointer(null); page?.pointReel(-1e5, 0, false); });
  addEventListener('touchmove', (e) => move(e.touches[0].clientX, e.touches[0].clientY), { passive: true }); addEventListener('touchend', () => hero?.pointer(null), { passive: true });
  document.addEventListener('visibilitychange', () => { sync(); if (document.hidden) { gsap.ticker.sleep(); sound.pause(); } else { gsap.ticker.wake(); sound.resume(); stage.rest(); } });
  // Each cinematic scene is drawn once, unseen, ahead of time so the cut to space does not stutter.
  const WARM = [0.07, 0.2, 0.4, 0.78, 0.92]; let warm = 0, wait = 0, warmed = null, smooth = 0, settle = null, ready = !opening && !hero;
  if (opening) {
    const inTime = (p, ms) => Promise.race([p, new Promise((r) => setTimeout(r, ms))]), nTex = 4, tex = page.cards.length ? nTex : 0; onOpen = () => { stage.rest(); hero.leap(); };
    const all = [job(0.16, heroUp), job(0.06, document.fonts.ready), job(0.26, loadCine())];
    if (tex) { let k = 0; all.push(page.preload(tex, () => { if (k++ < tex) job(0.14 / tex); })); } else all.push(job(0.14, page.preload(0)));
    page.reel.setSize(64, 32); page.reel.render(); all.push(job(0.06)); // compiles the reel before it is needed
    // then one unseen frame of every scene, and a short run of steady frames before the page opens
    Promise.all(all).then(() => job(0.12, inTime(new Promise((r) => { if (!cin) r(); else warmed = r; }), 4000))).then(() => job(0.08, inTime(new Promise((r) => { smooth = 0; settle = r; }), 1200))).then(() => { progress = 1; });
  } else if (hero) Promise.race([heroUp, new Promise((r) => setTimeout(r, 3500))]).then(() => { ready = true; });
  let first = true, hold = false, covT = 0; window.__hold = (v) => { hold = v; };
  gsap.ticker.add((t, ms) => {
    if (hold || document.hidden) return; const dt = Math.min(0.05, ms / 1000); stage.time += dt; dom(); const vh = innerHeight;
    // nothing to draw behind an open menu or a film
    const cov = nav.isOpen() || (player?.open && film); covT = cov ? covT + dt : 0; if (cov && covT > 1.1 && !first) { stage.rest(); return; }
    try {
      const siteOn = S.siteTop > 30; if (siteOn) {
        if (who) who.render(S, dt);
        else if (S.cineOn && cin) cin.render(S.cine, dt, { earth: S.horizon });
        else if (S.cineOn) { const r = stage.renderer; r.setRenderTarget(null); r.setClearColor(0, 1); r.clear(); }
        else { if (what) { if (!/(loading|arriving)/.test(root.className)) what.enter(); what.update(dt, stage.time, whatUI.scroll()); } if (globe) { if (!/(loading|arriving)/.test(root.className)) globe.enter(); globe.update(dt, stage.time); } page.update(dt, lenis?.velocity || 0, hero?.out.texture); const heroOn = hero && scrollY < vh * 1.3 && page.p < 0.5; /* past half way the card shows only the reel */ if (heroOn) { const fly = page.p > 0.04; if (fly) hero.pointer(null); else tilt = nx; /* in flight the pile is let go */ hero.update(dt, tilt); hero.render(); } if (cin && warm < WARM.length && (!opening || warmed) && (wait = (wait + 1) % (warmed ? 1 : 4)) === 0) { cin.render(WARM[warm++], 0.016); if (warm === WARM.length) { cin.render(0, 0.016, { open: 0, earth: 1, target: win.target() }); win.draw(true); warmed?.(); } } page.render(); if (win) { const g = win.place(); if (phLead) { set(phLead, 'opacity', (1 - ss(0.02, 0.3, g)).toFixed(3)); set(phLead, 'transform', `translateX(${(ss(0, 0.5, g) * 12).toFixed(2)}vw)`); } if (win.on) { if (cin) cin.render(0, dt, { open: g, earth: S.horizon, target: win.target() }); win.draw(!!cin); } } }
      }
      if (what && siteOn) { what.draw(stage.time); whatUI.labels(); }
      if (globe && siteOn) globe.draw();
    } catch (e) { bail(e); hold = true; }
    if (fluid && S.siteTop > 30) try { fluid.frame(ms / 1000, root.dataset.tone === 'dark'); } catch (e) { console.error(e); fluid = null; }
    if (stage.adapt(dt)) { page?.resize(); }
    if (settle) { smooth = ms < 22 ? smooth + 1 : 0; if (smooth >= 10) { settle(); settle = null; } }
    // coming from another page, the curtain waits for the first scene to be whole
    if (first && (opening || ready)) { first = false; if (!opening) progress = 1; route.arrive(); }
  });
  if (who || !hero) progress = 1;
}
boot();
