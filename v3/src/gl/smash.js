import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';

// What the end of the cinematic sequence is built of: the corridor, and the glass that breaks. Nothing here moves on its own; cine.js drives it all from the scroll.
// Brand alternative: { wall: '#c9351b', decal: '#fff1ec' }
export const ROOM_PALETTE = { wall: '#1b2cf5', decal: '#eef0ff' };
const SEG = 4, SEGS = 12, HALF = 1.5; export const LOOP = SEG * SEGS;
const seeded = (s) => () => { s = (s * 16807) % 2147483647; return s / 2147483647; };
const arch = (w, h) => { const s = new THREE.Shape(), r = w / 2; s.moveTo(-r, 0); s.lineTo(r, 0); s.lineTo(r, h); s.absarc(0, h, r, 0, Math.PI, false); s.lineTo(-r, 0); return new THREE.ShapeGeometry(s, 20); };

export class Corridor {
  constructor(scene) {
    const wall = new THREE.Color(ROOM_PALETTE.wall); this.parts = [];
    // surface: 0 floor, 1 ceiling, 2 left, 3 right. u runs across it, v (or u, on a wall) along the corridor.
    const lay = (g, surface, lift, z) => { const d = HALF - lift; if (surface === 0) g.rotateX(-Math.PI / 2).translate(0, -d, z); else if (surface === 1) g.rotateX(Math.PI / 2).translate(0, d, z); else g.rotateY(surface === 2 ? Math.PI / 2 : -Math.PI / 2).translate(surface === 2 ? -d : d, 0, z); return g; };
    const walls = [0, 1, 2, 3].map((s) => lay(new THREE.PlaneGeometry(s < 2 ? HALF * 2 : LOOP, s < 2 ? LOOP : HALF * 2), s, 0, -LOOP / 2)), windows = [], frames = [], decals = [], rnd = seeded(4177);
    for (let k = 0; k < SEGS; k++) {
      for (const s of [2, 3]) for (const o of [1, 3]) { windows.push(lay(arch(0.78, 1.25).translate(0, -1.12, 0), s, 0.012, -(k * SEG + o))); frames.push(lay(arch(1.02, 1.28).translate(0, -1.16, 0), s, 0.006, -(k * SEG + o))); }
      for (let s = 0; s < 4; s++) for (let i = 0, n = 3 + Math.floor(rnd() * 2); i < n; i++) {
        const r = 0.2 + rnd() * rnd() * 0.6, kind = rnd(), w = 0.16 + rnd() * 0.1, ring = (x) => new THREE.RingGeometry(r * (1 - w * 1.6), r, 56).translate(x, 0, 0);
        const g = kind < 0.28 ? new THREE.CircleGeometry(r * 0.75, 48) : kind < 0.68 ? ring(0) : mergeGeometries([ring(-r * 0.72), ring(r * 0.72)]);
        const along = (i + 0.2 + rnd() * 0.6) * (SEG / n) - SEG / 2, across = (rnd() - 0.5) * 2 * Math.max(0, HALF - r * (kind < 0.68 ? 1 : 1.75)); g.rotateZ((rnd() - 0.5) * 0.9).scale(1, 0.9 + rnd() * 0.2, 1); if (s < 2) g.translate(across, along, 0); else g.translate(along, across, 0); decals.push(lay(g, s, 0.002, -(k * SEG + SEG / 2)));
      }
    }
    const wm = new THREE.MeshStandardMaterial({ color: wall, roughness: 0.9, side: THREE.DoubleSide });
    // the windows light the walls: each repeats every two units, so the light is worked out per pixel instead of with two dozen lamps
    wm.onBeforeCompile = (s) => {
      s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vWp,vWn;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvWp=(modelMatrix*vec4(position,1.)).xyz; vWn=normal;');
      s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec3 vWp,vWn;').replace('#include <emissivemap_fragment>', `{ float z=mod(vWp.z,2.)-1.,G=0.; for(int i=-2;i<=2;i++) for(int k=0;k<2;k++){ float sd=k==0?-1.:1.; vec3 L=vec3(sd*1.48,-.15,float(i)*2.)-vec3(vWp.xy,z); float d2=dot(L,L),d=sqrt(d2); G+=max(dot(vWn,L)/d,0.)*(.25+.75*max(L.x*sd/d,0.))/(d2+.22); }
        totalEmissiveRadiance+=diffuseColor.rgb*(.16+G*.62)+vec3(.05,.10,.32)*G*.34; }`);
    };
    const add = (list, mat) => { const g = mergeGeometries(list); for (let i = 0; i < 2; i++) { const m = new THREE.Mesh(g, mat); m.frustumCulled = false; m.userData.i = i; scene.add(m); this.parts.push(m); } };
    add(walls, wm); add(frames, new THREE.MeshBasicMaterial({ color: wall.clone().multiplyScalar(0.3) })); add(windows, new THREE.MeshBasicMaterial({ color: new THREE.Color(2.1, 2.2, 2.6), toneMapped: false })); add(decals, new THREE.MeshBasicMaterial({ color: new THREE.Color(ROOM_PALETTE.decal).multiplyScalar(0.88), polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -2 }));
    // big shapes close to the lens, only for the rush in
    const near = []; for (let i = 0; i < 9; i++) { const a = i * 2.4, r = 0.85 + (i % 3) * 0.2, off = i % 4 === 3 ? 0.55 : 0.95; near.push((i % 4 === 3 ? new THREE.CircleGeometry(0.42, 48) : new THREE.RingGeometry(r * 0.76, r, 72)).rotateY(Math.sin(i) * 0.5).translate(Math.cos(a) * off, Math.sin(a) * off, -2.5 - i * 3.3)); }
    this.near = new THREE.Mesh(mergeGeometries(near), new THREE.MeshBasicMaterial({ color: new THREE.Color(ROOM_PALETTE.decal).multiplyScalar(0.72), side: THREE.DoubleSide })); this.near.frustumCulled = false; scene.add(this.near);
  }
  // z: the camera's place along the corridor. The loop of segments is set down around it.
  at(z) { const n = Math.floor(-z / LOOP); for (const m of this.parts) m.position.z = -(n + m.userData.i) * LOOP; this.near.visible = z > -30; }
}

// Delaunay triangles of a few hundred points (Bowyer and Watson).
function delaunay(pts) {
  const n = pts.length, P = [...pts, [-30, -30], [30, -30], [0, 40]], circ = (a, b, c) => { const [ax, ay] = P[a], [bx, by] = P[b], [cx, cy] = P[c], d = 2 * (ax * (by - cy) + bx * (cy - ay) + cx * (ay - by)), A = ax * ax + ay * ay, B = bx * bx + by * by, D = cx * cx + cy * cy, x = (A * (by - cy) + B * (cy - ay) + D * (ay - by)) / d, y = (A * (cx - bx) + B * (ax - cx) + D * (bx - ax)) / d; return { t: [a, b, c], x, y, r: (ax - x) ** 2 + (ay - y) ** 2 }; };
  let T = [circ(n, n + 1, n + 2)];
  for (let i = 0; i < n; i++) { const edge = new Map(), keep = []; for (const c of T) { if ((P[i][0] - c.x) ** 2 + (P[i][1] - c.y) ** 2 < c.r) { for (const [a, b] of [[0, 1], [1, 2], [2, 0]]) { const u = c.t[a], v = c.t[b], k = Math.min(u, v) * 4096 + Math.max(u, v); if (edge.has(k)) edge.delete(k); else edge.set(k, [u, v]); } } else keep.push(c); } for (const [u, v] of edge.values()) { const c = circ(u, v, i); if (Number.isFinite(c.r)) keep.push(c); } T = keep; }
  return T.filter((c) => c.t.every((k) => k < n)).map((c) => c.t);
}

const CRACK = `precision highp float; varying vec2 vP; uniform vec2 uImp; uniform float uC,uA;
  float h(vec2 p){ return fract(sin(dot(p,vec2(127.1,311.7)))*43758.5453); }
  float jag(float id,float x){ float i=floor(x),f=x-i; return mix(h(vec2(id,i)),h(vec2(id,i+1.)),f)-.5; }
  void main(){ vec2 q=vP-uImp; float r=length(q),a=atan(q.y,q.x)/6.2831853+.5,n=16.,s=floor(a*n); float reach=uC*2.3;
    float c=(s+.5+(h(vec2(s,3.))-.5)*.5)/n; float off=jag(s,r*5.)*.05*smoothstep(0.,.2,r)+jag(s+40.,r*19.)*.009; float d=abs((a-c)*6.2831853*r+off); float stop=.55+h(vec2(s,9.))*1.5;
    float w=.0016+.0022*smoothstep(1.2,0.,r); float in_=smoothstep(.015,.07,r); float L=(1.-smoothstep(w,w*2.2,d))*step(r,stop)*in_, g=exp(-d*90.)*step(r,stop)*in_;
    for(int i=0;i<3;i++){ float R=i==0?.13:i==1?.34:.68; float k=floor(a*26.+float(i)*.37),fr=fract(a*26.+float(i)*.37); float e=mix(h(vec2(k,float(i))),h(vec2(mod(k+1.,26.),float(i))),fr); float dr=abs(r-R*(.84+.32*e)); float on=step(.36,h(vec2(k,float(i)+20.))); L=max(L,(1.-smoothstep(w,w*2.2,dr))*on); g=max(g,exp(-dr*70.)*on); }
    float hit=exp(-r*34.)*smoothstep(0.,.1,uC); float front=1.-smoothstep(reach-.08,reach,r); float I=(L*.95+g*.09)*front*smoothstep(0.,.02,uC)+hit*.35; gl_FragColor=vec4(vec3(.86,.92,1.)*I*uA,1.); }`;
const SHARD_V = `attribute vec3 aC,aN; attribute vec4 aR; uniform float uB; uniform vec2 uImp; varying vec3 vN,vV; varying vec2 vUv2; varying float vR,vT;
  mat3 rot(vec3 k,float a){ float c=cos(a),s=sin(a),o=1.-c; return mat3(o*k.x*k.x+c,o*k.x*k.y+k.z*s,o*k.x*k.z-k.y*s,o*k.x*k.y-k.z*s,o*k.y*k.y+c,o*k.y*k.z+k.x*s,o*k.x*k.z+k.y*s,o*k.y*k.z-k.x*s,o*k.z*k.z+c); }
  void main(){ vec2 d=aC.xy-uImp; float l=length(d); vec2 dir=l>1e-4?d/l:vec2(0.,1.); float t=max(0.,uB-l*.09); float near=exp(-l*1.5);
    mat3 M=rot(normalize(aR.xyz-.5+vec3(.02)),t*(3.+aR.w*9.)); vec3 q=M*(position-aC)*mix(1.,.82,smoothstep(0.,.06,t)); vec3 p=aC+q;
    p.xy+=dir*t*(.7+aR.y*2.1+near*.9)+(aR.zw-.5)*t*.7; p.z+=t*(.5+aR.x*4.6*(.45+near)); p.y-=t*t*(.5+aR.z*1.1);
    vec4 m=modelViewMatrix*vec4(p,1.); vN=normalMatrix*(M*aN); vV=-m.xyz; vUv2=aC.xy; vR=aR.w; vT=smoothstep(0.,.05,t); gl_Position=projectionMatrix*m; }`;
const SHARD_F = `precision highp float; varying vec3 vN,vV; varying vec2 vUv2; varying float vR,vT; uniform sampler2D tMap; uniform float uFade; uniform vec2 uS; uniform vec3 uWall;
  void main(){ vec3 n=normalize(vN),v=normalize(vV); if(dot(n,v)<0.) n=-n; float f=dot(n,v),fr=pow(1.-f,3.);
    vec3 film=.5+.5*cos(6.2831853*(vec3(.0,.33,.60)+f*1.35+vR*.45)); vec3 base=mix(vec3(.012,.05,.16),film*vec3(.16,.30,.55),.6)+uWall*.12;
    vec3 scr=texture2D(tMap,clamp(vUv2/uS+.5+n.xy*.16,0.,1.)).rgb; float spec=pow(max(dot(reflect(-v,n),normalize(vec3(-.4,.7,.6))),0.),42.);
    vec3 col=base+min(scr,vec3(1.4))*.14+film*fr*.7+vec3(.9,.95,1.)*spec*1.5; float a=clamp(.30+fr*.5+spec,0.,1.)*vT*uFade; gl_FragColor=vec4(col*a,a); }`;

// The pane: faint and whole, then cracked, then in pieces. Its group sits on the screen.
export class Glass {
  constructor(group, { w, h }, map, env, low) {
    const uImp = this.imp = { value: new THREE.Vector2() }; this.map = map;
    this.pane = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshPhysicalMaterial({ color: '#a9b8ff', transparent: true, opacity: 0.12, roughness: 0.05, metalness: 0.9, iridescence: 0.4, envMap: env, envMapIntensity: 0.3, depthWrite: false })); this.pane.renderOrder = 2;
    this.crack = new THREE.Mesh(this.pane.geometry, new THREE.ShaderMaterial({ transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, uniforms: { uImp, uC: { value: 0 }, uA: { value: 1 } }, vertexShader: 'varying vec2 vP; void main(){ vP=position.xy; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.); }', fragmentShader: CRACK })); this.crack.position.z = 0.002; this.crack.renderOrder = 3;
    // points crowd towards the blow; every triangle of them becomes a thin prism
    const rnd = seeded(90210), want = low ? 110 : 220, pts = [], edge = low ? 5 : 7; for (let i = 0; i <= edge; i++) for (const s of [-1, 1]) { const t = i / edge - 0.5; pts.push([t * w, (s * h) / 2 + (i % 2) * 1e-5 * s]); if (i && i < edge) pts.push([(s * w) / 2 + (i % 2) * 1e-5 * s, t * h]); }
    while (pts.length < want / 2 + edge * 2 + 2) { const a = rnd() * 6.2832, r = Math.pow(rnd(), 1.5) * w * 0.62, x = Math.cos(a) * r, y = Math.sin(a) * r * 0.8 + h * 0.06; if (Math.abs(x) < w * 0.485 && Math.abs(y) < h * 0.475) pts.push([x, y]); }
    const P = [], N = [], CC = [], R = []; let tri = delaunay(pts).filter(([a, b, c]) => Math.abs((pts[b][0] - pts[a][0]) * (pts[c][1] - pts[a][1]) - (pts[c][0] - pts[a][0]) * (pts[b][1] - pts[a][1])) > 1e-3); this.count = tri.length;
    for (const t of tri) {
      let v = t.map((k) => pts[k]); if ((v[1][0] - v[0][0]) * (v[2][1] - v[0][1]) - (v[2][0] - v[0][0]) * (v[1][1] - v[0][1]) < 0) v = [v[0], v[2], v[1]]; const c = [(v[0][0] + v[1][0] + v[2][0]) / 3, (v[0][1] + v[1][1] + v[2][1]) / 3, 0], q = [rnd(), rnd(), rnd(), rnd()], z = 0.011;
      const put = (x, y, k, n) => { P.push(x, y, k); N.push(...n); CC.push(...c); R.push(...q); }; for (const [s, o] of [[1, [0, 1, 2]], [-1, [0, 2, 1]]]) for (const i of o) put(v[i][0], v[i][1], s * z, [0, 0, s]);
      for (let i = 0; i < 3; i++) { const a = v[i], b = v[(i + 1) % 3], l = Math.hypot(b[0] - a[0], b[1] - a[1]), n = [(b[1] - a[1]) / l, (a[0] - b[0]) / l, 0]; for (const [p, k] of [[a, -z], [b, -z], [b, z], [a, -z], [b, z], [a, z]]) put(p[0], p[1], k, n); }
    }
    const g = new THREE.BufferGeometry(), at = (k, a, n) => g.setAttribute(k, new THREE.Float32BufferAttribute(a, n)); at('position', P, 3); at('aN', N, 3); at('aC', CC, 3); at('aR', R, 4);
    this.shards = new THREE.Mesh(g, new THREE.ShaderMaterial({ transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor, uniforms: { uImp, uB: { value: 0 }, uFade: { value: 1 }, tMap: { value: map }, uS: { value: new THREE.Vector2(w, h) }, uWall: { value: new THREE.Color(ROOM_PALETTE.wall) } }, vertexShader: SHARD_V, fragmentShader: SHARD_F })); this.shards.renderOrder = 4; this.shards.frustumCulled = false;
    group.add(this.pane, this.crack, this.shards);
  }
  // crack: how far the cracks have run. burst: how far the pieces have flown. fade: what is left of them.
  set(show, crack, burst, fade) {
    this.pane.visible = show > 0.01 && burst <= 0; this.pane.material.opacity = 0.12 * show; this.crack.visible = crack > 0 && burst < 0.05; this.crack.material.uniforms.uC.value = crack; this.crack.material.uniforms.uA.value = 1 - Math.min(1, burst / 0.05);
    this.shards.visible = burst > 0 && fade > 0.004; const u = this.shards.material.uniforms; u.uB.value = burst; u.uFade.value = fade;
  }
}
// The screen's own light, spilling onto the black behind the monitor.
export function spill(w, h) {
  const m = new THREE.Mesh(new THREE.PlaneGeometry(w * 2.6, h * 2.8), new THREE.ShaderMaterial({ transparent: true, depthWrite: false, fog: false, blending: THREE.AdditiveBlending, uniforms: { uC: { value: new THREE.Color(ROOM_PALETTE.wall) }, uA: { value: 0 }, uS: { value: new THREE.Vector2(w, h) } }, vertexShader: 'varying vec2 vP; void main(){ vP=position.xy; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.); }', fragmentShader: 'varying vec2 vP; uniform vec2 uS; uniform vec3 uC; uniform float uA; void main(){ vec2 q=max(abs(vP)-uS*.5,0.); float d=length(q); gl_FragColor=vec4(uC*uA*(exp(-d*7.)*.75+exp(-d*2.2)*.25)*smoothstep(1.5,.6,d),1.); }' })); m.position.z = -0.16; m.renderOrder = -6; return m;
}
