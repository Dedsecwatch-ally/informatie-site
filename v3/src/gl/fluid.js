import * as THREE from 'three';
import { FS_VERT } from './glsl.js';

// A clear-liquid smear behind the pointer: a small stable-fluids simulation whose density bends the finished frame.
const HF = THREE.HalfFloatType, H = 'precision highp float; varying vec2 vUv; ';
const SPLAT = H + 'uniform sampler2D t; uniform float uAsp,uR; uniform vec2 uP; uniform vec3 uV; void main(){ vec2 p=vUv-uP; p.x*=uAsp; gl_FragColor=vec4(texture2D(t,vUv).xyz+exp(-dot(p,p)/uR)*uV,1.); }';
const ADVECT = H + 'uniform sampler2D t,v; uniform vec2 px; uniform float dt,k; void main(){ vec2 c=vUv-dt*texture2D(v,vUv).xy*px; gl_FragColor=vec4(texture2D(t,c).xyz*k,1.); }';
const CURL = H + 'uniform sampler2D v; uniform vec2 px; void main(){ float L=texture2D(v,vUv-vec2(px.x,0.)).y,R=texture2D(v,vUv+vec2(px.x,0.)).y,T=texture2D(v,vUv+vec2(0.,px.y)).x,B=texture2D(v,vUv-vec2(0.,px.y)).x; gl_FragColor=vec4(.5*(R-L-T+B),0.,0.,1.); }';
const VORT = H + 'uniform sampler2D v,c; uniform vec2 px; uniform float uC,dt; void main(){ float L=texture2D(c,vUv-vec2(px.x,0.)).x,R=texture2D(c,vUv+vec2(px.x,0.)).x,T=texture2D(c,vUv+vec2(0.,px.y)).x,B=texture2D(c,vUv-vec2(0.,px.y)).x,C=texture2D(c,vUv).x; vec2 f=.5*vec2(abs(T)-abs(B),abs(R)-abs(L)); f/=length(f)+1e-4; f*=uC*C; f.y*=-1.; gl_FragColor=vec4(clamp(texture2D(v,vUv).xy+f*dt,-1000.,1000.),0.,1.); }';
const DIV = H + 'uniform sampler2D v; uniform vec2 px; void main(){ vec2 l=vUv-vec2(px.x,0.),r=vUv+vec2(px.x,0.),t=vUv+vec2(0.,px.y),b=vUv-vec2(0.,px.y); float L=texture2D(v,l).x,R=texture2D(v,r).x,T=texture2D(v,t).y,B=texture2D(v,b).y; vec2 C=texture2D(v,vUv).xy; if(l.x<0.) L=-C.x; if(r.x>1.) R=-C.x; if(t.y>1.) T=-C.y; if(b.y<0.) B=-C.y; gl_FragColor=vec4(.5*(R-L+T-B),0.,0.,1.); }';
const PRES = H + 'uniform sampler2D p,d; uniform vec2 px; void main(){ float L=texture2D(p,vUv-vec2(px.x,0.)).x,R=texture2D(p,vUv+vec2(px.x,0.)).x,T=texture2D(p,vUv+vec2(0.,px.y)).x,B=texture2D(p,vUv-vec2(0.,px.y)).x; gl_FragColor=vec4((L+R+B+T-texture2D(d,vUv).x)*.25,0.,0.,1.); }';
const GRAD = H + 'uniform sampler2D p,v; uniform vec2 px; void main(){ float L=texture2D(p,vUv-vec2(px.x,0.)).x,R=texture2D(p,vUv+vec2(px.x,0.)).x,T=texture2D(p,vUv+vec2(0.,px.y)).x,B=texture2D(p,vUv-vec2(0.,px.y)).x; gl_FragColor=vec4(texture2D(v,vUv).xy-vec2(R-L,T-B),0.,1.); }';
const LIQUID = H + `uniform sampler2D tS,tD; uniform vec2 px; uniform float uAsp,uDark;
  float D(vec2 u){ float d=texture2D(tD,u).x; return d/(1.+d); }
  vec2 G(vec2 u,vec2 e){ float a=D(u+vec2(-e.x,e.y)),b=D(u+vec2(0.,e.y)),c=D(u+e),l=D(u-vec2(e.x,0.)),r=D(u+vec2(e.x,0.)),f=D(u-e),h=D(u-vec2(0.,e.y)),k=D(u+vec2(e.x,-e.y)); return vec2(c+2.*r+k-a-2.*l-f,a+2.*b+c-f-2.*h-k)*.25; }
  void main(){ float d=D(vUv); vec2 g=G(vUv,px*2.2);
    float m=length(g); if(m<.0016) discard; vec2 n=g*7.5; n/=1.+length(n); float s=length(n), edge=smoothstep(.08,.62,s);
    vec2 o=-n*.025*vec2(1./uAsp,1.)*1.25; float k=mix(.35,.26,uDark);
    vec3 c=vec3(texture2D(tS,vUv+o*(1.-k)).r,texture2D(tS,vUv+o).g,texture2D(tS,vUv+o*(1.+k)).b);
    // thin-film fringe on steep edges only, balanced so the inside stays clear
    vec3 film=cos(6.2831*(s*1.15+d*1.7+vec3(0.,.33,.67))); c+=film*edge*(1.-smoothstep(.75,1.,s)*.4)*mix(.075,.065,uDark);
    vec3 N=normalize(vec3(-n*1.7,1.)); float sp=pow(max(dot(N,normalize(vec3(-.45,.62,.64))),0.),22.); float fr=pow(1.-N.z,2.); c+=vec3(1.)*(sp*.8+fr*.5)*edge*mix(.25,.36,uDark); c-=mix(.045,0.,uDark)*edge*(1.-sp);
    float a=smoothstep(.0016,.016,m); gl_FragColor=vec4(mix(texture2D(tS,vUv).rgb,c,a),1.); }`;

export class Fluid {
  constructor(stage, iter = 20, level = 0) {
    this.iter = iter; this.stage = stage; this.level = level; this.awake = false; this.idle = 9; this.q = []; this.slow = this.good = this.tries = 0; this.w = this.h = 0;
    const v2 = () => ({ value: new THREE.Vector2() }), n = () => ({ value: null }), f = () => ({ value: 0 }), mk = (s, u) => new THREE.ShaderMaterial({ vertexShader: FS_VERT, fragmentShader: s, uniforms: u, depthTest: false, depthWrite: false, blending: THREE.NoBlending });
    this.m = { splat: mk(SPLAT, { t: n(), uAsp: f(), uR: f(), uP: v2(), uV: { value: new THREE.Vector3() } }), adv: mk(ADVECT, { t: n(), v: n(), px: v2(), dt: f(), k: f() }), curl: mk(CURL, { v: n(), px: v2() }), vort: mk(VORT, { v: n(), c: n(), px: v2(), uC: { value: 25 }, dt: f() }), div: mk(DIV, { v: n(), px: v2() }), pres: mk(PRES, { p: n(), d: n(), px: v2() }), grad: mk(GRAD, { p: n(), v: n(), px: v2() }), out: mk(LIQUID, { tS: n(), tD: n(), px: v2(), uAsp: f(), uDark: f() }) };
  }
  // compiled and allocated in a quiet moment, so the first movement of the pointer does not stall
  warm() { const st = this.stage, r = st.renderer; for (const m of Object.values(this.m)) { st.quad.material = m; r.compile(st.fsScene, st.fsCam); } if (!this.vel) this.build(); }
  build() {
    const st = this.stage; this.free(); this.w = st.w; this.h = st.h; const a = st.w / st.h, size = (r) => (a > 1 ? [Math.round(r * a), r] : [r, Math.round(r / a)]), rt = ([w, h]) => new THREE.WebGLRenderTarget(w, h, { type: HF, depthBuffer: false, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter }), pair = (s) => { let x = rt(s), y = rt(s); return { get a() { return x; }, get b() { return y; }, swap() { [x, y] = [y, x]; }, all: [x, y], px: new THREE.Vector2(1 / s[0], 1 / s[1]) }; }, V = size(this.level ? 64 : 128), D = size(this.level ? 256 : 512);
    this.vel = pair(V); this.den = pair(D); this.pr = pair(V); this.cu = rt(V); this.dv = rt(V); const c = st.renderer.domElement; this.snap = new THREE.FramebufferTexture(c.width, c.height); this.snap.minFilter = this.snap.magFilter = THREE.LinearFilter; st.renderer.copyFramebufferToTexture(this.snap); this.clear();
  }
  free() { [...(this.vel?.all || []), ...(this.den?.all || []), ...(this.pr?.all || []), this.cu, this.dv, this.snap].forEach((x) => x?.dispose()); }
  clear() { const r = this.stage.renderer; r.setClearColor(0, 1); [...this.vel.all, ...this.den.all, ...this.pr.all].forEach((t) => { r.setRenderTarget(t); r.clear(); }); r.setRenderTarget(null); this.awake = false; this.q.length = 0; this.trail = []; }
  // pointer, in CSS pixels
  move(x, y, off) { const X = x / innerWidth, Y = 1 - y / innerHeight; if (off || this.px === undefined) { this.px = off ? undefined : X; this.py = Y; return; } const dx = X - this.px, dy = Y - this.py; this.px = X; this.py = Y; if (Math.abs(dx) + Math.abs(dy) < 1e-5) return; this.q.push([X, Y, dx, dy]); (this.trail ||= []).push([X, Y, 0], [X - dx, Y - dy, 0]); if (this.trail.length > 400) this.trail.splice(0, 2); if (this.q.length > 12) this.q.shift(); this.idle = 0; this.awake = true; }
  leave() { this.px = undefined; }
  splat(target, x, y, vx, vy, vz, r) { const u = this.m.splat.uniforms; u.t.value = target.a.texture; u.uAsp.value = this.w / this.h; u.uR.value = r; u.uP.value.set(x, y); u.uV.value.set(vx, vy, vz); this.stage.blit(this.m.splat, target.b); target.swap(); }
  frame(dt, dark) {
    if (!this.awake) return; const st = this.stage, M = this.m, b = (m, t) => st.blit(m, t), c = st.renderer.domElement; if (this.w !== st.w || this.h !== st.h || !this.snap || this.snap.image.width !== c.width || this.snap.image.height !== c.height) { const q = this.q.slice(); this.build(); this.q = q; this.awake = true; }
    this.idle += dt; if (this.idle > 1.9) { this.clear(); return; }
    // governor: smaller under load, full size again once it is smooth; never off
    if (dt < 0.1) { if (dt > 0.0225) { this.slow++; this.good = 0; } else { this.slow = Math.max(0, this.slow - 0.5); this.good++; } } // a single stall (loading, a resize) says nothing about load
    if (this.slow > 40 && this.level === 0) { this.slow = this.good = 0; this.level = 1; this.build(); return; } if (this.level === 1 && this.good > 900 && this.tries < 2) { this.good = 0; this.tries++; this.level = 0; this.build(); return; }
    const s = Math.min(dt, 0.0167 * 1.6), asp = this.w / this.h, R = 0.00034 * (asp > 1 ? 1 : asp);
    for (const [x, y, dx, dy] of this.q) { const sp = Math.hypot(dx * asp, dy), n = Math.min(6, 1 + Math.floor(sp / 0.016)); for (let i = 1; i <= n; i++) { const k = i / n, X = x - dx * (1 - k), Y = y - dy * (1 - k); this.splat(this.vel, X, Y, (dx * asp * 3000) / n, (dy * 3000) / n, 0, R); this.splat(this.den, X, Y, Math.min(0.95, 0.30 + sp * 15) / Math.sqrt(n), 0, 0, R * 0.62); } } this.q.length = 0;
    // only the area the trail can have reached is copied and redrawn
    this.trail = (this.trail || []).filter((p) => (p[2] += dt) < 1.9); let x0 = 1, y0 = 1, x1 = 0, y1 = 0; for (const [x, y] of this.trail) { x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y); } const mg = 0.11, cw = c.width, ch = c.height, bx = Math.max(0, Math.floor((x0 - mg / asp) * cw)), by = Math.max(0, Math.floor((y0 - mg) * ch)), bw = Math.min(cw, Math.ceil((x1 + mg / asp) * cw)) - bx, bh = Math.min(ch, Math.ceil((y1 + mg) * ch)) - by;
    const set = (m, o) => { for (const k in o) { const u = m.uniforms[k]; if (u.value?.isVector2) u.value.copy(o[k]); else u.value = o[k]; } return m; }, px = this.vel.px;
    b(set(M.curl, { v: this.vel.a.texture, px }), this.cu); b(set(M.vort, { v: this.vel.a.texture, c: this.cu.texture, px, dt: s }), this.vel.b); this.vel.swap();
    b(set(M.div, { v: this.vel.a.texture, px }), this.dv); for (let i = 0; i < (this.level ? Math.min(8, this.iter) : this.iter); i++) { b(set(M.pres, { p: this.pr.a.texture, d: this.dv.texture, px }), this.pr.b); this.pr.swap(); }
    b(set(M.grad, { p: this.pr.a.texture, v: this.vel.a.texture, px }), this.vel.b); this.vel.swap();
    b(set(M.adv, { t: this.vel.a.texture, v: this.vel.a.texture, px, dt: s, k: Math.pow(0.97, dt * 60) }), this.vel.b); this.vel.swap(); b(set(M.adv, { t: this.den.a.texture, v: this.vel.a.texture, px, dt: s, k: Math.pow(0.95, dt * 60) }), this.den.b); this.den.swap();
    // bend the finished frame
    if (bw < 2 || bh < 2) return; const r = st.renderer, gl = r.getContext(); r.setRenderTarget(null); r.state.bindTexture(gl.TEXTURE_2D, r.properties.get(this.snap).__webglTexture); gl.copyTexSubImage2D(gl.TEXTURE_2D, 0, bx, by, bx, by, bw, bh); r.state.unbindTexture(); r.setScissorTest(true); r.setScissor(bx / st.dpr, by / st.dpr, bw / st.dpr, bh / st.dpr); b(set(M.out, { tS: this.snap, tD: this.den.a.texture, px: this.den.px, uAsp: asp, uDark: dark ? 1 : 0 }), null); r.setScissorTest(false);
  }
}
