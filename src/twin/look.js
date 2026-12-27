// The materials: how machines, pipes, ground and labels look, by night and on paper.
// What a machine or pipe does at the moment stands in a texture, one column per
// element, so that a change costs one small upload, however big the plant is.
import * as THREE from 'three';

export const NIGHT = '#050d2b', WIDE = 1024, ROWS = 3; // columns of the texture, and rows per element
//             body       base       steel      dark       main       aux        light      sign
const TINT = ['#e6ebf5', '#5c688a', '#8e9bba', '#141b30', '#0d36e0', '#a9b9de', '#dfe8ff', '#ffffff'].map((c) => new THREE.Color(c));
const ROUGH = [0.42, 0.8, 0.4, 0.6, 0.34, 0.45, 0.5, 0.5], METAL = [0.02, 0, 0.12, 0.1, 0.05, 0.05, 0, 0];

// Row 0: red, dimmed, picked, shown. Row 1: place in the plant, place on the sheet. Row 2: a
// machine: how small it gets on the sheet, guessed; a pipe: length, end the change comes from, how far it got, flow.
const VERTEX = /* glsl */`
attribute float aId; attribute vec4 aInfo; uniform highp sampler2D uState; uniform float uFold, uLeft, uSpan;
#ifdef PIPE
attribute vec2 aMore, aSheet; uniform float uPixel;
#endif
varying vec4 vA, vB, vC; varying vec3 vP;
vec4 state(int row){ int i=int(aId+.5); return texelFetch(uState, ivec2(i%${WIDE}, (i/${WIDE})*${ROWS}+row), 0); }
float folded(float x){ float u=clamp((x-uLeft)/uSpan,0.,1.); return smoothstep(0.,1.,uFold*1.5-u*.5); } // runs across the plant from left to right
void place(inout vec3 p, inout vec3 n){
  vec4 a=state(0), b=state(1), c=state(2);
  vA=vec4(aInfo.x, aInfo.y/255., a.x, a.y); vC=vec4(a.z, c);
  #ifdef PIPE
    float t=folded(p.x); vB=vec4(aMore.y, c.x, c.y, c.z); vC=vec4(a.z, c.w, t, 0.);
    vec3 q=mix(p, vec3(aSheet.x, .06, aSheet.y), t); float r=aMore.x;
    #ifndef SHADOW
      r=max(r, length(q-cameraPosition)*uPixel*mix(1., .8, t));
    #endif
    n=normalize(n); p=q+n*r;
  #else
    float t=folded(b.x); vB=vec4(c.y, 0., 0., 0.); vC=vec4(a.z, 0., t, 0.);
    float s=mix(1., c.x, t); p.xz=(p.xz-b.xy)*s+mix(b.xy, b.zw, t); p.y*=max(.0005, 1.-t);
  #endif
  if(a.w<.5 || (t>.995 && c.x<0.)) p=vec3(0.,-900.,0.);
  vP=p;
}`;
const FRAGMENT = /* glsl */`
varying vec4 vA, vB, vC; varying vec3 vP; uniform vec3 uTint[8]; uniform float uTime, uGuess, uPaper;
int role(){ return int(vA.x+.5); }
float red(){
#ifdef PIPE
  float d=mix(vB.x, vB.y-vB.x, vB.z), front=1.-smoothstep(vB.w-.4, vB.w, d); return mix(1.-vA.z, vA.z, front); // behind the front the new state, before it the old one
#else
  return vA.z;
#endif
}
float edge(){
#ifdef PIPE
  float d=mix(vB.x, vB.y-vB.x, vB.z); return vB.w<=0. || vB.w>vB.y+2. ? 0. : exp(-abs(d-vB.w)*1.4);
#else
  return 0.;
#endif
}
vec3 paint(int r, float f){
  vec3 c=uTint[r]; float k=(r==0||r==4||r==5) ? 1. : (r==2 ? .3 : 0.); c=mix(c, vec3(.94,.022,.012), clamp(f,0.,1.)*k);
#ifndef PIPE
  if(uGuess>0. && vB.x>.5 && r!=3) { float s=step(.5, fract((vP.x+vP.y+vP.z)*.9)); c=mix(c, mix(vec3(.03,.09,.42), vec3(.10,.2,.62), s), uGuess*(1.-f)); }
#endif
  return mix(c, vec3(1.), uPaper*vC.z*.6);
}
vec3 glow(int r, float f){
  vec3 e=vec3(0.);
#ifdef PIPE
  float flow=vC.y, beat=pow(.5+.5*cos(6.2832*(vB.x*.16-uTime*.55)), 60.)*flow*(1.-f);
  e=(r==4 ? vec3(.004,.035,.42) : vec3(.02,.03,.07))*(1.-f)*mix(.25,1.,flow)+beat*(r==4 ? vec3(.18,.38,1.25) : vec3(.10,.15,.3));
  e+=f*vec3(.62,.028,.012)+edge()*(vA.z>.5 ? vec3(2.2,.7,.16) : vec3(.3,.8,2.4));
#else
  if(r==6) e=mix(vec3(.55,.75,1.5), vec3(1.6,.12,.05), f); if(r==4) e+=vec3(.01,.045,.3)*(1.-f); if(r==0||r==4||r==5) e+=f*vec3(.34,.016,.008);
#endif
  return (e*(1.-.8*vA.w)+vC.x*(f>.5 ? vec3(.3,.04,.02) : vec3(.03,.09,.42)))*(1.-uPaper*vC.z);
}`;

export function shared() {
  return { uState: { value: null }, uFold: { value: 0 }, uLeft: { value: 0 }, uSpan: { value: 1 }, uPixel: { value: 0.001 }, uTint: { value: TINT }, uTime: { value: 0 }, uGuess: { value: 0 }, uPaper: { value: 0 } };
}
export function materials(u, env, pipe) {
  const defines = pipe ? { PIPE: '' } : {}, side = THREE.DoubleSide;
  const lit = new THREE.MeshStandardMaterial({ envMap: env, envMapIntensity: 0.42, side }); lit.defines = { ...lit.defines, ...defines };
  lit.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, u, { uRough: { value: ROUGH }, uMetal: { value: METAL } });
    s.vertexShader = s.vertexShader.replace('#include <common>', `#include <common>\n${VERTEX}`).replace('#include <beginnormal_vertex>', 'vec3 q=position, m=normal; place(q,m); vec3 objectNormal=m;').replace('#include <begin_vertex>', 'vec3 transformed=q;');
    s.fragmentShader = s.fragmentShader.replace('#include <common>', `#include <common>\n${FRAGMENT}\nuniform float uRough[8], uMetal[8];`)
      .replace('#include <color_fragment>', 'int rl=role(); float ff=red(); diffuseColor.rgb=paint(rl,ff)*mix(1.,.3,vA.w);')
      .replace('#include <roughnessmap_fragment>', 'float roughnessFactor=uRough[rl];').replace('#include <metalnessmap_fragment>', 'float metalnessFactor=uMetal[rl];')
      .replace('#include <emissivemap_fragment>', 'totalEmissiveRadiance=glow(rl,ff);')
      .replace('#include <aomap_fragment>', 'reflectedLight.indirectDiffuse*=vA.y; reflectedLight.indirectSpecular*=vA.y;')
      .replace('#include <opaque_fragment>', `#include <opaque_fragment>
      #ifdef PIPE
        gl_FragColor.rgb=mix(gl_FragColor.rgb, mix(vec3(.043,.09,.19), vec3(.88,.1,.05), ff), uPaper*vC.z);
      #endif`);
  };
  lit.customProgramCacheKey = () => `twin lit ${pipe}`;
  const depth = new THREE.MeshDepthMaterial({ side }); depth.defines = { ...depth.defines, ...defines, SHADOW: '' };
  depth.onBeforeCompile = (s) => { Object.assign(s.uniforms, u); s.vertexShader = s.vertexShader.replace('#include <common>', `#include <common>\n${VERTEX}`).replace('#include <begin_vertex>', `vec3 transformed=position, m=${pipe ? 'normal' : 'vec3(0.,1.,0.)'}; place(transformed,m);`); };
  depth.customProgramCacheKey = () => `twin depth ${pipe}`;
  const shine = new THREE.ShaderMaterial({ defines, uniforms: u, side, vertexShader: `${VERTEX}\nvoid main(){ vec3 p=position, n=normal; place(p,n); gl_Position=projectionMatrix*viewMatrix*vec4(p,1.); }`, fragmentShader: `${FRAGMENT}\nvoid main(){ gl_FragColor=vec4(glow(role(), red()), 1.); }` });
  return { lit, depth, shine };
}

// Ground with a grid of 1 and 10 metres, and a soft shadow where a machine stands on it.
export function ground(u) {
  const m = new THREE.MeshStandardMaterial({ roughness: 0.9, metalness: 0, envMapIntensity: 0 }), v = { uMid: { value: new THREE.Vector2() }, uReach: { value: 60 }, uPaper: u.uPaper };
  m.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, v);
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vW;').replace('#include <project_vertex>', '#include <project_vertex>\nvW=(modelMatrix*vec4(transformed,1.)).xyz;');
    s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec3 vW; uniform vec2 uMid; uniform float uReach, uPaper; float grid(vec2 p,float s,float w){ vec2 g=abs(fract(p/s-.5)-.5)*s, f=fwidth(p); vec2 a=1.-smoothstep(f*w*.5,f*w*.5+f,g), k=clamp(1.-f/s*5.,0.,1.); return max(a.x*k.x,a.y*k.y); }')
      .replace('#include <color_fragment>', 'float away=length(vW.xz-uMid)/uReach; diffuseColor.rgb=mix(vec3(.0030,.0076,.056), vec3(.0015,.0034,.019), smoothstep(.1,1.,away));')
      .replace('#include <opaque_fragment>', 'float fade=1.-smoothstep(.55,1.25,away); outgoingLight+=(grid(vW.xz,1.,1.)*.06+grid(vW.xz,10.,1.)*.24)*vec3(.03,.075,.34)*fade; outgoingLight=mix(outgoingLight, vec3(.0015,.004,.0242), smoothstep(.75,1.5,away)); outgoingLight=mix(outgoingLight, vec3(1.), uPaper);\n#include <opaque_fragment>');
  };
  return { material: m, uniforms: v };
}
export const contact = () => new THREE.ShaderMaterial({ transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -1, uniforms: { uHide: { value: 0 } },
  vertexShader: 'attribute vec4 aRect; varying vec2 vQ; varying vec2 vHalf; void main(){ vHalf=aRect.zw; vQ=position.xz*(aRect.zw+1.6); gl_Position=projectionMatrix*viewMatrix*vec4(aRect.x+vQ.x, .012, aRect.y+vQ.y, 1.); }',
  fragmentShader: 'varying vec2 vQ, vHalf; uniform float uHide; void main(){ vec2 d=abs(vQ)-vHalf; float e=length(max(d,0.))+min(max(d.x,d.y),0.); gl_FragColor=vec4(0.,.003,.02,(1.-smoothstep(-.5,1.6,e))*.72*(1.-uHide)); }' });

// Text painted on the ground. All words lie in one picture.
export const paint = (map) => new THREE.ShaderMaterial({ transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, uniforms: { map: { value: map }, uHide: { value: 0 } },
  vertexShader: 'attribute vec2 aUv; attribute float aSoft; varying vec2 vU; varying float vS; void main(){ vU=aUv; vS=aSoft; gl_Position=projectionMatrix*viewMatrix*vec4(position,1.); }',
  fragmentShader: 'varying vec2 vU; varying float vS; uniform sampler2D map; uniform float uHide; void main(){ float a=texture2D(map,vU,-.5).a*vS*(1.-uHide); if(a<.01) discard; gl_FragColor=vec4(vec3(.62,.72,1.),a); }' });
export const sheet = (map) => new THREE.ShaderMaterial({ transparent: true, depthWrite: false, uniforms: { map: { value: map }, uShow: { value: 0 } },
  vertexShader: 'varying vec2 vU; void main(){ vU=uv; gl_Position=projectionMatrix*viewMatrix*modelMatrix*vec4(position,1.); }', fragmentShader: 'varying vec2 vU; uniform sampler2D map; uniform float uShow; void main(){ gl_FragColor=vec4(texture2D(map,vU,-.6).rgb,uShow); }' });

export const full = (uniforms, f, more = {}) => { const m = new THREE.ShaderMaterial({ uniforms, vertexShader: 'varying vec2 u; void main(){ u=uv; gl_Position=vec4(position.xy,0.,1.); }', fragmentShader: f, depthTest: false, depthWrite: false, ...more }), s = new THREE.Scene().add(new THREE.Mesh(new THREE.PlaneGeometry(2, 2), m)); s.m = m; return s; };
