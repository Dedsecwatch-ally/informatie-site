import { gsap } from 'gsap';
import { $, $$, root, isStatic, fine, store } from './dom.js';
import { sound } from './sound.js';
import { prefetch } from './prefetch.js';

export function rollInto(el, t) { const sr = document.createElement('span'), r = document.createElement('span'); sr.className = 'sr'; sr.textContent = t; r.className = 'roll'; r.setAttribute('aria-hidden', 'true'); [...t].forEach((ch, i) => { const s = document.createElement('span'); s.textContent = ch; s.style.setProperty('--i', i); r.append(s); }); el.replaceChildren(sr, r); }
export function rolls() { $$('[data-roll]').forEach((el) => { rollInto(el, el.textContent.trim()); if (el.dataset.dots) { const d = document.createElement('span'); d.className = 'dots'; d.setAttribute('aria-hidden', 'true'); d.innerHTML = '<i></i>'; el.append(d); } }); }
// Fills the I as the page really loads, then opens the page through it. onOpen runs as the opening starts.
export function loader(progress, onOpen) {
  if (!root.classList.contains('loading')) { store.set('seen', '1'); return; } store.set('seen', '1');
  const el = $('#loader'), bg = $('.loader-bg', el), fill = $('.loader-i b', el), count = $('.loader-count', el), n = $('span', count), st = performance.now(), page = $('#page'); let v = 0, shown = -1, done = false;
  el.classList.add('live'); page.inert = true; const block = (e) => { e.preventDefault(); e.stopPropagation(); }; ['wheel', 'touchmove'].forEach((t) => el.addEventListener(t, block, { passive: false }));
  // the I, as a hole in the panel, grows from the mark until its stem is wider than the screen
  const I = [[-30, -46], [30, -46], [30, -22], [12, -22], [12, 22], [30, 22], [30, 46], [-30, 46], [-30, 22], [-12, 22], [-12, -22], [-30, -22], [-30, -46]];
  const hole = (k) => { const x = innerWidth / 2, y = innerHeight / 2; bg.style.clipPath = `polygon(evenodd,0 0,100% 0,100% 100%,0 100%,0 0,${I.map(([a, b]) => `${(x + a * k).toFixed(1)}px ${(y + b * k).toFixed(1)}px`).join(',')},0 0)`; };
  const finish = (cut) => {
    if (done) return; done = true; n.textContent = '100'; count.setAttribute('aria-valuenow', '100'); fill.style.setProperty('--p', 1); page.inert = false;
    const k0 = (Math.min(innerWidth, innerHeight) * 0.34) / 100, k1 = Math.max(innerWidth / 24, innerHeight / 44) * 1.2, t = { e: 0 }; let told = false;
    gsap.to(t, { e: 1, delay: cut ? 0 : 0.45, duration: 1.35, ease: 'power2.inOut', onStart() { hole(k0); el.classList.add('opening'); onOpen?.(); },
      onUpdate() { hole(k0 * Math.pow(k1 / k0, t.e)); if (!told && t.e > 0.5) { told = true; root.classList.remove('loading'); } },
      onComplete() { root.classList.remove('loading'); el.classList.remove('opening'); el.remove(); } });
  };
  $('.loader-skip').addEventListener('click', () => finish(true));
  const tick = () => {
    if (done || !root.classList.contains('loading')) { page.inert = done ? page.inert : false; return; } const T = performance.now() - st, to = T > 10000 ? 1 : Math.min(progress(), T / 1100); // never longer than ten seconds, never a flash
    v = Math.max(v, v + (to - v) * 0.14); if (to === 1 && v > 0.985) v = 1; const c = Math.round(v * 100); if (c !== shown) { shown = c; n.textContent = String(c).padStart(3, '0'); fill.style.setProperty('--p', v.toFixed(3)); if (c % 10 === 0) count.setAttribute('aria-valuenow', c); } if (v === 1) finish(); else requestAnimationFrame(tick);
  }; tick();
}
export function menu(lenis) {
  const m = $('#menu'), b = $('.menu-btn'), lab = $('[data-roll]', b), page = $('#page'); let open = false;
  const set = (on, focus = true) => { open = on; m.classList.toggle('open', on); m.inert = !on; page.inert = on; b.setAttribute('aria-expanded', String(on)); rollInto(lab, on ? 'Close' : 'Menu'); root.classList.toggle('menu-open', on); if (lenis) lenis[on ? 'stop' : 'start'](); else document.body.style.overflow = on ? 'hidden' : ''; if (focus) b.focus({ preventScroll: true }); };
  b.addEventListener('click', () => set(!open)); addEventListener('keydown', (e) => { if (e.key === 'Escape' && open) set(false); });
  // The pill stays outside the panel, so keep Tab cycling between it and the panel.
  addEventListener('keydown', (e) => { if (!open || e.key !== 'Tab') return; const f = [b, ...$$('a,button,input', m)], i = f.indexOf(document.activeElement); e.preventDefault(); f[(i + (e.shiftKey ? f.length - 1 : 1) + (i < 0 ? 1 : 0)) % f.length].focus(); });
  return { close: () => open && set(false, false), isOpen: () => open };
}
export function news() { $$('.news').forEach((f) => f.addEventListener('submit', (e) => { e.preventDefault(); const n = $('.note', f); if (!f.elements.email.validity.valid) { n.textContent = 'Enter a valid email address.'; f.elements.email.focus(); } else if (!f.elements.consent.checked) { n.textContent = 'Tick the box if you would like the newsletter.'; f.elements.consent.focus(); } else n.textContent = 'To be supplied: the newsletter service is not connected yet, so nothing was sent or stored.'; })); }
export function cursor() {
  if (!fine || isStatic()) return; const c = $('.cursor'), s = $('span', c), x = gsap.quickTo(c, 'x', { duration: 0.35, ease: 'power3' }), y = gsap.quickTo(c, 'y', { duration: 0.35, ease: 'power3' }); root.classList.add('has-cursor');
  addEventListener('pointermove', (e) => { x(e.clientX); y(e.clientY); const t = e.target.closest?.('[data-cursor]'); c.classList.toggle('on', !!t); if (t) s.textContent = t.dataset.cursor; }, { passive: true });
}
export function soundToggle() { const b = $('.sound'); b.addEventListener('click', () => { const on = b.getAttribute('aria-pressed') !== 'true'; b.setAttribute('aria-pressed', String(on)); sound.set(on); }); addEventListener('click', (e) => { if (e.target.closest?.('button,a')) sound.tick(); }); }

// Route changes. Forward: black, the I draws itself large, then shrinks into the next page.
// Backward is the same film in reverse: the I grows from a point, then un-draws to reveal the page before.
export function routes(lenis, closeMenu) {
  const cur = $('.curtain'), svg = $('svg', cur), path = $('path', cur); let going = false, tl = null;
  const clear = () => { root.classList.remove('arriving'); delete root.dataset.route; gsap.set([cur, svg, path], { clearProps: 'all' }); };
  const go = (href, dir = 'fwd', atEnd = false) => {
    if (going) return; going = true; if (atEnd) store.set('land', 'end'); if (isStatic()) { location.href = href; return; }
    prefetch(href, true); store.set('route', dir); lenis?.stop(); tl?.kill(); tl = gsap.timeline({ onComplete() { location.href = href; } }).set(cur, { visibility: 'visible' }).to(cur, { opacity: 1, duration: 0.26, ease: 'power2.out' });
    // the same film as before, about half as long: the next page is usually already downloaded by now
    if (dir === 'back') tl.set(path, { strokeDashoffset: 0, fillOpacity: 1 }, 0).fromTo(svg, { scale: 0.1, opacity: 0, transformOrigin: '50% 50%' }, { scale: 1, duration: 0.55, ease: 'power3.inOut' }, 0.1).to(svg, { opacity: 1, duration: 0.22 }, 0.1);
    else tl.set(svg, { scale: 1, opacity: 1 }, 0).fromTo(path, { strokeDashoffset: 1, fillOpacity: 0 }, { strokeDashoffset: 0, duration: 0.5, ease: 'power2.inOut' }, 0.08).to(path, { fillOpacity: 1, duration: 0.16 }, '-=0.08');
  };
  const arrive = () => {
    if (!root.classList.contains('arriving')) return; const dir = root.dataset.route || 'fwd'; store.del('route'); tl?.kill(); tl = gsap.timeline({ onComplete: clear }).set(cur, { animation: 'none', visibility: 'visible', opacity: 1 });
    if (dir === 'back') tl.set(svg, { scale: 1, opacity: 1 }).fromTo(path, { strokeDashoffset: 0, fillOpacity: 1 }, { fillOpacity: 0, duration: 0.2 }, 0.04).to(path, { strokeDashoffset: 1, duration: 0.5, ease: 'power2.inOut' }, 0.1).to(cur, { opacity: 0, duration: 0.4, ease: 'power2.inOut' }, '-=0.25');
    else tl.set(path, { strokeDashoffset: 0, fillOpacity: 1 }).fromTo(svg, { scale: 1, opacity: 1 }, { scale: 0.1, duration: 0.55, ease: 'power3.inOut', transformOrigin: '50% 50%' }, 0.04).to(svg, { opacity: 0, duration: 0.28 }, '-=0.08').to(cur, { opacity: 0, duration: 0.38, ease: 'power2.inOut' }, '<');
  };
  document.addEventListener('click', (e) => {
    const a = e.target.closest?.('a[href]'); if (!a || e.metaKey || e.ctrlKey || e.shiftKey || e.button || e.defaultPrevented) return; const u = new URL(a.href); if (u.origin !== location.origin) return;
    const bare = (p) => p.replace(/(index)?\.html$/, ''), same = bare(u.pathname) === bare(location.pathname);
    if (same) { const id = u.hash.slice(1), t = id ? document.getElementById(id) : document.body; if (!t || a.classList.contains('skip-link')) return; e.preventDefault(); closeMenu(); if (id) history.pushState(null, '', u.hash); const f = () => id && t.focus({ preventScroll: true }); if (lenis) lenis.scrollTo(id ? t : 0, { duration: 1.6, onComplete: f }); else { id ? t.scrollIntoView() : scrollTo(0, 0); f(); } return; }
    e.preventDefault(); go(a.href, a.dataset.prev ? 'back' : 'fwd');
  });
  // Restored by the browser's Back or Forward button, exactly as it was left: play the way back in.
  addEventListener('pageshow', (e) => { if (!e.persisted) return; going = false; store.del('route'); store.del('land'); tl?.kill(); lenis?.start(); closeMenu(); if (isStatic()) return clear(); root.classList.add('arriving'); root.dataset.route = 'back'; arrive(); });
  return { go, arrive };
}

// Turn the page by scrolling past its end (next page) or past its top (previous page).
// Only fresh input counts, and the line drains if the visitor stops.
export function turnPages(route) {
  const sec = $('.next'), next = $('[data-next]'), prev = $('[data-prev]'); let p = 0, side = 0, armed = false, last = 0, ty = null, done = false, hint = null;
  if (prev) { hint = document.createElement('div'); hint.className = 'turn-back t-label'; hint.setAttribute('aria-hidden', 'true'); hint.innerHTML = '<span></span><i><b></b></i>'; $('span', hint).textContent = `Keep scrolling up: ${prev.dataset.prev}`; document.body.append(hint); }
  const where = () => { const y = scrollY, end = innerHeight + y >= document.documentElement.scrollHeight - 3; return end ? 1 : y <= 2 && prev ? -1 : 0; };
  const busy = () => done || isStatic() || root.classList.contains('menu-open') || root.classList.contains('arriving') || root.classList.contains('loading') || !!$('dialog[open]');
  const add = (s, v) => { if (busy()) return; if (side !== s) { p = 0; side = s; } p = Math.max(0, Math.min(1, p + v)); if (p >= 1) { done = true; s > 0 ? route.go(next.href) : route.go(prev.href, 'back', true); } };
  addEventListener('wheel', (e) => { const now = performance.now(), quiet = now - last > 160; last = now; const s = where(); if (!s) { armed = false; return; } if (quiet) armed = true; if (armed) add(s, Math.max(-0.05, Math.min(0.05, (e.deltaY * s) / 1800))); }, { passive: true });
  addEventListener('touchstart', (e) => { ty = where() ? e.touches[0].clientY : null; }, { passive: true });
  addEventListener('touchmove', (e) => { const s = where(); if (ty === null || !s) return; const y = e.touches[0].clientY; add(s, ((ty - y) * s) / 420); ty = y; last = performance.now(); }, { passive: true });
  addEventListener('keydown', (e) => { if (e.repeat || e.target.closest('input')) return; const s = where(); if ((s > 0 && ['ArrowDown', 'PageDown'].includes(e.key)) || (s < 0 && ['ArrowUp', 'PageUp'].includes(e.key))) { last = performance.now() + 900; add(s, 0.26); } });
  gsap.ticker.add((t, dt) => { if (!done && p && performance.now() - last > 500) p = Math.max(0, p - dt * 0.0005); sec.style.setProperty('--p', side > 0 ? p : 0); if (hint) { const q = side < 0 ? p : 0; hint.style.setProperty('--p', q); hint.classList.toggle('on', q > 0.02); } });
  addEventListener('pageshow', (e) => { if (e.persisted) { done = false; p = 0; armed = false; last = performance.now(); } });
}
// Scrolling back lands at the foot of the previous page, where the visitor left it.
export function landing(lenis) {
  if (store.get('land') !== 'end') return; store.del('land'); const prior = history.scrollRestoration; history.scrollRestoration = 'manual';
  const end = () => { const y = document.documentElement.scrollHeight - innerHeight; if (lenis) { lenis.resize(); lenis.scrollTo(y, { immediate: true, force: true }); } else scrollTo(0, y); };
  end(); let user = false; ['wheel', 'touchstart', 'keydown'].forEach((n) => addEventListener(n, () => { user = true; }, { once: true, passive: true })); const again = () => { if (!user) end(); }; document.fonts.ready.then(again); addEventListener('load', () => { again(); setTimeout(() => { history.scrollRestoration = prior; }, 400); });
}
