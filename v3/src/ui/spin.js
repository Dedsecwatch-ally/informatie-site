import { gsap } from 'gsap';
import { $$, root } from './dom.js';

// A headline whose words keep turning over, letter by letter, up or down at random.
// A word with data-spin="a,b,c" turns into another of its words; the rest turn back into themselves.
const pick = (a) => a[Math.floor(Math.random() * a.length)], flip = () => (Math.random() < 0.5 ? 1 : -1);
const layer = (text) => { const s = document.createElement('span'); s.className = 'spin-l'; [...text].forEach((c) => { const i = document.createElement('i'); i.textContent = c; s.append(i); }); return s; };

export function spin(h, shown) {
  h.setAttribute('aria-label', h.textContent.replace(/\s+/g, ' ').trim()); const words = [];
  $$(':scope > span', h).forEach((line) => {
    line.setAttribute('aria-hidden', 'true'); const nodes = [];
    [...line.childNodes].forEach((n) => { const alt = n.dataset?.spin?.split(',').map((t) => t.trim()); n.textContent.trim().split(/\s+/).filter(Boolean).forEach((t) => { const el = document.createElement('span'); el.className = 'spin-w'; const cur = layer(t); cur.style.visibility = 'hidden'; el.append(cur); words.push({ el, cur, text: t, alt: alt || [t], busy: false }); nodes.push(nodes.length ? ' ' : '', el); }); }); line.replaceChildren(...nodes.filter((n) => n !== ''));
  });
  const turn = (w, text, dir, first) => {
    w.busy = true; const old = w.cur, next = layer(text), from = w.el.offsetWidth; next.style.position = 'absolute'; w.el.append(next); const to = next.offsetWidth, out = first ? [] : [...old.children], inn = [...next.children], each = { each: 0.055, from: pick(['start', 'end', 'center', 'random']) };
    const tl = gsap.timeline({ onComplete() { old.remove(); next.style.position = ''; gsap.set(w.el, { clearProps: 'width' }); gsap.set(inn, { clearProps: 'all' }); w.cur = next; w.text = text; w.busy = false; } });
    if (out.length) tl.to(out, { yPercent: -118 * dir, rotationX: 75 * dir, duration: 1.1, ease: 'expo.inOut', stagger: each }, 0);
    tl.fromTo(inn, { yPercent: 118 * dir, rotationX: -75 * dir }, { yPercent: 0, rotationX: 0, duration: 1.1, ease: first ? 'expo.out' : 'expo.inOut', stagger: each }, 0);
    if (Math.abs(to - from) > 0.5) tl.fromTo(w.el, { width: from }, { width: to, duration: 1.1, ease: 'expo.inOut' }, 0.06);
  };
  let last = null, seen = true; new IntersectionObserver(([e]) => { seen = e.isIntersecting; }).observe(h);
  const beat = () => {
    gsap.delayedCall(gsap.utils.random(2.7, 3.5), beat); if (!seen || root.classList.contains('menu-open')) return; // rests only off screen and behind the menu
    const free = words.filter((w) => !w.busy && w !== last); let dir = flip(); if (!free.length) return; const go = (w) => { last = w; const o = w.alt.filter((t) => t !== w.text); turn(w, o.length ? (w.text !== w.alt[0] && Math.random() < 0.4 ? w.alt[0] : pick(o)) : w.text, dir); };
    const a = pick(free); go(a); if (Math.random() < 0.2) { const b = words.filter((w) => !w.busy); if (b.length) { dir = -dir; go(pick(b)); } }
  };
  shown().then(() => { words.forEach((w, i) => gsap.delayedCall(i * 0.12, () => turn(w, w.text, i % 2 ? -1 : 1, true))); gsap.delayedCall(2.8, beat); });
}
