// Pet T'Challa: the owner's own photo of their black cat on a WebGL mesh, the owner's own arm on top.
// Petting model (MaewPDF's own design): strokes nudge the coat along the hand and leave a sheen where
// they follow the fur and a dull, ruffled patch where they go against it; both fade over a few seconds.
// While the hand presses, the coat under the palm travels with it until it slips, then springs back.
(() => {
'use strict';

// ---------------------------------------------------------------- helpers
const TAU = Math.PI * 2;
const clamp = (x, lo = 0, hi = 1) => Math.max(lo, Math.min(hi, x));
const smooth = (a, b, x) => { const t = clamp((x - a) / (b - a)); return t * t * (3 - 2 * t); };
const bell = (a, b = 0) => Math.exp(-(a * a + b * b));
const follow = (x, target, dt, tau) => x + (target - x) * (1 - Math.exp(-dt / tau));
const load = src => new Promise((ok, bad) => { const i = new Image(); i.onload = () => ok(i); i.onerror = bad; i.src = src; });
const canvas = (w, h) => { const c = document.createElement('canvas'); c.width = w; c.height = h; return c; };

// ---------------------------------------------------------------- tuning
// Landmarks in cat-photo pixels (photo is 2000 x 1128, head left, tail right).
const CAT = {
  eyes: [[621, 460, 24, 22], [731, 454, 24, 22]],          // x, y, rx, ry
  ears: [{ tip: [535, 285], base: [600, 372], c: [566, 330], r: 64, dir: -1 },
         { tip: [794, 282], base: [740, 366], c: [770, 324], r: 64, dir: 1 }],
  head: [668, 440, 158],                                     // x, y, radius
  neck: [830, 470],
  nose: [676, 514],
  chest: [1130, 520, 430, 230],                              // x, y, rx, ry
  spineY: 330,                                               // top line of the back
  bellyY: 660,                                               // below: belly & legs
  frame: [480, 250, 1900, 1030],                             // area that must stay on screen
  // Hand-traced outline. The top (head, ears, back) is generous because the automatic
  // mask is already clean there; the belly and legs are traced tightly because the
  // sheet in the cat's shadow fools the automatic mask.
  outline: [[470, 200], [900, 200], [1300, 220], [1460, 240], [1522, 260], [1526, 330], [1520, 372], [1494, 402],
    [1485, 414], [1497, 442], [1510, 467], [1519, 499], [1516, 530], [1510, 555], [1500, 580], [1500, 630], [1500, 675],
    [1506, 703], [1531, 716], [1553, 734], [1566, 775], [1569, 837], [1572, 900], [1562, 950], [1544, 966], [1519, 962],
    [1509, 937], [1506, 881], [1506, 806], [1500, 812], [1494, 850], [1487, 900], [1481, 950], [1469, 987], [1444, 1006],
    [1412, 1000], [1400, 975], [1403, 944], [1416, 912], [1425, 875], [1425, 831], [1405, 785], [1374, 754], [1342, 729],
    [1305, 707], [1261, 691], [1217, 682], [1167, 679], [1105, 676], [1042, 682], [999, 690], [970, 706], [945, 731],
    [920, 762], [895, 800], [879, 837], [870, 869], [839, 894], [814, 887], [801, 850], [820, 806], [840, 770], [854, 737],
    [845, 706], [807, 706], [801, 725], [789, 756], [773, 788], [751, 819], [726, 850], [701, 881], [676, 912], [651, 947],
    [629, 975], [601, 997], [579, 991], [575, 969], [589, 925], [614, 875], [639, 831], [664, 788], [686, 744], [695, 700],
    [692, 640], [600, 600], [520, 520], [480, 400]],
  // Tail centre line traced from the photo: x, y, radius (base inside the hip -> tip)
  tail: [[1490, 345, 34], [1520, 336, 36], [1550, 331, 35], [1580, 330, 34], [1610, 332, 33], [1645, 337, 30],
    [1690, 342, 26], [1720, 342, 24], [1750, 338, 23], [1790, 329, 20], [1830, 319, 15], [1855, 312, 9.5], [1868, 309, 3]],
  tailJoin: [1490, 1528],                                    // x range where the tail fades into the body
};
// All numbers above were measured on the first photo. The current photo (cat2.webp) is a
// crop of it scaled up, so map every landmark: new = (old - offset) * scale.
(function remap(ox, oy, k) {
  const P = ([x, y]) => [(x - ox) * k, (y - oy) * k];
  CAT.eyes = CAT.eyes.map(([x, y, rx, ry]) => [...P([x, y]), rx * k, ry * k]);
  for (const e of CAT.ears) { e.tip = P(e.tip); e.base = P(e.base); e.c = P(e.c); e.r *= k; }
  CAT.head = [...P(CAT.head), CAT.head[2] * k];
  CAT.neck = P(CAT.neck); CAT.nose = P(CAT.nose);
  CAT.chest = [...P(CAT.chest), CAT.chest[2] * k, CAT.chest[3] * k];
  CAT.spineY = (CAT.spineY - oy) * k; CAT.bellyY = (CAT.bellyY - oy) * k;
  CAT.frame = [...P(CAT.frame.slice(0, 2)), ...P(CAT.frame.slice(2))];
  CAT.outline = CAT.outline.map(P);
  CAT.tail = CAT.tail.map(([x, y, r]) => [...P([x, y]), r * k]);
  CAT.tailJoin = CAT.tailJoin.map(x => (x - ox) * k);
})(382, 83, 1.282);
// The owner's own arm (photographed and cut out by the owner), split at the elbow so it can bend like a
// real arm: arm-fore.webp (hand + forearm) and arm-upper.webp (elbow + upper arm), one shared canvas at
// half size. Points are in that canvas's pixels.
const HAND = {
  fore: 'arm-fore.webp', upper: 'arm-upper.webp',
  palm: [200, 210],                            // sits under the pointer
  elbow: [385, 680],
  shoulder: [436.9, 1152.2],
  catScale: 1.3,                               // cat px per arm px
};
HAND.forearm = Math.hypot(HAND.elbow[0] - HAND.palm[0], HAND.elbow[1] - HAND.palm[1]);
HAND.upperArm = Math.hypot(HAND.shoulder[0] - HAND.elbow[0], HAND.shoulder[1] - HAND.elbow[1]);
HAND.length = HAND.forearm + HAND.upperArm;
const COLS = 125, ROWS = 70;                   // body mesh
const EMBED = document.documentElement.classList.contains('embed');   // shown inside the support page
const STROKE = { R: 140, nudge: 11 };          // stroke radius, most the coat is nudged (cat px)
const GRAB = { R: 190, max: 60, dip: 14 };     // grip radius, how far the coat travels before it slips, dent under a press
const FADE = { sheen: 6, ruffle: 2.2, nudge: 0.8 };   // seconds for petting marks to fade

// ---------------------------------------------------------------- DOM
const stage = document.getElementById('stage');
const glCanvas = document.getElementById('gl');
const hint = document.getElementById('hint');
const toast = document.getElementById('toast');
if (matchMedia('(pointer:fine)').matches) stage.classList.add('fine');

// Hand sprite is the photo itself (it already has alpha); its shadow is the silhouette blurred once at load.
function prepareHand(img) {
  const q = 4, SW = Math.ceil(img.width / q), SH = Math.ceil(img.height / q), pad = 14;
  const small = canvas(SW, SH), g = small.getContext('2d', { willReadFrequently: true });
  g.drawImage(img, 0, 0, SW, SH);
  const px = g.getImageData(0, 0, SW, SH).data, a = new Float32Array(SW * SH);
  for (let i = 0; i < a.length; i++) a[i] = px[4 * i + 3] / 255;
  const b = Seg.blur(a, SW, SH, 5);
  const c = canvas(SW + 2 * pad, SH + 2 * pad), cg = c.getContext('2d'), im = cg.createImageData(c.width, c.height);
  for (let y = 0; y < SH; y++) for (let x = 0; x < SW; x++) {
    const k = 4 * ((y + pad) * c.width + x + pad);
    im.data[k] = 42; im.data[k + 1] = 26; im.data[k + 2] = 12; im.data[k + 3] = 255 * b[y * SW + x];
  }
  cg.putImageData(im, 0, 0);
  return { sprite: img, w: img.width, h: img.height, shadow: c, pad: pad * q };
}

// ---------------------------------------------------------------- WebGL
// aLit: x = light change (press dent, breathing), y = sheen of smoothed fur, z = ruffled fur
const VS = `precision highp float;
attribute vec2 aRest;attribute vec2 aPos;attribute vec3 aLit;
uniform mat3 uView;uniform vec2 uSize;uniform vec2 uOffset;
varying vec2 vUv;varying vec2 vPx;varying vec3 vLit;
void main(){vUv=aRest/uSize;vPx=aRest;vLit=aLit;vec3 p=uView*vec3(aPos,1.);gl_Position=vec4(p.xy+uOffset,0.,1.);}`;
const FS = `#ifdef GL_FRAGMENT_PRECISION_HIGH
precision highp float;
#else
precision mediump float;
#endif
uniform sampler2D uPhoto;uniform sampler2D uMask;uniform vec2 uSize;
uniform vec4 uEyeA;uniform vec4 uEyeB;uniform vec2 uLid;uniform float uMode;
varying vec2 vUv;varying vec2 vPx;varying vec3 vLit;
vec3 lid(vec3 col,vec4 e,float k){
  if(k<0.003)return col;
  vec2 d=(vPx-e.xy)/e.zw;
  float region=1.-smoothstep(1.14,1.45,length(d*vec2(.92,1.)));
  float yu=mix(-1.3,.46,k)+.12*d.x*d.x*k;
  float yl=mix(1.3,.38,pow(k,1.5))-.06*d.x*d.x;
  float cu=1.-smoothstep(yu-.08,yu+.08,d.y);
  float cl=smoothstep(yl-.08,yl+.08,d.y);
  float cov=clamp(max(cu,cl),0.,1.)*region;
  vec3 fur=texture2D(uPhoto,(vPx+vec2(-.25*e.z,-e.w*2.5))/uSize).rgb*.8;
  float lash=exp(-pow((d.y-yu)/.10,2.))*region*smoothstep(.05,.3,k);
  return mix(col,fur,cov)*(1.-.55*lash);
}
void main(){
  vec4 mk=texture2D(uMask,vUv);
  // modes: 0 body, 1 body shadow, 2 tail, 3 tail shadow
  if(uMode>.5&&uMode<1.5){float a=mk.g*.40;gl_FragColor=vec4(vec3(.10,.07,.06)*a,a);return;}
  if(uMode>2.5){float a=mk.a*.3;gl_FragColor=vec4(vec3(.10,.07,.06)*a,a);return;}
  vec2 e=min(vUv,1.-vUv);
  float field=uMode<.5?1.:mk.b;
  float alpha=uMode<.5?smoothstep(0.,.01,min(e.x,e.y*uSize.y/uSize.x)):smoothstep(.45,.6,field);
  if(alpha<.003){gl_FragColor=vec4(0.);return;}
  vec4 p=texture2D(uPhoto,vUv);
  vec3 col=lid(lid(p.rgb,uEyeA,uLid.x),uEyeB,uLid.y);
  // only the photo's own light changes: smoothed fur lifts its sheen (brighter parts more), ruffled fur dulls
  float lum=dot(col,vec3(1./3.)),sheen=min(1.,vLit.y),ruffle=min(1.,vLit.z);
  vec3 c=col*(1.+sheen*(.1+1.1*lum))*(1.-.14*ruffle)*(1.+vLit.x);
  // pixels at the very rim of the tail are partly sheet; darken them toward the fur colour
  if(uMode>1.5)c=mix(c*vec3(.7,.69,.68),c,smoothstep(.5,.9,field));
  gl_FragColor=vec4(clamp(c,vec3(0.),vec3(1.))*alpha,alpha);
}`;

// ---------------------------------------------------------------- image analysis
// Masks: body = automatic mask ∩ traced outline; tail = traced capsule minus bright sheet pixels.
// Everything is packed into one RGBA texture: R body edge, G body shadow, B tail edge, A tail shadow.
function analyseCat(img) {
  const W = img.width, H = img.height, MW = 1000, MH = Math.round(MW * H / W), ms = W / MW;
  const k = W / 2000;                                         // landmarks are in 2000-px units
  const auto = Seg.catMask(img, MW, MH);
  const poly = Seg.polygon(CAT.outline.map(([x, y]) => [x * k, y * k]), MW, MH, 1 / ms);
  const px = Seg.pixels(img, MW, MH), lum = i => 0.3 * px[4 * i] + 0.59 * px[4 * i + 1] + 0.11 * px[4 * i + 2];
  let body = new Uint8Array(MW * MH);
  for (let i = 0; i < body.length; i++) body[i] = auto[i] && poly[i] ? 1 : 0;
  body = Seg.fillHoles(Seg.largest(body, MW, MH), MW, MH);

  // tail nodes resampled by arc length
  const pts = CAT.tail.map(([x, y, r]) => [x * k, y * k, r * k]);
  const arc = [0]; for (let i = 1; i < pts.length; i++) arc.push(arc[i - 1] + Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]));
  const total = arc.at(-1), N = 28, nodes = [];
  for (let j = 0; j < N; j++) {
    const s = total * j / (N - 1); let i = 1; while (i < arc.length - 1 && arc[i] < s) i++;
    const f = (s - arc[i - 1]) / Math.max(1e-6, arc[i] - arc[i - 1]), a = pts[i - 1], b = pts[i];
    // smooth (cosine) interpolation of the radius keeps the outline free of kinks
    const fr = 0.5 - 0.5 * Math.cos(Math.PI * f);
    nodes.push({ x: a[0] + (b[0] - a[0]) * f, y: a[1] + (b[1] - a[1]) * f, r: a[2] + (b[2] - a[2]) * fr, s: j / (N - 1) });
  }
  for (let j = 0; j < N; j++) {
    const a = nodes[Math.max(0, j - 1)], b = nodes[Math.min(N - 1, j + 1)];
    const tx = b.x - a.x, ty = b.y - a.y, l = Math.hypot(tx, ty) || 1;
    nodes[j].nx = -ty / l; nodes[j].ny = tx / l;
  }
  // tail capsule: distance to the centre line < interpolated radius
  const tail = new Uint8Array(MW * MH);
  const x0 = Math.floor((Math.min(...pts.map(p => p[0])) - 50) / ms), x1 = Math.ceil((Math.max(...pts.map(p => p[0])) + 20) / ms);
  const y0 = Math.floor((Math.min(...pts.map(p => p[1])) - 60) / ms), y1 = Math.ceil((Math.max(...pts.map(p => p[1])) + 60) / ms);
  for (let y = Math.max(0, y0); y <= Math.min(MH - 1, y1); y++) for (let x = Math.max(0, x0); x <= Math.min(MW - 1, x1); x++) {
    const X = (x + 0.5) * ms, Y = (y + 0.5) * ms; let inside = false;
    for (let i = 1; i < nodes.length && !inside; i++) {
      const a = nodes[i - 1], b = nodes[i], vx = b.x - a.x, vy = b.y - a.y, l2 = vx * vx + vy * vy || 1;
      const t = clamp(((X - a.x) * vx + (Y - a.y) * vy) / l2), cx = a.x + vx * t, cy = a.y + vy * t;
      if (Math.hypot(X - cx, Y - cy) < a.r + (b.r - a.r) * t - 1) inside = true;
    }
    const i = y * MW + x;
    if (inside && lum(i) < 100) tail[i] = 1;
  }
  const [j0, j1] = CAT.tailJoin.map(v => v * k);
  // body ends softly under the tail base; tail fades in over the same band
  for (let y = 0; y < MH; y++) for (let x = 0; x < MW; x++) { const i = y * MW + x; if (tail[i] && x * ms > j1) body[i] = 0; }
  const full = new Uint8Array(MW * MH); for (let i = 0; i < full.length; i++) full[i] = body[i] | tail[i];

  const bodyEdge = Seg.blur(body, MW, MH, 2), bodyShadow = Seg.blur(body, MW, MH, 12);
  const tailEdge = Seg.blur(tail, MW, MH, 1), tailShadow = Seg.blur(tail, MW, MH, 7);
  const tex = new Uint8Array(4 * MW * MH);
  for (let y = 0; y < MH; y++) for (let x = 0; x < MW; x++) {
    const i = y * MW + x, ramp = smooth(j0, j1, x * ms);
    tex[4 * i] = 255 * bodyEdge[i]; tex[4 * i + 1] = 255 * bodyShadow[i];
    tex[4 * i + 2] = 255 * tailEdge[i] * ramp; tex[4 * i + 3] = 255 * tailShadow[i] * ramp;
  }
  const maxR = Math.max(...nodes.map(n => n.r));
  return { W, H, MW, MH, ms, full, body, tail, nodes, maxR, tex, j0, j1,
           bodySoft: Seg.blur(body, MW, MH, 3), hit: Seg.blur(full, MW, MH, 2) };
}

// Background with the tail painted out, so the real tail can move on top of it.
// The gingham repeats, so the hole is filled with sheet copied from the offset whose
// pattern best matches the ring of sheet around the tail.
function inpaintTail(img, A) {
  const { W, H, MW, MH, ms } = A;
  const small = Seg.pixels(img, MW, MH);
  const beyond = new Uint8Array(MW * MH);
  // the tail plus the shadow it casts just below it (a moving shadow is drawn instead)
  const shadowDrop = Math.round(44 / ms);
  for (let i = 0; i < beyond.length; i++) {
    if (!A.tail[i] || (i % MW) * ms <= A.j0 + (A.j1 - A.j0) * 0.5) continue;
    for (let dy = 0; dy <= shadowDrop; dy += 2) for (let dx = 0; dx <= shadowDrop * 0.6; dx += 3) {
      const j = i + dy * MW + dx; if (j < beyond.length && (i % MW) + dx < MW) beyond[j] = 1;
    }
  }
  const hole = Seg.dilate(beyond, MW, MH, 5);
  for (let i = 0; i < hole.length; i++) if (A.body[i] && (i % MW) * ms < A.j1) hole[i] = 0;   // never paint over the hip
  const ring = Seg.dilate(hole, MW, MH, 12), cat = Seg.dilate(A.full, MW, MH, 4);
  const ringPts = [];
  for (let i = 0; i < ring.length; i++) if (ring[i] && !hole[i] && !cat[i] && i % 2 === 0) ringPts.push(i);
  let best = [0, 40], bestErr = Infinity;
  for (let oy = -90; oy <= 90; oy++) for (let ox = -90; ox <= 90; ox++) {
    if (Math.abs(ox) + Math.abs(oy) < 12) continue;
    let err = 0;
    for (const i of ringPts) {
      const x = i % MW + ox, y = ((i / MW) | 0) + oy;
      if (x < 0 || y < 0 || x >= MW || y >= MH) { err += 300; continue; }
      const j = y * MW + x; if (cat[j]) { err += 300; continue; }
      err += Math.abs(small[4 * i] - small[4 * j]) + Math.abs(small[4 * i + 1] - small[4 * j + 1]) + Math.abs(small[4 * i + 2] - small[4 * j + 2]);
      if (err > bestErr) break;
    }
    // the hole itself must also be copied from sheet, not from the cat
    if (err < bestErr) {
      let bad = 0;
      for (let i = 0; i < hole.length; i += 3) if (hole[i]) { const x = i % MW + ox, y = ((i / MW) | 0) + oy; if (x < 0 || y < 0 || x >= MW || y >= MH || cat[y * MW + x]) bad++; }
      if (!bad) { bestErr = err; best = [ox, oy]; }
    }
  }
  const out = canvas(W, H), g = out.getContext('2d', { willReadFrequently: true });
  g.drawImage(img, 0, 0);
  const data = g.getImageData(0, 0, W, H), d = data.data, src = new Uint8ClampedArray(d);
  const soft = Seg.blur(hole, MW, MH, 2);
  const OX = Math.round(best[0] * ms), OY = Math.round(best[1] * ms);
  for (let y = 0; y < H; y++) {
    const my = Math.min(MH - 1, (y / ms) | 0);
    for (let x = 0; x < W; x++) {
      const a = soft[my * MW + Math.min(MW - 1, (x / ms) | 0)];
      if (a < 0.01) continue;
      const sx = Math.min(W - 1, Math.max(0, x + OX)), sy = Math.min(H - 1, Math.max(0, y + OY));
      const i = 4 * (y * W + x), j = 4 * (sy * W + sx), k = Math.min(1, a * 1.8);
      d[i] = src[i] + (src[j] - src[i]) * k; d[i + 1] = src[i + 1] + (src[j + 1] - src[i + 1]) * k; d[i + 2] = src[i + 2] + (src[j + 2] - src[i + 2]) * k;
    }
  }
  g.putImageData(data, 0, 0);
  return out;
}

// Direction the fur grows: head -> tail along the body, curling down the flank and legs,
// radially away from the nose on the face.
function grainAt(x, y) {
  let gx = 0.85, gy = clamp((y - CAT.spineY) / 380, -0.25, 0.9);
  const h = headWeight(x, y);
  if (h > 0) {
    let hx = x - CAT.nose[0], hy = y - CAT.nose[1]; const l = Math.hypot(hx, hy) || 1;
    gx = gx * (1 - h) + hx / l * h; gy = gy * (1 - h) + hy / l * h;
  }
  const l = Math.hypot(gx, gy) || 1; return [gx / l, gy / l];
}
function headWeight(x, y) {
  const [hx, hy, hr] = CAT.head;
  return 1 - smooth(0.78, 1.12, Math.hypot((x - hx) / hr, (y - hy) / (hr * 1.08)));
}
function earWeight(e, x, y) {
  const bx = e.tip[0] - e.base[0], by = e.tip[1] - e.base[1], bl = Math.hypot(bx, by);
  const t = ((x - e.base[0]) * bx + (y - e.base[1]) * by) / (bl * bl);
  return smooth(-0.15, 0.4, t) * (1 - smooth(0.85, 1.3, Math.hypot(x - e.c[0], y - e.c[1]) / e.r));
}
function makeGL(cv) {
  const gl = cv.getContext('webgl', { alpha: true, antialias: true, premultipliedAlpha: true, preserveDrawingBuffer: false });
  if (!gl) throw new Error('webgl');
  const sh = (t, s) => { const o = gl.createShader(t); gl.shaderSource(o, s); gl.compileShader(o); if (!gl.getShaderParameter(o, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(o)); return o; };
  const p = gl.createProgram(); gl.attachShader(p, sh(gl.VERTEX_SHADER, VS)); gl.attachShader(p, sh(gl.FRAGMENT_SHADER, FS)); gl.linkProgram(p);
  if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(p));
  gl.useProgram(p);
  const U = n => gl.getUniformLocation(p, n), A = n => gl.getAttribLocation(p, n);
  gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
  return { gl, p, U, A };
}
// Hand layers are drawn as textured quads in the same WebGL canvas (a second 2D canvas
// that changes every frame turned out to be very slow to composite in some browsers).
function makeQuadProgram(gl) {
  const vs = `attribute vec2 aQ;uniform mat3 uM;varying vec2 vT;void main(){vT=aQ;vec3 p=uM*vec3(aQ,1.);gl_Position=vec4(p.xy,0.,1.);}`;
  const fs = `precision mediump float;uniform sampler2D uTex;uniform float uAlpha;varying vec2 vT;void main(){gl_FragColor=texture2D(uTex,vT)*uAlpha;}`;
  const sh = (t, s) => { const o = gl.createShader(t); gl.shaderSource(o, s); gl.compileShader(o); if (!gl.getShaderParameter(o, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(o)); return o; };
  const p = gl.createProgram(); gl.attachShader(p, sh(gl.VERTEX_SHADER, vs)); gl.attachShader(p, sh(gl.FRAGMENT_SHADER, fs)); gl.linkProgram(p);
  const buf = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, buf); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([0, 0, 1, 0, 0, 1, 1, 1]), gl.STATIC_DRAW);
  return { p, buf, aQ: gl.getAttribLocation(p, 'aQ'), uM: gl.getUniformLocation(p, 'uM'), uTex: gl.getUniformLocation(p, 'uTex'), uAlpha: gl.getUniformLocation(p, 'uAlpha') };
}
function texture(gl, unit, src, w, h, premult) {
  const t = gl.createTexture(); gl.activeTexture(gl.TEXTURE0 + unit); gl.bindTexture(gl.TEXTURE_2D, t);
  gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, !!premult);
  if (w) gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, w, h, 0, gl.RGBA, gl.UNSIGNED_BYTE, src);
  else gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, src);
  for (const k of [gl.TEXTURE_MIN_FILTER, gl.TEXTURE_MAG_FILTER]) gl.texParameteri(gl.TEXTURE_2D, k, gl.LINEAR);
  for (const k of [gl.TEXTURE_WRAP_S, gl.TEXTURE_WRAP_T]) gl.texParameteri(gl.TEXTURE_2D, k, gl.CLAMP_TO_EDGE);
  return t;
}
class Mesh {
  constructor(G, rest, idx) {
    const gl = G.gl; this.G = G; this.n = rest.length / 2; this.count = idx.length;
    this.rest = rest; this.pos = Float32Array.from(rest); this.lit = new Float32Array(this.n * 3);
    const buf = (data, mode) => { const b = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, b); gl.bufferData(gl.ARRAY_BUFFER, data, mode); return b; };
    this.bRest = buf(rest, gl.STATIC_DRAW); this.bPos = buf(this.pos, gl.DYNAMIC_DRAW); this.bLit = buf(this.lit, gl.DYNAMIC_DRAW);
    this.bIdx = gl.createBuffer(); gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, this.bIdx); gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, idx, gl.STATIC_DRAW);
  }
  upload() {   // once per frame: re-uploading between draws makes the driver stall
    const gl = this.G.gl;
    gl.bindBuffer(gl.ARRAY_BUFFER, this.bPos); gl.bufferData(gl.ARRAY_BUFFER, this.pos, gl.DYNAMIC_DRAW);
    gl.bindBuffer(gl.ARRAY_BUFFER, this.bLit); gl.bufferData(gl.ARRAY_BUFFER, this.lit, gl.DYNAMIC_DRAW);
  }
  draw() {
    const { gl, A } = this.G;
    const bind = (b, name, size) => { gl.bindBuffer(gl.ARRAY_BUFFER, b); const l = this.loc[name] ??= A(name); gl.enableVertexAttribArray(l); gl.vertexAttribPointer(l, size, gl.FLOAT, false, 0, 0); };
    this.loc ??= {};
    bind(this.bRest, 'aRest', 2); bind(this.bPos, 'aPos', 2); bind(this.bLit, 'aLit', 3);
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, this.bIdx);
    gl.drawElements(gl.TRIANGLES, this.count, gl.UNSIGNED_SHORT, 0);
  }
}

// ---------------------------------------------------------------- main
async function main() {
  const [catImg, foreImg, upperImg] = await Promise.all([load('cat.webp'), load(HAND.fore), load(HAND.upper)]);
  await new Promise(r => setTimeout(r, 30));                 // let "loading" paint
  const A = analyseCat(catImg);
  const bg = inpaintTail(catImg, A);
  const arm = { fore: prepareHand(foreImg), upper: prepareHand(upperImg) };
  const IW = A.W, IH = A.H;

  const G = makeGL(glCanvas), gl = G.gl;
  texture(gl, 0, bg, 0, 0, true);                // body + sheet (tail painted out)
  texture(gl, 3, catImg, 0, 0, true);            // original photo, for the tail
  texture(gl, 2, A.tex, A.MW, A.MH, false);
  gl.uniform1i(G.U('uPhoto'), 0); gl.uniform1i(G.U('uMask'), 2); gl.uniform2f(G.U('uSize'), IW, IH);
  gl.uniform4f(G.U('uEyeA'), ...CAT.eyes[0]); gl.uniform4f(G.U('uEyeB'), ...CAT.eyes[1]);

  // ---- body mesh with per-vertex anatomy
  const restB = new Float32Array((COLS + 1) * (ROWS + 1) * 2), idxB = new Uint16Array(COLS * ROWS * 6);
  for (let y = 0, k = 0; y <= ROWS; y++) for (let x = 0; x <= COLS; x++) {
    const n = y * (COLS + 1) + x; restB[2 * n] = x / COLS * IW; restB[2 * n + 1] = y / ROWS * IH;
    if (x < COLS && y < ROWS) { idxB.set([n, n + 1, n + COLS + 1, n + 1, n + COLS + 2, n + COLS + 1], k); k += 6; }
  }
  const body = new Mesh(G, restB, idxB), NV = body.n;
  const sampleM = (arr, x, y) => {
    const gx = clamp(x / A.ms, 0, A.MW - 1.001), gy = clamp(y / A.ms, 0, A.MH - 1.001), ix = gx | 0, iy = gy | 0, fx = gx - ix, fy = gy - iy, i = iy * A.MW + ix;
    return (arr[i] * (1 - fx) + arr[i + 1] * fx) * (1 - fy) + (arr[i + A.MW] * (1 - fx) + arr[i + A.MW + 1] * fx) * fy;
  };
  const V = [];
  for (let i = 0; i < NV; i++) {
    const x = restB[2 * i], y = restB[2 * i + 1], w = sampleM(A.bodySoft, x, y);
    const [gx, gy] = grainAt(x, y);
    const [cx, cy, crx, cry] = CAT.chest;
    V.push({ x, y, w, gx, gy, ear0: earWeight(CAT.ears[0], x, y) * w, ear1: earWeight(CAT.ears[1], x, y) * w,
      chest: bell((x - cx) / crx, (y - cy) / cry) * w * (1 - headWeight(x, y)),
      head: headWeight(x, y) * w });
  }
  // petting marks per vertex
  const sheen = new Float32Array(NV), ruffle = new Float32Array(NV), nudgeX = new Float32Array(NV), nudgeY = new Float32Array(NV);

  // ---- tail strip
  const TN = A.nodes.length, TA = 7, restT = new Float32Array(TN * TA * 2), idxT = new Uint16Array((TN - 1) * (TA - 1) * 6);
  const halfAt = n => n.r * 1.3 + 12;                     // strip hugs the tail so bends never fold
  for (let i = 0, k = 0; i < TN; i++) {
    const n = A.nodes[i];
    for (let j = 0; j < TA; j++) {
      const o = (j / (TA - 1) * 2 - 1) * halfAt(n), v = i * TA + j;
      restT[2 * v] = n.x + n.nx * o; restT[2 * v + 1] = n.y + n.ny * o;
      if (i < TN - 1 && j < TA - 1) { idxT.set([v, v + 1, v + TA, v + 1, v + TA + 1, v + TA], k); k += 6; }
    }
  }
  const tail = new Mesh(G, restT, idxT);

  // ---- view (cat photo px <-> CSS px), rotates for portrait screens
  const view = { s: 1, a: 1, b: 0, c: 0, d: 1, tx: 0, ty: 0, W: 1, H: 1, dpr: 1 };
  function layout() {
    const W = innerWidth, H = innerHeight, dpr = Math.min(2, devicePixelRatio || 1);
    const portrait = W / H < 0.85;
    const [fx0, fy0, fx1, fy1] = CAT.frame, fw = fx1 - fx0, fh = fy1 - fy0, cx = (fx0 + fx1) / 2, cy = (fy0 + fy1) / 2;
    const rw = portrait ? fh : fw, rh = portrait ? fw : fh;
    // fill the screen with the photo when the cat still fits, otherwise fit the cat
    const iw = portrait ? IH : IW, ih = portrait ? IW : IH;
    // embedded in the support page the card has the photo's own shape, so the photo simply covers it
    const s = EMBED ? Math.max(W / iw, H / ih) : Math.min(W * 0.98 / rw, H * 0.9 / rh, Math.max(W / iw, H / ih));
    // rotation: portrait = 90° clockwise (head at the top)
    const a = portrait ? 0 : s, b = portrait ? -s : 0, c = portrait ? s : 0, d = portrait ? 0 : s;
    let tx = W / 2 - (a * cx + b * cy), ty = H / 2 + H * 0.02 - (c * cx + d * cy);
    // slide so the photo covers the screen where it can
    const corners = [[0, 0], [IW, 0], [0, IH], [IW, IH]].map(([x, y]) => [a * x + b * y + tx, c * x + d * y + ty]);
    const minX = Math.min(...corners.map(p => p[0])), maxX = Math.max(...corners.map(p => p[0]));
    const minY = Math.min(...corners.map(p => p[1])), maxY = Math.max(...corners.map(p => p[1]));
    if (maxX - minX >= W) { if (minX > 0) tx -= minX; else if (maxX < W) tx += W - maxX; }
    if (maxY - minY >= H) { if (minY > 0) ty -= minY; else if (maxY < H) ty += H - maxY; }
    Object.assign(view, { s, a, b, c, d, tx, ty, W, H, dpr, portrait });
    glCanvas.width = Math.round(W * dpr); glCanvas.height = Math.round(H * dpr);
    gl.viewport(0, 0, glCanvas.width, glCanvas.height);
    const m = [2 * a / W, -2 * c / H, 0, 2 * b / W, -2 * d / H, 0, 2 * tx / W - 1, 1 - 2 * ty / H, 1];
    gl.uniformMatrix3fv(G.U('uView'), false, new Float32Array(m));
  }
  const toScreen = (x, y) => [view.a * x + view.b * y + view.tx, view.c * x + view.d * y + view.ty];
  const toCat = (X, Y) => { const det = view.a * view.d - view.b * view.c, x = X - view.tx, y = Y - view.ty; return [(view.d * x - view.b * y) / det, (-view.c * x + view.a * y) / det]; };
  addEventListener('resize', layout); layout();

  // ---------------------------------------------------------------- state
  const S = { time: 0, breath: 0, happy: 0, annoy: 0, petted: 0, toastShown: false, prev: null, grab: null,
    scrub: 0, flips: 0, lastUx: null, lastUy: null };   // back-scratch: recent rubbing distance, recent turn-arounds
  const input = { x: innerWidth / 2, y: innerHeight * 1.4, inside: false, down: false, keyboard: false, keyT: 0 };
  const H = { x: innerWidth / 2, y: innerHeight * 4, press: 0, vx: 0 };
  const eye = { lid: 0, blinkT: 0, dur: 0.18, nextBlink: 2 };
  const T = { phase: 0, phase2: 0, amp: 0.07, omega: 1.0, curl: 0, swish: 0 };
  const ears = { a0: 0, a1: 0, next: 1.5, flick: [0, 0] };

  // ---------------------------------------------------------------- input
  let hintHidden = false;
  const hideHint = () => { if (!hintHidden) { hintHidden = true; setTimeout(() => hint.style.opacity = '0', 2500); } };
  const setPointer = e => { input.x = e.clientX; input.y = e.clientY; input.keyboard = false; };
  stage.addEventListener('pointermove', e => { setPointer(e); input.inside = true; });
  stage.addEventListener('pointerenter', e => { setPointer(e); input.inside = true; });
  stage.addEventListener('pointerdown', e => {
    if (e.button !== 0) return; setPointer(e); input.inside = true; input.down = true; hideHint();
    try { stage.setPointerCapture(e.pointerId); } catch {}
    stage.focus({ preventScroll: true }); e.preventDefault();
  });
  const release = e => { input.down = false; if (e && e.pointerType !== 'mouse') input.inside = false; };
  stage.addEventListener('pointerup', release);
  stage.addEventListener('pointercancel', e => { release(e); input.inside = false; });
  stage.addEventListener('pointerleave', e => { if (e.pointerType === 'mouse' && !input.down) input.inside = false; });
  addEventListener('blur', () => { input.inside = false; input.down = false; });
  stage.addEventListener('keydown', e => {
    if (!['Enter', ' '].includes(e.key) || e.repeat) return; e.preventDefault();
    input.keyboard = true; input.keyT = 0; input.inside = true; input.down = true; hideHint();
  });
  stage.addEventListener('keyup', e => { if (['Enter', ' '].includes(e.key)) { input.keyboard = false; input.down = false; input.inside = false; } });

  // ---------------------------------------------------------------- hand geometry
  // The arm stays straight, as in the photo, and swings from below the screen toward the hand, like
  // someone sitting in front of the cat (owner's choice: no bending at the elbow).
  function armPose() {
    const k = HAND.catScale * view.s * (1.04 - 0.04 * H.press);
    const P = [H.x, H.y], L = HAND.length * k;
    const sx = view.portrait ? view.W * 0.85 : view.W * 0.7;
    const T = [P[0] + (sx - P[0]) * 0.6, view.H + L * 0.9];          // the arm points from the hand toward here
    const want = Math.atan2(T[1] - P[1], T[0] - P[0]);
    const rot = want - Math.atan2(HAND.shoulder[1] - HAND.palm[1], HAND.shoulder[0] - HAND.palm[0]);
    const c = Math.cos(rot), s = Math.sin(rot);
    // the photo's own pose, turned as one piece about the palm
    const place = q => { const x = (q[0] - HAND.palm[0]) * k, y = (q[1] - HAND.palm[1]) * k; return [P[0] + c * x - s * y, P[1] + s * x + c * y]; };
    return { k, P, E: place(HAND.elbow), S: place(HAND.shoulder) };
  }

  // ---------------------------------------------------------------- petting
  const vertexRange = (x, y, r) => [
    clamp(Math.floor((x - r) / IW * COLS), 0, COLS), clamp(Math.ceil((x + r) / IW * COLS), 0, COLS),
    clamp(Math.floor((y - r) / IH * ROWS), 0, ROWS), clamp(Math.ceil((y + r) / IH * ROWS), 0, ROWS)];
  // the back, from behind the neck to the root of the tail, above the belly
  const onBack = (x, y) => x > CAT.neck[0] && x < CAT.tailJoin[1] + 80 && y < CAT.bellyY - 30 && headWeight(x, y) < 0.2;
  // one short piece of a stroke, in cat px
  function stroke(x0, y0, x1, y1) {
    const vx = x1 - x0, vy = y1 - y0, len = Math.hypot(vx, vy); if (len < 0.5) return;
    const ux = vx / len, uy = vy / len, R = STROKE.R, str = Math.min(1, len / 20);
    const [c0, c1, r0, r1] = vertexRange(x1, y1, R);
    for (let r = r0; r <= r1; r++) for (let c = c0; c <= c1; c++) {
      const i = r * (COLS + 1) + c, v = V[i]; if (v.w < 0.05) continue;
      const d = Math.hypot(v.x - x1, v.y - y1); if (d >= R) continue;
      const w = (1 - d / R) ** 2 * str * v.w, along = ux * v.gx + uy * v.gy;
      nudgeX[i] = clamp(nudgeX[i] + ux * w * 3, -STROKE.nudge, STROKE.nudge);
      nudgeY[i] = clamp(nudgeY[i] + uy * w * 3, -STROKE.nudge, STROKE.nudge);
      if (along < -0.3) ruffle[i] = Math.min(1, ruffle[i] + w * 0.7 * -along);
      else sheen[i] = Math.min(1, sheen[i] + w * 0.45);
    }
    // scratching: rubbing back and forth along the back (behind the neck to the root of the tail)
    const back = onBack(x1, y1);
    if (back) {
      S.scrub += len;
      if (len > 3) {
        if (S.lastUx !== null && ux * S.lastUx + uy * S.lastUy < -0.5) S.flips += 1;
        S.lastUx = ux; S.lastUy = uy;
      }
    }
    // mood: with the fur is lovely, the head best of all; against it or on the belly is not.
    // A good back scratch goes both ways, and this cat loves it anyway.
    const [gx, gy] = grainAt(x1, y1), along = ux * gx + uy * gy, head = headWeight(x1, y1);
    const belly = smooth(CAT.bellyY - 40, CAT.bellyY + 60, y1) * (1 - head);
    const scratch = back && S.flips > 1;
    if ((along > -0.3 && belly < 0.5) || scratch) S.happy = Math.min(1, S.happy + len * 0.00027 * (1 + 0.5 * head + (scratch ? 1 : 0)));
    else S.annoy = Math.min(1, S.annoy + len * 0.0005 * Math.max(belly, -along));
    S.petted += len;
    if (!S.toastShown && S.petted > 9000) {
      S.toastShown = true;
      // embedded, the treats are right there on the page around the card
      toast.innerHTML = EMBED ? 'ทีชัลลาชอบมากเลย 🐾' : 'ทีชัลลาชอบมากเลย 🐾 <a href="../">เลี้ยงขนมแมว</a>';
      toast.classList.add('show'); setTimeout(() => toast.classList.remove('show'), 8000);
    }
  }
  // grip: while pressing, the coat under the palm travels with the hand; past GRAB.max it slips
  function grabMove(x, y) {
    const g = S.grab; if (!g || !g.on) return;
    let ox = x - g.ax, oy = y - g.ay; const l = Math.hypot(ox, oy);
    if (l > GRAB.max) { const k = GRAB.max / l; g.ax = x - ox * k; g.ay = y - oy * k; ox *= k; oy *= k; }
    g.ox = ox; g.oy = oy;
  }
  function springGrab(dt) {
    const g = S.grab; if (!g || g.on) return;
    const n = Math.max(1, Math.ceil(dt * 240)), h = dt / n;
    for (let i = 0; i < n; i++) { g.vx += (-g.ox * 140 - g.vx * 9) * h; g.vy += (-g.oy * 140 - g.vy * 9) * h; g.ox += g.vx * h; g.oy += g.vy * h; }
    if (Math.hypot(g.ox, g.oy) < 0.1 && Math.hypot(g.vx, g.vy) < 1 && H.press < 0.01) S.grab = null;
  }


  // ---------------------------------------------------------------- simulation
  function step(dt) {
    S.time += dt;
    // --- where the hand is
    if (input.keyboard) {
      input.keyT += dt;
      const t = input.keyT * 1.2, [sx, sy] = toScreen(760 + 520 * (0.5 - 0.5 * Math.cos(t)), 420 + 30 * Math.sin(t));
      input.x = sx; input.y = sy;
    }
    const away = !input.inside;
    const tx = input.x, ty = away ? view.H + HAND.length * HAND.catScale * view.s * 1.2 : input.y;
    const px = H.x;
    if (away) { H.x = follow(H.x, tx, dt, 0.16); H.y = follow(H.y, ty, dt, 0.16); }
    else if (H.y > view.H + 10) { H.x = follow(H.x, tx, dt, 0.06); H.y = follow(H.y, ty, dt, 0.06); }
    else { H.x = tx; H.y = ty; }
    H.vx = follow(H.vx, (H.x - px) / dt, dt, 0.06);
    // pressing eases in quickly and lets go a little slower
    const pressing = input.down && !away;
    H.press = follow(H.press, pressing ? 1 : 0, dt, pressing ? 0.06 : 0.12);

    // --- petting: the palm, in cat px
    const [cx, cy] = toCat(H.x, H.y), onCat = !away && sampleM(A.hit, cx, cy) > 0.3;
    if (pressing && onCat) {
      if (S.prev) {
        const [x0, y0] = S.prev, n = Math.min(80, Math.ceil(Math.hypot(cx - x0, cy - y0) / 15));
        for (let s = 1; s <= n; s++) stroke(x0 + (cx - x0) * (s - 1) / n, y0 + (cy - y0) * (s - 1) / n, x0 + (cx - x0) * s / n, y0 + (cy - y0) * s / n);
      }
      S.prev = [cx, cy];
      if (!S.grab || !S.grab.on) S.grab = { ax: cx, ay: cy, ox: 0, oy: 0, vx: 0, vy: 0, on: true };
      hideHint();
    } else S.prev = null;
    if (S.grab && S.grab.on) { if (pressing) grabMove(cx, cy); else S.grab.on = false; }
    springGrab(dt);
    // marks fade
    const ks = Math.exp(-dt / FADE.sheen), kr = Math.exp(-dt / FADE.ruffle), kn = Math.exp(-dt / FADE.nudge);
    for (let i = 0; i < NV; i++) { sheen[i] *= ks; ruffle[i] *= kr; nudgeX[i] *= kn; nudgeY[i] *= kn; }

    // --- mood
    // the tail itself (not its root, which belongs to the back) does not like being held
    let tailTouch = false;
    if (!away) for (let j = Math.ceil(tailNow.length * 0.25); j < tailNow.length; j++) {
      const n = tailNow[j]; if (Math.hypot(cx - n.x, cy - n.y) < n.r + 24) { tailTouch = true; break; }
    }
    if (tailTouch && pressing) { S.annoy = Math.min(1, S.annoy + dt * 0.5); T.swish = Math.max(T.swish, 1); }
    // a hard back scratch: pressing, quick rubbing to and fro on the back -> hearts at the hand
    S.scrub *= Math.exp(-dt / 0.4); S.flips *= Math.exp(-dt / 1.2);
    if (!pressing) { S.lastUx = S.lastUy = null; }
    const scratching = pressing && onCat && S.scrub > 220 && S.flips > 1.5;
    if (scratching) {
      S.annoy *= Math.exp(-dt / 0.8);
      if (Math.random() < dt * 7) heart(H.x, H.y);
    }
    S.happy *= Math.exp(-dt / 25); S.annoy *= Math.exp(-dt / 4);
    const content = smooth(0.1, 0.5, S.happy) * (1 - smooth(0.2, 0.7, S.annoy));
    S.breath += dt * TAU * 0.22 * (1 + 0.15 * S.happy);
    if (content > 0.5 && Math.random() < dt * 1.2 * content) heart();

    // --- eyes: open, with an ordinary quick blink now and then (sometimes a double blink)
    eye.nextBlink -= dt;
    if (eye.nextBlink <= 0 && eye.blinkT <= 0) {
      eye.blinkT = eye.dur = 0.16 + Math.random() * 0.06;
      eye.nextBlink = Math.random() < 0.18 ? 0.32 : 2.5 + Math.random() * 4.5;
    }
    if (eye.blinkT > 0) { eye.blinkT -= dt; eye.lid = Math.sin(Math.PI * clamp(1 - eye.blinkT / eye.dur)); }
    else eye.lid = 0;

    // --- ears: flick now and then, twitch when the palm brushes them, flatten when annoyed
    ears.next -= dt;
    if (ears.next <= 0) { ears.flick[Math.random() < 0.5 ? 0 : 1] = 1; ears.next = 1.5 + Math.random() * 4; }
    for (let i = 0; i < 2; i++) {
      const e = CAT.ears[i];
      if (pressing && Math.hypot(cx - e.c[0], cy - e.c[1]) < e.r * 1.4 && Math.random() < dt * 3) ears.flick[i] = 1;
      ears.flick[i] = Math.max(0, ears.flick[i] - dt * 4.5);
      const target = e.dir * (Math.sin(ears.flick[i] * Math.PI) * 0.22 + 0.32 * smooth(0.35, 0.9, S.annoy) - 0.06 * content);
      ears['a' + i] = follow(ears['a' + i], target, dt, 0.05);
    }

    // --- tail: lazy sway, happy curl, swish when annoyed or touched
    T.swish = Math.max(0, T.swish - dt * 0.6);
    const agitation = Math.max(smooth(0.25, 0.9, S.annoy), T.swish);
    T.amp = follow(T.amp, 0.07 + 0.08 * content + 0.26 * agitation, dt, 0.7);
    T.omega = follow(T.omega, 1.0 + 2.6 * agitation - 0.25 * content, dt, 0.7);
    T.curl = follow(T.curl, -0.14 * content, dt, 1.5);
    T.phase += T.omega * dt; T.phase2 += T.omega * 0.37 * dt;
    return content;
  }

  // ---------------------------------------------------------------- deform body
  function deformBody() {
    const pos = body.pos, lit = body.lit;
    const e0 = CAT.ears[0], e1 = CAT.ears[1], c0 = Math.cos(ears.a0) - 1, s0 = Math.sin(ears.a0), c1 = Math.cos(ears.a1) - 1, s1 = Math.sin(ears.a1);
    const [chx, chy] = CAT.chest, b = Math.sin(S.breath);
    const g = S.grab, press = H.press;
    const gx = g ? g.ax + g.ox : 0, gy = g ? g.ay + g.oy : 0, R = GRAB.R, R2 = R * R;
    // The head is solid: the face never stretches. A grip near the head moves the whole head a
    // little, as one piece, instead of dragging the eyes and nose apart.
    let headX = 0, headY = 0;
    if (g) {
      const hx = CAT.head[0] - g.ax, hy = CAT.head[1] - g.ay, near = Math.max(0, 1 - Math.hypot(hx, hy) / (R + CAT.head[2]));
      headX = g.ox * 0.15 * near; headY = g.oy * 0.15 * near;
    }
    for (let i = 0; i < NV; i++) {
      const v = V[i], X = v.x, Y = v.y;
      if (v.w < 0.003) { pos[2 * i] = X; pos[2 * i + 1] = Y; lit[3 * i] = lit[3 * i + 1] = lit[3 * i + 2] = 0; continue; }
      const soft = 1 - v.head;
      let dx = nudgeX[i] * (1 - 0.85 * v.head) + headX * v.head, dy = nudgeY[i] * (1 - 0.85 * v.head) + headY * v.head, shade = 0;
      // ears rotate around their base
      if (v.ear0 > 0.001) { const rx = X - e0.base[0], ry = Y - e0.base[1], w = v.ear0; dx += w * (rx * c0 - ry * s0); dy += w * (rx * s0 + ry * c0); }
      if (v.ear1 > 0.001) { const rx = X - e1.base[0], ry = Y - e1.base[1], w = v.ear1; dx += w * (rx * c1 - ry * s1); dy += w * (rx * s1 + ry * c1); }
      // breathing: the ribcage swells, mostly up and down
      if (v.chest > 0.001) { dx += (X - chx) * v.chest * 0.003 * b; dy += (Y - chy) * v.chest * 0.012 * b; }
      // the grip: coat near the anchor rides along with the hand
      if (g) {
        const ax = X - g.ax, ay = Y - g.ay, r2 = (ax * ax + ay * ay) / R2;
        if (r2 < 1) { const f = (1 - r2) * (1 - r2) * v.w; dx += g.ox * f * soft; dy += g.oy * f * soft; shade -= 0.2 * press * f; }
        if (press > 0.005) {
          // a press spreads the coat a little under the palm, lit on its far wall, shaded at the rim
          const qx = X - gx, qy = Y - gy, rr = Math.sqrt(qx * qx + qy * qy) / R;
          if (rr < 1.3) {
            const nx = rr > 1e-4 ? qx / (rr * R) : 0, ny = rr > 1e-4 ? qy / (rr * R) : 0;
            const push = rr < 1 ? press * GRAB.dip * Math.sin(Math.PI * rr) * rr : 0;
            dx += nx * push * v.w * soft; dy += ny * push * v.w * soft;
            const wall = Math.exp(-(((rr - 0.62) / 0.22) ** 2)), rim = Math.exp(-(((rr - 1.02) / 0.1) ** 2));
            shade += v.w * press * (0.16 * wall - 0.08 * rim) * (nx * 0.6 + ny * 0.7);
          }
        }
      }
      pos[2 * i] = X + dx; pos[2 * i + 1] = Y + dy;
      lit[3 * i] = shade; lit[3 * i + 1] = sheen[i]; lit[3 * i + 2] = ruffle[i];
    }
  }
  // displacement of the body mesh at a rest point (so the tail rides along with the hips)
  function bodyDisp(x, y) {
    const gx = clamp(x / IW * COLS, 0, COLS - 0.001), gy = clamp(y / IH * ROWS, 0, ROWS - 0.001), ix = gx | 0, iy = gy | 0, fx = gx - ix, fy = gy - iy;
    const n = iy * (COLS + 1) + ix, P = body.pos, Rr = body.rest;
    const d = k => { const a = P[2 * n + k] - Rr[2 * n + k], b = P[2 * (n + 1) + k] - Rr[2 * (n + 1) + k], c = P[2 * (n + COLS + 1) + k] - Rr[2 * (n + COLS + 1) + k], e = P[2 * (n + COLS + 2) + k] - Rr[2 * (n + COLS + 2) + k]; return (a * (1 - fx) + b * fx) * (1 - fy) + (c * (1 - fx) + e * fx) * fy; };
    return [d(0), d(1)];
  }
  let tailNow = A.nodes.map(n => ({ x: n.x, y: n.y, r: n.r }));
  function deformTail() {
    const nodes = A.nodes, pos = tail.pos, [bx, by] = bodyDisp(nodes[0].x, nodes[0].y);
    let px = nodes[0].x + bx, py = nodes[0].y + by;
    const out = [];
    for (let i = 0; i < nodes.length; i++) {
      const n = nodes[i], s = n.s;
      // a travelling wave (base leads, tip follows) plus a slower second wave, so it never looks looped
      const wave = Math.sin(T.phase - 2.1 * s) + 0.35 * Math.sin(T.phase2 - 1.4 * s + 1.3);
      const ang = smooth(0.03, 0.4, s) * (T.amp * wave * Math.pow(s, 0.85) * 1.35 + T.curl * s * s);
      const c = Math.cos(ang), si = Math.sin(ang);
      if (i > 0) { const sx = n.x - nodes[i - 1].x, sy = n.y - nodes[i - 1].y; px += c * sx - si * sy; py += si * sx + c * sy; }
      const nx = c * n.nx - si * n.ny, ny = si * n.nx + c * n.ny;
      for (let j = 0; j < TA; j++) {
        const o = (j / (TA - 1) * 2 - 1) * halfAt(n), v = i * TA + j;
        pos[2 * v] = px + nx * o; pos[2 * v + 1] = py + ny * o;
      }
      out.push({ x: px, y: py, r: n.r });
    }
    tailNow = out;
  }

  // ---------------------------------------------------------------- hearts
  // a heart floats up from above the head, or from screen point (sx, sy) when given (the scratching hand)
  function heart(sx, sy) {
    const [hx, hy] = sx !== undefined
      ? [sx + (Math.random() - 0.5) * 90, sy - 30 - Math.random() * 50]
      : toScreen(CAT.head[0] + (Math.random() - 0.5) * 160, CAT.head[1] - CAT.head[2]);
    const el = document.createElement('span'); el.className = (sx !== undefined ? 'heart big' : 'heart') + (Math.random() < 0.5 ? ' pink' : ''); el.textContent = '♥';
    el.style.left = hx + 'px'; el.style.top = hy + 'px'; document.body.appendChild(el);
    requestAnimationFrame(() => { el.style.transform = `translate(${(Math.random() - 0.5) * 40}px,-70px)`; el.style.opacity = '0'; });
    setTimeout(() => el.remove(), 2400);
  }


  // ---------------------------------------------------------------- draw
  const Q = makeQuadProgram(gl);
  const tex = piece => ({ sprite: texture(gl, 4, piece.sprite, 0, 0, true), shadow: texture(gl, 4, piece.shadow, 0, 0, true) });
  const armTex = { fore: tex(arm.fore), upper: tex(arm.upper) };
  gl.useProgram(G.p);
  const angle = (p, q) => Math.atan2(q[1] - p[1], q[0] - p[0]);
  function drawHand() {
    if (H.y > view.H + HAND.length * HAND.catScale * view.s) return;
    const pose = armPose(), k = pose.k;
    gl.useProgram(Q.p);
    gl.bindBuffer(gl.ARRAY_BUFFER, Q.buf); gl.enableVertexAttribArray(Q.aQ); gl.vertexAttribPointer(Q.aQ, 2, gl.FLOAT, false, 0, 0);
    // one bone: the image point `pin` sits at screen point `at`, image direction pin->toward turns to `rot`
    const bone = (pin, toward, at, aimed) => {
      const rot = angle(at, aimed) - angle(pin, toward);
      return { pin, at, cos: Math.cos(rot), sin: Math.sin(rot) };
    };
    const fore = bone(HAND.palm, HAND.elbow, pose.P, pose.E);
    const upper = bone(HAND.elbow, HAND.shoulder, pose.E, pose.S);
    // quad (u,v) -> arm px -> screen px -> clip
    const layer = (f, t, x0, y0, w, h, dx, dy, alpha) => {
      gl.activeTexture(gl.TEXTURE4); gl.bindTexture(gl.TEXTURE_2D, t);
      const a = f.cos * k, b = -f.sin * k, c = f.sin * k, d = f.cos * k;
      const ex = f.at[0] + dx - (a * f.pin[0] + b * f.pin[1]), ey = f.at[1] + dy - (c * f.pin[0] + d * f.pin[1]);
      const su = [a * w, c * w], sv = [b * h, d * h], s0 = [a * x0 + b * y0 + ex, c * x0 + d * y0 + ey];
      const W = view.W, Hh = view.H;
      gl.uniformMatrix3fv(Q.uM, false, new Float32Array([2 * su[0] / W, -2 * su[1] / Hh, 0, 2 * sv[0] / W, -2 * sv[1] / Hh, 0, 2 * s0[0] / W - 1, 1 - 2 * s0[1] / Hh, 1]));
      gl.uniform1i(Q.uTex, 4); gl.uniform1f(Q.uAlpha, alpha);
      gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
    };
    // a hovering hand's shadow falls further away; pressed down, it tucks in under the hand
    const p = clamp(H.press), unit = 60 * k, sx = unit * (0.8 - 0.63 * p), sy = unit * (1 - 0.77 * p), sa = 0.24 + 0.14 * p;
    const shadow = (f, piece, t) => layer(f, t.shadow, -piece.pad, -piece.pad, piece.w + 2 * piece.pad, piece.h + 2 * piece.pad, sx, sy, sa);
    shadow(upper, arm.upper, armTex.upper); shadow(fore, arm.fore, armTex.fore);
    layer(upper, armTex.upper.sprite, 0, 0, arm.upper.w, arm.upper.h, 0, 0, 1);
    layer(fore, armTex.fore.sprite, 0, 0, arm.fore.w, arm.fore.h, 0, 0, 1);
    gl.disableVertexAttribArray(Q.aQ);
    gl.useProgram(G.p);
  }
  function render() {
    gl.clearColor(0, 0, 0, 0); gl.clear(gl.COLOR_BUFFER_BIT);
    body.upload(); tail.upload();
    // photo (with the tail painted out) first, then the real tail on top
    gl.uniform2f(G.U('uLid'), eye.lid, eye.lid);
    gl.uniform1i(G.U('uPhoto'), 0); gl.uniform1f(G.U('uMode'), 0); body.draw();
    gl.uniform2f(G.U('uLid'), 0, 0);
    // the tail's soft shadow on the sheet follows it (down and a little left, like in the photo)
    const so = 16 * view.s;
    gl.uniform2f(G.U('uOffset'), -2 * so * 0.25 / view.W, -2 * so / view.H);
    gl.uniform1f(G.U('uMode'), 3); tail.draw();
    gl.uniform2f(G.U('uOffset'), 0, 0);
    gl.uniform1i(G.U('uPhoto'), 3); gl.uniform1f(G.U('uMode'), 2); tail.draw();
    drawHand();
  }

  let last = 0;
  function frame(t) {
    const dt = clamp(last ? (t - last) / 1000 : 1 / 60, 0.0001, 0.05); last = t;
    step(dt); deformBody(); deformTail(); render();
    requestAnimationFrame(frame);
  }
  document.addEventListener('visibilitychange', () => { if (document.hidden) { input.inside = false; input.down = false; } last = 0; });
  const loading = document.getElementById('loading'); loading.style.opacity = '0'; setTimeout(() => loading.remove(), 600);
  requestAnimationFrame(frame);
}

main().catch(err => {
  console.error(err);
  const l = document.getElementById('loading');
  l.textContent = err.message === 'webgl' ? 'เบราว์เซอร์นี้ไม่รองรับ WebGL' : 'โหลดไม่สำเร็จ ลองรีเฟรชหน้าอีกครั้ง';
});
})();
