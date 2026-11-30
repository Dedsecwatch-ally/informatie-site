import * as THREE from 'three';
import { noise3, ss } from './stage.js';
import { VN3 } from './glsl.js';

// The Earth's horizon, far behind the surveyor in their own scene. It sinks and fades once the window has opened.
export class Earth {
  constructor() {
    this.mat = new THREE.ShaderMaterial({ transparent: true, depthWrite: false, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor, blendEquation: THREE.AddEquation,
      uniforms: { uN3: { value: noise3() }, uAsp: { value: 1 }, uT: { value: 0 }, uA: { value: 0 }, uRise: { value: 0 } }, vertexShader: 'varying vec2 vUv; void main(){ vUv=uv; gl_Position=vec4(position.xy,.99999,1.); }',
      fragmentShader: `precision highp float; varying vec2 vUv; uniform float uAsp,uT,uA,uRise; ${VN3}
        float fb(vec3 p){ float s=0.,a=.5; for(int i=0;i<6;i++){ s+=a*vn3(p); p=p*2.04+vec3(3.1,1.7,5.3); a*=.5; } return s; }
        void main(){
          float w=max(uAsp,.9); vec2 p=vec2((vUv.x-.5)*uAsp,vUv.y-.5); float R=w*1.85; vec2 c=vec2(-uAsp*.5+w*.10,-.125-R)-vec2(.10*w,.62)*(1.-uRise);
          vec2 q=p-c; float r=length(q), h=r-R;                                   // height above the limb, in screen heights
          float x=q.x/w, lit=mix(1.,.20,smoothstep(.0,.88,x)), aa=.0035; vec3 col=vec3(0.); float m=1.-smoothstep(-aa,aa,h);
          if(m>.001){
            float d=-h; vec3 n=vec3(q/R,sqrt(max(1.-r*r/(R*R),0.))); vec3 k=vec3(n.x*1.6,n.y*1.6,n.z*1.6)+vec3(uT*.0035,0.,uT*.0015);
            vec3 sea=mix(vec3(.008,.105,.330),vec3(.003,.040,.150),smoothstep(0.,.20,d)); sea=mix(sea,vec3(.0008,.006,.030),smoothstep(.08,.56,d));
            // thin, streaked cloud that only just catches the light
            vec3 u=k*vec3(6.,13.,9.)+vec3(fb(k*5.+3.),fb(k*5.+17.),fb(k*5.+29.))*2.2; float cl=smoothstep(.43,.76,fb(u))*smoothstep(.34,.58,fb(k*3.4+41.)); float fine=smoothstep(.46,.74,fb(u*2.7+9.));
            col=sea*(.55+.45*lit)+vec3(.34,.52,.74)*cl*(.08+.26*fine)*mix(.95,.16,smoothstep(.02,.56,d))*lit;
            // the bright band just inside the limb
            col+=vec3(.06,.36,.80)*exp(-d*15.)*.30*lit; col+=vec3(.62,.80,.92)*exp(-d*44.)*.36*lit; col+=vec3(1.,.97,.93)*exp(-pow((d-.010)/.0125,2.))*.62*lit*lit;
          }
          float o=max(h,0.); vec3 air=(vec3(.30,.80,1.)*exp(-o*105.)*.62+vec3(.015,.21,.90)*exp(-pow(o*34.,1.3))*.50+vec3(.01,.06,.30)*exp(-o*22.)*.035)*(.22+.78*lit)*(1.-m);
          vec3 v=max(col,0.)*m+air;
          gl_FragColor=vec4(v*uA,m*uA);
        }` });
    this.mesh = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), this.mat); this.mesh.frustumCulled = false; this.mesh.renderOrder = -10;
  }
  // show: 1 is the full horizon, 0 is gone
  set(show, asp, t) { const u = this.mat.uniforms; this.mesh.visible = show > 0.003; u.uA.value = ss(0, 0.7, show); u.uRise.value = 0.45 + 0.55 * show; u.uAsp.value = asp; u.uT.value = t; }
}
