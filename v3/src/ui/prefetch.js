import { root } from './dom.js';

// Gets the next page ready before the visitor asks for it: its HTML, its code and its models and textures
// go into the browser cache, so the page after the curtain opens from disk instead of the network.
// Nothing here runs the next page; it only downloads what it will ask for.

const BASIS = ['./basis/basis_transcoder.js', './basis/basis_transcoder.wasm'];
// ?v= is REV in gl/surveyor.js: the same address, or the download is wasted
const PAGES = {
  home: {
    code: () => [import('../gl/stage.js'), import('../gl/page.js'), import('../gl/hero.js'), import('../gl/cine.js'), import('../gl/window.js')],
    heavy: () => [import('@dimforge/rapier3d-compat')], // 2 MB of physics: only once the visitor is clearly heading home
    files: ['./models/surveyor.glb?v=2', ...BASIS, './media/card-01.ktx2', './media/card-02.ktx2', './media/card-03.ktx2', './media/card-04.ktx2'],
  },
  'who-we-are': {
    code: () => [import('../gl/stage.js'), import('../gl/who.js')],
    files: ['./models/surveyor-lite.glb?v=2', './models/person-1.bin', './models/person-2.bin', './models/person-3.bin', './models/person-4.bin'],
  },
  'what-we-do': {
    code: () => [import('../gl/stage.js'), import('../gl/page.js'), import('../gl/what.js')],
    files: ['./models/cutaway.glb', ...BASIS, ...['back', 'research', 'planning', 'evaluation', 'community'].map((n) => `./media/deck-${n}.ktx2`)],
  },
  'our-work': {
    code: () => [import('../gl/stage.js'), import('../gl/page.js'), import('../gl/globe.js')],
    files: ['./media/helder.ktx2', ...BASIS, './media/card-01-wide.ktx2', './media/card-02.ktx2', './media/card-03.ktx2'],
  },
  contact: { code: () => [import('../gl/field.js')], files: [] },
};

const net = navigator.connection, thin = () => !!net && (net.saveData || /(^|-)2g$/.test(net.effectiveType || ''));
const keyOf = (u) => { const p = u.pathname.replace(/\/+$/, '').split('/').pop().replace(/\.html$/, ''); return !p || p === 'index' ? 'home' : p; };
const done = new Set(), fetched = new Set();
const spec = typeof HTMLScriptElement !== 'undefined' && HTMLScriptElement.supports?.('speculationrules');
const swallow = (p) => Promise.resolve(p).catch(() => {});

function doc(url) {
  // Chrome keeps a prefetched page for the navigation itself; elsewhere a <link rel=prefetch> warms the cache.
  if (spec) { const s = document.createElement('script'); s.type = 'speculationrules'; s.textContent = JSON.stringify({ prefetch: [{ source: 'list', urls: [url] }] }); document.head.append(s); }
  else { const l = document.createElement('link'); l.rel = 'prefetch'; l.href = url; document.head.append(l); }
}
function file(path) { const u = new URL(path, location.href).href; if (fetched.has(u)) return; fetched.add(u); swallow(fetch(u, { priority: 'low' }).then((r) => r.ok && r.arrayBuffer())); }

export function prefetch(href, urgent = false) {
  if (root.classList.contains('static') || thin()) return; let u; try { u = new URL(href, location.href); } catch { return; }
  if (u.origin !== location.origin) return; const k = keyOf(u), page = PAGES[k]; if (!page || k === keyOf(location)) return;
  const id = k + (urgent ? '!' : '');
  if (!done.has(k)) { done.add(k); doc(u.pathname); page.code().forEach(swallow); page.files.forEach(file); }
  if (urgent && !done.has(id)) { done.add(id); page.heavy?.().forEach(swallow); }
}

// When idle, after the page has opened, the pages either side of this one; on intent (hover, focus, touch), any page.
export function watchLinks() {
  const intent = (e) => { const a = e.target.closest?.('a[href]'); if (a) prefetch(a.href, true); };
  ['pointerover', 'focusin', 'touchstart'].forEach((n) => addEventListener(n, intent, { passive: true }));
  const idle = (fn) => (window.requestIdleCallback ? requestIdleCallback(fn, { timeout: 4000 }) : setTimeout(fn, 1500));
  const settled = () => { if (/(^| )(loading|arriving)( |$)/.test(root.className)) { setTimeout(settled, 250); return; } setTimeout(() => idle(() => document.querySelectorAll('a[data-next],a[data-prev]').forEach((a) => prefetch(a.href))), 1200); };
  settled();
}
