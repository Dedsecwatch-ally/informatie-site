import * as THREE from 'three';
import { clamp, lerp, ss, damp, VERM } from './stage.js';
import { NOISE } from './glsl.js';
import { Voyage } from './voyage.js';

// Who we are: the journey (voyage.js), then the team portraits.
export class Who {
  constructor(stage) { this.stage = stage; this.ptr = new THREE.Vector2(); this.tilt = new THREE.Vector2(); this.ready = false; this.person = 0; this.mixT = 1; this.gU = { uPx: { value: 1 } }; }
  point(x, y) { this.ptr.set(x, y); this.voyage?.point(x, y); }
  async init() {
    const st = this.stage; this.cam = new THREE.PerspectiveCamera(32, 1, 0.1, 100); this.voyage = new Voyage(st);
    // the portraits download while the journey is being built, not after it
    const binsP = Promise.all([1, 2, 3, 4].map((i) => fetch(`./models/person-${i}.bin`).then((r) => r.arrayBuffer()))); binsP.catch(() => {}); await this.voyage.init();
    // Portraits
    const bins = await binsP; await new Promise((r) => setTimeout(r)); this.people = bins.map((b) => { const a = new Int16Array(b), n = a.length / 4, p = new Float32Array(n * 4); for (let i = 0; i < n; i++) { p[i * 4] = a[i * 4] / 16000; p[i * 4 + 1] = a[i * 4 + 1] / 16000; p[i * 4 + 2] = a[i * 4 + 2] / 16000; p[i * 4 + 3] = a[i * 4 + 3] / 32000; } return p; });
    const n = this.people[0].length / 4, tg = new THREE.BufferGeometry(), rr = new Float32Array(n * 4).map(() => Math.random()); tg.setAttribute('position', new THREE.BufferAttribute(new Float32Array(n * 3), 3)); this.aFrom = new THREE.BufferAttribute(this.people[0].slice(), 4); this.aTo = new THREE.BufferAttribute(this.people[0].slice(), 4); tg.setAttribute('aF', this.aFrom); tg.setAttribute('aT', this.aTo); tg.setAttribute('aR', new THREE.BufferAttribute(rr, 4));
    this.tU = { uTime: { value: 0 }, uM: { value: 1 }, uPx: this.gU.uPx, uIn: { value: 0 }, uVerm: { value: new THREE.Color(VERM) } }; this.team = new THREE.Scene(); const vs = (streak) => `attribute vec4 aF,aT,aR; uniform float uTime,uM,uPx,uIn; uniform vec3 uVerm; varying vec3 vC; ${NOISE}
      void main(){ float k=smoothstep(aR.x*.55,aR.x*.55+.45,uM); vec4 f=mix(aF,aT,step(.5,k)); float out_=sin(k*3.14159); vec3 p=f.xyz; float burst=max(out_,1.-smoothstep(aR.y*.5,aR.y*.5+.5,uIn)); p+=curl(p*1.3+uTime*.1)*burst*.5; p.y+=burst*(1.2+aR.z*2.6)*(aR.w>.5?1.:-.7);
      float rain=step(.84,aR.x); float ph=fract(aR.y+uTime*(.10+.18*aR.z)); p.y-=rain*ph*ph*(.9+aR.w*1.6); p.z+=rain*.06; p+=curl(p*2.2+uTime*.15)*.012; p.x+=step(.985,hash1(floor(uTime*8.)+floor(p.y*16.)))*.12;
      vec4 m=modelViewMatrix*vec4(p,1.); gl_Position=projectionMatrix*m; float li=f.w; gl_PointSize=uPx*(.9+1.3*li+rain*.6)*11./-m.z; float a=(.20+1.25*li*li)*(1.-burst*.65)*mix(1.,(1.-ph)*1.1,rain)*smoothstep(0.,.2,uIn); vC=mix(vec3(.88,.91,1.),uVerm*2.,step(.955,aR.z))*a; }`;
    this.pts = new THREE.Points(tg, new THREE.ShaderMaterial({ uniforms: this.tU, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, vertexShader: vs(), fragmentShader: `varying vec3 vC; void main(){ gl_FragColor=vec4(vC*smoothstep(.5,.15,length(gl_PointCoord-.5)),1.); }` })); this.pts.frustumCulled = false; this.team.add(this.pts);
    const sN = st.low ? 120 : 340, sg = new THREE.InstancedBufferGeometry().copy(new THREE.PlaneGeometry(1, 1)); sg.instanceCount = sN; sg.setAttribute('aR', new THREE.InstancedBufferAttribute(new Float32Array(sN * 4).map(() => Math.random()), 4));
    this.streaks = new THREE.Mesh(sg, new THREE.ShaderMaterial({ uniforms: this.tU, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, vertexShader: `attribute vec4 aR; uniform float uTime,uM,uIn; uniform vec3 uVerm; varying vec3 vC; varying vec2 vU; void main(){ float busy=1.+2.5*sin(uM*3.14159); float y=2.4-mod(aR.y*5.+uTime*(.25+aR.z*1.1)*busy,5.); vec3 p=vec3((aR.x-.5)*4.6,y,(aR.w-.5)*2.-.6); float L=.08+aR.z*.5; p+=position*vec3(.0045,L,1.); vU=uv; vC=mix(vec3(.5,.55,.7),uVerm*1.6,step(.88,aR.w))*(.12+.3*aR.z*aR.z)*uIn; gl_Position=projectionMatrix*modelViewMatrix*vec4(p,1.); }`, fragmentShader: `varying vec3 vC; varying vec2 vU; void main(){ gl_FragColor=vec4(vC*pow(max(1.-vU.y,0.),1.6),1.); }` })); this.streaks.frustumCulled = false; this.team.add(this.streaks);
    this.look = {}; this.ready = true; const tick = () => new Promise((r) => setTimeout(r)), V = this.voyage, quiet = { out: 0, spark: 1, lit: 0.5, sw: { x: 0, y: 0, w: 1 }, team: 0 };
    await st.renderer.compileAsync(this.team, this.cam).catch(() => {}); for (const v of [0, 1.4, 2.4, 3, 4.7]) { V.bang = 12; V.render({ ...quiet, v }, 0.016, v === 0); await tick(); } this.render({ ...quiet, v: 6, team: 1 }, 0.016); await tick();
    Object.assign(V, { bang: -1, word: 0, spin: 0, wave: 0 }); st.renderer.setRenderTarget(null); st.renderer.setClearColor(0, 1); st.renderer.clear();
  }
  show(i) { this.aFrom.array.set(this.people[this.person]); this.aTo.array.set(this.people[i]); this.aFrom.needsUpdate = this.aTo.needsUpdate = true; this.person = i; this.mixT = 0; }
  render(s, dt) {
    const st = this.stage, T = st.time, cam = this.cam, asp = st.w / st.h, port = asp < 1, L = this.look;
    if (s.team <= 0.001) { this.voyage.render(s, dt); return; }
    this.tilt.x = damp(this.tilt.x, this.ptr.x, 2.5, dt); this.tilt.y = damp(this.tilt.y, this.ptr.y, 2.5, dt); this.gU.uPx.value = st.dpr * (st.h / 900); cam.aspect = asp; Object.assign(L, { uFlash: 0, uGlitch: 0, uHalo: 0, uRgb: 0.6, uBloom: 0.4, uExp: 1, uVig: 0.6, uFade: 1 });
      this.mixT = Math.min(1, this.mixT + dt / 2.1); this.tU.uM.value = this.mixT; this.tU.uTime.value = T; this.tU.uIn.value = s.team; cam.fov = 32; cam.updateProjectionMatrix(); cam.position.set(this.tilt.x * 0.5, -0.1 + this.tilt.y * 0.2, port ? 8.4 : 5.6); cam.lookAt(0, port ? -0.75 : -0.22, 0); this.pts.rotation.y = this.tilt.x * 0.45 + Math.sin(T * 0.3) * 0.16 - 0.1; L.uBloom = 0.5; L.uRgb = 0.9; L.uGlitch = 0.2 * Math.sin(Math.PI * this.mixT); st.hdr(this.team, cam, L);
  }
}
