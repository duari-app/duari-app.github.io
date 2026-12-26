// Duari：届いたページ（2026-12-26 ユーザー決定「ぱらぱら」）。前のページが順にめくれて、届いたページで止まるところを three.js で描く。
// 止まっている紙は、画面の紙とぴったり同じ位置・大きさ・色になる
import * as T from '../vendor/three-170.min.js';

const cl = (x, a = 0, b = 1) => Math.max(a, Math.min(b, x));
const sm = x => ((x = cl(x)), x * x * (3 - 2 * x));
const NS = 44, // 横と縦の分け方
  NR = 8;
// 次の紙をめくりはじめるまでの間と、1枚にかかる時間（秒）。だんだん速く、おわりはゆっくり。枚数が少ないときは、おわりのほうを使う
const GAP = [0.34, 0.2, 0.14, 0.1, 0.08, 0.07, 0.07, 0.08, 0.1, 0.14, 0.21, 0.36],
  LEN = [0.8, 0.66, 0.56, 0.5, 0.46, 0.44, 0.44, 0.46, 0.52, 0.62, 0.8, 1.15];

const VERT = `attribute float sh;varying vec2 u;varying float s;varying vec3 n;
void main(){u=uv;s=sh;n=normal;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}`;
// sz＝紙の大きさ、K＝絵の下から紙の上のはしまで（その上は、はさんだ写真）。ph＝写真の出ぐあい。左上からの光で、平らなときは絵の色をそのまま出す
const FRAG = `uniform sampler2D m,bl;uniform float bk,ph,al,K;uniform vec2 sz;varying vec2 u;varying float s;varying vec3 n;
void main(){
  vec4 c;float a=1.;
  if(u.y>K){
    float v=u.y+(1.-ph)*(1.-K);
    if(v>1.)discard;
    c=texture2D(m,vec2(u.x,max(v,K+3./sz.y)));a=c.a;
    if(a<.02)discard;
    c.rgb/=a;
    if(bk>.5)c.rgb=vec3(.93,.92,.9);
  }else{
    vec2 q=vec2(u.x,u.y/K)*sz,e=vec2(min(q.x,sz.x-q.x),min(q.y,sz.y-q.y));
    if(e.x<4.&&e.y<4.&&distance(e,vec2(4.))>4.)discard;
    c=texture2D(m,u);
    if(bk>.5){vec3 b=texture2D(bl,vec2(1.-u.x,u.y/K)).rgb;c.rgb=mix(b,b*c.rgb,.16);}
  }
  vec3 N=normalize(n)*(bk>.5?-1.:1.),l=normalize(vec3(-.3,.62,1.));
  float d=dot(N,l)/l.z,k=max(d>1.?1.+(d-1.)*.12:1.+(d-1.)*.5,.56);
  vec3 g=mix(vec3(.86,.66,.48),vec3(1.),clamp((k-.4)/.6,0.,1.));
  gl_FragColor=vec4(c.rgb*k*mix(vec3(1.),g,.8)*(1.-s*vec3(.52,.66,.78))*a*al,a*al);
}`;

// W,H＝画面、rect＝画面の中の紙、up＝紙の上に写真が出る高さ、n＝めくる枚数
export function makeFlip({ W: vw, H: vh, rect, up, n }) {
  const r = new T.WebGLRenderer({ antialias: true, alpha: true }),
    { width: W, height: H } = rect,
    trash = [];
  let lost = false;
  r.outputColorSpace = T.LinearSRGBColorSpace; // 絵の色をそのまま出す
  r.domElement.className = 'gl';
  r.domElement.addEventListener('webglcontextlost', () => (lost = true));
  r.setPixelRatio(Math.min(3, devicePixelRatio || 1));
  r.setSize(vw, vh);
  Object.assign(r.domElement.style, { left: -rect.left + 'px', top: -rect.top + 'px' });
  const sc = new T.Scene(),
    dist = vh / 2 / Math.tan(Math.PI / 12),
    cam = new T.PerspectiveCamera(30, vw / vh, 50, dist * 2),
    X0 = rect.left - vw / 2,
    Y0 = vh / 2 - rect.top - H,
    bl = { value: null };
  cam.position.z = dist;
  const tex = c => {
    const t = new T.CanvasTexture(c);
    t.colorSpace = T.NoColorSpace;
    t.anisotropy = 8;
    trash.push(t);
    r.initTexture(t); // 動きだしてから止まらないように、先に送っておく
    return t;
  };
  const S = Array.from({ length: n + 1 }, (_, i) => {
    const g = new T.PlaneGeometry(1, 1, NS, NR),
      P = g.attributes.position,
      sh = new T.BufferAttribute(new Float32Array(P.count), 1),
      u = {
        m: { value: null },
        bl,
        ph: { value: 1 },
        al: { value: 1 },
        K: { value: H / (H + up) },
        sz: { value: new T.Vector2(W, H) }
      };
    g.setAttribute('sh', sh);
    trash.push(g);
    const o = [T.FrontSide, T.BackSide].map(side => {
      const m = new T.ShaderMaterial({
          side,
          transparent: true,
          premultipliedAlpha: true,
          vertexShader: VERT,
          fragmentShader: FRAG,
          uniforms: { ...u, bk: { value: +(side === T.BackSide) } }
        }),
        e = new T.Mesh(g, m);
      e.frustumCulled = false;
      e.renderOrder = -i;
      sc.add(e);
      trash.push(m);
      return e;
    });
    return { g, P, sh, u, o, x: new Float32Array(NS + 1), z: new Float32Array(NS + 1) };
  });
  const len = Array.from({ length: n }, (_, i) => LEN[Math.max(0, LEN.length - n) + i] || LEN[0]);
  let q0 = 0;
  const from = len.map((_, i) => (q0 += i ? GAP[Math.max(0, GAP.length - n) + i] : GAP[0])),
    end = from[n - 1] + len[n - 1];
  // 1枚の形：とじた所から先へ向きをつなぐ。はじめは指ではじいた先が先に、あとは空気でおくれてついてくる
  const line = (q, v, f) => {
    q += 0.05 * (v - 0.5) * Math.sin(Math.PI * q);
    const E = q * q * (3 - 2 * q),
      b = 0.62 * Math.sin(2 * Math.PI * E) + 0.22 * Math.sin(Math.PI * E),
      d = W / NS;
    let x = 0,
      z = 0;
    for (let j = 0; j <= NS; j++) {
      f(j, x, z);
      const s = (j + 0.5) / NS,
        a = cl(Math.PI * E + b * (s * 1.7 - 0.55) * sm(s * 5 + 0.2), 0, Math.PI);
      x += Math.cos(a) * d;
      z += Math.sin(a) * d;
    }
  };
  // 上にある紙 o が落とす影。高いほど広く、うすくぼける
  const shade = (o, x, z) => {
    let s = 0;
    for (let j = 1; j < NS; j += 2) {
      const dz = o.z[j] - z;
      if (dz < 1.2) continue;
      const sg = 3 + dz * 0.4,
        q = (x - o.x[j] - dz * 0.32) / sg;
      if (q > 3 || q < -3) continue;
      s += (Math.exp(-q * q * 0.5) * Math.abs(o.x[j + 1] - o.x[j - 1]) * sm((dz - 1.2) / 12)) / (sg * 2.507);
    }
    return Math.min(1, s);
  };
  // t 秒の形を描く。返すのは、上に見えているページの番号 d と、さいごの1枚のめくれ具合 l
  const draw = t => {
    const q = i => (i === n ? 0 : cl((t - from[i]) / len[i]));
    let top = 0;
    while (top < n && q(top) >= 1) top++;
    let rest = top; // まだ寝ている、いちばん上の紙
    while (rest < n && q(rest) > 0) rest++;
    S.forEach((e, i) => {
      const on = i >= top && i <= rest;
      e.o.forEach(o => (o.visible = on));
      if (!on) return;
      const k = q(i),
        z0 = -0.35 * (i - top);
      for (let a = 0; a <= NR; a++) {
        const v = 1 - a / NR;
        line(k, v, (j, x, z) => e.P.setXYZ(a * (NS + 1) + j, X0 + x, Y0 + v * (H + up), z + z0));
      }
      line(k, 0.5, (j, x, z) => {
        e.x[j] = x;
        e.z[j] = z + z0;
      });
      e.P.needsUpdate = true;
      e.g.computeVertexNormals();
      for (let j = 0; j <= NS; j++) {
        let s = 0;
        for (let b = Math.max(top, i - 3); b < i; b++)
          s = 1 - (1 - s) * (1 - 0.62 * shade(S[b], e.x[j], e.z[j]) * (1 - sm((q(b) - 0.7) / 0.3) * 0.6));
        for (let a = 0; a <= NR; a++) e.sh.array[a * (NS + 1) + j] = s;
      }
      e.sh.needsUpdate = true;
      e.u.ph.value = i ? sm((q(i - 1) - 0.12) / 0.5) : 1;
      e.u.al.value = 1 - sm((k - 0.86) / 0.14);
    });
    r.render(sc, cam);
    let d = 0;
    while (d < n - 1 && q(d) > 0.3) d++;
    return { d, l: q(n - 1) };
  };
  return {
    draw,
    end,
    canvas: r.domElement,
    page: (i, c) => (S[i].u.m.value = tex(c)),
    back: c => (bl.value = tex(c)),
    get lost() {
      return lost;
    },
    free: () => {
      trash.forEach(x => x.dispose());
      r.dispose();
      r.forceContextLoss();
    }
  };
}
