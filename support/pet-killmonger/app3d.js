// Pet Killmonger in 3D. The cat is one mesh drawn several times, each copy a little further out and
// thinned to strand tips, which reads as short fur. Everything that moves (tail, breath, ears, the
// press of the hand) happens in the vertex shader from the few uniforms in U.
import * as THREE from '../pet/three.min.js';
const $ = id => document.getElementById(id), stage = $('stage');
const clamp = (x, a = 0, b = 1) => Math.max(a, Math.min(b, x));
const smooth = (a, b, x) => { const t = clamp((x - a) / (b - a)); return t * t * (3 - 2 * t); };
const follow = (x, to, dt, tau) => x + (to - x) * (1 - Math.exp(-dt / tau));
const V3 = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z);
const Q = new URLSearchParams(location.search), EMBED = document.documentElement.classList.contains('embed');   // embed: the card in the support page
const small = matchMedia('(pointer:coarse)').matches || Math.min(screen.width, screen.height) < 700;
let SHELLS = +(Q.get('shells') || (small ? (Math.min(innerWidth, innerHeight) < 600 ? 9 : 14) : 18));
const FLOOR = -0.262, BRUSH = 0.17, K = 16;

const DEFORM = `
uniform vec3 uTail[${K}]; uniform vec4 uTailNow[${K}]; uniform float uBreath,uPress; uniform vec2 uEar;
uniform vec3 uHit,uDrag,uHead;
vec2 rot2(vec2 v,float a){float c=cos(a),s=sin(a);return vec2(c*v.x-s*v.y,s*v.x+c*v.y);}
vec3 rot3(vec3 v,vec3 k,float a){ return v*cos(a)+cross(k,v)*sin(a)+k*dot(k,v)*(1.-cos(a)); }
const vec3 EARL=vec3(.565,.36,.27), EARR=vec3(.835,.36,.27);
void deform(inout vec3 p,inout vec3 n,inout vec3 d,vec4 w){
  vec3 r=p; float head=w.y;
  float soft=1.-head, q=length((r-uHit)*vec3(1.,1.,.7)), f=smoothstep(${(BRUSH * 1.25).toFixed(3)},0.,q);
  // ears turn about their base, in the plane of the face
  float eu=abs(w.z); if(eu>.01){ bool lf=w.z>0.; float a=(lf?uEar.x:uEar.y)*smoothstep(.05,.75,eu); vec3 ax=vec3(0.,-.5736,.8192), b=lf?EARL:EARR; p=b+rot3(p-b,ax,a); n=rot3(n,ax,a); d=rot3(d,ax,a); }
  // ribs swell with the breath
  vec2 c=(r.xy-vec2(-.05,.12))/vec2(.36,.26); float rib=exp(-dot(c,c)); p+=n*rib*uBreath*.0085*soft;
  // the coat and skin follow the hand; the head only ever moves as one solid piece
  p+=uDrag*f*soft*(w.x>=0.?0.:1.); p+=uHead*head;
  p-=n*uPress*.02*f*f*soft;
  if(w.x>=0.){ // tail: offset from the rest centre line, carried to the moving one
    float t=clamp(w.x,0.,${K - 1}.); int i=int(min(floor(t),${K - 2}.)); float k=t-float(i);
    vec3 a=mix(uTail[i],uTail[i+1],k); vec4 b=mix(uTailNow[i],uTailNow[i+1],k);
    vec3 o=p-a; o.xy=rot2(o.xy,b.w); p=b.xyz+o; n.xy=rot2(n.xy,b.w); d.xy=rot2(d.xy,b.w);
  }
}`;
// The hand and arm darken what is under them (two soft blobs along a line), no shadow maps needed.
const HANDSHADE = `
uniform vec3 uArmA,uArmB; uniform float uArmOn;
float handShade(vec3 p){ vec3 L=normalize(vec3(-.35,.5,1.)); float g=max(uArmA.z-p.z,0.);
  vec2 q=p.xy+L.xy/L.z*g; vec2 ab=uArmB.xy-uArmA.xy; float t=clamp(dot(q-uArmA.xy,ab)/dot(ab,ab),0.,1.);
  float h=max(mix(uArmA.z,uArmB.z,t)-p.z,0.), dd=length(q-uArmA.xy-ab*t), r=.10+h*.35;
  return 1.-uArmOn*(1.-smoothstep(r*.35,r*1.5,dd))*.62/(1.+h*3.2); }`;

// The hollow of each ear is bare, smooth skin: 1 inside, 0 on the furred rim and the crown between the ears.
const catVS = `
attribute vec3 aDir,aKey; attribute vec4 aW,aPet; attribute float aAo; varying float vAo;
uniform float uH,uLen; varying vec2 vUv; varying vec3 vN,vP,vD,vR; varying vec4 vPet; varying float vFur,vEar,vHead;
${DEFORM}
void main(){ vec3 p=position,n=normal,d=aDir; deform(p,n,d,aW);
  float fur=aW.w, up=aPet.w; // strands lie along the coat; a stroke combs them its own way, against the lie they stand up
  vec3 comb=d*(1.-up*.7)+vec3(aPet.xy,0.)*1.5; comb-=n*dot(comb,n);
  float L=uLen*fur*(1.-.5*min(abs(aW.z)*2.,1.)); p+=n*L*uH*(.42+up*.75)+comb*L*uH*uH*1.7; p.z=max(p.z,${FLOOR.toFixed(3)});
  vUv=uv; vN=n; vD=normalize(comb+n*(.3+up)); vP=p; vR=aKey; vPet=aPet; vFur=fur; vAo=aAo; vEar=abs(aW.z); vHead=aW.y;
  gl_Position=projectionMatrix*modelViewMatrix*vec4(p,1.); }`;
const catFS = `
uniform sampler2D uMap,uFace; uniform float uH,uLid,uDens,uInk,uShine,uLift,uEven,uTone; uniform vec3 uEyes[2]; uniform vec2 uLook; uniform float uPupil;
varying vec2 vUv; varying vec3 vN,vP,vD,vR; varying vec4 vPet; varying float vFur,vAo,vEar,vHead;
${HANDSHADE}
float hash(vec2 p){vec3 q=fract(vec3(p.xyx)*.1031);q+=dot(q,q.yzx+33.33);return fract((q.x+q.y)*q.z);}
vec3 face(vec2 k){ return texture2D(uFace,vec2((k.x-.53)/.30,(.52-k.y)/.30)).rgb; }
float vn(vec2 p){ vec2 i=floor(p),f=fract(p); f=f*f*(3.-2.*f); return mix(mix(hash(i),hash(i+vec2(1,0)),f.x),mix(hash(i+vec2(0,1)),hash(i+1.),f.x),f.y); }
// iris as in the photos: gold, paler and a little green next to the slit, deeper amber toward the rim; q: eye opening = unit circle
vec3 irisAt(vec2 q,int side){ vec2 c=side==0?vec2(-.07,.065):vec2(-.12,.065), d=q-c; float t=side==0?-.20:.03; vec2 p=vec2(d.x*cos(t)+d.y*sin(t),-d.x*sin(t)+d.y*cos(t));
  float l=length(d), an=atan(d.y,d.x), fib=vn(vec2(an*13.,l*2.2))*.6+vn(vec2(an*31.,l*4.+7.))*.4, blot=vn(q*3.1+float(side)*9.);
  vec3 i=mix(vec3(.66,.52,.17),vec3(.66,.385,.055),smoothstep(.12,.95,l+.22*(blot-.5))); i*=.90+.17*fib; i*=.93+.14*vn(q*5.+20.); i=mix(i,i*vec3(.86,1.,.95),smoothstep(.42,.12,l)*.6);
  if(side==0){ // his mark: an amber-brown fleck hanging from the lower end of the slit, down toward the outer corner
    vec2 k=q-vec2(-.325,-.440); k=vec2(k.x*.80+k.y*.60,-k.x*.60+k.y*.80); float w=(vn(q*9.+3.)-.5)*.50+(vn(q*31.)-.5)*.22;
    float f=smoothstep(1.2,.62,length(k/vec2(.175,.112))+w), f2=smoothstep(1.1,.6,length((q-vec2(-.360,-.530))/vec2(.075,.075))+w*.7);
    vec2 a=vec2(-.255,-.365), b=vec2(-.105,-.255), ab=b-a; float u=clamp(dot(q-a,ab)/dot(ab,ab),0.,1.), ln=smoothstep(.040,.012,length(q-a-ab*u))*.55;
    i=mix(i,vec3(.165,.078,.014)*(.8+.5*fib),max(max(f,f2)*.93,ln)); }
  // the pupil: a true circle on the screen, the same in both eyes (a soft indoor light, not the slit of the daylight photos)
  float pr=length(vec2(d.x*(side==0?1.06:1.),d.y*(side==0?1.02:1.)))-(uPupil+.06); i*=mix(1.,.72,smoothstep(.10,.0,pr));
  i=mix(i,vec3(.0035,.0036,.0030),smoothstep(.022,-.022,pr)); return i; }
void main(){
  float strand=1.; vec2 eq=vec2(9.); vec2 e=vec2(9.); int side=-1; vec2 R=vec2(.0305,.0285);
  if(vR.z>.05) for(int i=0;i<2;i++){ vec2 q=vR.xy-uEyes[i].xy; float t=i==0?-.42:.26; q=mat2(cos(t),-sin(t),sin(t),cos(t))*q/R; if(length(q)<length(e)){ e=q; side=i; eq=(vR.xy-uEyes[i].xy)/vec2(.0292,.0272); } }
  // the opening: round below, the upper lid runs flatter and slants down to the nose; ew: height under that lid
  vec2 en=normalize(mix(side==0?vec2(.43,.90):vec2(-.34,.94),side==0?vec2(-.02,1.):vec2(.14,1.),smoothstep(.08,.45,uLid))), et=vec2(en.y,-en.x); float er=length(eq), ew=dot(eq,en), eu=dot(eq,et), lidUp=.87-.26*eu*eu; if(side==0){ float ic=max(eu-.45,0.); lidUp-=.07+1.6*ic*ic; }
  float el=pow(pow(er/1.03,9.)+pow(max(1.+(ew-lidUp)*.9,0.),9.),1./9.);
  if(uH>0.){ if(vFur<.05||el<1.05||er<.90) discard;
    vec2 g=vUv*uDens, c=floor(g), f=fract(g)-.5; float h=hash(c), len=.35+.65*h; if(uH>len) discard;
    f+=(vec2(hash(c+7.),hash(c+19.))-.5)*.4; float rad=.62*(1.-uH/len*.75); if(dot(f,f)>rad*rad) discard; strand=mix(.45,.60,vHead)+mix(1.10,.80,vHead)*hash(c+3.); }
  vec3 V=normalize(cameraPosition-vP), N=normalize(vN), L=normalize(vec3(-.35,.5,1.)), H=normalize(L+V);
  // the picture already holds the hair and the light on it, as photographed
  vec3 col=texture2D(uMap,vUv).rgb; float lum=dot(col,vec3(.3,.5,.2));
  float body=(1.-vHead)*smoothstep(.1,.4,vFur); { float low=dot(texture2D(uMap,vUv,5.).rgb,vec3(.3,.5,.2)); float to=mix(low,uTone,uEven*body); float g=(to+.004)/(low+.004); col*=g; lum*=g; float cap=mix(1.,.075/max(lum,.075),body); col*=cap; lum*=cap; }
  col=mix(vec3(lum),col,vEar>.2?1.:mix(.62,.18,1.-vHead)); col*=1./(1.+max(lum-.035,0.)*7.);            // black cat: the light on him never turns into a grey coat
  { float er0=smoothstep(1.12,1.45,length(eq)); float dk=min(lum,.05)*mix(.7,1.2,uLid)+.005*uLid; col=mix(vec3(dk),col,er0); lum=mix(dk,lum,er0); }   // no gold left on the fur round the eye
  if(vR.z>.05){ float ns=smoothstep(1.5,.7,length((vR.xy-vec2(.667,.246))/vec2(.029,.060))); col*=1.-.58*ns; }
  if(vR.y<-.32&&vR.x>.6) col=mix(col,col*vec3(.50,.45,.44),smoothstep(.05,.16,lum));  // grey pads
  vec3 T=normalize(vD); float th=dot(T,H), s1=pow(max(1.-th*th,0.),10.), s2=pow(max(1.-th*th,0.),70.), wrap=clamp(dot(N,L)*.55+.45,0.,1.), rim=pow(1.-max(dot(N,V),0.),3.);
  float skin=1.-smoothstep(.10,.34,vFur);                              // pads, nose, the bare edge round the eye
  float gl=mix(mix(.50,1.15,s1),1.,max(skin,.6*vEar));                 // what is pale on black hair is mirrored light: it slides with the view
  float k=lum/(lum+uInk); vec3 o=col*uLift*mix(k,1.,max(.35*skin,.45*vEar))*gl*(.45+.75*wrap)*strand;
  float fl=smoothstep(.1,.4,vFur)*(.3+.7*uH)*strand;
  o+=fl*wrap*mix(vec3(.030,.034,.039),vec3(.034,.035,.037),body)*(1.-.75*body*rim)*(s1*.30+s2*1.1)*uShine*(1.+1.3*vPet.z)*(1.-.6*vPet.w)*mix(1.,strand*strand,.8); o+=fl*rim*mix(vec3(.0045,.005,.006),vec3(.004),body); o*=1.-.3*vPet.w;
  o*=vAo*mix(1.,.45+.62*uH,smoothstep(.1,.5,vFur));
  if(er<1.45&&uH==0.){
    vec2 c=side==0?uEyes[0].xy:uEyes[1].xy; float uL=smoothstep(0.,.86,uLid), shut=-.46+.30*eu*eu, cut=mix(lidUp,shut,uL), low=mix(-1.12,shut+.02,uL*uL*uL), sh=smoothstep(mix(1.02,.80,uL),mix(1.30,1.40,uL),er+.10*uL*(vn(eq*9.)-.5));
    vec3 dark=vec3(.0028,.0027,.0027); o*=1.-.62*uL*smoothstep(1.45,1.15,er);
    if(el<1.&&ew<cut&&ew>low&&uL<.985){ vec3 iris=irisAt(eq-uLook*38.*smoothstep(1.,.35,er),side);
      iris*=mix(.30,1.,smoothstep(1.,.80,el))*mix(1.,.66,smoothstep(.0,.8,ew)); iris*=.30+.70*smoothstep(0.,.26,cut-ew);
      vec3 Rf=reflect(-V,normalize(N+vec3(0.,0.,.25))); vec2 g=(eq-vec2(-.26,.30)-V.xy*.4+vec2(0.,-.23))/vec2(.13,.10); g=mat2(.9,.43,-.43,.9)*g; iris+=vec3(.46,.50,.54)*smoothstep(1.,.45,length(g));
      o=mix(iris,dark,smoothstep(.955,1.,el)); }
    else { // fur of the brow, drawn down with the lid
      vec2 b=c+vec2(.0292,.0272)*(et*eu*.96+en*(ew>.5*(cut+low)?2.10-ew:-2.10-ew)); vec3 lid=face(b); float ll=dot(lid,vec3(.3,.5,.2)); lid=mix(vec3(ll),lid,.6)/(1.+max(ll-.035,0.)*7.)*uLift*(ll/(ll+uInk))*(.5+.6*s1)*(.45+.75*wrap)*mix(.85,1.55,uL);
      float open=1.-smoothstep(.15,.8,uLid), seam=smoothstep(.015,.15,min(abs(ew-cut),abs(ew-low))); lid*=mix(1.,.12,open); lid=mix(dark,lid,seam); o=mix(lid,o,sh*mix(1.,smoothstep(.0,.3,er-1.02),open)*smoothstep(.0,.12,abs(ew-shut)+1.-uL)); if(open>.5) o=mix(dark,o,smoothstep(1.03,1.22,er)); }
  }
  { float lo=dot(o,vec3(.333)); o*=mix(1.,1.16*lo/(lo+.0050),body); }   // between the strands the shade falls to black, lit hair stays
  o*=mix(vec3(.97,1.,1.05),vec3(.98,1.,1.035),1.-vHead);
  if(side>=0&&el<1.&&uH==0.&&uLid<.5) o/=vec3(.97,1.,1.05);
  gl_FragColor=vec4(o*handShade(vP),1.);
  #include <colorspace_fragment>
}`;

const get = async f => { const r = await fetch(f); if (!r.ok) throw new Error(f + ' ' + r.status); return r; };
const [meta, bin] = await Promise.all([get('models.json').then(r => r.json()), get('models.bin').then(r => r.arrayBuffer())]);
// numbers are stored as 8 or 16 bit steps between a low and a high value per column
const arr = ([o, n, bits, cols, lo, sc]) => { const v = new (bits === 16 ? Uint16Array : Uint8Array)(bin, o, n); return cols ? Float32Array.from(v, (x, i) => lo[i % cols] + x * sc[i % cols]) : v; };
const tl = new THREE.TextureLoader();
const tex = async (src, srgb = true) => { const t = await tl.loadAsync(src); t.flipY = false; t.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace; t.anisotropy = 8; return t; };
const [catMap, armMap, shadowMap, faceMap] = await Promise.all([tex(small || EMBED ? 'coat-2k.webp' : 'coat.webp'), tex('../pet/skin.webp'), tex('shadow.webp', false), tex('face.webp')]);

const renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
stage.appendChild(renderer.domElement);
const scene = new THREE.Scene(), camera = new THREE.PerspectiveCamera(26, 1, 0.1, 30);

// ------------------------------------------------------------------ cat
const rest = meta.tail.map(p => V3(...p));
// eyeballs: middle of each opening, which way it faces, and the centre of the ball behind it
const EYES = meta.eyew.map((c, i) => { const N = V3(...meta.eyen[i]).normalize(), C = V3(...c); return { c: C, n: N, ball: C }; });
const U = {
  uTail: { value: rest }, uTailNow: { value: rest.map(p => new THREE.Vector4(p.x, p.y, p.z, 0)) },
  uBreath: { value: 0 }, uPress: { value: 0 }, uEar: { value: new THREE.Vector2() }, uHit: { value: V3(9, 9, 9) }, uDrag: { value: V3() }, uHead: { value: V3() },
  uArmA: { value: V3(0, -9, 1) }, uArmB: { value: V3(0, -10, 1) }, uArmOn: { value: 0 },
  uMap: { value: catMap }, uFace: { value: faceMap }, uLook: { value: new THREE.Vector2() }, uLift: { value: +(Q.get('lift') || 1.12) }, uLid: { value: 0 }, uEven: { value: +(Q.get('even') || 0.7) }, uTone: { value: +(Q.get('tone') || 0.05) }, uLen: { value: +(Q.get('len') || 0.017) }, uDens: { value: +(Q.get('dens') || 650) }, uInk: { value: +(Q.get('ink') || 0.036) }, uShine: { value: +(Q.get('shine') || 0.90) }, uEyes: { value: meta.eyes.map(e => V3(...e)) },
  uIris: { value: EYES.map(e => e.c) }, uBall: { value: EYES.map(e => e.ball) }, uGaze: { value: EYES.map(e => e.n.clone()) }, uPupil: { value: +(Q.get('pupil') || 0.47) },
};
const geo = new THREE.BufferGeometry(), at = (a, n) => new THREE.BufferAttribute(a, n);
geo.setAttribute('position', at(arr(meta.cat.p), 3)); geo.setAttribute('normal', at(arr(meta.cat.n), 3)); geo.setAttribute('uv', at(arr(meta.cat.u), 2));
geo.setAttribute('aKey', at(arr(meta.cat.k), 3)); geo.setAttribute('aAo', at(arr(meta.cat.o), 1)); geo.setAttribute('aDir', at(arr(meta.cat.d), 3)); geo.setAttribute('aW', at(arr(meta.cat.w), 4)); geo.setIndex(at(arr(meta.cat.i), 1));
const pet = new THREE.BufferAttribute(new Float32Array(geo.attributes.position.count * 4), 4).setUsage(THREE.DynamicDrawUsage); geo.setAttribute('aPet', pet);
const shells = [], PX = { value: 0.001 };   // PX: size of one screen pixel at distance 1
function buildShells() {
  for (const m of shells.splice(0)) { scene.remove(m); m.material.dispose(); }
  for (let i = 0; i <= SHELLS; i++) {
    const m = new THREE.Mesh(geo, new THREE.ShaderMaterial({ vertexShader: catVS, fragmentShader: catFS, uniforms: { ...U, uH: { value: i / SHELLS * 0.98 } } }));
    m.frustumCulled = false; m.renderOrder = 1 + i; shells.push(m); scene.add(m);
  }
}
buildShells();
// ------------------------------------------------------------------ whiskers
// root on the lip, where the tip ends up from there, how far the middle lifts; thin ribbons that always face the viewer
const WHISKERS = meta.whisk;   // root on the lip or brow, middle, tip
{
  const SEG = 18, P = [], T = [], S2 = [], I = [];
  for (const w of WHISKERS) {
    const [a, b, c] = w.map(v => V3(...v)), base = P.length / 3; b.multiplyScalar(2).addScaledVector(a, -0.5).addScaledVector(c, -0.5);
    for (let i = 0; i <= SEG; i++) {
      const t = i / SEG, u = 1 - t, p = a.clone().multiplyScalar(u * u).addScaledVector(b, 2 * u * t).addScaledVector(c, t * t), d = b.clone().sub(a).multiplyScalar(u).addScaledVector(c.clone().sub(b), t).normalize();
      for (const side of [-1, 1]) { P.push(p.x, p.y, p.z); T.push(d.x, d.y, d.z); S2.push(side, t); }
      if (i < SEG) { const k = base + i * 2; I.push(k, k + 1, k + 2, k + 1, k + 3, k + 2); }
    }
  }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(P), 3)); g.setAttribute('aT', new THREE.BufferAttribute(new Float32Array(T), 3)); g.setAttribute('aS', new THREE.BufferAttribute(new Float32Array(S2), 2)); g.setIndex(new THREE.BufferAttribute(new Uint16Array(I), 1));
  const m = new THREE.Mesh(g, new THREE.ShaderMaterial({ uniforms: { ...U, uPx: PX }, transparent: true, depthWrite: false, side: THREE.DoubleSide, vertexShader: `
attribute vec3 aT; attribute vec2 aS; uniform vec3 uHead; uniform float uPx; varying vec3 vP; varying vec2 vS; varying float vA;
void main(){ vec3 p=position+uHead, side=normalize(cross(aT,cameraPosition-p)); float w=.00105*(1.-.8*aS.y), px=uPx*distance(cameraPosition,p), r=max(w,px*.75);
  vA=min(1.,w/r+.12); vS=aS; vP=p; gl_Position=projectionMatrix*viewMatrix*vec4(p+side*r*aS.x,1.); }`, fragmentShader: `
varying vec3 vP; varying vec2 vS; varying float vA;
${HANDSHADE}
void main(){ float a=vA*smoothstep(1.,.35,abs(vS.x))*smoothstep(0.,.05,vS.y)*(1.-smoothstep(.75,1.,vS.y)*.8);
  gl_FragColor=vec4(vec3(.60,.61,.61)*(1.-.35*vS.y)*handShade(vP),a*.8);
  #include <colorspace_fragment>
}` }));
  m.frustumCulled = false; m.renderOrder = 60; scene.add(m);
}
const colGeo = new THREE.BufferGeometry(); colGeo.setAttribute('position', at(arr(meta.col.p), 3)); colGeo.setIndex(at(arr(meta.col.i), 1));
const collider = new THREE.Mesh(colGeo, new THREE.MeshBasicMaterial({ side: THREE.DoubleSide })); collider.updateMatrixWorld();

// ------------------------------------------------------------------ gingham sheet, with the cat's shadows
const sheet = new THREE.Mesh(new THREE.PlaneGeometry(40, 40), new THREE.ShaderMaterial({
  uniforms: { ...U, uShadow: { value: shadowMap } },
  vertexShader: `varying vec3 vP; void main(){vP=position+vec3(0.,0.,${FLOOR.toFixed(3)});gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}`,
  fragmentShader: `varying vec3 vP; uniform sampler2D uShadow; uniform vec4 uTailNow[${K}]; ${HANDSHADE}
  float n2(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);vec4 h=fract(sin(vec4(dot(i,vec2(127.1,311.7)),dot(i+vec2(1,0),vec2(127.1,311.7)),dot(i+vec2(0,1),vec2(127.1,311.7)),dot(i+1.,vec2(127.1,311.7))))*43758.5);return mix(mix(h.x,h.y,f.x),mix(h.z,h.w,f.x),f.y);}
  float fold(vec2 p){return n2(p*vec2(1.1,3.)+3.)*.7+n2(p*vec2(2.6,6.)+9.)*.3;}
  float band(float x){float w=fwidth(x)*.75+.002,f=abs(fract(x)-.5);return smoothstep(.25-w,.25+w,f);}
  void main(){ vec2 a=mat2(.76,.65,-.65,.76)*vP.xy; float h=fold(a), hx=fold(a+vec2(.02,0.)), hy=fold(a+vec2(0.,.02));
    vec2 g=(a+vec2(h,h*.6)*.10)*9.5; float s=(band(g.x)+band(g.y))*.5;
    vec3 c=mix(vec3(.60,.59,.58),vec3(.018,.02,.023),smoothstep(0.,1.,s*.98)); if(s>.2&&s<.8) c=mix(c,vec3(.17,.17,.18),.7);
    c*=.93+.07*n2(vP.xy*420.); c*=clamp(1.+((h-hx)*.6+(hy-h))*2.6,.62,1.25);
    vec2 q=(vP.xy+vec2(-.035,.05)+1.25)/2.5; q.y=1.-q.y; float sh=(q.x>0.&&q.x<1.&&q.y>0.&&q.y<1.)?texture2D(uShadow,q).r:0.;
    float t=0.; for(int i=2;i<${K};i++){ vec4 n=uTailNow[i]; float z=max(n.z-vP.z,.02); float dd=length(vP.xy-n.xy-vec2(.35,-.5)*z*.8); t=max(t,1.-smoothstep(.015,.075+z*.25,dd)); }
    c*=1.-.80*max(sh,t*.85); c*=handShade(vP); c*=1.-min(.055*dot(vP.xy,vP.xy),.45);
    gl_FragColor=vec4(c*.92,1.);
    #include <colorspace_fragment>
  }` }));
sheet.position.z = FLOOR; scene.add(sheet);

// ------------------------------------------------------------------ the owner's arm
const ag = new THREE.BufferGeometry(); ag.setAttribute('position', at(arr(meta.arm.p), 3)); ag.setAttribute('normal', at(arr(meta.arm.n), 3)); ag.setAttribute('uv', at(arr(meta.arm.u), 2)); ag.setIndex(at(arr(meta.arm.i), 1));
// The hand is soft: every point of it rests on the body under it. DR holds how high the cat stands at each
// spot, widened so that it never falls away steeper than fingers can bend.
const DR = { w: 209, h: 161, x: -1.3, y: -1, s: 0.0125 };
{
  const p = arr(meta.cat.p), w = arr(meta.cat.w), ix = arr(meta.cat.i), g = DR.z = new Float32Array(DR.w * DR.h).fill(FLOOR);
  for (let t = 0; t < ix.length; t += 3) {
    const [a, b, c] = [ix[t], ix[t + 1], ix[t + 2]]; if (w[4 * a] > 2) continue;                        // the tail moves, it is handled on its own
    const X = [a, b, c].map(i => (p[3 * i] - DR.x) / DR.s), Y = [a, b, c].map(i => (p[3 * i + 1] - DR.y) / DR.s), z = Math.max(p[3 * a + 2], p[3 * b + 2], p[3 * c + 2]);
    for (let y = Math.floor(Math.min(...Y)); y <= Math.ceil(Math.max(...Y)); y++) for (let x = Math.floor(Math.min(...X)); x <= Math.ceil(Math.max(...X)); x++) { const k = y * DR.w + x; if (z > g[k]) g[k] = z; }
  }
  const a = 0.62 * DR.s, d = a * Math.SQRT2, W = DR.w, H = DR.h;
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) { const k = y * W + x; if (x) g[k] = Math.max(g[k], g[k - 1] - a); if (y) { g[k] = Math.max(g[k], g[k - W] - a); if (x) g[k] = Math.max(g[k], g[k - W - 1] - d); if (x < W - 1) g[k] = Math.max(g[k], g[k - W + 1] - d); } }
  for (let y = H - 1; y >= 0; y--) for (let x = W - 1; x >= 0; x--) { const k = y * W + x; if (x < W - 1) g[k] = Math.max(g[k], g[k + 1] - a); if (y < H - 1) { g[k] = Math.max(g[k], g[k + W] - a); if (x < W - 1) g[k] = Math.max(g[k], g[k + W + 1] - d); if (x) g[k] = Math.max(g[k], g[k + W - 1] - d); } }
  const raw = g.slice();
  for (let n = 0; n < 6; n++) { const q = g.slice(); for (let y = 1; y < H - 1; y++) for (let x = 1; x < W - 1; x++) { const k = y * W + x; g[k] = Math.max(raw[k] - 0.004, (q[k] * 2 + q[k - 1] + q[k + 1] + q[k - W] + q[k + W]) / 6); } }
}
function drape(x, y) { const u = clamp((x - DR.x) / DR.s, 0, DR.w - 1.001), v = clamp((y - DR.y) / DR.s, 0, DR.h - 1.001), i = u | 0, j = v | 0, a = u - i, b = v - j, k = j * DR.w + i, g = DR.z; return (g[k] * (1 - a) + g[k + 1] * a) * (1 - b) + (g[k + DR.w] * (1 - a) + g[k + DR.w + 1] * a) * b; }
const drapeMap = new THREE.DataTexture(Uint16Array.from(DR.z, v => THREE.DataUtils.toHalfFloat(v)), DR.w, DR.h, THREE.RedFormat, THREE.HalfFloatType); drapeMap.minFilter = drapeMap.magFilter = THREE.LinearFilter; drapeMap.unpackAlignment = 1; drapeMap.needsUpdate = true;
{ // how far the underside of the hand stands off a table at each point: pressing takes this arch out
  const p = ag.attributes.position.array, n = p.length / 3, c = 0.0125, W = 72, H = 150, X0 = -0.36, Y0 = -1.4, big = 9; let g = new Float32Array(W * H).fill(big);
  for (let i = 0; i < n; i++) { const k = ((p[3 * i + 1] - Y0) / c | 0) * W + ((p[3 * i] - X0) / c | 0); g[k] = Math.min(g[k], p[3 * i + 2]); }
  const m = g.slice(); for (let y = 2; y < H - 2; y++) for (let x = 2; x < W - 2; x++) { let v = big; for (let b = -2; b <= 2; b++) for (let a = -2; a <= 2; a++) if (a * a + b * b < 6) v = Math.min(v, g[(y + b) * W + x + a]); m[y * W + x] = v; }
  g = m; for (let t = 0; t < 4; t++) { const q = g.slice(); for (let y = 1; y < H - 1; y++) for (let x = 1; x < W - 1; x++) { const k = y * W + x; if (q[k] === big) continue; let v = q[k] * 2, w = 2; for (const o of [-1, 1, -W, W]) if (q[k + o] !== big) { v += q[k + o]; w++; } g[k] = v / w; } }
  const at2 = (x, y) => g[y * W + x], out = new Float32Array(n);
  for (let i = 0; i < n; i++) { const u = (p[3 * i] - X0) / c - 0.5, v = (p[3 * i + 1] - Y0) / c - 0.5, x = Math.floor(u), y = Math.floor(v), a = u - x, b = v - y; let t = 0, w = 0; for (const [q, e] of [[at2(x, y), (1 - a) * (1 - b)], [at2(x + 1, y), a * (1 - b)], [at2(x, y + 1), (1 - a) * b], [at2(x + 1, y + 1), a * b]]) if (q !== big && q !== undefined) { t += q * e; w += e; } out[i] = w ? Math.min(t / w, p[3 * i + 2]) : p[3 * i + 2]; }
  ag.setAttribute('aBase', new THREE.BufferAttribute(out, 1));
}
// Finger joints (knuckle, middle, end, tip) in the arm's own space; `grip` is the fist that closes round the tail:
// for each joint how far it folds down, and for the first joint how far it swings sideways to close the gaps.
const FINGERS = [
  { at: [[-0.095, 0.03], [-0.135, 0.145], [-0.165, 0.205], [-0.187, 0.258]], fold: [0.68, 1.45, 0.9], side: -0.26 },
  { at: [[-0.035, 0.04], [-0.038, 0.165], [-0.07, 0.25], [-0.095, 0.315]], fold: [0.7, 1.5, 0.95], side: -0.06 },
  { at: [[0.03, 0.03], [0.028, 0.15], [0.02, 0.235], [0.005, 0.3]], fold: [0.74, 1.5, 0.95], side: 0.02 },
  { at: [[0.085, 0], [0.09, 0.115], [0.098, 0.175], [0.093, 0.235]], fold: [0.78, 1.45, 0.9], side: 0.1 },
  { at: [[-0.125, -0.155], [-0.19, -0.11], [-0.245, -0.045], [-0.292, 0.012]], fold: [0.25, 0.3, 0.45], side: -0.42, thumb: true },
];
// the hand that scratches under the chin: the fingers lie side by side in a soft curve, a little more closed toward the small one
const CHIN = [[0.05, 0.26, 0.20], [0.10, 0.36, 0.24], [0.17, 0.50, 0.32], [0.26, 0.62, 0.40], [0.12, 0.20, 0.20]], CHIN_SIDE = [-0.24, -0.06, 0.05, 0.10, -0.16];
const uJ = [], uFull = [], uRot = [], chinAxis = []; for (let i = 0; i < 15; i++) { uJ.push(V3()); uFull.push(V3()); uRot.push(V3()); }
{
  const p = ag.attributes.position.array, n = p.length / 3, id = new Float32Array(n).fill(-1), wt = new Float32Array(n * 3);
  FINGERS.forEach((f, i) => { for (let j = 0; j < 3; j++) {
    const [x, y] = f.at[j], q = f.at[j + 1]; let lo = 9, hi = -9; for (let v = 0; v < n; v++) if (Math.hypot(p[3 * v] - x, p[3 * v + 1] - y) < 0.016) { lo = Math.min(lo, p[3 * v + 2]); hi = Math.max(hi, p[3 * v + 2]); }
    uJ[3 * i + j].set(x, y, (lo + hi) / 2); const l = Math.hypot(q[0] - x, q[1] - y), ux = (q[0] - x) / l, uy = (q[1] - y) / l;
    uFull[3 * i + j].set(-uy, ux, 0).multiplyScalar(f.fold[j]); if (j === 0 || f.thumb && j === 1) uFull[3 * i + j].z = f.side; chinAxis[3 * i + j] = V3(-uy, ux, 0);
  } });
  const ix = ag.index.array, seat = new Map(), top = Array.from({ length: n }, (_, v) => { const k = [0, 1, 2].map(c => Math.round(p[3 * v + c] * 5000)).join(); if (!seat.has(k)) seat.set(k, v); return seat.get(k); });
  const root = v => { while (top[v] !== v) v = top[v] = top[top[v]]; return v; }, high = v => p[3 * v + 1] > 0.088, owner = new Map();
  for (let t = 0; t < ix.length; t += 3) if (high(ix[t]) && high(ix[t + 1]) && high(ix[t + 2])) { top[root(ix[t + 1])] = root(ix[t]); top[root(ix[t + 2])] = root(ix[t]); }
  for (const i of [0, 1, 2, 3]) { const [x, y] = FINGERS[i].at[2]; let d = 9, w = 0; for (let v = 0; v < n; v++) { const e = Math.hypot(p[3 * v] - x, p[3 * v + 1] - y); if (e < d) { d = e; w = v; } } owner.set(root(w), i); }
  for (let v = 0; v < n; v++) {
    const x = p[3 * v], y = p[3 * v + 1]; if (y < -0.24) continue; let best = 9, bi = -1; const own = high(v) ? owner.get(root(v)) : undefined;
    FINGERS.forEach((f, i) => { for (let j = 0; j < 3; j++) { const [ax, ay] = f.at[j], [bx, by] = f.at[j + 1], dx = bx - ax, dy = by - ay, t = clamp(((x - ax) * dx + (y - ay) * dy) / (dx * dx + dy * dy)), d = Math.hypot(x - ax - t * dx, y - ay - t * dy); if (d < best) { best = d; bi = i; } } });
    if (own !== undefined) bi = own; const f = FINGERS[bi]; id[v] = bi;
    for (let j = 0; j < 3; j++) { // how far past each joint this point is, eased over the width of the joint
      const [ax, ay] = f.at[j], b = f.at[j + 1], a = j ? f.at[j - 1] : [2 * ax - b[0], 2 * ay - b[1]], tx = b[0] - a[0], ty = b[1] - a[1], l = Math.hypot(tx, ty), s = ((x - ax) * tx + (y - ay) * ty) / l, e = j ? 0.02 : f.thumb ? 0.05 : 0.036;
      wt[3 * v + j] = smooth(-e, e, s) * (f.thumb ? smooth(0.085, 0.045, best) : 1);
    }
  }
  ag.setAttribute('aFinger', new THREE.BufferAttribute(id, 1)); ag.setAttribute('aBend', new THREE.BufferAttribute(wt, 3));
}
// the line the arm turns about when the palm faces up: the middle of the forearm, carried straight on through the hand
const TURN = { x: 0, z: 0 };
{
  const p = ag.attributes.position.array, n = p.length / 3, B = 24, lo = -1.34, st = (-0.26 - lo) / B, b = Array.from({ length: B }, () => [9, -9, 9, -9]), out = new Float32Array(n * 2);
  for (let v = 0; v < n; v++) { const k = Math.floor((p[3 * v + 1] - lo) / st); if (k < 0 || k >= B) continue; const q = b[k], x = p[3 * v], z = p[3 * v + 2]; q[0] = Math.min(q[0], x); q[1] = Math.max(q[1], x); q[2] = Math.min(q[2], z); q[3] = Math.max(q[3], z); }
  let c = b.map(q => q[0] > 8 ? null : [(q[0] + q[1]) / 2, (q[2] + q[3]) / 2]); for (let k = B - 2; k >= 0; k--) c[k] ||= c[k + 1]; c[B - 1] ||= c[B - 2]; c = c.map((q, k) => c[k + 1] ||= q);
  for (let t = 0; t < 6; t++) c = c.map((q, k) => [0, 1].map(j => (c[Math.max(k - 1, 0)][j] + q[j] * 2 + c[Math.min(k + 1, B - 1)][j]) / 4));
  for (let v = 0; v < n; v++) { const u = clamp((p[3 * v + 1] - lo) / st - 0.5, 0, B - 1.001), k = u | 0, f = u - k; for (let j = 0; j < 2; j++) out[2 * v + j] = c[k][j] * (1 - f) + c[Math.min(k + 1, B - 1)][j] * f; }
  TURN.x = c[B - 1][0]; TURN.z = c[B - 1][1]; ag.setAttribute('aAxis', new THREE.BufferAttribute(out, 2));
}
// where the first two fingertips end up, in the arm's own space
const chinTip = V3(); for (const i of [0, 1]) { const q = V3(...FINGERS[i].at[3], uJ[3 * i + 2].z); for (let j = 2; j >= 0; j--) { const a = chinAxis[3 * i + j].clone().multiplyScalar(CHIN[i][j]); if (!j) a.z = CHIN_SIDE[i]; const l = a.length(); q.sub(uJ[3 * i + j]).applyAxisAngle(a.divideScalar(l), l).add(uJ[3 * i + j]); } chinTip.addScaledVector(q, 0.5); }
chinTip.x = 2 * TURN.x - chinTip.x;   // palm up, the hand is the other way round
const CHIN_Z = 0.16 - (2 * TURN.z - chinTip.z);   // low enough for the jaw to lie over the fingertips
const HU = { uJ: { value: uJ }, uRot: { value: uRot }, uGrip: { value: 0 }, uTurn: { value: 0 }, uPalm: { value: 0 }, uPressA: { value: 0 }, uHover: { value: 0.1 }, uWrist: { value: 0 }, uDrape: { value: drapeMap } };
const arm = new THREE.Mesh(ag, new THREE.ShaderMaterial({ uniforms: { uMap: { value: armMap }, ...HU },
  vertexShader: `attribute float aBase; varying vec4 vPalm; varying float vSeam; varying vec2 vUv; varying vec3 vN,vP; uniform float uPressA,uHover,uWrist; uniform sampler2D uDrape;
  attribute float aFinger; attribute vec3 aBend; attribute vec2 aAxis; uniform float uTurn; uniform vec3 uJ[15],uRot[15]; uniform float uGrip,uPalm;
  vec3 turn(vec3 v,vec3 r){ float a=length(r); if(a<1e-4) return v; vec3 k=r/a; return v*cos(a)+cross(k,v)*sin(a)+k*dot(k,v)*(1.-cos(a)); }
  float dr(vec2 q){ return texture2D(uDrape,((q-vec2(-1.3,-1.))/.0125+.5)/vec2(209.,161.)).r; }
  void main(){ vec3 p=position; mat3 R=mat3(modelMatrix); vec3 n0=normal; vUv=uv; vPalm=vec4(position.xy,normal.z,aFinger);
    if(uGrip>.001&&aFinger>-.5){ int f=int(aFinger+.5)*3; for(int j=2;j>=0;j--){ float b=j==2?aBend.z:j==1?aBend.y:aBend.x; vec3 t=uRot[f+j]*b; p=turn(p-uJ[f+j],t)+uJ[f+j]; n0=turn(n0,t); } }
    if(uTurn>.001){ vec3 t=vec3(0.,3.14159*uTurn,0.), c=vec3(aAxis.x,p.y,aAxis.y); p=turn(p-c,t)+c; n0=turn(n0,t); }
    vec3 n=R*n0; float lift=p.z-position.z;
    float hand=smoothstep(-.30,-.04,position.y), arch=aBase*mix(1.,mix(.6,.05,uPressA),hand);
    float fo=max(-.24-position.y,0.); fo=fo*fo/(fo+.12); p.xy+=vec2(.10,-1.15)*fo; vec2 q=(modelMatrix*vec4(p.xy,0.,1.)).xy; float d=dr(q);
    // the hand lies on the body; the forearm leaves it at the wrist, but still clears whatever is under it
    float a=mix(uWrist,d,hand), b=d-arch, k=.05, h=clamp(.5+.5*(a-b)/k,0.,1.), off=mix(b,a,h)+k*h*(1.-h)*(1.-hand);
    vec2 g=vec2(dr(q+vec2(.02,0.))-dr(q-vec2(.02,0.)),dr(q+vec2(0.,.02))-dr(q-vec2(0.,.02)))/.04*max(hand,1.-h); n.xy-=g*n.z*(1.-uGrip*hand);
    vP=vec3(q,mix(off+arch+position.z+lift*(1.-hand)-aBase,uPalm+p.z,uGrip*hand)+uHover); vP.z=max(vP.z-fo*.62,min(vP.z,d+.015+max(position.z-aBase,0.))); vN=n; vSeam=(1.-smoothstep(-.1,.55,normal.z))*(1.-smoothstep(-.42,-.22,p.y)); vec4 v=viewMatrix*vec4(vP,1.); gl_Position=projectionMatrix*v;
    vec4 near=projectionMatrix*(v+vec4(0.,0.,.025*(1.-uTurn),0.)); gl_Position.z=near.z/near.w*gl_Position.w; }`, // a hair nearer, so loose fur stays under the fingers
  fragmentShader: `varying float vSeam; varying vec2 vUv; varying vec3 vN,vP; varying vec4 vPalm; uniform sampler2D uMap; uniform float uTurn;
  float seg(vec2 p,vec2 a,vec2 b){ vec2 d=b-a; return length(p-a-d*clamp(dot(p-a,d)/dot(d,d),0.,1.)); }
  float curve(vec2 p,vec2 a,vec2 c,vec2 b){ float m=9.; vec2 q=a; for(int i=1;i<=7;i++){ float t=float(i)/7.; vec2 e=mix(mix(a,c,t),mix(c,b,t),t); m=min(m,seg(p,q,e)); q=e; } return m; }
  float crease(float d,float w){ return 1.-smoothstep(w*.25,w,d); }
  vec3 palm(vec3 c){ vec2 p=vPalm.xy; float on=smoothstep(.05,-.45,vPalm.z)*smoothstep(-.34,-.22,p.y)*uTurn; if(on<.01) return c; float l=0., pad=0.; c=mix(c,vec3(.610,.520,.462),.65);
${FINGERS.slice(0, 4).map((f, i) => { const g = (a, b, t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t], v = q => `vec2(${q.map(e => e.toFixed(4))})`, line = (o, a, b, k) => { const L = Math.hypot(b[0] - a[0], b[1] - a[1]), x = -(b[1] - a[1]) / L * 0.027, y = (b[0] - a[0]) / L * 0.027; return `l=max(l,crease(curve(p,${v([o[0] - x, o[1] - y])},${v([o[0] - (b[0] - a[0]) / L * 0.006, o[1] - (b[1] - a[1]) / L * 0.006])},${v([o[0] + x, o[1] + y])}),.0042)*${k});`; }, [a, b, c, d] = f.at, w = g(a, b, i === 3 ? 0.62 : 0.5); return `    if(abs(vPalm.w-${i}.)<.5){ ${line(w, a, b, '.75')} ${line(g(a, b, 0.96), a, b, '.8')} ${line(g(b, c, 1.02), b, c, '.7')} pad=max(pad,smoothstep(.052,.012,seg(p,${v(g(c, d, 0.45))},${v(d)}))); }`; }).join('\n')}
    l=max(l,crease(curve(p,vec2(-.108,-.012),vec2(-.002,-.045),vec2(-.030,-.215)),.0050)*.85);
    l=max(l,crease(curve(p,vec2(-.106,-.010),vec2(-.010,-.020),vec2(.070,-.105)),.0046)*.7);
    l=max(l,crease(curve(p,vec2(.118,-.045),vec2(.030,-.050),vec2(-.050,.028)),.0046)*.75);
    pad=max(pad,.75*smoothstep(.085,.02,seg(p,vec2(-.085,-.10),vec2(-.070,-.17)))); pad=max(pad,.6*smoothstep(.07,.02,seg(p,vec2(.090,-.10),vec2(.070,-.19)))); pad=max(pad,.55*smoothstep(.045,.01,seg(p,vec2(-.085,.030),vec2(.080,.005))));
    vec3 k=mix(c*vec3(1.05,1.,.97),c*vec3(1.10,.90,.86),pad); k*=mix(vec3(1.),vec3(.80,.62,.57),l*.46); return mix(c,k,on); }
  void main(){ vec3 N=normalize(vN),V=normalize(cameraPosition-vP),L=normalize(vec3(-.35,.5,1.)),H=normalize(L+V); vec3 c=mix(texture2D(uMap,vUv).rgb,vec3(0.604,0.527,0.474),vSeam); c=palm(c); c*=vec3(.98,.86,.78);
    float d=dot(N,L); vec3 l=clamp((vec3(d)+vec3(.45,.28,.22))/vec3(1.45,1.28,1.22),0.,1.); // red light carries furthest through skin
    vec3 o=c*(l*vec3(1.05,1.,.95)+vec3(.13,.13,.15)*(.6+.4*N.y)); o+=vec3(.05)*pow(max(dot(N,H),0.),22.); o*=1.-.25*pow(1.-max(dot(N,V),0.),2.5);
    gl_FragColor=vec4(o,1.);
    #include <colorspace_fragment>
  }` }));
arm.frustumCulled = false; arm.renderOrder = 50; scene.add(arm);

// ------------------------------------------------------------------ view
const TILT = -35 * Math.PI / 180;
const view = { yaw: 0, pitch: 0, toYaw: 0, toPitch: 0, dist: 5, roll: 0, right: V3(1), up: V3(0, 1) };
function layout() {
  const W = innerWidth, H = innerHeight; renderer.setPixelRatio(Math.min(devicePixelRatio || 1, small ? 1.6 : 2) * quality); renderer.setSize(W, H);
  camera.aspect = W / H; camera.updateProjectionMatrix(); PX.value = 2 * Math.tan(camera.fov * Math.PI / 360) / renderer.domElement.height;
  view.roll = W / H < 0.85 ? 1 : 0;                                   // upright phones: the cat's head at the top
  const w = view.roll ? 1.30 : 2.04, h = view.roll ? 2.26 : 1.34, t = Math.tan(camera.fov * Math.PI / 360);
  view.dist = Math.max(h / 2 / t, w / 2 / t / camera.aspect) + 0.15;
}
let quality = 1; addEventListener('resize', layout); layout();
function aim() {
  const c = V3(view.roll ? -0.1 : 0, 0.01, -0.02), y = view.yaw, p = view.pitch;
  camera.position.set(Math.sin(y) * Math.cos(p + TILT), Math.sin(p + TILT), Math.cos(y) * Math.cos(p + TILT)).multiplyScalar(view.dist * (1 + 0.3 * Math.abs(Math.sin(y)) + 0.15 * Math.abs(Math.sin(p)))).add(c);
  camera.up.set(view.roll ? 1 : 0, view.roll ? 0 : 1, 0); camera.lookAt(c); camera.updateMatrixWorld();
}

// ------------------------------------------------------------------ input
const input = { x: 0, y: 0, inside: false, down: false, orbit: false, key: false, keyT: 0 };
const ray = new THREE.Raycaster(), ndc = new THREE.Vector2(), plane = new THREE.Plane(V3(0, 0, 1), -FLOOR);
function pick(x, y) {
  ndc.set(x / innerWidth * 2 - 1, 1 - y / innerHeight * 2); ray.setFromCamera(ndc, camera);
  const h = ray.intersectObject(collider)[0]; if (h) { const n = h.face.normal.clone(); if (n.dot(ray.ray.direction) > 0) n.negate(); return { p: h.point, n, cat: true }; }
  const p = V3(); return ray.ray.intersectPlane(plane, p) ? { p, n: V3(0, 0, 1), cat: false } : null;
}
// nearest place on the tail: t counts along its joints
function onTail(p, from = 3) { let best = { d: 9, t: -1 }; const T = U.uTailNow.value; for (let i = from; i < K - 1; i++) { const a = T[i], b = T[i + 1], dx = b.x - a.x, dy = b.y - a.y, u = clamp(((p.x - a.x) * dx + (p.y - a.y) * dy) / (dx * dx + dy * dy)), x = a.x + u * dx, y = a.y + u * dy, d = Math.hypot(p.x - x, p.y - y); if (d < best.d) best = { d, t: i + u, x, y, z: a.z + u * (b.z - a.z) }; } return best; }
const nearTail = p => { const q = onTail(p); return q.d < 0.075 ? Math.round(q.t) : -1; };
// under the chin: a little wider once the hand is there, so it does not flicker at the edge
const atChin = p => Math.hypot((p.x - 0.675) / 0.09, (p.y * 0.819 + p.z * 0.574 - 0.104) / 0.068) < (S.chinIn ? 1.3 : 1);
const hideHint = () => setTimeout(() => $('hint').style.opacity = 0, 2500);
stage.addEventListener('pointermove', e => {
  if (input.orbit) { view.toYaw = clamp(view.toYaw - (e.clientX - input.x) * 0.004, -0.6, 0.6); view.toPitch = clamp(view.toPitch + (e.clientY - input.y) * 0.004, -0.35, 0.6); }
  input.x = e.clientX; input.y = e.clientY; input.inside = true; input.key = false;
});
stage.addEventListener('pointerdown', e => {
  if (e.button) return; input.x = e.clientX; input.y = e.clientY; input.inside = true; input.key = false; hideHint(); stage.focus({ preventScroll: true });
  const h = pick(e.clientX, e.clientY); if (h && (h.cat || nearTail(h.p) >= 0 || atChin(h.p))) input.down = true; else input.orbit = true;
  try { stage.setPointerCapture(e.pointerId); } catch {} e.preventDefault();
});
const release = e => { input.down = input.orbit = false; if (!e || e.pointerType !== 'mouse') input.inside = false; };
stage.addEventListener('pointerup', release); stage.addEventListener('pointercancel', release); addEventListener('blur', () => release());
stage.addEventListener('pointerleave', e => { if (e.pointerType === 'mouse' && !input.down && !input.orbit) input.inside = false; });
stage.addEventListener('keydown', e => { if (!['Enter', ' '].includes(e.key) || e.repeat) return; e.preventDefault(); input.key = input.inside = input.down = true; input.keyT = 0; hideHint(); });
stage.addEventListener('keyup', e => { if (['Enter', ' '].includes(e.key)) release(); });

// ------------------------------------------------------------------ petting
const P = arr(meta.cat.p), D = arr(meta.cat.d), W = arr(meta.cat.w), N = P.length / 3, A = pet.array;
const S = { happy: 0, annoy: 0, breath: 0, prev: null, anchor: null, off: V3(), vel: V3(), press: 0, scrub: 0, flips: 0, lastDx: 0, active: 0, petted: 0, cover: 0, grip: 0, chin: 0, chinIn: false, itch: 0, slide: null, told: false, hold: -1, was: false };
const H = { p: V3(0, -2.4, 0.5), n: V3(0, 0, 1), on: false, lean: 0, lift: 0, wrist: 0, tips: 0, palm: 0, tz: -0.15 };
function brush(p, v) {
  const len = v.length(); if (len < 0.0008) return; const ux = v.x / len, uy = v.y / len, str = Math.min(1, len / 0.035); let sum = 0, tot = 0;
  for (let i = 0; i < N; i++) {
    const dx = P[3 * i] - p.x, dy = P[3 * i + 1] - p.y, dz = P[3 * i + 2] - p.z, d2 = dx * dx + dy * dy + dz * dz * 0.6; if (d2 > BRUSH * BRUSH) continue;
    const w = (1 - Math.sqrt(d2) / BRUSH) ** 1.3 * str * (1 - 0.6 * W[4 * i + 1]), al = ux * D[3 * i] + uy * D[3 * i + 1], j = 4 * i;
    A[j] += (ux - A[j]) * w * 0.5; A[j + 1] += (uy - A[j + 1]) * w * 0.5;
    if (al < -0.25) { A[j + 3] = Math.min(1, A[j + 3] - al * w * 0.8); A[j + 2] *= 1 - w * 0.5; } else { A[j + 2] = Math.min(1, A[j + 2] + w * 0.4); A[j + 3] *= 1 - w * 0.7; }
    sum += al * w; tot += w;
  }
  S.petted += len; if (!S.told && S.petted > 10) { S.told = true; const t = $('toast'); t.innerHTML = 'คิลมองเกอร์ชอบมากเลย 🐾' + (EMBED ? '' : ' <a href="../">เลี้ยงขนมแมว</a>'); t.classList.add('show'); setTimeout(() => t.classList.remove('show'), 8000); }
  S.active = 9; const al = tot ? sum / tot : 0, belly = smooth(-0.02, -0.10, p.y) * (p.x > -0.32 && p.x < 0.14 ? 1 : 0), back = p.x > -0.55 && p.x < 0.45 && p.y > 0;
  if (back) { S.scrub += len; if (len > 0.006) { if (ux * S.lastDx < -0.3) S.flips++; S.lastDx = ux; } }
  const scratch = back && S.flips > 1, head = p.x > 0.5 && p.y > 0.06;
  if ((al > -0.3 && belly < 0.5) || scratch) S.happy = Math.min(1, S.happy + len * 0.13 * (1 + (head ? 0.5 : 0) + (scratch ? 1 : 0))); else if (!S.chinIn) S.annoy = Math.min(1, S.annoy + len * 0.28 * Math.max(belly, -al));
}
const HEART = 'M16 28.2C15.2 28.2 2.6 20.6 2.6 11.6C2.6 7.1 6 4 9.9 4C12.6 4 14.9 5.5 16 7.8C17.1 5.5 19.4 4 22.1 4C26 4 29.4 7.1 29.4 11.6C29.4 20.6 16.8 28.2 16 28.2Z';
document.body.insertAdjacentHTML('beforeend', '<svg width="0" height="0" style="position:absolute" aria-hidden="true"><defs>' + [['hr', '#ffc2d4', '#ff6f9c', '#d93a6e'], ['hc', '#ffd0bd', '#ff8468', '#dc4a3f'], ['hw', '#ffffff', '#ffe3ea', '#f3a9be']].map(([id, a, b, c]) => `<radialGradient id="${id}" cx=".34" cy=".26" r=".85"><stop offset="0" stop-color="${a}"/><stop offset=".45" stop-color="${b}"/><stop offset="1" stop-color="${c}"/></radialGradient>`).join('') + '</defs></svg>');
function heart(x, y, big) { // soft, lit from the upper left like the cat; pops out, then drifts up swaying
  if (document.querySelectorAll('.heart').length > 14) return;
  const rnd = (a, b) => a + Math.random() * (b - a), el = document.createElement('span'), size = (big ? rnd(20, 34) : rnd(13, 19)) * clamp(innerHeight / 400, 0.7, 1), r = Math.random(), life = rnd(1.9, 2.7), k = clamp(innerHeight / 480, 0.45, 1);
  y = Math.max(y, 78 * k);
  el.className = 'heart'; el.style.cssText = `left:${x}px;top:${y}px;width:${size}px;height:${size}px;--rise:${-rnd(70, 125) * k}px;--drift:${rnd(-26, 26) * k}px;--sway:${rnd(4, 9) * (Math.random() < 0.5 ? -1 : 1)}px;--tilt:${rnd(-16, 16)}deg;--life:${life}s`;
  el.innerHTML = `<svg viewBox="0 0 32 32"><path d="${HEART}" transform="translate(-.6 1.2) scale(1.04)" fill="#2a0412" opacity=".3"/><path d="${HEART}" fill="url(#${r < 0.55 ? 'hr' : r < 0.85 ? 'hc' : 'hw'})"/><ellipse cx="9.6" cy="10" rx="3.3" ry="2" transform="rotate(-38 9.6 10)" fill="#fff" opacity=".6"/></svg>`;
  document.body.appendChild(el); setTimeout(() => el.remove(), life * 1000 + 100);
}
const toScreen = v => { const q = v.clone().project(camera); return [(q.x + 1) / 2 * innerWidth, (1 - q.y) / 2 * innerHeight]; };

// ------------------------------------------------------------------ tail: a chain of springs, base leads, tip follows
const TL = { ang: new Float32Array(K), vel: new Float32Array(K), lift: 0, ph: 0, ph2: 0, amp: 0.1, om: 1, swish: 0, push: 0, at: 8 };
const seg = rest.map((p, i) => i ? p.clone().sub(rest[i - 1]) : V3());
function stepTail(dt, content) {
  TL.swish = Math.max(0, TL.swish - dt * 0.6); const ag = Math.max(smooth(0.25, 0.9, S.annoy), TL.swish);
  TL.amp = follow(TL.amp, 0.16 + 0.14 * content + 0.5 * ag, dt, 0.6); TL.om = follow(TL.om, 1.1 + 3.4 * ag - 0.2 * content, dt, 0.6); TL.ph += TL.om * dt; TL.ph2 += TL.om * 0.37 * dt;
  TL.lift = follow(TL.lift, 0.05 * content + 0.03 * ag, dt, 0.8);
  const now = U.uTailNow.value; let x = rest[0].x, y = rest[0].y;
  for (let i = 0; i < K; i++) {
    const s = i / (K - 1), g = smooth(0.08, 0.5, s);
    let to = g * (TL.amp * (Math.sin(TL.ph - 2.6 * s) + 0.4 * Math.sin(TL.ph2 - 1.7 * s + 1.3)) * (0.35 + 1.5 * s) + 0.7 * content * s * s);
    if (TL.push) to += g * TL.push * smooth(0, Math.max(4, TL.at), i);
    const k = 70 - 40 * s, c = 11 - 4 * s; TL.vel[i] += ((to - TL.ang[i]) * k - TL.vel[i] * c) * dt; TL.ang[i] += TL.vel[i] * dt;
    if (i) { const a = (TL.ang[i] + TL.ang[i - 1]) / 2, co = Math.cos(a), si = Math.sin(a); x += co * seg[i].x - si * seg[i].y; y += si * seg[i].x + co * seg[i].y; }
    now[i].set(x + U.uDrag.value.x * 0.0, y, rest[i].z + TL.lift * g * s * (1.5 + Math.sin(TL.ph * 0.7 - 2 * s)) + 0.045 * S.grip * (i < TL.at ? smooth(0, TL.at, i) : Math.exp(-(((i - TL.at) / 5) ** 2))), TL.ang[i]);
  }
}

// ------------------------------------------------------------------ one tick
const eye = { t: 0, dur: 0.18, next: 2 }, ears = { a: [0, 0], f: [0, 0], next: 1.5 }; let time = 0;
// Killmonger looks at whoever is petting (the camera); now and then a glance at the hand or off to the side
const PUPIL = +(Q.get('pupil') || 0.47), LK = new THREE.Vector2(), look = { at: 'you', t: 0, next: 3, jx: 0, jy: 0, jt: 0, side: V3(), had: false, p: V3() };
function gaze(dt, pressing, content) {
  look.t -= dt; look.jt -= dt; if (look.jt <= 0) { look.jt = 0.5 + Math.random() * 1.4; look.jx = (Math.random() - 0.5) * 0.03; look.jy = (Math.random() - 0.5) * 0.02; }
  const hand = H.on && input.inside; if (hand && !look.had) { look.at = 'hand'; look.t = 0.7; look.next = 4; } look.had = hand;
  if (look.t <= 0) { look.at = 'you'; look.next -= dt; if (look.next <= 0) { look.next = 4 + Math.random() * 6; look.t = 0.5 + Math.random() * 0.6; if (hand && !pressing) look.at = 'hand'; else if (!hand) { look.at = 'side'; look.side.set((Math.random() - 0.3) * 3, (Math.random() - 0.5) * 1.6, 2.2); } else look.t = 0; } }
  const to = look.at === 'hand' ? look.p.set(H.p.x, H.p.y, drape(H.p.x, H.p.y) + 0.25) : look.at === 'side' ? look.side : camera.position;
  { const d = to.clone().sub(EYES[0].c).normalize(), c = camera.position.clone().sub(EYES[0].c).normalize(); d.sub(c); // the picture looks at the viewer; from there it turns a little
    U.uLook.value.lerp(LK.set(clamp(d.x * 0.010 + look.jx * 0.04, -0.0045, 0.0045), clamp((d.y * 0.82 + d.z * 0.57) * 0.008 + look.jy * 0.04, -0.003, 0.003)), 1 - Math.exp(-dt / 0.035)); }
  U.uPupil.value = follow(U.uPupil.value, PUPIL + 0.05 * content - 0.12 * smooth(0.3, 0.9, S.annoy), dt, 0.4);
}
function step(dt) {
  time += dt; view.yaw = follow(view.yaw, view.toYaw, dt, 0.12); view.pitch = follow(view.pitch, view.toPitch, dt, 0.12); aim();
  if (input.key) { input.keyT += dt; const t = input.keyT * 1.4, q = toScreen(V3(-0.05 + 0.3 * -Math.cos(t), 0.2 + 0.05 * Math.sin(t), 0.1)); input.x = q[0]; input.y = q[1]; }
  const showHand = input.inside && !input.orbit, h = showHand ? pick(input.x, input.y) : null, tail = !h ? -1 : S.hold >= 0 ? Math.round(S.hold) : nearTail(h.p), chinIn = S.chinIn = !!h && S.hold < 0 && tail < 0 && atChin(h.p), onCat = h && (h.cat || tail >= 0 || chinIn), pressing = input.down && onCat;
  stage.classList.toggle('hand', showHand);
  // a tail that was taken hold of stays in the hand until it is pulled too far
  if (!pressing) S.hold = -1; else if (S.hold < 0 && tail >= 0 && !(h.cat && h.p.x > -0.62)) S.hold = tail;   // stroking on from the back takes hold of the tail as well
  let grab = null;
  if (S.hold >= 0) { // the hand slides along the tail; it lets go past the tip, back on the body, or when pulled far off
    grab = onTail(h.p, 2); S.hold = grab.t; const end = U.uTailNow.value[K - 1];
    if (grab.d > 0.24 || (grab.t > K - 1.01 && Math.hypot(h.p.x - end.x, h.p.y - end.y) > 0.09) || (grab.t < 2.6 && h.p.x > -0.60)) { S.hold = -1; grab = null; }
  }
  S.grip = follow(S.grip, grab ? 1 : 0, dt, grab ? 0.07 : 0.12);
  S.chin = follow(S.chin, chinIn ? 1 : 0, dt, 0.10); S.itch += dt * 20 * S.press;
  S.press = follow(S.press, pressing ? 1 : 0, dt, pressing ? 0.07 : 0.14);
  // hand
  const down = view.roll ? V3(-1, 0, 0) : V3(0, -1, 0);
  if (h) {
    if (h.cat === false && tail >= 0) h.p.z = U.uTailNow.value[tail].z + 0.04;
    const onHead = smooth(0.46, 0.27, Math.hypot(h.p.x - 0.68, h.p.y - 0.20)); H.tips = follow(H.tips, onHead, dt, 0.09);
    const goal = V3(0.06 * H.tips, -0.23 * H.tips, 0).applyAxisAngle(V3(0, 0, 1), arm.rotation.z).add(V3(h.p.x, h.p.y, 0));
    if (grab) goal.copy(V3(0.01, -0.055, 0).applyAxisAngle(V3(0, 0, 1), arm.rotation.z)).add(V3(grab.x, grab.y, 0));   // the fist closes on the tail itself
    if (S.chin > 0.002) { // the fingertips go to the pointer, but no higher than just behind the edge of the jaw
      const x = clamp(h.p.x, 0.65, 0.70), y = clamp(h.p.y + 0.045, 0.0, 0.036 + 2.5 * (x - 0.675) ** 2), t = V3(chinTip.x, chinTip.y, 0).applyAxisAngle(V3(0, 0, 1), arm.rotation.z);
      goal.lerp(V3(x - t.x, y - t.y, 0), S.chin);
    }
    if (!H.on) { H.p.copy(goal).addScaledVector(down, 1.4); H.on = true; }
    const far = H.p.distanceTo(goal); H.p.lerp(goal, 1 - Math.exp(-dt / (far > 0.6 ? 0.09 : 0.025)));
    const ground = drape(H.p.x, H.p.y), lift = tail >= 0 && S.hold < 0 ? Math.max(0, U.uTailNow.value[tail].z + 0.03 - ground) : 0;   // over the tail the hand rests on the tail
    H.lift = follow(H.lift, lift, dt, 0.06);
  } else { H.p.addScaledVector(down, 5 * dt); if (H.p.dot(down) > 2.6) H.on = false; }
  arm.visible = H.on; U.uArmOn.value = H.on ? 1 : 0;
  if (H.on) {
    // the arm comes from the viewer's side of the screen and swings a little toward the hand
    const across = view.roll ? -H.p.y : H.p.x; let sw = clamp(-(across - 0.15) * 0.34, -0.4, 0.45); if (S.hold >= 0) sw = view.roll ? -0.95 : sw * 0.5; else if (S.chinIn) sw = view.roll ? -0.8 : -0.1;   // upright, the tail points down the screen: reach across it
    H.lean = follow(H.lean, sw, dt, 0.08);
    arm.rotation.z = (view.roll ? -Math.PI / 2 : 0) - H.lean; arm.position.set(H.p.x, H.p.y, 0); arm.updateMatrixWorld();
    const on = (x, y) => V3(x, y, 0).applyMatrix4(arm.matrixWorld), a = on(0, 0.08), b = on(0.12, -1), w = on(0.02, -0.2);
    const bend = Math.max(S.grip, S.chin);
    if (bend > 0.002) uRot.forEach((q, i) => {
      const f = i / 3 | 0, j = i % 3; q.copy(chinAxis[i]).multiplyScalar(CHIN[f][j] + (f < 4 ? S.press * [0.05, 0.15, 0.12][j] * [1, 1, 0.8, 0.5][f] * Math.sin(S.itch - f * 0.9 - j * 0.5) : 0)); if (!j) q.z = CHIN_SIDE[f];
      q.multiplyScalar(S.chin).addScaledVector(uFull[i], S.grip);
    });
    HU.uGrip.value = bend; HU.uTurn.value = S.chin;
    const tz = grab ? grab.z : H.tz; H.tz = tz; H.palm = follow(H.palm, S.chinIn ? CHIN_Z : Math.max(tz + 0.05, drape(H.p.x, H.p.y) - 0.05), dt, 0.05); HU.uPalm.value = H.palm;
    HU.uPressA.value = S.press; HU.uHover.value = 0.012 + (1 - S.press) * 0.07 * (1 - 0.85 * S.chin) + H.lift;
    H.wrist = follow(H.wrist, drape(w.x, w.y) * (1 - bend) + H.palm * bend, dt, 0.05); HU.uWrist.value = H.wrist;
    U.uArmA.value.set(a.x, a.y, drape(a.x, a.y) * (1 - S.chin) + (H.palm + 0.08) * S.chin + HU.uHover.value + 0.02); U.uArmB.value.set(b.x, b.y, H.wrist + 0.45);
  }
  // stroking
  if (S.hold < 0) TL.push = follow(TL.push, 0, dt, 0.25);
  if (pressing) {
    if (S.prev) {
      const v = h.p.clone().sub(S.prev); if (h.cat && tail < 0 && v.length() < 0.8) { const n = Math.min(12, Math.ceil(v.length() / 0.05)); for (let i = 1; i <= n; i++) brush(S.prev.clone().addScaledVector(v, i / n), v.clone().divideScalar(n)); }
    }
    if (S.hold >= 0) { TL.at = Math.max(2, S.hold); TL.push = clamp(TL.push + (h.p.y - grab.y) * 22 * dt, -1.2, 1.2); }
    if (S.hold >= 0) { if (S.slide !== null) { const i = clamp(Math.floor(S.hold), 0, K - 2), d = seg[i + 1].clone().multiplyScalar(S.hold - S.slide); brush(rest[i], d); } S.slide = S.hold; } else S.slide = null;
    if (!S.anchor) { S.anchor = h.p.clone(); }
    S.prev = h.p.clone(); const o = h.p.clone().sub(S.anchor), max = 0.05; o.z = 0; const l = o.length(); if (l > max) { o.multiplyScalar(max / l); S.anchor.copy(h.p).sub(o); }
    S.off.lerp(o, 1 - Math.exp(-dt / 0.04)); S.vel.set(0, 0, 0); U.uHit.value.copy(h.cat ? h.p : V3(9, 9, 9)); if (tail >= 0) { S.annoy = Math.min(1, S.annoy + dt * 0.1); TL.swish = Math.max(TL.swish, 0.2); }
  } else { S.prev = S.anchor = S.slide = null; S.lastDx = 0; S.vel.addScaledVector(S.off, -190 * dt).multiplyScalar(Math.exp(-12 * dt)); S.off.addScaledVector(S.vel, dt); }
  S.off.multiplyScalar(1 - Math.min(1, dt * 25) * S.chin); U.uDrag.value.copy(S.off);   // under the chin only the fingers move, the head keeps still
  U.uPress.value = S.press; const near = Math.max(0, 1 - U.uHit.value.distanceTo(V3(0.68, 0.17, 0.36)) / 0.4); U.uHead.value.copy(S.off).multiplyScalar(0.45 * near);
  if (S.active > 0) { S.active -= dt; const a = Math.exp(-dt / 2.6), b = Math.exp(-dt / 4), c = Math.exp(-dt / 1.8); for (let i = 0; i < A.length; i += 4) { A[i] *= a; A[i + 1] *= a; A[i + 2] *= b; A[i + 3] *= c; } pet.needsUpdate = true; }
  // mood
  if (pressing && chinIn) { S.happy = Math.min(1, S.happy + dt * 0.2 * S.chin); S.annoy *= Math.exp(-dt / 0.8); }
  S.scrub *= Math.exp(-dt / 0.4); S.flips *= Math.exp(-dt / 1.2); if (pressing && S.scrub > 0.3 && S.flips > 1.5) { S.annoy *= Math.exp(-dt / 0.8); if (Math.random() < dt * 4.5) heart(input.x + (Math.random() - 0.5) * Math.min(130, innerWidth * 0.3), input.y - (45 + Math.random() * 30) * clamp(innerHeight / 480, 0.45, 1), true); }
  S.happy *= Math.exp(-dt / 25); S.annoy *= Math.exp(-dt / 4); const content = smooth(0.1, 0.5, S.happy) * (1 - smooth(0.2, 0.7, S.annoy));
  if (content > 0.5 && Math.random() < dt * content) { const q = toScreen(V3(0.69 + (Math.random() - 0.5) * 0.25, 0.38, 0.42)); heart(q[0], q[1]); }
  S.breath += dt * Math.PI * 2 * 0.24; U.uBreath.value = Math.sin(S.breath);
  gaze(dt, pressing, content);
  eye.next -= dt; if (eye.next <= 0 && eye.t <= 0) { eye.t = eye.dur = 0.18; eye.next = Math.random() < 0.18 ? 0.35 : 2.5 + Math.random() * 4.5; } eye.t = Math.max(0, eye.t - dt);
  let cover = 0; if (H.on && S.press > 0.1) for (const e of EYES) { const q = arm.worldToLocal(e.c.clone().setZ(0)); cover = Math.max(cover, smooth(0.24, 0.12, Math.abs(q.x)) * smooth(-0.22, -0.1, q.y) * smooth(0.36, 0.26, q.y)); }
  // and being stroked on the head is bliss: eyes slowly shut, unless annoyed
  if (pressing && h.cat) cover = Math.max(cover, H.tips * 0.92 * (1 - smooth(0.3, 0.8, S.annoy)));
  S.cover = follow(S.cover, cover * S.press, dt, cover > S.cover ? 0.16 : 0.3);
  U.uLid.value = Math.max(S.cover, 0.09 + 0.08 * content, eye.t > 0 ? Math.sin(Math.PI * (1 - eye.t / eye.dur)) : 0);
  ears.next -= dt; if (ears.next <= 0) { ears.f[Math.random() < 0.5 ? 0 : 1] = 1; ears.next = 1.5 + Math.random() * 4; }
  for (let i = 0; i < 2; i++) { ears.f[i] = Math.max(0, ears.f[i] - dt * 4.5); ears.a[i] = follow(ears.a[i], (i ? -1 : 1) * (Math.sin(ears.f[i] * Math.PI) * 0.16 + 0.3 * smooth(0.35, 0.9, S.annoy)), dt, 0.05); } U.uEar.value.set(ears.a[0], ears.a[1]);
  stepTail(dt, content);
}

// ------------------------------------------------------------------ run; slow devices get fewer shells, then fewer pixels
let last = 0, slow = 0, frames = 0, acc = 0; const stats = { fps: 0 };
let seen = true; new IntersectionObserver(e => { seen = e[e.length - 1].isIntersecting; }).observe(stage);   // scrolled out of the support page: rest
function frame(t) {
  requestAnimationFrame(frame); if (!seen) { last = t; return; } const raw = (t - last) / 1000; last = t; let dt = clamp(raw, 0, 0.1); const n = Math.max(1, Math.ceil(dt / 0.017)); for (let i = 0; i < n; i++) step(dt / n);
  renderer.render(scene, camera); frames++; acc += raw; if (acc > 1) { stats.fps = Math.round(frames / acc); if (acc < 2 && document.visibilityState === 'visible') slow = stats.fps < 38 ? slow + 1 : 0; frames = acc = 0; if (slow > 2) { slow = 0; if (SHELLS > 7) { SHELLS = Math.max(6, SHELLS - 4); buildShells(); } else if (quality > 0.6) { quality -= 0.2; layout(); } } }
}
if (Q.has('debug')) window.__pet = { S, look, EYES, camera, U, TL, H, HU, CHIN_Z, chinTip, view, PX, stats, input, renderer, step, get shells() { return SHELLS; }, draw() { renderer.render(scene, camera); } };
aim(); step(0.016); renderer.render(scene, camera); $('loading').style.opacity = 0; setTimeout(() => $('loading').remove(), 600); requestAnimationFrame(t => { last = t; frame(t); });
