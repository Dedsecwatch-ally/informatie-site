import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/examples/jsm/libs/meshopt_decoder.module.js';

let cache;
const load = () => (cache ||= new GLTFLoader().setMeshoptDecoder(MeshoptDecoder).loadAsync('./models/surveyor.glb').then((g) => { const o = {}; g.scene.children.slice().forEach((c) => { o[c.name] = c; }); return o; }));

const POSES = {
  float: { torso: [0.08, 0, 0], head: [-0.1, 0.12, 0.04], upperL: [-0.5, 0, 0.75], upperR: [-0.75, 0, -0.5], foreL: [-0.75, 0, 0], foreR: [-1.15, 0, 0], thighL: [-0.45, 0, 0.12], thighR: [-0.05, 0, -0.1], shinL: [0.8, 0, 0], shinR: [0.45, 0, 0] },
  gather: { torso: [0.05, 0, 0], head: [-0.08, 0.06, 0.02], upperL: [-0.3, 0, 0.1], upperR: [-0.5, 0, -0.14], foreL: [-0.6, 0, 0], foreR: [-1.25, 0.2, 0], thighL: [-0.4, 0, 0.06], thighR: [-0.05, 0, -0.06], shinL: [0.75, 0, 0], shinR: [0.4, 0, 0] },
  stand: { torso: [0, 0, 0], head: [-0.06, 0, 0], upperL: [0.02, 0, 0.2], upperR: [-0.45, 0, -0.16], foreL: [-0.22, 0, 0], foreR: [-1.2, 0.3, 0], thighL: [0, 0, 0.07], thighR: [0, 0, -0.07], shinL: [0.03, 0, 0], shinR: [0.03, 0, 0] },
  look: { torso: [-0.06, 0, 0], head: [-0.5, 0, 0], upperL: [0.05, 0, 0.22], upperR: [-0.1, 0, -0.2], foreL: [-0.2, 0, 0], foreR: [-0.3, 0, 0], thighL: [0, 0, 0.09], thighR: [0, 0, -0.09], shinL: [0.02, 0, 0], shinR: [0.02, 0, 0] },
  tumble: { torso: [0.35, 0, 0], head: [0.2, 0, 0], upperL: [-1.2, 0, 1.0], upperR: [0.5, 0, -1.2], foreL: [-0.6, 0, 0], foreR: [-0.9, 0, 0], thighL: [-1.0, 0, 0.25], thighR: [0.3, 0, -0.2], shinL: [1.3, 0, 0], shinR: [0.7, 0, 0] },
};
// Original INFORMATIE figure: rigid parts on joints.
export class Surveyor {
  constructor(env) { this.env = env; this.root = new THREE.Group(); this.pivot = new THREE.Group(); this.root.add(this.pivot); this.j = {}; this.ready = false; this.pose = 'float'; }
  async load() {
    const P = await load(), clone = (n) => { const c = P[n].clone(true); c.traverse((m) => { if (m.isMesh) { m.material = m.material.clone(); m.castShadow = m.receiveShadow = true; m.frustumCulled = false; const k = m.material.name; m.material.envMap = this.env; m.material.envMapIntensity = k === 'visor' ? 1.5 : 0.75; if (k === 'accent') { m.material.emissive = new THREE.Color('#D9472B'); m.material.emissiveIntensity = 0.5; } } }); return c; };
    const joint = (name, part, parent, x, y, z) => { const g = new THREE.Group(); g.position.set(x, y, z); g.add(clone(part)); parent.add(g); this.j[name] = g; return g; };
    const body = this.body = new THREE.Group(); this.pivot.add(body); body.position.y = -0.2;
    const t = joint('torso', 'torso', body, 0, 0, 0); joint('head', 'head', t, 0, 0.66, 0);
    for (const [s, k] of [[1, 'L'], [-1, 'R']]) { const u = joint('upper' + k, 'upper', t, 0.295 * s, 0.5, 0), f = joint('fore' + k, 'fore', u, 0, -0.27, 0), th = joint('thigh' + k, 'thigh', body, 0.115 * s, -0.08, 0); joint('shin' + k, 'shin', th, 0, -0.38, 0); if (s < 0) { const tab = clone('tablet'); tab.position.set(0.02, -0.4, 0.11); tab.rotation.set(-0.5, 0.2, Math.PI / 2); f.add(tab); } }
    this.ready = true; this.apply(1); return this;
  }
  apply(k) { const p = POSES[this.pose]; for (const n in p) { const j = this.j[n], e = p[n]; j.rotation.x += (e[0] - j.rotation.x) * k; j.rotation.y += (e[1] - j.rotation.y) * k; j.rotation.z += (e[2] - j.rotation.z) * k; } }
  update(dt, T, amp = 1) {
    if (!this.ready) return; this.apply(1 - Math.exp(-dt * 4)); const s = Math.sin, j = this.j, a = amp * dt;
    j.torso.rotation.x += s(T * 0.9) * 0.05 * a; j.head.rotation.y += s(T * 0.5) * 0.35 * a; j.upperL.rotation.z += s(T * 0.8) * 0.25 * a; j.upperR.rotation.x += s(T * 0.7 + 1) * 0.25 * a; j.thighL.rotation.x += s(T * 0.6) * 0.3 * a; j.thighR.rotation.x += s(T * 0.6 + 2) * 0.3 * a; j.shinL.rotation.x += s(T * 0.75) * 0.25 * a;
  }
}
