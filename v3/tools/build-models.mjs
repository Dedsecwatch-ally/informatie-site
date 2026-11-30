// The INFORMATIE field surveyor (GLB, meshopt) and four abstract portrait point clouds. All original, all procedural.
import fs from 'node:fs'; import path from 'node:path';
import { Document, NodeIO } from '@gltf-transform/core'; import { ALL_EXTENSIONS } from '@gltf-transform/extensions'; import { meshopt } from '@gltf-transform/functions'; import { MeshoptEncoder } from 'meshoptimizer';
import { smin, smax, ell, box, cap, torusY, discX, mesh } from './sdf.mjs';
const out = path.resolve(import.meta.dirname, '../public/models');
const groove = (v, at, w, d) => { const q = Math.abs(v - at) / w; return q < 1 ? d * (1 - q * q) ** 2 : 0; };

const parts = {
  torso: {
    suit: [(x, y, z) => { let d = smin(ell(x, y, z, 0, 0.42, 0, 0.255, 0.23, 0.185), ell(x, y, z, 0, 0.18, 0, 0.215, 0.2, 0.175), 0.12); d = smin(d, ell(x, y, z, 0, 0, 0, 0.21, 0.13, 0.17), 0.1); d = smin(d, smin(ell(x, y, z, 0.22, 0.5, 0, 0.11, 0.1, 0.1), ell(x, y, z, -0.22, 0.5, 0, 0.11, 0.1, 0.1), 0.02), 0.08); d += groove(y, 0.29, 0.016, 0.012) + groove(y, 0.215, 0.016, 0.01) + groove(x, 0, 0.012, 0.008) * (y > 0.3 ? 1 : 0); return smin(d, smin(box(x, y, z, 0, 0.36, -0.245, 0.2, 0.25, 0.1, 0.06), box(x, y, z, 0, 0.2, -0.26, 0.17, 0.08, 0.12, 0.05), 0.03) + groove(y, 0.43, 0.014, 0.01), 0.012); }, [-0.4, -0.2, -0.42], [0.4, 0.72, 0.28]],
    dark: [(x, y, z) => Math.min(torusY(x, y, z * 1.22, 0.085, 0.208, 0.03), box(x, y, z, 0, 0.43, 0.175, 0.115, 0.075, 0.035, 0.022), box(x, y, z, 0.1, 0.085, 0.175, 0.04, 0.045, 0.035, 0.015), cap(x, y, z, [0.2, 0.2, -0.28], [0.2, 0.52, -0.28], 0.035), cap(x, y, z, [-0.2, 0.2, -0.28], [-0.2, 0.52, -0.28], 0.035), cap(x, y, z, [0.15, 0.56, -0.28], [0.15, 0.98, -0.28], 0.011), torusY(x, y, z, 0.625, 0.135, 0.032)), [-0.32, -0.02, -0.36], [0.32, 1.02, 0.3]],
    accent: [(x, y, z) => Math.min(smin(box(x, y, z, 0, 0.43, 0.208, 0.045, 0.011, 0.008, 0.004), box(x, y, z, 0, 0.43, 0.208, 0.011, 0.045, 0.008, 0.004), 0.002), ell(x, y, z, 0.15, 1.0, -0.28, 0.034, 0.034, 0.034), box(x, y, z, 0, 0.36, -0.345, 0.012, 0.15, 0.006, 0.004)), [-0.1, 0.18, -0.38], [0.22, 1.06, 0.26], 0.0055],
  },
  head: {
    suit: [(x, y, z) => smax(smin(ell(x, y, z, 0, 0.235, -0.01, 0.235, 0.228, 0.238), cap(x, y, z, [0, 0, 0], [0, 0.06, 0], 0.12), 0.06), -ell(x, y, z, 0, 0.23, 0.115, 0.178, 0.134, 0.17), 0.018) + groove(x, 0.0, 0.01, 0.006) * (z < 0.1 ? 1 : 0), [-0.3, -0.16, -0.3], [0.3, 0.52, 0.32]],
    visor: [(x, y, z) => ell(x, y, z, 0, 0.23, 0.07, 0.178, 0.136, 0.172), [-0.22, 0.05, -0.12], [0.22, 0.4, 0.27]],
    dark: [(x, y, z) => { const a = Math.abs(x); return Math.min(discX(a, y, z, 0.232, 0.22, -0.02, 0.085, 0.028, 0.012), smax(ell(x, y, z, 0, 0.23, 0.088, 0.194, 0.15, 0.16), -ell(x, y, z, 0, 0.23, 0.1, 0.178, 0.135, 0.3), 0.006)); }, [-0.3, 0.04, -0.14], [0.3, 0.42, 0.28], 0.007],
    accent: [(x, y, z) => { const a = Math.abs(x), q = (y - 0.22) * (z + 0.02) > 0 ? -1 : 0.02; return Math.max(discX(a, y, z, 0.256, 0.22, -0.02, 0.055, 0.012, 0.006), q); }, [-0.3, 0.14, -0.1], [0.3, 0.3, 0.06], 0.0055],
  },
  upper: {
    suit: [(x, y, z) => smin(cap(x, y, z, [0, 0, 0], [0, -0.26, 0], 0.092, 0.076), ell(x, y, z, 0, 0, 0, 0.105, 0.1, 0.1), 0.04) + groove(y, -0.1, 0.014, 0.01) + groove(y, -0.17, 0.014, 0.01), [-0.14, -0.38, -0.14], [0.14, 0.13, 0.14]],
    dark: [(x, y, z) => torusY(x, y, z, -0.265, 0.058, 0.03), [-0.12, -0.32, -0.12], [0.12, -0.2, 0.12], 0.007],
  },
  fore: {
    suit: [(x, y, z) => cap(x, y, z, [0, -0.02, 0], [0, -0.2, 0], 0.074, 0.08) + groove(y, -0.1, 0.014, 0.009), [-0.12, -0.32, -0.12], [0.12, 0.08, 0.12]],
    accent: [(x, y, z) => torusY(x, y, z, -0.232, 0.066, 0.014), [-0.1, -0.27, -0.1], [0.1, -0.2, 0.1], 0.0055],
    dark: [(x, y, z) => { let d = smin(ell(x, y, z, 0, -0.315, 0, 0.05, 0.07, 0.062), cap(x, y, z, [0, -0.25, 0], [0, -0.29, 0], 0.052), 0.03); for (const q of [-0.036, -0.012, 0.012, 0.036]) d = smin(d, cap(x, y, z, [0, -0.35, q], [-0.018, -0.425 + Math.abs(q) * 0.5, q * 1.15], 0.018, 0.015), 0.012); return smin(d, cap(x, y, z, [0, -0.3, 0.05], [-0.015, -0.365, 0.088], 0.021, 0.017), 0.02); }, [-0.12, -0.47, -0.12], [0.12, -0.2, 0.14], 0.007],
  },
  thigh: {
    suit: [(x, y, z) => cap(x, y, z, [0, 0, 0], [0, -0.36, 0], 0.118, 0.094) + groove(y, -0.18, 0.016, 0.011) + groove(y, -0.26, 0.016, 0.011), [-0.16, -0.5, -0.16], [0.16, 0.16, 0.16]],
    dark: [(x, y, z) => smin(torusY(x, y, z, -0.37, 0.072, 0.034), ell(x, y, z, 0, -0.365, 0.07, 0.065, 0.08, 0.045), 0.02), [-0.14, -0.48, -0.14], [0.14, -0.26, 0.16], 0.008],
  },
  shin: {
    suit: [(x, y, z) => cap(x, y, z, [0, -0.02, 0], [0, -0.3, 0], 0.092, 0.1) + groove(y, -0.16, 0.016, 0.01), [-0.15, -0.46, -0.15], [0.15, 0.12, 0.15]],
    accent: [(x, y, z) => torusY(x, y, z, -0.305, 0.094, 0.013), [-0.13, -0.34, -0.13], [0.13, -0.27, 0.13], 0.006],
    dark: [(x, y, z) => smax(smin(smin(cap(x, y, z, [0, -0.32, -0.01], [0, -0.4, 0], 0.09), ell(x, y, z, 0, -0.42, 0.08, 0.088, 0.07, 0.15), 0.06), box(x, y, z, 0, -0.455, 0.045, 0.092, 0.028, 0.165, 0.024), 0.02), -(y + 0.478), 0.01), [-0.14, -0.52, -0.16], [0.14, -0.22, 0.28]],
  },
  tablet: {
    dark: [(x, y, z) => smax(box(x, y, z, 0, 0, 0, 0.17, 0.12, 0.014, 0.012), -box(x, y, z, 0, 0, 0.018, 0.15, 0.1, 0.012, 0.004), 0.003), [-0.2, -0.15, -0.04], [0.2, 0.15, 0.04], 0.006],
    accent: [(x, y, z) => box(x, y, z, 0, 0, 0.004, 0.149, 0.099, 0.004, 0.002), [-0.18, -0.13, -0.02], [0.18, 0.13, 0.03], 0.006],
  },
};
const doc = new Document(), buf = doc.createBuffer(), scene = doc.createScene();
const mats = Object.fromEntries([['suit', [0.82, 0.81, 0.84, 1], 0.55, 0], ['dark', [0.02, 0.02, 0.024, 1], 0.45, 0], ['accent', [0.693, 0.063, 0.024, 1], 0.4, 0], ['visor', [0.006, 0.006, 0.008, 1], 0.04, 0]].map(([n, c, r, m]) => [n, doc.createMaterial(n).setBaseColorFactor(c).setRoughnessFactor(r).setMetallicFactor(m)]));
let tris = 0;
for (const [name, mm] of Object.entries(parts)) {
  const m = doc.createMesh(name);
  for (const [mat, [f, a, b, h0 = 0.0095]] of Object.entries(mm)) {
    const h = h0 * 1.4, g = mesh(f, a, b, h); if (!g.I.length) { console.log('EMPTY', name, mat); continue; } tris += g.I.length / 3;
    m.addPrimitive(doc.createPrimitive().setMaterial(mats[mat]).setIndices(doc.createAccessor().setType('SCALAR').setArray(g.I).setBuffer(buf)).setAttribute('POSITION', doc.createAccessor().setType('VEC3').setArray(g.P).setBuffer(buf)).setAttribute('NORMAL', doc.createAccessor().setType('VEC3').setArray(g.N).setBuffer(buf)));
  }
  scene.addChild(doc.createNode(name).setMesh(m));
}
await MeshoptEncoder.ready; await doc.transform(meshopt({ encoder: MeshoptEncoder, level: 'medium' }));
const io = new NodeIO().registerExtensions(ALL_EXTENSIONS).registerDependencies({ 'meshopt.encoder': MeshoptEncoder });
const glb = await io.writeBinary(doc); fs.writeFileSync(`${out}/surveyor.glb`, glb); console.log('surveyor', Math.round(tris), 'tris', (glb.length / 1024) | 0, 'KB');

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
