// Artwork for "What we do": the cutaway block (cutaway.glb). Procedural, meshopt-compressed.
import fs from 'node:fs'; import path from 'node:path';
import { Document, NodeIO } from '@gltf-transform/core'; import { ALL_EXTENSIONS } from '@gltf-transform/extensions'; import { meshopt } from '@gltf-transform/functions'; import { MeshoptEncoder } from 'meshoptimizer';

const out = path.resolve(import.meta.dirname, '../public/models'), HALF = 1.2;
const hash = (x, y) => { const s = Math.sin(x * 127.1 + y * 311.7) * 43758.5453; return s - Math.floor(s); };
const vn = (x, y) => { const i = Math.floor(x), j = Math.floor(y), f = x - i, g = y - j, u = f * f * (3 - 2 * f), v = g * g * (3 - 2 * g), l = (a, b, t) => a + (b - a) * t; return l(l(hash(i, j), hash(i + 1, j), u), l(hash(i, j + 1), hash(i + 1, j + 1), u), v); };
const fbm = (x, y, o) => { let s = 0, a = 0.5; for (let i = 0; i < o; i++) { s += a * vn(x, y); x = x * 2.03 + 7; y = y * 2.03 - 3; a *= 0.5; } return s; };
const ss = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
export const WATER = 0.372, river = (z) => 0.30 * Math.sin(z * 1.9 + 0.5) - 0.10;
const top = (x, z) => { const d = Math.abs(x - river(z)); let h = 0.40 + Math.pow(fbm(x * 1.15 + 4.2, z * 1.15 + 1.7, 5), 2.1) * 1.75 * ss(0.10, 0.75, d); h += (fbm(x * 5, z * 5, 3) - 0.5) * 0.035 * ss(0.1, 0.4, d); return h - 0.13 * Math.exp(-(d * d) / 0.012); };
// folded strata: the same gentle waves run through every interface
const Y = [0.25, -0.02, -0.29, -0.56, -0.83]; const face = (k) => (x, z) => Y[k] + (k === 4 ? 0 : 0.050 * Math.sin(x * 1.9 + k * 0.7 + z * 0.6) + 0.034 * Math.sin(z * 2.7 - k * 0.5 + x));
function slab(hi, lo, n, inset = 0, walls = false) {
  const P = [], N = [], I = [], H = HALF - inset, at = (i) => -H + (2 * H * i) / n, e = 0.004;
  const grid = (f, s) => { const b = P.length / 3; for (let j = 0; j <= n; j++) for (let i = 0; i <= n; i++) { const x = at(i), z = at(j), dx = (f(x + e, z) - f(x - e, z)) / (2 * e), dz = (f(x, z + e) - f(x, z - e)) / (2 * e), l = Math.hypot(dx, 1, dz); P.push(x, f(x, z), z); N.push((-dx / l) * s, s / l, (-dz / l) * s); } for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) { const a = b + j * (n + 1) + i, c = a + n + 1; s > 0 ? I.push(a, c, a + 1, a + 1, c, c + 1) : I.push(a, a + 1, c, a + 1, c + 1, c); } };
  if (!walls) { grid(hi, 1); grid(lo, -1); }
  for (const [fx, nx, nz] of [[(t) => [t, H], 0, 1], [(t) => [-t, -H], 0, -1], [(t) => [H, -t], 1, 0], [(t) => [-H, t], -1, 0]]) { const b = P.length / 3, m = n; for (let i = 0; i <= m; i++) { const [x, z] = fx(at(i)), a = hi(x, z), c = lo(x, z); P.push(x, a, z, x, c, z); N.push(nx, 0, nz, nx, 0, nz); } for (let i = 0; i < m; i++) { const a = b + i * 2; I.push(a, a + 1, a + 2, a + 2, a + 1, a + 3); } }
  return { P: new Float32Array(P), N: new Float32Array(N), I: new Uint32Array(I) };
}
function bx(list) { const P = [], N = [], I = []; for (const [x, y, z, w, h, d, r = 0] of list) { const c = Math.cos(r), s = Math.sin(r); for (const [n, u, v] of [[[1, 0, 0], [0, 0, -1], [0, 1, 0]], [[-1, 0, 0], [0, 0, 1], [0, 1, 0]], [[0, 1, 0], [1, 0, 0], [0, 0, -1]], [[0, 0, 1], [1, 0, 0], [0, 1, 0]], [[0, 0, -1], [-1, 0, 0], [0, 1, 0]]]) { const b = P.length / 3; for (const [a, e] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) { const p = [0, 1, 2].map((k) => (n[k] + u[k] * a + v[k] * e) * [w, h, d][k] * 0.5); P.push(x + p[0] * c - p[2] * s, y + p[1] + h / 2, z + p[0] * s + p[2] * c); N.push(n[0] * c - n[2] * s, n[1], n[0] * s + n[2] * c); } I.push(b, b + 1, b + 2, b, b + 2, b + 3); } } return { P: new Float32Array(P), N: new Float32Array(N), I: new Uint32Array(I) }; }
async function write(file, parts) {
  const doc = new Document(), buf = doc.createBuffer(), scene = doc.createScene(); let tris = 0;
  for (const [name, g] of Object.entries(parts)) { tris += g.I.length / 3; const mat = doc.createMaterial(name); scene.addChild(doc.createNode(name).setMesh(doc.createMesh(name).addPrimitive(doc.createPrimitive().setMaterial(mat).setIndices(doc.createAccessor().setType('SCALAR').setArray(g.I).setBuffer(buf)).setAttribute('POSITION', doc.createAccessor().setType('VEC3').setArray(g.P).setBuffer(buf)).setAttribute('NORMAL', doc.createAccessor().setType('VEC3').setArray(g.N).setBuffer(buf))))); }
  await doc.transform(meshopt({ encoder: MeshoptEncoder, level: 'high' })); const glb = await new NodeIO().registerExtensions(ALL_EXTENSIONS).registerDependencies({ 'meshopt.encoder': MeshoptEncoder }).writeBinary(doc); fs.writeFileSync(`${out}/${file}`, glb); console.log(file, Math.round(tris), 'tris', (glb.length / 1024) | 0, 'KB');
}
await MeshoptEncoder.ready;
const line = 0.011, cut = { surface: slab(top, (x, z) => face(0)(x, z) + line, 120), water: slab(() => WATER, () => 0.25, 8, 0.0015) };
for (let k = 0; k < 4; k++) { cut[`layer${k + 1}`] = slab((x, z) => face(k)(x, z), (x, z) => face(k + 1)(x, z) + (k < 3 ? line : 0), 40); cut[`line${k + 1}`] = slab((x, z) => face(k)(x, z) + line + 0.001, (x, z) => face(k)(x, z) - 0.001, 40, -0.001, true); }
const homes = []; let s = 5; const rnd = () => { s = (s * 16807) % 2147483647; return s / 2147483647; };
for (let t = 0; t < 900 && homes.length < 30; t++) { const z = (rnd() - 0.5) * 1.9, x = river(z) + (rnd() < 0.65 ? 1 : -1) * (0.17 + rnd() * 0.34); if (Math.abs(x) > 1.08) continue; const y = top(x, z), sl = Math.abs(top(x + 0.04, z) - top(x - 0.04, z)) + Math.abs(top(x, z + 0.04) - top(x, z - 0.04)); if (y < WATER + 0.02 || sl > 0.075 || homes.some((h) => Math.hypot(h[0] - x, h[2] - z) < 0.085)) continue; homes.push([x, y - 0.012, z, 0.042 + rnd() * 0.022, 0.04 + rnd() * rnd() * 0.15, 0.042 + rnd() * 0.022, 0.3]); }
cut.homes = bx(homes); await write('cutaway.glb', cut);
