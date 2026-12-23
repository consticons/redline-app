// Real-time stage. One plant, two worlds: ink drawing left of the split,
// lit 3D right of it, and a morph that folds the plant flat into its P&ID.
import * as THREE from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { morphPipes, FLOOR } from './build.js'; import { plantSource, breathe, forget } from './source.js';
import { sheetCanvas } from './sheet.js'; import { SHEET } from '../plants/index.js';

const COL = (h) => new THREE.Color(h);
export const BG = '#050d2b';
//              body       base       steel      dark       main       aux        led        glass
const PAL = ['#e6ebf5', '#5c688a', '#8e9bba', '#141b30', '#0d36e0', '#b4c3e6', '#dfe8ff', '#9db8ff'].map(COL);
const ROUGH = [0.42, 0.8, 0.38, 0.6, 0.34, 0.4, 0.5, 0.2], METAL = [0.02, 0, 0.12, 0.1, 0.05, 0.05, 0, 0];
const smooth = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };

const VHEAD = /* glsl */`
attribute vec2 aId; attribute float aAo; uniform highp sampler2D uState; uniform float uFlip;
#ifdef SPIN
attribute vec4 aSpin;
#endif
#ifdef PIPE
attribute float aS;
#endif
varying vec4 vA; varying vec4 vB; varying vec4 vC; varying float vWX;
vec4 sT(int r){ return texelFetch(uState, ivec2(int(aId.x + .5), r), 0); }
vec3 spinV(vec3 v, float a, float ax){ float c=cos(a), s=sin(a); if(ax<1.5) return vec3(c*v.x+s*v.z, v.y, -s*v.x+c*v.z); if(ax<2.5) return vec3(v.x, c*v.y-s*v.z, s*v.y+c*v.z); return vec3(c*v.x-s*v.y, s*v.x+c*v.y, v.z); }
void xf(inout vec3 p, inout vec3 n){
  vec4 a=sT(0), b=sT(1), c=sT(2);
  vA=vec4(aId.y, aAo, b.x, b.y); vB=vec4(0., b.z, aId.x, 0.); vC=vec4(0.);
  #ifdef SPIN
    p = spinV(p - aSpin.xyz, a.w, aSpin.w) + aSpin.xyz; n = spinV(n, a.w, aSpin.w);
  #endif
  #ifdef PIPE
    vB.x = aS * a.x; vC = vec4(abs(aS - a.y) * a.x, a.z, a.w, c.x);
  #else
    p.xz = (p.xz - c.xy) * c.z + c.xy + a.xy; p.y *= a.z;
  #endif
  if (b.w < .5) p = vec3(0., -60., 0.);
  vWX = p.x; p.y *= uFlip; n.y *= uFlip;
}`;
const FHEAD = /* glsl */`
varying vec4 vA; varying vec4 vB; varying vec4 vC; varying float vWX; uniform vec3 uPal[8]; uniform float uTime, uGlow, uMorph; uniform vec3 uRed;
float failAt(){
#ifdef PIPE
  float b = vC.y <= 0. ? 0. : 1. - smoothstep(vC.y - .35, vC.y, vC.x); return vC.w > .5 ? 1. - b : b;
#else
  return vA.z;
#endif
}
float frontAt(){
#ifdef PIPE
  return vC.y <= 0. ? 0. : exp(-abs(vC.x - vC.y) * 1.6);
#else
  return 0.;
#endif
}
vec3 paint(int r, float f){ vec3 c = uPal[r]; float fr = min(1., frontAt()*1.4); f = vC.w > .5 ? f*(1.-fr) : max(f, fr); float k = (r==0||r==4||r==5) ? 1. : (r==2 ? .25 : 0.); return mix(c, uRed, f*k); }
vec3 emit(int r, float f){
  vec3 e = vec3(0.);
#ifdef PIPE
  float pulse = pow(.5 + .5*cos(6.2832*(vB.x*.32 - uTime*.55)), 80.) * (1.-f) * vC.z * (1.-frontAt());
  e = (r==4 ? vec3(.004,.035,.42) : vec3(.02,.03,.06)) * (1.-f) * (1.-frontAt());
  e += pulse * (r==4 ? vec3(.18,.38,1.25) : vec3(.12,.18,.34));
  e += f * vec3(.62,.028,.012) + frontAt() * (vC.w > .5 ? vec3(.35,1.0,3.4) : vec3(3.0,.95,.22));
#else
  if (r==6) e = mix(vec3(.55,.75,1.5), vec3(1.6,.12,.05), f) * (.75 + .25*sin(uTime*3. + vB.z*5.));
  if (r==4) e += vec3(.01,.045,.36)*(1.-f);
  if (r==0||r==4) e += f * vec3(.34,.016,.008);
#endif
  return e * (1. - .8*vA.w) + vB.y * (f>.5 ? vec3(.25,.03,.02) : vec3(.012,.045,.24));
}`;

export class Stage {
  constructor(canvas, { film = false } = {}) {
    this.canvas = canvas; this.film = film;
    const r = (this.r = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: false, powerPreference: 'high-performance', preserveDrawingBuffer: film }));
    r.autoClear = false; r.shadowMap.enabled = true; r.shadowMap.type = THREE.PCFShadowMap; r.shadowMap.autoUpdate = false; r.info.autoReset = true;
    this.cam = new THREE.PerspectiveCamera(24, 1, 4, 320); this.quality = 2; this.time = 0;
    this.s = { split: 0.5, morph: 1, scan: 2, trace: 0, cam: { az: -32, pol: 60, dist: 60, t: [0, 1.4, 0], sx: 0, sy: 0 }, sheet: 1, hatch: 1 };
    this.state = new Float32Array(128 * 3 * 4); this.stateT = new THREE.DataTexture(this.state, 128, 3, THREE.RGBAFormat, THREE.FloatType); this.stateT.needsUpdate = true;
    this.u = { uState: { value: this.stateT }, uFlip: { value: 1 }, uPal: { value: PAL }, uTime: { value: 0 }, uGlow: { value: 1 }, uMorph: { value: 1 }, uRed: { value: COL('#f0281a') } };
    const pm = new THREE.PMREMGenerator(r); this.env = pm.fromScene(new RoomEnvironment(), 0.04).texture; pm.dispose();
    this.scene = new THREE.Scene(); this.bgc = COL(BG);
    const key = (this.key = new THREE.DirectionalLight('#ffffff', 2.35)); key.position.set(-15, 27, 17); key.castShadow = true; key.shadow.mapSize.set(4096, 4096); Object.assign(key.shadow.camera, { left: -21, right: 21, top: 19, bottom: -17, near: 2, far: 70 }); key.shadow.bias = -0.0004; key.shadow.normalBias = 0.035; key.shadow.radius = 2.2;
    const rim = new THREE.DirectionalLight('#5f86ff', 2.6); rim.position.set(20, 9, -22); const fill = new THREE.HemisphereLight('#c8d5ff', '#0c1a4c', 0.8); this.scene.add(key, key.target, rim, fill);
    this.mats = {}; for (const k of ['ST', 'SPIN', 'PIPE']) this.mats[k] = this.makeMats(k); this.makeFloor(); this.makePost(); this.cache = {};
    this.group = new THREE.Group(); this.scene.add(this.group); this.v = new THREE.Vector3(); this.ray = new THREE.Raycaster();
  }
  makeMats(kind) {
    const defines = kind === 'ST' ? {} : { [kind]: '' }; const u = this.u;
    const vert = 'vec3 p=position, n=normal; xf(p,n);';
    const lit = new THREE.MeshStandardMaterial({ color: '#fff', envMap: this.env, envMapIntensity: 0.42, side: THREE.DoubleSide, shadowSide: THREE.DoubleSide }); lit.defines = { ...lit.defines, ...defines };
    lit.onBeforeCompile = (s) => { Object.assign(s.uniforms, u, { uRough: { value: ROUGH }, uMetal: { value: METAL } });
      s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\n' + VHEAD).replace('#include <beginnormal_vertex>', 'vec3 xp=position, xn=normal; xf(xp,xn); vec3 objectNormal=xn;').replace('#include <begin_vertex>', 'vec3 transformed=xp;');
      s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\n' + FHEAD + '\nuniform float uRough[8]; uniform float uMetal[8];')
        .replace('#include <color_fragment>', 'int rl=int(vA.x+.5); float ff=failAt(); diffuseColor.rgb=paint(rl,ff)*mix(1.,.3,vA.w);')
        .replace('#include <roughnessmap_fragment>', 'float roughnessFactor=uRough[rl];').replace('#include <metalnessmap_fragment>', 'float metalnessFactor=uMetal[rl];')
        .replace('#include <emissivemap_fragment>', 'totalEmissiveRadiance=emit(rl,ff);')
        .replace('#include <aomap_fragment>', 'float ao=mix(1.,vA.y,uMorph); reflectedLight.indirectDiffuse*=ao*ao; reflectedLight.indirectSpecular*=ao*ao; reflectedLight.directDiffuse*=mix(.5,1.,ao); reflectedLight.directSpecular*=ao;'); };
    lit.customProgramCacheKey = () => 'lit' + kind;
    const depth = new THREE.MeshDepthMaterial({ side: THREE.DoubleSide }); depth.defines = { ...depth.defines, ...defines }; depth.onBeforeCompile = (s) => { Object.assign(s.uniforms, u); s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\n' + VHEAD).replace('#include <begin_vertex>', 'vec3 xp=position, xn=vec3(0.,1.,0.); xf(xp,xn); vec3 transformed=xp;'); }; depth.customProgramCacheKey = () => 'dep' + kind;
    const sm = (f, v = '') => new THREE.ShaderMaterial({ defines, uniforms: { ...u }, side: THREE.DoubleSide, vertexShader: `${VHEAD}\nvarying vec3 vN; varying float vZ; varying vec3 vP; void main(){ ${vert} vP=p; vN=n; vec4 q=viewMatrix*vec4(p,1.); vZ=-q.z; gl_Position=projectionMatrix*q; ${v} }`, fragmentShader: `${FHEAD}\nvarying vec3 vN; varying float vZ; varying vec3 vP; ${f}` });
    const glow = sm('void main(){ int r=int(vA.x+.5); float f=failAt(); gl_FragColor=vec4(emit(r,f),1.); }');
    const refl = sm('void main(){ if(vP.y>-.0) discard; int r=int(vA.x+.5); float f=failAt(); vec3 n=normalize(vN); n.y=-n.y; float l=.3+.75*max(0.,dot(n,normalize(vec3(-.45,.75,.5)))); vec3 c=paint(r,f)*l*mix(.5,1.,vA.y)*mix(1.,.3,vA.w)+emit(r,f); c*=exp(vP.y*.42); gl_FragColor=vec4(c,1.); }');
    const gb = sm('layout(location=1) out highp vec4 o1; uniform float uZ0; void main(){ int r=int(vA.x+.5); float ink=0.; vec3 n=normalize(vN); \n#ifdef PIPE\n ink=1.-smoothstep(.0,.42,uMorph);\n#endif\n gl_FragColor=vec4(n, floor(vB.z+.5)*8.+float(r)); o1=vec4(vZ-uZ0, ink + 10.*failAt() + 100.*(floor(vA.w*9.)), vWX, 1.+vB.y); }'); gb.uniforms.uZ0 = this.uZ0 ??= { value: 60 }; gb.glslVersion = null;
    return { lit, depth, glow, refl, gb };
  }
  makeFloor() {
    const m = new THREE.MeshStandardMaterial({ color: '#fff', roughness: 0.85, metalness: 0, envMapIntensity: 0 }); this.fu = { uAO: { value: null }, uRefl: { value: null }, uRes: { value: new THREE.Vector2(1, 1) }, uBg: { value: this.bgc }, uF0: { value: COL('#0c1950') }, uF1: { value: COL('#050b26') }, uRK: { value: 0.55 }, uFl: { value: 1 }, uMorph: this.u.uMorph };
    m.onBeforeCompile = (s) => { Object.assign(s.uniforms, this.fu); s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vW;').replace('#include <project_vertex>', '#include <project_vertex>\nvW=(modelMatrix*vec4(transformed,1.)).xyz;');
      s.fragmentShader = s.fragmentShader.replace('#include <common>', `#include <common>\nvarying vec3 vW; uniform sampler2D uAO,uRefl; uniform vec2 uRes; uniform vec3 uBg,uF0,uF1; uniform float uRK,uMorph; float gl(vec2 p,float s,float w){ vec2 g=abs(fract(p/s-.5)-.5)*s, f=fwidth(p); vec2 a=1.-smoothstep(f*w*.5,f*w*.5+f,g); vec2 k=clamp(1.-f/s*5.,0.,1.); return max(a.x*k.x,a.y*k.y); }`)
        .replace('#include <color_fragment>', 'float rr=length((vW.xz-vec2(0.,-.5))*vec2(.78,1.)); diffuseColor.rgb=mix(uF0,uF1,smoothstep(3.,24.,rr));')
        .replace('#include <opaque_fragment>', `vec2 au=(vW.xz-vec2(${FLOOR.x0}.,${FLOOR.z0}.))/vec2(${FLOOR.w}.,${FLOOR.d}.); float ao=1.; if(au.x>0.&&au.x<1.&&au.y>0.&&au.y<1.) ao=mix(1.,texture2D(uAO,au).r,uMorph); outgoingLight*=ao*ao; float fd=1.-smoothstep(10.,30.,rr); outgoingLight+=(gl(vW.xz,1.,1.)*.10+gl(vW.xz,5.,1.)*.26)*vec3(.03,.075,.34)*fd*mix(.4,1.,ao);
          vec2 su=gl_FragCoord.xy/uRes; vec3 rf=vec3(0.); float b=.0022; for(int i=0;i<6;i++){ float a=float(i)*1.047; rf+=texture2D(uRefl,su+vec2(cos(a),sin(a)*1.6)*b).rgb; } outgoingLight+=rf/6.*uRK*vec3(.5,.62,1.)*mix(.35,1.,ao); outgoingLight=mix(outgoingLight,uBg,smoothstep(15.,34.,rr));\n#include <opaque_fragment>`); };
    this.floorM = m; const f = (this.floor = new THREE.Mesh(new THREE.PlaneGeometry(600, 600), m)); f.rotation.x = -Math.PI / 2; f.receiveShadow = true; this.scene.add(f);
    // drawing sheet
    this.sheetM = new THREE.ShaderMaterial({ transparent: true, depthTest: false, depthWrite: false, uniforms: { t: { value: null }, uScan: { value: 2 }, uM: { value: 0 }, uA: { value: 1 }, uTr: { value: 0 } }, vertexShader: 'varying vec2 u; void main(){ u=uv; gl_Position=projectionMatrix*viewMatrix*modelMatrix*vec4(position,1.); }',
      fragmentShader: 'varying vec2 u; uniform sampler2D t; uniform float uScan,uM,uA,uTr; void main(){ float a=texture2D(t,u,-.6).a; float d=smoothstep(uScan+.002,uScan-.012,u.x); vec3 c=mix(vec3(.42,.48,.62),vec3(.043,.09,.19),d); float w=uM*1.5-u.x*.5; a*=1.-smoothstep(.02,.35,w); a*=mix(.62,1.,d)*mix(1.,.45,uTr); gl_FragColor=vec4(c,a*uA); }' });
    this.sheet = new THREE.Mesh(new THREE.PlaneGeometry(SHEET.w * SHEET.k, SHEET.h * SHEET.k), this.sheetM); this.sheet.rotation.x = -Math.PI / 2; this.sheet.position.y = 0.09; this.sheetS = new THREE.Scene().add(this.sheet);
  }
  makePost() {
    this.fsCam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1); const tri = new THREE.PlaneGeometry(2, 2); const V = 'varying vec2 u; void main(){ u=uv; gl_Position=vec4(position.xy,0.,1.); }'; const fs = (uniforms, f, o = {}) => { const m = new THREE.ShaderMaterial({ uniforms, vertexShader: V, fragmentShader: f, depthTest: false, depthWrite: false, ...o }); const s = new THREE.Scene().add(new THREE.Mesh(tri, m)); s.m = m; return s; };
    const T = THREE; const lin = { type: T.HalfFloatType, minFilter: T.LinearFilter, magFilter: T.LinearFilter }; this.glowRT = new T.WebGLRenderTarget(4, 4, lin); this.b1 = new T.WebGLRenderTarget(4, 4, { ...lin, depthBuffer: false }); this.b2 = new T.WebGLRenderTarget(4, 4, { ...lin, depthBuffer: false }); this.reflRT = new T.WebGLRenderTarget(4, 4, lin); this.gb = new T.WebGLRenderTarget(4, 4, { count: 2, type: T.HalfFloatType, minFilter: T.NearestFilter, magFilter: T.NearestFilter });
    this.blur = fs({ t: { value: null }, d: { value: new T.Vector2() } }, 'varying vec2 u; uniform sampler2D t; uniform vec2 d; void main(){ vec3 c=vec3(0.); float w=0.; for(int i=-8;i<=8;i++){ float g=exp(-float(i*i)/26.); c+=texture2D(t,u+d*float(i)).rgb*g; w+=g; } gl_FragColor=vec4(c/w,1.); }');
    this.addG = fs({ t: { value: null }, k: { value: 0.75 } }, 'varying vec2 u; uniform sampler2D t; uniform float k; void main(){ vec3 c=texture2D(t,u).rgb*k; gl_FragColor=vec4(pow(c,vec3(.62))*.8,1.); }', { transparent: true, blending: T.CustomBlending, blendSrc: T.OneFactor, blendDst: T.OneMinusSrcColorFactor });
    this.ink = fs({ g0: { value: null }, g1: { value: null }, sc: { value: 1 }, dpr: { value: 1 }, iVP: { value: new T.Matrix4() }, cp: { value: new T.Vector3() }, uMorph: this.u.uMorph, uScan: { value: 99 }, uTr: { value: 0 }, uHatch: { value: 1 }, uTime: this.u.uTime }, `
      varying vec2 u; uniform highp sampler2D g0,g1; uniform float sc,dpr,uMorph,uScan,uTr,uHatch,uTime; uniform mat4 iVP; uniform vec3 cp;
      float gl(vec2 p,float s,float w){ vec2 g=abs(fract(p/s-.5)-.5)*s, f=fwidth(p); vec2 a=1.-smoothstep(f*w*.5,f*w*.5+f,g); vec2 k=clamp(1.-f/s*5.,0.,1.); return max(a.x*k.x,a.y*k.y); }
      void main(){
        ivec2 S=textureSize(g0,0); int k=int(sc+.5); ivec2 b=ivec2(gl_FragCoord.xy)*k; int R=k+1; vec4 N[16], D[16];
        for(int y=0;y<R;y++) for(int x=0;x<R;x++){ ivec2 q=clamp(b+ivec2(x,y),ivec2(0),S-1); N[y*4+x]=texelFetch(g0,q,0); D[y*4+x]=texelFetch(g1,q,0); }
        float e=0., w=0.; vec3 lc=vec3(0.), fc=vec3(0.); vec3 inkC=vec3(.043,.09,.19), cob=vec3(.03,.19,.84), red=vec3(.88,.1,.05); float tot=0.;
        for(int y=0;y<R;y++) for(int x=0;x<R;x++){ int i=y*4+x; vec4 a=N[i], da=D[i]; bool ge=da.w>.5; int role=int(mod(a.w,8.)+.5);
          float dimv=floor(da.y/100.), y1=da.y-dimv*100.; float f=clamp(y1/10.,0.,1.); f=y1>5.?1.:0.; float inkv=y1-10.*f; inkv=clamp(inkv,0.,1.);
          vec3 fill=vec3(1.); if(ge){ bool mainp=role==4; float seen=smoothstep(uScan+.1,uScan-.25,da.z); vec3 flat2=mix(vec3(.55,.61,.74), mainp?mix(inkC,cob,uTr):inkC, seen); flat2=mix(flat2,red,f); if(mainp) fill=mix(vec3(1.),vec3(.86,.905,1.),uMorph); if(role==3) fill=vec3(.80,.84,.91); if(f>.5&&(role==0||role==4||role==5)) fill=vec3(1.,.77,.74); fill=mix(fill,flat2,inkv);
            float l=dot(a.xyz,normalize(vec3(-.45,.72,.53))); float hs=smoothstep(.42,-.1,l)*uHatch*uMorph*(1.-inkv); float hp=abs(fract((gl_FragCoord.x+gl_FragCoord.y)/(5.*dpr))-.5)*5.; fill=mix(fill,vec3(.43,.5,.66),hs*.62*(1.-smoothstep(.35,.95,hp))); fill=mix(fill,vec3(1.),dimv/9.*.6); }
          fc+=fill; tot+=1.;
          for(int o=0;o<2;o++){ int xx=x+(o==0?1:0), yy=y+(o==1?1:0); if(xx>=R||yy>=R) continue; int j=yy*4+xx; vec4 q=N[j], dq=D[j]; bool gq=dq.w>.5; if(!ge&&!gq) continue; w=1.; float s=0.; if(ge!=gq) s=1.; else { float dz=abs(da.x-dq.x); s=max(step(.22,dz), step(.42,distance(a.xyz,q.xyz))); if(abs(a.w-q.w)>.5) s=max(s,.85); }
            if(s>0.){ vec4 src=(!ge||(gq&&dq.x<da.x))?q:a; vec4 sd=(!ge||(gq&&dq.x<da.x))?dq:da; int r2=int(mod(src.w,8.)+.5); float dm=floor(sd.y/100.); float yy1=sd.y-dm*100.; float ff=step(5.,yy1); vec3 c=r2==4?mix(inkC,cob,uMorph):inkC; c=mix(c,red,ff*((r2==0||r2==4||r2==5)?1.:.0)); c=mix(c,vec3(1.),dm/9.*.7); float iv=clamp(yy1-10.*ff,0.,1.); s*=1.-iv; e+=s; lc+=c*s; } } }
        fc/=tot; float cnt=float(2*R*(R-1)); float amt=clamp(e/cnt*(k==1?2.8:2.9),0.,1.); lc/=max(e,1e-3);
        vec4 fr=iVP*vec4(u*2.-1.,1.,1.); vec3 dir=normalize(fr.xyz/fr.w-cp); vec3 bgc=vec3(1.); if(dir.y<-.001){ vec2 h=cp.xz-dir.xz*cp.y/dir.y; float rr=length(h*vec2(.78,1.)); float fd=1.-smoothstep(9.,30.,rr); bgc=mix(bgc,vec3(.80,.86,.96),gl(h,1.,1.)*.34*fd); bgc=mix(bgc,vec3(.66,.75,.93),gl(h,5.,1.)*.5*fd); }
        float cov=0.; for(int y=0;y<R;y++) for(int x=0;x<R;x++) cov+=step(.5,D[y*4+x].w); cov/=tot; vec3 col=mix(bgc,fc,cov); col=mix(col,lc,amt); gl_FragColor=vec4(col,1.); }`);
  }
  load(pl, base = './') { return (this.cache[pl.id] ??= this.prepare(pl, base).then((c) => (this.film ? c.ready.then(() => c) : c))); }
  // Gives the memory of a plant back. The materials stay, all plants share them.
  drop(c) {
    if (!c) return; delete this.cache[c.pl.id]; forget(c.pl.id);
    for (const g of [c.st, c.sp, c.pg]) g.dispose(); for (const t of [c.ao, c.sheet, c.sheetFix]) t?.dispose();
    if (this.b === c) { this.group.clear(); this.sheetM.uniforms.t.value = null; this.fu.uAO.value = null; this.b = null; }
  }
  async prepare(pl, base) {
    const sh = await plantSource(pl, base), pg = new THREE.BufferGeometry(); pg.setIndex(sh.pg.index); for (const k of ['aId', 'aS', 'aAo']) pg.setAttribute(k, sh.pg.attributes[k]); for (const k of ['position', 'normal']) pg.setAttribute(k, sh.pg.attributes[k].clone().setUsage(THREE.DynamicDrawUsage)); const c = { ...sh, pg };
    const mk = (g, k) => { const m = new THREE.Mesh(g, this.mats[k].lit); m.kind = k; m.frustumCulled = false; m.castShadow = m.receiveShadow = true; m.customDepthMaterial = this.mats[k].depth; return m; }; c.meshes = [mk(c.st, 'ST'), mk(c.sp, 'SPIN'), mk(c.pg, 'PIPE')];
    c.ao = new THREE.DataTexture(new Uint8Array([255]), 1, 1, THREE.RedFormat); c.ao.needsUpdate = true;
    c.ready = sh.aoData.then((f) => { if (!f) return; c.ao = new THREE.DataTexture(f, FLOOR.nx, FLOOR.nz, THREE.RedFormat); c.ao.minFilter = c.ao.magFilter = THREE.LinearFilter; c.ao.needsUpdate = true; if (this.b === c) this.fu.uAO.value = c.ao; });
    await this.warm(c); return c;
  }
  // Lets the graphics driver translate all shaders in the background, once per
  // view. Without this the first picture waits for every single one of them.
  warm(c) {
    this.shadowLike ??= new THREE.WebGLRenderTarget(4, 4);
    return (this.warmed ??= (async () => { const r = this.r, scene = this.scene, tmp = new THREE.Group(); tmp.add(...c.meshes); scene.add(tmp); this.updateCam(); const jobs = []; const go = (s, cam, t) => { r.setRenderTarget(t); jobs.push(r.compileAsync(s, cam)); };
      const put = (k) => { for (const m of c.meshes) m.material = this.mats[m.kind][k]; };
      put('lit'); go(scene, this.cam, null); await breathe(); for (const [k, t] of [['refl', this.reflRT], ['glow', this.glowRT], ['gb', this.gb], ['depth', this.shadowLike]]) { put(k); go(scene, this.cam, t); await breathe(); }
      go(this.blur, this.fsCam, this.b1); go(this.addG, this.fsCam, null); go(this.ink, this.fsCam, null); go(this.sheetS, this.cam, null); r.setRenderTarget(null); scene.remove(tmp); await Promise.all(jobs); for (const p of r.info.programs) { p.getUniforms(); await breathe(); } })()); // one at a time, or they all wait in the first frame
  }
  makeSheet(pl, fix) { const t = new THREE.CanvasTexture(sheetCanvas(pl, Math.min(3840, this.r.capabilities.maxTextureSize), fix)); t.anisotropy = this.r.capabilities.getMaxAnisotropy(); t.generateMipmaps = true; t.minFilter = THREE.LinearMipmapLinearFilter; return t; }
  paper() { this.sheetM.uniforms.t.value ??= this.b.sheet ??= this.makeSheet(this.b.pl, false); } // draw the sheet ahead of time
  // the drawing with or without the standby machine
  showFix(on) { const c = this.b, k = on ? 'sheetFix' : 'sheet', t = (c[k] ??= this.makeSheet(c.pl, !!on)); if (this.sheetM.uniforms.t.value !== t) this.sheetM.uniforms.t.value = t; }
  use(c) { this.shown = null; this.b = c; this.group.clear(); this.group.add(...c.meshes); this.sheetM.uniforms.t.value = c.sheet || null; this.fu.uAO.value = c.ao; this.lastM = -1; const S = this.state; S.fill(0); this.x = c.els.map((e) => e && { fail: 0, dim: 0, hi: 0, vis: e.fix ? 0 : 1, run: 1, ang: Math.random() * 6, s0: 0, reach: 0, flow: 1 }); this.r.shadowMap.needsUpdate = true; this.dirtyShadow = true; }
  // wave across the plant from left to right
  mAt(x) { const m = this.s.morph; if (m <= 0) return 0; if (m >= 1) return 1; const u = Math.min(1, Math.max(0, (x + 14.5) / 30)); return smooth(0, 1, m * 1.55 - u * 0.55); }
  resize(w, h, dpr) { this.shown = null; this.w = w; this.h = h; this.dpr = dpr; this.r.setPixelRatio(dpr); this.r.setSize(w, h, false); const W = Math.round(w * dpr), H = Math.round(h * dpr); this.W = W; this.H = H; this.gs = this.quality > 0 && dpr < 1.45 ? 2 : 1; this.gbSize = [W * this.gs, H * this.gs]; this.glowRT.setSize(W >> 2, H >> 2); this.b1.setSize(W >> 2, H >> 2); this.b2.setSize(W >> 2, H >> 2); this.reflRT.setSize(Math.round(W / 2.5), Math.round(H / 2.5)); this.fu.uRes.value.set(W, H); }
  updateCam() { const c = this.s.cam, a = (c.az * Math.PI) / 180, p = Math.max(0.0004, (c.pol * Math.PI) / 180), k = this.cam; const as = this.w / this.h; const fit = c.fit ?? 1.6; const d = c.dist * Math.max(1, Math.pow(fit / as, 0.92)); k.aspect = as; k.position.set(c.t[0] + d * Math.sin(p) * Math.sin(a), c.t[1] + d * Math.cos(p), c.t[2] + d * Math.sin(p) * Math.cos(a)); k.up.set(p < 0.02 ? -Math.sin(a) : 0, p < 0.02 ? 0 : 1, p < 0.02 ? -Math.cos(a) : 0); k.lookAt(...c.t); k.near = Math.max(1, d - 45); k.far = d + 260; if (c.sx || c.sy) k.setViewOffset(this.w, this.h, -c.sx * this.w, -c.sy * this.h, this.w, this.h); else k.clearViewOffset(); k.updateProjectionMatrix(); k.updateMatrixWorld(); this.uZ0.value = d; }
  push(dt) {
    const S = this.state, W = 128 * 4, b = this.b, m = this.s.morph; let moving = false;
    for (let i = 1; i < b.els.length; i++) { const e = b.els[i], x = this.x[i], o = i * 4; if (e.kind === 'pipe') { S[o] = e.q.len; S[o + 1] = x.s0; S[o + 2] = x.reach; S[o + 3] = x.flow; S[W * 2 + o] = x.inv || 0; } else { const t = this.mAt(e.at[0]), k = t; S[o] = (e.c2[0] - e.at[0]) * (1 - k); S[o + 1] = (e.c2[1] - e.at[1]) * (1 - k); S[o + 2] = t < 0.03 ? 0.0001 : t * (1 + 0.12 * Math.sin(t * Math.PI)); if (m > 0) x.ang += dt * 5.5 * x.run; S[o + 3] = x.ang; S[W * 2 + o] = e.at[0]; S[W * 2 + o + 1] = e.at[1]; S[W * 2 + o + 2] = t < 0.03 ? 0.0001 : 0.55 + 0.45 * t; }
      S[W + o] = x.fail; S[W + o + 1] = x.dim; S[W + o + 2] = x.hi; S[W + o + 3] = x.vis; }
    this.stateT.needsUpdate = true; if (m !== this.lastM) { morphPipes(b, (x) => this.mAt(x)); this.lastM = m; moving = true; } const vis = this.x.map((x) => (x ? +(x.vis > 0.5) : 0)).join(''); if (moving || vis !== this.lastV) { this.r.shadowMap.needsUpdate = true; this.lastV = vis; }
  }
  // Is this picture the same as the last one? On the flat drawing, or with reduced motion, nothing moves
  // most of the time, and drawing it again would only warm up the computer. Once a second it is drawn anyway.
  still(dt) {
    const s = this.s, quiet = !this.film && ((s.split >= 1 && s.morph <= 0) || dt === 0), was = this.shown, now = performance.now(); if (!quiet) { this.shown = null; return false; }
    const see = [...this.cam.matrixWorld.elements, ...this.cam.projectionMatrix.elements, s.split, s.morph, s.scan, s.trace, s.sheet, s.hatch], tex = this.sheetM.uniforms.t.value, near = (a, b) => { for (let i = 0; i < a.length; i++) if (Math.abs(a[i] - b[i]) > 1e-4) return false; return true; };
    if (was && (s.split >= 1 || !this.r.shadowMap.needsUpdate) && now - was.at < 1000 && was.b === this.b && was.tex === tex && was.W === this.W && was.H === this.H && near(see, was.see) && near(this.state, was.state)) return true;
    this.shown = { at: now, b: this.b, tex, W: this.W, H: this.H, see, state: this.state.slice() }; return false;
  }
  swap(k) { for (const m of this.b.meshes) m.material = this.mats[m.kind][k]; }
  render(dt = 0.016) {
    if (!this.b || !this.w) return; const r = this.r, s = this.s, u = this.u; this.time += dt; u.uTime.value = this.time; u.uMorph.value = s.morph; this.push(dt); this.updateCam(); if (this.still(dt)) return;
    const W = this.W, H = this.H, split = Math.min(1, Math.max(0, s.split)), X = Math.round(split * this.w); const q = this.quality; r.setScissorTest(false);
    if (X < this.w) { // lit world
      this.floor.visible = false; this.scene.background = null; const vx = X / this.w;
      if (q > 0) { r.setClearColor(0x000000, 1); this.swap('refl'); u.uFlip.value = -1; r.setRenderTarget(this.reflRT); this.reflRT.scissorTest = true; this.reflRT.scissor.set(Math.floor(this.reflRT.width * vx) - 4, 0, this.reflRT.width, this.reflRT.height); const su = r.shadowMap.needsUpdate; r.shadowMap.needsUpdate = false; r.clear(); r.render(this.scene, this.cam); u.uFlip.value = 1;
        this.swap('glow'); r.setRenderTarget(this.glowRT); r.clear(); r.render(this.scene, this.cam); r.shadowMap.needsUpdate = su; let src = this.glowRT; for (const [k, rad] of [[0, 1], [1, 2.2]]) { this.blur.m.uniforms.t.value = src.texture; this.blur.m.uniforms.d.value.set(rad / this.b1.width, 0); r.setRenderTarget(this.b1); r.render(this.blur, this.fsCam); this.blur.m.uniforms.t.value = this.b1.texture; this.blur.m.uniforms.d.value.set(0, rad / this.b1.height); r.setRenderTarget(this.b2); r.render(this.blur, this.fsCam); src = this.b2; } }
      this.fu.uRefl.value = this.reflRT.texture; this.fu.uRK.value = q > 0 ? 0.5 : 0; this.floor.visible = true; this.swap('lit'); r.setRenderTarget(null); r.setScissorTest(true); r.setScissor(X, 0, this.w - X, this.h); r.setClearColor(this.bgc, 1); r.clear(); r.render(this.scene, this.cam);
      if (q > 0) { this.addG.m.uniforms.t.value = this.b2.texture; r.render(this.addG, this.fsCam); } r.setScissorTest(false);
    }
    if (X > 0) { // drawing
      this.floor.visible = false; this.gb.setSize(...this.gbSize); this.swap('gb'); r.setClearColor(0x000000, 0); this.gb.scissorTest = true; this.gb.scissor.set(0, 0, Math.ceil(this.gb.width * split) + 4, this.gb.height); r.setRenderTarget(this.gb); r.clear(); const su = r.shadowMap.needsUpdate; r.shadowMap.needsUpdate = false; r.render(this.scene, this.cam); r.shadowMap.needsUpdate = su; r.setRenderTarget(null);
      const i = this.ink.m.uniforms; i.g0.value = this.gb.textures[0]; i.g1.value = this.gb.textures[1]; i.sc.value = this.gs; i.dpr.value = this.dpr; i.iVP.value.multiplyMatrices(this.cam.matrixWorld, this.cam.projectionMatrixInverse); i.cp.value.copy(this.cam.position); i.uScan.value = s.morph > 0.5 ? 99 : (s.scan - 0.5) * SHEET.w * SHEET.k; i.uTr.value = s.trace; i.uHatch.value = s.hatch;
      r.setScissorTest(true); r.setScissor(0, 0, X, this.h); r.render(this.ink, this.fsCam); const sm = this.sheetM.uniforms; sm.uM.value = s.morph; sm.uScan.value = s.scan; sm.uTr.value = s.trace * 0.7; sm.uA.value = s.sheet; if (s.morph < 0.95) { sm.t.value ??= this.b.sheet ??= this.makeSheet(this.b.pl, false); r.render(this.sheetS, this.cam); } r.setScissorTest(false); this.floor.visible = true;
    }
  }
  project(p) { const v = this.v.set(...p).project(this.cam); return { x: (v.x * 0.5 + 0.5) * this.w, y: (0.5 - v.y * 0.5) * this.h, z: v.z }; }
  top(tag, k = 1) { const e = this.b.els[this.b.ids[tag]]; if (!e?.box) return [0, 0, 0]; return [(e.box.min.x + e.box.max.x) / 2, e.box.min.y + (e.box.max.y - e.box.min.y) * k, (e.box.min.z + e.box.max.z) / 2]; }
  pick(x, y) { this.ray.setFromCamera(new THREE.Vector2((x / this.w) * 2 - 1, 1 - (y / this.h) * 2), this.cam); let best = null, bd = 1e9; const p = this.v; this.b.els.forEach((e, i) => { if (!e || !e.box || e.hidden || this.x[i].vis < 0.5 || (e.kind === 'valve' && !e.listed)) return; if (this.ray.ray.intersectBox(e.box, p)) { const d = p.distanceTo(this.ray.ray.origin) + e.box.getSize(new THREE.Vector3()).length() * 0.6; if (d < bd) { bd = d; best = e.tag; } } }); return best; }
}
