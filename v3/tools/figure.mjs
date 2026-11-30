// The INFORMATIE astronaut: an original EVA suit, sculpted as distance fields. Soft goods get folds, every part gets baked shading.
// Run: node tools/figure.mjs   (writes public/models/surveyor.glb, and surveyor-lite.glb for scenes where the figure is small)
// Arms and legs are one piece of cloth from shoulder to glove and from hip to boot; src/gl/surveyor.js bends them.
import fs from 'node:fs'; import path from 'node:path';
import { Document, NodeIO } from '@gltf-transform/core'; import { ALL_EXTENSIONS } from '@gltf-transform/extensions'; import { meshopt, simplify, weld } from '@gltf-transform/functions'; import { MeshoptEncoder, MeshoptSimplifier } from 'meshoptimizer';
import { smin, smax, ell, box, cap, torusY, discX, mesh } from './sdf.mjs';
const { abs, sin, cos, min, max, hypot, exp, floor, atan2, sqrt } = Math, sat = (v) => min(1, max(0, v)), ss = (a, b, v) => { const t = sat((v - a) / (b - a)); return t * t * (3 - 2 * t); }, bell = (v, at, w) => exp(-(((v - at) / w) ** 2));
const groove = (v, at, w, d) => { const q = abs(v - at) / w; return q < 1 ? d * (1 - q * q) ** 2 : 0; };
// value noise
const H = new Float32Array(32768); { let s = 11; for (let i = 0; i < H.length; i++) { s = (s + 0x6d2b79f5) | 0; let t = Math.imul(s ^ (s >>> 15), 1 | s); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; H[i] = ((t ^ (t >>> 14)) >>> 0) / 4294967296; } }
const n3 = (x, y, z) => { const i = floor(x), j = floor(y), k = floor(z); let a = x - i, b = y - j, c = z - k; a = a * a * (3 - 2 * a); b = b * b * (3 - 2 * b); c = c * c * (3 - 2 * c); const h = (p, q, r) => H[(p & 31) | ((q & 31) << 5) | ((r & 31) << 10)], l = (p, q, t) => p + (q - p) * t; return l(l(l(h(i, j, k), h(i + 1, j, k), a), l(h(i, j + 1, k), h(i + 1, j + 1, k), a), b), l(l(h(i, j, k + 1), h(i + 1, j, k + 1), a), l(h(i, j + 1, k + 1), h(i + 1, j + 1, k + 1), a), b), c); };
// a soft ridge: sharp valley, round crown, like compressed cloth
const ridge = (u) => { const f = abs((u - floor(u)) * 2 - 1); return sqrt(1 - f * f * 0.96) ; };
// folds that wrap a limb running along y, broken up so no ring is ever complete
const folds = (x, y, z, freq, seed, slant = 0.9) => { const r = hypot(x, z) + 1e-4, c = x / r, s = z / r, w = n3(c * 1.1 + seed, y * 4.5, s * 1.1 + seed), w2 = n3(c * 1.25 - seed, y * 8 + 7, s * 1.25 + 4); const u = y * freq + slant * (w * 2.2 + 0.5 * sin(atan2(x, z) + seed)); return (ridge(u) - 0.65) * ss(0.2, 0.6, w2) * 1.15 + (ridge(u * 1.7 + w2 * 1.2) - 0.7) * 0.4 * ss(0.35, 0.7, 1 - w2); };
const drape = (x, y, z, s) => (n3(x * 9 + s, y * 7, z * 9) - 0.5) * 0.017 + (n3(x * 17, y * 11 + s, z * 17) - 0.5) * 0.003;
const onto = (f, off, region) => (x, y, z) => smax(f(x, y, z) - off, region(x, y, z), 0.006);       // a strip of webbing lying on a surface
const rrect = (u, v, a, b, r) => { const p = abs(u) - a + r, q = abs(v) - b + r; return hypot(max(p, 0), max(q, 0)) + min(max(p, q), 0) - r; };
const tube = (pts, r, rib = 0) => { const P = []; const n = pts.length - 1, cr = (a, b, c, d, t) => 0.5 * (2 * b + (c - a) * t + (2 * a - 5 * b + 4 * c - d) * t * t + (3 * b - a - 3 * c + d) * t ** 3); for (let i = 0; i < n; i++) for (let k = 0; k < 10; k++) P.push([0, 1, 2].map((e) => cr(pts[max(0, i - 1)][e], pts[i][e], pts[i + 1][e], pts[min(n, i + 2)][e], k / 10))); P.push(pts[n]); const L = [0]; for (let i = 1; i < P.length; i++) L.push(L[i - 1] + hypot(...[0, 1, 2].map((e) => P[i][e] - P[i - 1][e])));
  return (x, y, z) => { let d = 9; for (let i = 0; i < P.length - 1; i++) { const [a, b] = [P[i], P[i + 1]], vx = b[0] - a[0], vy = b[1] - a[1], vz = b[2] - a[2], t = sat(((x - a[0]) * vx + (y - a[1]) * vy + (z - a[2]) * vz) / (vx * vx + vy * vy + vz * vz)), q = hypot(x - a[0] - vx * t, y - a[1] - vy * t, z - a[2] - vz * t) - r - (rib ? rib * sin((L[i] + (L[i + 1] - L[i]) * t) * 230) : 0); if (q < d) d = q; } return d; }; };
const front = (f, x, y) => { let z = 0.5; while (z > 0 && f(x, y, z) > 0.001) z -= 0.002; return z; };

/* ---------- torso (origin at the waist, neck at .66) ---------- */
const T0 = (X, y, z) => { const x = abs(X); let d = smin(ell(x, y, z, 0, 0.43, -0.005, 0.262, 0.2, 0.182), ell(x, y, z, 0, 0.21, 0.005, 0.228, 0.2, 0.172), 0.14); d = smin(d, ell(x, y, z, 0, 0.0, 0, 0.222, 0.13, 0.17), 0.12); d = smin(d, ell(x, y, z, 0.12, -0.075, 0, 0.12, 0.1, 0.135), 0.07); d = smin(d, ell(x, y, z, 0.228, 0.5, -0.005, 0.112, 0.108, 0.116), 0.09); return smin(d, cap(x, y, z, [0, 0.55, 0], [0, 0.6, 0], 0.145), 0.08); };
const suitT = (X, y, z) => { const x = abs(X); let d = T0(X, y, z) + drape(X, y, z, 3); const sd = ss(0.06, 0.2, x);
  d -= 0.017 * folds(X, y, z, 13, 2, 0.8) * (bell(y, 0.12, 0.1) * (0.45 + 0.55 * sd) + 0.5 * bell(y, 0.27, 0.06) * sd);                                  // waist
  d -= 0.014 * (ridge((y * 0.8 + x * 1.5) * 15 + n3(X * 5, y * 5, z * 5) * 2.4) - 0.65) * bell(hypot(x - 0.2, (y - 0.39) * 0.9), 0, 0.1) * ss(0.0, 0.1, abs(z)); // under the arms
  d -= 0.012 * (ridge((y * 1.2 - x * 1.1) * 14 + n3(X * 6 + 9, y * 6, z * 4) * 2) - 0.65) * bell(y, -0.05, 0.08) * ss(0.02, 0.09, x);                     // hips
  return d + groove(x, 0.185 - 0.1 * (0.5 - y), 0.006, 0.004) * ss(0.02, 0.08, z) * ss(0.3, 0.4, y); };
const flap = onto(suitT, 0.009, (x, y, z) => max(abs(x) - 0.026, max(y - 0.57, -0.02 - y), 0.02 - z));
const sStrap = onto(T0, 0.016, (X, y, z) => { const x = abs(X); return max(abs(x - 0.148 - 0.05 * ss(0.5, 0.3, y) * (z > 0 ? 1 : 0)) - 0.021, 0.18 - y); });
const cStrap = onto(T0, 0.019, (x, y, z) => max(abs(y - 0.468) - 0.015, abs(x) - 0.16, 0.02 - z));
const belt = onto(T0, 0.0135, (x, y, z) => abs(y - 0.055 - 0.02 * z) - 0.019);
const hipL = onto(T0, 0.015, (X, y, z) => { const x = abs(X); return max(abs((x - 0.15) * 0.75 + (y - 0.05) * -0.0 + (y + 0.06) * 0.55) - 0.014, y - 0.05, -0.16 - y, 0.0 - z); });
const bagN = (X, y, z) => { const x = abs(X); const u = x - 0.108, v = y - 0.262, r = rrect(u, v, 0.07, 0.052, 0.018); const puff = 0.03 * sat(-r / 0.04) ** 0.5; return smax(T0(X, y, z) - 0.012 - puff + drape(X, y, z, 8) * 0.7 - 0.004 * (ridge(u * 34 + n3(X * 14, y * 14, 2) * 2) - 0.6), max(r, 0.04 - z), 0.012) + groove(v, 0.024, 0.005, 0.006); };
const Z = (x, y, o = 0) => front(T0, x, y) + o;
const zb = Z(0.15, 0.468, 0.028), zc = Z(0, 0.468, 0.032), zw = Z(0, 0.055, 0.028), zm = Z(0, 0.365, 0.02), zp = Z(0.11, 0.13, 0.012), zt = Z(0.12, 0.52, 0.02);
const pack = (X, y, z) => { const x = abs(X); let d = smin(box(x, y, z, 0, 0.36, -0.275, 0.205, 0.265, 0.1, 0.055), box(x, y, z, 0, 0.15, -0.265, 0.17, 0.11, 0.095, 0.045), 0.03); d = smin(d, box(x, y, z, 0, 0.6, -0.27, 0.12, 0.07, 0.07, 0.04), 0.04); return d + groove(y, 0.46, 0.006, 0.006) + groove(y, 0.235, 0.006, 0.006) + groove(x, 0.125, 0.005, 0.005) * (y > 0.24 && y < 0.46 ? 1 : 0); };
const hoseL = tube([[0.075, 0.345, zm - 0.005], [0.13, 0.315, zm + 0.045], [0.2, 0.31, zm - 0.02], [0.262, 0.34, 0.03], [0.255, 0.36, -0.1], [0.185, 0.34, -0.23]], 0.016, 0.0028);
const hoseR = tube([[-0.075, 0.375, zm - 0.005], [-0.14, 0.375, zm + 0.04], [-0.215, 0.36, zm - 0.03], [-0.27, 0.37, 0.02], [-0.255, 0.38, -0.1], [-0.185, 0.36, -0.23]], 0.016, 0.0028);

/* ---------- head (origin at the neck) ---------- */
const open = (x, y, z) => { const q = ell(x, y, z, 0, 0.2, 0.17, 0.176, 0.137, 0.19); return q; };
const shell = (x, y, z) => smin(ell(x, y, z, 0, 0.212, -0.012, 0.212, 0.212, 0.22), cap(x, y, z, [0, 0.05, 0], [0, 0.1, 0], 0.15), 0.1);
const brow = (x, y, z) => { const s = ell(x, y, z, 0, 0.212, -0.012, 0.225, 0.227, 0.235); return smax(smax(s, -(y - 0.262 - 0.1 * (0.2 - z)) , 0.012), -ell(x, y, z, 0, 0.212, -0.012, 0.2, 0.2, 0.205), 0.004); };

/* ---------- arm (origin at the shoulder, elbow at -.27; the body is towards -x) ---------- */
const A0 = (x, y, z) => { let d = smin(cap(x, y, z, [0, 0, 0], [0, -0.26, 0], 0.104, 0.09), ell(x, y, z, 0, 0, 0, 0.116, 0.118, 0.116), 0.05); return smin(d, cap(x, y, z, [0, -0.28, 0], [0, -0.47, 0.0], 0.09, 0.07), 0.05); };
const suitA = (x, y, z) => A0(x, y, z) + drape(x, y, z, 12) - 0.017 * folds(x, y, z, 21, 5) * (bell(y, -0.28, 0.085) + 0.45 * bell(y, -0.12, 0.06) + 0.6 * bell(y, -0.43, 0.045)) - 0.009 * folds(x, y, z, 14, 1) * bell(y, 0.02, 0.07) + groove(y, 0.004 + 0.03 * sin(atan2(z, x)), 0.005, 0.004) + groove(y, -0.205, 0.004, 0.003);
const seg = (x, y, z, pts, r, crease) => { let d = 9; for (let i = 0; i < pts.length - 1; i++) { const a = pts[i], b = pts[i + 1]; d = smin(d, cap(x, y, z, a, b, r - i * 0.0012, r - (i + 1) * 0.0012), 0.006); if (crease && i) d += 0.0035 * bell(hypot(x - a[0], y - a[1], z - a[2]), 0.017, 0.006); } return d; };
const fingers = [[-0.0385, 0.96, 0.0165], [-0.0125, 1.08, 0.0172], [0.0145, 1.03, 0.0172], [0.0405, 0.84, 0.0158]].map(([q, l, r], i) => { const z = -q, c = [0.35, 0.28, 0.22, 0.16][3 - i], s = z * 0.28; return [[[-0.002, -0.612, z], [-0.006, -0.612 - 0.04 * l, z + s * 0.3], [-0.006 - 0.032 * c * 2, -0.612 - 0.072 * l, z + s * 0.6], [-0.01 - 0.085 * c * 1.6, -0.612 - 0.094 * l, z + s * 0.8]], r]; });
const glove = (x, y, z) => { let d = smin(cap(x, y, z, [0, -0.5, 0], [0, -0.535, 0], 0.062, 0.05), box(x, y, z, 0, -0.578, 0, 0.034, 0.052, 0.06, 0.03), 0.03); d += 0.004 * bell(x, 0.034, 0.02) * sin(y * 190 + sin(z * 60)) * bell(y, -0.56, 0.03); for (const [p, r] of fingers) d = smin(d, seg(x, y, z, p, r, 1), 0.007); return smin(d, seg(x, y, z, [[-0.006, -0.548, 0.042], [-0.016, -0.588, 0.08], [-0.028, -0.618, 0.092], [-0.04, -0.64, 0.094]], 0.0195, 1), 0.018) - 0.0035 * folds(x, y, z, 60, 3, 0.5) * bell(y, -0.535, 0.03); };
const cuff = (x, y, z) => { const r = hypot(x, z); return max(abs(r - 0.066 - 0.12 * max(0, y + 0.5)) - 0.006, abs(y + 0.492) - 0.03) - 0.004; };
/* ---------- leg (origin at the hip, knee at -.38) ---------- */
const L0 = (x, y, z) => smin(cap(x, y, z, [0, 0, 0], [0, -0.35, 0.004], 0.134, 0.108), cap(x, y, z, [0, -0.39, 0.004], [0, -0.67, -0.008], 0.107, 0.092), 0.06);
const suitL = (x, y, z) => L0(x, y, z) + drape(x, y, z, 20) - 0.019 * folds(x, y, z, 17, 9) * (bell(y, -0.385, 0.085) * (0.6 + 0.4 * ss(0.05, -0.05, z)) + 0.45 * bell(y, -0.06, 0.09)) - 0.021 * folds(x, y, z, 22, 14, 0.7) * bell(y, -0.645, 0.06) - 0.008 * folds(x, y, z, 10, 6) * bell(y, -0.22, 0.09) + groove(hypot(z, x * 0.6), 0, 0.0, 0) ;
const knee = (x, y, z) => { const r = rrect(x, y + 0.385, 0.066, 0.085, 0.05); return smax(L0(x, y, z) - 0.018 - 0.012 * sat(-r / 0.05) - 0.005 * (ridge(y * 24) - 0.6), max(r, 0.01 - z), 0.01); };
const pocket = (x, y, z) => { const r = rrect(z - 0.0, y + 0.19, 0.068, 0.078, 0.02); return smax(L0(x, y, z) - 0.014 - 0.02 * sat(-r / 0.035) ** 0.6 + drape(x, y, z, 30) * 0.6, max(r, 0.03 - x), 0.012) + groove(y, -0.145, 0.005, 0.006); };
const Y = 0.38, boot = (x, y, z) => { y += Y; return smax(smin(smin(cap(x, y, z, [0, -0.3, -0.01], [0, -0.38, 0], 0.094, 0.088), ell(x, y, z, 0, -0.405, 0.075, 0.084, 0.07, 0.15), 0.07), box(x, y, z, 0, -0.43, 0.04, 0.084, 0.045, 0.155, 0.04), 0.04) - 0.006 * (ridge(y * 26 + z * 9) - 0.6) * bell(y, -0.345, 0.05) * ss(-0.04, 0.06, z), -(y + 0.462), 0.01) + groove(z, 0.135, 0.006, 0.004); };
const sole = (x, y, z) => { y += Y; const o = rrect(x, z - 0.042 - 0.012 * sin(z * 8), 0.092 - 0.012 * ss(0.1, -0.1, z), 0.168, 0.085); return smax(o, abs(y + 0.47) - 0.019, 0.008) + 0.005 * (sin(z * 130) > 0.2 && y < -0.478 ? 1 : 0); };

const bb = (a, b) => [a, b], TB = bb([-0.38, -0.22, -0.4], [0.38, 0.72, 0.34]), HB = bb([-0.28, -0.08, -0.28], [0.28, 0.5, 0.3]), AB = bb([-0.15, -0.76, -0.15], [0.15, 0.15, 0.15]), LB = bb([-0.19, -0.9, -0.18], [0.19, 0.16, 0.26]);
const parts = {
  torso: { suit: [suitT, ...TB, 0.0085], strap: [(x, y, z) => min(flap(x, y, z), sStrap(x, y, z), cStrap(x, y, z), belt(x, y, z), hipL(x, y, z), bagN(x, y, z)), ...TB, 0.0075], hard: [(x, y, z) => min(pack(x, y, z), smin(box(x, y, z, 0, 0.362, zm, 0.072, 0.046, 0.034, 0.014), box(x, y, z, 0, 0.318, zm - 0.004, 0.05, 0.012, 0.026, 0.008), 0.012) + groove(x, 0, 0.004, 0.004)), ...TB, 0.0078],
    dark: [(X, y, z) => { const x = abs(X); return min(hoseL(X, y, z), hoseR(X, y, z), box(x, y, z, 0.15, 0.468, zb, 0.026, 0.02, 0.011, 0.006), box(x, y, z, 0.045, 0.055, zw - 0.004, 0.012, 0.024, 0.012, 0.005), box(X, y, z, 0.02, 0.385, zm + 0.034, 0.034, 0.013, 0.006, 0.003), ell(X, y, z, -0.04, 0.35, zm + 0.032, 0.011, 0.011, 0.012), ell(X, y, z, -0.008, 0.35, zm + 0.032, 0.011, 0.011, 0.012), cap(X, y, z, [0.11, 0.15, zp], [0.112, 0.105, zp + 0.004], 0.009), torusY(x, y, z, 0.615, 0.147, 0.012)); }, ...bb([-0.32, 0.0, -0.3], [0.32, 0.66, 0.32]), 0.0062],
    metal: [(X, y, z) => min(torusY(X, y, z, 0.64, 0.145, 0.017), box(X, y, z, 0, 0.468, zc, 0.012, 0.024, 0.009, 0.004), smax(box(X, y, z, 0, 0.055, zw + 0.002, 0.032, 0.026, 0.009, 0.005), -box(X, y, z, 0, 0.055, zw + 0.006, 0.021, 0.015, 0.02, 0.003), 0.002), discX(z, y, X, zm + 0.03, 0.35, 0.03, 0.012, 0.008, 0.003)), ...bb([-0.2, 0, -0.2], [0.2, 0.69, 0.32]), 0.0058],
    accent: [(X, y, z) => min(smin(box(X, y, z, -0.118, 0.535, zt, 0.0, 0.0, 0, 0), 9, 0.01), onto(T0, 0.026, (a, b, c) => max(rrect(a + 0.075, b - 0.52, 0.024, 0.011, 0.004), 0.03 - c))(X, y, z), box(X, y, z, 0.02, 0.385, zm + 0.039, 0.006, 0.006, 0.003, 0.002), box(X, y, z, 0, 0.5, -0.374, 0.06, 0.008, 0.005, 0.003)), ...bb([-0.2, 0.3, -0.4], [0.2, 0.6, 0.3]), 0.0045] },
  head: { hard: [(X, y, z) => { const x = abs(X); return min(smax(shell(x, y, z), -open(x, y, z), 0.014) + groove(z, -0.06, 0.005, 0.004) * ss(0.12, 0.2, y), brow(x, y, z), smax(box(x, y, z, 0.213, 0.315, 0.0, 0.014, 0.019, 0.042, 0.01), -9, 0.01)); }, ...HB, 0.0075], visor: [(x, y, z) => ell(x, y, z, 0, 0.202, 0.03, 0.193, 0.156, 0.19), ...HB, 0.0075],
    dark: [(X, y, z) => { const x = abs(X); return min(discX(x, y, z, 0.214, 0.19, -0.01, 0.062, 0.02, 0.01), smax(shell(x, y, z) - 0.007, abs(open(x, y, z)) - 0.011, 0.005), torusY(x, y, z, 0.03, 0.145, 0.014), box(x, y, z, 0, 0.052, 0.168, 0.03, 0.013, 0.016, 0.007)); }, ...HB, 0.0065],
    metal: [(X, y, z) => { const x = abs(X); return min(discX(x, y, z, 0.232, 0.19, -0.01, 0.03, 0.008, 0.004), ell(x, y, z, 0.213, 0.315, 0.042, 0.011, 0.014, 0.006)); }, ...HB, 0.006], accent: [(X, y, z) => max(onto(shell, 0.004, (a, b, c) => max(abs(a) - 0.011, 0.05 - b, c + 0.07))(X, y, z), -0.3 - z), ...HB, 0.006] },
  arm: { suit: [suitA, ...AB, 0.0072], glove: [glove, ...bb([-0.14, -0.76, -0.12], [0.1, -0.46, 0.15]), 0.0052], strap: [(x, y, z) => min(onto(A0, 0.013, (a, b) => abs(b + 0.205) - 0.012)(x, y, z), cuff(x, y, z), onto(A0, 0.016, (a, b, c) => max(rrect(c, b + 0.1, 0.045, 0.05, 0.012), 0.03 - a))(x, y, z)), ...AB, 0.0062], dark: [(x, y, z) => min(torusY(x, y, z, -0.474, 0.068, 0.009), box(x, y, z, -0.032, -0.578, 0, 0.006, 0.034, 0.042, 0.005)), ...bb([-0.14, -0.76, -0.12], [0.1, -0.44, 0.15]), 0.0052],
    metal: [(x, y, z) => min(torusY(x, y, z, -0.456, 0.074, 0.0075), box(x, y, z, 0.076, -0.456, 0, 0.008, 0.012, 0.018, 0.004)), ...AB, 0.0055], accent: [(x, y, z) => min(onto(A0, 0.0185, (a, b, c) => max(rrect(c, b + 0.1, 0.032, 0.009, 0.003), 0.03 - a))(x, y, z), onto(A0, 0.0185, (a, b, c) => max(rrect(c, b + 0.1, 0.009, 0.032, 0.003), 0.03 - a))(x, y, z)), ...AB, 0.0045] },
  leg: { suit: [suitL, ...LB, 0.0082], strap: [(x, y, z) => min(knee(x, y, z), pocket(x, y, z), onto(L0, 0.016, (a, b) => abs(b + 0.12 + 0.04 * a) - 0.013)(x, y, z), boot(x, y, z)), ...LB, 0.0075], dark: [(x, y, z) => min(sole(x, y, z), box(x, y, z, 0.05, -0.118, 0.128, 0.016, 0.018, 0.01, 0.005), torusY(x, y, z, -0.69, 0.094, 0.009)), ...LB, 0.0068], accent: [(x, y, z) => onto(suitL, 0.005, (a, b) => abs(b + 0.285) - 0.011)(x, y, z), ...LB, 0.0065] },
};
// the helmet sits down into its ring
for (const a of Object.values(parts.head)) { const f = a[0]; a[0] = (x, y, z) => f(x, y + 0.04, z); a[1] = [a[1][0], -0.12, a[1][2]]; }
const doc = new Document(), buf = doc.createBuffer(), scene = doc.createScene();
const mats = Object.fromEntries([['suit', [0.6, 0.615, 0.64, 1], 0.86, 0], ['glove', [0.58, 0.595, 0.62, 1], 0.78, 0], ['strap', [0.47, 0.485, 0.51, 1], 0.8, 0], ['hard', [0.66, 0.675, 0.7, 1], 0.42, 0], ['dark', [0.016, 0.017, 0.02, 1], 0.5, 0], ['metal', [0.5, 0.52, 0.55, 1], 0.3, 1], ['accent', [0.693, 0.063, 0.024, 1], 0.6, 0], ['visor', [0.0025, 0.003, 0.004, 1], 0.03, 0]].map(([n, c, r, m]) => [n, doc.createMaterial(n).setBaseColorFactor(c).setRoughnessFactor(r).setMetallicFactor(m)]));
let tris = 0; const t0 = Date.now(), kit = {};
for (const [name, mm] of Object.entries(parts)) {
  const m = doc.createMesh(name), all = Object.entries(mm).map(([, a]) => a[0]);
  const solid = (x, y, z) => { let d = 9; for (const f of all) d = min(d, f(x, y, z)); return d; };
  for (const [mat, [f, a, b, h]] of Object.entries(mm)) {
    const g = mesh(f, a, b, h), rest = all.filter((q) => q !== f); if (!g.I.length) { console.log('EMPTY', name, mat); continue; }
    { // drop what is buried inside another material
      const n = g.P.length / 3, hid = new Uint8Array(n), map = new Int32Array(n).fill(-1), P = [], N = [], I = []; for (let i = 0; i < n; i++) for (const q of rest) if (q(g.P[i * 3], g.P[i * 3 + 1], g.P[i * 3 + 2]) < -0.005) { hid[i] = 1; break; }
      for (let t = 0; t < g.I.length; t += 3) { const v = [g.I[t], g.I[t + 1], g.I[t + 2]]; if (v.every((i) => hid[i])) continue; for (const i of v) { if (map[i] < 0) { map[i] = P.length / 3; P.push(...g.P.subarray(i * 3, i * 3 + 3)); N.push(...g.N.subarray(i * 3, i * 3 + 3)); } I.push(map[i]); } }
      g.P = new Float32Array(P); g.N = new Float32Array(N); g.I = new Uint32Array(I); tris += I.length / 3;
    }
    // shading baked into the vertices: how open each point is, near and far
    const n = g.P.length / 3, C = new Uint8Array(n * 4).fill(255);
    for (let i = 0; i < n; i++) { const p = [g.P[i * 3], g.P[i * 3 + 1], g.P[i * 3 + 2]], q = [g.N[i * 3], g.N[i * 3 + 1], g.N[i * 3 + 2]]; let o = 0, w = 0; for (const [r, k] of [[0.012, 1.1], [0.028, 1], [0.06, 0.8]]) { o += k * sat(solid(p[0] + q[0] * r, p[1] + q[1] * r, p[2] + q[2] * r) / r); w += k; } const v = 0.22 + 0.78 * (o / w) ** 1.35; C[i * 4] = C[i * 4 + 1] = C[i * 4 + 2] = Math.round(255 * min(1, v)); }
    m.addPrimitive(doc.createPrimitive().setMaterial(mats[mat]).setIndices(doc.createAccessor().setType('SCALAR').setArray(g.I).setBuffer(buf)).setAttribute('POSITION', doc.createAccessor().setType('VEC3').setArray(g.P).setBuffer(buf)).setAttribute('NORMAL', doc.createAccessor().setType('VEC3').setArray(g.N).setBuffer(buf)).setAttribute('COLOR_0', doc.createAccessor().setType('VEC4').setArray(C).setNormalized(true).setBuffer(buf)));
    (kit[name] ||= {})[mat] = { ...g, C };
    console.log(name, mat, Math.round(g.I.length / 3), ((Date.now() - t0) / 1000).toFixed(1) + 's');
  }
  scene.addChild(doc.createNode(name).setMesh(m));
}
await MeshoptEncoder.ready; await MeshoptSimplifier.ready; await doc.transform(weld(), simplify({ simplifier: MeshoptSimplifier, ratio: 0.42, error: 0.0016 }), meshopt({ encoder: MeshoptEncoder, level: 'medium' }));
let kept = 0; for (const m of doc.getRoot().listMeshes()) for (const p of m.listPrimitives()) kept += p.getIndices().getCount() / 3;
const io = new NodeIO().registerExtensions(ALL_EXTENSIONS).registerDependencies({ 'meshopt.encoder': MeshoptEncoder });
const glb = await io.writeBinary(doc), out = path.resolve(import.meta.dirname, '../public/models/surveyor.glb'); fs.writeFileSync(out, glb); console.log('surveyor', Math.round(tris), '->', kept, 'tris', (glb.length / 1024) | 0, 'KB');

// The far version: every part in one piece, its materials baked into the vertex colours.
{
  const d = new Document(), b = d.createBuffer(), sc = d.createScene(), M = { lite: d.createMaterial('lite').setBaseColorFactor([1, 1, 1, 1]).setRoughnessFactor(0.8).setMetallicFactor(0), visor: d.createMaterial('visor').setBaseColorFactor([0.0025, 0.003, 0.004, 1]).setRoughnessFactor(0.03).setMetallicFactor(0) };
  for (const [name, mm] of Object.entries(kit)) {
    const m = d.createMesh(name); for (const kind of ['lite', 'visor']) {
      const P = [], N = [], C = [], I = []; for (const [mat, g] of Object.entries(mm)) { if ((mat === 'visor') !== (kind === 'visor')) continue; const o = P.length / 3, c = mats[mat].getBaseColorFactor(); for (const v of g.P) P.push(v); for (const v of g.N) N.push(v); for (let i = 0; i < g.C.length; i += 4) C.push(...[0, 1, 2].map((e) => Math.round(min(255, (0.45 * 255 + 0.55 * g.C[i + e]) * c[e] * 1.3))), 255); for (const v of g.I) I.push(v + o); }
      if (!I.length) continue; const at = (t, a) => d.createAccessor().setType(t).setArray(a).setBuffer(b); m.addPrimitive(d.createPrimitive().setMaterial(M[kind]).setIndices(at('SCALAR', new Uint32Array(I))).setAttribute('POSITION', at('VEC3', new Float32Array(P))).setAttribute('NORMAL', at('VEC3', new Float32Array(N))).setAttribute('COLOR_0', at('VEC4', new Uint8Array(C)).setNormalized(true)));
    } sc.addChild(d.createNode(name).setMesh(m));
  }
  await d.transform(weld(), simplify({ simplifier: MeshoptSimplifier, ratio: 0.12, error: 0.005 }), meshopt({ encoder: MeshoptEncoder, level: 'medium' })); let n = 0; for (const m of d.getRoot().listMeshes()) for (const p of m.listPrimitives()) n += p.getIndices().getCount() / 3;
  const o = await io.writeBinary(d); fs.writeFileSync(path.resolve(import.meta.dirname, '../public/models/surveyor-lite.glb'), o); console.log('surveyor-lite', n, 'tris', (o.length / 1024) | 0, 'KB');
}
