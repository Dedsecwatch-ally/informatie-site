import * as THREE from 'three';
import { gsap } from 'gsap';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/examples/jsm/libs/meshopt_decoder.module.js';
import { clamp, lerp, ss, damp, noise3 } from './stage.js';
import { FS_VERT } from './glsl.js';
import { Deck, WIPE, wipeU, INK } from './deck.js';

export const ACC = ['#2E4BFF', '#FFB21E', '#12C8B4', '#FF4A1C'];
const load = (f) => new GLTFLoader().setMeshoptDecoder(MeshoptDecoder).loadAsync(`./models/${f}`).then((g) => Object.fromEntries(g.scene.children.slice().map((c) => [c.name, c])));
const mesh = (n, mat) => { let m = null; n.traverse((o) => { if (o.isMesh) m = o; }); m.material = mat; m.castShadow = m.receiveShadow = true; m.position.copy(n.position); m.scale.copy(n.scale); m.quaternion.copy(n.quaternion); return m; };
const clay = (c, o = {}) => new THREE.MeshStandardMaterial({ color: c, roughness: 0.7, envMapIntensity: 0.42, ...o });

// Artwork for "What we do": the cutaway block beside the heading.
export class What {
  constructor(stage, els) {
    this.stage = stage; this.els = els; this.ptr = new THREE.Vector2(); this.tilt = new THREE.Vector2(); this.e = 0; this.drawer = [0, 0, 0, 0]; this.rise = { v: 0 }; this.pts = Array.from({ length: 4 }, () => new THREE.Vector2()); this.away = 0; if (els.deck) this.deck = new Deck(stage, els.deck, ACC);
  }
  async init() {
    const st = this.stage, [P] = await Promise.all([load('cutaway.glb'), this.deck?.init()]), sc = this.scene = new THREE.Scene(); this.cam = new THREE.PerspectiveCamera(22, 1, 1, 40); sc.environment = st.env; sc.environmentIntensity = 1;
    const key = this.key = new THREE.DirectionalLight('#FFD9A0', 2.5); key.position.set(-4.5, 6.5, 4.2); key.castShadow = true; key.shadow.mapSize.set(2048, 2048); key.shadow.bias = -0.0004; key.shadow.normalBias = 0.012; key.shadow.radius = 4; Object.assign(key.shadow.camera, { left: -2.6, right: 2.6, top: 2.9, bottom: -2.9, near: 1, far: 18 });
    const fill = new THREE.DirectionalLight('#7a5cff', 1.15); fill.position.set(6, 1.5, 2.5); sc.add(key, fill, new THREE.HemisphereLight('#fff6ea', '#5a4a86', 0.75));
    const root = this.root = new THREE.Group(); sc.add(root); this.layers = [0, 1, 2, 3].map((i) => { const g = new THREE.Group(); root.add(g); g.add(mesh(P[`layer${i + 1}`], clay(ACC[i])), mesh(P[`line${i + 1}`], clay('#1C1D1F', { roughness: 0.9 }))); return g; });
    // the ground: warm sand, ochre slopes, hairline contours
    const land = clay('#EBC48C', { roughness: 0.78 }); land.onBeforeCompile = (s) => { s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying float vHy; varying float vUp;').replace('#include <fog_vertex>', '#include <fog_vertex>\nvec4 lp=modelMatrix*vec4(transformed,1.); vHy=lp.y; vUp=normalize(mat3(modelMatrix)*objectNormal).y;'); s.uniforms.uY = this.uY = { value: 0 }; s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nvarying float vHy; varying float vUp; uniform float uY;').replace('#include <color_fragment>', '#include <color_fragment>\n{ float h=vHy-uY; float top=smoothstep(.25,.5,vUp); vec3 c=diffuseColor.rgb; c=mix(c,vec3(.62,.30,.10),smoothstep(.97,.70,vUp)*top*.75); c=mix(c,vec3(1.,.86,.62),smoothstep(.60,.98,h)*top*.7); c=mix(c,vec3(.50,.36,.52),smoothstep(.46,.37,h)*top*.45); float q=h*15.,w=fwidth(q); c=mix(c,vec3(.11,.11,.12),(1.-smoothstep(0.,1.5,abs(fract(q)-.5)/max(w,1e-4)))*.55*top*smoothstep(.385,.41,h)*smoothstep(.75,.35,w)); diffuseColor.rgb=c; }'); };
    this.top = new THREE.Group(); root.add(this.top); this.top.add(mesh(P.surface, land), mesh(P.water, new THREE.MeshPhysicalMaterial({ color: '#12C8B4', roughness: 0.08, clearcoat: 1, clearcoatRoughness: 0.03, envMapIntensity: 1.1 })), mesh(P.homes, clay('#fff6ea', { roughness: 0.62 })));
    this.top.children.at(-2).castShadow = false; this.lineMats = this.layers.map((g) => g.children[1].material); this.slabMats = this.layers.map((g) => g.children[0].material); this.topMats = this.top.children.map((m) => m.material); [...this.lineMats, ...this.slabMats, ...this.topMats].forEach((m) => { m.transparent = true; });
    this.shadow = new THREE.Mesh(new THREE.PlaneGeometry(6.4, 6.4), new THREE.ShaderMaterial({ transparent: true, depthWrite: false, uniforms: { uA: { value: 1 } }, vertexShader: 'varying vec2 vU; void main(){ vU=uv-.5; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.); }', fragmentShader: 'varying vec2 vU; uniform float uA; void main(){ vec2 q=max(abs(vU*6.4)-.95,0.); float d=length(q); gl_FragColor=vec4(.16,.13,.26,exp(-d*d*2.6)*.26*uA); }' })); this.shadow.rotation.x = -Math.PI / 2; this.shadow.position.y = -1.18; sc.add(this.shadow);
    // the page itself: warm paper cooling towards the list, a soft glow under the block, contours that warm up beside it
    const rgb = (c) => { const k = new THREE.Color().setStyle(c, THREE.LinearSRGBColorSpace); return new THREE.Vector3(k.r, k.g, k.b); };
    this.bg = new THREE.ShaderMaterial({ depthTest: false, depthWrite: false, uniforms: { uN3: { value: noise3() }, uT: { value: 0 }, uView: { value: new THREE.Vector2() }, uScroll: { value: 0 }, uList: { value: 0 }, uArt: { value: new THREE.Vector4() }, uGlow: { value: new THREE.Vector3() }, uA: { value: 0 }, ...wipeU(), cInk: { value: rgb(INK) }, cTop: { value: rgb('#F6F2EC') }, cEnd: { value: rgb('#F1F0F5') }, cGlow: { value: rgb('#FFE3C4') }, cSand: { value: rgb('#C9A27A') } }, vertexShader: FS_VERT,
      fragmentShader: `precision highp float; precision highp sampler3D; varying vec2 vUv; uniform sampler3D uN3; uniform vec2 uView; uniform float uT,uScroll,uList,uA; uniform vec4 uArt; uniform vec3 uGlow,cTop,cEnd,cGlow,cSand,cInk; ${WIPE}
        float tx(ivec3 i){ return texelFetch(uN3,i&31,0).r; }
        // filtered by hand: hardware filtering is too coarse for hairlines
        float n(vec3 x){ ivec3 i=ivec3(floor(x)); vec3 f=fract(x); f=f*f*f*(f*(f*6.-15.)+10.); ivec2 e=ivec2(0,1); return mix(mix(mix(tx(i),tx(i+e.yxx),f.x),mix(tx(i+e.xyx),tx(i+e.yyx),f.x),f.y),mix(mix(tx(i+e.xxy),tx(i+e.yxy),f.x),mix(tx(i+e.xyy),tx(i+e.yyy),f.x),f.y),f.z); }
        void main(){ vec2 px=vec2(vUv.x,1.-vUv.y)*uView; float above=uList-px.y, W=uView.x; vec3 col=mix(cTop,cEnd,clamp((px.y+uScroll)/max(uList+uScroll,1.),0.,1.));
          if(above>0.){
            float d=length(px-uGlow.xy)/uGlow.z, k=1.-min(d*d,1.); col=mix(col,cGlow,.55*k*k*uA*smoothstep(0.,.10*uView.y,above));
            vec2 p=vec2(px.x,uView.y-px.y-uScroll*.5)/uView.y; float h=n(vec3(p*1.25,uT*.018))*.62+n(vec3(p*2.7+9.,uT*.026))*.38, q=h*17., l=1.-smoothstep(0.,1.6,abs(fract(q)-.5)/max(fwidth(q),1e-4));
            vec2 o=max(abs(px-uArt.xy)-uArt.zw,0.); float near=1.-smoothstep(0.,.30*W,length(o)); col=mix(col,mix(vec3(.11,.114,.122),cSand,near),l*mix(.05,.10,near)*uA*smoothstep(.02*uView.y,.22*uView.y,above));
          }
          col=mix(col,cInk,stageInk(px));
          col+=(fract(sin(dot(gl_FragCoord.xy,vec2(12.9898,78.233)))*43758.5453)-.5)/255.; gl_FragColor=vec4(col,1.); }` });
    const r = st.renderer; r.toneMapping = THREE.NeutralToneMapping; r.outputColorSpace = THREE.SRGBColorSpace; await r.compileAsync(sc, this.cam).catch(() => {}); r.toneMapping = THREE.NoToneMapping; r.outputColorSpace = THREE.LinearSRGBColorSpace;
  }
  // Rises while its strata slide out one by one like drawers, then settles solid.
  enter() {
    if (this.entered) return; this.entered = true; const tl = gsap.timeline(); tl.fromTo(this.rise, { v: 0 }, { v: 1, duration: 1.5, ease: 'expo.out' }, 0); this.drawer.forEach((_, i) => { const o = { v: 0 }, put = () => { this.drawer[i] = o.v; }; tl.to(o, { v: 1, duration: 0.9, ease: 'expo.out', onUpdate: put }, 0.25 + i * 0.12).to(o, { v: 0, duration: 1.0, ease: 'expo.inOut', onUpdate: put }, 1.05 + i * 0.12); });
  }
  pose(T, e, x, y) { // e: exploded 0 to 1
    const R = this.root; R.rotation.set(y * 0.10, Math.PI * 0.25 + Math.sin(T * 0.45) * 0.21 * (1 - e * 0.55) + x * 0.20, -x * 0.03); const lift = this.rise.v; R.position.y = lerp(-2.6, 0, lift) + Math.sin(T * 0.9) * this.px * 6;
    this.layers.forEach((g, i) => { const d = this.drawer[i] * 0.42 * (i % 2 ? -1 : 1); g.position.set(i % 2 ? d : 0, (1.5 - i) * 0.27 * e, i % 2 ? 0 : d); }); this.top.position.copy(this.layers[0].position); R.updateMatrixWorld(); this.uY && (this.uY.value = R.position.y + this.layers[0].position.y); this.shadow.material.uniforms.uA.value = lift * lift * (1 - e * 0.35); this.shadow.position.y = -1.14 - 0.5 * e; this.shadow.rotation.z = R.rotation.y;
  }
  // The strata leave the block, turn to face the screen, flatten and land on the deck as card-sized slabs.
  leave(t, q) {
    const gone = ss(0.02, 0.4, t), slab = 1 - ss(0.86, 0.92, t); this.top.position.y += gone * 0.35; this.top.visible = gone < 0.995; this.topMats.forEach((m) => { m.opacity = 1 - gone; }); this.lineMats.forEach((m) => { m.opacity = 1 - ss(0.05, 0.35, t); }); this.slabMats.forEach((m) => { m.opacity = slab; m.envMapIntensity = 0.42; }); this.top.children.forEach((m, i) => { if (i !== 1) m.castShadow = gone < 0.6; }); this.layers.forEach((g) => { g.visible = slab > 0.002; g.children[1].visible = t < 0.35; g.children[0].castShadow = t < 0.3; }); this.shadow.material.uniforms.uA.value *= 1 - ss(0, 0.3, t);
    if (t <= 0) { this.layers.forEach((g) => { g.scale.set(1, 1, 1); g.quaternion.identity(); }); if (this._L) this.slabMats.forEach((m, i) => m.color.set(ACC[i])); return; }
    const V = (this._L ||= { f: new THREE.Vector3(), r: new THREE.Vector3(), u: new THREE.Vector3(), c: new THREE.Vector3(), a: new THREE.Vector3(), b: new THREE.Vector3(), qa: new THREE.Quaternion(), qb: new THREE.Quaternion(), qz: new THREE.Quaternion(), m: new THREE.Matrix4(), s: new THREE.Vector3(), inv: new THREE.Matrix4() }), cam = this.cam, dist = cam.position.length(); cam.updateMatrixWorld(); cam.matrixWorld.extractBasis(V.r, V.u, V.f); V.inv.copy(this.root.matrixWorld).invert(); const axis = new THREE.Vector3();
    this.layers.forEach((g, i) => {
      const k = clamp((t - 0.04 - (3 - i) * 0.06) / 0.56), e = k * k * k * (k * (k * 6 - 15) + 10), S = this.deck.slot(i), dd = dist - 0.10 - (3 - i) * 0.05, pxd = (this.px * dd) / dist, turn = ss(0.05, 0.85, k), flat = ss(0.15, 0.9, k);
      V.c.set(0, 0.115 - 0.27 * i, 0); g.scale.set(1, 1, 1); g.quaternion.identity(); V.a.copy(V.c).add(g.position).applyMatrix4(this.root.matrixWorld); V.qa.setFromRotationMatrix(this.root.matrixWorld);
      // target: parallel to the screen, so it projects to exactly the card's rectangle
      axis.copy(V.f).negate(); V.b.copy(cam.position).addScaledVector(axis, dd).addScaledVector(V.r, (S.x - q.left - q.width / 2) * pxd).addScaledVector(V.u, (q.top + q.height / 2 - S.y) * pxd);
      V.m.makeBasis(V.r, V.f, axis.copy(V.u).negate()); V.qb.setFromRotationMatrix(V.m); V.qz.setFromAxisAngle(V.f, S.r); V.qb.premultiply(V.qz);
      V.a.lerp(V.b, e).addScaledVector(V.r, Math.sin(Math.PI * k) * (i - 1.5) * 0.32).addScaledVector(V.f, Math.sin(Math.PI * k) * 0.5); V.qa.slerp(V.qb, turn); V.s.set(lerp(1, (S.w * pxd) / 2.4, flat), lerp(1, 0.02, ss(0.1, 0.95, k)), lerp(1, (S.h * pxd) / 2.4, flat));
      this.slabMats[i].color.set(ACC[i]).multiplyScalar(lerp(1, 0.66, turn)); V.c.multiply(V.s).applyQuaternion(V.qa); V.m.compose(V.a.sub(V.c), V.qa, V.s).premultiply(V.inv); V.m.decompose(g.position, g.quaternion, g.scale);
    });
  }
  frame(aspect, e = 0) { const c = this.cam; c.aspect = aspect; const need = Math.max(4.35 / Math.max(aspect, 0.01), 3.95); const d = need / 2 / Math.tan((11 * Math.PI) / 180); c.position.set(0, d * 0.50, d * 0.866); c.lookAt(0, -0.10, 0); c.updateProjectionMatrix(); }
  // draw a wider area than the art box, so nothing is cut off at its edges
  wide(q) { const m = this.m = { x: Math.round(q.width * 0.4), y: Math.round(q.height * 0.35) }, w = q.width + m.x * 2, h = q.height + m.y * 2; this.cam.setViewOffset(q.width, q.height, -m.x, -m.y, w, h); return m; }
  update(dt, T, scroll) {
    this.deck?.update(dt, T); this.away = this.deck ? this.els.deck.in : 0; const flying = this.away > 0 && this.away < 0.96;
    this.e = damp(this.e, scroll, 9, dt); const k = 1 - Math.pow(1 - 0.08, dt * 60); this.tilt.x += (this.ptr.x - this.tilt.x) * k; this.tilt.y += (this.ptr.y - this.tilt.y) * k; const q = this.q = this.els.art.getBoundingClientRect(); this.on = (q.bottom > 0 && q.top < this.stage.h && this.away < 0.96) || flying; if (!this.on) return; this.frame(q.width / q.height); this.px = (2 * this.cam.position.length() * Math.tan((11 * Math.PI) / 180)) / q.height; this.pose(T, ss(0, 1, this.e), this.tilt.x, -this.tilt.y);
    if (this.deck) this.leave(this.away, q); const v = this._v ||= new THREE.Vector3(); this.layers.forEach((g, i) => { let best = null; for (const [x, z] of [[1.2, 1.2], [1.2, -1.2], [-1.2, 1.2], [-1.2, -1.2]]) { v.set(x, 0.1 - i * 0.27, z); g.localToWorld(v); v.project(this.cam); if (!best || v.x > best[0]) best = [v.x, v.y]; } this.pts[i].set(q.left + (best[0] * 0.5 + 0.5) * q.width, q.top + (0.5 - best[1] * 0.5) * q.height); });
  }
  draw(T) {
    const st = this.stage, r = st.renderer, h = st.h, u = this.bg.uniforms, b = this.els.art.getBoundingClientRect(), list = (this.list ||= document.querySelector('.xp')).getBoundingClientRect();
    // the glow follows the block's own tilt at 0.3 of its strength, and sits towards the key light
    const drift = this.px ? 0.36 / this.px : 0; u.uT.value = T; u.uView.value.set(st.w, h); u.uScroll.value = scrollY; u.uList.value = list.top + (this.deck ? h * 0.6 : 0); u.uArt.value.set(b.left + b.width / 2, b.top + b.height / 2, b.width * 0.36, b.height * 0.36); u.uA.value = this.rise.v;
    u.uGlow.value.set(b.left + b.width / 2 - b.width * 0.1 + this.tilt.x * 0.20 * drift, b.top + b.height / 2 - b.height * 0.09 - this.tilt.y * 0.10 * drift, Math.max(st.w * 0.225, b.width * 0.56)); if (this.deck) this.deck.setWipe(u); st.blit(this.bg);
    if (this.on) this.drawBlock(); this.deck?.draw();
  }
  drawBlock() {
    const st = this.stage, r = st.renderer, h = st.h; const q = this.q; r.toneMapping = THREE.NeutralToneMapping; r.toneMappingExposure = 0.86; r.outputColorSpace = THREE.SRGBColorSpace; if (this.away > 0) { this.cam.setViewOffset(q.width, q.height, -q.left, -q.top, st.w, h); r.setViewport(0, 0, st.w, h); } else { const m = this.wide(q); r.setViewport(q.left - m.x, h - q.bottom - m.y, q.width + m.x * 2, q.height + m.y * 2); } r.clearDepth(); r.render(this.scene, this.cam); this.cam.clearViewOffset(); r.setViewport(0, 0, st.w, h); r.toneMapping = THREE.NoToneMapping; r.toneMappingExposure = 1; r.outputColorSpace = THREE.LinearSRGBColorSpace;
  }
}
