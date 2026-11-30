import * as THREE from 'three';

// ReelShader: four glossy inks folding into each other, a seamless 10 second loop drawn live. Nothing here knows about the page.
// Pass 1 (FIELD) is the domain-warped height field, at under half size: it is smooth, so nothing is lost. Pass 2 (INK) colours, lights and grains it.
//   const r = new ReelShader(renderer, { low }); r.setSize(w, h); r.update(dt); r.render(); r.texture
//   uTime 0-10 s · uResolution px · uMouse 0-1, y up · uHover 0-1 · uColors[4] ultramarine, saffron, aqua, vermilion (sRGB)
export const LOOP = 10, PEAK = 5;
export const COLORS = ['#2E4BFF', '#FFB21E', '#12C8B4', '#FF4A1C'];
const hex = (c) => new THREE.Vector3(...[1, 3, 5].map((i) => parseInt(c.slice(i, i + 2), 16) / 255));
// The timeline lives in the vertex shader: once per corner, not once per pixel. Every weight is 0, with no slope, at 0 and 10 s, so the loop closes exactly.
const VERT = /* glsl */`varying vec2 vUv; flat varying vec4 vA,vB; flat varying vec4 vC; flat varying float vD; uniform float uTime;
#define PI2 6.28318531
float bump(float a,float b,float c,float d,float t){ return smoothstep(a,b,t)*(1.-smoothstep(c,d,t)); }
void main(){ vUv=uv; gl_Position=vec4(position.xy,0.,1.); float t=mod(uTime,10.),x=t/10.;
  float w=bump(1.6,5.,6.2,10.,t), sp=bump(2.9,5.8,5.8,9.9,t), pk=bump(3.6,5.,6.6,9.2,t);                // tighter swirls; wound around the button; all four inks and brighter lights
  float f=PI2*(x-.34*sin(PI2*x)/PI2); // slow at the ends, fast in the middle
  vA=vec4(w,sp,pk,.05*sin(PI2*x)); vB=vec4(cos(f),sin(f),sin(f+1.1),cos(f+1.1));
  vC=vec4(mix(-1.5,1.3,smoothstep(1.9,4.8,t)),1.-smoothstep(6.4,9.7,t),mix(-1.8,1.9,smoothstep(5.6,9.9,t)),bump(5.4,7.2,7.6,9.95,t)); vD=2.*f+.6; }`; // saffron front and ebb; vermilion front and strength
const HEAD = /* glsl */`precision highp float; varying vec2 vUv; flat varying vec4 vA,vB; flat varying vec4 vC; flat varying float vD; uniform float uTime,uHover; uniform vec2 uResolution,uMouse;
vec2 turn(vec2 p,float a){ float c=cos(a),s=sin(a); return vec2(c*p.x-s*p.y,s*p.x+c*p.y); }`;
const FIELD = HEAD + /* glsl */`
uniform float uPush;
vec2 h22(vec2 p){ vec3 q=fract(vec3(p.xyx)*vec3(.1031,.1030,.0973)); q+=dot(q,q.yzx+33.33); return fract((q.xx+q.yz)*q.zy)*2.-1.; }
float gn(vec2 p){ vec2 i=floor(p),f=p-i,u=f*f*f*(f*(f*6.-15.)+10.); return mix(mix(dot(h22(i),f),dot(h22(i+vec2(1,0)),f-vec2(1,0)),u.x),mix(dot(h22(i+vec2(0,1)),f-vec2(0,1)),dot(h22(i+vec2(1,1)),f-vec2(1,1)),u.x),u.y); }
float fbm(vec2 p,int n){ float s=0.,a=.66; for(int i=0;i<n;i++){ s+=a*gn(p); p=mat2(1.58,1.12,-1.12,1.58)*p+vec2(3.7,1.9); a*=.30; } return s; }
void main(){
  float w=vA.x, sp=vA.y; vec2 asp=vec2(uResolution.x/uResolution.y,1.), p=(vUv-.5)*asp;
  vec2 d=p-(uMouse-.5)*asp; float g=exp(-dot(d,d)*9.)*uPush; p+=(vec2(-d.y,d.x)*.95-d*.55)*g;          // the pointer pushes and turns the liquid
  float r=length(p*vec2(.82,1.)); p=turn(p,sp*2.6*exp(-r*r*2.4)); p*=1.-.10*sp*exp(-r*r*5.);
  vec2 c1=vB.xy,c2=vB.zw,c3=vec2(cos(vD),sin(vD));
  p=p*mix(1.0,1.34,w)*mix(1.18,1.,step(1.,asp.x))+vec2(2.3,7.1); float k=mix(1.3,1.65,w);
  vec2 q=vec2(fbm(p+c1*.55,OCT-1),fbm(p+vec2(5.2,1.3)+c2*.55,OCT-1));
  vec2 s=vec2(fbm(p+k*q+vec2(1.7,9.2)+c2*.42,OCT-1),fbm(p+k*q+vec2(8.3,2.8)+c1*.36+c3*.06,OCT-1));
  gl_FragColor=vec4(fbm(p+(k+.35)*s+c3*.05,OCT),q.x,s.x,s.y);
}`;
const INK = HEAD + /* glsl */`
uniform sampler2D tF; uniform vec2 px,uText; uniform vec3 uColors[4]; uniform float uScrim,uGrain;
const vec3 INKC=vec3(.0545,.0588,.0784), PAPER=vec3(.9569,.9490,.9333);
vec3 lin(vec3 c){ return c*c; } vec3 enc(vec3 c){ return sqrt(max(c,0.)); } // a square is close enough to the display curve, and never reads darker than it is
float p32(float x){ x*=x; x*=x; x*=x; x*=x; return x*x; }
float lum(vec3 c){ return dot(c,vec3(.2126,.7152,.0722)); }
float h12(vec2 p){ vec3 q=fract(vec3(p.xyx)*.1031); q+=dot(q,q.yzx+33.33); return fract((q.x+q.y)*q.z); }
void main(){
  float w=vA.x, pk=vA.z; vec2 asp=vec2(uResolution.x/uResolution.y,1.), p=(vUv-.5)*asp, n2=vUv*2.-1.;
  vec4 F=texture2D(tF,vUv); vec2 e=px*1.5;
  #define S(a,b) texture2D(tF,vUv+e*vec2(a,b)).x
  float a=S(-1,1),c=S(1,1),g=S(-1,-1),k=S(1,-1); vec2 G=vec2(c+k-a-g,a+c-g-k)/(4.*e*asp); float H=(a+c+g+k)*.17+F.x*.32;
  float v=1./(1.+exp(-7.5*H));                                                                            // even share of 0 to 1
  // how much of each ink there is, here and now
  float diag=(n2.x+n2.y)*.5, flood=smoothstep(.45,-.45,diag-vC.x+F.y*.9)*vC.y;
  float sd=(n2.x*.9-n2.y*.25-vC.z+F.z*.9)/.72, sweep=exp(-sd*sd)*vC.w;
  vec4 m=vec4(.90,.0,.10,.0); m=mix(m,vec4(.40,.40,.20,.0),flood); m=mix(m,vec4(.34,.22,.20,.24),pk*(.45+.55*flood)); m=mix(m,vec4(.16,.16,.04,.64),sweep*.9); m/=dot(m,vec4(1.));
  // palette ramp: ultramarine, aqua, saffron, vermilion
  float b1=m.x,b2=m.x+m.z,b3=m.x+m.z+m.y, s=mix(.040,.034,w); vec3 e3=vec3(smoothstep(b1-s,b1+s,v)*smoothstep(0.,.05,1.-b1),smoothstep(b2-s,b2+s,v)*smoothstep(0.,.05,m.y+m.w),smoothstep(b3-s,b3+s,v)*smoothstep(0.,.05,m.w));
  vec3 U=lin(uColors[0]),Y=lin(uColors[1]),A=lin(uColors[2]),V=lin(uColors[3]);
  vec3 col=mix(U*mix(.62,1.10,smoothstep(.0,.65,v)),A,e3.x); col=mix(col,Y,e3.y); col=mix(col,V,e3.z);
  float rib=1.-smoothstep(.0,.036,abs(F.w-.06+vA.w)-.010); col=mix(col,A,rib*.8*(1.-e3.x)*(1.-pk*.5)*(1.-sweep));   // aqua ribbons drifting through
  // thick paint: each ink has a lip where it meets the next
  vec3 lip=e3*(1.-e3)*4.; float edge=max(lip.x,max(lip.y,lip.z)); vec3 N=normalize(vec3(-G*(mix(.50,.31,w)+.34*edge),1.));
  vec3 L=normalize(vec3(-.45,.62,.66)); float df=dot(N,L)*.5+.5; col*=mix(.42,1.16,smoothstep(.28,.98,df));
  float fold=smoothstep(.10,-.34,H)*.34+smoothstep(.25,1.,1.-N.z)*.42; col=mix(col,lin(INKC),clamp(fold,0.,.62));
  vec3 R=normalize(L+vec3(0.,0.,1.)); float sp=p32(max(dot(N,R),0.)), sh=p32(max(dot(N,vec3(.502,-.274,.821)),0.)); float slope=smoothstep(.06,.34,1.-N.z);
  col+=lin(PAPER)*(sp*mix(.26,.48,pk)*(.35+.65*slope)+sh*.05*slope); col+=U*(1.-N.z)*(1.-N.z)*.22;
  col=mix(vec3(lum(col)),col,1.+.10*uHover);
  col*=1.-.34*smoothstep(.45,1.35,length(n2*vec2(.92,.96)));
  vec3 o=enc(min(col,vec3(1.)));
  // reading: an ink scrim towards the middle, then a ceiling on brightness behind the words, so white keeps 3:1 on every frame
  o=mix(o,INKC,.30*uScrim*smoothstep(1.2,.30,length(n2*vec2(.85,1.05)))); vec2 bx=max(abs(vUv-.5)-uText,0.)*asp; float z=uScrim*(1.-smoothstep(.0,.34,length(bx))); float Lo=lum(lin(o)); o*=mix(1.,sqrt(min(1.,.262/max(Lo,1e-4))),z);
  o+=(h12(gl_FragCoord.xy+floor(uTime*24.)*vec2(17.13,9.71))-.5)*uGrain; gl_FragColor=vec4(o,1.);
}`;

export class ReelShader {
  constructor(renderer, { low = false } = {}) {
    this.renderer = renderer; this.rate = 1; this.over = 0; this.inside = 0; this.mouse = new THREE.Vector2(0.5, 0.5); this.w = this.h = 0; const v2 = (x = 0, y = 0) => ({ value: new THREE.Vector2(x, y) });
    this.uniforms = { uTime: { value: 0 }, uResolution: v2(1, 1), uMouse: v2(0.5, 0.5), uHover: { value: 0 }, uPush: { value: 0 }, uColors: { value: COLORS.map(hex) }, uScrim: { value: 1 }, uGrain: { value: 0.04 }, uText: v2(0.34, 0.1), tF: { value: null }, px: v2() };
    const mk = (fragmentShader, defines = {}) => new THREE.ShaderMaterial({ vertexShader: VERT, fragmentShader, defines, uniforms: this.uniforms, depthTest: false, depthWrite: false, blending: THREE.NoBlending });
    this.field = mk(FIELD, { OCT: low ? 3 : 4 }); this.ink = mk(INK); this.quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), this.ink); this.quad.frustumCulled = false; this.scene = new THREE.Scene(); this.scene.add(this.quad); this.cam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
    const rt = (type) => new THREE.WebGLRenderTarget(2, 2, { type, depthBuffer: false, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter }); this.rtF = rt(THREE.HalfFloatType); this.rt = rt(THREE.UnsignedByteType); this.uniforms.tF.value = this.rtF.texture;
  }
  get texture() { return this.rt.texture; }
  // in device pixels
  setSize(w, h) { w = Math.max(2, Math.round(w)); h = Math.max(2, Math.round(h)); if (w === this.w && h === this.h) return; this.w = w; this.h = h; this.rt.setSize(w, h); const fw = Math.max(2, Math.round(w * 0.36)), fh = Math.max(2, Math.round(h * 0.36)); this.rtF.setSize(fw, fh); this.uniforms.uResolution.value.set(w, h); this.uniforms.px.value.set(1 / fw, 1 / fh); }
  // over: the play button is hovered. inside: the pointer is on the card.
  update(dt, paused = false) {
    const u = this.uniforms, k = 1 - Math.pow(0.9, dt * 60); u.uHover.value += (this.over - u.uHover.value) * k; u.uPush.value += (this.inside - u.uPush.value) * k; u.uMouse.value.lerp(this.mouse, k); this.rate = 1 + 0.3 * u.uHover.value; if (!paused) u.uTime.value = (u.uTime.value + dt * this.rate) % LOOP;
  }
  pass(mat, target) { this.quad.material = mat; this.renderer.setRenderTarget(target); this.renderer.render(this.scene, this.cam); }
  // to its own texture, or to the given target (null is the canvas)
  render(target = this.rt) { this.pass(this.field, this.rtF); this.pass(this.ink, target); this.renderer.setRenderTarget(null); }
  dispose() { [this.rt, this.rtF, this.field, this.ink, this.quad.geometry].forEach((x) => x.dispose()); }
}
