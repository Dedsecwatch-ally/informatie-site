// Small SDF toolkit and naive surface nets mesher.
export const smin = (a, b, k) => { const h = Math.max(k - Math.abs(a - b), 0) / k; return Math.min(a, b) - h * h * k * 0.25; };
export const smax = (a, b, k) => -smin(-a, -b, k);
export const ell = (x, y, z, cx, cy, cz, a, b, c) => { x -= cx; y -= cy; z -= cz; const k0 = Math.hypot(x / a, y / b, z / c), k1 = Math.hypot(x / (a * a), y / (b * b), z / (c * c)); return k1 < 1e-6 ? -Math.min(a, b, c) : (k0 * (k0 - 1)) / k1; };
export const box = (x, y, z, cx, cy, cz, a, b, c, r) => { const qx = Math.abs(x - cx) - a + r, qy = Math.abs(y - cy) - b + r, qz = Math.abs(z - cz) - c + r; return Math.hypot(Math.max(qx, 0), Math.max(qy, 0), Math.max(qz, 0)) + Math.min(Math.max(qx, qy, qz), 0) - r; };
export const cap = (x, y, z, a, b, r1, r2 = r1) => { const bx = b[0] - a[0], by = b[1] - a[1], bz = b[2] - a[2], px = x - a[0], py = y - a[1], pz = z - a[2]; const h = Math.min(1, Math.max(0, (px * bx + py * by + pz * bz) / (bx * bx + by * by + bz * bz))); return Math.hypot(px - bx * h, py - by * h, pz - bz * h) - (r1 + (r2 - r1) * h); };
export const torusY = (x, y, z, cy, R, r) => Math.hypot(Math.hypot(x, z) - R, y - cy) - r;
export const discX = (x, y, z, cx, cy, cz, R, h, r) => { const d = Math.hypot(y - cy, z - cz) - R + r, e = Math.abs(x - cx) - h + r; return Math.min(Math.max(d, e), 0) + Math.hypot(Math.max(d, 0), Math.max(e, 0)) - r; };

export function mesh(f, min, max, h) {
  const n = [0, 1, 2].map((i) => Math.ceil((max[i] - min[i]) / h) + 1), [nx, ny, nz] = n, V = new Float32Array(nx * ny * nz), id = (i, j, k) => i + nx * (j + ny * k);
  for (let k = 0; k < nz; k++) for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) V[id(i, j, k)] = f(min[0] + i * h, min[1] + j * h, min[2] + k * h);
  const vid = new Int32Array(nx * ny * nz).fill(-1), P = [], N = [], I = [], e = h * 0.4;
  for (let k = 0; k < nz - 1; k++) for (let j = 0; j < ny - 1; j++) for (let i = 0; i < nx - 1; i++) {
    let c = 0, sx = 0, sy = 0, sz = 0; const v = [];
    for (let m = 0; m < 8; m++) v.push(V[id(i + (m & 1), j + ((m >> 1) & 1), k + (m >> 2))]);
    for (let a = 0; a < 8; a++) for (const b of [a | 1, a | 2, a | 4]) if (b !== a && v[a] < 0 !== v[b] < 0) { const t = v[a] / (v[a] - v[b]); sx += (a & 1) + t * ((b & 1) - (a & 1)); sy += ((a >> 1) & 1) + t * (((b >> 1) & 1) - ((a >> 1) & 1)); sz += (a >> 2) + t * ((b >> 2) - (a >> 2)); c++; }
    if (!c) continue;
    let x = min[0] + (i + sx / c) * h, y = min[1] + (j + sy / c) * h, z = min[2] + (k + sz / c) * h, g;
    for (let it = 0; it < 2; it++) { g = [f(x + e, y, z) - f(x - e, y, z), f(x, y + e, z) - f(x, y - e, z), f(x, y, z + e) - f(x, y, z - e)]; const l = Math.hypot(...g) || 1; g = g.map((q) => q / l); const d = Math.max(-h, Math.min(h, f(x, y, z))) * 0.8; x -= g[0] * d; y -= g[1] * d; z -= g[2] * d; }
    vid[id(i, j, k)] = P.length / 3; P.push(x, y, z); N.push(...g);
  }
  const quad = (a, b, c, d, flip) => { if (a < 0 || b < 0 || c < 0 || d < 0) return; flip ? I.push(a, c, b, a, d, c) : I.push(a, b, c, a, c, d); };
  for (let k = 1; k < nz - 1; k++) for (let j = 1; j < ny - 1; j++) for (let i = 1; i < nx - 1; i++) {
    const s = V[id(i, j, k)] < 0;
    if (s !== V[id(i + 1, j, k)] < 0) quad(vid[id(i, j - 1, k - 1)], vid[id(i, j, k - 1)], vid[id(i, j, k)], vid[id(i, j - 1, k)], !s);
    if (s !== V[id(i, j + 1, k)] < 0) quad(vid[id(i - 1, j, k - 1)], vid[id(i - 1, j, k)], vid[id(i, j, k)], vid[id(i, j, k - 1)], !s);
    if (s !== V[id(i, j, k + 1)] < 0) quad(vid[id(i - 1, j - 1, k)], vid[id(i, j - 1, k)], vid[id(i, j, k)], vid[id(i - 1, j, k)], !s);
  }
  return { P: new Float32Array(P), N: new Float32Array(N), I: new Uint32Array(I) };
}
