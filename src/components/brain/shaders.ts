/* GLSL for the brain surface. One program per part, selected with KIND:
   0 cortex hemisphere, 1 cerebellum, 2 brain stem. */

const NOISE = /* glsl */ `
// Simplex noise by Ian McEwan, Ashima Arts (MIT licence).
vec3 mod289(vec3 x){return x-floor(x*(1.0/289.0))*289.0;}
vec4 mod289(vec4 x){return x-floor(x*(1.0/289.0))*289.0;}
vec4 permute(vec4 x){return mod289(((x*34.0)+1.0)*x);}
vec4 taylorInvSqrt(vec4 r){return 1.79284291400159-0.85373472095314*r;}
float snoise(vec3 v){
  const vec2 C=vec2(1.0/6.0,1.0/3.0);
  const vec4 D=vec4(0.0,0.5,1.0,2.0);
  vec3 i=floor(v+dot(v,C.yyy));
  vec3 x0=v-i+dot(i,C.xxx);
  vec3 g=step(x0.yzx,x0.xyz);
  vec3 l=1.0-g;
  vec3 i1=min(g.xyz,l.zxy);
  vec3 i2=max(g.xyz,l.zxy);
  vec3 x1=x0-i1+C.xxx;
  vec3 x2=x0-i2+C.yyy;
  vec3 x3=x0-D.yyy;
  i=mod289(i);
  vec4 p=permute(permute(permute(i.z+vec4(0.0,i1.z,i2.z,1.0))+i.y+vec4(0.0,i1.y,i2.y,1.0))+i.x+vec4(0.0,i1.x,i2.x,1.0));
  float n_=0.142857142857;
  vec3 ns=n_*D.wyz-D.xzx;
  vec4 j=p-49.0*floor(p*ns.z*ns.z);
  vec4 x_=floor(j*ns.z);
  vec4 y_=floor(j-7.0*x_);
  vec4 x=x_*ns.x+ns.yyyy;
  vec4 y=y_*ns.x+ns.yyyy;
  vec4 h=1.0-abs(x)-abs(y);
  vec4 b0=vec4(x.xy,y.xy);
  vec4 b1=vec4(x.zw,y.zw);
  vec4 s0=floor(b0)*2.0+1.0;
  vec4 s1=floor(b1)*2.0+1.0;
  vec4 sh=-step(h,vec4(0.0));
  vec4 a0=b0.xzyw+s0.xzyw*sh.xxyy;
  vec4 a1=b1.xzyw+s1.xzyw*sh.zzww;
  vec3 p0=vec3(a0.xy,h.x);
  vec3 p1=vec3(a0.zw,h.y);
  vec3 p2=vec3(a1.xy,h.z);
  vec3 p3=vec3(a1.zw,h.w);
  vec4 norm=taylorInvSqrt(vec4(dot(p0,p0),dot(p1,p1),dot(p2,p2),dot(p3,p3)));
  p0*=norm.x;p1*=norm.y;p2*=norm.z;p3*=norm.w;
  vec4 m=max(0.6-vec4(dot(x0,x0),dot(x1,x1),dot(x2,x2),dot(x3,x3)),0.0);
  m=m*m;
  return 42.0*dot(m*m,vec4(dot(p0,x0),dot(p1,x1),dot(p2,x2),dot(p3,x3)));
}
`;

const COMMON = /* glsl */ `
#define N_REGIONS 9
uniform float uTime;
uniform vec3 uSeed;
uniform float uFreq;
uniform float uBands;
uniform vec3 uSeeds[N_REGIONS];
uniform float uBias[N_REGIONS];
uniform vec3 uColors[N_REGIONS];
uniform float uGlow[N_REGIONS];
uniform vec3 uColor;
uniform float uGlowOne;
uniform float uPrivate;

${NOISE}

// Nearest-seed regions on the pre-shape direction, with a soft blend at borders.
void regions(vec3 dir, out vec3 col, out float glow, out float priv){
#if KIND == 0
  float best=-9.0; float second=-9.0; int bi=0; int si=0;
  for(int i=0;i<N_REGIONS;i++){
    float s=dot(dir,uSeeds[i])-uBias[i];
    if(s>best){second=best;si=bi;best=s;bi=i;}
    else if(s>second){second=s;si=i;}
  }
  float w=0.5+0.5*smoothstep(0.0,0.085,best-second);
  col=uColors[bi]*w+uColors[si]*(1.0-w);
  glow=uGlow[bi]*w+uGlow[si]*(1.0-w);
  float pi=float(PRIVATE_INDEX);
  priv=(float(bi)==pi?w:(float(si)==pi?1.0-w:0.0));
  priv=smoothstep(0.35,0.75,priv);
#else
  col=uColor; glow=uGlowOne; priv=0.0;
#endif
}

// Distance from p to segment ab, in 2D.
float segDist(vec2 p, vec2 a, vec2 b){
  vec2 pa=p-a, ba=b-a;
  return length(pa-ba*clamp(dot(pa,ba)/dot(ba,ba),0.0,1.0));
}

// Surface relief. Returns height in [0,1] (1 = crown of a gyrus) and writes
// "line", a mask that is 1 at the bottom of a sulcus.
float relief(vec3 p, float priv, out float line){
#if KIND == 0
  vec3 q=p*uFreq+uSeed;
  vec3 w=vec3(snoise(q*0.5+vec3(11.3,0.0,0.0)),snoise(q*0.5+vec3(0.0,27.1,0.0)),snoise(q*0.5+vec3(0.0,0.0,-5.7)));
  float n=snoise(q+w*0.75);
#ifdef HQ
  n+=0.14*snoise(q*2.2-w*0.4+3.3);
#endif
  // Contour bands of warped noise read as long winding gyri.
  float r=abs(sin(n*uBands*3.14159265));
  // Lateral (Sylvian) fissure and the central sulcus, the two landmarks.
  float lat=smoothstep(0.22,0.42,p.x);
  float sylvian=segDist(p.zy,vec2(0.66,-0.27),vec2(-0.28,0.07));
  float central=segDist(p.zy,vec2(0.02,0.62),vec2(0.16,0.02));
  float fissure=max(exp(-pow(sylvian/0.045,2.0)),0.7*exp(-pow(central/0.035,2.0)))*lat;
  r=min(r,1.0-fissure);
  float h=pow(clamp(r,0.0,1.0),0.5);
  line=1.0-smoothstep(0.0,0.26,r);
  // The Private Zone is deliberately featureless: relief fades out.
  h=mix(h,0.82,priv*0.92);
  line*=1.0-priv;
  return h;
#elif KIND == 1
  float n=snoise(p*vec3(2.2,5.0,2.2)+uSeed);
  float r=abs(sin(p.y*62.0+n*2.4+p.z*9.0));
  line=1.0-smoothstep(0.0,0.32,r);
  return pow(r,0.6);
#else
  float r=abs(sin(atan(p.z,p.x)*9.0+snoise(p*3.0)*0.8));
  line=1.0-smoothstep(0.0,0.25,r);
  return pow(r,0.7);
#endif
}
`;

export const BRAIN_VERTEX = /* glsl */ `
uniform float uDepth;
attribute vec3 aDir;
varying vec3 vPos;
varying vec3 vDir;
varying vec3 vN;
varying vec3 vView;
${COMMON}
void main(){
  vPos=position;
  vDir=aDir;
  vec3 col; float glow; float priv; float line;
  regions(normalize(aDir),col,glow,priv);
  float h=relief(position,priv,line);
  vec3 displaced=position+normal*(h-1.0)*uDepth;
  vec4 mv=modelViewMatrix*vec4(displaced,1.0);
  vView=mv.xyz;
  vN=normalize(normalMatrix*normal);
  gl_Position=projectionMatrix*mv;
}
`;

export const BRAIN_FRAGMENT = /* glsl */ `
uniform float uBump;
uniform float uDim;
uniform float uPulse;
uniform float uSpeed;
uniform float uEnergy;
uniform float uOpacity;
varying vec3 vPos;
varying vec3 vDir;
varying vec3 vN;
varying vec3 vView;
${COMMON}
float hash21(vec2 p){p=fract(p*vec2(123.34,456.21));p+=dot(p,p+45.32);return fract(p.x*p.y);}
void main(){
  vec3 col; float glow; float priv; float line;
  regions(normalize(vDir),col,glow,priv);
  float h=relief(vPos,priv,line);

  // Bump the smooth base normal with the screen-space gradient of the relief.
  vec3 N=normalize(vN);
  vec3 dpdx=dFdx(vView), dpdy=dFdy(vView);
  float dhdx=dFdx(h), dhdy=dFdy(h);
  vec3 r1=cross(dpdy,N), r2=cross(N,dpdx);
  float det=dot(dpdx,r1);
  vec3 grad=sign(det)*(dhdx*r1+dhdy*r2);
  // det is zero on degenerate pixels; normalising a zero vector there would
  // write NaN, and bloom smears a single NaN across the whole frame.
  vec3 bumped=abs(det)*N-uBump*grad;
  if(dot(bumped,bumped)>1e-20) N=normalize(bumped);

  vec3 V=normalize(-vView);
  float ndv=clamp(dot(N,V),0.0,1.0);
  float fres=pow(1.0-ndv,2.4);
  vec3 L=normalize(vec3(-0.35,0.75,0.6));
  vec3 Hh=normalize(L+V);
  float diff=max(dot(N,L),0.0);
  float spec=pow(max(dot(N,Hh),0.0),90.0);
  float cavity=mix(0.18,1.0,h);

  // Glass body: dim, tinted, lit by one key light and a strong rim.
  vec3 body=col*(0.07+0.42*diff)*cavity;
  vec3 rim=mix(col,vec3(1.0),0.18)*fres*1.15;
  // Light leaks out through the sulci.
  vec3 seam=mix(col,vec3(1.0),0.12)*line*line*(0.42+0.25*uPulse)*uEnergy;
  // Electrical signals run along the folds.
  float ph=snoise(vPos*1.6+uSeed)*5.0+dot(vPos,vec3(1.7,2.3,1.9))*2.6;
  float sig=pow(0.5+0.5*sin(ph-uTime*uSpeed),28.0)*line;
  float sig2=pow(0.5+0.5*sin(ph*0.6+1.7+uTime*uSpeed*0.7),40.0)*line;
  vec3 signal=mix(col,vec3(1.0),0.65)*(sig+0.7*sig2)*1.7*uEnergy;

  vec3 color=body+rim+seam+signal+vec3(1.0)*spec*0.55;
  // Hover and selection lift a compartment; everything else falls back.
  color+=col*glow*(0.22+0.5*h*diff+0.6*line+0.5*fres);
  color*=mix(1.0,0.3,uDim*(1.0-clamp(glow,0.0,1.0)));

#if KIND == 0
  // Private Zone: frosted, with flickering cipher cells instead of detail.
  vec2 grid=vPos.zy*30.0;
  vec2 cell=floor(grid);
  vec2 f=fract(grid)-0.5;
  float tick=floor(uTime*2.5+hash21(cell)*7.0);
  float on=step(0.62,hash21(cell+tick*0.37));
  float block=on*smoothstep(0.42,0.3,max(abs(f.x),abs(f.y)*1.5));
  float scan=0.5+0.5*sin(vPos.y*46.0-uTime*1.4);
  vec3 frost=col*(0.16+0.5*fres+0.07*scan)+col*block*0.5+vec3(1.0)*spec*0.2;
  color=mix(color,frost*(1.0+0.9*glow)*mix(1.0,0.45,uDim*(1.0-clamp(glow,0.0,1.0))),priv*uPrivate);
#endif

  float alpha=clamp(0.5+fres*0.5+line*0.35+glow*0.25+priv*0.2,0.0,1.0)*uOpacity;
  color=clamp(color,0.0,8.0);
  gl_FragColor=vec4(color,alpha);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}
`;

export const NET_VERTEX = /* glsl */ `
uniform float uTime;
uniform float uSize;
uniform float uSpeed;
attribute vec3 aEnd;
attribute vec2 aPhase;
attribute vec3 aColor;
varying vec3 vColor;
varying float vFade;
void main(){
  float t=fract(uTime*aPhase.y*uSpeed+aPhase.x);
  vec3 p=mix(position,aEnd,t);
  vFade=sin(t*3.14159265);
  vColor=aColor;
  vec4 mv=modelViewMatrix*vec4(p,1.0);
  gl_PointSize=clamp(uSize*(1.0/max(-mv.z,0.5)),1.0,24.0);
  gl_Position=projectionMatrix*mv;
}
`;

export const NET_FRAGMENT = /* glsl */ `
varying vec3 vColor;
varying float vFade;
void main(){
  float d=length(gl_PointCoord-0.5);
  float a=smoothstep(0.5,0.0,d);
  gl_FragColor=vec4(mix(vColor,vec3(1.0),0.55)*a*a*vFade*1.6,1.0);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}
`;

export const DUST_VERTEX = /* glsl */ `
uniform float uTime;
uniform float uSize;
attribute vec4 aSeed;
varying float vAlpha;
varying float vTint;
void main(){
  vec3 p=position;
  p.x+=sin(uTime*0.11*aSeed.x+aSeed.y*6.28)*0.22;
  p.y+=sin(uTime*0.09*aSeed.z+aSeed.w*6.28)*0.3+uTime*0.012*aSeed.x;
  p.y=mod(p.y+3.5,7.0)-3.5;
  p.z+=cos(uTime*0.1*aSeed.y+aSeed.x*6.28)*0.22;
  vec4 mv=modelViewMatrix*vec4(p,1.0);
  float twinkle=0.55+0.45*sin(uTime*(0.6+aSeed.w)+aSeed.z*20.0);
  vAlpha=twinkle*smoothstep(14.0,5.0,-mv.z)*(0.35+0.65*aSeed.z);
  vTint=aSeed.x;
  gl_PointSize=clamp(uSize*(0.5+aSeed.w)*(1.0/max(-mv.z,0.5)),1.0,9.0);
  gl_Position=projectionMatrix*mv;
}
`;

export const DUST_FRAGMENT = /* glsl */ `
varying float vAlpha;
varying float vTint;
void main(){
  float d=length(gl_PointCoord-0.5);
  float a=smoothstep(0.5,0.05,d);
  vec3 c=mix(vec3(0.45,0.55,1.0),vec3(0.8,0.5,1.0),vTint);
  gl_FragColor=vec4(c*a*vAlpha*0.9,1.0);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}
`;
