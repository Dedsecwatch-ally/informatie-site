import * as THREE from 'three';
import { clamp, lerp, ss, damp, noise3, VERM } from './stage.js';
import { NOISE, VN3, FS_VERT } from './glsl.js';
import { Surveyor } from './surveyor.js';
import { Lens } from './lens.js';

// One continuous journey, driven by v = scroll in viewport heights (0 to 6):
// 0-1 wordmark and big bang, 1-3.5 the planet and the beam, 3.5-6 lightning behind the two lines.
const hash = (x, y) => { const s = Math.sin(x * 127.1 + y * 311.7) * 43758.5453; return s - Math.floor(s); };
const vn = (x, y) => { const i = Math.floor(x), j = Math.floor(y), f = x - i, g = y - j, u = f * f * (3 - 2 * f), w = g * g * (3 - 2 * g); return lerp(lerp(hash(i, j), hash(i + 1, j), u), lerp(hash(i, j + 1), hash(i + 1, j + 1), u), w); };
const fbm = (x, y, o) => { let s = 0, a = 0.5; for (let i = 0; i < o; i++) { s += a * vn(x, y); x = x * 2.03 + 7; y = y * 2.03 - 3; a *= 0.5; } return s; };
const CRATERS = [[-7, -6, 2.6], [5.6, -3, 1.7], [3, -13, 4.4], [-4.4, 5, 1.5], [2.2, 7, 1.0], [-11, -18, 4], [8, 9, 1.8]];
const height = (x, z) => {
  const r = 1 - Math.abs(2 * fbm(x * 0.045 + 4, z * 0.045, 6) - 1), side = ss(6, 22, Math.abs(x) + fbm(z * 0.08, 3, 3) * 7 - 3), back = ss(-24, -58, z) * 0.55;
  let h = Math.pow(r, 2.4) * 13 * Math.max(side, back) + (fbm(x * 0.2, z * 0.2, 5) - 0.5) * 1.0 + (fbm(x * 1.1, z * 1.1, 4) - 0.5) * 0.16;
  for (const [cx, cz, R] of CRATERS) { const q = Math.hypot(x - cx, z - cz) / R; if (q < 1.8) h += (q < 1 ? (q * q - 1) * 0.26 : 0) * R + Math.exp(-((q - 1) ** 2) * 16) * 0.14 * R; } return h;
};
// Give the main thread back every few milliseconds while building.
let mark = 0; const breathe = async () => { if (performance.now() - mark > 9) { await new Promise((r) => setTimeout(r)); mark = performance.now(); } };
const V = (x, y, z) => new THREE.Vector3(x, y, z);

export class Voyage {
  constructor(stage) { this.stage = stage; this.ptr = new THREE.Vector2(9, 9); this.sp = new THREE.Vector2(9, 9); this.tilt = new THREE.Vector2(); this.swirl = 0; this.bang = -1; this.word = 0; this.look = {}; }
  point(x, y) { if (this.ptr.x < 5) this.swirl += (x - this.ptr.x) * 0.5; else this.sp.set(x, y); this.ptr.set(x, y); }

  async init() {
    const st = this.stage; this.cam = new THREE.PerspectiveCamera(38, 1, 0.1, 500); const sc = this.scene = new THREE.Scene(); sc.fog = new THREE.FogExp2('#0b0b0e', 0.016);
    mark = performance.now(); await this.cloud(sc); await this.planet(sc); await this.force(sc); await this.figure(sc); this.beam(sc); this.lens = new Lens(st); this.lightning(sc); await this.wordmark();
    await st.renderer.compileAsync(sc, this.cam).catch(() => {});
  }

  async cloud(sc) {
    const N = this.stage.low ? 50000 : 150000, P = new Float32Array(N * 3), R = new Float32Array(N * 4);
    for (let i = 0; i < N; i++) { if (i % 4000 === 0) await breathe(); const a = Math.random() * 6.2832, z = Math.random() * 2 - 1, q = Math.sqrt(1 - z * z), r = Math.pow(Math.random(), 0.62); P.set([Math.cos(a) * q * r, z * r, Math.sin(a) * q * r], i * 3); R.set([Math.random(), i < N * 0.2 ? 0.8 + Math.random() * 0.2 : Math.random() * 0.8, Math.random(), Math.random()], i * 4); } // the fifth that forms the core comes first
    this.nCore = Math.ceil(N * 0.2); const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(P, 3)); g.setAttribute('aR', new THREE.BufferAttribute(R, 4));
    const U = this.cU = { uTime: { value: 0 }, uB: { value: 0 }, uC: { value: V(0, 26, 0) }, uS: { value: 1 }, uBeam: { value: 0 }, uW: { value: 1 }, uPtr: { value: new THREE.Vector2(9, 9) }, uAsp: { value: 1 }, uSw: { value: 0 }, uPx: { value: 1 }, uI: { value: 1 }, uVx: { value: 0 }, uSpin: { value: 0 }, uVerm: { value: new THREE.Color(VERM) } };
    this.pts = new THREE.Points(g, new THREE.ShaderMaterial({ uniforms: U, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
      vertexShader: `attribute vec4 aR; uniform float uTime,uB,uS,uBeam,uW,uAsp,uSw,uPx,uI,uVx,uSpin; uniform vec3 uC,uVerm; uniform vec2 uPtr; varying vec3 vC; varying float vSoft; ${NOISE}
        mat2 rot(float a){ float c=cos(a),s=sin(a); return mat2(c,-s,s,c); }
        void main(){ float L=length(position), go=min(1.,uB*.8); vec3 d=position;
          // velocity field: two octaves of curl, advected outward by the blast
          vec3 c1=curl(d*1.55+vec3(0.,uTime*.045,uTime*.02)), c2=curl(d*4.2+c1*.35-vec3(uTime*.07,0.,0.));
          float out_=(1.-exp(-uB*(.55+2.7*aR.w)))*(1.+.55*exp(-uB*1.5)*sin(min(uB*2.6,3.1416)));
          vec3 p=d*out_+(c1*(.10+.24*L)+c2*.055)*go; p*=vec3(1.38,.74,1.)*10.5*uS;
          p.xz=rot(uTime*.035+uSw*(1.2-L)*1.4)*p.xz;
          vec3 w=uC+p;
          // the core: a third of the cloud, wound into a fast, lumpy, tilted vortex with trailing arms
          float vx=smoothstep(aR.w*.35,aR.w*.35+.65,uVx), keep=step(.80,aR.y), arm=step(.84,aR.z); if(vx>.001){ vec3 nd=position/max(L,1e-3); float rr=pow(L,.8); vec3 v=nd*rr*(.62+.38*sin(nd.x*4.+nd.y*5.-nd.z*3.+uTime*.6))+c1*.55+c2*.30; v.y*=.95; float al=fract(aR.w*5.+uTime*.05); vec3 av=vec3(cos(aR.x*6.2832),(aR.y-.90)*1.6,sin(aR.x*6.2832))*(.75+1.5*(1.-al)); av+=c2*.22; v=mix(v,av,arm); float q=length(v.xz); v.xz=rot(-uSpin*(1.25/(.45+q))+arm*(1.-al)*-1.6)*v.xz; v.yz=rot(.32+.12*sin(uTime*.31))*v.yz; v.xy=rot(.22*sin(uTime*.23))*v.xy; w=mix(w,uC+v*vec3(1.,1.04,1.)*1.72,vx); }
          // collapse into the beam
          float k=smoothstep(aR.z*.45,aR.z*.45+.55,uBeam); float a=aR.x*6.2832+uTime*(.25+aR.y*.5); float r=pow(aR.y,1.7)*uW; vec3 q=vec3(cos(a)*r,fract(aR.w+uTime*(.006+.02*aR.x))*38.-.4,sin(a)*r);
          w.xz=mix(w.xz,rot(k*(1.-k)*9.)*w.xz,step(.001,k)); w=mix(w,q,k*k*(3.-2.*k));
          vec4 m=viewMatrix*vec4(w,1.); gl_Position=projectionMatrix*m;
          vec2 n=gl_Position.xy/gl_Position.w, e=(n-uPtr)*vec2(uAsp,1.); float l=length(e); gl_Position.xy+=normalize(e+1e-4)/vec2(uAsp,1.)*smoothstep(0.,.10,l)*exp(-l*l*9.)*(.035+.11*aR.z)*gl_Position.w*(1.-k)*go;
          float big=step(.9986,aR.x), mid=step(.965,aR.x)*(1.-big); float s=mix(mix(.034+.05*aR.y*aR.y,.13,mid),.62,big)*mix(1.,.6,k)*mix(1.,uS,.55); s*=mix(1.,.35,big*k); s*=mix(1.,keep*(1.05+.5*aR.z-.45*big),vx*(1.-k));
          gl_PointSize=clamp(uPx*s*760./-m.z,uPx*.9,uPx*120.); vSoft=big;
          float b=mix(mix(.16+.34*aR.y,.9,mid),.17,big); vC=mix(vec3(.93,.93,.95),vec3(.50,.51,.53),smoothstep(.15,1.,L)); vC=mix(vC,uVerm*1.5,step(.965,aR.z)*.85); vC*=b*uI*(1.+2.*exp(-uB*2.2))*mix(1.,.42,k)*smoothstep(0.,.12,uB)*mix(1.,keep*(arm>.5?.75:mix(.48,1.05,smoothstep(.1,.9,L))*(.22+2.1*aR.x*aR.x*aR.x)*(.45+1.1*smoothstep(-.25,.75,c1.x+c2.y*.6)))*(1.-.5*big),vx*(1.-k)); if(keep<.5&&vx*(1.-k)>.999){ gl_Position=vec4(2.,2.,2.,1.); gl_PointSize=0.; } vC=mix(vC,vec3(dot(vC,vec3(.333)))*vec3(.94,1.02,1.04),vx*.7*(1.-step(.965,aR.z))); }`,
      fragmentShader: `varying vec3 vC; varying float vSoft; void main(){ float r=length(gl_PointCoord-.5); float a=mix(smoothstep(.5,.08,r),pow(max(1.-r*2.,0.),2.2)*1.5+smoothstep(.09,.05,r)*2.2,vSoft); gl_FragColor=vec4(vC*a,1.); }` })); this.pts.frustumCulled = false; this.pts.renderOrder = 4; sc.add(this.pts);
    // debris
    const g2 = new THREE.IcosahedronGeometry(1, 2), q = g2.attributes.position, v = V(0, 0, 0); for (let i = 0; i < q.count; i++) { v.fromBufferAttribute(q, i); const n = 0.45 + 0.95 * fbm(v.x * 1.4 + 9 + v.z, v.y * 1.6 + v.z * 1.9, 3); q.setXYZ(i, v.x * n, v.y * n * 0.72, v.z * n * 1.15); } g2.computeVertexNormals();
    const n = this.nRock = this.stage.low ? 70 : 210; this.rockMat = new THREE.MeshStandardMaterial({ color: '#9a9ca0', roughness: 0.9, flatShading: true, fog: false }); this.rocks = new THREE.InstancedMesh(g2, this.rockMat, n); this.rocks.frustumCulled = false; this.rockD = Array.from({ length: n }, (_, i) => ({ up: i < n * 0.55, l: Math.random(), a: Math.random() * 6.28, r: 2.7 + Math.random() * 6, s: 0.022 + Math.pow(Math.random(), 4) * 0.2, w: 0.03 + Math.random() * 0.05, x: Math.random() * 6, h: 4 + Math.random() * 7 })); this.rocks.castShadow = this.rocks.receiveShadow = true; sc.add(this.rocks);
  }

  async planet(sc) {
    const n = this.stage.low ? 200 : 340, G = new THREE.PlaneGeometry(150, 150, n, n); G.rotateX(-Math.PI / 2); const q = G.attributes.position; for (let i = 0; i < q.count; i++) { if (i % 300 === 0) await breathe(); q.setY(i, height(q.getX(i), q.getZ(i))); } await breathe(); G.computeVertexNormals(); await breathe();
    const hf = (m) => { m.onBeforeCompile = (s) => { s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vWp;').replace('#include <fog_vertex>', '#include <fog_vertex>\nvec4 wpH=vec4(transformed,1.);\n#ifdef USE_INSTANCING\nwpH=instanceMatrix*wpH;\n#endif\nvWp=(modelMatrix*wpH).xyz;'); s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec3 vWp;' + NOISE).replace('#include <normal_fragment_maps>', '#include <normal_fragment_maps>\n{ float dN=length(vWp-cameraPosition); vec3 gN=noised(vec3(vWp.x*.8,vWp.y*2.6,vWp.z*.8)).xyz*.34; if(dN<50.) gN+=noised(vec3(vWp.x*2.4,vWp.y*5.,vWp.z*2.4)).xyz*.30*smoothstep(50.,12.,dN); if(dN<26.) gN+=noised(vWp*9.).xyz*.15*smoothstep(26.,6.,dN); normal=normalize(normal-(viewMatrix*vec4(gN-.0,0.)).xyz*.55); }').replace('#include <fog_fragment>', '{ float dH=length(vWp-cameraPosition); float f1=1.-exp(-fogDensity*fogDensity*dH*dH); float low=exp(-max(vWp.y+.6,0.)*.55); float f2=(1.-exp(-dH*.030))*low; gl_FragColor.rgb=mix(gl_FragColor.rgb,fogColor*(1.+2.6*low),clamp(max(f1,f2),0.,1.)); }'); }; return m; };
    this.land = new THREE.Group(); sc.add(this.land); this.gMat = hf(new THREE.MeshStandardMaterial({ color: '#94989a', roughness: 1 })); const ground = new THREE.Mesh(G, this.gMat); ground.receiveShadow = true; this.land.add(ground);
    const sn = this.stage.low ? 140 : 460, sg = new THREE.DodecahedronGeometry(1, 0), st = new THREE.InstancedMesh(sg, hf(new THREE.MeshStandardMaterial({ color: '#8a8d8f', roughness: 1, flatShading: true })), sn), m = new THREE.Matrix4(), e = new THREE.Euler(), qq = new THREE.Quaternion(); for (let i = 0; i < sn; i++) { const a = Math.random() * 6.28, r = 1.8 + Math.pow(Math.random(), 0.8) * 26, x = Math.cos(a) * r, z = Math.sin(a) * r, s = 0.025 + Math.pow(Math.random(), 4) * (Math.abs(x) < 2.4 && z > -1 ? 0.08 : 0.42); m.compose(V(x, height(x, z) + s * 0.25, z), qq.setFromEuler(e.set(Math.random() * 6, Math.random() * 6, 0)), V(s, s * 0.75, s)); st.setMatrixAt(i, m); } st.frustumCulled = false; this.land.add(st);
    this.moon = new THREE.DirectionalLight('#dde6ea', 2.6); this.moon.position.set(-26, 13, -14); this.hemi = new THREE.HemisphereLight('#7c868c', '#0c0e10', 0.75); this.neb = new THREE.PointLight('#d6e4ea', 0, 70, 1.45); sc.add(this.moon, this.hemi, this.neb);
    const P = new Float32Array(2600 * 3); for (let i = 0; i < P.length; i += 3) { const a = Math.random() * 6.28, z = Math.random() * 1.2 - 0.2, q2 = Math.sqrt(Math.max(0, 1 - z * z)); P.set([Math.cos(a) * q2 * 300, z * 300, Math.sin(a) * q2 * 300], i); }
    this.stars = new THREE.Points(new THREE.BufferGeometry().setAttribute('position', new THREE.BufferAttribute(P, 3)), new THREE.PointsMaterial({ color: '#b9bccb', size: 1.5 * this.stage.dpr, sizeAttenuation: false, fog: false, transparent: true })); sc.add(this.stars);
  }

  // The core pushes down on the plain: dust races outward in a spiral, smoke rolls, pebbles lift and fly.
  async force(sc) {
    const n = 192, span = 64, D = new Uint16Array(n * n), H = new Float32Array(n * n); for (let j = 0; j < n; j++) { if (j % 4 === 0) await breathe(); for (let i = 0; i < n; i++) { const hh = height((i / (n - 1) - 0.5) * span, (j / (n - 1) - 0.5) * span); H[j * n + i] = hh; D[j * n + i] = THREE.DataUtils.toHalfFloat(hh); } }
    this.gy = (x, z) => { const u = clamp((x / span + 0.5) * (n - 1), 0, n - 1.001), w = clamp((z / span + 0.5) * (n - 1), 0, n - 1.001), i = u | 0, j = w | 0, a = u - i, b = w - j, k = j * n + i; return (H[k] * (1 - a) + H[k + 1] * a) * (1 - b) + (H[k + n] * (1 - a) + H[k + n + 1] * a) * b; };
    const tex = new THREE.DataTexture(D, n, n, THREE.RedFormat, THREE.HalfFloatType); tex.minFilter = tex.magFilter = THREE.LinearFilter; tex.needsUpdate = true;
    const U = this.fU = { uN3: { value: noise3() }, uH: { value: tex }, uTime: { value: 0 }, uT: { value: 0 }, uSpin: { value: 0 }, uF: { value: 1 }, uA: { value: 0 }, uWave: { value: 0 }, uWaveA: { value: 0 }, uPx: this.cU.uPx };
    const ground = `uniform sampler2D uH; float gy(vec2 p){ return texture2D(uH,p/${span}.+.5).r; }`;
    const N = this.stage.low ? 7000 : 26000, R = new Float32Array(N * 4).map(() => Math.random()), g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(N * 3), 3)); g.setAttribute('aR', new THREE.BufferAttribute(R, 4));
    this.grit = new THREE.Points(g, new THREE.ShaderMaterial({ uniforms: U, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, vertexShader: `attribute vec4 aR; uniform float uTime,uT,uSpin,uF,uA,uWave,uWaveA,uPx; varying float vA; ${ground} ${NOISE}
      void main(){ float life=fract(aR.x+uT*(.045+.10*aR.y)); float r=.7+pow(life,.72)*(5.+19.*aR.z*aR.z); float a=aR.w*6.2832-life*(2.3-.9*aR.z)-uSpin*.10; vec2 q=vec2(cos(a),sin(a))*r; float wv=exp(-pow((r-uWave)*.75,2.))*uWaveA;
        vec3 t=curl(vec3(q*.42,uTime*.25+aR.y*3.)); q+=t.xz*(.12+.05*r)*uF; float lift=.03+pow(aR.y,5.)*(.5+2.6*life)*uF+wv*(.15+.9*aR.z*aR.y); vec3 p=vec3(q.x,gy(q)+lift+max(t.y,0.)*.16*uF,q.y);
        vec4 m=viewMatrix*vec4(p,1.); gl_Position=projectionMatrix*m; float s=.020+.062*aR.z*aR.z*aR.y; gl_PointSize=clamp(uPx*s*900./-m.z,uPx*.8,uPx*14.); vA=pow(sin(3.14159*life),.8)*(.22+.95*exp(-r*.10)+wv*1.5)*uA*smoothstep(.4,2.2,-m.z); }`, fragmentShader: 'varying float vA; void main(){ gl_FragColor=vec4(vec3(.82,.87,.90)*smoothstep(.5,.1,length(gl_PointCoord-.5))*vA,1.); }' })); this.grit.frustumCulled = false; this.grit.renderOrder = 3; sc.add(this.grit);
    const M = this.stage.low ? 36 : 110, pg = new THREE.InstancedBufferGeometry().copy(new THREE.PlaneGeometry(1, 1)); pg.instanceCount = M; pg.setAttribute('aR', new THREE.InstancedBufferAttribute(new Float32Array(M * 4).map(() => Math.random()), 4));
    this.smoke = new THREE.Mesh(pg, new THREE.ShaderMaterial({ uniforms: U, transparent: true, depthWrite: false, vertexShader: `attribute vec4 aR; uniform float uT,uSpin,uA,uWave,uWaveA; varying vec2 vU; varying float vA,vS,vL; ${ground}
      void main(){ float life=fract(aR.x+uT*(.016+.020*aR.y)); float r=2.6+pow(life,.8)*(7.+8.*aR.z); float a=aR.w*6.2832-life*1.5-uSpin*.04; vec2 q=vec2(cos(a),sin(a))*r; float s=(1.3+3.4*life)*(.7+.7*aR.y); float wv=exp(-pow((r-uWave)*.4,2.))*uWaveA; vec3 c=vec3(q.x,gy(q)+s*.16+wv*.35,q.y); vec4 m=viewMatrix*vec4(c,1.); m.xy+=position.xy*vec2(s*1.7,s*.72); gl_Position=projectionMatrix*m; vec4 nz=projectionMatrix*vec4(m.xy,min(m.z+s*.8,-.3),1.); gl_Position.z=nz.z/nz.w*gl_Position.w; vU=uv; vS=aR.x*37.; vL=exp(-r*.085); vA=sin(3.14159*life)*(.15+wv*.24)*uA*smoothstep(2.5,6.5,-m.z); }`, fragmentShader: `uniform float uTime; varying vec2 vU; varying float vA,vS,vL; ${VN3} void main(){ vec2 p=vU-.5; float m=smoothstep(.5,.06,length(p*vec2(1.,1.15))); if(m*vA<.0012) discard; float n=vn3(vec3(p*3.2+vS,uTime*.16+vS))*.62+vn3(vec3(p*7.5-vS,uTime*.22))*.38; float a=m*smoothstep(.30,.78,n)*smoothstep(-.5,-.12,p.y); gl_FragColor=vec4(mix(vec3(.05,.054,.06),vec3(.62,.68,.70),vL),a*vA*2.2); }` })); this.smoke.frustumCulled = false; this.smoke.renderOrder = 2; sc.add(this.smoke);
    // a soft halo around the core
    this.hU = { uA: { value: 0 }, uC: this.cU.uC }; this.halo = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), new THREE.ShaderMaterial({ uniforms: this.hU, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, vertexShader: 'uniform vec3 uC; varying vec2 vU; void main(){ vU=uv-.5; vec4 m=viewMatrix*vec4(uC,1.); m.xy+=position.xy*15.; gl_Position=projectionMatrix*m; }', fragmentShader: 'uniform float uA; varying vec2 vU; void main(){ float r=length(vU)*2.; float a=exp(-r*r*34.)*.62+exp(-r*r*12.)*.16+exp(-r*4.2)*.15; gl_FragColor=vec4(vec3(.80,.90,.94)*a*smoothstep(1.,.5,r)*uA,1.); }' })); this.halo.frustumCulled = false; this.halo.renderOrder = 3; sc.add(this.halo);
  }

  async figure(sc) {
    const y = this.y0 = height(0, 0); this.man = await new Surveyor(this.stage.env, { lite: true }).load(); this.man.pose = 'look'; this.man.root.position.set(0, y + 0.93, 0); this.man.root.scale.setScalar(0.86); this.man.root.rotation.y = -0.4; sc.add(this.man.root);
    this.manMats = []; this.man.root.traverse((o) => { if (o.isMesh) this.manMats.push([o.material, o.material.envMapIntensity]); });
    const s = this.spot = new THREE.SpotLight('#ffffff', 0, 80, 0.06, 0.8, 0); s.position.set(0, 40, 0); s.target.position.set(0, y, 0); s.castShadow = true; s.shadow.autoUpdate = false; s.shadow.mapSize.set(1024, 1024); sc.add(s, s.target);
  }

  // A tapered shaft of light through dust: the source just past the top of the frame, the cone, its pool, motes and drifting rock.
  beam(sc) {
    const still = this.still = matchMedia('(prefers-reduced-motion: reduce)').matches, low = this.stage.low, add = { transparent: true, depthWrite: false, blending: THREE.AdditiveBlending };
    const U = this.bU = { uN3: { value: noise3() }, uTime: { value: 0 }, uI: { value: 0 }, uPx: this.cU.uPx, uBw: { value: 1 }, uTop: { value: 20 }, uCol: { value: new THREE.Color('#EEF2F7') } };
    this.cone = new THREE.Mesh(new THREE.CylinderGeometry(0.34, 1, 1, 96, 1, true).translate(0, 0.5, 0), new THREE.ShaderMaterial({ ...add, uniforms: U, side: THREE.DoubleSide,
      vertexShader: 'varying vec3 vP,vN,vV; uniform float uTop; void main(){ vP=vec3(position.x,position.y*uTop,position.z); vec4 m=modelViewMatrix*vec4(position,1.); vN=normalMatrix*normal; vV=-m.xyz; gl_Position=projectionMatrix*m; }',
      fragmentShader: `varying vec3 vP,vN,vV; uniform float uTime,uI,uTop; uniform vec3 uCol; ${VN3} void main(){ float e=abs(dot(normalize(vN),normalize(vV))), h=clamp(vP.y/uTop,0.,1.), a=atan(vP.z,vP.x);
        float core=smoothstep(0.,1.,pow(max(e,0.),2.2))+.6*pow(max(e,0.),10.); vec3 q=vec3(cos(a)*1.3,vP.y*.16-uTime*.10,sin(a)*1.3); float dens=.42+.80*vn3(q)+.34*vn3(q*2.7+vec3(uTime*.05,uTime*.13,3.))*vn3(vec3(cos(a)*5.,uTime*.10,sin(a)*5.));
        float fade=mix(.50,1.55,pow(h,1.15)), foot=mix(.12,1.,smoothstep(.6,5.5,vP.y)); gl_FragColor=vec4(uCol*core*dens*fade*.8*uI*foot*smoothstep(0.,.5,vP.y),1.); }` })); this.cone.position.y = this.y0 - 0.2; this.cone.renderOrder = 5; sc.add(this.cone);
    // the source: a hot point, far brighter than anything the film can hold
    this.sU = { uI: { value: 0 }, uCol: U.uCol }; this.src = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), new THREE.ShaderMaterial({ ...add, uniforms: this.sU, toneMapped: false, depthTest: false, vertexShader: 'varying vec2 vU; void main(){ vU=uv-.5; vec4 m=modelViewMatrix*vec4(0.,0.,0.,1.); m.xy+=position.xy*length(modelMatrix[0].xyz); gl_Position=projectionMatrix*m; }', fragmentShader: 'uniform float uI; uniform vec3 uCol; varying vec2 vU; void main(){ float r=length(vU)*2.; float c=smoothstep(.30,.08,r)*20.+exp(-r*r*26.)*3.2+exp(-r*7.)*.5; gl_FragColor=vec4(uCol*c*smoothstep(1.,.6,r)*uI,1.); }' })); this.src.frustumCulled = false; this.src.renderOrder = 7; sc.add(this.src);
    // the pool on the ground, following the terrain
    const pg = new THREE.PlaneGeometry(13, 13, 64, 64).rotateX(-Math.PI / 2), pp = pg.attributes.position; for (let i = 0; i < pp.count; i++) pp.setY(i, this.gy(pp.getX(i), pp.getZ(i)) + 0.05); this.pU = { uI: { value: 0 }, uR: { value: 1 }, uTime: U.uTime, uN3: U.uN3, uCol: U.uCol };
    this.pool = new THREE.Mesh(pg, new THREE.ShaderMaterial({ ...add, uniforms: this.pU, polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -4, vertexShader: 'varying vec2 vQ; void main(){ vQ=position.xz; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.); }', fragmentShader: `varying vec2 vQ; uniform float uI,uR,uTime; uniform vec3 uCol; ${VN3} void main(){ float r=length(vQ)/uR; float g=exp(-r*r*1.7)*.55+exp(-r*1.25)*.30; g*=.62+.55*vn3(vec3(vQ*1.4,uTime*.05)); gl_FragColor=vec4(uCol*g*uI*smoothstep(6.5,4.,length(vQ)),1.); }` })); this.pool.renderOrder = 1; this.land.add(this.pool);
    this.rimL = new THREE.PointLight('#EEF2F7', 0, 16, 1.5); this.rimL.position.set(0, this.y0 + 3.4, -0.9); sc.add(this.rimL);
    // motes: bright inside the cone, almost nothing outside it
    const D = low ? 700 : 2000, R = new Float32Array(D * 4).map(() => Math.random()), dg = new THREE.BufferGeometry(); dg.setAttribute('position', new THREE.BufferAttribute(new Float32Array(D * 3), 3)); dg.setAttribute('aR', new THREE.BufferAttribute(R, 4));
    this.dust = new THREE.Points(dg, new THREE.ShaderMaterial({ ...add, uniforms: U, vertexShader: 'attribute vec4 aR; uniform float uTime,uPx,uBw,uTop; varying float v; void main(){ float H=min(uTop,17.); float y=mod(aR.y*H+uTime*(.10+.28*aR.w),H); float a=aR.x*6.2832+uTime*(.03+.07*aR.z)*(aR.w>.5?1.:-1.); float rr=pow(aR.z,.75)*4.6*(.35+.65*aR.w); vec3 p=vec3(cos(a)*rr+sin(uTime*.35+aR.x*40.)*.16,y,sin(a)*rr+cos(uTime*.29+aR.y*40.)*.16); float edge=uBw*mix(1.,.34,clamp(y/uTop,0.,1.)); float in_=smoothstep(edge*1.15,edge*.55,length(p.xz)); v=(in_*1.5+.05*(1.-in_))*smoothstep(H,H*.6,y)*smoothstep(0.,.5,y)*(.35+.65*aR.x); vec4 m=modelViewMatrix*vec4(p,1.); gl_PointSize=uPx*(14.+30.*aR.w*aR.w)*(.6+.6*in_)/-m.z; gl_Position=projectionMatrix*m; }', fragmentShader: 'uniform float uI; uniform vec3 uCol; varying float v; void main(){ gl_FragColor=vec4(uCol*smoothstep(.5,.08,length(gl_PointCoord-.5))*v*min(uI*1.4,1.),1.); }' })); this.dust.position.y = this.y0; this.dust.frustumCulled = false; this.dust.renderOrder = 6; sc.add(this.dust);
    const n = this.nFrag = 9; this.fragMat = new THREE.MeshStandardMaterial({ color: '#8f9498', roughness: 0.95, flatShading: true, fog: false }); this.frags = new THREE.InstancedMesh(this.rocks.geometry, this.fragMat, n); this.frags.frustumCulled = false; this.fragD = Array.from({ length: n }, (_, i) => ({ a: (i / n) * 6.283 + (i % 2) * 0.5, r: 1.7 + ((i * 1.7) % 2.6), y: 1.5 + ((i * 2.3) % 6.4), s: 0.10 + ((i * 0.37) % 1) * 0.16, w: 0.06 + (i % 3) * 0.03 })); sc.add(this.frags); this.light = V(0, 20, 0); this.foot = V(0, this.y0, 0); this.lensP = {};
  }

  lightning(sc) {
    const U = this.lU = { uN3: { value: noise3() }, uTime: { value: 0 }, uAsp: { value: 1 }, uA: { value: 0 }, uG: { value: 0 }, uX: { value: 0.5 }, uSpark: { value: 0 }, uTravel: { value: 0 } };
    this.bolt = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), new THREE.ShaderMaterial({ uniforms: U, depthTest: false, depthWrite: false, transparent: true, blending: THREE.AdditiveBlending, vertexShader: 'varying vec2 vUv; void main(){ vUv=uv; gl_Position=vec4(position.xy,0.,1.); }',
      fragmentShader: `varying vec2 vUv; uniform float uTime,uAsp,uA,uG,uX,uSpark,uTravel; float hash1(float n){ return fract(sin(n)*43758.5453); } float hash2(vec2 p){ return fract(sin(dot(p,vec2(127.1,311.7)))*43758.5453); } ${VN3}
        vec2 h22(vec2 p){ return fract(sin(vec2(dot(p,vec2(127.1,311.7)),dot(p,vec2(269.5,183.3))))*43758.5453); }
        // distance to the nearest Voronoi edge, plus a cell id for flicker
        vec2 vor(vec2 x){ vec2 n=floor(x),f=fract(x),mg=vec2(0.),mr=vec2(0.); vec2 R[25]; float md=8.; for(int j=-2;j<=2;j++)for(int i=-2;i<=2;i++){ vec2 g=vec2(float(i),float(j)),o=.5+.42*sin(uTime*.35+6.2831*h22(n+g)),r=g+o-f; R[(j+2)*5+i+2]=r; float d=dot(r,r); if(d<md){ md=d; mr=r; mg=g; } } md=8.; for(int k=0;k<25;k++){ vec2 q=R[k]-mr; float l=dot(q,q); if(l>.00001) md=min(md,dot(.5*(mr+R[k]),q)*inversesqrt(l)); } return vec2(md,hash2(n+mg)); }
        void main(){ vec3 c=vec3(0.); float y=vUv.y; float glow=exp(-length((vUv-vec2(.5,-.04))*vec2(uAsp*.75,1.9))*5.); c+=vec3(.62,.66,.78)*glow*uG*.34;
          if(uA>.002){ vec2 p=vec2((vUv.x-.5)*uAsp+uTravel,y); float mask=mix(1.,.72,smoothstep(.30,.80,y+.14*(vn3(vec3(p*2.,uTime*.1))-.5)))*smoothstep(-.02,.06,y)*smoothstep(1.02,.94,y); if(mask<.0015){ gl_FragColor=vec4(c,1.); return; } vec2 wq=p*3.1; float t=uTime*.16; vec2 wp=vec2(vn3(vec3(wq,t)),vn3(vec3(wq+17.,t)))-.5; vec2 wf=vec2(vn3(vec3(p*13.,t*2.)),vn3(vec3(p*13.+9.,t*2.)))-.5;
            float crawl=smoothstep(.36,.72,vn3(vec3(p*1.5-vec2(uTime*.10,0.),uTime*.22))), near=exp(-pow((vUv.x-uX)*uAsp/.34,2.))*smoothstep(.72,.30,y); vec2 a=vor(p*vec2(1.7,2.7)+wp*1.5+wf*.28), b=vec2(8.,0.); if(crawl+near*uSpark>.002) b=vor(p*vec2(4.1,6.0)+wp*2.2+wf*.5+40.);
            float T=floor(uTime*11.); float fa=.35+.65*step(.45,hash1(floor(a.y*97.)+T*.37)); float fb=step(.62,hash1(floor(b.y*61.)+T*.53));
            float la=.0042/(a.x+.0022)*fa, lb=.0024/(b.x+.0030)*fb*.75; float lit=.30+.45*crawl+2.1*near*uSpark;
            float e=(la*(.25+crawl)+lb*(crawl+near*uSpark))*lit*mask; c+=mix(vec3(.70,.75,1.),vec3(1.,.36,.20),smoothstep(.55,.95,b.y)*.8)*e*uA; c+=vec3(.45,.5,.75)*near*uSpark*mask*.05*uA; }
          gl_FragColor=vec4(c,1.); }` })); this.bolt.frustumCulled = false; this.boltSrc = this.bolt.material; this.boltTex = { t: { value: null } }; this.bolt.material = new THREE.ShaderMaterial({ depthTest: false, depthWrite: false, transparent: true, blending: THREE.AdditiveBlending, uniforms: this.boltTex, vertexShader: FS_VERT, fragmentShader: 'varying vec2 vUv; uniform sampler2D t; void main(){ gl_FragColor=vec4(texture2D(t,vUv).rgb,1.); }' }); this.boltSrc.blending = THREE.NoBlending; this.bolt.renderOrder = 9; sc.add(this.bolt);
  }

  // The wordmark is a sheet of cloth carrying the letters; it lives in CSS pixels over the scene.
  async wordmark() {
    const F = '"Inter Variable"'; await Promise.race([document.fonts.load(`700 200px ${F}`), new Promise((r) => setTimeout(r, 2500))]).catch(() => {});
    const c = document.createElement('canvas'); c.width = 4096; c.height = 900; const x = c.getContext('2d'); x.font = `700 700px ${F}, sans-serif`; if ('letterSpacing' in x) x.letterSpacing = '-38px'; const w0 = x.measureText('INFORMATIE').width, fs = (700 * 4040) / w0; x.font = `700 ${fs}px ${F}, sans-serif`; if ('letterSpacing' in x) x.letterSpacing = `${(-38 * fs) / 700}px`; x.fillStyle = '#fff'; x.textBaseline = 'alphabetic'; const m = x.measureText('INFORMATIE'); c.height = 900; x.font = `700 ${fs}px ${F}, sans-serif`; if ('letterSpacing' in x) x.letterSpacing = `${(-38 * fs) / 700}px`; x.fillStyle = '#fff'; const cap = m.actualBoundingBoxAscent; this.capH = cap; x.fillText('INFORMATIE', 28 + m.actualBoundingBoxLeft, 450 + cap / 2);
    const t = new THREE.CanvasTexture(c); t.anisotropy = 8; this.wAsp = 4096 / 900; this.capFrac = cap / 900;
    const U = this.wU = { uTex: { value: t }, uW: { value: 1 }, uH: { value: 1 }, uY: { value: 0 }, uIn: { value: 0 }, uOut: { value: 0 }, uTo: { value: V(0, 0, 1) }, uFade: { value: 1 }, uVW: { value: 1 }, uVerm: { value: new THREE.Color(VERM) } };
    this.wMesh = new THREE.Mesh(new THREE.PlaneGeometry(1, 1, 220, 28), new THREE.ShaderMaterial({ uniforms: U, transparent: true, depthTest: false, depthWrite: false, side: THREE.DoubleSide,
      vertexShader: `uniform float uW,uH,uY,uIn,uOut,uVW; uniform vec3 uTo; varying vec2 vUv; varying float vO,vSh;
        vec3 sheet(vec2 u){ float a=u.x-.5,b=u.y-.5; vec3 p=vec3(a*uW,b*uH+uY,0.);
          // arriving: a stretched ribbon unrolls from behind the blast and snaps flat
          float q=clamp((uIn-u.x*.34)/.66,0.,1.); q=1.-pow(1.-q,4.); float k=1.-q; float tw=k*(2.5+u.x*2.2); vec3 r; r.x=a*uW*(1.+k*1.15)+b*uH*k*2.3-k*k*uW*.16; float by=b*uH*(1.+k*.9); r.y=uY*q+by*cos(tw)+sin(u.x*4.6+k*3.6)*uH*k*1.25+k*k*uH*1.1; r.z=by*sin(tw)*1.6+sin(u.x*3.1-k*2.)*uW*.20*k-k*k*uW*.45; p=mix(p,r,step(.0001,k));
          // leaving: bends back, stretches and thins into one stroke under the headline
          float o=clamp((uOut-(1.-u.x)*.30)/.70,0.,1.); o=o*o*(3.-2.*o); float bell=sin(3.14159*o); float th=mix(uH,16.,smoothstep(.08,.86,o)); float tp=sin(3.14159*clamp(u.x*.94+.03,0.,1.)); th=mix(th,11.*pow(max(tp,0.),.5),smoothstep(.75,1.,o));
          vec3 s=vec3(uTo.x+u.x*uTo.z*1.22,uTo.y-3.-5.*sin(u.x*3.14159)+pow(u.x,7.)*16.,0.); vec3 base=mix(vec3(a*uW,uY,0.),s,o); base.x+=bell*(a*uW*.55+uW*.06); base.y+=bell*(sin(u.x*4.4+1.2+o*2.4)*uH*1.05+uH*.25); base.z+=bell*(cos(u.x*3.4+.5)*uW*.15-uW*.04); float tz=bell*(1.7+u.x*1.8); vec3 l=base+vec3(b*th*bell*1.5,b*th*cos(tz),b*th*sin(tz)*1.3); return mix(p,l,step(.0001,uOut)); }
        void main(){ vUv=uv; float o=clamp((uOut-(1.-uv.x)*.30)/.70,0.,1.); vO=o*o*(3.-2.*o); vec3 p=sheet(uv),dx=sheet(uv+vec2(.004,0.))-p,dy=sheet(uv+vec2(0.,.02))-p; vec3 n=normalize(cross(dx,dy)+vec3(0.,0.,1e-4)); vSh=abs(n.z); gl_Position=projectionMatrix*modelViewMatrix*vec4(p,1.); }`,
      fragmentShader: `uniform sampler2D uTex; uniform float uIn,uFade; uniform vec3 uVerm; varying vec2 vUv; varying float vO,vSh; void main(){ float t=texture2D(uTex,vUv).a; float ends=smoothstep(0.,.02,vUv.x)*smoothstep(1.,.97,vUv.x); float band=smoothstep(0.,.18,vUv.y)*smoothstep(1.,.82,vUv.y); float a=mix(t,ends*band,smoothstep(.42,.82,vO)); vec3 c=mix(vec3(mix(.55,1.,vSh)),vec3(1.),smoothstep(.3,.8,vO)); c=mix(c,uVerm,smoothstep(.75,1.,vO)); gl_FragColor=vec4(c,a*uFade*smoothstep(0.,.18,uIn)); }` })); this.wMesh.frustumCulled = false;
    this.wScene = new THREE.Scene(); this.wScene.add(this.wMesh); this.wCam = new THREE.PerspectiveCamera(35, 1, 10, 12000);
  }

  render(s, dt, mark = true) {
    const st = this.stage, T = st.time, v = s.v, cam = this.cam, asp = st.w / st.h, port = asp < 1, L = this.look, C = this.cU, E = (a, b) => ss(a, b, v);
    if (this.bang < 0) { const c = document.documentElement.classList; if (v > 0.25) { this.bang = 12; this.word = 1; } else if (!c.contains('loading') && !c.contains('arriving')) this.bang = 0; } else this.bang += dt;
    const bang = Math.max(0, this.bang); if (this.bang >= 0.25) this.word = Math.min(1, this.word + dt / 2.1); if (v > 0.25 && this.bang >= 0) this.word = Math.max(this.word, ss(0.25, 0.4, v));
    this.tilt.x = damp(this.tilt.x, this.ptr.x > 5 ? 0 : this.ptr.x, 2.2, dt); this.tilt.y = damp(this.tilt.y, this.ptr.x > 5 ? 0 : this.ptr.y, 2.2, dt); this.sp.x = damp(this.sp.x, this.ptr.x, 7, dt); this.sp.y = damp(this.sp.y, this.ptr.y, 7, dt); this.swirl = damp(this.swirl, 0, 0.35, dt); this.swA = damp(this.swA || 0, clamp(this.swirl, -1.4, 1.4), 3, dt);

    // camera: look up at the blast, tilt down to the plain, then pull back and up
    const down = E(0.12, 1.15), back = E(1.55, 3.35), drop = E(3.1, 3.85), pos = this._p ||= V(0, 0, 0), tgt = this._t ||= V(0, 0, 0), far = port ? 1.35 : 1;
    pos.set(0, lerp(4, 2.7, down), lerp(24, 15.5, down) * far); tgt.set(0, lerp(22.6, 2.75, down), 0); pos.y = lerp(pos.y, 11.5, back); pos.z = lerp(pos.z, 40 * far, back); tgt.y = lerp(tgt.y, 6.4, back); tgt.y += drop * 9;
    cam.aspect = asp; cam.fov = port ? 50 : 38; cam.position.copy(pos); cam.lookAt(tgt); cam.updateMatrixWorld(); cam.updateProjectionMatrix(); { const q = this._lq ||= V(0, 0, 0); q.set(0, 1.012, 0.5).unproject(cam).sub(cam.position); const k = -cam.position.z / q.z; this.light.set(0, Math.max(this.y0 + 6, cam.position.y + q.y * k), 0); } cam.rotateY((-this.tilt.x * 2 * Math.PI) / 180); cam.rotateX((this.tilt.y * 2 * Math.PI) / 180); cam.updateProjectionMatrix(); cam.updateMatrixWorld();

    // cloud, nebula, beam
    const beam = E(1.5, 2.75), I = E(1.75, 3.1), off = 1 - E(3.12, 3.55), dark = E(2.3, 3.3); C.uTime.value = T; C.uB.value = bang; C.uC.value.set(0, lerp(25.8, 5.35, down), lerp(0, -0.2, down)); C.uS.value = lerp(1, 0.42, down) * (port ? 0.8 : 1); C.uBeam.value = beam; C.uW.value = lerp(1.5, 0.32, I); C.uPtr.value.copy(this.sp); C.uAsp.value = asp; C.uSw.value = this.swA; C.uPx.value = st.dpr * (st.h / 900); C.uI.value = lerp(1, 0.8, down) * off; this.pts.visible = off > 0.001; this.pts.geometry.setDrawRange(0, C.uVx.value >= 1 && beam <= 0 ? this.nCore : Infinity);
    // force: a steady spin with gusts, stirred further by the cursor
    const vx = E(0.5, 1.3), gust = 0.5 + 0.5 * Math.sin(T * 0.7) * Math.sin(T * 0.31 + 1), F = this.F = damp(this.F ?? 1, (0.75 + gust * 0.55 + Math.min(1, Math.abs(this.swirl)) * 1.1) * (1 + beam * 0.8), 2.5, dt); this.spin = (this.spin || 0) + dt * (0.55 + F * 0.55) * (1 + beam * 2.2); this.dT = (this.dT || 0) + dt * (0.45 + F * 0.75);
    C.uVx.value = vx; C.uSpin.value = this.spin; const fa = E(0.85, 1.4) * (1 - E(2.5, 3.15)), f = this.fU; this.wave = (this.wave ?? 0) + dt * (4.2 + F * 2); if (this.wave > 34) this.wave = 0; f.uTime.value = T; f.uT.value = this.dT; f.uSpin.value = this.spin; f.uF.value = F; f.uA.value = fa; f.uWave.value = this.wave; f.uWaveA.value = ss(0, 2.5, this.wave) * (1 - ss(13, 24, this.wave)); this.grit.visible = this.smoke.visible = fa > 0.002;
    this.hU.uA.value = vx * (1 - beam) * (0.85 + 0.15 * gust); this.halo.visible = this.hU.uA.value > 0.002;
    const rk = E(0.7, 1.3) * (1 - E(2.3, 3.0)); this.rocks.visible = rk > 0.01; if (this.rocks.visible) {
      const m = this._m ||= new THREE.Matrix4(), q = this._q ||= new THREE.Quaternion(), e = this._e ||= new THREE.Euler(), pp = this._pp ||= V(0, 0, 0), sc = this._s ||= V(1, 1, 1);
      this.rockD.forEach((d, i) => {
        d.l += dt * d.w * (0.5 + F * 0.9) * (d.up ? 1 : 2.2); if (d.l > 1) { d.l = 0; d.a = Math.random() * 6.28; } const l = d.l; let x, y, z, r;
        if (d.up) { r = d.r * (0.8 + 0.75 * l); const a = d.a - l * 4.2 / (0.6 + d.r * 0.12); x = Math.cos(a) * r; z = Math.sin(a) * r * 0.85; y = this.gy(x, z) + 0.06 + l * l * d.h + Math.sin(T * 1.1 + d.x) * 0.08 * l; }
        else { r = 1.9 + Math.pow(l, 0.75) * (6 + d.r * 1.6); const a = d.a - l * 1.5; x = Math.cos(a) * r; z = Math.sin(a) * r; y = this.gy(x, z) + 0.04 + Math.abs(Math.sin(l * 17 + d.x)) * (0.12 + d.r * 0.07) * (1 - l) * F; }
        const fade = Math.min(1, l * 9) * Math.min(1, (1 - l) * 6); m.compose(pp.set(x, y, z), q.setFromEuler(e.set(T * (0.5 + d.w * 12) + d.x, T * (0.3 + d.w * 9), d.x)), sc.setScalar(Math.max(0.0001, d.s * rk * fade * (d.up ? 1 : 0.6)))); this.rocks.setMatrixAt(i, m);
      }); this.rocks.instanceMatrix.needsUpdate = true;
    }
    const bT = this.still ? 8 : T, flick = this.still ? 1 : 1 + 0.04 * Math.sin((T * Math.PI * 2) / 6), lw = this.lw = E(1.5, 2.35) * off;
    this.bU.uTime.value = bT; this.bU.uI.value = (0.05 + I * 0.62) * Math.max(E(0.9, 1.35) * 0.34, E(1.5, 2.1)) * off * flick; const bw = lerp(1.9, 0.62, I) * lerp(1, 1.5, back * 0.4), bh = this.light.y - this.cone.position.y; this.bU.uBw.value = bw; this.bU.uTop.value = bh; this.cone.scale.set(bw, bh, bw); this.cone.visible = this.dust.visible = this.bU.uI.value > 0.002;
    this.src.visible = this.pool.visible = this.frags.visible = lw > 0.004; this.sU.uI.value = Math.pow(lw, 2.5) * (0.45 + 0.55 * I) * flick; this.src.position.copy(this.light); this.src.scale.setScalar(0.26 * 2 * this.cam.position.distanceTo(this.light) * Math.tan((cam.fov * Math.PI) / 360)); this.pU.uI.value = lw * (0.22 + 0.5 * I) * flick; this.pU.uR.value = 1.1 + bw * 0.9; this.rimL.intensity = lw * (5 + 11 * I) * flick; this.rimL.position.y = this.y0 + 3.4 - drop * 5;
    if (this.frags.visible) { const m = this._m ||= new THREE.Matrix4(), q = this._q ||= new THREE.Quaternion(), e = this._e ||= new THREE.Euler(), pp = this._pp ||= V(0, 0, 0), sc = this._s ||= V(1, 1, 1); this.fragD.forEach((d, i) => { const a = d.a + bT * d.w * 0.35; m.compose(pp.set(Math.cos(a) * d.r, this.y0 + d.y + Math.sin(bT * 0.4 + i) * 0.12, Math.sin(a) * d.r), q.setFromEuler(e.set(bT * d.w * 1.3 + i, bT * d.w + i * 2, i)), sc.setScalar(Math.max(0.0001, d.s * lw))); this.frags.setMatrixAt(i, m); }); this.frags.instanceMatrix.needsUpdate = true; }
    const sb = E(1.6, 2.5); this.spot.position.y = lerp(5.6, 40, sb); this.spot.intensity = lerp(6.4 * vx * (0.88 + 0.12 * gust), 4 + I * 8, sb) * off; this.spot.angle = lerp(0.74, 0.026, 1 - Math.pow(1 - sb, 3)); this.spot.penumbra = lerp(1, 0.8, sb);

    this.sf = (this.sf || 0) + 1; this.spot.shadow.needsUpdate = this.sf % 2 === 1 && down > 0.12 && drop < 0.995;
    // light and land
    const day = (1 - dark * 0.93) * (1 - drop); this.moon.intensity = lerp(1.7, 0.5, vx * (1 - beam)) * day; this.hemi.intensity = lerp(0.4, 0.2, vx) * day; this.neb.position.copy(C.uC.value); this.neb.position.y += 0.4; this.neb.intensity = 30 * vx * (1 - beam) * (0.9 + 0.1 * gust); this.rockMat.color.setScalar(0.34 * (1 - dark)); this.stars.position.copy(cam.position); this.stars.material.opacity = (0.35 + 0.65 * down) * (1 - dark * 0.8) * (1 - drop); const land = down > 0.12 && drop < 0.995; this.land.visible = this.man.root.visible = land; this.land.position.y = -drop * 5; this.man.root.position.y = this.y0 + 0.93 - drop * 5; this.scene.fog.color.setRGB(0.0030 * day, 0.0036 * day, 0.0040 * day); this.scene.fog.density = lerp(0.015, 0.010, back);
    if (land) { this.man.update(dt, T, 0.18); const br = 1 + Math.sin(T * 1.5) * 0.014; this.man.j.torso.scale.set(br, 1 + (br - 1) * 0.5, br); this.man.j.head.position.y = 0.66; const env = lerp(1, 0.25, dark) * (1 - drop); this.manMats.forEach(([m, e]) => { m.envMapIntensity = e * env; }); }
    // scene 3
    const u = this.lU; u.uTime.value = T; u.uAsp.value = asp; u.uG.value = E(3.1, 3.7) * (1 - s.out); u.uA.value = (E(3.9, 4.4) * 0.75 + s.spark * 0.25) * (1 - s.out); u.uX.value = s.lit; u.uSpark.value = s.spark; u.uTravel.value = E(4.95, 5.92) * 0.55; this.bolt.visible = u.uG.value > 0.002; if (this.bolt.visible) { const q = Math.min(1, 1 / st.dpr), bw = Math.round(st.rt.width * q), bh = Math.round(st.rt.height * q); if (!this.boltRT || this.boltRT.width !== bw || this.boltRT.height !== bh) { this.boltRT?.dispose(); this.boltRT = new THREE.WebGLRenderTarget(bw, bh, { type: THREE.HalfFloatType, depthBuffer: false }); this.boltTex.t.value = this.boltRT.texture; } st.blit(this.boltSrc, this.boltRT); }

    Object.assign(L, { uFlash: 0, uGlitch: 0, uHalo: 0, uRgb: lerp(0.16, 0.12, down), uBloom: lerp(0.4, 0.32 + I * 0.2, down), uExp: 1.1, uVig: 0.55, uFade: 1 });
    if (lw > 0.004) this.lens.render(this.scene, cam, Object.assign(this.lensP, { w: lw, light: this.light, ground: this.foot, focus: cam.position.distanceTo(this.man.root.position), glow: (0.5 + 0.5 * I) * flick, bloom: lerp(0.32, lerp(1.0, 2.2, I), lw), halo: lerp(0.06, 0.18, I), ghost: lerp(0.03, 0.06, I), ray: lerp(0.3, 0.6, I) / 0.4, haze: 0.5 + 0.5 * I, exp0: L.uExp, rgb0: L.uRgb, vig0: L.uVig, still: this.still }));
    else st.hdr(this.scene, cam, L, 0x000000);

    // wordmark over the scene
    const out = E(0.06, 1.28), gone = 1 - E(1.42, 1.85); if (!mark || gone < 0.002) return; const w = st.w, h = st.h, W = this.wU, wc = this.wCam; wc.aspect = w / h; wc.position.z = h / 2 / Math.tan((17.5 * Math.PI) / 180); wc.far = wc.position.z + w * 4; wc.updateProjectionMatrix(); W.uW.value = w * 0.985; W.uH.value = (w * 0.985) / this.wAsp; W.uY.value = -h * (port ? 0.2 : 0.19); W.uIn.value = this.word; W.uOut.value = out; W.uTo.value.set(s.sw.x - w / 2, h / 2 - s.sw.y, s.sw.w); W.uFade.value = gone; const r = st.renderer; r.setRenderTarget(null); r.render(this.wScene, wc);
  }
}
