import { gsap } from 'gsap';
import { ScrollTrigger } from 'gsap/ScrollTrigger';
import { $, $$, isStatic, fine, clamp } from './dom.js';

// DOM side of "Areas of expertise": the scrubbed progress, the heading, hover, and the jump buttons.
// After the section pins, the cards rise for RISE screens, then fan, flip and align over SPAN.
export const RISE = 0.65, SPAN = 3, FLIP = [0.25, 0.7], STEP = 0.15;
const ss = (a, b, x) => { const t = clamp((x - a) / (b - a)); return t * t * (3 - 2 * t); };
export function deckPage(getLenis) {
  const sec = $('.xp'); if (!sec) return null;
  const track = $('.xp-track', sec), pin = $('.xp-pin', sec), deck = $('.deck', sec), cards = $$('.deck-card', sec), next = $('.next'), h1 = $('.what-hero h1'), lines = $$('.xp-l', sec);
  const small = () => innerWidth <= 860;
  const top = (el) => el.getBoundingClientRect().top + scrollY;
  const still = () => isStatic();
  const go = (y, done) => { const l = getLenis(); if (l && !still()) l.scrollTo(y, { duration: 1.6, lock: false, onComplete: done }); else { scrollTo({ top: y, behavior: 'instant' }); done?.(); } };
  // the scroll position at which card i lies face up
  const at = (f) => top(track) + (small() ? 1.1 : RISE + SPAN * f) * innerHeight;
  $$('[data-jump]', sec).forEach((b) => b.addEventListener('click', () => {
    const i = +b.dataset.jump, hit = cards[i], end = () => { hit.focus({ preventScroll: true }); U.pulse = i; gsap.delayedCall(1.4, () => { if (U.pulse === i) U.pulse = -1; }); };
    if (still()) { if (small()) deck.scrollTo({ left: cards[i].offsetLeft - (deck.clientWidth - cards[i].offsetWidth) / 2 }); hit.scrollIntoView({ block: 'center' }); hit.focus({ preventScroll: true }); return; }
    go(at(FLIP[0] + (FLIP[1] - FLIP[0]) * Math.min(1, STEP * i + 0.56)), end); if (small()) deck.scrollTo({ left: cards[i].offsetLeft - (deck.clientWidth - cards[i].offsetWidth) / 2, behavior: 'smooth' });
  }));
  const U = { sec, track, pin, deck, cards, small, hover: -1, mx: 0, my: 0, pulse: -1, px: 0, ink: 0, flood: 0, fx: 0, fy: 0 };
  // is the header over the blue stage?
  U.onField = () => { if (!still()) return !!U.inkH; const r = sec.getBoundingClientRect(); return r.top < 45 && r.bottom > 45; };
  if (still()) return U;

  // one scrubbed progress for everything up to the moment the section lets go
  const st = { k: 0 }, end = () => Math.max(1, top(track) + track.offsetHeight - pin.offsetHeight);
  gsap.registerPlugin(ScrollTrigger);
  const tw = gsap.to(st, { k: 1, ease: 'none', scrollTrigger: { start: 0, end, scrub: 1, invalidateOnRefresh: true } });
  const rise = gsap.timeline({ paused: true }).fromTo(lines, { yPercent: 110, y: 0 }, { yPercent: 0, y: 0, duration: 1.1, ease: 'expo.out', stagger: 0.08 });
  let lit = false, live = false;

  cards.forEach((b, i) => {
    if (fine) { b.addEventListener('pointerenter', () => { U.hover = i; }); b.addEventListener('pointermove', (e) => { const r = cards[i].getBoundingClientRect(); U.mx = clamp((e.clientX - r.left) / r.width) * 2 - 1; U.my = 1 - clamp((e.clientY - r.top) / r.height) * 2; }); b.addEventListener('pointerleave', () => { if (U.hover === i) U.hover = -1; }); }
  });

  // Reads the page once per frame; everything the WebGL side needs to pose itself.
  U.read = () => {
    const vh = U.vh = pin.offsetHeight; if (scrollY < vh * 0.2 && st.k * (tw.scrollTrigger?.end || 0) > vh * 1.2) tw.scrollTrigger.getTween()?.progress(1); // thrown back to the top: no catching up over the hero
    const S0 = U.S0 = top(track), px = U.px = st.k * (tw.scrollTrigger?.end || end()), y = scrollY, pr = pin.getBoundingClientRect();
    U.pinTop = Math.min(0, pr.top); U.a = (px - S0) / vh; U.raw = (y - S0) / vh;
    // the cutaway lets go of its strata early, while it is still on screen; all of it is done as the section pins
    const inA = 0.2 * vh, inB = S0 - 0.06 * vh; U.in = clamp((px - inA) / (inB - inA));
    U.f = small() ? 0 : clamp((U.a - RISE) / SPAN); U.up = ss(0, RISE, U.a); U.spread = small() ? ss(0.45, 1.05, U.a) : 0;
    // flood in: waits for the page heading to leave; never outlives a quick scroll back to the top
    const fa = Math.max(0.40 * vh, h1.offsetTop + h1.offsetHeight + h1.offsetParent.offsetTop - 0.01 * vh), fb = Math.max(fa + 0.3 * vh, S0 - 0.16 * vh); U.flood = Math.min(clamp((px - fa) / (fb - fa)), clamp((y - fa * 0.8) / (fb - fa) * 1.6));
    // the dots rise as the cards leave; the next-page block then carries them up
    const nt = next.getBoundingClientRect().top; U.wave = ss(1.8, 1.2, nt / vh); U.foot = Math.max(0, vh - nt); U.inkH = U.over;
    const on = U.flood > 0.9; if (on !== lit) { lit = on; sec.classList.toggle('lit', on); if (on) rise.timeScale(1).play(); else rise.timeScale(2).reverse(); }
    const lv = (small() ? U.spread > 0.9 : U.f > 0.97) && U.in >= 1; if (lv !== live) { live = lv; sec.classList.toggle('live', lv); if (!lv) U.hover = -1; }
  };
  return U;
}
