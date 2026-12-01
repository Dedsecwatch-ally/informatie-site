import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/examples/jsm/libs/meshopt_decoder.module.js';
import { noise3 } from './stage.js';

// tools/figure.mjs builds the model. Positions are unpacked once, limbs are mirrored for the right side and weighted to their two joints.
const ELBOW = -0.27, KNEE = -0.38, V3 = THREE.Vector3;
const cache = {};
function unpack(node) {
  node.updateMatrixWorld(true); const out = [];
  node.traverse((m) => { if (!m.isMesh) return; const g = new THREE.BufferGeometry(), p = m.geometry.attributes.position, q = m.geometry.attributes.normal, c = m.geometry.attributes.color, P = new Float32Array(p.count * 3), N = new Int8Array(p.count * 3), C = new Uint8Array(p.count * 3), v = new V3(), nm = new THREE.Matrix3().getNormalMatrix(m.matrixWorld);
    for (let i = 0; i < p.count; i++) { v.fromBufferAttribute(p, i).applyMatrix4(m.matrixWorld).toArray(P, i * 3); v.fromBufferAttribute(q, i).applyMatrix3(nm).normalize(); N[i * 3] = v.x * 127; N[i * 3 + 1] = v.y * 127; N[i * 3 + 2] = v.z * 127; for (let k = 0; k < 3; k++) C[i * 3 + k] = c.getComponent(i, k) * 255; }
    g.setAttribute('position', new THREE.BufferAttribute(P, 3)); g.setAttribute('normal', new THREE.BufferAttribute(N, 3, true)); g.setAttribute('color', new THREE.BufferAttribute(C, 3, true)); g.setIndex(m.geometry.index); out.push({ g, mat: m.material.name, src: m.material }); });
  return out;
}
function limb(parts, at, soft) { for (const { g } of parts) { const p = g.attributes.position, I = new Uint8Array(p.count * 4), W = new Uint8Array(p.count * 4); for (let i = 0; i < p.count; i++) { const t = Math.min(1, Math.max(0, (at + soft - p.getY(i)) / (2 * soft))), w = Math.round(t * t * (3 - 2 * t) * 255); I[i * 4 + 1] = 1; W[i * 4] = 255 - w; W[i * 4 + 1] = w; } g.setAttribute('skinIndex', new THREE.BufferAttribute(I, 4)); g.setAttribute('skinWeight', new THREE.BufferAttribute(W, 4, true)); } return parts; }
const mirror = (parts) => parts.map(({ g, mat, src }) => { const m = g.clone(), p = m.attributes.position.array, n = m.attributes.normal.array, i = m.index.array; for (let k = 0; k < p.length; k += 3) { p[k] *= -1; n[k] *= -1; } for (let k = 0; k < i.length; k += 3) { const t = i[k + 1]; i[k + 1] = i[k + 2]; i[k + 2] = t; } return { g: m, mat, src }; });
// The model and this code change together, and browsers keep models for a day: raise REV whenever figure.mjs changes the file.
export const REV = 2;
const load = (file) => (cache[file] ||= new GLTFLoader().setMeshoptDecoder(MeshoptDecoder).loadAsync(`./models/${file}.glb?v=${REV}`).then((f) => { const o = {}; f.scene.children.slice().forEach((c) => { o[c.name] = unpack(c); }); const armL = limb(o.arm, ELBOW, 0.085), legL = limb(o.leg, KNEE, 0.1); return { torso: o.torso, head: o.head, armL, legL, armR: mirror(armL), legR: mirror(legL) }; }));

// Woven cloth: fine creases and a weave in the surface normal, from the lattice every scene already shares.
const CLOTH = { suit: [0.0055, 1], glove: [0.004, 1], strap: [0.004, 1.6] };
function material(name, src, env) {
  if (name === 'lite') return new THREE.MeshStandardMaterial({ name, roughness: 0.8, vertexColors: true, envMap: env, envMapIntensity: 0.5 });
  const m = new THREE.MeshPhysicalMaterial({ name, color: src.color, roughness: src.roughness, metalness: src.metalness, vertexColors: name !== 'visor', envMap: env, envMapIntensity: { visor: 0.22, metal: 1, hard: 0.6, dark: 0.6 }[name] ?? 0.5 });
  if (name === 'visor') { m.clearcoat = 0.6; m.clearcoatRoughness = 0.02; } if (name === 'hard') { m.clearcoat = 0.25; m.clearcoatRoughness = 0.35; }
  if (name === 'accent') { m.emissive.set('#D9472B'); m.emissiveIntensity = 0.12; }
  const c = CLOTH[name]; if (!c) return m;
  m.onBeforeCompile = (s) => {
    s.uniforms.uN3 = { value: noise3() }; s.uniforms.uCloth = { value: new THREE.Vector2(c[0], c[1]) };
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vRest;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvRest=position;');
    s.fragmentShader = s.fragmentShader.replace('#include <common>', `#include <common>
      precision highp sampler3D; varying vec3 vRest; uniform sampler3D uN3; uniform vec2 uCloth;
      float cn(vec3 x){ vec3 i=floor(x),f=x-i; f=f*f*(3.-2.*f); return texture(uN3,(i+f+.5)/32.).r; }
      float cloth(vec3 p){ float a=cn(p*vec3(30.,44.,30.)), b=cn(p*vec3(74.,96.,74.)+a*1.6); float weave=cn(p*420.*uCloth.y); return (abs(a*2.-1.)*.9+b*.35)*uCloth.x*.55+weave*.0005; }`)
      .replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>
      { vec3 dpx=dFdx(-vViewPosition), dpy=dFdy(-vViewPosition); float h0=cloth(vRest); float hx=cloth(vRest+dFdx(vRest))-h0, hy=cloth(vRest+dFdy(vRest))-h0; vec3 r1=cross(dpy,normal), r2=cross(normal,dpx); float det=dot(dpx,r1); vec3 grad=sign(det)*(hx*r1+hy*r2); float far=1.-smoothstep(.004,.012,length(dFdx(vRest))); normal=normalize(abs(det)*normal-grad*far*faceDirection); }`);
  };
  m.customProgramCacheKey = () => 'cloth'; return m;
}
// the star on the visor
let flare; function star() {
  if (!flare) { const n = 256, c = document.createElement('canvas'); c.width = c.height = n; const x = c.getContext('2d'), d = x.createImageData(n, n); for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) { const u = (i + 0.5) / n * 2 - 1, v = (j + 0.5) / n * 2 - 1, r = Math.hypot(u, v), ray = (a, l, w) => { const p = u * Math.cos(a) + v * Math.sin(a), q = -u * Math.sin(a) + v * Math.cos(a), k = Math.max(0, 1 - Math.abs(p) / l); return k * k * Math.exp(-((q / w) ** 2)); }; const s = Math.exp(-((r / 0.035) ** 2)) * 1.3 + Math.exp(-r * 13) * 0.35 + ray(0, 1, 0.009) * 0.55 + ray(Math.PI / 2, 0.82, 0.009) * 0.5 + ray(0.72, 0.5, 0.008) * 0.28 + ray(-0.85, 0.42, 0.008) * 0.22, o = (j * n + i) * 4; d.data[o] = d.data[o + 1] = d.data[o + 2] = 255; d.data[o + 3] = Math.min(255, s * 255 * Math.max(0, 1 - r * r)); } x.putImageData(d, 0, 0); flare = new THREE.CanvasTexture(c); }
  const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: flare, color: new THREE.Color(1.7, 1.8, 2), transparent: true, depthWrite: false, depthTest: false, fog: false, blending: THREE.AdditiveBlending, opacity: 0 })); s.scale.setScalar(0.62); s.position.set(-0.104, 0.228, 0.205); s.renderOrder = 4; s.visible = false; return s;
}

const POSES = {
  float: { torso: [0.08, 0, 0], head: [-0.1, 0.12, 0.04], upperL: [-0.5, 0, 0.6], upperR: [-0.75, 0, -0.5], foreL: [-0.75, 0, 0], foreR: [-1.15, 0, 0], thighL: [-0.45, 0, 0.12], thighR: [-0.05, 0, -0.1], shinL: [0.8, 0, 0], shinR: [0.45, 0, 0] },
  gather: { torso: [0.05, 0, 0], head: [-0.08, 0.06, 0.02], upperL: [-0.3, 0, 0.1], upperR: [-0.5, 0, -0.14], foreL: [-0.6, 0, 0], foreR: [-1.25, 0.2, 0], thighL: [-0.4, 0, 0.06], thighR: [-0.05, 0, -0.06], shinL: [0.75, 0, 0], shinR: [0.4, 0, 0] },
  stand: { torso: [0, 0, 0], head: [-0.06, 0, 0], upperL: [0.02, 0, 0.2], upperR: [-0.45, 0, -0.16], foreL: [-0.22, 0, 0], foreR: [-1.2, 0.3, 0], thighL: [0, 0, 0.07], thighR: [0, 0, -0.07], shinL: [0.03, 0, 0], shinR: [0.03, 0, 0] },
  look: { torso: [-0.06, 0, 0], head: [-0.5, 0, 0], upperL: [0.05, 0, 0.22], upperR: [-0.1, 0, -0.2], foreL: [-0.2, 0, 0], foreR: [-0.3, 0, 0], thighL: [0, 0, 0.09], thighR: [0, 0, -0.09], shinL: [0.02, 0, 0], shinR: [0.02, 0, 0] },
  push: { torso: [0.1, 0, 0], head: [-0.16, 0, 0], upperL: [-1.95, 0, 0.42], upperR: [-1.95, 0, -0.42], foreL: [-0.75, 0, 0], foreR: [-0.75, 0, 0], thighL: [-0.35, 0, 0.12], thighR: [0.25, 0, -0.1], shinL: [0.9, 0, 0], shinR: [0.7, 0, 0] },
  burst: { torso: [0.22, 0, 0], head: [-0.22, 0, 0], upperL: [-0.75, 0, 1.2], upperR: [-0.75, 0, -1.2], foreL: [-0.35, 0, 0], foreR: [-0.35, 0, 0], thighL: [-0.6, 0, 0.16], thighR: [0.3, 0, -0.12], shinL: [0.95, 0, 0], shinR: [0.5, 0, 0] },
  tumble: { torso: [0.35, 0, 0], head: [0.2, 0, 0], upperL: [-1.2, 0, 1.0], upperR: [0.5, 0, -1.2], foreL: [-0.6, 0, 0], foreR: [-0.9, 0, 0], thighL: [-1.0, 0, 0.25], thighR: [0.3, 0, -0.2], shinL: [1.3, 0, 0], shinR: [0.7, 0, 0] },
};
// Original INFORMATIE astronaut: a rigid torso and helmet, cloth limbs on joints.
export class Surveyor {
  constructor(env, { lite = false } = {}) { this.env = env; this.lite = lite; this.root = new THREE.Group(); this.pivot = new THREE.Group(); this.root.add(this.pivot); this.j = {}; this.ready = false; this.pose = 'float'; this.glint = 0; }
  async load() {
    const P = await load(this.lite ? 'surveyor-lite' : 'surveyor'), mats = {}, mat = (p) => (mats[p.mat] ||= material(p.mat, p.src, this.env)), joint = (name, parent, x, y, z) => { const g = new THREE.Group(); g.position.set(x, y, z); parent.add(g); this.j[name] = g; return g; };
    const add = (o, parent) => { o.castShadow = o.receiveShadow = true; o.frustumCulled = false; parent.add(o); return o; }, rigid = (parts, g) => parts.forEach((p) => add(new THREE.Mesh(p.g, mat(p)), g));
    const bend = (parts, a, b, y) => { const sk = new THREE.Skeleton([a, b], [new THREE.Matrix4(), new THREE.Matrix4().makeTranslation(0, -y, 0)]); parts.forEach((p) => { const m = add(new THREE.SkinnedMesh(p.g, mat(p)), a); m.bind(sk, new THREE.Matrix4()); }); };
    const body = this.body = new THREE.Group(); this.pivot.add(body); body.position.y = -0.2;
    const t = joint('torso', body, 0, 0, 0), head = joint('head', t, 0, 0.66, 0); rigid(P.torso, t); rigid(P.head, head); this.star = star(); head.add(this.star);
    for (const [s, k] of [[1, 'L'], [-1, 'R']]) { const u = joint('upper' + k, t, 0.295 * s, 0.5, 0), f = joint('fore' + k, u, 0, ELBOW, 0), th = joint('thigh' + k, body, 0.115 * s, -0.08, 0), sh = joint('shin' + k, th, 0, KNEE, 0); bend(P['arm' + k], u, f, ELBOW); bend(P['leg' + k], th, sh, KNEE); }
    const box = (n, x0, y0, z0, x1, y1, z1) => ({ geometry: { boundingBox: new THREE.Box3(new V3(x0, y0, z0), new V3(x1, y1, z1)) }, matrixWorld: this.j[n].matrixWorld });
    this.bounds = [box('torso', -0.33, -0.16, -0.37, 0.33, 0.66, 0.25), box('head', -0.23, -0.04, -0.24, 0.23, 0.44, 0.23)]; for (const k of 'LR') this.bounds.push(box('upper' + k, -0.12, -0.3, -0.12, 0.12, 0.12, 0.12), box('fore' + k, -0.1, -0.46, -0.1, 0.1, 0.05, 0.12), box('thigh' + k, -0.14, -0.42, -0.14, 0.14, 0.1, 0.15), box('shin' + k, -0.11, -0.49, -0.14, 0.11, 0.05, 0.24));
    this.ready = true; this.apply(1); return this;
  }
  apply(k) { const p = POSES[this.pose]; for (const n in p) { const j = this.j[n], e = p[n]; j.rotation.x += (e[0] - j.rotation.x) * k; j.rotation.y += (e[1] - j.rotation.y) * k; j.rotation.z += (e[2] - j.rotation.z) * k; } }
  // A pose set outright, k of the way from one to another, for shots the scroll scrubs: the same k gives the same figure, forwards or back.
  mix(from, to, k, T, amp = 1) {
    if (!this.ready) return; const g = this.glint, A = POSES[from], B = POSES[to], j = this.j, s = Math.sin, a = amp * 0.22; this.star.visible = g > 0.01; this.star.material.opacity = g * (0.82 + 0.18 * s(T * 1.7)); this.pose = k < 0.5 ? from : to;
    for (const n in A) j[n].rotation.set(A[n][0] + (B[n][0] - A[n][0]) * k, A[n][1] + (B[n][1] - A[n][1]) * k, A[n][2] + (B[n][2] - A[n][2]) * k);
    j.torso.rotation.x += s(T * 0.9) * 0.05 * a; j.head.rotation.y += s(T * 0.5) * 0.35 * a; j.upperL.rotation.z += s(T * 0.8) * 0.25 * a; j.upperR.rotation.x += s(T * 0.7 + 1) * 0.25 * a; j.thighL.rotation.x += s(T * 0.6) * 0.3 * a; j.thighR.rotation.x += s(T * 0.6 + 2) * 0.3 * a; j.shinL.rotation.x += s(T * 0.75) * 0.25 * a;
  }
  update(dt, T, amp = 1) {
    if (!this.ready) return; const g = this.glint; this.star.visible = g > 0.01; this.star.material.opacity = g * (0.82 + 0.18 * Math.sin(T * 1.7)); this.apply(1 - Math.exp(-dt * 4)); const s = Math.sin, j = this.j, a = amp * dt;
    j.torso.rotation.x += s(T * 0.9) * 0.05 * a; j.head.rotation.y += s(T * 0.5) * 0.35 * a; j.upperL.rotation.z += s(T * 0.8) * 0.25 * a; j.upperR.rotation.x += s(T * 0.7 + 1) * 0.25 * a; j.thighL.rotation.x += s(T * 0.6) * 0.3 * a; j.thighR.rotation.x += s(T * 0.6 + 2) * 0.3 * a; j.shinL.rotation.x += s(T * 0.75) * 0.25 * a;
  }
}
