/**
 * 핀냥 3D 캐릭터 (task CV3.1) — 시험판 `game/pinyang3d/js/pinyang.js`(r5, Codex 검토 완료)를 옮김.
 * 절차 생성(외부 모델·텍스처 없음). 좌표는 2D 원본(viewBox 20 0 180 206)을 그대로 따름: 1단위 = 50px, 바닥(y=0) = svg y 196.
 * 시험판에서 뺀 것: 소품 9가지, 냠냠 빵, 효과 스프라이트(효과는 2D SVG를 겹쳐 보임), 검사용 값.
 * 더한 것: 2D 표정의 눈(슬픔)·눈썹(슬픔·갸웃)·입 7가지를 2D 도형 그대로 얼굴에 그림, 행동 끄덕·갸웃·듣기.
 */
import {
  BackSide,
  BufferGeometry,
  CanvasTexture,
  CapsuleGeometry,
  CatmullRomCurve3,
  Color,
  CylinderGeometry,
  Group,
  InstancedMesh,
  LatheGeometry,
  Material,
  Matrix4,
  Mesh,
  MeshBasicMaterial,
  MeshPhysicalMaterial,
  MeshStandardMaterial,
  Object3D,
  Quaternion,
  RepeatWrapping,
  SphereGeometry,
  SplineCurve,
  SRGBColorSpace,
  Texture,
  TorusGeometry,
  TubeGeometry,
  Vector2,
  Vector3,
  type WebGLProgramParametersWithUniforms,
} from 'three';
import { BROW_SHAPES, MOUTH_SHAPES, type Shape } from '../parts';
import type { BrowKind, Mouth } from '../faces';
import type { Eye3D, Face3D } from './mapping';

const S = 1 / 50;
const P = (x: number, y: number) => new Vector2((x - 100) * S, (196 - y) * S);
const ZS = 0.82; // 핀 몸통 앞뒤 두께 비율
const NV = '#0B1F4D';

/* ---------- 작은 도구 ---------- */
function rng(seed: number) {
  return () => {
    seed |= 0;
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
const clamp01 = (t: number) => Math.min(1, Math.max(0, t));
export const smooth = (t: number) => {
  t = clamp01(t);
  return t * t * (3 - 2 * t);
};
const easeOut = (t: number) => 1 - Math.pow(1 - clamp01(t), 3);
const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
function bez(p0: Vector2, p1: Vector2, p2: Vector2, p3: Vector2, n: number) {
  const o: Vector2[] = [];
  for (let i = 0; i <= n; i++) {
    const t = i / n,
      u = 1 - t;
    o.push(
      new Vector2(
        u * u * u * p0.x + 3 * u * u * t * p1.x + 3 * u * t * t * p2.x + t * t * t * p3.x,
        u * u * u * p0.y + 3 * u * u * t * p1.y + 3 * u * t * t * p2.y + t * t * t * p3.y,
      ),
    );
  }
  return o;
}
function canvas(w: number, h = w): [HTMLCanvasElement, CanvasRenderingContext2D] {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const g = c.getContext('2d');
  if (!g) throw new Error('2d canvas unavailable');
  return [c, g];
}
function planarUV(geo: BufferGeometry) {
  const p = geo.attributes.position,
    uv = geo.attributes.uv;
  for (let i = 0; i < p.count; i++) uv.setXY(i, p.getX(i) * 0.5 + 0.5, p.getY(i) * 0.5 + 0.5);
  uv.needsUpdate = true;
  return geo;
}

/* ---------- 몸통(후드) 윤곽: 2D 후드 오른쪽 절반 → 세로축 회전 = 지도 핀 ---------- */
const PROFILE = [
  ...bez(P(100, 186), P(120, 152), P(166, 126), P(166, 88), 40),
  ...bez(P(166, 88), P(166, 52), P(142, 20), P(100, 20), 40).slice(1),
].map((v) => new Vector2(Math.max(v.x, 0), v.y));
function hoodR(y: number) {
  const p = PROFILE;
  if (y <= p[0].y || y >= p[p.length - 1].y) return 0;
  for (let i = 0; i < p.length - 1; i++) {
    const a = p[i],
      b = p[i + 1];
    if (y >= a.y && y <= b.y) return a.x + (b.x - a.x) * ((y - a.y) / (b.y - a.y || 1));
  }
  return 0;
}
const hoodZ = (x: number, y: number) => ZS * Math.sqrt(Math.max(0, hoodR(y) ** 2 - x * x));
function hoodN(x: number, y: number) {
  const z = hoodZ(x, y),
    r = hoodR(y),
    e = 0.004,
    dr = (hoodR(y + e) - hoodR(y - e)) / (2 * e);
  return new Vector3(x, -r * dr, z / (ZS * ZS)).normalize();
}

/* ---------- 재질 ---------- */
/** 가장자리 빛(위·왼쪽 뒤에서 오는 듯한 프레넬). 모든 재질에 같은 셰이더 조각 */
function withRim<T extends MeshStandardMaterial>(mat: T, color: number, str = 0.5, pow = 2.6): T {
  const u = {
    uRimColor: { value: new Color(color) },
    uRimStr: { value: str },
    uRimPow: { value: pow },
  };
  mat.onBeforeCompile = (sh: WebGLProgramParametersWithUniforms) => {
    Object.assign(sh.uniforms, u);
    sh.fragmentShader = sh.fragmentShader
      .replace(
        'void main() {',
        'uniform vec3 uRimColor; uniform float uRimStr; uniform float uRimPow;\nvoid main() {',
      )
      .replace(
        '#include <opaque_fragment>',
        `{
        vec3 vdir = normalize(vViewPosition);
        float fr = pow(1.0 - saturate(dot(normal, vdir)), uRimPow);
        float side = 0.3 + 0.7 * smoothstep(-0.25, 0.85, dot(normal, normalize(vec3(-0.55, 0.75, 0.15))));
        outgoingLight += uRimColor * fr * side * uRimStr;
      }
      #include <opaque_fragment>`,
      );
  };
  mat.customProgramCacheKey = () => 'rim';
  return mat;
}

function makeTextures() {
  const R = rng(7);
  // 천 결: 정수 주기 사인 합(이음새 없음) + 잔 알갱이
  const [fc, fg] = canvas(256),
    img = fg.createImageData(256, 256);
  const waves = Array.from({ length: 10 }, () => ({
    kx: 2 + Math.floor(R() * 14),
    ky: (R() < 0.5 ? -1 : 1) * (2 + Math.floor(R() * 14)),
    ph: R() * 6.28,
    a: 0.4 + R() * 0.6,
  }));
  for (let y = 0; y < 256; y++)
    for (let x = 0; x < 256; x++) {
      let v = 0;
      for (const w of waves) v += w.a * Math.sin(((w.kx * x + w.ky * y) / 256) * 6.283 + w.ph);
      const i = (y * 256 + x) * 4,
        c = 128 + v * 9 + (R() - 0.5) * 70;
      img.data[i] = img.data[i + 1] = img.data[i + 2] = c;
      img.data[i + 3] = 255;
    }
  fg.putImageData(img, 0, 0);
  const fabric = new CanvasTexture(fc);
  fabric.wrapS = fabric.wrapT = RepeatWrapping;
  fabric.repeat.set(10, 7);

  // 발바닥·손 발가락 줄(구 UV: u=.25가 정면)
  const [pc, pg] = canvas(256, 128);
  pg.fillStyle = '#F8FAFE';
  pg.fillRect(0, 0, 256, 128);
  pg.strokeStyle = '#B4C0D6';
  pg.lineWidth = 4;
  pg.lineCap = 'round';
  for (const u of [0.215, 0.285]) {
    pg.beginPath();
    pg.moveTo(u * 256, 0.6 * 128);
    pg.lineTo(u * 256, 0.72 * 128);
    pg.stroke();
  }
  const paw = new CanvasTexture(pc);
  paw.colorSpace = SRGBColorSpace;
  paw.anisotropy = 4;

  // 눈: 진한 남색 그라데이션 + 아래쪽 밝은 파랑
  const [ec, eg] = canvas(128);
  const gr = eg.createRadialGradient(52, 40, 4, 58, 52, 80);
  gr.addColorStop(0, '#34539A');
  gr.addColorStop(1, '#050F2A');
  eg.fillStyle = gr;
  eg.fillRect(0, 0, 128, 128);
  eg.fillStyle = 'rgba(80,130,235,.62)';
  eg.beginPath();
  eg.ellipse(64, 92, 34, 20, 0, 0, Math.PI * 2);
  eg.fill();
  const eye = new CanvasTexture(ec);
  eye.colorSpace = SRGBColorSpace;

  // 귀: 파란 바탕 + 앞면(u=.5)에 분홍 속귀 무늬 (외곽선을 넘지 않게 표면에 그림)
  const [ac, ag] = canvas(256);
  ag.fillStyle = '#1F5EDB';
  ag.fillRect(0, 0, 256, 256);
  const pg2 = ag.createLinearGradient(0, 256 * (1 - 0.86), 0, 256 * (1 - 0.34));
  pg2.addColorStop(0, '#FFD0DA');
  pg2.addColorStop(1, '#F48DA6');
  ag.fillStyle = pg2;
  ag.beginPath();
  const hw = (v: number) => 0.012 + 0.15 * Math.pow(1 - (v - 0.34) / 0.52, 0.85);
  for (let i = 0; i <= 20; i++) {
    const v = 0.34 + (i / 20) * 0.52;
    ag.lineTo((0.5 + hw(v)) * 256, (1 - v) * 256);
  }
  for (let i = 20; i >= 0; i--) {
    const v = 0.34 + (i / 20) * 0.52;
    ag.lineTo((0.5 - hw(v)) * 256, (1 - v) * 256);
  }
  ag.closePath();
  ag.fill();
  const ear = new CanvasTexture(ac);
  ear.colorSpace = SRGBColorSpace;
  ear.anisotropy = 4;
  return { fabric, paw, eye, ear };
}

/* ---------- 외곽선(뒤집은 껍데기, 월드 두께 고정) ---------- */
function makeOutlineMat(width: number) {
  const m = new MeshBasicMaterial({ color: 0x13265c, side: BackSide });
  m.onBeforeCompile = (sh: WebGLProgramParametersWithUniforms) => {
    sh.uniforms.uW = { value: width };
    sh.vertexShader = sh.vertexShader
      .replace('void main() {', 'uniform float uW;\nvoid main() {')
      .replace(
        '#include <project_vertex>',
        'vec4 mvPosition = modelViewMatrix * vec4(transformed, 1.0);\nmvPosition.xyz += normalize(normalMatrix * normal) * uW;\ngl_Position = projectionMatrix * mvPosition;',
      );
  };
  m.customProgramCacheKey = () => 'outline';
  return m;
}

/* ---------- 얼굴 그림: 2D 도형([태그, 속성])을 캔버스에 그대로 ---------- */
function drawShapes(g: CanvasRenderingContext2D, shapes: readonly Shape[]) {
  for (const [tag, a] of shapes) {
    const num = (k: string, d = 0) => (typeof a[k] === 'number' ? (a[k] as number) : d);
    const str = (k: string) => (typeof a[k] === 'string' ? (a[k] as string) : undefined);
    let path: Path2D;
    if (tag === 'path') path = new Path2D(str('d') ?? '');
    else {
      path = new Path2D();
      const rx = tag === 'circle' ? num('r') : num('rx');
      const ry = tag === 'circle' ? num('r') : num('ry');
      path.ellipse(num('cx'), num('cy'), rx, ry, 0, 0, Math.PI * 2);
    }
    g.globalAlpha = num('opacity', 1);
    const fill = str('fill');
    if (fill && fill !== 'none' && !fill.startsWith('@')) {
      g.fillStyle = fill;
      g.fill(path);
    }
    const stroke = str('stroke');
    if (stroke) {
      g.strokeStyle = stroke;
      g.lineWidth = num('strokeWidth', 1);
      g.stroke(path);
    }
    g.globalAlpha = 1;
  }
}

/* ---------- 행동: 시간(u: 0~1) → 자세 ---------- */
export type Pose = {
  y: number;
  sq: number;
  rx: number;
  ry: number;
  rz: number;
  pl: number[];
  pr: number[];
  fl: number[];
  fr: number[];
  ear: number;
  tail: number;
};
export function zeroPose(): Pose {
  return {
    y: 0,
    sq: 0,
    rx: 0,
    ry: 0,
    rz: 0,
    pl: [0, 0, 0, 0],
    pr: [0, 0, 0, 0],
    fl: [0, 0],
    fr: [0, 0],
    ear: 0,
    tail: 0,
  };
}
const SCALARS = ['y', 'sq', 'rx', 'ry', 'rz', 'ear', 'tail'] as const;
const ARRAYS = ['pl', 'pr', 'fl', 'fr'] as const;
export function lerpPose(a: Pose, b: Pose, t: number): Pose {
  const o = zeroPose();
  for (const k of SCALARS) o[k] = lerp(a[k], b[k], t);
  for (const k of ARRAYS) o[k] = a[k].map((v, i) => lerp(v, b[k][i], t));
  return o;
}
/** 키 프레임 [[u, 값], ...] 사이를 smoothstep으로 이음 */
function keys(u: number, k: readonly (readonly [number, number])[]) {
  if (u <= k[0][0]) return k[0][1];
  for (let i = 0; i < k.length - 1; i++)
    if (u <= k[i + 1][0])
      return lerp(k[i][1], k[i + 1][1], smooth((u - k[i][0]) / (k[i + 1][0] - k[i][0])));
  return k[k.length - 1][1];
}
const env = (u: number, a: number, b: number) =>
  Math.min(smooth(u / a), 1 - smooth((u - (1 - b)) / b)); // 들어오고 나가는 정도

export type ActionDef = {
  /** 초 */
  dur: number;
  /** 반복(다음 행동까지 유지) */
  loop?: boolean;
  /** u = 진행 0~1, e = 지난 초, m = 움직임 크기(0이면 대표 자세 한 장) */
  fn(u: number, e: number, m: number): Pose;
};

export const ACTIONS3D = {
  idle: { dur: 3, loop: true, fn: () => zeroPose() },
  wave: {
    dur: 1.9,
    fn(u, _e, m) {
      const p = zeroPose(),
        k = env(u, 0.18, 0.22),
        w = Math.sin(clamp01((u - 0.16) / 0.62) * Math.PI * 2 * 3) * k * m;
      p.pr = [0.34 * k + 0.07 * w, 0.98 * k, 0.28 * k, -0.25 * k + 0.5 * w];
      p.rz = -0.06 * k;
      p.ry = 0.1 * k;
      p.ear = 0.06 * w;
      p.sq = 0.01 * w;
      return p;
    },
  },
  jump: {
    // 키 프레임 사이를 부드럽게 보간 → 이륙·착지 경계에서 값이 끊기지 않음
    dur: 1.15,
    fn(u, _e, m) {
      const p = zeroPose();
      if (!m) {
        p.pl = [-0.12, 0.45, 0.1, 0.3];
        p.pr = [0.12, 0.45, 0.1, -0.3];
        return p;
      }
      const H = 0.58,
        s = clamp01((u - 0.22) / 0.52);
      p.y = H * 4 * s * (1 - s);
      p.sq = keys(u, [
        [0, 0],
        [0.18, -0.14],
        [0.27, 0.12],
        [0.46, 0.02],
        [0.66, 0.03],
        [0.76, -0.15],
        [0.86, 0.04],
        [0.94, -0.015],
        [1, 0],
      ]);
      p.rx = keys(u, [
        [0, 0],
        [0.18, 0.08],
        [0.3, -0.05],
        [0.62, -0.04],
        [0.77, 0.05],
        [0.9, 0],
        [1, 0],
      ]);
      p.ear = keys(u, [
        [0, 0],
        [0.2, 0.04],
        [0.32, -0.12],
        [0.62, -0.08],
        [0.78, 0.1],
        [0.9, -0.03],
        [1, 0],
      ]);
      const a = keys(u, [
        [0, 0],
        [0.18, -0.25],
        [0.32, 1],
        [0.6, 1],
        [0.84, 0],
        [1, 0],
      ]); // 팔: 내림 → 듦 → 착지 전후로 천천히 내림
      const up = Math.max(0, a);
      p.pl = [
        -0.18 * up,
        a > 0 ? 0.55 * a : 0.48 * a,
        0.12 * up + 0.05 * Math.max(0, -a),
        0.35 * up,
      ];
      p.pr = [
        0.18 * up,
        a > 0 ? 0.55 * a : 0.48 * a,
        0.12 * up + 0.05 * Math.max(0, -a),
        -0.35 * up,
      ];
      const tuck = Math.sin(s * Math.PI) * 0.1;
      p.fl = [tuck, 0];
      p.fr = [tuck, 0];
      p.tail = 0.4 * Math.sin(s * Math.PI);
      return p;
    },
  },
  cheer: {
    dur: 1.7,
    fn(u, _e, m) {
      const p = zeroPose(),
        k = m ? env(u, 0.14, 0.22) : 1,
        wig = Math.sin(u * Math.PI * 8) * k * m;
      p.pl = [-0.32 * k, 1.08 * k + 0.05 * wig, 0.18 * k, 0.35 * k + 0.25 * wig];
      p.pr = [0.32 * k, 1.08 * k - 0.05 * wig, 0.18 * k, -0.35 * k + 0.25 * wig];
      const hop = Math.abs(Math.sin(clamp01((u - 0.12) / 0.76) * Math.PI * 2)) * m;
      p.y = 0.2 * hop * k;
      p.sq = (-0.08 + 0.12 * smooth(hop / 0.35)) * k * m;
      p.ear = 0.08 * wig;
      p.tail = 0.5 * wig;
      return p;
    },
  },
  point: {
    dur: 2.2,
    loop: true,
    fn(u, e, m) {
      const p = zeroPose(),
        k = m ? easeOut(e / 0.4) : 1,
        b = Math.sin(u * Math.PI * 2) * m;
      p.pl = [-0.78 * k, 0.5 * k + 0.02 * b, 0.62 * k + 0.04 * b, 0.55 * k];
      p.ry = -0.3 * k;
      p.rz = 0.05 * k;
      p.rx = -0.03 * k;
      p.ear = -0.04 * k;
      return p;
    },
  },
  walk: {
    dur: 0.72,
    loop: true,
    fn(u, e, m) {
      const p = zeroPose(),
        k = m ? easeOut(e / 0.3) : 1,
        ph = m ? u * Math.PI * 2 : Math.PI / 2,
        s = Math.sin(ph) * k; // 동작 줄이기: 한 발 든 고정 자세
      p.fl = [Math.max(0, s) * 0.12, s * 0.07];
      p.fr = [Math.max(0, -s) * 0.12, -s * 0.07];
      p.y = 0.06 * (0.5 - 0.5 * Math.cos(ph * 2)) * k;
      p.sq = -0.025 * Math.cos(ph * 2) * k;
      p.rz = 0.05 * s;
      p.ry = 0.05 * s;
      p.pl = [0, 0.03 * Math.abs(s), -0.14 * s, 0.1 * s];
      p.pr = [0, 0.03 * Math.abs(s), 0.14 * s, 0.1 * s];
      p.tail = 0.35 * s;
      p.ear = 0.04 * Math.sin(ph * 2) * k;
      return p;
    },
  },
  /** 끄덕: 몸을 앞으로 두 번 숙임(2D py-nod 0.6s처럼 두 번, 조금 길게) */
  nod: {
    dur: 0.8,
    fn(u, _e, m) {
      const p = zeroPose();
      if (!m) {
        p.rx = 0.12;
        return p;
      }
      const n = Math.max(0, Math.sin(u * Math.PI * 2));
      const n2 = Math.max(0, -Math.sin(u * Math.PI * 2));
      p.rx = 0.16 * (n + n2);
      p.sq = -0.02 * (n + n2);
      p.ear = -0.05 * (n + n2);
      return p;
    },
  },
  /** 갸웃: 머리 기울임은 표정(갸웃)·행동이 함께 쓰는 tilt 값이 맡고, 여기서는 귀·꼬리만 */
  tilt: {
    dur: 2.4,
    loop: true,
    fn(u, e, m) {
      const p = zeroPose(),
        k = m ? easeOut(e / 0.4) : 1;
      p.ear = 0.05 * k;
      p.tail = 0.15 * Math.sin(u * Math.PI * 2) * m;
      p.pr = [0.04 * k, 0.05 * k, 0.04 * k, 0];
      return p;
    },
  },
  /** 듣기: 귀를 세우고 살짝 앞으로 */
  listen: {
    dur: 2.4,
    loop: true,
    fn(u, e, m) {
      const p = zeroPose(),
        k = m ? easeOut(e / 0.3) : 1;
      p.ear = -0.14 * k + 0.02 * Math.sin(u * Math.PI * 4) * m;
      p.rx = 0.05 * k;
      p.sq = 0.015 * k;
      return p;
    },
  },
} satisfies Record<string, ActionDef>;
export type Act3D = keyof typeof ACTIONS3D;

/* ====================================================================== */
export type FaceDraw = {
  eye: Eye3D;
  mouth: Mouth;
  brow: BrowKind;
  blush: number;
};

export type Character = {
  root: Group;
  applyPose(p: Pose, T: number, still: boolean, tilt: number): void;
  applyFace(f: Face3D, mouth: Mouth, blink: number): void;
  dispose(): void;
};

export function buildPinyang(): Character {
  const tex = makeTextures();
  const outlineMat = makeOutlineMat(0.022);
  const outline = (mesh: Mesh) => {
    const o = new Mesh(mesh.geometry, outlineMat);
    o.castShadow = false;
    o.receiveShadow = false;
    mesh.add(o);
    return o;
  };
  const shade = <T extends Mesh>(m: T, cast = true): T => {
    m.castShadow = cast;
    m.receiveShadow = true;
    return m;
  };

  const plush = (
    color: number,
    sheenColor: number,
    rim: number,
    extra: { map?: Texture; bumpScale?: number } = {},
  ) =>
    withRim(
      new MeshPhysicalMaterial({
        color,
        roughness: 0.86,
        sheen: 1,
        sheenColor,
        sheenRoughness: 0.42,
        bumpMap: tex.fabric,
        bumpScale: 0.45,
        ...extra,
      }),
      rim,
      0.55,
    );
  const M = {
    hood: plush(0x1f5edb, 0x8db4ff, 0xa9c8ff),
    earOuter: plush(0xffffff, 0x8db4ff, 0xa9c8ff, { map: tex.ear }),
    hoodDark: plush(0x15449f, 0x6f9bf0, 0x8db4ff, { bumpScale: 0.6 }),
    face: withRim(
      new MeshPhysicalMaterial({
        color: 0xffffff,
        roughness: 0.62,
        sheen: 0.5,
        sheenColor: 0xffc9a6,
        sheenRoughness: 0.6,
        specularIntensity: 0.35,
      }),
      0xffe3cf,
      0.35,
    ),
    lid: withRim(
      new MeshPhysicalMaterial({
        color: 0xffe3c9,
        roughness: 0.62,
        sheen: 0.5,
        sheenColor: 0xffc9a6,
      }),
      0xffe3cf,
      0.3,
    ),
    white: withRim(
      new MeshPhysicalMaterial({
        color: 0xffffff,
        map: tex.paw,
        roughness: 0.8,
        sheen: 1,
        sheenColor: 0xffffff,
        sheenRoughness: 0.5,
        bumpMap: tex.fabric,
        bumpScale: 0.5,
      }),
      0xd6e4ff,
      0.45,
    ),
    eye: new MeshPhysicalMaterial({
      color: 0xffffff,
      map: tex.eye,
      roughness: 0.18,
      clearcoat: 1,
      clearcoatRoughness: 0.04,
    }),
    glint: new MeshBasicMaterial({ color: 0xffffff }),
    nose: new MeshPhysicalMaterial({
      color: 0xf2869e,
      roughness: 0.32,
      clearcoat: 0.9,
      clearcoatRoughness: 0.15,
    }),
    navy: new MeshStandardMaterial({ color: 0x0b1f4d, roughness: 0.45 }),
    stitch: new MeshStandardMaterial({ color: 0xd8e6ff, roughness: 0.9 }),
  };
  const gloss = (c: number) =>
    new MeshPhysicalMaterial({ color: c, roughness: 0.28, clearcoat: 1, clearcoatRoughness: 0.08 });

  /* ---------- 뼈대 ---------- */
  const root = new Group();
  root.name = 'pinyang';
  const squash = new Group();
  root.add(squash);
  const PIV = 0.9;
  const body = new Group();
  body.position.y = PIV;
  squash.add(body);
  const inner = new Group();
  inner.position.y = -PIV;
  body.add(inner);

  /* 몸통 */
  const hood = shade(new Mesh(new LatheGeometry(PROFILE, 48), M.hood));
  hood.scale.z = ZS;
  inner.add(hood);
  outline(hood);

  /* 박음질: 2D 후드 윤곽을 안쪽으로 줄인 선(translate(9 9.5) scale(.91)) 위에 작은 바늘땀 */
  {
    const V = (x: number, y: number) => new Vector2(x, y);
    const path = [
      ...bez(V(100, 20), V(58, 20), V(34, 52), V(34, 88), 60),
      ...bez(V(34, 88), V(34, 126), V(80, 152), V(100, 186), 60).slice(1),
      ...bez(V(100, 186), V(120, 152), V(166, 126), V(166, 88), 60).slice(1),
      ...bez(V(166, 88), V(166, 52), V(142, 20), V(100, 20), 60).slice(1),
    ].map((o) => {
      const v = P(9 + 0.91 * o.x, 9.5 + 0.91 * o.y);
      return new Vector3(v.x, v.y, hoodZ(v.x, v.y));
    });
    const curve = new CatmullRomCurve3(path, true);
    const n = Math.floor(curve.getLength() / 0.1);
    const im = new InstancedMesh(new CapsuleGeometry(0.012, 0.045, 2, 6), M.stitch, n);
    const q = new Quaternion(),
      mtx = new Matrix4(),
      up = new Vector3(0, 1, 0),
      one = new Vector3(1, 1, 0.6);
    let c = 0;
    for (let i = 0; i < n; i++) {
      const pt = curve.getPointAt(i / n),
        tg = curve.getTangentAt(i / n);
      if (pt.y < 0.45) continue; // 핀 끝 근처는 발에 가려 생략
      pt.addScaledVector(hoodN(pt.x, pt.y), 0.004);
      q.setFromUnitVectors(up, tg.normalize());
      mtx.compose(pt, q, one);
      im.setMatrixAt(c++, mtx);
    }
    im.count = c;
    inner.add(im);
  }

  /* 얼굴 둘레(후드 안쪽 테두리): 후드 표면을 따라가는 고리 */
  const FY = P(100, 92).y,
    RR = 0.93;
  const rimPts: Vector3[] = [];
  for (let i = 0; i < 64; i++) {
    const a = (i / 64) * Math.PI * 2,
      x = Math.cos(a) * RR,
      y = FY + Math.sin(a) * RR;
    rimPts.push(new Vector3(x, y, hoodZ(x, y) - 0.01));
  }
  const rimTube = shade(
    new Mesh(
      new TubeGeometry(new CatmullRomCurve3(rimPts, true), 128, 0.105, 14, true),
      M.hoodDark,
    ),
  );
  inner.add(rimTube);
  outline(rimTube);
  // 얼굴 기울기: 고리 z를 평면으로 맞춤
  let zm = 0,
    sy = 0,
    syy = 0;
  for (const p of rimPts) {
    zm += p.z;
    sy += (p.y - FY) * p.z;
    syy += (p.y - FY) ** 2;
  }
  zm /= rimPts.length;
  const slope = sy / syy;

  const FR = 0.9,
    FZ = zm - 0.07,
    FD = Math.max(0.36, hoodZ(0, FY) + 0.055 - FZ);
  const faceG = new Group();
  faceG.position.set(0, FY, FZ);
  faceG.rotation.x = Math.atan(slope);
  inner.add(faceG);
  const fz = (x: number, y: number) => FD * Math.sqrt(Math.max(0, 1 - (x * x + y * y) / (FR * FR)));
  const fN = (x: number, y: number) =>
    new Vector3(x / (FR * FR), y / (FR * FR), fz(x, y) / (FD * FD)).normalize();

  // 얼굴 캔버스
  const [fcv, fctx] = canvas(512);
  const faceTex = new CanvasTexture(fcv);
  faceTex.colorSpace = SRGBColorSpace;
  faceTex.anisotropy = 4;
  M.face.map = faceTex;
  const faceMesh = shade(new Mesh(planarUV(new SphereGeometry(1, 64, 40)), M.face));
  faceMesh.scale.set(FR, FR, FD);
  faceG.add(faceMesh);
  let faceKey = '';
  function drawFace(f: FaceDraw) {
    const key = `${f.eye}|${f.mouth}|${f.brow}|${f.blush}`;
    if (key === faceKey) return;
    faceKey = key;
    const g = fctx,
      k = 512 / ((2 * FR) / S);
    g.setTransform(k, 0, 0, k, -(100 - FR / S) * k, -(92 - FR / S) * k);
    const base = g.createRadialGradient(96, 84, 4, 100, 92, 48);
    base.addColorStop(0, '#FFF4E8');
    base.addColorStop(0.62, '#FFE3C8');
    base.addColorStop(1, '#F6CCA6');
    g.fillStyle = base;
    g.fillRect(40, 30, 120, 120);
    g.lineCap = 'round';
    g.lineJoin = 'round';
    // 이마 털
    g.strokeStyle = '#E8B994';
    g.lineWidth = 1.6;
    g.stroke(new Path2D('M92 52 Q96 57.5 100 52.5 Q104 57.5 108 52'));
    // 볼
    for (const cx of [70.5, 129.5]) {
      const r = g.createRadialGradient(cx, 104, 0, cx, 104, 10.5);
      r.addColorStop(0, `rgba(255,120,148,${f.blush})`);
      r.addColorStop(1, 'rgba(255,120,148,0)');
      g.fillStyle = r;
      g.beginPath();
      g.ellipse(cx, 104, 11, 7.6, 0, 0, Math.PI * 2);
      g.fill();
    }
    // 수염
    g.strokeStyle = '#A98466';
    g.lineWidth = 1.5;
    g.stroke(
      new Path2D(
        'M58 98.5 Q66 98.5 74 101.5 M58 109.5 Q66 107.5 74 107 M142 98.5 Q134 98.5 126 101.5 M142 109.5 Q134 107.5 126 107',
      ),
    );
    // 눈썹(2D와 같은 도형)
    drawShapes(g, BROW_SHAPES[f.brow]);
    // 웃는 눈(^^): 입체 대신 얼굴 표면 그림 → 옆에서 튀어나오지 않음
    if (f.eye === 'happy') {
      g.strokeStyle = NV;
      g.lineWidth = 3.4;
      g.stroke(new Path2D('M77 94 Q84 83.5 91 94 M109 94 Q116 83.5 123 94'));
    }
    // 입(2D와 같은 도형 7가지)
    drawShapes(g, MOUTH_SHAPES[f.mouth]);
    faceTex.needsUpdate = true;
  }

  // 눈
  type EyeRig = { g: Group; sc: Group; lid: Mesh; lash: Mesh; glints: Mesh[]; base: Vector3 };
  const eyeSet: EyeRig[] = [];
  const domeGeo = planarUV(new SphereGeometry(1, 32, 24));
  const lidGeo = new SphereGeometry(1.08, 32, 12, 0, Math.PI * 2, 0, Math.PI / 2);
  const lashGeo = new TorusGeometry(1.08, 0.09, 6, 40);
  const glintGeo = new SphereGeometry(1, 16, 12);
  for (const sx of [-1, 1]) {
    const ex = sx * 0.32,
      ey = P(100, 91).y - FY;
    const g = new Group();
    g.position.set(ex, ey, fz(ex, ey) - 0.02);
    const n = fN(ex, ey)
      .lerp(new Vector3(0, 0, 1), 0.45)
      .normalize();
    g.quaternion.setFromUnitVectors(new Vector3(0, 0, 1), n);
    const sc = new Group();
    sc.scale.set(0.158, 0.19, 0.075);
    g.add(sc);
    sc.add(shade(new Mesh(domeGeo, M.eye), false));
    const g1 = new Mesh(glintGeo, M.glint);
    g1.scale.set(0.3, 0.27, 0.2);
    g1.position.set(0.36, 0.42, 0.8);
    const g2 = new Mesh(glintGeo, M.glint);
    g2.scale.set(0.13, 0.12, 0.1);
    g2.position.set(-0.32, -0.38, 0.86);
    for (const gl of [g1, g2]) gl.userData.dir = gl.position.clone().normalize();
    sc.add(g1, g2);
    const lid = shade(new Mesh(lidGeo, M.lid), false);
    lid.rotation.x = -Math.PI / 2;
    sc.add(lid);
    const lash = new Mesh(lashGeo, M.navy);
    lash.rotation.x = Math.PI / 2;
    lid.add(lash);
    faceG.add(g);
    eyeSet.push({ g, sc, lid, lash, glints: [g1, g2], base: g.position.clone() });
  }

  // 코: 둥근 역삼각형
  {
    const geo = new SphereGeometry(1, 24, 16),
      p = geo.attributes.position;
    for (let i = 0; i < p.count; i++) {
      const y = p.getY(i);
      if (y < 0) p.setX(i, p.getX(i) * (1 + y * 0.55));
    }
    geo.computeVertexNormals();
    const ny = P(100, 102.5).y - FY;
    const nose = shade(new Mesh(geo, M.nose));
    nose.scale.set(0.105, 0.075, 0.06);
    nose.position.set(0, ny, fz(0, ny) + 0.01);
    faceG.add(nose);
    const hl = new Mesh(glintGeo, M.glint);
    hl.scale.set(0.028, 0.014, 0.01);
    hl.position.set(-0.03, ny + 0.025, fz(0, ny) + 0.068);
    faceG.add(hl);
  }

  /* 귀 */
  const earProfile = new SplineCurve(
    (
      [
        [0.46, -0.32],
        [0.46, 0],
        [0.41, 0.26],
        [0.32, 0.56],
        [0.2, 0.83],
        [0.09, 1.01],
        [0.025, 1.08],
        [0, 1.09],
      ] as const
    ).map(([x, y]) => new Vector2(x, y)),
  ).getPoints(28);
  const earGeo = new LatheGeometry(earProfile, 40);
  const ears: { eg: Group; sx: number }[] = [];
  for (const sx of [-1, 1]) {
    const base = P(100 + sx * 32, 50);
    const eg = new Group();
    eg.position.set(base.x, base.y, 0.02);
    eg.rotation.z = -sx * 0.36;
    inner.add(eg);
    const ey = new Group();
    ey.rotation.y = sx * 0.28;
    eg.add(ey);
    const outer = shade(new Mesh(earGeo, M.earOuter));
    outer.scale.z = 0.42;
    outer.rotation.y = Math.PI;
    ey.add(outer);
    outline(outer);
    ears.push({ eg, sx });
  }

  /* 가슴 단추 */
  for (const [x, y, c] of [
    [90, 150, 0xe5533d],
    [100, 157, 0x12a36b],
    [110, 150, 0xf2a516],
  ] as const) {
    const v = P(x, y),
      n = hoodN(v.x, v.y);
    const b = shade(new Mesh(glintGeo, gloss(c)));
    b.scale.set(0.1, 0.1, 0.055);
    b.position.set(v.x, v.y, hoodZ(v.x, v.y)).addScaledVector(n, 0.015);
    b.quaternion.setFromUnitVectors(new Vector3(0, 0, 1), n);
    inner.add(b);
  }

  /* 손 */
  const pawGeo = new SphereGeometry(1, 36, 24);
  type Paw = { g: Group; base: Vector3; sleeve: Mesh; sx: number };
  const tilt0 = Math.atan(slope),
    ct = Math.cos(tilt0),
    st = Math.sin(tilt0);
  // 모든 항이 위치에 대해 연속이 되도록: 경계 밖에서는 꺼지는 대신 선형으로 내려가고, 최댓값도 부드럽게
  const smax = (a: number, b: number, k = 0.05) => {
    const h = Math.max(k - Math.abs(a - b), 0) / k;
    return Math.max(a, b) + h * h * k * 0.25;
  };
  /** 손 위치(x,y)에서 몸의 가장 앞면 z: 후드·얼굴·얼굴 고리 중 최댓값 */
  function frontZ(x: number, y: number) {
    let z = hoodZ(x, y);
    const ly = (y - FY) / ct,
      rr = Math.hypot(x, ly),
      q = 1 - Math.min(1, (rr * rr) / (FR * FR));
    z = smax(z, FZ + ly * st + FD * q * (1.5 - 0.5 * q) * ct - 2 * Math.max(0, rr - FR)); // 얼굴
    const a = Math.atan2(y - FY, x),
      cx = Math.cos(a) * RR,
      cy = FY + Math.sin(a) * RR; // 고리 중심선의 최근접 점
    const d = Math.hypot(x - cx, y - cy),
      tr = 0.12;
    const h = Math.max(0, 1 - (d * d) / (tr * tr));
    z = smax(z, hoodZ(cx, cy) - 0.01 + tr * h * h - 2 * Math.max(0, d - tr)); // 고리
    return z;
  }
  const sleeveGeo = new CylinderGeometry(1, 1, 1, 18, 1, false);
  sleeveGeo.translate(0, 0.5, 0);
  const paws: Record<'l' | 'r', Paw> = {} as Record<'l' | 'r', Paw>;
  for (const [k, x] of [
    ['l', 64],
    ['r', 136],
  ] as const) {
    const v = P(x, 134);
    const base = new Vector3(v.x * 1.04, v.y, hoodZ(v.x, v.y) + 0.1);
    const g = new Group();
    g.position.copy(base);
    inner.add(g);
    const m = shade(new Mesh(pawGeo, M.white));
    m.scale.set(0.25, 0.235, 0.22);
    m.rotation.y = (k === 'l' ? 1 : -1) * 0.35;
    g.add(m);
    outline(m);
    const sleeve = shade(new Mesh(sleeveGeo, M.hood));
    sleeve.visible = false;
    inner.add(sleeve);
    outline(sleeve);
    paws[k] = { g, base, sleeve, sx: k === 'l' ? -1 : 1 };
  }
  const _a = new Vector3(),
    _b = new Vector3(),
    _d = new Vector3(),
    _up = new Vector3(0, 1, 0);
  /** 손을 자세 위치로 옮긴 뒤 몸 앞면에 붙임 */
  function placePaw(pw: Paw, arr: number[], idle: number) {
    const x = pw.base.x + arr[0],
      y = pw.base.y + arr[1] + idle;
    const z0 = pw.base.z + arr[2],
      f = frontZ(x, y);
    const z = lerp(z0, Math.min(Math.max(z0, f + 0.12), f + 0.36), smooth(f / 0.2));
    pw.g.position.set(x, y, z);
    pw.g.rotation.set(0, 0, arr[3]);
  }
  /** 몸 밖으로 뻗은 손은 소매로 이음 */
  function placeSleeve(pw: Paw) {
    const { x, y, z } = pw.g.position;
    const r = hoodR(y),
      half = Math.sqrt(Math.max(0, r * r - (Math.min(z, r * ZS) / ZS) ** 2));
    const gap = Math.abs(x) - half,
      faceDist = Math.hypot(x, y - FY);
    const rad = 0.115 * smooth((gap - 0.12) / 0.14) * smooth((faceDist - (RR + 0.1)) / 0.18);
    if (rad < 0.01) {
      pw.sleeve.visible = false;
      return;
    }
    const ay = Math.min(Math.max(y - 0.06, 1.0), 2.7),
      ax = pw.sx * hoodR(ay) * 0.72;
    _a.set(ax, ay, hoodZ(ax, ay) * 0.55);
    _d.copy(pw.g.position).sub(_a);
    const len = _d.length();
    // 소매가 몸을 빠져나오는 점이 손 안에 묻히면 그리지 않음
    let lo = 0,
      hi = 1;
    for (let i = 0; i < 14; i++) {
      const t = (lo + hi) / 2;
      _b.copy(_a).addScaledVector(_d, t);
      if (Math.hypot(_b.x, _b.z / ZS) < hoodR(_b.y)) lo = t;
      else hi = t;
    }
    const exitGap = len * (1 - hi) - (0.2 - rad);
    const rs = rad * smooth((exitGap - 0.06) / 0.12);
    if (rs < 0.01) {
      pw.sleeve.visible = false;
      return;
    }
    pw.sleeve.visible = true;
    pw.sleeve.position.copy(_a);
    pw.sleeve.quaternion.setFromUnitVectors(_up, _d.normalize());
    pw.sleeve.scale.set(rs, len, rs);
  }

  /* 발 */
  const feet: Record<'l' | 'r', { m: Mesh; base: Vector3 }> = {} as Record<
    'l' | 'r',
    { m: Mesh; base: Vector3 }
  >;
  for (const [k, x] of [
    ['l', 87],
    ['r', 113],
  ] as const) {
    const v = P(x, 188);
    const m = shade(new Mesh(pawGeo, M.white));
    m.scale.set(0.32, 0.2, 0.36);
    m.position.set(v.x * 1.08, 0.19, 0.14);
    m.rotation.y = (k === 'l' ? 1 : -1) * 0.18;
    squash.add(m);
    outline(m);
    feet[k] = { m, base: m.position.clone() };
  }

  /* 꼬리 */
  const tailG = new Group();
  tailG.position.set(0.22, 0.86, -0.12);
  inner.add(tailG);
  {
    // 2D 꼬리처럼 바깥 위로 열린 곡선. 시작은 몸속 깊이.
    const curve = new CatmullRomCurve3(
      (
        [
          [0, 0, 0],
          [0.45, -0.07, -0.32],
          [0.86, 0.0, -0.72],
          [1.16, 0.3, -0.98],
          [1.34, 0.7, -1.06],
          [1.44, 1.04, -1.14],
          [1.5, 1.26, -1.18],
        ] as const
      ).map(([x, y, z]) => new Vector3(x, y, z)),
    );
    const segs = 64,
      rad = 14,
      geo = new TubeGeometry(curve, segs, 1, rad, false),
      p = geo.attributes.position;
    const c = new Vector3(),
      v = new Vector3();
    for (let i = 0; i <= segs; i++) {
      curve.getPointAt(i / segs, c);
      const r = lerp(0.125, 0.085, i / segs);
      for (let j = 0; j <= rad; j++) {
        const id = i * (rad + 1) + j;
        v.fromBufferAttribute(p, id).sub(c).multiplyScalar(r).add(c);
        p.setXYZ(id, v.x, v.y, v.z);
      }
    }
    const tube = shade(new Mesh(geo, M.hood));
    tailG.add(tube);
    outline(tube);
    const cap0 = shade(new Mesh(glintGeo, M.hood));
    cap0.scale.setScalar(0.125);
    tailG.add(cap0);
    const tip = shade(new Mesh(glintGeo, M.hood));
    tip.scale.setScalar(0.085);
    tip.position.copy(curve.getPoint(1));
    tailG.add(tip);
    outline(tip);
  }

  /* ---------- 상태·갱신 ---------- */
  function applyFace(f: Face3D, mouth: Mouth, blink: number) {
    drawFace({ eye: f.eye, mouth, brow: f.brow, blush: f.blush });
    for (const e of eyeSet) {
      e.sc.visible = f.eye !== 'happy';
      // 2D 눈 크기 비: 크게 9/7.6, 슬픔 6.8/7.6(조금 아래)
      const s = f.eye === 'wide' ? 1.16 : f.eye === 'sad' ? 0.9 : 1;
      e.sc.scale.set(0.158 * s, 0.19 * s, 0.075);
      e.g.position.copy(e.base);
      if (f.eye === 'sad') e.g.position.y -= 0.03;
      // 슬픈 눈은 눈꺼풀이 위에서 조금 내려옴
      const open = f.eye === 'sad' ? -0.95 : -Math.PI / 2;
      e.lid.rotation.x = lerp(open, Math.PI / 2 - 0.02, blink);
      const th = e.lid.rotation.x,
        ca = Math.cos(th),
        sa = Math.sin(th);
      for (const gl of e.glints) {
        const d = gl.userData.dir as Vector3;
        gl.visible = d.y * ca + d.z * sa < -0.04;
      }
      e.lash.visible = e.lid.rotation.x > -1.2;
    }
  }

  function applyPose(p: Pose, T: number, still: boolean, tilt: number) {
    root.position.y = p.y;
    const sq = p.sq;
    squash.scale.set(1 - sq * 0.55, 1 + sq, 1 - sq * 0.55);
    // 갸웃(표정·행동): 2D rotate(-10deg)처럼 화면에서 왼쪽(반시계)으로
    body.rotation.set(p.rx, p.ry, p.rz + 0.17 * tilt);
    placePaw(paws.l, p.pl, still ? 0 : 0.012 * Math.sin(T * 2));
    placePaw(paws.r, p.pr, still ? 0 : 0.012 * Math.sin(T * 2 + 1.2));
    placeSleeve(paws.l);
    placeSleeve(paws.r);
    for (const [k, arr] of [
      ['l', p.fl],
      ['r', p.fr],
    ] as const) {
      const f = feet[k];
      f.m.position.set(f.base.x * (1 + 0.9 * arr[0]), f.base.y + arr[0], f.base.z + arr[1]);
    }
    for (const e of ears)
      e.eg.rotation.z = -e.sx * (0.36 + p.ear + (e.sx > 0 ? 0.08 : -0.04) * tilt);
    // 꼬리: 몸 쪽(+z 회전)으로는 조금만 → 끝과 등 사이가 늘 떨어짐
    const tz = (still ? 0 : 0.08 * Math.sin(T * 2.4)) + p.tail * 0.4;
    tailG.rotation.set(0, still ? 0 : 0.1 * Math.sin(T * 1.3), Math.min(0.1, Math.max(-0.35, tz)));
  }

  applyPose(zeroPose(), 0, true, 0);

  let disposed = false;
  return {
    root,
    applyPose,
    applyFace,
    /** 도형·재질·그림을 각각 한 번씩만 해제. 두 번 불러도 안전 */
    dispose() {
      if (disposed) return;
      disposed = true;
      const geos = new Set<BufferGeometry>(),
        mats = new Set<Material>(),
        texs = new Set<Texture>([...Object.values(tex), faceTex]);
      root.traverse((o: Object3D) => {
        const m = o as Mesh;
        if (m.geometry) geos.add(m.geometry);
        if (m.material) for (const x of ([] as Material[]).concat(m.material)) mats.add(x);
      });
      geos.forEach((g) => g.dispose());
      mats.forEach((m) => m.dispose());
      texs.forEach((t) => t.dispose());
      root.removeFromParent();
    },
  };
}
