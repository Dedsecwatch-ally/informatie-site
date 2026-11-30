import { $, $$, isStatic } from './dom.js';

// DOM side of the "What we do" artwork: the labels on the strata.
const clamp = (v, a = 0, b = 1) => Math.min(b, Math.max(a, v));
export function whatPage(deck) {
  const sec = $('.what'); if (!sec) return null; const hero = $('.what-hero', sec), art = $('.what-art', sec), xp = $('.xp', sec), tags = $$('.what-tag', sec);
  if (isStatic()) { const set = () => sec.style.setProperty('--list', `${xp.offsetTop + xp.offsetParent.offsetTop}px`); set(); addEventListener('resize', set); document.fonts.ready.then(set); return null; }
  let world = null;
  return {
    hero, art, deck, bind(w) { world = w; },
    scroll: () => clamp(scrollY / Math.max(1, Math.min(innerHeight * 0.5, hero.offsetHeight * 0.7))),
    // after the main render: labels on the layers
    labels() {
      const o = world.on ? clamp((world.e - 0.25) / 0.4) * (1 - clamp(world.away / 0.08)) : 0; tags.forEach((t) => { t.style.opacity = o.toFixed(3); }); if (o <= 0) return; const h = art.getBoundingClientRect();
      tags.forEach((t, i) => { const p = world.pts[i]; t.style.transform = `translate(${(p.x - h.left - 14).toFixed(1)}px,${(p.y - h.top).toFixed(1)}px) translate(-100%,-50%)`; });
    },
  };
}
