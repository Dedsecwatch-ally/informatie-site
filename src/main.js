import * as THREE from 'three';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import { gsap } from 'gsap';
import { ScrollTrigger } from 'gsap/ScrollTrigger';
import Lenis from 'lenis';

gsap.registerPlugin(ScrollTrigger);
const root = document.documentElement;
root.classList.add('js');

const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;
const small = matchMedia('(max-width: 760px)').matches;
const coarse = matchMedia('(pointer: coarse)').matches;
const lowTier = small || coarse || (navigator.hardwareConcurrency || 8) <= 4;

/* ---------- utilities ---------- */
const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
const lerp = (a, b, t) => a + (b - a) * t;
const smooth = (t) => t * t * (3 - 2 * t);
const ss = (e0, e1, x) => smooth(clamp((x - e0) / (e1 - e0), 0, 1));
function rng(seed) { return () => { seed |= 0; seed = (seed + 0x6D2B79F5) | 0; let t = Math.imul(seed ^ (seed >>> 15), 1 | seed); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }
function hash(x, y) { const s = Math.sin(x * 127.1 + y * 311.7) * 43758.5453; return s - Math.floor(s); }
function vnoise(x, y) {
  const xi = Math.floor(x), yi = Math.floor(y), xf = x - xi, yf = y - yi;
  const u = smooth(xf), v = smooth(yf);
  const a = hash(xi, yi), b = hash(xi + 1, yi), c = hash(xi, yi + 1), d = hash(xi + 1, yi + 1);
  return lerp(lerp(a, b, u), lerp(c, d, u), v) * 2 - 1;
}
function fbm(x, y, o = 5) { let s = 0, a = 0.5, f = 1; for (let i = 0; i < o; i++) { s += a * vnoise(x * f, y * f); f *= 2.03; a *= 0.5; } return s; }

/* ---------- DOM ---------- */
const $ = (s, r = document) => r.querySelector(s);
const $$ = (s, r = document) => [...r.querySelectorAll(s)];
const chapters = $$('.chapter');
const NAMES = ['Prologue', 'Chapter 01: Competence', 'Chapter 02: Consistency', 'Chapter 03: Transparency', 'Chapter 04: Benevolence', 'Epilogue'];
const SETS = chapters.map((c) => c.dataset.set);
const TONES = chapters.map((c) => c.dataset.tones.split(' '));
const canvas = $('#gl');
const fadeEl = $('.fade');
const loader = $('.loader');
const pins = $$('.pin');
const railBtns = $$('.rail button');
const announce = $('#announce');
const skipIntro = $('.skip-intro');
const progressBar = $('.progress i');

/* ---------- scroll model: chapter + fractional beat ---------- */
let layout = [];
function measure() {
  const y0 = window.scrollY;
  layout = chapters.map((c) => {
    const top = c.getBoundingClientRect().top + y0;
    const beats = $$(':scope > .beat', c).map((b) => b.getBoundingClientRect().top + y0);
    return { top, bottom: top + c.offsetHeight, beats };
  });
}
function readScroll(y) {
  const vh = innerHeight;
  const probe = y + vh * 0.5;
  let ch = 0;
  for (let i = 0; i < layout.length; i++) if (probe >= layout[i].top) ch = i;
  const T = layout[ch].beats;
  let b = 0;
  if (y >= T[T.length - 1]) b = T.length - 1;
  else for (let i = 0; i < T.length - 1; i++) if (y >= T[i] && y < T[i + 1]) { b = i + (y - T[i]) / (T[i + 1] - T[i]); break; }
  const total = document.documentElement.scrollHeight - vh;
  return { ch, b: clamp(b, 0, T.length - 1), g: total > 0 ? clamp(y / total, 0, 1) : 0 };
}
const state = { ch: 0, b: 0, g: 0, sel: { layers: -1, milestones: -1, layers3: -1 } };

/* ---------- smooth scroll ---------- */
let lenis = null;
if (!reduce) {
  lenis = new Lenis({ lerp: 0.1, smoothWheel: true, wheelMultiplier: 0.9 });
  lenis.on('scroll', ScrollTrigger.update);
  gsap.ticker.add((t) => lenis.raf(t * 1000));
  gsap.ticker.lagSmoothing(0);
}
function go(el, fast) {
  if (!el) return;
  if (lenis) lenis.scrollTo(el, { duration: fast ? 0.01 : 2.2, easing: (t) => 1 - Math.pow(1 - t, 3) });
  else el.scrollIntoView({ behavior: reduce ? 'auto' : 'smooth' });
}

/* ---------- text reveals ---------- */
$$('.beat').forEach((beat) => {
  ScrollTrigger.create({ trigger: beat, start: 'top 72%', end: 'bottom 28%', toggleClass: { targets: beat, className: 'in' } });
});
if (!reduce) {
  $$('.frame .im').forEach((im) => {
    gsap.fromTo(im, { scale: 1.12, yPercent: -2 }, { scale: 1, yPercent: 2, ease: 'none', scrollTrigger: { trigger: im.parentElement, start: 'top bottom', end: 'bottom top', scrub: true } });
  });
}

/* ---------- WebGL ---------- */
let renderer = null;
try {
  if (root.classList.contains('no-gl')) throw new Error('reading');
  renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
} catch (e) { renderer = null; }
const hasGL = !!renderer;
if (!hasGL) root.classList.add('no-gl');

let scene, camera, sun, hemi, sky, envTex;
const groups = {};
const T_SIZE = 260;
const WATER = 0.9;
let terrainMat, houseMat, roadMat, treeMat, waterMat, markerGroup, arcMeshes = [], markerPos = [];
let colMats = [], msMarkers = [];
let slabs = [];
let dprMax = Math.min(window.devicePixelRatio || 1, lowTier ? 1.5 : 1.75);
let dpr = dprMax;

const C = (h) => new THREE.Color(h);
const PAL = { plaster: C('#EDE8E0'), sand: C('#C9B8A0'), slate: C('#4A4F55'), estuary: C('#5D7480'), lichen: C('#6E7558'), verm: C('#D9472B'), bone: C('#F6F3EE'), graphite: C('#1C1D1F') };

function riverX(z) { return 14 * Math.sin(z * 0.02) + 7 * Math.sin(z * 0.047 + 1.3) - 8; }
function H(x, z) {
  let n = fbm(x * 0.011 + 3.1, z * 0.011 - 1.7, 5) * 0.5 + 0.5;
  let h = Math.pow(n, 1.7) * 34;
  h += ss(-10, -120, z) * Math.max(0, fbm(x * 0.02, z * 0.02 + 9, 4)) * 30;
  const d = Math.abs(x - riverX(z));
  h = h * (0.12 + 0.88 * ss(0, 26, d)) - 2.6 * Math.exp(-(d * d) / 40);
  const e = Math.max(Math.abs(x), Math.abs(z)) / (T_SIZE / 2);
  h *= 1 - ss(0.9, 1.0, e) * 0.6;
  return h;
}
function veg(x, z) { return ss(0.05, 0.4, fbm(x * 0.03 + 11, z * 0.03 - 4, 3)); }

function buildSky() {
  const mat = new THREE.ShaderMaterial({
    side: THREE.BackSide, depthWrite: false, fog: false,
    uniforms: { uFog: { value: C('#1a1f24') }, uSky: { value: C('#14181c') } },
    vertexShader: 'varying vec3 vW; void main(){ vec4 w = modelMatrix*vec4(position,1.); vW = w.xyz; gl_Position = projectionMatrix*viewMatrix*w; }',
    fragmentShader: 'uniform vec3 uFog; uniform vec3 uSky; varying vec3 vW; void main(){ vec3 d = normalize(vW - cameraPosition); vec3 c = mix(uFog, uSky, smoothstep(0.0, 0.55, d.y)); gl_FragColor = vec4(c,1.); \n#include <tonemapping_fragment>\n#include <colorspace_fragment>\n}',
  });
  const m = new THREE.Mesh(new THREE.SphereGeometry(1400, 32, 16), mat);
  m.frustumCulled = false;
  m.renderOrder = -1;
  return m;
}

function buildTerritory() {
  const g = new THREE.Group();
  const seg = lowTier ? 150 : 220;
  const geo = new THREE.PlaneGeometry(T_SIZE, T_SIZE, seg, seg);
  geo.rotateX(-Math.PI / 2);
  const pos = geo.attributes.position;
  const vegArr = new Float32Array(pos.count);
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i), z = pos.getZ(i);
    pos.setY(i, H(x, z));
    vegArr[i] = veg(x, z);
  }
  geo.setAttribute('aVeg', new THREE.BufferAttribute(vegArr, 1));
  geo.computeVertexNormals();
  terrainMat = new THREE.ShaderMaterial({
    uniforms: {
      uSunDir: { value: new THREE.Vector3(1, 0.4, 0.3) }, uSunColor: { value: new THREE.Color() }, uSky: { value: new THREE.Color() }, uGround: { value: new THREE.Color() },
      uAmb: { value: 0.5 }, uFog: { value: new THREE.Color() }, uFogDensity: { value: 0.003 }, uContour: { value: 0 }, uLayer: { value: new THREE.Vector4() },
      uPlaster: { value: PAL.plaster }, uSand: { value: PAL.sand }, uSlate: { value: PAL.slate }, uEstuary: { value: PAL.estuary }, uLichen: { value: PAL.lichen },
    },
    vertexShader: `attribute float aVeg; varying vec3 vW; varying vec3 vN; varying float vH; varying float vVeg;
      void main(){ vec4 w = modelMatrix*vec4(position,1.); vW = w.xyz; vN = normalize(mat3(modelMatrix)*normal); vH = position.y; vVeg = aVeg; gl_Position = projectionMatrix*viewMatrix*w; }`,
    fragmentShader: `uniform vec3 uSunDir, uSunColor, uSky, uGround, uFog, uPlaster, uSand, uSlate, uEstuary, uLichen; uniform float uAmb, uFogDensity, uContour; uniform vec4 uLayer;
      varying vec3 vW; varying vec3 vN; varying float vH; varying float vVeg;
      float iso(float v, float w){ float f = fwidth(v); return 1.0 - clamp(abs(fract(v - 0.5) - 0.5) / (f * w), 0.0, 1.0); }
      void main(){
        vec3 n = normalize(vN); float slope = 1.0 - n.y;
        vec3 base = mix(uPlaster, uSand, smoothstep(8.0, 30.0, vH) * 0.6);
        base = mix(base, uSand * 0.82, smoothstep(0.22, 0.6, slope) * 0.55);
        base = mix(base, mix(uPlaster, uLichen, 0.28), vVeg * 0.35);
        vec3 ramp = mix(uEstuary * 1.25, uSand * 1.05, smoothstep(0.0, 26.0, vH));
        ramp = mix(ramp, uSlate * 1.5, smoothstep(0.28, 0.65, slope));
        base = mix(base, ramp, uLayer.x * 0.75);
        float lum = dot(base, vec3(0.299, 0.587, 0.114));
        base = mix(base, vec3(lum) * 0.9, clamp(uLayer.y + uLayer.z, 0.0, 1.0) * 0.6);
        base = mix(base, uLichen * 1.25, vVeg * uLayer.w * 0.8);
        base = mix(base, vec3(lum) * 0.95, (1.0 - vVeg) * uLayer.w * 0.4);
        float diff = max(dot(n, normalize(uSunDir)), 0.0);
        vec3 amb = mix(uGround, uSky, n.y * 0.5 + 0.5) * uAmb;
        vec3 col = base * (amb + uSunColor * diff);
        float lines = max(iso(vH / 1.6, 1.1) * 0.5, iso(vH / 8.0, 1.6));
        float reveal = clamp((uContour * 1.35 - (vW.x + 130.0) / 260.0) / 0.35, 0.0, 1.0);
        col = mix(col, uSlate * 0.45, lines * reveal * (0.6 + uLayer.x * 0.25));
        float dist = length(vW - cameraPosition);
        float f = 1.0 - exp(-pow(dist * uFogDensity, 2.0));
        col = mix(col, uFog, f);
        gl_FragColor = vec4(col, 1.0);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
  });
  g.add(new THREE.Mesh(geo, terrainMat));

  // plinth skirt: the model sits on a base
  const skirt = [], half = T_SIZE / 2, steps = 120;
  const sides = [[(t) => [-half + t * T_SIZE, half]], [(t) => [half, half - t * T_SIZE]], [(t) => [half - t * T_SIZE, -half]], [(t) => [-half, -half + t * T_SIZE]]];
  for (const [fn] of sides) {
    for (let i = 0; i < steps; i++) {
      const [x1, z1] = fn(i / steps), [x2, z2] = fn((i + 1) / steps);
      const h1 = H(x1, z1), h2 = H(x2, z2), b = -9;
      skirt.push(x1, h1, z1, x1, b, z1, x2, h2, z2, x2, h2, z2, x1, b, z1, x2, b, z2);
    }
  }
  const sg = new THREE.BufferGeometry();
  sg.setAttribute('position', new THREE.Float32BufferAttribute(skirt, 3));
  sg.computeVertexNormals();
  g.add(new THREE.Mesh(sg, new THREE.MeshStandardMaterial({ color: C('#3b3f44'), roughness: 0.95, side: THREE.DoubleSide })));

  waterMat = new THREE.MeshStandardMaterial({ color: PAL.estuary.clone(), roughness: 0.25, metalness: 0.1, transparent: true, opacity: 0.9 });
  const water = new THREE.Mesh(new THREE.PlaneGeometry(T_SIZE - 0.4, T_SIZE - 0.4), waterMat);
  water.rotation.x = -Math.PI / 2; water.position.y = WATER;
  g.add(water);

  // settlements
  const R = rng(7);
  const centers = [];
  for (let tries = 0; tries < 4000 && centers.length < 8; tries++) {
    const z = (R() - 0.5) * T_SIZE * 0.8;
    const x = riverX(z) + (R() < 0.5 ? -1 : 1) * (14 + R() * 26);
    const h = H(x, z);
    const slope = Math.abs(H(x + 2, z) - H(x - 2, z)) + Math.abs(H(x, z + 2) - H(x, z - 2));
    if (h < 1.6 || h > 9 || slope > 2.2 || Math.abs(x) > 100) continue;
    if (centers.some((c) => Math.hypot(c.x - x, c.z - z) < 34)) continue;
    centers.push({ x, z, n: 22 + Math.floor(R() * 26) });
  }
  const houses = [];
  for (const c of centers) {
    const ang = R() * Math.PI;
    for (let i = 0; i < c.n; i++) {
      const r = Math.sqrt(R()) * 10, a = R() * Math.PI * 2;
      const x = c.x + Math.cos(a) * r, z = c.z + Math.sin(a) * r;
      const h = H(x, z);
      if (h < WATER + 0.5) continue;
      houses.push({ x, z, y: h, w: 1.1 + R() * 1.6, d: 1.1 + R() * 1.4, hh: 0.9 + R() * (2.8 - r * 0.18), rot: ang + (R() < 0.5 ? 0 : Math.PI / 2) });
    }
  }
  houseMat = new THREE.MeshStandardMaterial({ color: C('#F1ECE4'), roughness: 0.85, emissive: C('#E8774E'), emissiveIntensity: 0, transparent: true });
  const hm = new THREE.InstancedMesh(new THREE.BoxGeometry(1, 1, 1).translate(0, 0.5, 0), houseMat, houses.length);
  const m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), sc = new THREE.Vector3(), p = new THREE.Vector3(), up = new THREE.Vector3(0, 1, 0);
  houses.forEach((o, i) => { q.setFromAxisAngle(up, o.rot); sc.set(o.w, Math.max(0.6, o.hh), o.d); p.set(o.x, o.y - 0.2, o.z); m4.compose(p, q, sc); hm.setMatrixAt(i, m4); });
  g.add(hm);

  // roads between settlements
  roadMat = new THREE.MeshBasicMaterial({ color: C('#6b6f73') });
  const order = [...centers].sort((a, b) => a.z - b.z);
  const links = [];
  for (let i = 0; i < order.length - 1; i++) links.push([order[i], order[i + 1]]);
  if (order.length > 4) links.push([order[1], order[4]]);
  for (const [a, b] of links) {
    const pts = [];
    const mx = (a.x + b.x) / 2 + (R() - 0.5) * 18, mz = (a.z + b.z) / 2 + (R() - 0.5) * 10;
    for (let t = 0; t <= 1.0001; t += 1 / 60) {
      const x = (1 - t) * (1 - t) * a.x + 2 * (1 - t) * t * mx + t * t * b.x;
      const z = (1 - t) * (1 - t) * a.z + 2 * (1 - t) * t * mz + t * t * b.z;
      pts.push(new THREE.Vector3(x, Math.max(H(x, z), WATER + 0.3) + 0.25, z));
    }
    g.add(new THREE.Mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), 90, 0.32, 5), roadMat));
  }

  // vegetation
  const trees = [];
  const maxTrees = lowTier ? 1600 : 3600;
  for (let i = 0; i < 20000 && trees.length < maxTrees; i++) {
    const x = (R() - 0.5) * (T_SIZE - 8), z = (R() - 0.5) * (T_SIZE - 8);
    const h = H(x, z);
    if (h < 2 || h > 22 || veg(x, z) < 0.55) continue;
    if (centers.some((c) => Math.hypot(c.x - x, c.z - z) < 12)) continue;
    trees.push({ x, z, y: h, s: 0.7 + R() * 0.8 });
  }
  treeMat = new THREE.MeshStandardMaterial({ color: C('#7c8166'), roughness: 0.9, flatShading: true });
  const tm = new THREE.InstancedMesh(new THREE.ConeGeometry(0.75, 2.4, 5).translate(0, 1.1, 0), treeMat, trees.length);
  trees.forEach((o, i) => { q.identity(); sc.set(o.s, o.s * (0.9 + (i % 5) * 0.08), o.s); p.set(o.x, o.y - 0.15, o.z); m4.compose(p, q, sc); tm.setMatrixAt(i, m4); });
  g.add(tm);

  // epilogue: four pillar markers joined by arcs
  markerGroup = new THREE.Group();
  const spots = [[-58, 38], [46, 52], [52, -42], [-38, -58]];
  const vm = new THREE.MeshBasicMaterial({ color: PAL.verm, toneMapped: false, fog: false });
  spots.forEach(([x, z]) => {
    const y = Math.max(H(x, z), WATER);
    const s = new THREE.Mesh(new THREE.CylinderGeometry(0.32, 0.32, 18, 8).translate(0, 9, 0), vm);
    s.position.set(x, y, z);
    const ring = new THREE.Mesh(new THREE.RingGeometry(1.6, 2.1, 32), vm);
    ring.rotation.x = -Math.PI / 2; ring.position.set(x, y + 0.3, z);
    markerGroup.add(s, ring);
    markerPos.push(new THREE.Vector3(x, y + 19, z));
  });
  for (let i = 0; i < 4; i++) {
    const a = markerPos[i], b = markerPos[(i + 1) % 4];
    const mid = a.clone().add(b).multiplyScalar(0.5); mid.y += 14;
    const curve = new THREE.QuadraticBezierCurve3(a.clone().setY(a.y - 6), mid, b.clone().setY(b.y - 6));
    const mesh = new THREE.Mesh(new THREE.TubeGeometry(curve, 80, 0.2, 6), vm);
    mesh.geometry.setDrawRange(0, 0);
    arcMeshes.push(mesh); markerGroup.add(mesh);
  }
  markerGroup.visible = false;
  g.add(markerGroup);
  return g;
}

function stoneTexture() {
  const c = document.createElement('canvas'); c.width = c.height = 512;
  const x = c.getContext('2d');
  x.fillStyle = '#d8cebf'; x.fillRect(0, 0, 512, 512);
  const R = rng(3);
  for (let i = 0; i < 2600; i++) { x.fillStyle = `rgba(${90 + R() * 60},${80 + R() * 50},${60 + R() * 40},${R() * 0.06})`; x.fillRect(R() * 512, R() * 512, 2 + R() * 6, 2 + R() * 6); }
  x.strokeStyle = 'rgba(60,55,48,.35)'; x.lineWidth = 2;
  for (let i = 0; i <= 4; i++) { x.beginPath(); x.moveTo(0, i * 128); x.lineTo(512, i * 128); x.stroke(); x.beginPath(); x.moveTo(i * 128, 0); x.lineTo(i * 128, 512); x.stroke(); }
  const t = new THREE.CanvasTexture(c); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8;
  return t;
}

const BAY = 6, BAYS = 36, MS_BAYS = [6, 12, 18, 24, 30];
function buildColonnade() {
  const g = new THREE.Group();
  const stone = new THREE.MeshStandardMaterial({ color: C('#d9cdbb'), roughness: 0.82 });
  const dark = new THREE.MeshStandardMaterial({ color: C('#b8aa95'), roughness: 0.9 });
  colMats = [stone, dark];
  const tex = stoneTexture(); tex.repeat.set(4, 70);
  const floor = new THREE.Mesh(new THREE.PlaneGeometry(40, BAY * BAYS + 120), new THREE.MeshStandardMaterial({ map: tex, roughness: 0.9 }));
  floor.rotation.x = -Math.PI / 2; floor.position.set(0, 0, -BAY * BAYS / 2 + 20); floor.receiveShadow = true;
  g.add(floor);
  const ground = new THREE.Mesh(new THREE.PlaneGeometry(1200, 1200), new THREE.MeshStandardMaterial({ color: C('#cfc4b2'), roughness: 1 }));
  ground.rotation.x = -Math.PI / 2; ground.position.y = -0.02; ground.receiveShadow = true;
  g.add(ground);
  const n = BAYS * 2;
  const shaft = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.55, 0.62, 9, 20).translate(0, 5, 0), stone, n);
  const base = new THREE.InstancedMesh(new THREE.BoxGeometry(1.7, 0.5, 1.7).translate(0, 0.25, 0), dark, n);
  const cap = new THREE.InstancedMesh(new THREE.BoxGeometry(1.7, 0.45, 1.7).translate(0, 9.72, 0), dark, n);
  const beam = new THREE.InstancedMesh(new THREE.BoxGeometry(12.2, 0.9, 0.9).translate(0, 10.4, 0), stone, BAYS);
  const m4 = new THREE.Matrix4();
  let k = 0;
  for (let i = 0; i < BAYS; i++) {
    const z = -i * BAY;
    for (const x of [-5.4, 5.4]) { m4.makeTranslation(x, 0, z); shaft.setMatrixAt(k, m4); base.setMatrixAt(k, m4); cap.setMatrixAt(k, m4); k++; }
    m4.makeTranslation(0, 0, z); beam.setMatrixAt(i, m4);
  }
  const rail = new THREE.BoxGeometry(1.0, 1.0, BAY * BAYS + 1).translate(0, 11.3, -BAY * (BAYS - 1) / 2);
  const railL = new THREE.Mesh(rail, stone); railL.position.x = -5.4;
  const railR = new THREE.Mesh(rail, stone); railR.position.x = 5.4;
  [shaft, base, cap, beam, railL, railR].forEach((m) => { m.castShadow = true; m.receiveShadow = true; g.add(m); });
  const msMat = new THREE.MeshStandardMaterial({ color: C('#a8977d'), roughness: 0.6, emissive: PAL.verm, emissiveIntensity: 0.0 });
  MS_BAYS.forEach((bay) => {
    const mk = new THREE.Mesh(new THREE.PlaneGeometry(8.6, 0.28), msMat.clone());
    mk.rotation.x = -Math.PI / 2; mk.position.set(0, 0.02, -bay * BAY + BAY / 2);
    mk.receiveShadow = true; msMarkers.push(mk); g.add(mk);
  });
  return g;
}

function diagramTexture(kind) {
  const c = document.createElement('canvas'); c.width = 512; c.height = 680;
  const x = c.getContext('2d');
  x.clearRect(0, 0, 512, 680);
  x.strokeStyle = 'rgba(28,29,31,.95)'; x.fillStyle = 'rgba(28,29,31,.95)'; x.lineWidth = 3;
  x.font = '500 30px "IBM Plex Mono", monospace';
  x.fillText(['METHODS', 'SOURCES', 'DECISIONS', 'LIMITATIONS'][kind], 40, 70);
  x.lineWidth = 3.5;
  if (kind === 0) { for (let i = 0; i < 6; i++) { x.strokeRect(40, 120 + i * 80, 432, 52); x.beginPath(); x.moveTo(256, 172 + i * 80); x.lineTo(256, 200 + i * 80); x.stroke(); } }
  if (kind === 1) { const R = rng(11); for (let i = 0; i < 26; i++) { const px = 60 + R() * 392, py = 130 + R() * 480; x.beginPath(); x.arc(px, py, 6, 0, 7); x.fill(); x.beginPath(); x.moveTo(px, py); x.lineTo(256, 640); x.globalAlpha = .25; x.stroke(); x.globalAlpha = 1; } }
  if (kind === 2) { const node = (px, py) => { x.beginPath(); x.arc(px, py, 10, 0, 7); x.fill(); }; const tree = (px, py, d, w) => { node(px, py); if (d > 3) return; [-1, 1].forEach((s) => { const nx = px + s * w, ny = py + 130; x.beginPath(); x.moveTo(px, py); x.lineTo(nx, ny); x.stroke(); tree(nx, ny, d + 1, w / 2); }); }; tree(256, 130, 0, 160); }
  if (kind === 3) { x.setLineDash([10, 10]); for (let i = 0; i < 5; i++) { x.beginPath(); x.arc(256, 380, 50 + i * 42, 0, 7); x.stroke(); } x.setLineDash([]); x.font = '400 26px "IBM Plex Mono", monospace'; x.fillText('?', 248, 390); }
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8;
  return t;
}

function buildVolume() {
  const g = new THREE.Group();
  const floor = new THREE.Mesh(new THREE.PlaneGeometry(600, 600), new THREE.MeshStandardMaterial({ color: C('#e7e3dc'), roughness: 1 }));
  floor.rotation.x = -Math.PI / 2; floor.receiveShadow = true;
  g.add(floor);
  const plinth = new THREE.Mesh(new THREE.BoxGeometry(14, 0.4, 16), new THREE.MeshStandardMaterial({ color: C('#d6cfc3'), roughness: 0.9 }));
  plinth.position.y = 0.2; plinth.receiveShadow = true; plinth.castShadow = true;
  g.add(plinth);
  for (let i = 0; i < 4; i++) {
    const mat = new THREE.MeshPhysicalMaterial({ color: C('#b3a38a'), roughness: 0.9, metalness: 0, transmission: 0.001, thickness: 1.2, ior: 1.45, attenuationColor: C('#e9eef0'), attenuationDistance: 6 });
    const mesh = new THREE.Mesh(new THREE.BoxGeometry(6, 8, 1.25), mat);
    mesh.castShadow = true;
    const edges = new THREE.LineSegments(new THREE.EdgesGeometry(mesh.geometry), new THREE.LineBasicMaterial({ color: C('#4A4F55'), transparent: true, opacity: 0.0 }));
    const inner = new THREE.Mesh(new THREE.PlaneGeometry(4.6, 6.1), new THREE.MeshBasicMaterial({ map: diagramTexture(i), alphaTest: 0.3, side: THREE.DoubleSide, toneMapped: false }));
    const holder = new THREE.Group();
    holder.add(mesh, edges, inner);
    holder.position.set(0, 4.4, 0);
    slabs.push({ holder, mat, edges, inner, slide: 0 });
    g.add(holder);
  }
  return g;
}

/* ---------- keyframes ---------- */
function keys(list) {
  return list.map((k) => {
    const o = { b: k.b };
    for (const [n, v] of Object.entries(k)) {
      if (n === 'b') continue;
      o[n] = typeof v === 'string' ? C(v) : Array.isArray(v) ? new THREE.Vector3(...v) : v;
    }
    return o;
  });
}
const _out = {};
function sample(ks, b) {
  let i = 0;
  while (i < ks.length - 1 && b > ks[i + 1].b) i++;
  const a = ks[i], z = ks[Math.min(i + 1, ks.length - 1)];
  const t = a === z ? 0 : smooth(clamp((b - a.b) / (z.b - a.b), 0, 1));
  for (const n in a) {
    if (n === 'b') continue;
    const va = a[n], vz = z[n] ?? va;
    if (typeof va === 'number') _out[n] = lerp(va, vz, t);
    else { const cur = _out[n] && _out[n].constructor === va.constructor ? _out[n] : (_out[n] = va.clone()); cur.copy(va).lerp(vz, t); }
  }
  return _out;
}

const LIGHT = {
  0: keys([
    { b: 0, fog: '#191e23', sky: '#11151a', fogD: 0.0085, sun: [-1, 0.06, -0.3], sunC: '#7d8ea6', sunI: 1.0, skyC: '#3a4654', grC: '#15181b', amb: 1.4, exp: 0.95, contour: 0 },
    { b: 1, fog: '#283038', sky: '#1a2027', fogD: 0.0064, sun: [0.6, 0.06, -0.5], sunC: '#9aa6b8', sunI: 1.4, skyC: '#4a5664', grC: '#1d2024', amb: 1.5, exp: 0.95, contour: 0 },
    { b: 2, fog: '#7b7f82', sky: '#58626c', fogD: 0.0046, sun: [1, 0.1, -0.4], sunC: '#f2b58b', sunI: 3.0, skyC: '#8e98a4', grC: '#3b3532', amb: 1.5, exp: 0.95, contour: 0.1 },
    { b: 3, fog: '#d3ccc2', sky: '#aab4bd', fogD: 0.0034, sun: [1, 0.22, -0.2], sunC: '#ffd8b0', sunI: 4.0, skyC: '#d6dde2', grC: '#8a7e6e', amb: 1.7, exp: 0.95, contour: 1 },
  ]),
  1: keys([
    { b: 0, fog: '#e3ded5', sky: '#c4d0d8', fogD: 0.0028, sun: [0.9, 0.36, 0.35], sunC: '#fff1e0', sunI: 3.6, skyC: '#dfe6ea', grC: '#a89b86', amb: 1.45, exp: 0.9, contour: 0.6 },
    { b: 3, fog: '#e3ded5', sky: '#c4d0d8', fogD: 0.0026, sun: [0.9, 0.42, 0.3], sunC: '#fff1e0', sunI: 3.6, skyC: '#dfe6ea', grC: '#a89b86', amb: 1.45, exp: 0.9, contour: 0.7 },
    { b: 4, fog: '#eeebe5', sky: '#dde3e6', fogD: 0.0011, sun: [0.6, 0.9, 0.3], sunC: '#fff6ec', sunI: 3.4, skyC: '#eef1f2', grC: '#b3a794', amb: 1.8, exp: 0.92, contour: 1 },
  ]),
  5: keys([
    { b: 0, fog: '#e7c49a', sky: '#d7b99a', fogD: 0.0026, sun: [-1, 0.16, 0.25], sunC: '#ffb27a', sunI: 4.6, skyC: '#f0d0ae', grC: '#6b5a4a', amb: 1.6, exp: 0.95, contour: 0.4 },
    { b: 1, fog: '#c99a78', sky: '#8f8590', fogD: 0.0019, sun: [-1, 0.1, 0.2], sunC: '#ff9a62', sunI: 3.8, skyC: '#c7a994', grC: '#4c4038', amb: 1.4, exp: 0.95, contour: 0.4 },
    { b: 2, fog: '#5e5058', sky: '#2f3140', fogD: 0.0014, sun: [-1, 0.04, 0.1], sunC: '#ff7f50', sunI: 2.2, skyC: '#6e6878', grC: '#2a2524', amb: 1.1, exp: 0.95, contour: 0.3 },
    { b: 3, fog: '#2b2a31', sky: '#16181f', fogD: 0.0016, sun: [-1, 0.02, 0.1], sunC: '#c46a4a', sunI: 1.2, skyC: '#3d3f4b', grC: '#1d1b1c', amb: 0.9, exp: 0.95, contour: 0.2 },
  ]),
  2: keys([
    { b: 0, fog: '#e2e1da', sky: '#c9d3d8', fogD: 0.0075, sun: [1, 0.32, 0.25], sunC: '#ffe3c4', sunI: 4.2, skyC: '#dfe6ea', grC: '#b9ab95', amb: 1.5, exp: 0.9 },
    { b: 2, fog: '#ebe7df', sky: '#d4dde2', fogD: 0.0065, sun: [0.25, 1, 0.15], sunC: '#fff7ec', sunI: 4.6, skyC: '#e8edf0', grC: '#c1b4a0', amb: 1.6, exp: 0.9 },
    { b: 3, fog: '#ddd8cf', sky: '#cfd2d2', fogD: 0.013, sun: [-0.4, 0.7, -0.1], sunC: '#fbeedc', sunI: 3.2, skyC: '#e1e3e2', grC: '#b8ab98', amb: 1.9, exp: 0.9 },
    { b: 4, fog: '#e8d2b4', sky: '#d6c4b0', fogD: 0.0042, sun: [-1, 0.3, -0.25], sunC: '#ffc48a', sunI: 4.4, skyC: '#ecd9c2', grC: '#a8937a', amb: 1.4, exp: 0.9 },
  ]),
  3: keys([
    { b: 0, fog: '#ebe9e5', sky: '#e4e6e7', fogD: 0.006, sun: [0.5, 1, 0.6], sunC: '#fffaf3', sunI: 2.6, skyC: '#f4f5f5', grC: '#cfc8bc', amb: 2.2, exp: 0.95, glass: 0, explode: 0 },
    { b: 1, fog: '#ebe9e5', sky: '#e4e6e7', fogD: 0.006, sun: [0.5, 1, 0.6], sunC: '#fffaf3', sunI: 2.6, skyC: '#f4f5f5', grC: '#cfc8bc', amb: 2.2, exp: 0.95, glass: 1, explode: 1 },
    { b: 3, fog: '#ebe9e5', sky: '#e4e6e7', fogD: 0.006, sun: [0.5, 1, 0.6], sunC: '#fffaf3', sunI: 2.6, skyC: '#f4f5f5', grC: '#cfc8bc', amb: 2.2, exp: 0.95, glass: 1, explode: 1 },
  ]),
};
const CAM = {
  0: keys([
    { b: 0, pos: [0, 150, 215], tgt: [0, 0, 0], fov: 38 },
    { b: 1, pos: [12, 118, 172], tgt: [0, 0, -12], fov: 38 },
    { b: 2, pos: [-10, 92, 128], tgt: [0, 4, -22], fov: 38 },
    { b: 3, pos: [0, 108, 138], tgt: [0, 0, -10], fov: 38 },
  ]),
  1: keys([
    { b: 0, pos: [0, 84, 108], tgt: [0, 0, 0], fov: 38 },
    { b: 1, pos: [-22, 48, 72], tgt: [-2, 4, 0], fov: 38 },
    { b: 2, pos: [-30, 30, 52], tgt: [-6, 6, 4], fov: 40 },
    { b: 3, pos: [-34, 34, 56], tgt: [-4, 5, 0], fov: 40 },
    { b: 4, pos: [0, 175, 10], tgt: [0, 0, 0], fov: 34 },
  ]),
  5: keys([
    { b: 0, pos: [70, 58, 96], tgt: [0, 4, 0], fov: 38 },
    { b: 1, pos: [0, 150, 190], tgt: [0, 0, 0], fov: 38 },
    { b: 2, pos: [0, 240, 270], tgt: [0, -6, -10], fov: 36 },
    { b: 3, pos: [0, 250, 285], tgt: [0, -8, -10], fov: 36 },
  ]),
  2: keys([
    { b: 0, pos: [0, 3.2, 16], tgt: [0, 3.8, -40], fov: 46 },
    { b: 1, pos: [0, 3.0, -24], tgt: [0, 3.4, -80], fov: 46 },
    { b: 2, pos: [1.4, 3.0, -70], tgt: [0, 3.8, -130], fov: 46 },
    { b: 3, pos: [0, 3.0, -100], tgt: [0, 3.2, -150], fov: 46 },
    { b: 4, pos: [24, 7, -36], tgt: [0, 5.5, -150], fov: 40 },
  ]),
  3: keys([
    { b: 0, pos: [17, 8.5, 24], tgt: [-1.5, 4.4, 0], fov: 36 },
    { b: 1, pos: [20, 10, 10], tgt: [0, 4.4, 0], fov: 36 },
    { b: 2, pos: [22, 11, 16], tgt: [2.5, 4.4, 0], fov: 38 },
    { b: 3, pos: [16, 8, -14], tgt: [1, 4.4, -2], fov: 36 },
  ]),
};
const LAYER_CAM = [
  { pos: new THREE.Vector3(-20, 62, 70), tgt: new THREE.Vector3(0, 6, -40) },
  { pos: new THREE.Vector3(-26, 28, 40), tgt: new THREE.Vector3(-4, 3, 0) },
  { pos: new THREE.Vector3(10, 46, 64), tgt: new THREE.Vector3(0, 2, 0) },
  { pos: new THREE.Vector3(-40, 40, 40), tgt: new THREE.Vector3(10, 6, -10) },
];

/* ---------- set up the GL world ---------- */
const layerW = new THREE.Vector4();
const layerTarget = new THREE.Vector4();
const camPos = new THREE.Vector3(), camTgt = new THREE.Vector3();
const wantPos = new THREE.Vector3(), wantTgt = new THREE.Vector3();
let camFov = 38, snap = true, currentSet = null, fading = false;

function initGL() {
  renderer.setPixelRatio(dpr);
  renderer.setSize(innerWidth, innerHeight, false);
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  scene = new THREE.Scene();
  scene.fog = new THREE.FogExp2(0x000000, 0.003);
  camera = new THREE.PerspectiveCamera(38, innerWidth / innerHeight, 0.3, 3000);
  sun = new THREE.DirectionalLight(0xffffff, 3);
  sun.shadow.mapSize.set(lowTier ? 1024 : 2048, lowTier ? 1024 : 2048);
  sun.shadow.camera.left = -45; sun.shadow.camera.right = 45; sun.shadow.camera.top = 45; sun.shadow.camera.bottom = -45;
  sun.shadow.camera.near = 1; sun.shadow.camera.far = 260; sun.shadow.bias = -0.0004; sun.shadow.normalBias = 0.04;
  hemi = new THREE.HemisphereLight(0xffffff, 0x888888, 1);
  scene.add(sun, sun.target, hemi);
  sky = buildSky(); scene.add(sky);
  groups.territory = buildTerritory();
  groups.colonnade = buildColonnade();
  groups.volume = buildVolume();
  Object.values(groups).forEach((g) => { g.visible = false; scene.add(g); });
  const pm = new THREE.PMREMGenerator(renderer);
  envTex = pm.fromScene(new RoomEnvironment(), 0.04).texture;
  pm.dispose();
}

function applySet(name) {
  currentSet = name;
  for (const k in groups) groups[k].visible = k === name;
  sun.castShadow = name === 'colonnade' || name === 'volume';
  scene.environment = name === 'volume' ? envTex : null;
  scene.environmentIntensity = 0.6;
  canvas.style.opacity = name === 'none' ? '0' : '1';
  snap = true;
}
function fadeColor(name) { return { territory: state.ch === 0 ? '#14171a' : state.ch === 5 ? '#c99a78' : '#e6e2da', colonnade: '#e6e1d8', volume: '#ebe9e5', none: '#F6F3EE' }[name]; }
function requestSet(name) {
  if (fading || name === currentSet) return;
  fading = true;
  fadeEl.style.background = fadeColor(name);
  gsap.to(fadeEl, { opacity: 1, duration: reduce ? 0.15 : 0.45, ease: 'power2.in', onComplete() {
    applySet(name);
    gsap.to(fadeEl, { opacity: 0, duration: reduce ? 0.2 : 0.8, delay: 0.08, ease: 'power2.out', onComplete() { fading = false; } });
  } });
}

const PI = Math.PI;
function applyLight(L, ch) {
  sun.color.copy(L.sunC); sun.intensity = L.sunI;
  hemi.color.copy(L.skyC); hemi.groundColor.copy(L.grC); hemi.intensity = L.amb;
  scene.fog.color.copy(L.fog); scene.fog.density = L.fogD;
  sky.material.uniforms.uFog.value.copy(L.fog); sky.material.uniforms.uSky.value.copy(L.sky);
  renderer.toneMappingExposure = L.exp;
  if (currentSet === 'territory') {
    const u = terrainMat.uniforms;
    u.uSunDir.value.copy(L.sun).normalize();
    u.uSunColor.value.copy(L.sunC).multiplyScalar(L.sunI / PI);
    u.uSky.value.copy(L.skyC); u.uGround.value.copy(L.grC); u.uAmb.value = L.amb / PI;
    u.uFog.value.copy(L.fog); u.uFogDensity.value = L.fogD; u.uContour.value = L.contour;
  }
}

let last = performance.now(), frames = 0, acc = 0, settled = 0, renderCh = 0, renderB = 0;
const _v = new THREE.Vector3(), _p = new THREE.Vector3();
function frame() {
  const now = performance.now();
  const dt = Math.min(0.05, (now - last) / 1000); last = now;
  const s = readScroll(window.scrollY);
  updateChrome(s);
  if (!hasGL) return;
  const want = SETS[s.ch];
  if (want !== currentSet) requestSet(want);
  if (currentSet === 'none' || currentSet === null) return;
  if (SETS[s.ch] === currentSet) { renderCh = s.ch; renderB = s.b; }
  const ch = renderCh;
  const b = reduce ? Math.round(renderB) : renderB;
  const L = sample(LIGHT[ch], b);
  const glass = L.glass, explode = L.explode;
  applyLight(L, ch);
  const K = sample(CAM[ch], b);
  wantPos.copy(K.pos); wantTgt.copy(K.tgt); let fov = K.fov;

  // interactive overrides
  if (ch === 1) {
    const w = 1 - ss(0.5, 0.9, Math.abs(b - 3));
    const sel = state.sel.layers;
    layerTarget.set(0, 0, 0, 0);
    if (sel >= 0 && w > 0) { layerTarget.setComponent(sel, w); wantPos.lerp(LAYER_CAM[sel].pos, w); wantTgt.lerp(LAYER_CAM[sel].tgt, w); }
    if (w <= 0 && sel >= 0) clearSel('layers');
  } else layerTarget.set(0, 0, 0, 0);
  layerW.lerp(layerTarget, 1 - Math.exp(-dt * 4));
  if (currentSet === 'territory') {
    terrainMat.uniforms.uLayer.value.copy(layerW);
    houseMat.emissiveIntensity = layerW.y * 0.9;
    houseMat.opacity = 1 - layerW.w * 0.55 - layerW.x * 0.3;
    roadMat.color.set('#6b6f73').lerp(PAL.verm, layerW.z);
    treeMat.color.set('#7c8166').lerp(C('#5f7346'), layerW.w);
    waterMat.color.copy(PAL.estuary).lerp(C('#3f86a8'), layerW.x);
    const epi = ch === 5;
    markerGroup.visible = epi && b > 0.3;
    markerGroup.children.forEach((m) => { if (m.geometry.type === 'CylinderGeometry') m.scale.y = Math.max(0.001, ss(0.3, 1.1, b)); });
    const arc = epi ? ss(0.6, 1.6, b) : 0;
    arcMeshes.forEach((m, i) => { const t = clamp(arc * 4 - i, 0, 1); m.geometry.setDrawRange(0, Math.floor(m.geometry.index.count * t / 3) * 3); });
    pins.forEach((pin, i) => {
      const on = epi && b > 0.7 && b < 1.6;
      pin.classList.toggle('on', on);
      if (!on) return;
      _v.copy(markerPos[i]).project(camera);
      pin.style.transform = `translate(${(_v.x * 0.5 + 0.5) * innerWidth}px, ${(-_v.y * 0.5 + 0.5) * innerHeight - 8}px) translate(-50%,-100%)`;
    });
  } else pins.forEach((p) => p.classList.remove('on'));

  if (ch === 2) {
    const sel = state.sel.milestones;
    const w = 1 - ss(0.5, 0.9, Math.abs(b - 3));
    if (sel >= 0 && w > 0) { const z = -MS_BAYS[sel] * BAY + BAY / 2; _p.set(0, 3.0, z + 18); wantPos.lerp(_p, w); _p.set(0, 1.2, z - 6); wantTgt.lerp(_p, w); }
    if (w <= 0 && sel >= 0) clearSel('milestones');
    msMarkers.forEach((m, i) => { const on = i === sel ? 1 : 0; m.material.emissiveIntensity = lerp(m.material.emissiveIntensity, on * 1.4, 1 - Math.exp(-dt * 5)); m.material.color.set('#a8977d').lerp(PAL.verm, m.material.emissiveIntensity / 1.4); });
    _p.copy(camPos); _p.z -= 20; _p.y = 0;
    sun.target.position.copy(_p);
    sun.position.copy(_p).addScaledVector(L.sun.clone().normalize(), 120);
  }
  if (ch === 3) {
    const sel = state.sel.layers3;
    const w = 1 - ss(0.5, 0.9, Math.abs(b - 2));
    if (w <= 0 && sel >= 0) clearSel('layers3');
    slabs.forEach((sl, i) => {
      const lim = i === 3;
      const g = lim ? Math.min(glass, 0.85) : glass;
      sl.mat.transmission = Math.max(g, 0.001);
      sl.mat.roughness = lerp(0.9, lim ? 0.42 : 0.06, g);
      sl.mat.color.set('#b3a38a').lerp(C(lim ? '#eef0f0' : '#ffffff'), g);
      sl.edges.material.opacity = g * 0.85;
      sl.inner.visible = g > 0.15;
      const target = sel === i && w > 0 ? 1 : 0;
      sl.slide = lerp(sl.slide, target, 1 - Math.exp(-dt * 4));
      sl.holder.position.set(sl.slide * 6.5, 4.4, (i - 1.5) * lerp(1.27, 3.4, explode));
      if (b > 2.6) sl.holder.position.x += (i === 3 ? 1 : 0) * ss(2.6, 3, b) * 4;
    });
    sun.target.position.set(0, 0, 0); sun.position.copy(L.sun).normalize().multiplyScalar(60);
  }
  if (ch === 0 || ch === 1 || ch === 5) { sun.position.copy(L.sun).normalize().multiplyScalar(200); sun.target.position.set(0, 0, 0); }

  // gentle breathing on holds
  if (!reduce) { const d = wantPos.distanceTo(wantTgt) * 0.004; wantPos.x += Math.sin(now * 0.00031) * d; wantPos.y += Math.sin(now * 0.00023 + 1) * d * 0.6; }
  const aspect = innerWidth / innerHeight;
  if (aspect < 0.8) fov = Math.min(fov * 1.45, 72);
  if (snap || reduce) { camPos.copy(wantPos); camTgt.copy(wantTgt); camFov = fov; snap = false; }
  else { const k = 1 - Math.exp(-dt * 3.0); camPos.lerp(wantPos, k); camTgt.lerp(wantTgt, k); camFov = lerp(camFov, fov, k); }
  camera.position.copy(camPos); camera.lookAt(camTgt);
  if (Math.abs(camera.fov - camFov) > 0.01) { camera.fov = camFov; camera.updateProjectionMatrix(); }
  sky.position.copy(camera.position);
  renderer.render(scene, camera);

  // adaptive quality
  frames++; acc += dt;
  if (acc > 2) {
    const ms = (acc / frames) * 1000;
    if (ms > 26 && dpr > 1) { dpr = Math.max(1, dpr - 0.25); renderer.setPixelRatio(dpr); }
    frames = 0; acc = 0;
  }
  if (!settled) { settled = 1; finishLoading(); }
}

/* ---------- chrome ---------- */
let lastCh = -1, lastTone = '';
function updateChrome(s) {
  state.ch = s.ch; state.b = s.b;
  const tone = TONES[s.ch][Math.min(TONES[s.ch].length - 1, Math.round(s.b))] || 'light';
  if (tone !== lastTone) { root.dataset.scene = tone; lastTone = tone; }
  if (s.ch !== lastCh) {
    railBtns.forEach((b, i) => b.setAttribute('aria-current', i === s.ch ? 'true' : 'false'));
    if (lastCh !== -1) announce.textContent = NAMES[s.ch];
    lastCh = s.ch;
  }
  skipIntro.hidden = !(s.ch === 0 && s.b < 2.8);
  let hold = false;
  $$('.explore-beat').forEach((el) => {
    const r = el.getBoundingClientRect();
    if (r.top < innerHeight * 0.3 && r.bottom > innerHeight * 0.7) hold = true;
    if (r.bottom < innerHeight * 0.25 || r.top > innerHeight * 0.75) clearSel(el.dataset.explore);
  });
  document.body.classList.toggle('hold', hold);
  if (progressBar) progressBar.style.transform = `scaleX(${s.g})`;
}

/* ---------- interactions ---------- */
function setSel(group, i) {
  state.sel[group] = i;
  $$(`[data-group="${group}"]`).forEach((b) => b.setAttribute('aria-pressed', String(+b.dataset.index === i)));
  const panel = $(`[data-panel="${group}"]`);
  if (!panel) return;
  $$('.pi', panel).forEach((p, k) => { p.hidden = k !== i; });
  panel.classList.toggle('idle', i < 0);
}
function clearSel(group) { if (state.sel[group] !== -1) setSel(group, -1); }
$$('[data-group]').forEach((b) => b.addEventListener('click', () => {
  const g = b.dataset.group, i = +b.dataset.index;
  setSel(g, state.sel[g] === i ? -1 : i);
  if (!hasGL) return;
}));
$$('.panel').forEach((p) => {
  const g = p.dataset.panel;
  $$('.close, .back', p).forEach((btn) => btn.addEventListener('click', () => {
    const opener = $(`[data-group="${g}"][aria-pressed="true"]`);
    setSel(g, -1); if (opener) opener.focus();
  }));
});
document.addEventListener('keydown', (e) => {
  if (e.key === 'Escape') {
    if (menu.classList.contains('open')) { closeMenu(); return; }
    Object.keys(state.sel).forEach(clearSel);
    return;
  }
  if (e.target.closest('input,textarea') || menu.classList.contains('open')) return;
  const n = parseInt(e.key, 10);
  if (!(n >= 1 && n <= 5)) return;
  const active = $$('.explore-beat').find((el) => { const r = el.getBoundingClientRect(); return r.top < innerHeight * 0.5 && r.bottom > innerHeight * 0.5; });
  if (!active) return;
  const g = active.dataset.explore;
  const btn = $(`[data-group="${g}"][data-index="${n - 1}"]`);
  if (btn) { btn.click(); btn.focus({ preventScroll: true }); }
});

// perspectives tabs
const tabs = $$('.tab');
function selectTab(i, focus) {
  tabs.forEach((t, k) => { const on = k === i; t.setAttribute('aria-selected', String(on)); t.tabIndex = on ? 0 : -1; $('#' + t.getAttribute('aria-controls')).hidden = !on; });
  if (focus) tabs[i].focus();
}
tabs.forEach((t, i) => {
  t.addEventListener('click', () => selectTab(i));
  t.addEventListener('keydown', (e) => {
    if (e.key === 'ArrowRight') { e.preventDefault(); selectTab((i + 1) % tabs.length, true); }
    if (e.key === 'ArrowLeft') { e.preventDefault(); selectTab((i - 1 + tabs.length) % tabs.length, true); }
  });
});

// navigation
const menu = $('#menu');
const menuOpen = $('.menu-open');
function openMenu() { menu.classList.add('open'); menu.setAttribute('aria-hidden', 'false'); if (lenis) lenis.stop(); $('.x', menu).focus(); }
function closeMenu() { menu.classList.remove('open'); menu.setAttribute('aria-hidden', 'true'); if (lenis) lenis.start(); menuOpen.focus(); }
menuOpen.addEventListener('click', openMenu);
$('.x', menu).addEventListener('click', closeMenu);
menu.addEventListener('keydown', (e) => {
  if (e.key !== 'Tab') return;
  const f = $$('button, a', menu); const first = f[0], lastF = f[f.length - 1];
  if (e.shiftKey && document.activeElement === first) { e.preventDefault(); lastF.focus(); }
  else if (!e.shiftKey && document.activeElement === lastF) { e.preventDefault(); first.focus(); }
});
$$('[data-go]').forEach((b) => b.addEventListener('click', () => {
  const wasMenu = menu.classList.contains('open');
  if (wasMenu) closeMenu();
  go(chapters[+b.dataset.go]);
}));
$$('a[href^="#"]').forEach((a) => a.addEventListener('click', (e) => {
  const t = document.getElementById(a.getAttribute('href').slice(1));
  if (!t || a.classList.contains('skip-link')) return;
  e.preventDefault();
  if (menu.classList.contains('open')) closeMenu();
  go(t);
}));
skipIntro.addEventListener('click', () => go(chapters[1]));
$('[data-act="skip"]').addEventListener('click', () => { closeMenu(); go($('#end')); });
const readBtn = $('[data-act="read"]');
readBtn.addEventListener('click', () => {
  const on = !root.classList.contains('no-gl');
  root.classList.toggle('no-gl', on || !hasGL);
  readBtn.setAttribute('aria-pressed', String(on));
  readBtn.textContent = on ? 'Turn the 3D film back on' : 'Reading mode (no 3D)';
  readingMode = on;
});
let readingMode = false;

/* ---------- loading ---------- */
function finishLoading() {
  loader.style.setProperty('--p', 1);
  const fonts = document.fonts ? Promise.race([document.fonts.ready, new Promise((r) => setTimeout(r, 1500))]) : Promise.resolve();
  fonts.then(() => setTimeout(() => { loader.classList.add('done'); ScrollTrigger.refresh(); measure(); }, 250));
}

function resize() {
  measure();
  if (!hasGL) return;
  renderer.setSize(innerWidth, innerHeight, false);
  camera.aspect = innerWidth / innerHeight; camera.updateProjectionMatrix();
}

/* ---------- boot ---------- */
measure();
loader.style.setProperty('--p', 0.3);
if (hasGL) {
  try { initGL(); } catch (e) { console.error(e); root.classList.add('no-gl'); }
}
loader.style.setProperty('--p', 0.7);
if (!hasGL || root.classList.contains('no-gl')) finishLoading();
gsap.ticker.add(() => { if (!readingMode) frame(); else updateChrome(readScroll(window.scrollY)); });
window.addEventListener('resize', () => { clearTimeout(resize.t); resize.t = setTimeout(resize, 120); });
window.addEventListener('load', () => { measure(); ScrollTrigger.refresh(); });
document.addEventListener('visibilitychange', () => { if (document.hidden) gsap.ticker.sleep(); else gsap.ticker.wake(); });
