import * as THREE from 'three';
import { KTX2Loader } from 'three/examples/jsm/loaders/KTX2Loader.js';
import { clamp, lerp, ss, damp, VERM } from './stage.js';
import { ENC } from './glsl.js';
import { ReelShader } from './reel.js';

// One texture loader per renderer.
export const ktx2 = (stage) => (stage.ktx ||= new KTX2Loader().setTranscoderPath('./basis/').detectSupport(stage.renderer));

// The light pages. World units are CSS pixels, origin at the centre of the viewport, z = 0 is the page.
const CLOTH_V = `uniform vec2 uSize; uniform float uTime,uBend,uVel,uCurl; varying vec2 vUv; varying vec3 vN; varying float vF;
vec3 f(vec2 u){ vec2 p=(u-.5)*uSize; float y=u.y-.5,x=u.x-.5; float W=uSize.x; vec3 q=vec3(p,0.);
  q.z+=sin(u.y*3.14159+uTime*.6)*uBend*W*.10+sin(u.x*4.2-u.y*2.6+uTime*.9)*uBend*W*.085; q.y+=sin(u.x*3.14159)*uVel*W*.075; q.z-=cos(x*3.14159)*abs(uVel)*W*.06;
  float a=uCurl*1.9*smoothstep(.1,-.5,y+x*.28); float L=uSize.y*.6; q.z+=(1.-cos(a))*L*.55; q.y+=sin(a*.9)*L*.36*step(0.,uCurl); q.x+=uCurl*smoothstep(.2,-.5,y)*W*.05; return q; }
void main(){ vUv=uv; float e=.01; vec3 p=f(uv),a=f(uv+vec2(e,0))-p,b=f(uv+vec2(0,e))-p; vN=normalize(normalMatrix*cross(a,b)); gl_Position=projectionMatrix*modelViewMatrix*vec4(p,1.); }`;
const CLOTH_F = `precision highp float; varying vec2 vUv; varying vec3 vN; uniform sampler2D uA,uB; uniform float uMix,uRad,uBAsp,uLit,uDim; uniform vec2 uSize;
void main(){ vec2 q=abs(vUv-.5)*uSize-(uSize*.5-uRad); float sd=length(max(q,0.))+min(max(q.x,q.y),0.)-uRad; float al=1.-smoothstep(-.7,.7,sd); if(al<.01) discard;
  float asp=uSize.x/uSize.y; vec2 u=vUv-.5; if(asp>uBAsp) u.y*=uBAsp/asp; else u.x*=asp/uBAsp; vec3 c=mix(texture2D(uA,vUv).rgb,texture2D(uB,u+.5).rgb,uMix);
  vec3 n=normalize(vN); if(!gl_FrontFacing){ n=-n; c=mix(c,vec3(.93,.92,.95),.75); } float l=.5+.5*dot(n,normalize(vec3(-.3,.6,.75))); c*=mix(1.,mix(.62,1.10,l),uLit); c+=pow(max(dot(n,normalize(vec3(-.35,.5,.8))),0.),40.)*.28*uLit; c*=uDim; gl_FragColor=vec4(c,al); }`;
// Ribbons: a flat stroke, sky blue where it starts and pale cyan where it ends. Swap colours here.
// Informatie vermilion: { start: '#5e1608', mid: '#d9472b', end: '#f7b9a8' }
const RIBBON_PALETTE = { start: '#2eb7e1', mid: '#4edded', end: '#6ff3f5' };
const SEG = 420, RAD = 20, IDX = RAD * 6; // steps along a ribbon, around it, and indices per step
// Depth follows the length, not the shape: where a ribbon crosses itself the later stroke lies on top, and all of it stays behind the card.
const RIBBON_V = `uniform float uAt,uW; varying float vT; void main(){ vT=uAt<0.?uv.x:uAt; vec4 v=modelViewMatrix*vec4(position,1.); gl_Position=projectionMatrix*v; vec4 d=projectionMatrix*vec4(v.xy,v.z+uW*(.3*vT-.5),1.); gl_Position.z=d.z/d.w*gl_Position.w; }`;
const RIBBON_F = `varying float vT; uniform vec3 uA,uB,uC; uniform float uAlpha; uniform vec2 uCut; void main(){ if(vT<uCut.x||vT>uCut.y) discard; vec3 c=vT<.55?mix(uA,uB,smoothstep(0.,.55,vT)):mix(uB,uC,smoothstep(.55,1.,vT)); gl_FragColor=vec4(c,uAlpha);
#include <colorspace_fragment>
}`;
const ribbonMat = new THREE.ShaderMaterial({ vertexShader: RIBBON_V, fragmentShader: RIBBON_F, transparent: true, depthWrite: true, toneMapped: false, fog: false, uniforms: { uAt: { value: -1 }, uCut: { value: new THREE.Vector2(0, 1) }, uW: { value: 1 }, uAlpha: { value: 1 }, uA: { value: new THREE.Color(RIBBON_PALETTE.start) }, uB: { value: new THREE.Color(RIBBON_PALETTE.mid) }, uC: { value: new THREE.Color(RIBBON_PALETTE.end) } } });
// Mirrors the CSS frame: perspective(1200px) translateY rotateX scale about the bottom centre.
const CARD_V = `uniform vec2 uView; uniform vec4 uRect,uT; uniform float uVel; varying vec2 vUv; void main(){ vUv=uv; vec2 o=uRect.xy+uRect.zw*vec2(.5,1.),q=vec2(uv.x-.5,-uv.y)*uRect.zw*uT.y; float Z=q.y*sin(uT.z),Y=q.y*cos(uT.z)+uT.x,f=1200./(1200.-Z); vec2 p=o+vec2(q.x,Y)*f; p.y+=sin(uv.x*3.14159)*uVel; float w=1./f; gl_Position=vec4(vec2(p.x/uView.x*2.-1.,1.-p.y/uView.y*2.)*w,0.,w); }`;
const CARD_F = `precision highp float; varying vec2 vUv; uniform sampler2D uTex; uniform vec4 uRect; uniform vec2 uMouse; uniform float uFx,uZoom,uShift,uRad,uHover,uTime,uAlpha,uFlip,uVivid,uWipe,uWr; uniform vec2 uWc; uniform vec3 uAcc; ${ENC}
void main(){ vec2 asp=vec2(uRect.z/uRect.w,1.),d=(vUv-uMouse)*asp; float r=length(d),w=exp(-r*r*7.)*uHover; vec2 uv=uFx>.5?vec2((vUv.x-.5)/(uZoom*1.13),(vUv.y-.5)/(uZoom*1.13)+uShift)+.5:(vUv-.5)*(1.-.06*uHover)+.5; uv-=d/asp*w*.30; uv+=normalize(d+1e-4)/asp*sin(r*24.-uTime*3.)*.005*w; float sh=.011*w+.0015*uHover; vec2 sv=normalize(d+1e-4)/asp*sh;
  vec2 k=vec2(1.,uFlip); vec2 o=vec2(0.,uFlip<0.?1.:0.); vec3 c=vec3(texture2D(uTex,(uv+sv)*k+o).r,texture2D(uTex,uv*k+o).g,texture2D(uTex,(uv-sv)*k+o).b); 
  if(uVivid>.5){ float hv=clamp(uHover,0.,1.); vec3 bl=texture2D(uTex,uv,3.2).rgb*.6+texture2D(uTex,uv,4.6).rgb*.4; c+=max(bl-.45,0.)*.30*hv; c=mix(vec3(dot(c,vec3(.2126,.7152,.0722))),c,1.+.20*hv); vec2 px=vec2(vUv.x,1.-vUv.y)*uRect.zw; float m=step(.0005,uWipe)*(1.-smoothstep(-1.,1.,length(px-uWc)-uWipe*uWr)); c=clamp(c,0.,1.)*mix(vec3(1.),uAcc,.8*m); }
  vec2 q=abs(vUv-.5)*uRect.zw-(uRect.zw*.5-uRad); float sd=length(max(q,0.))+min(max(q.x,q.y),0.)-uRad; gl_FragColor=vec4(c,(1.-smoothstep(-.8,.8,sd))*uAlpha); }`;

export class Page {
  constructor(stage) {
    this.stage = stage; this.scene = new THREE.Scene(); this.cam = new THREE.PerspectiveCamera(35, 1, 10, 9000); this.cards = []; this.ribbons = [];
  }
  resize() { const { w, h } = this.stage; this.cam.aspect = w / h; this.cam.position.z = h / 2 / Math.tan((17.5 * Math.PI) / 180); this.cam.far = this.cam.position.z + 4000; this.cam.updateProjectionMatrix(); this.ribbons.forEach((r) => this.shape(r)); }
  addCloth(hero, slot) {
    const reel = this.reel = new ReelShader(this.stage.renderer, { low: this.stage.low }); this.words = [...slot.parentElement.querySelectorAll('.reel-play span')]; this.full = 0; this.reelOn = false; this.reelPaused = false;
    const m = new THREE.ShaderMaterial({ vertexShader: CLOTH_V, fragmentShader: CLOTH_F, transparent: true, side: THREE.DoubleSide, uniforms: { uSize: { value: new THREE.Vector2(1, 1) }, uTime: { value: 0 }, uBend: { value: 0 }, uVel: { value: 0 }, uCurl: { value: 0 }, uA: { value: null }, uB: { value: reel.texture }, uMix: { value: 0 }, uRad: { value: 24 }, uBAsp: { value: 16 / 9 }, uLit: { value: 0 }, uDim: { value: 1 } } });
    this.cloth = { mesh: new THREE.Mesh(new THREE.PlaneGeometry(1, 1, 72, 48), m), u: m.uniforms, hero, slot, vel: 0 }; this.cloth.mesh.frustumCulled = false; this.cloth.mesh.renderOrder = 2; this.scene.add(this.cloth.mesh);
  }
  // pts: [x in viewport widths from centre, y in viewport heights from the section top, z in viewport widths]
  addRibbon(el, pts, { radius, from, to, fly, opacity = 1 }) {
    const r = { el, pts, radius, from, to, fly, parts: [] }, ball = new THREE.SphereGeometry(1, 28, 20);
    const part = (geo, at) => { const mat = ribbonMat.clone(), m = new THREE.Mesh(geo, mat); mat.uniforms.uAt.value = at; mat.uniforms.uAlpha.value = opacity; m.frustumCulled = false; r.parts.push(m);
      if (opacity < 1) { const d = ribbonMat.clone(), z = new THREE.Mesh(geo, d); d.uniforms = mat.uniforms; d.colorWrite = false; z.renderOrder = -1; z.frustumCulled = false; m.add(z); } // depth first, so a see-through ribbon never shows through itself
      return m; };
    r.mesh = part(new THREE.BufferGeometry(), -1); r.cap0 = part(ball, 0); r.cap = part(ball, 1); r.mesh.add(r.cap0, r.cap); this.ribbons.push(r); this.scene.add(r.mesh); this.shape(r);
  }
  shape(r) {
    const { w, h } = this.stage; if (r.w === w && r.h === h) return; r.w = w; r.h = h; // a change of resolution alone keeps the shape
    const R = r.R = Math.max(16, r.radius * w), c = r.curve = new THREE.CatmullRomCurve3(r.pts.map(([x, y, z]) => new THREE.Vector3(x * w, -y * h, z * w)), false, 'centripetal'), g = (c.arcLengthDivisions = 1200, new THREE.TubeGeometry(c, SEG, R, RAD));
    r.mesh.geometry.dispose(); r.mesh.geometry = g; r.mesh.children.forEach((m) => { if (m.renderOrder < 0) m.geometry = g; }); r.parts.forEach((m) => { m.material.uniforms.uW.value = w; }); this.cut(r, r.s0 || 0, r.s1 || 0);
  }
  // Shows the ribbon from s0 to s1 (0..1), each cap in the colour of its end. The draw range is whole steps; the shader trims the rest, so the ends glide.
  cut(r, s0, s1) { const i = Math.floor(s0 * SEG); r.mesh.geometry.setDrawRange(i * IDX, (Math.ceil(s1 * SEG) - i) * IDX); r.mesh.material.uniforms.uCut.value.set(s0, s1); this.end(r, r.cap0, s0); this.end(r, r.cap, s1); }
  // The ends follow the scroll with a little give, which hides its whole-pixel steps.
  glide(r, a, b, dt) { if (r.s1 === undefined) { r.s0 = a; r.s1 = b; } else { r.s0 = damp(r.s0, a, 14, dt); r.s1 = damp(r.s1, b, 14, dt); if (Math.abs(r.s0 - a) < 2e-5) r.s0 = a; if (Math.abs(r.s1 - b) < 2e-5) r.s1 = b; } r.mesh.visible = r.s1 - r.s0 > 5e-4; if (r.mesh.visible) this.cut(r, r.s0, r.s1); }
  end(r, m, t) { m.scale.setScalar(r.R); r.curve.getPointAt(t, m.position); m.material.uniforms.uAt.value = t; }
  addCards(els) {
    const ktx = ktx2(this.stage); const geo = new THREE.PlaneGeometry(1, 1, 24, 1); this.cardScene = new THREE.Scene();
    els.forEach((el) => {
      const img = el.querySelector('img'), mat = new THREE.ShaderMaterial({ vertexShader: CARD_V, fragmentShader: CARD_F, transparent: true, depthTest: false, depthWrite: false, side: THREE.DoubleSide, uniforms: { uTex: { value: null }, uRect: { value: new THREE.Vector4() }, uView: { value: new THREE.Vector2() }, uMouse: { value: new THREE.Vector2(0.5, 0.5) }, uHover: { value: 0 }, uTime: { value: 0 }, uVel: { value: 0 }, uAlpha: { value: 0 }, uFlip: { value: 1 }, uFx: { value: 0 }, uZoom: { value: 1 }, uShift: { value: 0 }, uRad: { value: 16 }, uT: { value: new THREE.Vector4(0, 1, 0, 0) }, uVivid: { value: 0 }, uWipe: { value: 0 }, uWr: { value: 1 }, uWc: { value: new THREE.Vector2() }, uAcc: { value: new THREE.Vector3(1, 1, 1) } } });
      const mesh = new THREE.Mesh(geo, mat); mesh.frustumCulled = false; mesh.visible = false; this.cardScene.add(mesh); const c = { el, mesh, u: mat.uniforms, hover: 0, mx: 0.5, my: 0.5, box: el.closest('.card') }; this.cards.push(c); const acc = c.box.classList.contains('vivid') && c.box.style.getPropertyValue('--card-accent').trim(); if (acc) { c.cs = getComputedStyle(el); c.u.uVivid.value = 1; c.u.uAcc.value.set(...[1, 3, 5].map((i) => parseInt(acc.slice(i, i + 2), 16) / 255)); }
      c.load = () => (c.loading ||= new Promise((ok) => ktx.load(img.dataset.ktx, (t) => { t.colorSpace = THREE.NoColorSpace; t.needsUpdate = true; this.stage.renderer.initTexture(t); c.u.uTex.value = t; el.classList.add('ready'); ok(); }, undefined, ok)));
      const io = new IntersectionObserver(([e]) => { if (!e.isIntersecting) return; io.disconnect(); c.load(); }, { rootMargin: '80%' }); io.observe(el);
      const b = el.closest('button'); b.addEventListener('pointermove', (e) => { const q = el.getBoundingClientRect(); c.mx = (e.clientX - q.left) / q.width; c.my = 1 - (e.clientY - q.top) / q.height; c.hover = 1; }); b.addEventListener('pointerleave', () => { c.hover = 0; }); b.addEventListener('focus', () => { if (b.matches(':focus-visible')) c.hover = 0.6; }); b.addEventListener('blur', () => { c.hover = 0; });
    });
  }
  // Every card texture and shader, ready before the visitor scrolls to it.
  async preload(count, each) { const r = this.stage.renderer; await Promise.all([r.compileAsync(this.scene, this.cam).catch(() => {}), this.cardScene && r.compileAsync(this.cardScene, this.stage.fsCam).catch(() => {}), ...this.cards.slice(0, count).map((c) => c.load().then(each))]); }
  place(mesh, q) { mesh.position.set(q.left + q.width / 2 - this.stage.w / 2, this.stage.h / 2 - (q.top + q.height / 2), 0); }
  update(dt, vel, heroTex) {
    const { w, h } = this.stage, T = this.stage.time, c = this.cloth; this.clothOn = false;
    if (c) {
      const a = c.hero.getBoundingClientRect(), b = c.slot.getBoundingClientRect(); const p = this.p = clamp(scrollY / Math.max(1, c.slot.getBoundingClientRect().top + scrollY - (h - b.height) / 2)); const e = ss(0.02, 0.96, p), q = { left: lerp(a.left, b.left, e), top: lerp(a.top, b.top, e), width: lerp(a.width, b.width, e), height: lerp(a.height, b.height, e) };
      this.clothOn = q.top < h * 1.3 && q.top + q.height > -h * 0.5; c.mesh.visible = this.clothOn; const bell = Math.sin(Math.PI * clamp((p - 0.04) / 0.92));
      c.vel = damp(c.vel, clamp(vel / 60, -1, 1), 6, dt); const flat = ss(0.86, 0.97, p), out = ss(0.72, 1.4, (h - c.slot.parentElement.parentElement.getBoundingClientRect().bottom) / h); // settled: dead flat until it has all but left the screen
      const u = c.u; u.uSize.value.set(q.width, q.height); u.uTime.value = T; u.uBend.value = bell * 1.1 + out * 0.9; u.uCurl.value = bell * 0.85 + out * 0.7; u.uVel.value = c.vel * ss(0.02, 0.12, p) * (1 - flat * (1 - out)); u.uA.value = heroTex; u.uMix.value = ss(0.12, 0.5, p); u.uLit.value = ss(0.02, 0.12, p) * (1 - flat * (1 - out)); u.uRad.value = 24; u.uDim.value = 1;
      const F = this.full; if (F > 0) { for (const [k, v] of [['left', 0], ['top', 0], ['width', w], ['height', h]]) q[k] = lerp(q[k], v, F); u.uSize.value.set(q.width, q.height); u.uRad.value = 24 * (1 - F); u.uMix.value = 1; u.uVel.value *= 1 - F; u.uLit.value *= 1 - F; this.clothOn = c.mesh.visible = true; }
      if ((this.reelOn || F > 0) && u.uMix.value > 0) this.drawReel(dt, b, F);
      this.place(c.mesh, q); c.mesh.rotation.set(-0.42 * bell - out * 0.2, 0.30 * bell, 0.17 * bell - out * 0.12); c.mesh.position.z = bell * w * 0.02;
    }
    for (const r of this.ribbons) { const q = r.el.getBoundingClientRect(), on = q.top < h * 1.6 && q.bottom > -h * 0.9; if (!on) { r.mesh.visible = false; r.s1 = undefined; continue; } r.mesh.position.y = h / 2 - q.top;
      if (r.fly) { // drawn in as the card leaves the hero, drawn out through its far end before the card settles
        this.glide(r, ss(0.46, 0.84, this.p), ss(0.1, 0.62, this.p), dt); continue;
      }
      const t = clamp((h - q.top) / (q.height + h)); this.glide(r, 0, ss(r.from, r.to, t), dt); }
    this.cardsOn = false;
    for (const k of this.cards) { const q = k.el.getBoundingClientRect(), on = q.bottom > -80 && q.top < h + 80 && k.u.uTex.value; k.mesh.visible = !!on; if (!on) continue; this.cardsOn = true; const u = k.u, e = (r) => 1 - Math.exp(-dt * r); if (k.cs) { u.uWipe.value = +k.cs.getPropertyValue('--wipe') || 0; if (u.uWipe.value > 0) { u.uWc.value.set(parseFloat(k.el.style.getPropertyValue('--wx')) || q.width / 2, parseFloat(k.el.style.getPropertyValue('--wy')) || q.height / 2); u.uWr.value = parseFloat(k.el.style.getPropertyValue('--wr')) || q.width; } } const fx = k.el._fx; if (fx) { const bq = k.el.parentElement.getBoundingClientRect(); u.uRect.value.set(bq.left, bq.top, k.el.offsetWidth, k.el.offsetHeight); u.uT.value.set(fx.y, fx.s * fx.xs, (fx.rx * Math.PI) / 180, 0); u.uFx.value = 1; u.uZoom.value = fx.z + fx.h; u.uShift.value = (fx.i / 100) / (fx.z + fx.h); u.uRad.value = fx.r; } else u.uRect.value.set(q.left, q.top, q.width, q.height); u.uView.value.set(w, h); u.uTime.value = T; u.uHover.value = lerp(u.uHover.value, k.hover, e(6)); u.uMouse.value.x = lerp(u.uMouse.value.x, k.mx, e(8)); u.uMouse.value.y = lerp(u.uMouse.value.y, k.my, e(8)); u.uVel.value = lerp(u.uVel.value, clamp(vel * 0.3, -20, 20), e(8)); if (fx) { k.lit = lerp(k.lit || 0, 1, e(5)); u.uAlpha.value = fx.o * fx.xo * k.lit; } else u.uAlpha.value = 1; }
  }
  // the reel, at three quarters of the screen's resolution, once per frame and only while it can be seen
  drawReel(dt, b, F) {
    const s = 0.75 * Math.min(devicePixelRatio || 1, 1.5) * Math.min(1, this.stage.dpr / this.stage.dprMax), R = this.reel, big = F > 0, W = big ? this.stage.w : b.width, H = big ? this.stage.h : b.height; R.setSize(W * s, H * s); this.cloth.u.uBAsp.value = W / H; R.uniforms.uScrim.value = 1 - F;
    let x = 0.2, y = 0.06; for (const t of this.words) { const q = t.getBoundingClientRect(); x = Math.max(x, Math.abs(q.left - b.left - b.width / 2) / b.width, Math.abs(q.right - b.left - b.width / 2) / b.width); y = Math.max(y, (q.height / b.height) * 0.62); } R.uniforms.uText.value.set(Math.min(x, 0.5), Math.min(y, 0.5));
    R.update(dt, this.reelPaused); R.render();
  }
  // pointer over the card, in CSS pixels
  pointReel(x, y, button) { if (!this.cloth) return; const b = this.full > 0 ? { left: 0, top: 0, width: this.stage.w, height: this.stage.h } : this.cloth.slot.getBoundingClientRect(), u = (x - b.left) / b.width, v = 1 - (y - b.top) / b.height, R = this.reel; R.inside = u > 0 && u < 1 && v > 0 && v < 1 ? 1 : 0; R.over = button ? 1 : 0; if (R.inside) R.mouse.set(u, v); }
  render() {
    const r = this.stage.renderer; r.setRenderTarget(null); r.toneMapping = THREE.NeutralToneMapping; r.outputColorSpace = THREE.SRGBColorSpace;
    r.setClearColor(this.cloth ? 0xf1f0f5 : 0xf2f1f6, 1); r.clear(); r.render(this.scene, this.cam); r.toneMapping = THREE.NoToneMapping; r.outputColorSpace = THREE.LinearSRGBColorSpace; if (this.cardsOn && !this.full) r.render(this.cardScene, this.stage.fsCam);
  }
}
