import * as THREE from 'three';
import { mergeVertices } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { ENC } from './glsl.js';
import { clamp, damp } from './stage.js';

// The dark card and its five finishes. Swap colours here.
const PALETTE = {
  bg: '#0e1016',
  accentGloss: { color: '#c9351b', roughness: 0.18, clearcoat: 1, clearcoatRoughness: 0.05 },
  accentMatte: { color: '#e0563a', roughness: 0.6, sheen: 1, sheenRoughness: 0.45, sheenColor: '#ff9b80' },
  whiteGloss: { color: '#dcdce2', roughness: 0.22, clearcoat: 1, clearcoatRoughness: 0.08 },
  whiteSatin: { color: '#b9bac2', roughness: 0.5, iridescence: 0.3, iridescenceIOR: 1.3 },
  blackGloss: { color: '#0b0c10', roughness: 0.12, clearcoat: 1, clearcoatRoughness: 0.04 },
};
const MIX = [['accentGloss', 0.15], ['accentMatte', 0.15], ['whiteGloss', 0.2], ['whiteSatin', 0.2], ['blackGloss', 0.3]];
const FOV = 18, BOX = 3.7, ARM = 0.62, TUBE = 0.24, HUB = 0.26, HUBZ = 0.3, BORE = 0.085, DEPTH = 0.16, FIL = 0.035, SMALL = 0.72;

// The neutral curve takes a toe off every colour; this is what a surface must emit for the card to end up as dark as the palette says, and no darker.
const lifted = (hex) => { const c = new THREE.Color(hex), m = Math.min(c.r, c.g, c.b), k = Math.sqrt(m / 6.25) - m - 0.0093; c.r += k; c.g += k; c.b += k; return c; };

// The jack: four thick round tubes and a hub, every open end with a rounded rim and a bored hole.
// Profile of an open end: up the outside (radius r), over the rim, down the bore, across its flat bottom.
function openEnd(r, top) {
  const P = [], v = (x, y) => P.push(new THREE.Vector2(x, y)), lip = 0.018, foot = 0.012, arc = (cx, cy, k, a, b, n) => { for (let i = 0; i <= n; i++) { const t = a + (b - a) * (i / n); v(cx + Math.cos(t) * k, cy + Math.sin(t) * k); } }, q = Math.PI / 2;
  v(r, top - FIL - 0.012); arc(r - FIL, top - FIL, FIL, 0, q, 6); v(r - FIL - 0.01, top); v(BORE + lip + 0.008, top); arc(BORE + lip, top - lip, lip, q, 2 * q, 3); v(BORE, top - lip - 0.01); v(BORE, top - DEPTH + foot + 0.008); arc(BORE - foot, top - DEPTH + foot, foot, 0, -q, 2); v(BORE - foot - 0.006, top - DEPTH); v(0, top - DEPTH); return P;
}
function jackGeometry(seg = 64) {
  const base = [new THREE.Vector2(TUBE + 0.04, 0.1)]; for (let i = 0; i <= 6; i++) { const t = i / 6; base.push(new THREE.Vector2(TUBE + 0.04 * (1 - t) ** 2, 0.2 + 0.24 * t)); } // the flare that meets the hub
  const arm = new THREE.LatheGeometry([...base, ...openEnd(TUBE, ARM)], seg), G = [0, 1, 2, 3].map((k) => arm.clone().rotateZ((k * Math.PI) / 2)), end = openEnd(HUB, HUBZ);
  G.push(new THREE.LatheGeometry([...end.map((p) => new THREE.Vector2(p.x, -p.y)).reverse(), ...end], seg).rotateX(Math.PI / 2));
  let g = merge(G); g.deleteAttribute('normal'); g = mergeVertices(g, 1e-5); g.computeVertexNormals(); return g; // welded first, so the lathe seam does not show
}
function merge(list) {
  const P = [], N = [], I = []; let o = 0; for (const g of list) { P.push(...g.attributes.position.array); N.push(...g.attributes.normal.array); const c = g.attributes.position.count; if (g.index) for (const i of g.index.array) I.push(i + o); else for (let i = 0; i < c; i++) I.push(i + o); o += c; }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(N, 3)); g.setIndex(I); return g;
}

export class Hero {
  constructor(stage) {
    this.stage = stage; this.scene = new THREE.Scene(); this.scene.background = lifted(PALETTE.bg); this.scene.environment = stage.env; this.scene.environmentIntensity = 0.6;
    this.cam = new THREE.PerspectiveCamera(FOV, 2, 0.5, 40); this.ptr = new THREE.Vector3(0, 99, 0); this.ptrTo = this.ptr.clone(); this.ready = false; this.active = true;
    const key = new THREE.DirectionalLight('#fff', 2.4); key.position.set(-5, 9, 7); key.castShadow = true; key.shadow.mapSize.set(2048, 2048); key.shadow.radius = 9; key.shadow.bias = -0.0005; key.shadow.normalBias = 0.02; Object.assign(key.shadow.camera, { left: -9, right: 9, top: 6, bottom: -6, near: 1, far: 26 }); this.scene.add(key);
    const rim = new THREE.DirectionalLight('#c8d2ff', 1.6); rim.position.set(6, 3, -6); this.scene.add(rim); const fill = new THREE.PointLight('#ff8a6a', 0.6); fill.position.set(0, -1.5, 4.5); this.scene.add(fill);
    // scene.environment ignores envMapIntensity, so the room takes the map itself
    const room = new THREE.MeshStandardMaterial({ color: PALETTE.bg, roughness: 1, envMap: stage.env, envMapIntensity: 0.12, emissive: lifted(PALETTE.bg) });
    const back = new THREE.Mesh(new THREE.PlaneGeometry(60, 40), room); back.position.z = -2.3; back.receiveShadow = true; this.scene.add(back);
    const floor = new THREE.Mesh(new THREE.PlaneGeometry(60, 20), room); floor.rotation.x = -Math.PI / 2; floor.receiveShadow = true; this.floor = floor; this.scene.add(floor);
    this.meshes = []; this.bodies = [];
    this.post = stage.mk(`precision highp float; varying vec2 vUv; uniform sampler2D t,d; uniform vec2 uRes; uniform float n,f,focus; ${ENC}
      float lin(float z){ return n*f/(f-z*(f-n)); } float coc(vec2 u){ return clamp(abs(1./focus-1./lin(texture2D(d,u).x))*55.-.16,0.,1.); } float h(vec2 p){ return fract(sin(dot(p,vec2(12.9898,78.233)))*43758.5453); }
      vec3 neutral(vec3 c){ float x=min(c.r,min(c.g,c.b)),o=x<.08?x-6.25*x*x:.04; c-=o; float p=max(c.r,max(c.g,c.b)); if(p<.76) return c; float np=1.-.0576/(p+.24-.76); c*=np/p; float g=1.-1./(.15*(p-np)+1.); return mix(c,vec3(np),g); }
      void main(){ float c=coc(vUv),R=c*9.*uRes.y/700.; vec3 s=texture2D(t,vUv).rgb; float w=1.; float a=h(gl_FragCoord.xy)*6.28; if(R>.7) for(int i=1;i<=16;i++){ float r=sqrt(float(i)/16.),q=a+float(i)*2.39996; vec2 u=vUv+vec2(cos(q),sin(q))*r*R/uRes; float k=smoothstep(0.,1.,coc(u)*9./max(r*c*9.,.6)); s+=texture2D(t,u).rgb*k; w+=k; } s/=w; gl_FragColor=vec4(enc(neutral(s)),1.); }`, { t: { value: null }, d: { value: null }, uRes: { value: new THREE.Vector2() }, n: { value: 0.5 }, f: { value: 40 }, focus: { value: 14 } });
    this.resize(2, 900, 450);
  }
  // The card aspect decides the size of the box.
  resize(aspect, pw, ph) {
    this.aspect = aspect; this.H = BOX; this.W = this.H * aspect; this.cam.aspect = aspect; const d = this.H / 2 / Math.tan((FOV / 2) * (Math.PI / 180)); this.dist = d; this.cam.position.set(0, 0.35, this.dist); this.cam.lookAt(0, 0, 0); this.cam.updateProjectionMatrix(); this.floor.position.y = -this.H / 2; this.post.uniforms.focus.value = this.dist - 1.2;
    this.rt?.depthTexture.dispose(); this.rt?.dispose(); this.out?.dispose(); pw = Math.floor(pw); ph = Math.floor(ph);
    this.rt = new THREE.WebGLRenderTarget(pw, ph, { type: THREE.HalfFloatType, samples: this.stage.low ? 2 : 4, depthTexture: new THREE.DepthTexture(pw, ph, THREE.UnsignedIntType) }); this.out = new THREE.WebGLRenderTarget(pw, ph, { depthBuffer: false });
    this.post.uniforms.t.value = this.rt.texture; this.post.uniforms.d.value = this.rt.depthTexture; this.post.uniforms.uRes.value.set(pw, ph); this.dirty = true; if (this.world) this.walls();
  }
  async init() {
    const R = this.R = (await import('@dimforge/rapier3d-compat')).default; await R.init(); const w = this.world = new R.World({ x: 0, y: -9, z: 0 }); w.timestep = 1 / 60; this.walls();
    let s = 11; const rnd = () => { s = (s * 16807) % 2147483647; return s / 2147483647; };
    // the width of the card decides the count: about 43 on a laptop, 13 on a phone, which fills roughly the lower half
    const low = this.stage.low, n = this.n = clamp(Math.round((this.W * 9.1 + (low ? 3.4 : 12)) / 2), 12, low ? 20 : 49), geo = jackGeometry(); let left = n, share = 1;
    for (const [k, p] of MIX) { const c = Math.round((left * p) / share); left -= c; share -= p; const m = new THREE.InstancedMesh(geo, new THREE.MeshPhysicalMaterial(PALETTE[k]), c); m.count = 0; m.receiveShadow = true; m.frustumCulled = false; this.meshes.push(m); this.scene.add(m); }
    // one lighter copy of the whole pile casts the shadows, and draws nothing itself
    const cast = this.cast = new THREE.InstancedMesh(jackGeometry(20), new THREE.MeshBasicMaterial({ colorWrite: false, depthWrite: false }), n); cast.castShadow = true; cast.frustumCulled = false; this.scene.add(cast);
    const deal = this.meshes.flatMap((m) => Array(m.instanceMatrix.count).fill(m)); for (let i = deal.length - 1; i > 0; i--) { const j = Math.floor(rnd() * (i + 1)); [deal[i], deal[j]] = [deal[j], deal[i]]; }
    const toZ = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(1, 0, 0), Math.PI / 2), cols = Math.max(2, Math.floor(this.W / 1.3));
    for (let i = 0; i < this.n; i++) {
      const s = rnd() < 0.3 ? SMALL : 1, x = ((i % cols) + 0.5) / cols - 0.5, y = -this.H / 2 + 1 + Math.floor(i / cols) * 0.55 + rnd() * 0.5;
      const b = w.createRigidBody(R.RigidBodyDesc.dynamic().setTranslation(x * this.W + (rnd() - 0.5) * 0.3, y, (rnd() - 0.5) * 2.6).setRotation(new THREE.Quaternion().setFromEuler(new THREE.Euler(rnd() * 6, rnd() * 6, rnd() * 6))).setAngularDamping(0.9).setLinearDamping(0.25).setCcdEnabled(true));
      const add = (d) => w.createCollider(d.setRestitution(0.22).setFriction(0.5).setDensity(1), b), r = 0.05, t = TUBE - r, l = ARM - r;
      add(R.ColliderDesc.roundCuboid(t * s, l * s, t * s, r * s)); add(R.ColliderDesc.roundCuboid(l * s, t * s, t * s, r * s)); add(R.ColliderDesc.cylinder(HUBZ * s, HUB * s).setRotation(toZ));
      const m = deal[i]; this.bodies.push({ b, m, s, i: m.count++ });
    }
    this.mouse = w.createRigidBody(R.RigidBodyDesc.kinematicPositionBased().setTranslation(0, 99, 0)); w.createCollider(R.ColliderDesc.ball(0.75).setRestitution(0.4), this.mouse);
    for (let i = 0; i < 150; i++) { w.step(); if (i % 6 === 5) await new Promise((r) => setTimeout(r)); } this.ready = true; this.dirty = true; this.sync();
    await this.stage.renderer.compileAsync(this.scene, this.cam);
  }
  // The pile leaps once as the page opens.
  leap() { if (!this.ready) return; this.calm = this.idle = 0; for (const { b } of this.bodies) { b.wakeUp(); b.setLinvel({ x: (Math.random() - 0.5) * 1.6, y: 2.6 + Math.random() * 2.6, z: 0 }, true); b.setAngvel({ x: (Math.random() - 0.5) * 4, y: (Math.random() - 0.5) * 4, z: (Math.random() - 0.5) * 4 }, true); } }
  walls() {
    const R = this.R, w = this.world; if (this.wall) w.removeRigidBody(this.wall); this.wall = w.createRigidBody(R.RigidBodyDesc.fixed()); const X = this.W / 2, Y = this.H / 2, add = (x, y, z, a, b, c) => w.createCollider(R.ColliderDesc.cuboid(a, b, c).setTranslation(x, y, z).setFriction(0.4), this.wall);
    add(0, -Y - 1, 0, X + 4, 1, 6); add(0, Y + 7, 0, X + 4, 1, 6); add(-X - 1.02, 0, 0, 1, 14, 6); add(X + 1.02, 0, 0, 1, 14, 6); add(0, 0, -3.2, X + 4, 14, 1); add(0, 0, 3.2, X + 4, 14, 1);
    // a ramp behind the pile banks it up to the top edge, so no piece is spent where it cannot be seen
    const F = 0.6, B = -1.6, h = this.H + 1, an = Math.atan2(F - B, h); w.createCollider(R.ColliderDesc.cuboid(X + 4, Math.hypot(F - B, h) / 2, 0.5).setTranslation(0, -Y + h / 2 - 0.5 * Math.sin(an), (F + B) / 2 - 0.5 * Math.cos(an)).setRotation(new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(1, 0, 0), -an)).setFriction(0.5), this.wall);
    this.bodies.forEach(({ b }) => { const t = b.translation(); if (Math.abs(t.x) > X - 0.4) b.setTranslation({ x: Math.sign(t.x) * (X - 0.8), y: t.y + 2, z: 0 }, true); b.wakeUp(); });
  }
  // uv of the pointer inside the card, or null
  pointer(u, v) { if (u === null) { this.ptrTo.y = 99; return; } this._e ||= new THREE.Vector3(); const p = this._e.set(u * 2 - 1, v * 2 - 1, 0.5).unproject(this.cam).sub(this.cam.position).normalize(); const t = -this.cam.position.z / p.z; const x = this.cam.position.x + p.x * t, y = this.cam.position.y + p.y * t; if (this.ptrTo.y > 50) this.ptr.set(x, y, 3.5); this.ptrTo.set(x, y, 0); }
  sync() { const M = this._m ||= new THREE.Matrix4(), q = this._q ||= new THREE.Quaternion(), p = this._p ||= new THREE.Vector3(), o = this._o ||= new THREE.Vector3(1, 1, 1); let k = 0; for (const { b, m, s, i } of this.bodies) { const t = b.translation(), r = b.rotation(); M.compose(p.set(t.x, t.y, t.z), q.set(r.x, r.y, r.z, r.w), o.setScalar(s)); m.setMatrixAt(i, M); this.cast.setMatrixAt(k++, M); } this.cast.instanceMatrix.needsUpdate = true; this.meshes.forEach((m) => { m.instanceMatrix.needsUpdate = true; }); }
  update(dt, tilt) {
    if (!this.ready) return;
    const tx = tilt * 0.5; this.still = this.ptrTo.y > 50 && this.ptr.y > 50 && Math.abs(this.cam.position.x - tx) < 0.0015 && this.bodies.every(({ b }) => b.isSleeping()); if (this.still && !this.dirty) return; if (this.ptrTo.y > 50) this.ptr.y = 99; else { this.ptr.x = damp(this.ptr.x, this.ptrTo.x, 16, dt); this.ptr.y = damp(this.ptr.y, this.ptrTo.y, 16, dt); this.ptr.z = damp(this.ptr.z, 0, 8, dt); }
    // once the pile has settled and nobody is touching it, let it sleep; a jammed piece that only trembles is put to sleep too
    const away = this.ptrTo.y > 50; if (away) { let v = 0; for (const { b } of this.bodies) { if (b.isSleeping()) continue; const l = b.linvel(), a = b.angvel(); v = Math.max(v, Math.hypot(l.x, l.y, l.z), Math.hypot(a.x, a.y, a.z) * 0.3); } this.idle = (this.idle || 0) + dt; this.calm = v < (this.idle > 6 ? 1 : 0.06) ? (this.calm || 0) + dt : 0; if (this.calm > 0.7) this.bodies.forEach(({ b }) => b.sleep()); } else { this.idle = 0; if (this.calm) { this.calm = 0; this.bodies.forEach(({ b }) => b.wakeUp()); } }
    this.acc = Math.min((this.acc || 0) + dt, 0.05); while (this.acc >= 1 / 60) { this.mouse.setNextKinematicTranslation(this.ptr); this.world.step(); this.acc -= 1 / 60; }
    this.cam.position.x = damp(this.cam.position.x, tilt * 0.5, 3, dt); this.cam.lookAt(0, 0, 0); this.sync();
  }
  render() { if (this.still && !this.dirty) return; this.dirty = !this.ready; const r = this.stage.renderer; r.setRenderTarget(this.rt); r.setClearColor(PALETTE.bg, 1); r.clear(); r.render(this.scene, this.cam); this.stage.blit(this.post, this.out); }
}
