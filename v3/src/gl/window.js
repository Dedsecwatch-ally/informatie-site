import * as THREE from 'three';
import { FS_VERT } from './glsl.js';
import { clamp, lerp, ss } from './stage.js';

// A framed window on the page, live onto the surveyor in orbit. It grows out of its frame until it is the whole screen.
export class Window {
  constructor(stage, slot, box) {
    Object.assign(this, { stage, slot, box, g: 0, on: false });
    this.mat = new THREE.ShaderMaterial({ transparent: true, depthTest: false, depthWrite: false, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor, vertexShader: FS_VERT,
      uniforms: { t: { value: null }, uOn: { value: 0 }, uView: { value: new THREE.Vector2() }, uRect: { value: new THREE.Vector4() }, uB: { value: 0 }, uR: { value: 0 }, uSh: { value: 1 } },
      fragmentShader: `precision highp float; varying vec2 vUv; uniform sampler2D t; uniform vec2 uView; uniform vec4 uRect; uniform float uOn,uB,uR,uSh;
        float box(vec2 p,vec2 h,float r){ vec2 q=abs(p)-h+r; return length(max(q,0.))+min(max(q.x,q.y),0.)-r; }
        void main(){ vec2 px=vec2(vUv.x,1.-vUv.y)*uView, c=uRect.xy+uRect.zw*.5, p=px-c, h=uRect.zw*.5; float d=box(p,h,uR), a=1.-smoothstep(-.7,.7,d);
          float sp=uRect.w*.17, sd=clamp(.5-box(p-vec2(0.,uRect.w*.035),h,uR+sp*.4)/(sp*2.),0.,1.), s=sd*sd*sd*.95*uSh; vec2 hi=h-uB; float di=box(p,hi,max(uR-uB,0.)), in_=1.-smoothstep(-.7,.7,di);
          vec3 fr=vec3(.043,.043,.05)+vec3(.20)*smoothstep(-2.4,-.6,d)*step(.5,uB); vec2 u=p/(hi*2.); float ai=hi.x/hi.y, at=uView.x/uView.y; if(ai>at) u.y*=at/ai; else u.x*=ai/at; vec3 v=texture2D(t,vec2(u.x,-u.y)+.5).rgb*uOn;
          vec3 col=mix(fr,v,in_); float al=a+(1.-a)*s; gl_FragColor=vec4(col*a,al); }` });
  }
  // k: how far the pinned box has been scrolled past, in viewport heights. Returns how open the window is, 0 to 1.
  place() {
    const { w, h } = this.stage, b = this.box.getBoundingClientRect(), x = -b.top / h, s = this.slot; this.x = x; this.on = b.top < h * 1.05; if (!this.on) return (this.g = 0);
    const g = this.g = ss(0.2, 1.1, x), rise = lerp(0.9, 1, ss(-0.95, -0.1, x)), top = Math.max(0, b.top), sw = s.offsetWidth * rise, sh = s.offsetHeight * rise, l = s.offsetLeft + (s.offsetWidth - sw) / 2, t = s.offsetTop + (s.offsetHeight - sh) / 2 + top;
    const u = this.mat.uniforms, m = Math.min(1, g * 1.0001); u.uRect.value.set(lerp(l, 0, m), lerp(t, 0, m), lerp(sw, w, m), lerp(sh, h, m)); u.uB.value = lerp(clamp(sw * 0.026, 9, 22), 0, ss(0.25, 0.95, g)); u.uR.value = lerp(clamp(sw * 0.046, 18, 40), 0, ss(0.4, 1, g)); u.uSh.value = 1 - ss(0.3, 0.9, g); u.uView.value.set(w, h); return g;
  }
  // the scene behind the window is drawn at the dark scenes' pixel budget, not full screen
  target() { const st = this.stage, w = st.rt.width, h = st.rt.height; if (!this.rt || this.rt.width !== w || this.rt.height !== h) { this.rt?.dispose(); this.rt = new THREE.WebGLRenderTarget(w, h, { depthBuffer: false }); this.mat.uniforms.t.value = this.rt.texture; } return this.rt; }
  draw(live) { this.mat.uniforms.uOn.value = live ? 1 : 0; this.stage.blit(this.mat); }
}
