import * as THREE from 'three';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import { FS_VERT, ENC } from './glsl.js';

export const clamp = (v, a = 0, b = 1) => Math.min(b, Math.max(a, v));
export const lerp = (a, b, t) => a + (b - a) * t;
export const ss = (a, b, x) => { const t = clamp((x - a) / (b - a)); return t * t * (3 - 2 * t); };
export const damp = (a, b, r, dt) => lerp(a, b, 1 - Math.exp(-dt * r));
export const VERM = '#D9472B';

// A studio: big soft key, strip rim, warm floor bounce.
function studioScene() {
  const s = new THREE.Scene(), room = new THREE.Mesh(new THREE.SphereGeometry(20, 32, 16), new THREE.MeshBasicMaterial({ color: new THREE.Color(0.42, 0.42, 0.45), side: THREE.BackSide })); s.add(room);
  const panel = (x, y, z, w, h, i) => { const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshBasicMaterial({ color: new THREE.Color(i, i, i), side: THREE.DoubleSide })); m.position.set(x, y, z); m.lookAt(0, 0, 0); s.add(m); };
  panel(-5, 9, 6, 8, 5, 9); panel(10, 2, 1, 2, 10, 6); panel(-11, 0, -2, 1.6, 9, 5); panel(0, -9, 4, 12, 4, 1.1); panel(3, 6, -9, 7, 3, 4); panel(0, 1, 12, 3, 8, 0.05); panel(7, -2, 9, 4, 8, 0.03);
  return s;
}

// A 32-cell lattice of random values, shared by every noise lookup.
let n3; export const noise3 = () => { if (!n3) { const d = new Uint16Array(32 * 32 * 32); let s = 7; for (let i = 0; i < d.length; i++) { s = (s + 0x6d2b79f5) | 0; let t = Math.imul(s ^ (s >>> 15), 1 | s); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; d[i] = THREE.DataUtils.toHalfFloat(((t ^ (t >>> 14)) >>> 0) / 4294967296); } n3 = new THREE.Data3DTexture(d, 32, 32, 32); n3.format = THREE.RedFormat; n3.type = THREE.HalfFloatType; n3.minFilter = n3.magFilter = THREE.LinearFilter; n3.wrapS = n3.wrapT = n3.wrapR = THREE.RepeatWrapping; n3.unpackAlignment = 1; n3.needsUpdate = true; } return n3; };

export class Stage {
  constructor(canvas, opt) {
    Object.assign(this, opt);
    const r = this.renderer = new THREE.WebGLRenderer({ canvas, antialias: this.msaaCanvas !== false, alpha: true, powerPreference: 'high-performance', preserveDrawingBuffer: /[?&]capture/.test(location.search) });
    r.outputColorSpace = THREE.LinearSRGBColorSpace; r.toneMapping = THREE.NoToneMapping; r.autoClear = false; r.shadowMap.enabled = true; r.shadowMap.type = THREE.PCFSoftShadowMap;
    this.dprTop = this.dprMax = Math.min(devicePixelRatio || 1, this.low ? 1.25 : 1.75); this.dpr = this.dprMax;
    const pm = new THREE.PMREMGenerator(r); this.env = pm.fromScene(studioScene(), 0.015).texture; this.envSoft = pm.fromScene(new RoomEnvironment(), 0.04).texture; pm.dispose();
    this.fsScene = new THREE.Scene(); this.fsCam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1); this.quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2)); this.quad.frustumCulled = false; this.fsScene.add(this.quad);
    const mk = (frag, uniforms, defines = {}) => new THREE.ShaderMaterial({ vertexShader: FS_VERT, fragmentShader: frag, uniforms, defines, depthTest: false, depthWrite: false });
    this.mk = mk;
    this.down = mk(`varying vec2 vUv; uniform sampler2D t; uniform vec2 px; uniform float first; vec3 s(vec2 o){ vec3 c=texture2D(t,vUv+o*px).rgb; if(first>.5){ c=min(c,vec3(24.)); float l=max(c.r,max(c.g,c.b)); c*=max(l-.95,0.)/max(l,1e-3); } return c; } void main(){ gl_FragColor=vec4((s(vec2(0))*4.+s(vec2(1,1))+s(vec2(-1,1))+s(vec2(1,-1))+s(vec2(-1,-1)))/8.,1.); }`, { t: { value: null }, px: { value: new THREE.Vector2() }, first: { value: 0 } });
    this.up = mk(`varying vec2 vUv; uniform sampler2D t,b; uniform vec2 px; vec3 s(vec2 o){ return texture2D(t,vUv+o*px).rgb; } void main(){ vec3 c=s(vec2(-2,0))+s(vec2(2,0))+s(vec2(0,2))+s(vec2(0,-2))+2.*(s(vec2(1,1))+s(vec2(-1,1))+s(vec2(1,-1))+s(vec2(-1,-1))); gl_FragColor=vec4(c/12.+texture2D(b,vUv).rgb,1.); }`, { t: { value: null }, b: { value: null }, px: { value: new THREE.Vector2() } });
    this.final = mk(`precision highp float; varying vec2 vUv; uniform sampler2D t,bl; uniform float uTime,uRgb,uBloom,uHalo,uExp,uFlash,uVig,uGlitch,uFade,uRadial; uniform vec3 uGrade; uniform vec2 uRes; ${ENC}
      float h(vec2 p){ return fract(sin(dot(p,vec2(12.9898,78.233)))*43758.5453); }
      void main(){ vec2 uv=vUv,c=uv-.5; float T=floor(uTime*14.);
        float row=floor(uv.y*38.); float g=step(1.-.10*uGlitch,h(vec2(row,T)))*uGlitch; uv.x+=(h(vec2(T,row))-.5)*.05*g;
        vec2 d=c*dot(c,c)*uRgb*.09+vec2(g*.006,0.);
        vec3 col=vec3(texture2D(t,uv+d).r,texture2D(t,uv).g,texture2D(t,uv-d).b);
        if(uRadial>.002){ float j=h(gl_FragCoord.xy+T); vec3 s=vec3(0.); for(int i=0;i<10;i++){ float k=1.-uRadial*(float(i)+j)/10.; vec2 q=c*k+.5; s+=vec3(texture2D(t,q+d).r,texture2D(t,q).g,texture2D(t,q-d).b); } col=s*.1; }
        vec3 b=vec3(texture2D(bl,uv+d*2.).r,texture2D(bl,uv).g,texture2D(bl,uv-d*2.).b); col+=b*uBloom;
        vec2 asp=vec2(uRes.x/uRes.y,1.); float r=length(c*asp); float ring=(r-.36)/.05;
        vec3 rain=clamp(abs(fract(vec3(0.,.33,.66)+ring*.42+.1)*6.-3.)-1.,0.,1.); col+=rain*exp(-ring*ring*1.3)*uHalo*(.6+.4*sin(atan(c.y,c.x)*3.+uTime*.6));
        col*=uGrade*uExp; col=aces(col); col=enc(col); col*=1.-uVig*dot(c,c)*1.6; col=mix(col,vec3(1.),uFlash); col*=uFade; col+=(h(gl_FragCoord.xy+fract(uTime)*71.)-.5)*.03;
        gl_FragColor=vec4(col,1.); }`, { t: { value: null }, bl: { value: null }, uTime: { value: 0 }, uRgb: { value: 0 }, uBloom: { value: 0.5 }, uHalo: { value: 0 }, uExp: { value: 1 }, uFlash: { value: 0 }, uVig: { value: 0.4 }, uGlitch: { value: 0 }, uFade: { value: 1 }, uRadial: { value: 0 }, uGrade: { value: new THREE.Color(1, 1, 1) }, uRes: { value: new THREE.Vector2() } });
    this.perf = { n: 0, t: 0, good: 0, drops: 0, hold: 180 }; this.resize();
  }
  resize() {
    const w = this.w = innerWidth, h = this.h = this.renderer.domElement.clientHeight || innerHeight, was = this.dprMax;
    // never more than 2560 x 1440 pixels, whatever the window; a page that has not slowed down follows the limit both ways
    this.dprMax = Math.min(this.dprTop, Math.sqrt((2560 * 1440) / Math.max(1, w * h))); this.dpr = this.dpr >= was ? this.dprMax : Math.min(this.dpr, this.dprMax);
    this.renderer.setPixelRatio(this.dpr); this.renderer.setSize(w, h, false);
    const cw = Math.floor(w * this.dpr), ch = Math.floor(h * this.dpr); [this.rt, ...(this.mips || [])].forEach((x) => x?.dispose());
    // The dark scenes (HDR, MSAA, bloom, grain) are drawn into a buffer held to a pixel budget, then scaled to the screen.
    // On a large Retina window this is about half the pixels; the grain and bloom hide the difference, the GPU does not.
    const k = Math.min(1, Math.sqrt((this.low ? 1.1e6 : this.budget || 2.0e6) / Math.max(1, cw * ch))), pw = Math.max(2, Math.round(cw * k)), ph = Math.max(2, Math.round(ch * k));
    const o = { type: THREE.HalfFloatType, depthBuffer: false };
    this.rt = new THREE.WebGLRenderTarget(pw, ph, { type: THREE.HalfFloatType, samples: this.low ? 0 : this.samples || 4, resolveDepthBuffer: false, resolveStencilBuffer: false });
    this.mips = [1, 2, 3, 4, 5].map((i) => new THREE.WebGLRenderTarget(Math.max(2, pw >> i), Math.max(2, ph >> i), o)); this.ups = this.ups?.forEach((x) => x.dispose()); this.ups = [1, 2, 3, 4].map((i) => new THREE.WebGLRenderTarget(Math.max(2, pw >> i), Math.max(2, ph >> i), o));
    this.final.uniforms.uRes.value.set(pw, ph);
  }
  blit(mat, target = null) { this.quad.material = mat; this.renderer.setRenderTarget(target); this.renderer.render(this.fsScene, this.fsCam); }
  // Dark scenes: HDR render, bloom chain, graded composite.
  hdr(scene, camera, look, clear = 0x000000, target = null) {
    const r = this.renderer; r.setRenderTarget(this.rt); r.setClearColor(clear, 1); r.clear(); r.render(scene, camera);
    let src = this.rt; this.mips.forEach((m, i) => { const u = this.down.uniforms; u.t.value = src.texture; u.px.value.set(1 / src.width, 1 / src.height); u.first.value = i === 0 ? 1 : 0; this.blit(this.down, m); src = m; });
    for (let i = 3; i >= 0; i--) { const u = this.up.uniforms; u.t.value = src.texture; u.b.value = this.mips[i].texture; u.px.value.set(1 / src.width, 1 / src.height); this.blit(this.up, this.ups[i]); src = this.ups[i]; }
    const u = this.final.uniforms; u.t.value = this.rt.texture; u.bl.value = src.texture; u.uTime.value = this.time;
    const d = { uRgb: 0.4, uBloom: 0.35, uHalo: 0, uExp: 1, uFlash: 0, uVig: 0.5, uGlitch: 0, uFade: 1, uRadial: 0 }; for (const k in d) u[k].value = look[k] ?? d[k]; u.uGrade.value.copy(look.uGrade || (this._w ||= new THREE.Color(1, 1, 1)));
    this.blit(this.final, target);
  }
  // Resolution follows sustained load, in few steps, and settles: it never bounces up and down.
  rest() { const p = this.perf; p.n = p.t = p.slow = 0; p.hold = 45; }
  adapt(dt) {
    const p = this.perf; if (dt > 0.12) { this.rest(); return; } if (p.hold > 0) { p.hold--; return; } p.n++; p.t += dt; if (p.n < 40) return; const ms = (p.t / p.n) * 1000; p.n = p.t = 0;
    if (ms > 20.5) { p.good = 0; p.slow = (p.slow || 0) + 1; if (p.slow >= 2 && this.dpr > 0.8) { this.dpr = Math.max(0.8, this.dpr * 0.84); p.drops++; this.rest(); this.resize(); return true; } return; }
    p.slow = 0; if (ms < 17.4 && this.dpr < this.dprMax && p.drops < 2 && ++p.good > 45) { p.good = 0; p.drops++; this.dpr = Math.min(this.dprMax, this.dpr / 0.84); this.rest(); this.resize(); return true; }
  }
}
