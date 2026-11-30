export const $ = (s, r = document) => r.querySelector(s);
export const $$ = (s, r = document) => [...r.querySelectorAll(s)];
export const root = document.documentElement;
export const isStatic = () => root.classList.contains('static');
// Phones and tablets get the lighter scenes. A computer always starts at full quality: core counts are unreliable (Brave invents them), so
// the pixel limits in stage.js and its response to real frame times look after slow ones.
export const mobile = matchMedia('(pointer: coarse)').matches || /Android|iPhone|iPad|iPod|Mobile/i.test(navigator.userAgent) || (/Macintosh/.test(navigator.userAgent) && navigator.maxTouchPoints > 1);
export const fine = matchMedia('(hover: hover) and (pointer: fine)').matches;
export const store = { get(k) { try { return sessionStorage.getItem(k); } catch { return null; } }, set(k, v) { try { sessionStorage.setItem(k, v); } catch { /* private mode */ } }, del(k) { try { sessionStorage.removeItem(k); } catch { /* private mode */ } } };
export const clamp = (v, a = 0, b = 1) => Math.min(b, Math.max(a, v));
