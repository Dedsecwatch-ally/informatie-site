import { gsap } from 'gsap';
import { ScrollTrigger } from 'gsap/ScrollTrigger';
import { SplitText } from 'gsap/SplitText';
import { $, $$, root, isStatic } from './dom.js';
import { rollInto } from './chrome.js';
import { spin } from './spin.js';

gsap.registerPlugin(ScrollTrigger, SplitText);
const small = () => innerWidth <= 860;
// Resolves once the loader or page transition is out of the way, so first-screen text is seen arriving.
const shown = () => new Promise((r) => { const t = () => (/(^| )(loading|arriving)( |$)/.test(root.className) ? setTimeout(t, 60) : r()); t(); });
const firstScreen = (el) => el.getBoundingClientRect().top + scrollY < innerHeight * 0.85;
// will-change only while something is actually moving
const hint = (els) => (self) => { for (const e of [].concat(els)) e.style.willChange = self.isActive ? 'transform, opacity' : ''; };

/* 1. Headlines: lines rise from masks while their words close up, then drift, then leave upwards. */
function headline(el, { drift = true, exit = true, trigger = el } = {}) {
  const above = firstScreen(trigger); let extra = [];
  // a label belongs on the heading itself, never on a span inside it
  const h = el.closest('h1,h2,h3'), inner = h !== el; if (inner) { if (!h.hasAttribute('aria-label')) h.setAttribute('aria-label', h.textContent.replace(/\s+/g, ' ').trim()); el.setAttribute('aria-hidden', 'true'); }
  SplitText.create(el, {
    type: 'lines,words', linesClass: 'line', wordsClass: 'word', mask: 'lines', autoSplit: true, aria: inner ? 'none' : 'auto',
    onSplit(s) {
      extra.forEach((t) => { t.scrollTrigger?.kill(); t.kill(); }); extra = [];
      const fs = parseFloat(getComputedStyle(el).fontSize);
      const tl = gsap.timeline(above ? { paused: true } : { scrollTrigger: { trigger, start: 'top 85%', toggleActions: 'play none none reverse' } });
      s.lines.forEach((line, i) => {
        const words = s.words.filter((w) => line.contains(w)), c = (words.length - 1) / 2, at = i * 0.08;
        tl.fromTo(line, { yPercent: 110 }, { yPercent: 0, duration: 1.1, ease: 'expo.out' }, at);
        if (words.length > 1) tl.fromTo(words, { x: (j) => ((j - c) / c) * 0.6 * fs }, { x: 0, duration: 1.1, ease: 'power3.out' }, at);
        // each line leaves as it reaches the top of the screen
        if (exit) extra.push(gsap.fromTo(words, { yPercent: 0 }, { yPercent: -110, ease: 'none', immediateRender: false, scrollTrigger: { trigger: s.masks[i], start: 'clamp(top 9%)', end: 'clamp(bottom 1%)', scrub: true } }));
        if (drift) extra.push(gsap.fromTo(s.masks[i], { x: () => (above ? 0 : -0.02 * innerWidth) }, { x: () => 0.04 * innerWidth * (1 + i * 0.22), ease: 'none', scrollTrigger: { trigger, start: above ? 'clamp(top bottom)' : 'top 85%', end: 'bottom top', scrub: 1, invalidateOnRefresh: true, onToggle: hint(s.masks[i]) } }));
      });
      if (above) shown().then(() => tl.play());
      return tl;
    },
  });
}

/* 2. Paragraphs: words light up in reading order. Small descriptions rise as lines. */
function quiet(el) { // a plain copy for assistive tech: aria-label is not allowed on paragraphs
  const sr = document.createElement('span'), vis = document.createElement('span'); sr.className = 'sr'; const c = el.cloneNode(true); c.querySelectorAll('br').forEach((b) => b.replaceWith(' ')); sr.textContent = c.textContent.replace(/\s+/g, ' ').trim(); vis.setAttribute('aria-hidden', 'true'); vis.className = 'fx-vis'; vis.append(...el.childNodes); el.replaceChildren(sr, vis); return vis;
}
function reading(el) {
  const above = firstScreen(el), vis = quiet(el); if (!above) ScrollTrigger.create({ trigger: el, start: 'top bottom', onToggle: (s) => { vis.style.visibility = s.isActive || s.progress ? '' : 'hidden'; }, onRefresh: (s) => { vis.style.visibility = s.isActive || s.progress ? '' : 'hidden'; }, end: 'max' }); SplitText.create(vis, { type: 'words', aria: 'none', autoSplit: true, onSplit(s) {
    const tl = gsap.timeline(above ? { paused: true } : { scrollTrigger: { trigger: el, start: 'top 80%', end: 'top 40%', scrub: true } }); // on the first screen there is no scroll to read by, so it plays
    tl.fromTo(s.words, { opacity: 0.18 }, { opacity: 1, duration: above ? 0.4 : 1, ease: 'none', stagger: above ? 0.035 : 0.6 }); if (above) shown().then(() => gsap.delayedCall(0.5, () => tl.play())); return tl;
  } });
}
function description(el) {
  const above = firstScreen(el), vis = quiet(el); SplitText.create(vis, { type: 'lines', linesClass: 'line', mask: 'lines', aria: 'none', autoSplit: true, onSplit(s) {
    const tl = gsap.timeline(above ? { paused: true } : { scrollTrigger: { trigger: el, start: 'top 88%', toggleActions: 'play none none reverse' } }); tl.fromTo(s.lines, { yPercent: 110 }, { yPercent: 0, duration: 0.8, ease: 'expo.out', stagger: 0.05 }); if (above) shown().then(() => tl.play()); return tl;
  } });
}

/* 3. Pills pop in after the text beside them. */
function pill(el, cfg) { return gsap.fromTo(el, { scale: 0.6, opacity: 0 }, { scale: 1, opacity: 1, duration: 0.6, ease: 'back.out(1.6)', ...cfg }); }

/* 4. Cards. The same state drives the DOM frame and its WebGL twin (page.js reads card._fx). */
function cards(list) {
  list.forEach((card) => {
    const media = $('.media', card), img = $('img', media), m = small(), st = media._fx = { y: 0, s: 1, rx: 0, r: 16, o: 1, z: 1.05, i: 0, xs: 1, xo: 1, h: 0 };
    const put = () => { media.style.transform = `perspective(1200px) translate3d(0,${st.y.toFixed(2)}px,0) rotateX(${st.rx.toFixed(3)}deg) scale(${(st.s * st.xs).toFixed(4)})`; media.style.opacity = (st.o * st.xo).toFixed(3); media.style.borderRadius = `${st.r.toFixed(1)}px`; img.style.transform = `translate3d(0,${st.i.toFixed(2)}%,0) scale(${(st.z + st.h).toFixed(4)})`; };
    const base = { trigger: card, invalidateOnRefresh: true };
    gsap.fromTo(st, { y: 120, s: 0.88, rx: m ? 0 : 12, r: 32, o: 0.4, z: 1.25 }, { y: 0, s: 1, rx: 0, r: 16, o: 1, z: 1.05, ease: 'none', onUpdate: put, scrollTrigger: { ...base, start: 'clamp(top 95%)', end: 'clamp(top 55%)', scrub: true, onToggle: hint(media) } });
    const par = card.classList.contains('feat') ? 3 : 6; gsap.fromTo(st, { i: -par }, { i: par, ease: 'none', onUpdate: put, scrollTrigger: { ...base, start: 'top bottom', end: 'bottom top', scrub: true, onToggle: hint(img) } });
    gsap.fromTo(st, { xs: 1, xo: 1 }, { xs: 0.96, xo: 0.6, ease: 'none', immediateRender: false, onUpdate: put, scrollTrigger: { ...base, start: 'top 4%', end: 'bottom 6%', scrub: true } });
    put();
    const tag = $('.tagset', card), tl = card._text = gsap.timeline({ paused: true }); if (tag) tl.fromTo(tag, { yPercent: 110 }, { yPercent: 0, duration: 0.7, ease: 'expo.out' }, 0);
    tl.fromTo($('.tl', card), { yPercent: 110 }, { yPercent: 0, duration: 0.9, ease: 'expo.out' }, tag ? 0.08 : 0); const em = $('.card-tags em', card); if (em) tl.fromTo(em, { opacity: 0 }, { opacity: 1, duration: 0.4, ease: 'none' }, '>-0.35');
    const foot = $$('.feat-foot > *', card); if (foot.length) tl.fromTo(foot, { y: 24, opacity: 0 }, { y: 0, opacity: 1, duration: 0.8, ease: 'expo.out', stagger: 0.08 }, 0.2);
    rollInto($('.tt', card), $('.tt', card).textContent.trim());
    if (matchMedia('(hover: hover)').matches) { const b = $('.card-btn', card), z = (v) => gsap.to(st, { h: v, duration: 0.8, ease: 'power2.out', overwrite: 'auto', onUpdate: put }); b.addEventListener('pointerenter', () => z(0.05)); b.addEventListener('pointerleave', () => z(0)); }
  });
  // text starts once a frame is about 70% revealed (top 95% to 55%: 67%)
  ScrollTrigger.batch(list, { start: 'clamp(top 67%)', onEnter: (b) => shown().then(() => b.forEach((c, i) => gsap.delayedCall(i * 0.08, () => c._text.timeScale(1).play()))), onLeaveBack: (b) => b.forEach((c) => c._text.timeScale(1.6).reverse()) });
  const right = list.filter((c) => c.dataset.col === '1'); if (!small()) gsap.fromTo(right, { y: 80 }, { y: () => 80 - innerHeight * 0.08, ease: 'none', scrollTrigger: { trigger: $('.cards'), start: 'clamp(top bottom)', end: 'bottom top', scrub: true, invalidateOnRefresh: true } });
}

/* 5. Footer: words fade in one after another as each block comes into view, and fade out again as it leaves, at either end of the screen. */
function footer(foot) {
  const fade = (trigger, parts, cfg = {}) => {
    gsap.set(parts, { opacity: 0 });
    const to = (on) => gsap.to(parts, { opacity: on ? 1 : 0, duration: on ? 0.8 : 0.45, ease: on ? 'power2.out' : 'power1.in', stagger: on ? 0.07 : 0.02, delay: on ? cfg.delay || 0 : 0, overwrite: true });
    ScrollTrigger.create({ trigger, start: 'top 94%', end: 'bottom 9%', onToggle: (s) => to(s.isActive) });
  };
  $$('.foot-grid p:not(.note),.news h2,.foot-base > span', foot).forEach((el) => {
    const vis = quiet(el), col = el.closest('.news') ? 2 : el.closest('.foot-mid') ? 1 : el.parentElement.matches('.foot-base') ? [...el.parentElement.children].indexOf(el) : 0;
    fade(el, SplitText.create(vis, { type: 'words', aria: 'none' }).words, { delay: col * 0.12 });
  });
  // whole, not split: controls, and the note, whose text the form replaces
  $$('.field,.check,.note,.to-top', foot).forEach((el) => fade(el, [el], { delay: 0.3 }));
}

export async function scrollfx(lenis) {
  // Reduced motion (or no WebGL): everything simply fades in.
  if (isStatic()) { const io = new IntersectionObserver((es) => es.forEach((e) => { if (e.isIntersecting) { e.target.classList.add('in'); io.unobserve(e.target); } }), { rootMargin: '0px 0px -6% 0px' }); $$('.hero h1,.work-head h2,.work-head p,.phil h2,.phil .lead,.plain h1,.plain h2,.plain p,.hello h1,.hello-k,.card,.team-h,.foot-grid p,.news h2,.foot-base > span').forEach((e) => { e.classList.add('fx-fade'); io.observe(e); }); root.classList.add('fx-on'); return; }
  if (lenis) lenis.on('scroll', ScrollTrigger.update);
  await document.fonts.ready; gsap.config({ nullTargetWarn: false });
  try {
    $$('.hero h1,.phil h2,.plain h1').forEach((h) => headline(h)); $$('.work-head h2 span').forEach((h) => headline(h, { exit: false, trigger: h.closest('.work-head') })); $$('.team-h').forEach((h) => headline(h, { drift: false, exit: false })); const hi = $('.hello h1'); if (hi) spin(hi, shown);
    $$('.phil .lead,.plain .lead').forEach(reading); $$('.work-head p,.hello-k').forEach(description);
    const all = $('.work-all .pill'); if (all) pill(all, { scrollTrigger: { trigger: '.work-all', start: 'top 92%', toggleActions: 'play none none reverse' } });
    if ($$('.card').length) cards($$('.card'));
    const foot = $('footer.site'); if (foot) footer(foot);
    // the lone dot on a pill pulses once per hover
    $$('.pill .dots').forEach((d) => { if (d.children.length === 1) d.closest('.pill').addEventListener('pointerenter', () => gsap.fromTo(d, { scale: 1 }, { keyframes: { scale: [1, 2, 1] }, duration: 0.55, ease: 'power2.out', overwrite: true })); });
  } catch (e) { console.error(e); gsap.set('.line,.word', { clearProps: 'all' }); gsap.set('.site *', { clearProps: 'opacity' }); }
  root.classList.add('fx-on'); ScrollTrigger.refresh(); addEventListener('load', () => ScrollTrigger.refresh());
}
