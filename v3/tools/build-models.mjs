// Four abstract portrait point clouds. All original, all procedural. The astronaut is in figure.mjs.
import fs from 'node:fs'; import path from 'node:path';
import { smin, smax, ell, cap, mesh } from './sdf.mjs';
const out = path.resolve(import.meta.dirname, '../public/models');
// Portraits: abstract, not modelled on anyone.
const rnd = ((s) => () => { s = (s + 0x6d2b79f5) | 0; let t = Math.imul(s ^ (s >>> 15), 1 | s); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; })(5);
const people = [{ w: 1, jaw: 1, nose: 1, hair: 'crop', brow: 1 }, { w: 0.94, jaw: 0.82, nose: 0.84, hair: 'bob', brow: 0.8 }, { w: 1.06, jaw: 1.16, nose: 1.15, hair: 'bald', brow: 1.15 }, { w: 0.96, jaw: 0.9, nose: 0.92, hair: 'bun', brow: 0.85 }];
const N = 26000;
people.forEach((q, n) => {
  const f = (X, y, z) => {
    const x = Math.abs(X) / q.w; let d = smin(ell(x, y, z, 0, 0.18, -0.12, 0.74, 0.86, 0.88), ell(x, y, z, 0, -0.22, 0.2, 0.56, 0.74, 0.6), 0.22);
    d = smin(d, ell(x, y, z, 0, -0.74, 0.36, 0.3 * q.jaw, 0.22, 0.26), 0.26); d = smin(d, ell(x, y, z, 0.36, -0.24, 0.5, 0.2, 0.17, 0.18), 0.2);
    d = smin(d, cap(x, y, z, [0, 0.13, 0.72], [0.34, 0.16, 0.6], 0.085 * q.brow), 0.12); d = smax(d, -ell(x, y, z, 0.27, -0.03, 0.83, 0.17, 0.1, 0.17), 0.12); d = smin(d, ell(x, y, z, 0.265, -0.035, 0.63, 0.125, 0.085, 0.105), 0.025);
    d = smin(d, cap(x, y, z, [0, 0.08, 0.76], [0, -0.27, 0.95], 0.055, 0.105 * q.nose), 0.08); d = smin(d, ell(x, y, z, 0.1 * q.nose, -0.31, 0.83, 0.07, 0.06, 0.08), 0.05);
    d = smin(d, cap(x, y, z, [0, -0.52, 0.825], [0.18, -0.55, 0.72], 0.043, 0.02), 0.03); d = smin(d, cap(x, y, z, [0, -0.61, 0.81], [0.15, -0.585, 0.72], 0.05, 0.02), 0.03); d = smax(d, -cap(x, y, z, [0, -0.565, 0.9], [0.2, -0.565, 0.79], 0.014), 0.03);
    d = smin(d, smax(ell(x, y, z, 0.71, -0.12, -0.06, 0.09, 0.22, 0.14), -ell(x, y, z, 0.79, -0.1, 0.02, 0.06, 0.13, 0.08), 0.04), 0.05);
    d = smin(d, cap(x, y, z, [0, -0.7, -0.2], [0, -1.4, -0.28], 0.4, 0.44), 0.16); d = smin(d, ell(x, y, z, 0, -1.75, -0.3, 1.35, 0.42, 0.5), 0.3);
    const ramp = (a, b, v) => { const t = Math.min(1, Math.max(0, (v - a) / (b - a))); return t * t * (3 - 2 * t); }, cut = 0.22 * Math.max(ramp(0.2, 0.5, z) * ramp(0.74, 0.5, y + x * 0.12), ramp(0.0, 0.2, z) * ramp(0.42, 0.22, y));
    if (q.hair === 'crop') d = Math.min(d, ell(x, y, z, 0, 0.26, -0.16, 0.79, 0.87, 0.9) + cut + 0.012 * Math.sin(x * 40) * Math.sin(y * 33 + z * 21));
    if (q.hair === 'bob') d = Math.min(d, smin(ell(x, y, z, 0, 0.26, -0.16, 0.83, 0.9, 0.94), smax(ell(x, y, z, 0.6, -0.32, -0.14, 0.3, 0.75, 0.5), z - 0.2, 0.1), 0.2) + 0.25 * ramp(0.22, 0.46, z) * ramp(0.72, 0.48, y - x * 0.2) + 0.014 * Math.sin(X * 36 + y * 5));
    if (q.hair === 'bun') d = Math.min(d, smin(ell(x, y, z, 0, 0.26, -0.18, 0.78, 0.87, 0.9) + cut, ell(x, y, z, 0, 0.95, -0.62, 0.34, 0.32, 0.34), 0.1) + 0.01 * Math.sin(y * 44 + z * 30));
    return d;
  };
  const g = mesh(f, [-1.6, -1.75, -1.3], [1.6, 1.4, 1.25], 0.042), cdf = []; let acc = 0;
  for (let i = 0; i < g.I.length; i += 3) { const [a, b, c] = [g.I[i] * 3, g.I[i + 1] * 3, g.I[i + 2] * 3]; const u = [0, 1, 2].map((k) => g.P[b + k] - g.P[a + k]), v = [0, 1, 2].map((k) => g.P[c + k] - g.P[a + k]); acc += Math.hypot(u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]); cdf.push(acc); }
  const o = new Int16Array(N * 4); let k = 0;
  while (k < N) {
    const r = rnd() * acc; let lo = 0, hi = cdf.length - 1; while (lo < hi) { const m = (lo + hi) >> 1; cdf[m] < r ? (lo = m + 1) : (hi = m); }
    let s = rnd(), t = rnd(); if (s + t > 1) { s = 1 - s; t = 1 - t; } const ix = [0, 1, 2].map((e) => g.I[lo * 3 + e] * 3), at = (A, e) => A[ix[0] + e] * (1 - s - t) + A[ix[1] + e] * s + A[ix[2] + e] * t;
    const p = [0, 1, 2].map((e) => at(g.P, e)), nn = [0, 1, 2].map((e) => at(g.N, e)); if (p[1] < -1.68) continue;
    let li = Math.max(0, nn[0] * -0.5 + nn[1] * 0.45 + nn[2] * 0.74) ** 1.6 + 0.35 * Math.max(0, nn[0] * 0.95 - nn[2] * 0.2) ** 2; li *= p[1] < -0.9 ? Math.max(0.1, 1 + (p[1] + 0.9) * 1.1) : 1; const occ = Math.min(1, Math.max(0.15, f(p[0] + nn[0] * 0.14, p[1] + nn[1] * 0.14, p[2] + nn[2] * 0.14) / 0.14)); li *= occ;
    if (nn[2] < -0.35 || rnd() > 0.16 + li) continue;
    o.set([p[0] * 16000, p[1] * 16000, p[2] * 16000, Math.min(1, li) * 32000], k * 4); k++;
  }
  fs.writeFileSync(`${out}/person-${n + 1}.bin`, Buffer.from(o.buffer));
}); console.log('portraits done');
