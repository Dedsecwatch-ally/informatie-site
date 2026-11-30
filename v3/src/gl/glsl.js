export const NOISE = /* glsl */`
float hash1(float n){ return fract(sin(n)*43758.5453); }
float hash2(vec2 p){ return fract(sin(dot(p,vec2(127.1,311.7)))*43758.5453); }
float h31(vec3 p){ p=fract(p*vec3(.1031,.1030,.0973)); p+=dot(p,p.yxz+33.33); return fract((p.x+p.y)*p.z); }
// value noise with analytic derivative: xyz = gradient, w = value
vec4 noised(vec3 x){ vec3 i=floor(x),w=fract(x),u=w*w*w*(w*(w*6.-15.)+10.),du=30.*w*w*(w*(w-2.)+1.);
  float a=h31(i),b=h31(i+vec3(1,0,0)),c=h31(i+vec3(0,1,0)),d=h31(i+vec3(1,1,0)),e=h31(i+vec3(0,0,1)),f=h31(i+vec3(1,0,1)),g=h31(i+vec3(0,1,1)),h=h31(i+vec3(1,1,1));
  float k1=b-a,k2=c-a,k3=e-a,k4=a-b-c+d,k5=a-c-e+g,k6=a-b-e+f,k7=-a+b+c-d+e-f-g+h;
  return vec4(du*vec3(k1+k4*u.y+k6*u.z+k7*u.y*u.z,k2+k5*u.z+k4*u.x+k7*u.z*u.x,k3+k6*u.x+k5*u.y+k7*u.x*u.y),a+k1*u.x+k2*u.y+k3*u.z+k4*u.x*u.y+k5*u.y*u.z+k6*u.z*u.x+k7*u.x*u.y*u.z); }
vec3 curl(vec3 p){ vec3 a=noised(p).xyz,b=noised(p+vec3(31.4,17.2,-9.7)).xyz,c=noised(p+vec3(-12.1,47.9,23.3)).xyz; return vec3(c.y-b.z,a.z-c.x,b.x-a.y); }`;
export const FS_VERT = `varying vec2 vUv; void main(){ vUv=uv; gl_Position=vec4(position.xy,0.,1.); }`;
export const ENC = /* glsl */`vec3 enc(vec3 c){ return mix(c*12.92,1.055*pow(max(c,1e-5),vec3(1./2.4))-.055,step(.0031308,c)); }
vec3 aces(vec3 x){ return clamp((x*(2.51*x+.03))/(x*(2.43*x+.59)+.14),0.,1.); }`;

// Same quintic value noise as noised().w, but one hardware-filtered fetch instead of eight hashes.
export const VN3 = /* glsl */`uniform sampler3D uN3; float vn3(vec3 x){ vec3 i=floor(x),f=x-i; f=f*f*f*(f*(f*6.-15.)+10.); return texture(uN3,(i+f+.5)/32.).r; }`;
