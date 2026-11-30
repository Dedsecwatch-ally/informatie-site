export const $ = (s, r = document) => r.querySelector(s);
export const $$ = (s, r = document) => [...r.querySelectorAll(s)];
export const root = document.documentElement;
export const isStatic = () => root.classList.contains('static');
export const fine = matchMedia('(hover: hover) and (pointer: fine)').matches;
export const store = { get(k) { try { return sessionStorage.getItem(k); } catch { return null; } }, set(k, v) { try { sessionStorage.setItem(k, v); } catch { /* private mode */ } }, del(k) { try { sessionStorage.removeItem(k); } catch { /* private mode */ } } };
export const clamp = (v, a = 0, b = 1) => Math.min(b, Math.max(a, v));
