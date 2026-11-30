import { gsap } from 'gsap';
import { $, $$, isStatic, clamp } from './dom.js';
import { places, project, radius, REST, STEM } from '../gl/helder.js';

// DOM side of "Our work": the counter, and the pins and card over the globe.
const pad = (n) => String(n).padStart(2, '0'), cap = (s) => s[0].toUpperCase() + s.slice(1);
export function workPage(lenis) {
  const sec = $('.map'); if (!sec) return null; const art = $('.map-art'), grid = $('.cards'), list = $$('.card', grid);
  const items = list.map((el) => { const b = $('.card-btn', el); return { el, b, media: $('.media', el), title: b.dataset.title, disc: el.dataset.disc, tags: [cap(el.dataset.disc), b.dataset.tags].filter(Boolean).join(' · '), accent: el.style.getPropertyValue('--card-accent').trim(), img: $('img', el).getAttribute('src') }; });
  let hover = -1, globe = null;

  /* ---------- to a card ---------- */
  let glow = 0; const light = (x) => { clearTimeout(glow); items.forEach((y) => y.el.classList.remove('lit')); x.el.classList.add('lit'); glow = setTimeout(() => x.el.classList.remove('lit'), 1900); };
  async function visit(i) {
    const x = items[i]; show(-1); const m = x.media, at = () => x.el.getBoundingClientRect().top + scrollY - Math.max(96, (innerHeight - m.offsetHeight) / 2.6), done = () => { light(x); x.b.focus({ preventScroll: true }); };
    if (globe?.on) await globe.face(i); if (lenis) lenis.scrollTo(Math.max(0, at()), { duration: 1.5, onComplete: done }); else { scrollTo({ top: Math.max(0, at()) }); done(); }
  }

  /* ---------- pins and their card ---------- */
  const ul = $('.map-pins'), card = $('.map-card'), cImg = $('img', card), cT = $('.map-card-t', card), cG = $('.map-card-g span', card); let shut = 0, drag = null, moved = 0, kind = 'mouse', pos = [], slip = false;
  const btns = items.map((x, i) => { const li = document.createElement('li'), b = document.createElement('button'); b.type = 'button'; b.style.setProperty('--c', x.accent); b.setAttribute('aria-label', `${x.title}, ${cap(x.disc)}, illustrative. Go to project`); li.append(b); ul.append(li);
    b.addEventListener('pointerenter', (e) => { if (e.pointerType !== 'touch' && !drag) show(i); }); b.addEventListener('pointerleave', (e) => { if (e.pointerType !== 'touch') later(); });
    b.addEventListener('focus', () => { if (!b.matches(':focus-visible')) return; if (globe && !pos[i]?.front) globe.face(i, 0.7); show(i); }); b.addEventListener('blur', later);
    b.addEventListener('click', (e) => { if (slip) return; if (kind === 'touch' && e.detail && hover !== i) show(i); else visit(i); }); return b; });
  function show(i) { clearTimeout(shut); if (i === hover) return; hover = i; card.classList.toggle('on', i >= 0); if (i >= 0) { const x = items[i]; cImg.src = x.img; cT.textContent = x.title; cG.textContent = x.tags; card.style.setProperty('--c', x.accent); } btns.forEach((b, k) => b.classList.toggle('on', k === i)); follow(); }
  function later() { clearTimeout(shut); shut = setTimeout(() => show(-1), 160); }
  card.addEventListener('pointerenter', (e) => { if (e.pointerType !== 'touch') clearTimeout(shut); }); card.addEventListener('pointerleave', (e) => { if (e.pointerType !== 'touch') later(); }); card.addEventListener('click', () => { if (hover >= 0 && !slip) visit(hover); });
  // the planet's square: the largest that fits the art box, so it can never reach the heading
  const box = () => { const r = art.getBoundingClientRect(), s = Math.min(r.width, r.height), left = r.left + (r.width - s) / 2, top = r.top + (r.height - s) / 2; return { left, top, right: left + s, bottom: top + s, width: s, height: s }; };
  function pins(P) { const s = Math.min(art.clientWidth, art.clientHeight); pos = P.map((p) => ({ x: art.clientWidth / 2 + p.sx * 0.5 * s, y: art.clientHeight / 2 - p.sy * 0.5 * s, front: p.front && p.rise > 0.5 })); P.forEach((p, i) => { const b = btns[i]; b.style.transform = `translate(${pos[i].x.toFixed(1)}px,${pos[i].y.toFixed(1)}px)`; b.style.pointerEvents = pos[i].front ? '' : 'none'; b.style.zIndex = Math.round(p.z * 50) + 60; }); follow(); }
  // beside its pin, never off the screen
  function follow() { const p = pos[hover]; if (!p) return; const r = art.getBoundingClientRect(), w = card.offsetWidth, h = card.offsetHeight, small = innerWidth <= 860, left = r.left + p.x > innerWidth * 0.5 && r.left + p.x + w + 40 > innerWidth - 24, x = clamp(small ? p.x - w / 2 : p.x + (left ? -w - 24 : 24), 16 - r.left, innerWidth - 24 - w - r.left), y = clamp(small ? p.y + 24 : p.y - h * 0.62, 80 - r.top, innerHeight - h - 16 - r.top); card.style.transform = `translate3d(${x.toFixed(1)}px,${y.toFixed(1)}px,0)`; }
  // drag to turn; a drag never counts as a click
  addEventListener('pointerdown', (e) => { kind = e.pointerType; if (kind === 'touch' && hover >= 0 && !e.target.closest('.map-card,.map-pins button')) show(-1); }, { passive: true });
  art.addEventListener('pointerdown', (e) => { slip = false; if (!globe || e.button || e.target.closest('.map-card')) return; drag = { x: e.clientX, y: e.clientY, t: performance.now(), id: e.pointerId }; moved = 0; globe.grab(); });
  addEventListener('pointermove', (e) => { if (!drag || e.pointerId !== drag.id) return; const dx = e.clientX - drag.x, dy = e.clientY - drag.y, t = performance.now(); moved += Math.hypot(dx, dy); if (moved > 6 && !slip) { slip = true; art.classList.add('drag'); show(-1); } if (slip) globe.drag(dx, dy, Math.max(0.008, (t - drag.t) / 1000)); Object.assign(drag, { x: e.clientX, y: e.clientY, t }); }, { passive: true });
  const drop = (e) => { if (!drag || e.pointerId !== drag.id) return; if (performance.now() - drag.t > 90) globe.vy = globe.vp = 0; drag = null; art.classList.remove('drag'); globe.release(); setTimeout(() => { slip = false; }, 0); }; addEventListener('pointerup', drop); addEventListener('pointercancel', drop); art.addEventListener('dragstart', (e) => e.preventDefault());
  addEventListener('keydown', (e) => { if (e.key === 'Escape') show(-1); });
  if (isStatic()) { const put = () => { pins(places().map((p) => { const o = project(p, radius(p[3]) + STEM, REST.yaw, REST.pitch); return { sx: o.x, sy: o.y, front: o.front, z: o.z, rise: 1 }; })); btns.forEach((b, i) => { b.hidden = !pos[i].front; }); }; put(); addEventListener('resize', put); }

  /* ---------- counter ---------- */
  const count = $('.count'), cn = $('.count-n', count), cb = $('b', count); let text = '';
  function update() {
    const r = grid.getBoundingClientRect(), on = r.top < innerHeight * 0.62 && r.bottom > innerHeight * 0.42; count.classList.toggle('on', on); if (!on) return; let k = 0; items.forEach((it, i) => { const q = it.media.getBoundingClientRect(); if (q.top + q.height / 2 < innerHeight / 2 + 1) k = i; }); const t = `${pad(k + 1)} / ${pad(items.length)}`; if (t !== text) { text = t; cn.textContent = t; cb.style.transform = `scaleY(${((k + 1) / items.length).toFixed(4)})`; cb.style.backgroundColor = items[k].accent; }
  }
  if (isStatic()) { addEventListener('scroll', update, { passive: true }); update(); } else gsap.ticker.add(update);

  return { art, box, items, pins, bind(g) { globe = g; }, get hover() { return hover; } };
}
