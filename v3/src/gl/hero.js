import * as THREE from 'three';
import { FS_VERT, ENC } from './glsl.js';
import { VERM, damp } from './stage.js';

// Survey markers: crosses and pipes piled in a box. Simulated with Rapier; the pointer is a body.
function plusGeometry() {
  const a = 0.17, b = 0.56, r = 0.1, s = new THREE.Shape(), P = [[a, a], [a, b], [-a, b], [-a, a], [-b, a], [-b, -a], [-a, -a], [-a, -b], [a, -b], [a, -a], [b, -a], [b, a]], n = P.length;
  for (let i = 0; i < n; i++) { const p = P[(i + n - 1) % n], c = P[i], q = P[(i + 1) % n], u = (A, B) => { const l = Math.hypot(B[0] - A[0], B[1] - A[1]); return [(B[0] - A[0]) / l, (B[1] - A[1]) / l]; }, k = i % 3 === 0 ? 0.05 : r, e = u(c, p), f = u(c, q); s[i ? 'lineTo' : 'moveTo'](c[0] + e[0] * k, c[1] + e[1] * k); s.quadraticCurveTo(c[0], c[1], c[0] + f[0] * k, c[1] + f[1] * k); }
  const g = new THREE.ExtrudeGeometry(s, { depth: 0.2, bevelEnabled: true, bevelThickness: 0.075, bevelSize: 0.065, bevelSegments: 8, curveSegments: 12 }); g.translate(0, 0, -0.1); g.computeVertexNormals(); return g;
}
function pipeGeometry() {
  const pts = [new THREE.Vector3(-0.5, -0.36, 0), new THREE.Vector3(-0.5, 0.02, 0)]; for (let i = 1; i <= 8; i++) { const t = (i / 8) * Math.PI / 2; pts.push(new THREE.Vector3(-0.5 + 0.34 * (1 - Math.cos(t)), 0.02 + 0.34 * Math.sin(t), 0)); } pts.push(new THREE.Vector3(0.5, 0.36, 0));
  const path = new THREE.CurvePath(); for (let i = 0; i < pts.length - 1; i++) path.add(new THREE.LineCurve3(pts[i], pts[i + 1]));
  const c = new THREE.CatmullRomCurve3(path.getSpacedPoints(40)), R = 0.2, tube = new THREE.TubeGeometry(c, 48, R, 24), G = [tube];
  for (const [p, rz] of [[pts[0], Math.PI], [pts.at(-1), -Math.PI / 2]]) { const t = new THREE.SphereGeometry(R, 24, 12, 0, Math.PI * 2, 0, Math.PI / 2); t.rotateZ(rz); t.translate(p.x, p.y, p.z); G.push(t); }
  return merge(G);
}
function merge(list) {
  const P = [], N = [], I = []; let o = 0; for (const g of list) { P.push(...g.attributes.position.array); N.push(...g.attributes.normal.array); for (const i of g.index.array) I.push(i + o); o += g.attributes.position.count; }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(N, 3)); g.setIndex(I); return g;
}

export class Hero {
  constructor(stage) {
    this.stage = stage; this.scene = new THREE.Scene(); this.scene.background = new THREE.Color('#eceaf3'); this.scene.environment = stage.env; this.scene.environmentIntensity = 0.85;
    this.cam = new THREE.PerspectiveCamera(24, 2, 0.5, 40); this.ptr = new THREE.Vector3(0, 99, 0); this.ptrTo = this.ptr.clone(); this.ready = false; this.active = true;
    const key = new THREE.DirectionalLight('#fff', 1.6); key.position.set(-4, 8, 6); key.castShadow = true; key.shadow.mapSize.set(2048, 2048); key.shadow.radius = 7; key.shadow.bias = -0.0005; key.shadow.normalBias = 0.02; Object.assign(key.shadow.camera, { left: -9, right: 9, top: 6, bottom: -6, near: 1, far: 24 }); this.scene.add(key);
    const back = new THREE.Mesh(new THREE.PlaneGeometry(60, 40), new THREE.MeshStandardMaterial({ color: '#f0eef6', roughness: 1, envMapIntensity: 0.62 })); back.position.z = -1.75; back.receiveShadow = true; this.scene.add(back);
    const floor = new THREE.Mesh(new THREE.PlaneGeometry(60, 20), new THREE.MeshStandardMaterial({ color: '#f0eef6', roughness: 0.9, envMapIntensity: 0.62 })); floor.rotation.x = -Math.PI / 2; floor.receiveShadow = true; this.floor = floor; this.scene.add(floor);
    const n = this.n = stage.low ? 36 : 78, geos = [plusGeometry(), pipeGeometry()], cols = [VERM, '#f4f3f8', '#1C1D1F'];
    this.meshes = []; this.bodies = [];
    for (let g = 0; g < 2; g++) for (let c = 0; c < 3; c++) { const m = new THREE.InstancedMesh(geos[g], new THREE.MeshPhysicalMaterial({ color: cols[c], roughness: c === 2 ? 0.22 : 0.3, clearcoat: 1, clearcoatRoughness: 0.06 }), Math.ceil(n / 6) + 1); m.count = 0; m.castShadow = m.receiveShadow = true; m.frustumCulled = false; this.meshes.push(m); this.scene.add(m); }
    this.post = stage.mk(`precision highp float; varying vec2 vUv; uniform sampler2D t,d; uniform vec2 uRes; uniform float n,f,focus; ${ENC}
      float lin(float z){ return n*f/(f-z*(f-n)); } float coc(vec2 u){ return clamp(abs(1./focus-1./lin(texture2D(d,u).x))*42.-.16,0.,1.); } float h(vec2 p){ return fract(sin(dot(p,vec2(12.9898,78.233)))*43758.5453); }
      vec3 neutral(vec3 c){ float x=min(c.r,min(c.g,c.b)),o=x<.08?x-6.25*x*x:.04; c-=o; float p=max(c.r,max(c.g,c.b)); if(p<.76) return c; float np=1.-.0576/(p+.24-.76); c*=np/p; float g=1.-1./(.15*(p-np)+1.); return mix(c,vec3(np),g); }
      void main(){ float c=coc(vUv),R=c*9.*uRes.y/700.; vec3 s=texture2D(t,vUv).rgb; float w=1.; float a=h(gl_FragCoord.xy)*6.28; if(R>.7) for(int i=1;i<=16;i++){ float r=sqrt(float(i)/16.),q=a+float(i)*2.39996; vec2 u=vUv+vec2(cos(q),sin(q))*r*R/uRes; float k=smoothstep(0.,1.,coc(u)*9./max(r*c*9.,.6)); s+=texture2D(t,u).rgb*k; w+=k; } s/=w; gl_FragColor=vec4(enc(neutral(s)),1.); }`, { t: { value: null }, d: { value: null }, uRes: { value: new THREE.Vector2() }, n: { value: 0.5 }, f: { value: 40 }, focus: { value: 14 } });
    this.resize(2, 900, 450);
  }
  // The card aspect decides the size of the box.
  resize(aspect, pw, ph) {
    this.aspect = aspect; this.H = 4.3; this.W = this.H * aspect; this.cam.aspect = aspect; const d = this.H / 2 / Math.tan((12 * Math.PI) / 180); this.dist = d + 0.4; this.cam.position.set(0, 0.35, this.dist); this.cam.lookAt(0, -0.02, 0); this.cam.updateProjectionMatrix(); this.floor.position.y = -this.H / 2; this.post.uniforms.focus.value = this.dist - 0.4;
    this.rt?.depthTexture.dispose(); this.rt?.dispose(); this.out?.dispose(); pw = Math.floor(pw); ph = Math.floor(ph);
    this.rt = new THREE.WebGLRenderTarget(pw, ph, { type: THREE.HalfFloatType, samples: this.stage.low ? 2 : 4, depthTexture: new THREE.DepthTexture(pw, ph, THREE.UnsignedIntType) }); this.out = new THREE.WebGLRenderTarget(pw, ph, { depthBuffer: false });
    this.post.uniforms.t.value = this.rt.texture; this.post.uniforms.d.value = this.rt.depthTexture; this.post.uniforms.uRes.value.set(pw, ph); this.dirty = true; if (this.world) this.walls();
  }
  async init() {
    const R = this.R = (await import('@dimforge/rapier3d-compat')).default; await R.init(); const w = this.world = new R.World({ x: 0, y: -9, z: 0 }); w.timestep = 1 / 60; this.walls();
    let s = 11; const rnd = () => { s = (s * 16807) % 2147483647; return s / 2147483647; };
    for (let i = 0; i < this.n; i++) {
      const kind = i % 2, col = Math.floor(i / 2) % 3, b = w.createRigidBody(R.RigidBodyDesc.dynamic().setTranslation((rnd() - 0.5) * (this.W - 1.4), -1.2 + rnd() * 5, (rnd() - 0.5) * 1.4).setRotation(new THREE.Quaternion().setFromEuler(new THREE.Euler(rnd() * 6, rnd() * 6, rnd() * 6))).setAngularDamping(0.5).setLinearDamping(0.15).setCcdEnabled(true));
      const add = (d) => w.createCollider(d.setRestitution(0.22).setFriction(0.5).setDensity(1), b);
      if (kind === 0) { add(R.ColliderDesc.roundCuboid(0.17, 0.56, 0.11, 0.06)); add(R.ColliderDesc.roundCuboid(0.56, 0.17, 0.11, 0.06)); }
      else { add(R.ColliderDesc.capsule(0.22, 0.2).setTranslation(-0.5, -0.14, 0)); add(R.ColliderDesc.capsule(0.22, 0.2).setTranslation(-0.36, 0.22, 0).setRotation(new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 0, 1), -Math.PI / 4))); add(R.ColliderDesc.capsule(0.32, 0.2).setTranslation(0.18, 0.36, 0).setRotation(new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 0, 1), Math.PI / 2))); }
      const m = this.meshes[kind * 3 + col]; this.bodies.push({ b, m, i: m.count++ });
    }
    this.mouse = w.createRigidBody(R.RigidBodyDesc.kinematicPositionBased().setTranslation(0, 99, 0)); w.createCollider(R.ColliderDesc.ball(0.75).setRestitution(0.4), this.mouse);
    for (let i = 0; i < 150; i++) { w.step(); if (i % 6 === 5) await new Promise((r) => setTimeout(r)); } this.ready = true; this.dirty = true; this.sync();
  }
  // The pile leaps once as the page opens.
  leap() { if (!this.ready) return; this.calm = 0; for (const { b } of this.bodies) { b.wakeUp(); b.setLinvel({ x: (Math.random() - 0.5) * 1.6, y: 2.6 + Math.random() * 2.6, z: 0 }, true); b.setAngvel({ x: (Math.random() - 0.5) * 4, y: (Math.random() - 0.5) * 4, z: (Math.random() - 0.5) * 4 }, true); } }
  walls() {
    const R = this.R, w = this.world; if (this.wall) w.removeRigidBody(this.wall); this.wall = w.createRigidBody(R.RigidBodyDesc.fixed()); const X = this.W / 2, Y = this.H / 2, add = (x, y, z, a, b, c) => w.createCollider(R.ColliderDesc.cuboid(a, b, c).setTranslation(x, y, z).setFriction(0.4), this.wall);
    add(0, -Y - 1, 0, X + 4, 1, 6); add(0, Y + 5, 0, X + 4, 1, 6); add(-X - 1.02, 0, 0, 1, 14, 6); add(X + 1.02, 0, 0, 1, 14, 6); add(0, 0, -2.6, X + 4, 14, 1); add(0, 0, 2.5, X + 4, 14, 1); this.bodies.forEach(({ b }) => { const t = b.translation(); if (Math.abs(t.x) > X - 0.4) b.setTranslation({ x: Math.sign(t.x) * (X - 0.8), y: t.y + 2, z: 0 }, true); b.wakeUp(); });
  }
  // uv of the pointer inside the card, or null
  pointer(u, v) { if (u === null) { this.ptrTo.y = 99; return; } this._e ||= new THREE.Vector3(); const p = this._e.set(u * 2 - 1, v * 2 - 1, 0.5).unproject(this.cam).sub(this.cam.position).normalize(); const t = -this.cam.position.z / p.z; const x = this.cam.position.x + p.x * t, y = this.cam.position.y + p.y * t; if (this.ptrTo.y > 50) this.ptr.set(x, y, 3.5); this.ptrTo.set(x, y, 0); }
  sync() { const M = this._m ||= new THREE.Matrix4(), q = this._q ||= new THREE.Quaternion(), p = this._p ||= new THREE.Vector3(), o = this._o ||= new THREE.Vector3(1, 1, 1); for (const { b, m, i } of this.bodies) { const t = b.translation(), r = b.rotation(); M.compose(p.set(t.x, t.y, t.z), q.set(r.x, r.y, r.z, r.w), o); m.setMatrixAt(i, M); } this.meshes.forEach((m) => { m.instanceMatrix.needsUpdate = true; }); }
  update(dt, tilt) {
    if (!this.ready) return;
    const tx = tilt * 0.5; this.still = this.ptrTo.y > 50 && this.ptr.y > 50 && Math.abs(this.cam.position.x - tx) < 0.0015 && this.bodies.every(({ b }) => b.isSleeping()); if (this.still && !this.dirty) return; if (this.ptrTo.y > 50) this.ptr.y = 99; else { this.ptr.x = damp(this.ptr.x, this.ptrTo.x, 16, dt); this.ptr.y = damp(this.ptr.y, this.ptrTo.y, 16, dt); this.ptr.z = damp(this.ptr.z, 0, 8, dt); }
    // once the pile has settled and nobody is touching it, let it sleep
    const away = this.ptrTo.y > 50; if (away) { let v = 0; for (const { b } of this.bodies) { if (b.isSleeping()) continue; const l = b.linvel(), a = b.angvel(); v = Math.max(v, Math.hypot(l.x, l.y, l.z), Math.hypot(a.x, a.y, a.z) * 0.3); } this.calm = v < 0.06 ? (this.calm || 0) + dt : 0; if (this.calm > 0.7) this.bodies.forEach(({ b }) => b.sleep()); } else if (this.calm) { this.calm = 0; this.bodies.forEach(({ b }) => b.wakeUp()); }
    this.acc = Math.min((this.acc || 0) + dt, 0.05); while (this.acc >= 1 / 60) { this.mouse.setNextKinematicTranslation(this.ptr); this.world.step(); this.acc -= 1 / 60; }
    this.cam.position.x = damp(this.cam.position.x, tilt * 0.5, 3, dt); this.cam.lookAt(0, -0.02, 0); this.sync();
  }
  render() { if (this.still && !this.dirty) return; this.dirty = !this.ready; const r = this.stage.renderer; r.setRenderTarget(this.rt); r.setClearColor(0xdcdae6, 1); r.clear(); r.render(this.scene, this.cam); this.stage.blit(this.post, this.out); }
}
