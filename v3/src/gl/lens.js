import * as THREE from 'three';
import { FS_VERT, ENC } from './glsl.js';

// The lens around the beam: bloom and god rays at half resolution, everything else in one fullscreen pass.
// w (0 to 1) blends the whole treatment in, so the scenes before and after keep their own look.
const HF = THREE.HalfFloatType, MIPS = 6;
export class Lens {
  constructor(stage) {
    this.stage = stage; const v2 = () => ({ value: new THREE.Vector2() }), n = () => ({ value: null }), f = (v = 0) => ({ value: v }), mk = (frag, uniforms) => stage.mk('precision highp float; varying vec2 vUv; ' + frag, uniforms);
    this.down = mk('uniform sampler2D t; uniform vec2 px; uniform float uFirst; vec3 s(vec2 o){ vec3 c=texture2D(t,vUv+o*px).rgb; if(uFirst>.5){ c=min(c,vec3(20.)); float l=dot(c,vec3(.2126,.7152,.0722)); c*=smoothstep(.8,1.05,l); } return c; } void main(){ gl_FragColor=vec4((s(vec2(0))*4.+s(vec2(1,1))+s(vec2(-1,1))+s(vec2(1,-1))+s(vec2(-1,-1)))/8.,1.); }', { t: n(), px: v2(), uFirst: f() });
    this.up = mk('uniform sampler2D t,b; uniform vec2 px; uniform float uR; vec3 s(vec2 o){ return texture2D(t,vUv+o*px).rgb; } void main(){ vec3 c=s(vec2(-2,0))+s(vec2(2,0))+s(vec2(0,2))+s(vec2(0,-2))+2.*(s(vec2(1,1))+s(vec2(-1,1))+s(vec2(1,-1))+s(vec2(-1,-1))); gl_FragColor=vec4(mix(texture2D(b,vUv).rgb,c/12.,uR),1.); }', { t: n(), b: n(), px: v2(), uR: f(0.75) });
    // what the march reads, prepared once: the beam's own brightness, and where the sky is open
    this.pre = mk('uniform sampler2D t,d; uniform float uNear,uFar,uLz; void main(){ float z=texture2D(d,vUv).x; gl_FragColor=vec4(smoothstep(.5,1.4,dot(texture2D(t,vUv).rgb,vec3(.333)))*.55,step(uLz,uNear*uFar/(uFar-z*(uFar-uNear))),0.,1.); }', { t: n(), d: n(), uNear: f(), uFar: f(), uLz: f() });
    // radial march towards the light; the light itself is analytic, so it still shines from beyond the frame
    this.rays = mk(`uniform sampler2D t; uniform vec2 uL; uniform float uAsp,uN,uI,uT;
      float src(vec2 u){ vec2 q=(u-uL)*vec2(uAsp,1.); float a=exp(-dot(q,q)*90.)*2.2; vec2 c=clamp(u,0.,1.); vec2 s=texture2D(t,c).rg; return a*mix(.15,1.,s.g)+s.r*step(distance(c,u),1e-5); }
      void main(){ vec2 st=(uL-vUv)*.9/uN; float j=fract(sin(dot(gl_FragCoord.xy,vec2(12.9898,78.233))+uT)*43758.5453); vec2 u=vUv+st*j; float a=0.,k=1.,dec=pow(.95,60./uN); for(int i=0;i<60;i++){ if(float(i)>=uN) break; a+=src(u)*k; k*=dec; u+=st; } gl_FragColor=vec4(vec3(a*uI*.4/uN),1.); }`, { t: n(), uL: v2(), uAsp: f(1), uN: f(60), uI: f(1), uT: f() });
    this.final = mk(`uniform sampler2D t,d,bl,ry; uniform vec2 uRes,uL,uG; uniform float uW,uTime,uBloom,uHalo,uGhost,uRay,uHaze,uFocus,uNear,uFar,uSoft,uExp0,uRgb0,uVig0,uLight; ${ENC}
      float h(vec2 p){ return fract(sin(dot(p,vec2(12.9898,78.233)))*43758.5453); } float lin(float z){ return uNear*uFar/(uFar-z*(uFar-uNear)); }
      vec3 tap(vec2 u,vec2 ca){ return vec3(texture2D(t,u+ca).r,texture2D(t,u).g,texture2D(t,u-ca).b); }
      void main(){ float asp=uRes.x/uRes.y; vec2 uv=vUv,c=uv-.5; vec2 ca=c*dot(c,c)*mix(uRgb0*.09,.00424,uW); float z=lin(texture2D(d,uv).x), sky=smoothstep(uFar*.5,uFar*.9,z);
        // distance to the beam's axis on screen, in screen heights
        vec2 A=uL*vec2(asp,1.),B=uG*vec2(asp,1.),P=uv*vec2(asp,1.),ab=B-A; float tt=clamp(dot(P-A,ab)/max(dot(ab,ab),1e-4),0.,1.); float ax=length(P-A-ab*tt);
        // the outer fifth of the frame softens, and a little more where it is off the figure's focus; the beam and figure stay sharp
        vec3 col=tap(uv,ca); float m=max(abs(c.x),abs(c.y))*2.; float e=smoothstep(.72,1.02,m)*smoothstep(.05,.24,ax)*uSoft*uW; e*=.65+.35*clamp(abs(uFocus/z-1.)*1.6,0.,1.);
        if(e>.02){ float r=e*uRes.y/900.*6.5,a=h(gl_FragCoord.xy)*6.283; vec3 s=col; for(int i=1;i<=14;i++){ float q=a+float(i)*2.39996; s+=tap(uv+vec2(cos(q),sin(q))*sqrt(float(i)/14.)*r/uRes,ca); } col=s/15.; }
        // exp2 haze, lifted near the beam where the light scatters in it
        float fog=(1.-exp(-pow(z*.019,2.)))*mix(1.,.22,sky); float near=exp(-ax*ax*26.)*.75+exp(-ax*3.4)*.5; vec3 hz=vec3(.50,.57,.67); col=mix(col,hz*.020*uHaze,fog*.35*uW); col+=hz*near*(.018+.05*fog)*uHaze*uW;
        col+=texture2D(ry,uv).rgb*vec3(.86,.92,1.)*uRay*uW*mix(.10,1.,smoothstep(uG.y-.05,uG.y+.02,uv.y)); /* the ground stops the light */ col+=texture2D(bl,uv).rgb*uBloom;
        // halo ring and ghosts, both placed from the light's position on screen
        vec2 q=(uv-uL)*vec2(asp,1.); float r=length(q); vec3 ring=exp(-pow((vec3(r)-.35*vec3(1.026,1.,.974))/.0135,vec3(2.))); ring=mix(vec3(dot(ring,vec3(.333))),ring,.5)*.82+exp(-pow((r-.35)/.05,2.))*.18;
        vec3 gh=vec3(0.); vec2 v=vec2(.5)-uL; for(int i=0;i<3;i++){ float k=i==0?.62:i==1?1.28:1.72, s=i==0?.050:i==1?.105:.034; float g=length((uv-uL-v*k)*vec2(asp,1.)); gh+=smoothstep(s,s*.55,g)*(.45+.55*smoothstep(0.,s,g))*(i==0?vec3(.8,.9,1.):i==1?vec3(1.,.93,.86):vec3(.86,1.,.95))*(i==1?.6:1.); }
        float ex=mix(uExp0,.85,uW); col*=ex; float l=dot(col,vec3(.2126,.7152,.0722)); col=mix(col,mix(vec3(l),col,.15),uW);
        col=aces(col); col=enc(col); vec3 fl=ring*uHalo+gh*uGhost; col+=fl*uLight*uW*(1.-col*.8);
        float dv=length(c); col*=mix(1.-uVig0*dot(c,c)*1.6,smoothstep(.8,.2397,dv*.85),uW);
        float gr=h(gl_FragCoord.xy+fract(uTime)*71.)-.5; col+=gr*mix(.03,.06,uW); gl_FragColor=vec4(col,1.); }`, { t: n(), d: n(), bl: n(), ry: n(), uRes: v2(), uL: v2(), uG: v2(), uW: f(), uTime: f(), uBloom: f(), uHalo: f(), uGhost: f(), uRay: f(), uHaze: f(1), uFocus: f(20), uNear: f(), uFar: f(), uSoft: f(1), uExp0: f(1.1), uRgb0: f(0.1), uVig0: f(0.5), uLight: f(1) });
    this.black = new THREE.DataTexture(new Uint8Array([0, 0, 0, 255]), 1, 1); this.black.needsUpdate = true; this.a = new THREE.Vector3(); this.b = new THREE.Vector3();
  }
  // LOW drops god rays and edge blur, MEDIUM halves the ray samples
  tier() { const st = this.stage; return st.low ? 0 : st.coarse || (navigator.hardwareConcurrency || 8) < 8 || st.perf.drops > 0 ? 1 : 2; }
  size() {
    const { rt: s, low } = this.stage, W = s.width, H = s.height; if (this.rt && this.rt.width === W && this.rt.height === H) return; [this.rt, this.rayRT, this.preRT, ...(this.m || []), ...(this.u || [])].forEach((x) => x?.dispose()); this.rt?.depthTexture.dispose();
    const o = { type: HF, depthBuffer: false }, q = (i) => new THREE.WebGLRenderTarget(Math.max(2, W >> i), Math.max(2, H >> i), o);
    this.rt = new THREE.WebGLRenderTarget(W, H, { type: HF, samples: low ? 0 : 2, depthTexture: new THREE.DepthTexture(W, H, THREE.UnsignedIntType) }); this.m = Array.from({ length: MIPS }, (_, i) => q(i + 1)); this.u = Array.from({ length: MIPS - 1 }, (_, i) => q(i + 1)); this.rayRT = low ? null : q(1); this.preRT = low ? null : q(3);
  }
  render(scene, cam, p) {
    this.size(); const st = this.stage, r = st.renderer, asp = st.w / st.h, tier = this.tier(), F = this.final.uniforms;
    r.setRenderTarget(this.rt); r.setClearColor(0x000000, 1); r.clear(); r.render(scene, cam);
    let src = this.rt; this.m.forEach((x, i) => { const u = this.down.uniforms; u.t.value = src.texture; u.px.value.set(1 / src.width, 1 / src.height); u.uFirst.value = i ? 0 : 1; st.blit(this.down, x); src = x; });
    for (let i = MIPS - 2; i >= 0; i--) { const u = this.up.uniforms; u.t.value = src.texture; u.b.value = this.m[i].texture; u.px.value.set(1 / src.width, 1 / src.height); st.blit(this.up, this.u[i]); src = this.u[i]; }
    // the light and the foot of the beam on screen, this frame
    const L = this.a.copy(p.light).project(cam), G = this.b.copy(p.ground).project(cam); F.uL.value.set(L.x * 0.5 + 0.5, L.y * 0.5 + 0.5); F.uG.value.set(G.x * 0.5 + 0.5, G.y * 0.5 + 0.5);
    const far = Math.max(Math.abs(L.x) - 1, Math.abs(L.y) - 1, 0); F.uLight.value = 1 - Math.min(1, Math.max(0, (far - 0.12) / 0.4)); // fades as the light leaves the frame
    if (tier > 0) { const e = this.pre.uniforms, u = this.rays.uniforms; e.t.value = this.rt.texture; e.d.value = this.rt.depthTexture; e.uNear.value = cam.near; e.uFar.value = cam.far; e.uLz.value = p.focus * 1.1; st.blit(this.pre, this.preRT); u.t.value = this.preRT.texture; u.uL.value.copy(F.uL.value); u.uAsp.value = asp; u.uN.value = tier === 2 ? 60 : 30; u.uI.value = p.glow; u.uT.value = p.still ? 0 : (st.time % 10) * 7; st.blit(this.rays, this.rayRT); }
    F.t.value = this.rt.texture; F.d.value = this.rt.depthTexture; F.bl.value = src.texture; F.ry.value = tier > 0 ? this.rayRT.texture : this.black; F.uRes.value.set(this.rt.width, this.rt.height); F.uTime.value = st.time; F.uNear.value = cam.near; F.uFar.value = cam.far; F.uSoft.value = tier > 0 ? 1 : 0; F.uFocus.value = p.focus;
    F.uW.value = p.w; F.uBloom.value = p.bloom; F.uHalo.value = p.halo; F.uGhost.value = p.ghost; F.uRay.value = p.ray; F.uHaze.value = p.haze; F.uExp0.value = p.exp0; F.uRgb0.value = p.rgb0; F.uVig0.value = p.vig0; st.blit(this.final);
  }
}
