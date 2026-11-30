import * as THREE from 'three';
import { gsap } from 'gsap';
import { clamp, damp } from './stage.js';
import { ktx2 } from './page.js';
import { height, radius, RELIEF, places, project, facing, FOV, DIST, REST, STEM } from './helder.js';

// Sphere from a cube: 6 x n x n x 2 triangles, with the terrain and its slopes baked into the vertices.
function land(n) {
  const V = (n + 1) * (n + 1) * 6, pos = new Float32Array(V * 3), nor = new Float32Array(V * 3), hs = new Float32Array(V), idx = []; let o = 0; const e = 0.008, p = new THREE.Vector3(), a = new THREE.Vector3(), b = new THREE.Vector3(), q = new THREE.Vector3();
  const F = [[0, 1, 2, 1], [0, 1, 2, -1], [1, 2, 0, 1], [1, 2, 0, -1], [2, 0, 1, 1], [2, 0, 1, -1]], R = (v) => radius(height(v.x, v.y, v.z));
  for (const [A, B, C, s] of F) { const base = o; for (let j = 0; j <= n; j++) for (let i = 0; i <= n; i++) {
    const u = Math.tan((i / n - 0.5) * Math.PI / 2), v = Math.tan((j / n - 0.5) * Math.PI / 2); p.setComponent(A, u * s).setComponent(B, v).setComponent(C, s).normalize();
    a.set(p.z, 0, -p.x); if (a.lengthSq() < 1e-4) a.set(1, 0, 0); a.normalize(); b.crossVectors(p, a); const h = height(p.x, p.y, p.z), r = radius(h), ga = (R(q.copy(p).addScaledVector(a, e).normalize()) - r) / e, gb = (R(q.copy(p).addScaledVector(b, e).normalize()) - r) / e;
    hs[o] = h; pos.set([p.x * r, p.y * r, p.z * r], o * 3); q.copy(p).addScaledVector(a, -ga * 1.7).addScaledVector(b, -gb * 1.7).normalize(); nor.set([q.x, q.y, q.z], o * 3); o++; }
    for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) { const k = base + j * (n + 1) + i; idx.push(k, k + 1, k + n + 2, k, k + n + 2, k + n + 1); } }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(pos, 3)); g.setAttribute('normal', new THREE.BufferAttribute(nor, 3)); g.setAttribute('aH', new THREE.BufferAttribute(hs, 1)); g.setIndex(idx); return g;
}
const rgb = (c) => [1, 3, 5].map((i) => parseInt(c.slice(i, i + 2), 16) / 255);
const IV = 'attribute vec3 iC; attribute float iA,iP; varying vec3 vC; varying float vA,vP; varying vec2 vU; varying vec3 vN; ';
const pinMat = (vert, frag, u = {}, o = {}) => new THREE.ShaderMaterial({ transparent: true, uniforms: u, vertexShader: IV + `void main(){ vC=iC; vA=iA; vP=iP; vU=uv*2.-1.; vN=vec3(0.,0.,1.); ${vert} }`, fragmentShader: `varying vec3 vC; varying float vA,vP; varying vec2 vU; varying vec3 vN; uniform float uT; void main(){ ${frag} }`, ...o });

// "The map of work": Planet Helder, with one pin for every project.
export class Globe {
  constructor(stage, ui) { this.stage = stage; this.ui = ui; this.yaw = REST.yaw - 1.1; this.pitch = REST.pitch; this.vy = this.vp = 0; this.idle = 9; this.spin = 0; this.hover = -1; this.in = { v: 0 }; this.on = false; }
  async init() {
    const st = this.stage, sc = this.scene = new THREE.Scene(); this.cam = new THREE.PerspectiveCamera(FOV, 1, 1, 30); this.cam.position.z = DIST; sc.environment = st.env; sc.environmentIntensity = 0.75;
    const key = new THREE.DirectionalLight('#FFE0B4', 2.9); key.position.set(-4.2, 4.4, 4.6); key.castShadow = true; key.shadow.mapSize.setScalar(st.low ? 1024 : 2048); key.shadow.bias = -0.0025; key.shadow.normalBias = 0.03; key.shadow.radius = 3; Object.assign(key.shadow.camera, { left: -1.4, right: 1.4, top: 1.4, bottom: -1.4, near: 2, far: 12 });
    const fill = new THREE.DirectionalLight('#7a5cff', 1.5); fill.position.set(5, -2.2, 1.6); sc.add(key, fill, new THREE.HemisphereLight('#fff6ea', '#6a55a8', 0.62));
    const tex = await ktx2(st).loadAsync('./media/helder.ktx2'); tex.colorSpace = THREE.SRGBColorSpace; tex.wrapS = THREE.RepeatWrapping; tex.anisotropy = 4;
    const mat = new THREE.MeshStandardMaterial({ roughness: 0.8, envMapIntensity: 0.5 });
    mat.onBeforeCompile = (s) => { s.uniforms.uTex = { value: tex };
      s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nattribute float aH; varying float vH; varying vec3 vD;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvH=aH; vD=position;');
      s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nvarying float vH; varying vec3 vD; uniform sampler2D uTex; float sea;').replace('#include <color_fragment>', `#include <color_fragment>
        { vec3 d=normalize(vD); float u0=atan(d.x,d.z)/6.2831853,u1=fract(u0); vec2 uv=vec2(fwidth(u0)<=fwidth(u1)+1e-5?u0:u1,asin(clamp(d.y,-1.,1.))/3.14159265+.5); vec3 c=texture2D(uTex,uv).rgb;
          float w=max(fwidth(vH),1e-4); sea=smoothstep(w,-w,vH); c=mix(c,vec3(1.,.83,.60),smoothstep(.035,.0,vH)*.55);
          float q=vH*20.,f=fwidth(q),l=(1.-smoothstep(.2,1.5,abs(fract(q)-.5)/max(f,1e-4)))*smoothstep(.75,.3,f); c=mix(c,vec3(.17,.08,.12),l*.32*smoothstep(.0,.03,vH));
          vec3 s=mix(vec3(.07,.66,.62),vec3(.012,.36,.46),smoothstep(.0,.26,-vH)); s=mix(s,vec3(.10,.80,.72),l*.15*smoothstep(-.02,-.04,vH)); s=mix(s,vec3(.78,.97,.93),smoothstep(-.016,-.002,vH)*.6);
          diffuseColor.rgb=mix(c,s,sea); }`).replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\nroughnessFactor=mix(roughnessFactor,.42,sea);')
        .replace('#include <opaque_fragment>', 'outgoingLight+=mix(vec3(.30,.16,.62),vec3(1.,.70,.42),smoothstep(-.5,.6,normal.y-normal.x))*pow(1.-clamp(dot(normal,normalize(vViewPosition)),0.,1.),3.5)*.34;\n#include <opaque_fragment>'); };
    const root = this.root = new THREE.Group(); sc.add(root); const ball = new THREE.Mesh(land(st.low ? 44 : 64), mat); ball.castShadow = ball.receiveShadow = true; root.add(ball);
    // behind it: a warm glow towards the key light, a soft violet shadow away from it
    this.back = new THREE.Mesh(new THREE.PlaneGeometry(6, 6), new THREE.ShaderMaterial({ transparent: true, depthWrite: false, uniforms: { uA: { value: 0 } }, vertexShader: 'varying vec2 vU; void main(){ vU=(uv-.5)*6.; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.); }', fragmentShader: 'varying vec2 vU; uniform float uA; void main(){ float w=length(vU-vec2(-.22,.16)),s=length(vU-vec2(.20,-.26)),f=length((vU-vec2(.10,-1.30))*vec2(1.,5.2)); float a=exp(-pow(max(w-.55,0.)*1.75,2.))*.50*(1.-smoothstep(1.1,1.75,w)),b=exp(-pow(max(s-.82,0.)*3.6,2.))*.34,c=exp(-f*f*1.7)*.22; b=max(b,c); float al=a+b*(1.-a*.4); vec3 col=(vec3(1.,.86,.70)*a+vec3(.36,.27,.72)*b)/max(a+b,1e-4); gl_FragColor=vec4(col,al*uA); }' })); this.back.position.z = -1.2; this.back.renderOrder = -1; sc.add(this.back);
    // pins: four instanced meshes
    const P = this.pins = places().map((p, i) => { const n = new THREE.Vector3(p[0], p[1], p[2]), c = this.ui.items[i]?.accent; return c ? { p, n, r: 1 + Math.max(p[3], 0) * RELIEF, c: rgb(c), q: new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), n), rise: 0, grow: 1, sx: 0, sy: 0, front: false } : null; }).filter(Boolean), N = P.length, uT = this.uT = { value: 0 };
    const A = { iC: new THREE.InstancedBufferAttribute(new Float32Array(P.flatMap((p) => p.c)), 3), iA: new THREE.InstancedBufferAttribute(new Float32Array(N).fill(1), 1), iP: new THREE.InstancedBufferAttribute(new Float32Array(P.map((_, i) => (i * 0.37) % 1)), 1) };
    const inst = (g, m, order) => { for (const k in A) g.setAttribute(k, A[k]); const x = new THREE.InstancedMesh(g, m, N); x.frustumCulled = false; x.renderOrder = order; root.add(x); return x; };
    const solid = 'vN=normalize(normalMatrix*mat3(instanceMatrix)*normal); gl_Position=projectionMatrix*modelViewMatrix*instanceMatrix*vec4(position,1.);', U = { uT };
    this.heads = inst(new THREE.SphereGeometry(1, 20, 14), pinMat(solid, 'float k=clamp(dot(normalize(vN),normalize(vec3(-.45,.55,.7))),0.,1.); vec3 c=vC*(.84+.22*k)+vec3(1.)*(pow(k,18.)*.5+pow(1.-clamp(vN.z,0.,1.),3.)*.16); gl_FragColor=vec4(c,vA);', U), 4); this.stems = inst(new THREE.CylinderGeometry(1, 1, 1, 8, 1, true).translate(0, 0.5, 0), pinMat(solid, 'gl_FragColor=vec4(vC*(.72+.3*clamp(vN.x*-.6+.4,0.,1.)),vA);', U), 3); this.heads.castShadow = this.stems.castShadow = true;
    this.halos = inst(new THREE.PlaneGeometry(2, 2), pinMat('vec4 m=modelViewMatrix*instanceMatrix*vec4(0.,0.,0.,1.); float s=length(instanceMatrix[0].xyz); m.xy+=position.xy*s; m.z+=.04; gl_Position=projectionMatrix*m;', 'float r=length(vU); float g=exp(-r*r*5.5)*.62*(.86+.14*sin(uT*2.2+vP*6.28)); gl_FragColor=vec4(mix(vC,vec3(1.),.18),g*(1.-smoothstep(.7,1.,r))*vA*vA);', U, { depthWrite: false }), 2);
    this.rings = inst(new THREE.PlaneGeometry(2, 2).rotateX(-Math.PI / 2), pinMat('gl_Position=projectionMatrix*modelViewMatrix*instanceMatrix*vec4(position,1.); gl_Position.z-=.012*gl_Position.w*.1;', 'float r=length(vU),t=fract(uT*.42+vP),w=.07,d=abs(r-mix(.16,.92,t)); float a=(1.-smoothstep(w*.4,w,d))*(1.-t)*.95+(1.-smoothstep(.10,.16,r))*.9; gl_FragColor=vec4(vC,a*vA);', U, { depthWrite: false, side: THREE.DoubleSide }), 1);
    this.pinsOut();
    const r = st.renderer; this.tone(true); await r.compileAsync(sc, this.cam).catch(() => {}); this.tone(false);
  }
  tone(on) { const r = this.stage.renderer; r.toneMapping = on ? THREE.NeutralToneMapping : THREE.NoToneMapping; r.toneMappingExposure = on ? 0.94 : 1; r.outputColorSpace = on ? THREE.SRGBColorSpace : THREE.LinearSRGBColorSpace; }
  // the planet turns into place, then the pins rise out of it
  enter() { if (this.entered) return; this.entered = true; gsap.to(this.in, { v: 1, duration: 1.6, ease: 'expo.out' }); this.turn = gsap.to(this, { yaw: REST.yaw, duration: 1.8, ease: 'expo.out', onComplete: () => { this.turn = null; } }); gsap.to(this.pins, { rise: 1, duration: 0.9, ease: 'back.out(2.2)', stagger: 0.06, delay: 0.55 }); this.idle = 1.2; }
  still() { this.in.v = 1; this.entered = true; this.yaw = REST.yaw; this.pitch = REST.pitch; this.spin = 0; this.pins.forEach((p) => { p.rise = 1; }); } // for the static render
  grab() { this.stop(); this.held = true; this.vy = this.vp = 0; } release() { this.held = false; this.idle = 0; }
  drag(dx, dy, dt) { const k = 1.9 / (this.q?.height || 600); this.yaw += dx * k; this.pitch = clamp(this.pitch + dy * k, -1.1, 1.1); this.vy += ((dx * k) / dt - this.vy) * 0.4; this.vp += ((dy * k) / dt - this.vp) * 0.4; this.idle = 0; }
  stop() { this.turn?.kill(); this.turn = null; }
  face(i, duration = 0.95) { const f = facing(this.pins[i].p), d = f.yaw - this.yaw; this.stop(); this.vy = this.vp = 0; this.idle = 0; return new Promise((ok) => { this.turn = gsap.to(this, { yaw: this.yaw + Math.atan2(Math.sin(d), Math.cos(d)), pitch: clamp(f.pitch, -1.1, 1.1), duration, ease: 'power3.inOut', onComplete: () => { this.turn = null; this.idle = 0; ok(); } }); }); }
  pinsOut() {
    const m = this._m ||= new THREE.Matrix4(), v = this._v ||= new THREE.Vector3(), s = this._s ||= new THREE.Vector3();
    this.pins.forEach((p, i) => { const L = STEM * Math.max(p.rise, 0.001) * (0.8 + 0.2 * p.grow), k = Math.max(0.001, Math.min(1, p.rise * 1.4)), head = 0.034 * p.grow * k;
      this.stems.setMatrixAt(i, m.compose(v.copy(p.n).multiplyScalar(p.r - 0.02), p.q, s.set(0.0062 * k, L + 0.02, 0.0062 * k))); v.copy(p.n).multiplyScalar(p.r + L); this.heads.setMatrixAt(i, m.compose(v, p.q, s.setScalar(head))); this.halos.setMatrixAt(i, m.compose(v, p.q, s.setScalar(head * 3.6))); this.rings.setMatrixAt(i, m.compose(v.copy(p.n).multiplyScalar(p.r + 0.016), p.q, s.setScalar(0.105 * k * (0.7 + 0.3 * p.grow)))); });
    [this.stems, this.heads, this.halos, this.rings].forEach((x) => { x.instanceMatrix.needsUpdate = true; });
  }
  update(dt, T) {
    const q = this.q = this.ui.box(); this.on = q.bottom > -60 && q.top < this.stage.h + 60; if (!this.on) return; this.uT.value = T;
    const hot = this.ui.hover, still = this.held || this.turn || hot >= 0; if (!this.held) { const f = Math.exp(-dt * 2.6); this.yaw += this.vy * dt; this.pitch = clamp(this.pitch + this.vp * dt, -1.1, 1.1); this.vy *= f; this.vp *= f; } else { const f = Math.exp(-dt * 12); this.vy *= f; this.vp *= f; }
    if (hot >= 0) { const f = Math.exp(-dt * 14); this.vy *= f; this.vp *= f; } if (!still) this.idle += dt; const go = !still && this.idle > 3; this.spin = damp(this.spin, go ? 0.13 : 0, hot >= 0 ? 14 : 2.2, dt); this.yaw += this.spin * dt; if (go) this.pitch = damp(this.pitch, REST.pitch, 0.5, dt);
    this.pins.forEach((p, i) => { p.grow = damp(p.grow, i === hot ? 1.75 : 1, 10, dt); }); this.pose(); this.ui.pins(this.pins);
  }
  pose() { this.root.rotation.set(this.pitch, this.yaw, 0); const s = 0.86 + 0.14 * this.in.v; this.root.scale.setScalar(s); this.back.material.uniforms.uA.value = this.in.v; this.pinsOut(); this.pins.forEach((p) => { const o = project(p.p, p.r + STEM * p.rise, this.yaw, this.pitch); p.sx = o.x; p.sy = o.y; p.front = o.front; p.z = o.z; }); }
  draw() {
    if (!this.on) return; const st = this.stage, r = st.renderer, q = this.q, h = st.h, mx = Math.round(q.width * 0.4), my = Math.round(q.height * 0.4), c = this.cam; c.aspect = q.width / q.height; c.setViewOffset(q.width, q.height, -mx, -my, q.width + mx * 2, q.height + my * 2);
    r.setRenderTarget(null); this.tone(true); r.setViewport(q.left - mx, h - q.bottom - my, q.width + mx * 2, q.height + my * 2); r.clearDepth(); r.render(this.scene, c); c.clearViewOffset(); r.setViewport(0, 0, st.w, h); this.tone(false);
  }
}
