// Duari：届いたページ（2026-12-26 ユーザー決定「折ったページ」）。下の半分を上に折り返した紙を、ふちからめくって下へひらくところを three.js で描く。
// p＝ひらき具合（0で閉じ、1で平ら）。平らになったときは、画面の紙とぴったり同じ位置・大きさ・色になる
import * as T from '../vendor/three-170.min.js';

const cl = (x, a = 0, b = 1) => Math.max(a, Math.min(b, x));
const sm = x => ((x = cl(x)), x * x * (3 - 2 * x));
const NX = 14, // 横と、折り目から先への分け方
  NS = 90,
  WD = 0.95, // めくれの丸みの大きさ
  PAD = { t: 10, b: 34 }; // 手前に来た紙は少し大きく見えるので、紙のまわりも描く

// 左上からの光。平らなときは絵の色をそのまま出す
const VERT = `attribute float sh;varying vec2 u;varying float s;varying vec3 n;
void main(){u=uv;s=sh;n=normal;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}`;
const FRAG = `uniform sampler2D m;uniform float bk;uniform vec2 sz;varying vec2 u;varying float s;varying vec3 n;
void main(){
  vec2 q=u*sz;q=vec2(min(q.x,sz.x-q.x),(bk>.5||q.y>sz.y*.5)?sz.y-q.y:q.y);
  if(q.x<4.&&q.y<4.&&distance(q,vec2(4.))>4.)discard;
  vec3 N=normalize(n)*(bk>.5?-1.:1.),l=normalize(vec3(-.3,.62,1.));
  float d=dot(N,l)/l.z,k=max(d>1.?1.+(d-1.)*.12:1.+(d-1.)*.62,.42);
  vec3 g=mix(vec3(.86,.66,.48),vec3(1.),clamp((k-.4)/.6,0.,1.));
  gl_FragColor=vec4(texture2D(m,u).rgb*k*mix(vec3(1.),g,.8)*(1.-s*vec3(.52,.66,.78)),1.);
}`;

let R = null; // 1つ作って、次のページでも使いまわす
const renderer = () => {
  if (R) return R;
  const r = new T.WebGLRenderer({ antialias: true, alpha: true });
  r.outputColorSpace = T.LinearSRGBColorSpace; // 絵の色をそのまま出す
  r.domElement.className = 'gl';
  r.domElement.addEventListener('webglcontextlost', () => (R = null));
  return (R = r);
};
export const free = () => {
  const r = R;
  R = null;
  r?.dispose();
  r?.forceContextLoss();
};

// W,H＝画面、rect＝画面の中の紙、fold＝紙の上から折り目まで。front＝中の紙、back＝折り返した紙の表、next＝下にある次のページ
export function makeFold({ W: vw, H: vh, rect, fold, front, back, next }) {
  const r = renderer(),
    px = Math.min(24, rect.left), // 画面からはみ出すと、画面が横にずれてしまう
    cw = rect.width + px * 2,
    ch = rect.height + PAD.t + PAD.b;
  r.setPixelRatio(Math.min(3, devicePixelRatio || 1));
  r.setSize(cw, ch);
  Object.assign(r.domElement.style, { left: -px + 'px', top: -PAD.t + 'px' });
  const sc = new T.Scene(),
    dist = vh / 2 / Math.tan(Math.PI / 12),
    cam = new T.PerspectiveCamera(30, vw / vh, 50, dist * 2);
  cam.position.z = dist;
  cam.setViewOffset(vw, vh, rect.left - px, rect.top - PAD.t, cw, ch);
  const X0 = rect.left - vw / 2,
    Y0 = vh / 2 - rect.top,
    W = rect.width,
    H = rect.height,
    L = H - fold,
    HY = Y0 - fold, // 折り目の高さ
    vf = 1 - fold / H,
    trash = [];
  const tex = c => {
    const t = new T.CanvasTexture(c);
    t.colorSpace = T.NoColorSpace;
    t.anisotropy = 8;
    trash.push(t);
    return t;
  };
  const add = (geo, map, side) => {
    const bk = side === T.BackSide,
      mat = new T.ShaderMaterial({
        side,
        vertexShader: VERT,
        fragmentShader: FRAG,
        uniforms: { m: { value: map }, bk: { value: +bk }, sz: { value: new T.Vector2(W, bk ? L : H) } }
      }),
      o = new T.Mesh(geo, mat);
    o.frustumCulled = false;
    sc.add(o);
    trash.push(geo, mat);
  };
  // 動かない紙（折り目から上と、下にある次のページ）
  const plane = (y0, y1, z, map, v0, v1, ny) => {
    const g = new T.PlaneGeometry(W, y0 - y1, NX, ny),
      uv = g.attributes.uv;
    for (let i = 0; i < uv.count; i++) uv.setY(i, v0 + (v1 - v0) * uv.getY(i));
    g.translate(X0 + W / 2, (y0 + y1) / 2, z);
    g.setAttribute('sh', new T.BufferAttribute(new Float32Array(uv.count), 1));
    add(g, map, T.FrontSide);
    return g;
  };
  const fT = tex(front),
    top = plane(Y0, HY, 0, fT, vf, 1, 64),
    low = plane(HY, Y0 - H, -0.6, tex(next), 0, vf, 44);
  // めくれる紙。表と裏は、同じ形に別の絵を貼る
  const g = new T.PlaneGeometry(1, 1, NX, NS),
    P = g.attributes.position,
    SH = new T.BufferAttribute(new Float32Array(P.count), 1),
    U2 = new Float32Array(P.count * 2);
  for (let k = 0; k < P.count; k++) {
    const x = (k % (NX + 1)) / NX,
      s = Math.floor(k / (NX + 1)) / NS;
    g.attributes.uv.setXY(k, x, vf * (1 - s));
    U2.set([x, s], k * 2);
  }
  g.setAttribute('sh', SH);
  const gb = g.clone();
  gb.setAttribute('position', P);
  gb.setAttribute('normal', g.attributes.normal);
  gb.setAttribute('sh', SH);
  gb.setAttribute('uv', new T.BufferAttribute(U2, 2));
  add(g, fT, T.FrontSide);
  add(gb, tex(back), T.BackSide);

  const cy = new Float32Array(P.count),
    cz = new Float32Array(P.count),
    ds = L / NS;
  // 1列ずつ、折り目から先へ向きをつないでいく。右のはしを少し先に動かして、ねじれをつける
  const column = (p, x, i = -1) => {
    const lead = 0.1 * (x - 0.5) * Math.sin(Math.PI * cl(p)),
      c = 1 - (1 + WD) * (p + lead);
    let y = 0,
      z = 0.8;
    for (let j = 0; j <= NS; j++) {
      if (i >= 0) {
        cy[j * (NX + 1) + i] = y;
        cz[j * (NX + 1) + i] = z;
      }
      const a = Math.PI * sm(((j + 0.5) / NS - c) / WD);
      y += Math.cos(a) * ds;
      z += Math.sin(a) * ds;
    }
    return y;
  };
  const tip = p => column(p, 0.5);
  // 上にある紙が落とす影。高いほど広く、うすくぼける
  const shade = (y, z, i) => {
    let s = 0;
    for (let j = 1; j < NS; j += 2) {
      const k = j * (NX + 1) + i,
        dz = cz[k] - z;
      if (dz < 1.5) continue;
      const sg = 2.5 + dz * 0.42,
        q = (y - cy[k] + dz * 0.4) / sg;
      if (q > 3 || q < -3) continue;
      s += (Math.exp(-q * q * 0.5) * Math.abs(cy[k + NX + 1] - cy[k - NX - 1]) * sm((dz - 1.5) / 14)) / (sg * 2.507);
    }
    return Math.min(1, s) * 0.8;
  };
  const still = (geo, edge) => {
    const p = geo.attributes.position,
      a = geo.attributes.sh;
    for (let k = 0; k < p.count; k++) {
      const y = p.getY(k) - HY;
      a.array[k] = shade(y, 0, k % (NX + 1)) + edge(y);
    }
    a.needsUpdate = true;
  };
  const draw = p => {
    const flat = p >= 1;
    for (let i = 0; i <= NX; i++) column(p, i / NX, i);
    for (let k = 0; k < P.count; k++) {
      const i = k % (NX + 1);
      P.setXYZ(k, X0 + (i / NX) * W, HY + cy[k], flat ? 0 : cz[k]);
      SH.array[k] = flat ? 0 : shade(cy[k], cz[k], i);
    }
    P.needsUpdate = SH.needsUpdate = true;
    g.computeVertexNormals();
    // ふちと折り目のすぐ外の、細い影（閉じているときの見た目は css の .fold と同じ）
    const e = tip(p),
      near = 1 - cl(p * 9),
      a = 1 - sm(p * 1.6);
    still(top, y => (y > e ? near * (0.4 * Math.exp((e - y) / 3) + 0.16 * Math.exp((e - y) / 14)) : 0));
    still(low, y => (flat ? 0 : (0.4 * Math.exp(y / 4) + 0.22 * Math.exp(y / 26)) * a));
    r.render(sc, cam);
  };
  // ふちの高さ y（折り目から上が正）になる p
  const inv = y => {
    let a = 0,
      b = 1;
    for (let i = 0; i < 14; i++) {
      const m = (a + b) / 2;
      tip(m) > y ? (a = m) : (b = m);
    }
    return (a + b) / 2;
  };
  return {
    draw,
    tip,
    inv,
    canvas: r.domElement,
    get lost() {
      return R !== r;
    },
    dispose: () => trash.forEach(x => x.dispose())
  };
}
