import * as THREE from 'three';
import { KTX2Loader } from 'three/examples/jsm/loaders/KTX2Loader.js';
import { clamp, lerp, ss, damp, noise3 } from './stage.js';
import { VN3 } from './glsl.js';
import { FLIP, STEP } from '../ui/deck.js';

// "Areas of expertise": four cards, a ribbon behind them and a field of dots. World units are CSS pixels, z = 0 is the page.
export const INK = '#1A2FFB'; // same blue as the contact page (--field)
// The circle of ink that opens from the deck, shared by the page background and the dots.
export const WIPE = /* glsl */`uniform vec4 uFlood; uniform vec2 uVw;
float stageInk(vec2 p){ return uFlood.w<.5?0.:1.-smoothstep(-1.,1.,length(p-uFlood.xy)-uFlood.z); }`;
export const wipeU = () => ({ uFlood: { value: new THREE.Vector4() }, uVw: { value: new THREE.Vector2(1, 1) } });
const CV = `varying vec2 vU; varying float vF; varying vec3 vN; void main(){ vU=uv; vF=normal.z; vN=normalize(normalMatrix*normal); gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.); }`;
const CF = `precision highp float; varying vec2 vU; varying float vF; varying vec3 vN; uniform sampler2D tB,tF; uniform vec3 uAcc; uniform float uSolid,uA,uHot;
void main(){ vec3 c=vF>0.?texture2D(tB,vU).rgb:texture2D(tF,vec2(1.-vU.x,vU.y)).rgb; c=mix(c,uAcc,uSolid); vec3 n=normalize(vN); c*=mix(.5,1.,pow(clamp(n.z,0.,1.),.7)); c+=pow(max(dot(n,normalize(vec3(.34,.42,.84))),0.),46.)*.30*(1.-uSolid)*smoothstep(1.,.97,n.z); gl_FragColor=vec4(c,uA); }`;
const SF = `precision highp float; uniform vec3 uAcc; uniform float uA,uHot; void main(){ gl_FragColor=vec4(mix(uAcc,vec3(1.),.12+.2*uHot),uA); }`;
const QV = `varying vec2 vP; uniform vec2 uQ; void main(){ vP=position.xy*uQ; gl_Position=projectionMatrix*modelViewMatrix*vec4(vP,0.,1.); }`;
const SDF = `float sdr(vec2 p,vec2 b,float r){ vec2 q=abs(p)-b+r; return length(max(q,0.))+min(max(q.x,q.y),0.)-r; }`;
const GF = `precision highp float; varying vec2 vP; uniform vec2 uB; uniform vec3 uAcc; uniform float uG; ${SDF} void main(){ float d=sdr(vP,uB*.5,14.); if(d<-1.5) discard; d=max(d,0.); float g=exp(-d*.42)*.75+exp(-d*.075)*.30; gl_FragColor=vec4(uAcc*g*uG*smoothstep(70.,30.,d),1.); }`;
const HF = `precision highp float; varying vec2 vP; uniform vec2 uB; uniform float uG; ${SDF} void main(){ float d=max(sdr(vP,uB*.5,30.),0.); gl_FragColor=vec4(0.,0.,0.,exp(-d*d/2600.)*uG); }`;
const DV = `attribute vec2 aG; varying vec2 vU; varying float vA; uniform float uT,uRise; uniform vec2 uVw; uniform float uD; ${VN3}
float hgt(vec2 p){ return sin(p.x*.0031+uT*.62+sin(p.y*.0017)*1.4)*.46+sin(p.y*.0048-uT*.5+p.x*.0011)*.34+(vn3(vec3(p*.0021,uT*.11))-.5)*1.5; }
void main(){ vU=position.xy; float z=mix(160.,-1750.,aG.y), x=aG.x*uVw.x*2.5; float h=hgt(vec2(x,z)); float y=-uVw.y*(.36+.62*(1.-uRise))+h*uVw.y*.17-aG.y*uVw.y*.12;
 float q=fract(h*4.5), line=1.-smoothstep(.0,.34,abs(q-.5)); vec4 mv=modelViewMatrix*vec4(x,y,z,1.); float s=mix(1.3,2.4,line)*max(1.,-mv.z/uD*.62); mv.xy+=position.xy*s; vA=mix(.46,1.,line)*smoothstep(1.,.55,aG.y)*smoothstep(0.,.1,uRise); gl_Position=projectionMatrix*mv; }`;
const DF = `precision highp float; varying vec2 vU; varying float vA; uniform float uPx; ${WIPE} void main(){ float d=length(vU); if(d>1.) discard; vec2 p=vec2(gl_FragCoord.x/uPx,uVw.y-gl_FragCoord.y/uPx); gl_FragColor=vec4(vec3(1.),vA*smoothstep(1.,.6,d)*stageInk(p)); }`;
const TILT = [-2.4, 1.7, -1.2, 2.8].map((d) => (d * Math.PI) / 180), OFF = [[-5, 4], [6, -3], [-2, -7], [4, 6]];
const ease = (t) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2), out = (t) => 1 - Math.pow(1 - t, 3);

export class Deck {
  constructor(stage, ui, acc) { this.stage = stage; this.ui = ui; this.acc = acc; this.vis = false; this.scene = new THREE.Scene(); this.scene.environment = stage.env; this.cam = new THREE.PerspectiveCamera(35, 1, 10, 9000); const l = new THREE.DirectionalLight('#fff', 0.7); l.position.set(-400, 900, 900); this.scene.add(l); this.push = new THREE.Vector3(); this.st = [0, 1, 2, 3].map(() => ({ h: 0, tx: 0, ty: 0, flip: 0, g: 0 })); }
  async init() {
    const st = this.stage, r = st.renderer, ktx = new KTX2Loader().setTranscoderPath('./basis/').detectSupport(r);
    const tex = async (n) => { const t = await ktx.loadAsync(`./media/deck-${n}.ktx2`); t.colorSpace = THREE.NoColorSpace; t.anisotropy = Math.min(8, r.capabilities.getMaxAnisotropy()); t.needsUpdate = true; r.initTexture(t); return t; };
    const [back, ...faces] = await Promise.all(['back', 'research', 'planning', 'evaluation', 'community'].map(tex)); ktx.dispose();
    const mk = (o) => new THREE.ShaderMaterial({ transparent: true, ...o }), quad = new THREE.PlaneGeometry(1, 1);
    this.cards = this.acc.map((hex, i) => {
      const a = new THREE.Color().setStyle(hex, THREE.LinearSRGBColorSpace), u = { tB: { value: back }, tF: { value: faces[i] }, uAcc: { value: new THREE.Vector3(a.r, a.g, a.b) }, uSolid: { value: 1 }, uA: { value: 0 }, uHot: { value: 0 }, uG: { value: 0 }, uB: { value: new THREE.Vector2() }, uQ: { value: new THREE.Vector2() } };
      const g = new THREE.Group(), flip = new THREE.Group(), body = new THREE.Mesh(new THREE.BufferGeometry(), [mk({ vertexShader: CV, fragmentShader: CF, uniforms: u }), mk({ vertexShader: CV, fragmentShader: SF, uniforms: u })]), glow = new THREE.Mesh(quad, mk({ vertexShader: QV, fragmentShader: GF, uniforms: u, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending })); body.renderOrder = 1 + i * 0.01; /* front first, so a half-faded stack never shows through itself */ glow.renderOrder = 2; body.frustumCulled = glow.frustumCulled = false; flip.add(body, glow); g.add(flip); g.rotation.order = 'ZXY'; this.scene.add(g); return { g, flip, body, glow, u };
    });
    this.shade = new THREE.Mesh(quad, mk({ vertexShader: QV, fragmentShader: HF, uniforms: { uB: { value: new THREE.Vector2() }, uQ: { value: new THREE.Vector2() }, uG: { value: 0 } }, depthWrite: false })); this.shade.frustumCulled = false; this.shade.renderOrder = -1; this.scene.add(this.shade);
    // ribbon: leans away from a hovered card
    const rm = new THREE.MeshPhysicalMaterial({ color: '#DCDCE8', roughness: 0.16, clearcoat: 1, clearcoatRoughness: 0.03, envMapIntensity: 1.15 }); rm.onBeforeCompile = (s) => { s.uniforms.uPush = { value: this.push }; s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nuniform vec3 uPush;').replace('#include <project_vertex>', 'vec2 pd=(modelMatrix*vec4(transformed,1.)).xy-uPush.xy; float pk=exp(-dot(pd,pd)/78000.)*uPush.z; transformed.xy+=normalize(pd+vec2(.01,1.))*pk*46.; transformed.z-=pk*70.;\n#include <project_vertex>'); };
    this.rib = new THREE.Group(); this.tube = new THREE.Mesh(new THREE.BufferGeometry(), rm); this.cap = new THREE.Mesh(new THREE.SphereGeometry(1, 28, 20), rm); this.cap0 = this.cap.clone(); this.rib.add(this.tube, this.cap, this.cap0); this.rib.traverse((o) => { o.frustumCulled = false; }); this.rib.visible = false; this.scene.add(this.rib);
    // dots: one instanced draw
    const [nx, nz] = st.low ? [80, 50] : [150, 80], n = nx * nz, G = new Float32Array(n * 2); for (let k = 0; k < n; k++) { const i = k % nx, j = Math.floor(k / nx); G[k * 2] = (i + (j % 2) * 0.5) / (nx - 0.5) - 0.5; G[k * 2 + 1] = j / (nz - 1); }
    const dg = new THREE.InstancedBufferGeometry(); dg.setAttribute('position', new THREE.Float32BufferAttribute([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0], 3)); dg.setIndex([0, 1, 2, 0, 2, 3]); dg.setAttribute('aG', new THREE.InstancedBufferAttribute(G, 2)); dg.instanceCount = n;
    this.dots = new THREE.Mesh(dg, mk({ vertexShader: DV, fragmentShader: DF, depthWrite: false, uniforms: { ...wipeU(), uN3: { value: noise3() }, uT: { value: 0 }, uRise: { value: 0 }, uPx: { value: 1 }, uD: { value: 1 } } })); this.dots.frustumCulled = false; this.dots.renderOrder = 4; this.scene.add(this.dots);
    this.size(); r.toneMapping = THREE.NeutralToneMapping; r.outputColorSpace = THREE.SRGBColorSpace; await r.compileAsync(this.scene, this.cam).catch(() => {}); r.toneMapping = THREE.NoToneMapping; r.outputColorSpace = THREE.LinearSRGBColorSpace;
  }
  size() {
    const { w, h } = this.stage, c = this.ui.cards[0], cw = c.offsetWidth, ch = c.offsetHeight, key = [w, h, cw, ch].join(); if (key === this.key || !cw) return; this.key = key; this.cw = cw; this.ch = ch;
    this.D = h / 2 / Math.tan((17.5 * Math.PI) / 180); this.cam.aspect = w / h; this.cam.position.z = this.D; this.cam.far = this.D + 4000; this.cam.updateProjectionMatrix();
    const s = new THREE.Shape(), x = cw / 2, y = ch / 2, q = 14; s.moveTo(-x + q, -y); s.lineTo(x - q, -y); s.absarc(x - q, -y + q, q, -Math.PI / 2, 0); s.lineTo(x, y - q); s.absarc(x - q, y - q, q, 0, Math.PI / 2); s.lineTo(-x + q, y); s.absarc(-x + q, y - q, q, Math.PI / 2, Math.PI); s.lineTo(-x, -y + q); s.absarc(-x + q, -y + q, q, Math.PI, Math.PI * 1.5);
    const g = new THREE.ExtrudeGeometry(s, { depth: 4, bevelEnabled: false, curveSegments: 14 }); g.translate(0, 0, -2); const P = g.attributes.position, U = g.attributes.uv; for (let i = 0; i < P.count; i++) U.setXY(i, P.getX(i) / cw + 0.5, P.getY(i) / ch + 0.5);
    this.cards.forEach((k, i) => { if (i === 0) k.body.geometry.dispose(); k.body.geometry = g; k.u.uB.value.set(cw, ch); k.u.uQ.value.set(cw + 160, ch + 160); }); this.shade.material.uniforms.uB.value.set(cw * 0.9, ch * 0.9); this.shade.material.uniforms.uQ.value.set(cw + 320, ch + 320);
    // always well behind the widest reach of a turning card
    const Z = -(cw * 0.5 + 60), k = (this.D - Z) / this.D, W = w * k, H = h * k, R = (this.R = Math.max(14, w * 0.0145)), pts = [[-0.62, 0.14, -1.2], [-0.40, 0.355, -0.7], [-0.17, 0.26, -0.35], [-0.20, -0.16, -0.3], [-0.36, -0.40, -0.6], [-0.485, -0.10, -0.9], [-0.30, 0.16, -1.2], [0.0, 0.02, -0.6], [0.10, -0.36, -0.3], [0.27, -0.44, -0.4], [0.40, -0.16, -0.5], [0.30, 0.26, -0.8], [0.12, 0.36, -1.0], [0.02, 0.25, -0.9], [0.2, 0.06, -0.7], [0.46, 0.1, -0.5], [0.66, 0.26, -0.8]].map(([a, b, c]) => new THREE.Vector3(a * W, b * H, Z - R - 20 + c * cw * 0.55));
    this.curve = new THREE.CatmullRomCurve3(pts, false, 'centripetal'); this.tube.geometry.dispose(); this.tube.geometry = new THREE.TubeGeometry(this.curve, 520, R, 26); this.cap.scale.setScalar(R); this.cap0.scale.setScalar(R); this.cap0.position.copy(pts[0]);
  }
  // Where the deck rests on screen (CSS px): low while the heading passes, then the centre.
  deckAt() { const U = this.ui, h = this.stage.h; return { x: this.stage.w / 2, y: lerp(U.small() ? 0.7 : 0.72, 0.5, U.up) * h }; }
  // CSS px rectangle of the resting card in the deck, used by the cutaway's strata
  slot(i) { const c = this.deckAt(); return { x: c.x + OFF[i][0], y: c.y - OFF[i][1], w: this.cw, h: this.ch, r: TILT[i] }; }
  update(dt, T) {
    const U = this.ui; U.read(); this.size(); const { w, h } = this.stage, S = U.small(), low = this.stage.low, pinTop = U.pinTop; this.vis = U.in > 0.7; this.cardsOn = this.vis && pinTop > -(h * 0.5 + this.ch * 1.2);
    const u = this.dots.material.uniforms; this.dots.visible = U.wave > 0; this.dots.position.y = U.foot; u.uT.value = T; u.uRise.value = U.wave; u.uD.value = this.D; u.uPx.value = this.stage.dpr; this.setWipe(u);
    if (!this.cardsOn) return;
    const f = U.f, al = ease(clamp((f - 0.7) / 0.3)), d = this.deckAt(), dx = d.x - w / 2, dy = h / 2 - d.y, shown = ss(0.8, 0.85, U.in), solid = 1 - ss(0.89, 1, U.in), floatK = S ? U.spread : al; let spreadMax = 0, px = 0, py = 0, pk = 0;
    const open = S ? ss(0, 0.12, U.spread) * (1 - ss(0.85, 1, U.spread)) : ss(0, 0.035, f) * (1 - ss(FLIP[0] * 0.9, FLIP[0] + 0.02, f)); // kept apart in depth while they cross
    const want = U.hover >= 0 ? U.hover : U.pulse;
    this.cards.forEach((c, i) => {
      const s = this.st[i], k = i - 1.5, L = U.cards[i].getBoundingClientRect(), rx = L.left + L.width / 2 - w / 2, ry = h / 2 - (L.top - (S ? Math.max(0, U.pin.getBoundingClientRect().top) : U.pin.getBoundingClientRect().top) + (S ? 0 : pinTop) + L.height / 2);
      // deal: each card swings out of the stack in turn
      const t0 = clamp((f / FLIP[0] - i * 0.13) / 0.61), t = S ? out(clamp((U.spread - i * 0.08) / 0.76)) : ease(t0), sw = Math.sin(Math.PI * (S ? t : t0)); spreadMax = Math.max(spreadMax, t);
      const fx = S ? rx : rx * 0.98, fy = S ? ry : 12 - (k * k - 1.25) * 15 + Math.sin(i * 2.4) * 8, fz = S ? 0 : [22, -18, 30, -10][i], fr = S ? 0 : -k * 0.04;
      let x = lerp(dx + OFF[i][0], fx, t), y = lerp(dy + OFF[i][1], fy, t) + sw * h * 0.045 * (i % 2 ? -1 : 1), z = lerp((3 - i) * 6, fz, Math.min(t, 1 - open)) + (3 - i) * 34 * open + sw * 8, rz = lerp(TILT[i], fr, t) + sw * -k * 0.16, ryw = sw * k * 0.06;
      // flip: one after another, lifted and tilted through the turn
      let fl; if (S) { const mid = Math.abs(rx) < L.width * 0.36 && U.spread > 0.95; if (mid) s.want = 1; if (U.spread < 0.3) s.want = 0; s.flip = damp(s.flip, s.want || 0, 5.5, dt); fl = s.flip; } else fl = ease(clamp(((f - FLIP[0]) / (FLIP[1] - FLIP[0]) - STEP * i) / (1 - STEP * 3)));
      const turn = Math.sin(Math.PI * fl); z += turn * 40; const tiltX = turn * -0.16, tiltZ = turn * 0.05 * (i % 2 ? 1 : -1);
      if (!S) { x = lerp(x, rx, al); y = lerp(y, 0, al); z = lerp(z, 0, al); rz = lerp(rz, 0, al); ryw *= 1 - al; }
      y += Math.sin(T * 1.15 + i * 1.25) * 4 * floatK - (S ? 0 : pinTop);
      if (S) { y = lerp(y - pinTop * (1 - t), y, t); }
      const on = want === i ? 1 : 0, mouse = U.hover === i; s.h = damp(s.h, on, 9, dt); s.tx = damp(s.tx, mouse ? U.my * -0.14 : 0, 9, dt); s.ty = damp(s.ty, mouse ? U.mx * 0.14 : 0, 9, dt); if (s.h > pk) { pk = s.h; px = x; py = y; }
      c.g.position.set(x, y, z + s.h * 30); c.g.rotation.set(tiltX + s.tx, ryw + s.ty, rz + tiltZ); c.g.scale.setScalar(1 + 0.04 * s.h); c.flip.rotation.y = Math.PI * fl;
      c.u.uA.value = shown; c.u.uSolid.value = solid; c.u.uHot.value = s.h; c.u.uG.value = shown * (1 - solid) * (0.62 + 0.75 * s.h) * lerp(0.55, 1, t); c.glow.visible = c.u.uG.value > 0.01;
    });
    this.shade.position.set(dx, dy - 26 - (S ? 0 : pinTop), -30); this.shade.material.uniforms.uG.value = 0.6 * shown * (1 - spreadMax);
    // ribbon
    const draw = S || low && w < 1000 ? 0 : ss(FLIP[0] - 0.03, FLIP[1] + 0.06, f), rib = this.rib; rib.visible = draw > 0.002; if (rib.visible) { const n = this.tube.geometry.index.count, seg = Math.floor(520 * draw); this.tube.geometry.setDrawRange(0, Math.min(n, seg * 26 * 6)); this.curve.getPointAt(clamp(seg / 520), this.cap.position); this.cap.visible = draw < 0.995; rib.position.y = -pinTop; rib.rotation.z = Math.sin(T * 0.22) * 0.05 + (f - 0.5) * 0.12; rib.rotation.x = Math.sin(T * 0.17) * 0.03; this.push.set(px, py, damp(this.push.z, pk, 8, dt)); }
  }
  setWipe(u) { const U = this.ui, { w, h } = this.stage, c = this.deckAt(), R = Math.hypot(w / 2, Math.max(c.y, h - c.y)) + 4, t = U.flood; const rad = R * (t * t * (1.6 - 0.6 * t)); u.uFlood.value.set(c.x, c.y, rad, t > 0 ? 1 : 0); U.over = rad > Math.hypot(w * 0.425, c.y - 45); u.uVw.value.set(w, h); }
  draw() {
    if (!this.vis || (!this.cardsOn && !this.dots.visible)) return; const r = this.stage.renderer; this.cards.forEach((c) => { c.g.visible = this.cardsOn; }); this.shade.visible = this.cardsOn; if (!this.cardsOn) this.rib.visible = false;
    r.setRenderTarget(null); r.clearDepth(); r.toneMapping = THREE.NeutralToneMapping; r.outputColorSpace = THREE.SRGBColorSpace; r.render(this.scene, this.cam); r.toneMapping = THREE.NoToneMapping; r.outputColorSpace = THREE.LinearSRGBColorSpace;
  }
}
