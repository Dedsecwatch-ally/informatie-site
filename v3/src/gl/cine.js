import * as THREE from 'three';
import { clamp, lerp, ss, damp, VERM } from './stage.js';
import { NOISE } from './glsl.js';
import { Surveyor } from './surveyor.js';
import { Word, REST } from './word.js';
import { Earth } from './earth.js';

const V = (x, y, z) => new THREE.Vector3(x, y, z);
// Beats of the pinned sequence, as fractions of its scroll length.
export const BEAT = { word: [0.16, 0.3], tunnel: [0.225, 0.7], flash: [0.68, 0.725], room: [0.7, 0.83], pull: [0.815, 0.895], dusk: [0.9, 0.98] };
export const CH = [0.28, 0.385, 0.49, 0.595, 0.7];
const GRADE = ['#ffffff', '#5dffa0', '#ff5a3c', '#ff4fd0'].map((c) => new THREE.Color(c));

function bars(low) {
  // Every bar carries two shapes: an edge of a cubic scaffold, and an edge of a spiky geodesic web.
  const A = [], B = [], A2 = [], B2 = [], S = [], L = 48, cell = 2, half = low ? 3 : 4, rings = 24, spokes = 14;
  let s = 3; const rnd = () => { s = (s * 16807) % 2147483647; return s / 2147483647; };
  const node = (r, k) => { r = ((r % rings) + rings) % rings; const q = Math.abs(Math.sin(r * 12.9898 + (k % spokes) * 78.233) * 43758.5) % 1, a = ((k + (r % 2) * 0.5) / spokes) * Math.PI * 2, R = (r + k) % 2 ? 2.1 + q * 0.5 : 3.2 + q * 3.4; return [Math.cos(a) * R, Math.sin(a) * R]; };
  const edges = []; for (let z = 0; z < L; z += cell) for (let x = -half; x < half; x++) for (let y = -half; y < half; y++) { const X = (x + 0.5) * cell, Y = (y + 0.5) * cell, r = (a, b) => Math.hypot(a, b) > 1.9; for (const d of [[cell, 0, 0], [0, cell, 0], [0, 0, cell]]) if (r(X, Y) && r(X + d[0], Y + d[1]) && rnd() < 0.8) edges.push([X, Y, z, X + d[0], Y + d[1], z + d[2]]); }
  const web = []; for (let r = 0; r < rings; r++) for (let k = 0; k < spokes; k++) for (const [dr, dk] of [[0, 1], [1, 0], [1, r % 2 ? 1 : -1], [2, 0]]) { const a = node(r, k), b = node(r + dr, k + dk + spokes); web.push([a[0], a[1], r * 2, b[0], b[1], (r + dr) * 2]); }
  edges.forEach((e, i) => { const w = web[i % web.length]; A.push(e[0], e[1], e[2]); B.push(e[3], e[4], e[5]); A2.push(w[0], w[1], w[2]); B2.push(w[3], w[4], w[5]); S.push(i < web.length * 1.0 ? 1 : 0); });
  const g = new THREE.InstancedBufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute([0, -1, 0, 1, -1, 0, 1, 1, 0, 0, 1, 0], 3)); g.setIndex([0, 1, 2, 0, 2, 3]); g.instanceCount = edges.length;
  const at = (n, a, k) => g.setAttribute(n, new THREE.InstancedBufferAttribute(new Float32Array(a), k)); at('aA', A, 3); at('aB', B, 3); at('aA2', A2, 3); at('aB2', B2, 3); at('aS', S, 1); return g;
}

// The end shot's depth: stars at middle distance, dust close to the camera, and a faint haze behind it all.
const SPRITE = 'float d=length(gl_PointCoord-.5)*2.; float s=smoothstep(1.,.0,d); if(s<.004) discard;';
const ADD = { transparent: true, depthWrite: false, fog: false, blending: THREE.AdditiveBlending };
const MID = { ...ADD,
  vertexShader: `attribute vec2 aR; uniform float uPx,uTime; varying float vA,vR; void main(){ float r=aR.x; vR=aR.y; vA=mix(.4,1.,r)*(.75+.25*sin(uTime*(.5+r)*2.+r*40.)); gl_PointSize=mix(1.5,3.5,aR.y*aR.y)*uPx; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.); }`,
  fragmentShader: `uniform float uA; uniform vec3 uCool; varying float vA,vR; void main(){ ${SPRITE} gl_FragColor=vec4(mix(uCool,vec3(1.),vR)*s*vA*uA,1.); }` };
const DUST = { ...ADD,
  vertexShader: `attribute vec4 aR; uniform float uScale,uTime; varying float vA,vHot; const vec3 B=vec3(6.,4.,5.);
    void main(){ vec3 v=vec3(aR.x-.5,.25+aR.y*.5,aR.z-.5)*vec3(.10,.05,.07); vec3 w=vec3(sin(uTime*.31+aR.w*40.),cos(uTime*.23+aR.w*71.),sin(uTime*.19+aR.w*23.))*.06;
      vec3 p=mod(position+v*uTime,B)-B*.5; vec3 e=B*.5-abs(p); float edge=smoothstep(0.,.35,min(e.x,min(e.y,e.z))); p+=w; // gone before it wraps
      vec4 m=modelViewMatrix*vec4(p,1.); float z=-m.z; vHot=step(aR.w,.08); vA=mix(.15,.45,aR.y)*edge*smoothstep(.05,.6,z); gl_PointSize=mix(.01,.04,aR.x*aR.x)*uScale/max(z,.05); gl_Position=projectionMatrix*m; }`,
  fragmentShader: `uniform float uA; uniform vec3 uWarm,uHot; varying float vA,vHot; void main(){ ${SPRITE} gl_FragColor=vec4(mix(uWarm,uHot,vHot)*s*vA*uA,1.); }` };
const HAZE = { ...ADD,
  vertexShader: 'varying vec2 vP; void main(){ vP=position.xy; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.); }',
  fragmentShader: `uniform float uA,uTime; uniform vec3 uHot,uBlue; varying vec2 vP; void main(){ float b=1.+.15*sin(uTime*.628), c=1.+.15*sin(uTime*.628+2.1); vec2 q=vP-vec2(3.6,2.2);
    vec3 col=uHot*.06*b*exp(-dot(vP,vP)/9.)+uBlue*.04*c*exp(-dot(q,q)/12.); gl_FragColor=vec4(col*uA,1.); }` };

export class Cine {
  constructor(stage) { this.stage = stage; this.ready = false; this.ptr = new THREE.Vector2(); this.tilt = new THREE.Vector2(); }
  async init() {
    // built in small steps between frames, because this happens while the visitor is scrolling
    const tick = () => new Promise((r) => requestAnimationFrame(() => setTimeout(r))); const st = this.stage; this.cam = new THREE.PerspectiveCamera(32, 1, 0.05, 200);
    // Space, tunnel
    const sp = this.space = new THREE.Scene(); this.who = await new Surveyor(st.env).load(); sp.add(this.who.root); this.word = new Word(sp, this.who); this.earth = new Earth(); sp.add(this.earth.mesh);
    const key = this.key = new THREE.DirectionalLight('#fff', 1.7); key.position.set(-2, 3, 3); const rim = this.rim = new THREE.DirectionalLight('#cfd6ff', 3); rim.position.set(3, 1.5, -4); const acc = this.acc = new THREE.PointLight(VERM, 8, 12); acc.position.set(-1.6, -1.2, 1.2); sp.add(key, rim, acc);
    const N = st.low ? 900 : 2200, P = []; for (let i = 0; i < N; i++) { const r = 8 + Math.random() * 50, a = Math.random() * 6.28, z = Math.random() * 2 - 1, q = Math.sqrt(1 - z * z); P.push(Math.cos(a) * q * r, Math.sin(a) * q * r, z * r); }
    this.stars = new THREE.Points(new THREE.BufferGeometry().setAttribute('position', new THREE.Float32BufferAttribute(P, 3)), new THREE.PointsMaterial({ color: '#aeb2c4', size: 0.05, transparent: true, depthWrite: false })); this.stars.renderOrder = -11; sp.add(this.stars);
    await tick(); const geo = bars(st.low); await tick();
    const U = this.U = { uTime: { value: 0 }, uZ: { value: 0 }, uMorph: { value: 0 }, uIn: { value: 0 }, uCol: { value: new THREE.Color() }, uAsp: { value: 1 }, uOff: { value: 0 }, uGlitch: { value: 0 } };
    this.barMesh = new THREE.Mesh(geo, new THREE.ShaderMaterial({ uniforms: U, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide,
      vertexShader: `attribute vec3 aA,aB,aA2,aB2; attribute float aS; uniform float uTime,uZ,uMorph,uIn,uAsp,uGlitch,uOff; varying float vF,vS; ${NOISE}
        void main(){ float m=smoothstep(0.,1.,uMorph); vec3 a=mix(aA,aA2,m),b=mix(aB,aB2,m); float z0=-mod(aA.z-uZ,48.)+2.; float za=z0,zb=z0-mix(aB.z-aA.z,aB2.z-aA2.z,m); float z2=-mod(aA2.z-uZ,48.)+2.; za=mix(z0,z2,step(.5,uMorph)); zb=za-mix(aB.z-aA.z,aB2.z-aA2.z,m);
          float pulse=sin(m*3.14159); vec3 j=vec3(h31(aA)-.5,h31(aB+3.)-.5,0.)*pulse*5.; a.xy+=j.xy; b.xy-=j.yx;
          float tw=mix(0.,.035,m); float ca=cos(za*tw),sa=sin(za*tw); a.xy=mat2(ca,-sa,sa,ca)*a.xy; ca=cos(zb*tw); sa=sin(zb*tw); b.xy=mat2(ca,-sa,sa,ca)*b.xy;
          float g=step(1.-.05*uGlitch,h31(floor(aA+floor(uTime*9.)))); a.x+=g*.6; b.x+=g*.6;
          vec4 p=projectionMatrix*viewMatrix*vec4(a.xy,za+uOff,1.),q=projectionMatrix*viewMatrix*vec4(b.xy,zb+uOff,1.); float n=.02; if(p.w<n&&q.w<n){ gl_Position=vec4(2.,2.,2.,1.); return; } if(p.w<n) p=mix(q,p,(q.w-n)/(q.w-p.w)); if(q.w<n) q=mix(p,q,(p.w-n)/(p.w-q.w));
          vec2 d=(q.xy/q.w-p.xy/p.w)*vec2(uAsp,1.); float l=length(d); d=l>1e-5?d/l:vec2(1.,0.); vec4 c=mix(p,q,position.x); float th=.015*(1.+g*2.); c.xy+=vec2(-d.y/uAsp,d.x)*position.y*max(th,c.w*.0011); gl_Position=c;
          float dist=-za; vS=mix(1.,aS,m); vF=smoothstep(uIn*46.,uIn*46.-10.,dist)*smoothstep(46.,12.,dist)*smoothstep(-1.5,.6,dist)*(1.+g*3.); }`,
      fragmentShader: `uniform vec3 uCol; varying float vF,vS; void main(){ if(vS<.01||vF<.004) discard; gl_FragColor=vec4(uCol*vF*vS*1.05,1.); }` })); this.barMesh.frustumCulled = false; sp.add(this.barMesh);
    const vn = st.low ? 260 : 700, vg = new THREE.InstancedBufferGeometry().copy(new THREE.BoxGeometry(1, 1, 1)); vg.instanceCount = vn; const seed = new Float32Array(vn * 4); for (let i = 0; i < seed.length; i++) seed[i] = Math.random(); vg.setAttribute('aR', new THREE.InstancedBufferAttribute(seed, 4));
    this.vox = new THREE.Mesh(vg, new THREE.ShaderMaterial({ uniforms: U, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
      vertexShader: `attribute vec4 aR; uniform float uTime,uZ,uIn,uOff; varying float vF; varying vec3 vN; float h(float n){ return fract(sin(n)*43758.5); } void main(){ float t=floor(uTime*(5.+aR.x*9.)); float a=aR.x*6.283,r=1.3+aR.y*3.2; vec3 p=vec3(cos(a)*r,sin(a)*r,-mod(aR.z*48.-uZ*(1.+aR.w*.7),48.)+2.); float g=step(.86,h(t+aR.w*91.)); p+=(vec3(h(t+aR.x),h(t+aR.y),h(t+aR.z))-.5)*g*.9; float s=mix(.015,.085,aR.w*aR.w); vec3 sc=vec3(s); sc.x*=1.+g*7.; vN=normal; vec4 m=viewMatrix*vec4(p+position*sc+vec3(0.,0.,uOff),1.); gl_Position=projectionMatrix*m; vF=smoothstep(40.,8.,-p.z)*uIn*(.4+g); }`,
      fragmentShader: `uniform vec3 uCol; varying float vF; varying vec3 vN; void main(){ gl_FragColor=vec4(uCol*vF*(.6+.5*vN.y+.3*vN.x),1.); }` })); this.vox.frustumCulled = false; sp.add(this.vox);
    await tick();
    // Vermilion room of rings
    const rm = this.room = new THREE.Scene(); rm.background = new THREE.Color('#d63a1c'); rm.fog = new THREE.Fog('#e8502f', 8, 46); rm.environment = st.env; rm.environmentIntensity = 0.65; const rl = new THREE.DirectionalLight('#ffe2d6', 2.4); rl.position.set(-3, 6, 5); rm.add(rl);
    const tor = new THREE.TorusGeometry(1, 0.17, 40, 120), tm = [new THREE.MeshPhysicalMaterial({ color: '#f7f3f4', roughness: 0.25, clearcoat: 1 }), new THREE.MeshPhysicalMaterial({ color: '#e2442a', roughness: 0.28, clearcoat: 1 }), new THREE.MeshPhysicalMaterial({ color: '#17171a', roughness: 0.2, clearcoat: 1 })];
    this.rings = []; for (let i = 0; i < 30; i++) { const portal = i < 8, m = new THREE.Mesh(tor, portal ? tm[i % 3 === 0 ? 0 : i % 3 === 1 ? 2 : 0] : tm[i % 3]), a = i * 2.4, r = portal ? 0 : 3.6 + (i % 5) * 1.15; m.position.set(Math.cos(a) * r, Math.sin(a) * r * 0.8, portal ? -5 - i * 4.6 : -((i * 7.3) % 42) - 3); m.scale.setScalar(portal ? 1.75 + (i % 2) * 0.35 : 0.45 + (i % 4) * 0.42); m.userData = { portal, a }; m.rotation.set(portal ? 0 : a, portal ? 0 : a * 1.7, 0); this.rings.push(m); rm.add(m); }
    this.roomCam = new THREE.PerspectiveCamera(50, 16 / 9, 0.05, 120); this.roomRT = new THREE.WebGLRenderTarget(1280, 720, { type: THREE.HalfFloatType, samples: 2, resolveDepthBuffer: false });
    await tick();
    // White void and the monitor it was playing on
    const vd = this.void = new THREE.Scene(); vd.background = new THREE.Color('#f4f3f8'); vd.fog = new THREE.Fog('#f4f3f8', 9, 24); vd.environment = st.envSoft; vd.environmentIntensity = 0.75; const vl = new THREE.DirectionalLight('#fff', 2.2); vl.position.set(-3, 7, 5); vl.castShadow = true; vl.shadow.autoUpdate = false; vl.shadow.mapSize.set(2048, 2048); vl.shadow.radius = 8; vl.shadow.normalBias = 0.02; Object.assign(vl.shadow.camera, { left: -5, right: 5, top: 5, bottom: -5, far: 20 }); vd.add(vl); this.vl = vl;
    this.vStars = new THREE.Points(this.stars.geometry, new THREE.PointsMaterial({ color: '#aeb2c4', size: 0.05, transparent: true, opacity: 0, fog: false, depthWrite: false })); vd.add(this.vStars); this.vRim = new THREE.DirectionalLight('#cfd6ff', 0); this.vRim.position.set(4, 3, -4); this.vRim.target.position.set(1, 1, 1); this.vAcc = new THREE.PointLight(VERM, 0, 12); this.vAcc.position.set(-0.5, 0, 2.2); vd.add(this.vRim, this.vRim.target, this.vAcc); this.props = [];
    this.endShot(vd);
    const gnd = new THREE.Mesh(new THREE.PlaneGeometry(80, 80), new THREE.MeshPhysicalMaterial({ color: '#f4f3f8', roughness: 1 })); gnd.rotation.x = -Math.PI / 2; gnd.receiveShadow = true; vd.add(gnd); this.gnd = gnd;
    const bez = new THREE.MeshPhysicalMaterial({ color: '#1C1D1F', roughness: 0.3, clearcoat: 1 }), bx = (w, h, d, x, y, z, m = bez) => { const o = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), m); o.position.set(x, y, z); o.castShadow = o.receiveShadow = true; vd.add(o); this.props.push(o); return o; };
    this.bez = bez;
    this.SC = { w: 3.2, h: 1.8, y: 1.62 }; bx(3.36, 0.08, 0.16, 0, 1.62 + 0.94, 0); bx(3.36, 0.08, 0.16, 0, 1.62 - 0.94, 0); bx(0.08, 1.96, 0.16, -1.64, 1.62, 0); bx(0.08, 1.96, 0.16, 1.64, 1.62, 0); bx(3.2, 1.8, 0.1, 0, 1.62, -0.07); bx(0.16, 0.7, 0.12, 0, 0.36, -0.06); bx(1.5, 0.05, 0.8, 0, 0.025, -0.02);
    this.screen = new THREE.Mesh(new THREE.PlaneGeometry(3.2, 1.8), new THREE.MeshBasicMaterial({ map: this.roomRT.texture, fog: false })); this.screen.position.set(0, 1.62, 0.012); this.screen.renderOrder = 1; vd.add(this.screen);
    this.glow = new THREE.PointLight('#ff5c38', 0, 7); this.glow.position.set(0, 1.5, 1.2); vd.add(this.glow);
    await tick(); this.who2 = await new Surveyor(st.envSoft).load(); this.who2.pose = 'stand'; this.who2.root.position.set(1.06, 1.06, 1.0); this.who2.root.scale.setScalar(0.92); this.who2.root.rotation.y = Math.PI * 0.82; vd.add(this.who2.root);
    this.look = {}; this.ready = true; await tick();
    const r = st.renderer; this.cam.aspect = 16 / 9; for (const [s, c] of [[sp, this.cam], [rm, this.roomCam], [vd, this.cam]]) { await r.compileAsync(s, c).catch(() => {}); await tick(); }
  }
  // The last shot: Earth on the horizon with its light, and layers of depth. Hidden, and so free, until the dusk.
  endShot(vd) {
    const st = this.stage, half = st.low ? 0.5 : 1, home = this.home = V(1.06, 1.06, 1.0), rnd = Math.random, col = (c) => ({ value: new THREE.Color(c) }), attr = (a, k) => new THREE.Float32BufferAttribute(a, k);
    this.vEarth = new Earth(); this.vSun = new THREE.DirectionalLight('#ffc9a8', 0); this.vSun.position.set(-4, -1.2, 2.5); this.vSun.target.position.copy(home); vd.add(this.vEarth.mesh, this.vSun, this.vSun.target);
    this.vStars.renderOrder = -11; // behind the Earth, as in the first scene
    const uT = { value: 0 }, uA = { value: 0 }; this.deepU = { uTime: uT, uA };
    const P = [], R = []; for (let i = 0; i < 700 * half; i++) { const r = 6 + rnd() * 14, a = rnd() * 6.2832, z = rnd() * 2 - 1, q = Math.sqrt(1 - z * z); P.push(Math.cos(a) * q * r, Math.sin(a) * q * r, z * r); R.push(rnd(), rnd()); }
    this.mid = new THREE.Points(new THREE.BufferGeometry().setAttribute('position', attr(P, 3)).setAttribute('aR', attr(R, 2)), new THREE.ShaderMaterial({ ...MID, uniforms: { uTime: uT, uA, uPx: { value: 1 }, uCool: col('#cfd6ff') } })); this.mid.renderOrder = -11;
    const D = [], Q = []; for (let i = 0; i < 220 * half; i++) { D.push(rnd() * 6, rnd() * 4, rnd() * 5); Q.push(rnd(), rnd(), rnd(), rnd()); }
    this.dust = new THREE.Points(new THREE.BufferGeometry().setAttribute('position', attr(D, 3)).setAttribute('aR', attr(Q, 4)), new THREE.ShaderMaterial({ ...DUST, uniforms: { uTime: uT, uA, uScale: { value: 1 }, uWarm: col('#ffe8dc'), uHot: col(VERM) } })); this.dust.renderOrder = 3;
    this.haze = new THREE.Mesh(new THREE.PlaneGeometry(30, 18), new THREE.ShaderMaterial({ ...HAZE, uniforms: { uTime: uT, uA, uHot: col(VERM), uBlue: col('#2b3a8a') } })); this.haze.renderOrder = -12; this.haze.position.set(home.x, home.y + 0.2, home.z - 8);
    for (const o of this.deep = [this.mid, this.dust, this.haze]) { o.visible = o.frustumCulled = false; vd.add(o); } this.vEarth.mesh.visible = false;
  }
  stageOf(p) { return p >= BEAT.pull[0] ? 'pull' : p >= 0.705 ? 'room' : 'space'; }
  // win: the view through the page's window. open runs 0 to 1 as it fills the screen, earth is how much horizon shows.
  render(p, dt, { open = 1, earth = 0, target = null } = {}) {
    const st = this.stage, T = st.time, cam = this.cam, asp = st.w / st.h, where = this.stageOf(p), L = this.look; cam.aspect = asp;
    this.tilt.x = damp(this.tilt.x, this.ptr.x, 5, dt); this.tilt.y = damp(this.tilt.y, this.ptr.y, 5, dt);
    const fit = asp < 1 ? 1.55 : 1; Object.assign(L, { uFlash: 0, uGlitch: 0, uHalo: 0, uRgb: 0.4, uBloom: 0.35, uExp: 1, uVig: 0.5, uFade: 1 }); L.uGrade = null;
    if (where === 'space') {
      // Statement, then the word. The figure is in front of both throughout, and the camera goes past it, never through it.
      const w = this.who, tt = clamp((p - BEAT.tunnel[0]) / (BEAT.tunnel[1] - BEAT.tunnel[0])), u = clamp((p - BEAT.word[0]) / (BEAT.word[1] - BEAT.word[0])), inT = ss(0.28, 0.33, p), bars = ss(0.266, 0.325, p), tun = u >= 1, wordOn = ss(0.146, 0.163, p), lineOn = ss(0.03, 0.066, p) * (1 - ss(0.112, 0.142, p));
      const d0 = REST * fit, end = -0.1, far = d0 + 2.6, go = clamp((u - 0.4) / 0.6), z = tun ? far : lerp(d0, end, Math.pow(go, 1.6)); cam.fov = lerp(32, 62, inT); cam.updateProjectionMatrix();
      cam.position.set(Math.sin(T * 0.5) * 0.08 * inT, Math.cos(T * 0.43) * 0.08 * inT + 0.3 * (1 - open), lerp(Math.min(d0, 3.15 / Math.min(1, asp / 1.4)), z, open)); this.earth.set(earth * (1 - ss(0.05, 0.1, p)), asp, T); cam.rotation.set(0, 0, inT * Math.sin(tt * 5) * 0.35);
      w.glint = 1 - inT; w.pose = inT > 0.25 ? 'tumble' : p > 0.12 ? 'gather' : 'float'; w.update(dt, T); const bob = Math.sin(T * 0.7) * 0.05 - 0.05, side = 0.8 * ss(0.4, 0.75, u) + 0.5 * ss(0.8, 1, u);
      if (tun) { const k = ss(BEAT.word[1], 0.36, p); w.root.position.set(lerp(side, Math.sin(tt * 9), k), lerp(bob, Math.cos(tt * 7) * 0.65, k), Math.max(-1, lerp(far + 1, -1, k))); w.pivot.rotation.set(tt * 11 * k, tt * 7 * k, Math.sin(tt * 8) * k); }
      else { w.root.position.set(side, bob, 0.9 * ss(0.75, 1, u)); w.pivot.rotation.set(0, 0, 0); }
      w.root.rotation.set(-this.tilt.y * 0.35, this.tilt.x * 0.6 + Math.sin(T * 0.4) * 0.07, Math.sin(T * 0.5) * 0.04 - 0.16 * ss(0.4, 0.8, u) * (1 - inT)); this.stars.rotation.y = T * 0.006; this.stars.material.opacity = 1 - inT; this.stars.position.z = tun ? far - end : 0;
      if (this.word.w !== st.w || this.word.h !== st.h) this.word.layout(st.w, st.h); this.word.update(u, wordOn, lineOn, cam, fit, dt);
      this.barMesh.visible = this.vox.visible = bars > 0.002; const U = this.U; U.uTime.value = T; U.uZ.value = tt * 120 + T * 0.8; U.uIn.value = bars; U.uAsp.value = asp; U.uOff.value = z - d0; U.uMorph.value = ss(CH[1] + 0.06, CH[2] + 0.06, p); U.uGlitch.value = inT;
      const c = U.uCol.value; let g = 0; for (let i = 1; i < 4; i++) g += ss(CH[i] - 0.018, CH[i] + 0.018, p); const gi = Math.min(2, Math.floor(g)); c.copy(GRADE[gi]).lerp(GRADE[gi + 1], clamp(g - gi)); this.rim.color.set('#cfd6ff').lerp(c, inT); this.acc.color.set(VERM).lerp(c, inT); this.key.intensity = lerp(1.7, 1.2, inT);
      L.uHalo = inT * 0.10; const txt = Math.max(wordOn * (u < 0.8 ? 1 : 1 - ss(0.8, 0.9, u)), lineOn); L.uRgb = lerp(lerp(0.3, 0.02, txt), 1.05, inT); L.uBloom = lerp(lerp(0.16, 0.012, txt), 0.6, inT); L.uVig = lerp(0.5, 0.15, txt); L.uGlitch = inT * (0.35 + 0.65 * (1 - Math.min(1, Math.abs(g - Math.round(g)) < 0.02 ? 1 : 0))); L.uFlash = ss(0.672, 0.704, p); L.uExp = 1 + ss(0.655, 0.7, p) * 8;
      st.hdr(this.space, cam, L, 0x000000, target); return;
    }
    // room
    const q = clamp((p - BEAT.room[0]) / (BEAT.pull[1] - BEAT.room[0])), rc = this.roomCam; rc.position.set(Math.sin(q * 5) * 0.35, Math.cos(q * 4) * 0.25, 3 - q * 36); rc.rotation.set(0, 0, Math.sin(q * 4) * 0.3); this.rings.forEach((m) => { if (!m.userData.portal) { m.rotation.x += dt * 0.3; m.rotation.y += dt * 0.22; } else m.rotation.z += dt * 0.2; });
    if (where === 'room') { rc.aspect = asp; rc.fov = 50; rc.updateProjectionMatrix(); L.uFlash = 1 - ss(0.706, 0.738, p); L.uVig = 0.3; L.uRgb = 0.7; L.uExp = 1.05; st.hdr(this.room, rc, L, 0xd63a1c); this.who2.ready && (this.q2 = 0); return; }
    const r = st.renderer, lights = 1 - Math.pow(1 - ss(BEAT.dusk[0], BEAT.dusk[1], p), 2.2); rc.aspect = 16 / 9; rc.fov = asp < 16 / 9 ? 50 : (2 * Math.atan(Math.tan((25 * Math.PI) / 180) * (asp / (16 / 9))) * 180) / Math.PI; rc.updateProjectionMatrix(); if (lights < 0.985) { r.setRenderTarget(this.roomRT); r.setClearColor(0xd63a1c, 1); r.clear(); r.render(this.room, rc); }
    const e = ss(BEAT.pull[0], BEAT.pull[1], p), S = this.SC; cam.fov = 34; cam.updateProjectionMatrix(); const t = Math.tan((17 * Math.PI) / 180), d0 = Math.min(S.h / 2 / t, S.w / 2 / t / asp) * 0.985, d1 = 7.4 * (asp < 1 ? 1.9 : 1);
    // Dusk: the studio dims around the surveyor, the camera closes in and they lift off into space. One shot, no cut.
    const n = 1 - Math.pow(1 - ss(BEAT.dusk[0], BEAT.dusk[1], p), 2.2), mv = ss(BEAT.dusk[0], 0.985, p), w = this.who2, bl = this.black ||= new THREE.Color(0, 0, 0), wh = this.white ||= new THREE.Color('#f4f3f8'), home = this.home, A = this._a ||= V(0, 0, 0), B = this._b ||= V(0, 0, 0);
    const lift = ss(0.3, 1, mv); w.glint = ss(0.7, 1, n); w.pose = mv > 0.42 ? 'float' : 'stand'; w.update(dt, T, lerp(0.4, 1, mv)); w.root.visible = e > 0.02; w.root.position.copy(home); w.root.position.y += lift * 0.35 + Math.sin(T * 0.7) * 0.055 * lift;
    w.root.rotation.set(-this.tilt.y * 0.35 * lift, Math.PI * lerp(0.82, 0.12, ss(0.55, 1, e)) * (1 - lift) + (this.tilt.x * 0.6 + Math.sin(T * 0.4) * 0.12) * lift, Math.sin(T * 0.5) * 0.04 * lift);
    A.set(lerp(0, -1.0, e) + this.tilt.x * 0.25 * e, lerp(S.y, 1.75, e), lerp(d0, d1, e)); B.set(home.x, home.y + 0.2, home.z + 5.4 * fit * 0.92); cam.position.copy(A).lerp(B, mv); A.set(lerp(0, 0.15, e), lerp(S.y, 1.25, e), 0); B.set(home.x, home.y + 0.2, home.z); cam.lookAt(A.lerp(B, mv));
    this.void.background.copy(wh).lerp(bl, n); this.void.fog.color.copy(this.void.background); this.gnd.material.color.copy(wh).lerp(bl, n); this.bez.color.set('#1C1D1F').lerp(bl, n); this.bez.clearcoat = Math.max(0.001, 1 - n); this.bez.specularIntensity = this.gnd.material.specularIntensity = 1 - n; this.void.environmentIntensity = 0.75 * (1 - n); this.screen.material.color.setScalar(1 - n); this.props.forEach((m) => { m.visible = n < 0.9995; }); this.screen.visible = this.gnd.visible = n < 0.9995;
    this.vl.intensity = lerp(2.2, 1.7, n); this.vRim.intensity = 3 * ss(0.8, 1, n); this.vAcc.intensity = 7.5 * ss(0.8, 1, n); this.glow.intensity = 5 * e * (1 - n); this.vStars.material.opacity = ss(0.9, 1, n); this.vStars.position.copy(home); this.vStars.rotation.y = T * 0.006;
    // Earth comes up as the studio goes black. The studio stops hiding what is behind it, or the horizon would appear all at once when it is removed.
    const sky = ss(0.82, 1, n), deep = ss(0.85, 1, n), tx = -this.tilt.x, ty = -this.tilt.y; this.vEarth.set(sky, asp, T); this.vSun.intensity = 1.6 * sky; this.gnd.material.depthWrite = this.bez.depthWrite = this.screen.material.depthWrite = sky <= 0;
    for (const o of this.deep) o.visible = deep > 0.002;
    if (deep > 0.002) {
      this.deepU.uA.value = deep; this.deepU.uTime.value = T; this.mid.material.uniforms.uPx.value = st.rt.height / st.h; this.dust.material.uniforms.uScale.value = st.rt.height * 0.5 * cam.projectionMatrix.elements[5];
      this.vStars.position.x += tx * 0.05; this.vStars.position.y += ty * 0.05; this.mid.position.set(home.x + tx * 0.18, home.y + ty * 0.18 + (p - 0.98) * 1.5, home.z);
      this.dust.position.set(home.x + tx * 0.45, home.y + 0.2 + ty * 0.45 + (p - 0.98) * 6, home.z + 5.4 * fit * 0.46); this.haze.quaternion.copy(cam.quaternion);
    }
    L.uVig = lerp(0.12, 0.5, n); L.uRgb = 0.3; L.uBloom = lerp(0.05, 0.16, n); L.uExp = lerp(1.05, 1, n); this.sf = (this.sf || 0) + 1; this.vl.shadow.needsUpdate = this.sf % 2 === 1; st.hdr(this.void, cam, L, 0x000000);
  }
}
