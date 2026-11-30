// Planet Helder: its terrain, where the projects stand on it, and how it is seen. Plain numbers, shared by the live globe, the static page and the build tools.
const h31 = (x, y, z) => { let h = Math.imul(x, 374761393) ^ Math.imul(y, 668265263) ^ Math.imul(z, 2147483647 - 1274126177); h = Math.imul(h ^ (h >>> 13), 1274126177); return ((h ^ (h >>> 16)) >>> 0) / 4294967296; };
const q5 = (t) => t * t * t * (t * (t * 6 - 15) + 10), mix = (a, b, t) => a + (b - a) * t, ss = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
function vn(x, y, z) {
  const i = Math.floor(x), j = Math.floor(y), k = Math.floor(z), u = q5(x - i), v = q5(y - j), w = q5(z - k);
  return mix(mix(mix(h31(i, j, k), h31(i + 1, j, k), u), mix(h31(i, j + 1, k), h31(i + 1, j + 1, k), u), v), mix(mix(h31(i, j, k + 1), h31(i + 1, j, k + 1), u), mix(h31(i, j + 1, k + 1), h31(i + 1, j + 1, k + 1), u), v), w);
}
// each octave is turned, so the lattice never lines up with itself
const turn = (x, y, z, k) => [(0.8 * y + 0.6 * z) * k + 7.1, (-0.8 * x + 0.36 * y - 0.48 * z) * k + 3.7, (-0.6 * x - 0.48 * y + 0.64 * z) * k + 11.3];
const fbm = (x, y, z, o) => { let s = 0, a = 0.5, n = 0; for (let i = 0; i < o; i++) { s += a * vn(x, y, z); n += a; [x, y, z] = turn(x, y, z, 2.03); a *= 0.5; } return s / n; };
const ridge = (x, y, z, o) => { let s = 0, a = 0.5, n = 0; for (let i = 0; i < o; i++) { const r = 1 - Math.abs(vn(x, y, z) * 2 - 1); s += a * r * r; n += a; [x, y, z] = turn(x, y, z, 2.1); a *= 0.42; } return s / n; };
// Height at a direction: below 0 is water. fine adds octaves the mesh is too coarse to carry.
export function height(x, y, z, fine = 0) {
  const a = fbm(x * 1.5 + 4, y * 1.5, z * 1.5, 2) - 0.5, b = fbm(x * 1.5, y * 1.5 + 9, z * 1.5 + 2, 2) - 0.5;
  const c = (fbm(x * 1.55 + a * 1.1 + 2.3, y * 1.55 + b * 1.1 + 5.9, z * 1.55 + 8.2, 3 + fine) - 0.452) * 2.1, land = ss(0.02, 0.32, c);
  return c * 0.72 + land * ridge(...turn(x, y, z, 2.1), 2 + fine) * 0.34;
}
export const RELIEF = 0.13, radius = (h) => 1 + Math.max(h, 0) * RELIEF;
// Twelve places spread around the planet, each moved to the nearest gentle land.
let spots; export function places() {
  if (spots) return spots; spots = []; const gold = Math.PI * (3 - Math.sqrt(5));
  for (let i = 0; i < 12; i++) {
    const y0 = (1 - (2 * (i + 0.5)) / 12) * 0.78, r0 = Math.sqrt(1 - y0 * y0), t0 = i * gold; let best = null, low = 9;
    for (let k = 0; k < 90; k++) {
      const s = k * 0.0055, a = k * 2.4, yy = Math.max(-0.82, Math.min(0.82, y0 + Math.sin(a) * s)), rr = Math.sqrt(1 - yy * yy), t = t0 + (Math.cos(a) * s) / r0, p = [Math.sin(t) * rr, yy, Math.cos(t) * rr], h = height(...p);
      const near = spots.reduce((m, q) => Math.max(m, q[0] * p[0] + q[1] * p[1] + q[2] * p[2]), -1), cost = (h < 0.03 ? 2 + (0.03 - h) * 4 : Math.abs(h - 0.1)) + s * 0.5 + (near > 0.9 ? 3 : 0); if (cost < low) { low = cost; best = [...p, h]; }
    }
    spots.push(best);
  }
  return spots;
}
// The view: an upright perspective camera on the z axis. HALF is half the height of the box, in planet radii.
export const FOV = 22, HALF = 1.27, DIST = HALF / Math.tan((FOV / 2) * Math.PI / 180), REST = { yaw: -0.85, pitch: 0.3 }, STEM = 0.17;
// A point r out along direction p -> box units (-1 to 1, y up) and whether the planet hides it.
export function project(p, r, yaw, pitch) {
  const cy = Math.cos(yaw), sy = Math.sin(yaw), cp = Math.cos(pitch), sp = Math.sin(pitch), x = (p[0] * cy + p[2] * sy) * r, z0 = (-p[0] * sy + p[2] * cy) * r, y0 = p[1] * r, y = y0 * cp - z0 * sp, z = y0 * sp + z0 * cp, k = DIST / (DIST - z) / HALF;
  const dz = z - DIST, L = Math.hypot(x, y, dz), t = (DIST * -dz) / L, miss = DIST * DIST - t * t; return { x: x * k, y: y * k, front: !(miss < 1 && t < L), z };
}
// Yaw and pitch that bring a direction to face the viewer.
export const facing = (p) => ({ yaw: -Math.atan2(p[0], p[2]), pitch: Math.asin(p[1]) });
