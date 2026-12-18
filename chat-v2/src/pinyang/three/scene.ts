/**
 * 핀냥 3D 장면 (task CV3.1·CV3.2) — 시험판 `game/pinyang3d/js/main.js`의 장면·빛·카메라·화면 맞춤·정리를 옮김.
 * 이 파일은 동적 import로만 불러 별도 조각이 됩니다(첫 화면 무게 그대로).
 * - 그리기 하나(WebGLRenderer 1개)를 앱 전체가 빌려 씀: attach(자리) → detach → (잠시 뒤) dispose. 관리는 host.ts.
 * - 픽셀 비율 최대 2, 작은 화면(220px 미만)은 실시간 그림자 계산 끔, 탭 숨김·paused면 그리기 멈춤.
 * - 정지(움직임 줄이기)는 바뀐 것이 있을 때만 그림. 연결이 끊기면 onLost → 앱은 2D로 바꾸고 다시 3D를 쓰지 않음.
 * - 카메라는 2D 그림(viewBox 20 0 180 206, 위로 12% 여유)과 같은 자리에 오게 맞추고,
 *   손·꼬리가 상자 밖으로 나가면 보이는 부품의 경계 상자로 가로 이동·뒤로 물림(시험판 R4-01과 같은 방식).
 */
import {
  Box3,
  CanvasTexture,
  DirectionalLight,
  HemisphereLight,
  Mesh,
  MeshBasicMaterial,
  MathUtils,
  NeutralToneMapping,
  Object3D,
  PCFSoftShadowMap,
  PerspectiveCamera,
  PlaneGeometry,
  PMREMGenerator,
  Scene,
  SRGBColorSpace,
  Vector3,
  WebGLRenderer,
} from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import type { CssAct } from '../actions';
import type { Face, Mouth } from '../faces';
import {
  ACTIONS3D,
  buildPinyang,
  lerpPose,
  smooth,
  zeroPose,
  type Act3D,
  type Pose,
} from './character';
import { ACT_3D, face3D, nextActOnNone, shownMouth } from './mapping';

export type ViewState = {
  face: Face;
  mouth?: Mouth;
  act: CssAct;
  actKey: number;
  reduce: boolean;
  paused: boolean;
};

export type View = {
  /** 캔버스를 자리(host)에 붙이고 그리기 시작. 첫 그림이 그려지면 끝나는 약속을 돌려줌 */
  attach(host: HTMLElement, onLost: () => void): Promise<void>;
  /** 자리에서 떼고 멈춤(자원은 그대로 — 다음 화면이 바로 다시 씀) */
  detach(): void;
  update(s: ViewState): void;
  /** 모든 자원 해제. 두 번 불러도 안전 */
  dispose(): void;
  /** 시험·점검용: 지금 3D 행동·기울기·깜빡임·그린 횟수 */
  inspect(): { act: string; actE: number; tilt: number; blink: number; renders: number };
};

export type ViewOptions = {
  /**
   * 장면을 더 쓸 수 없게 됨(연결 끊김·셰이더 실패). 화면에 붙어 있지 않을 때도 부름(CV3-01) —
   * 관리 모듈이 바로 해제하고 이번 방문을 2D로 고정.
   */
  onBroken?: (e: Error) => void;
};

/** 2D 상자 위로 3D 캔버스가 더 올라가는 비율(점프 때 귀가 잘리지 않게). CSS .py-gl의 top과 같아야 함 */
export const TOP_EXTRA = 0.12;
const FOV = 28;
const VB = { x: 20, y: 0, w: 180, h: 206 };
const W = (sx: number) => (sx - 100) / 50;
const H = (sy: number) => (196 - sy) / 50;
const HALF_W = (W(VB.x + VB.w) - W(VB.x)) / 2;
const CX = (W(VB.x + VB.w) + W(VB.x)) / 2;
const TOP = H(VB.y - VB.h * TOP_EXTRA);
const BOTTOM = H(VB.y + VB.h);
const HALF_H = (TOP - BOTTOM) / 2;
const CY = (TOP + BOTTOM) / 2;

export async function createView(opts: ViewOptions = {}): Promise<View> {
  const renderer = new WebGLRenderer({ antialias: true, alpha: true });
  if (!renderer.getContext()) throw new Error('no webgl');
  /** 한 번 망가지면(연결 끊김·셰이더 실패) 영구히 기록 — 다시 붙여도 성공으로 보지 않음 (CV3-01·02) */
  let broken: Error | null = null;
  // 셰이더 연결 실패는 예외 없이 콘솔에만 나올 수 있어 직접 기록 (CV3-02)
  renderer.debug.checkShaderErrors = true;
  renderer.debug.onShaderError = (gl, program) => {
    broken ??= new Error('shader error');
    console.error('3D 핀냥 셰이더 오류:', gl.getProgramInfoLog(program));
  };
  const health = () => {
    if (!broken && renderer.getContext().isContextLost()) broken = new Error('webgl context lost');
    if (broken) throw broken;
  };
  const ac = new AbortController();
  const cleanups: (() => void)[] = [];
  cleanups.push(() => {
    renderer.setAnimationLoop(null);
    renderer.dispose();
    renderer.forceContextLoss();
    renderer.domElement.remove();
  });
  let disposed = false;
  const dispose = () => {
    if (disposed) return;
    disposed = true;
    ac.abort(); // 연결 끊김 감시를 먼저 풀어 forceContextLoss가 '끊김'으로 보이지 않게
    while (cleanups.length) {
      const f = cleanups.pop()!;
      try {
        f();
      } catch (e) {
        console.error(e);
      }
    }
  };
  try {
    return await init();
  } catch (e) {
    dispose();
    throw e;
  }

  async function init(): Promise<View> {
    const signal = ac.signal;
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    renderer.outputColorSpace = SRGBColorSpace;
    renderer.toneMapping = NeutralToneMapping;
    renderer.toneMappingExposure = 1.0;
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = PCFSoftShadowMap;
    renderer.setClearColor(0x000000, 0);
    const canvas = renderer.domElement;
    canvas.setAttribute('aria-hidden', 'true');

    /* ---------- 장면·빛 ---------- */
    const scene = new Scene();
    const pmrem = new PMREMGenerator(renderer);
    const room = new RoomEnvironment();
    const envRT = pmrem.fromScene(room, 0.04);
    cleanups.push(() => envRT.dispose());
    scene.environment = envRT.texture;
    scene.environmentIntensity = 0.45;
    pmrem.dispose();
    room.traverse((o: Object3D) => {
      const m = o as Mesh;
      m.geometry?.dispose();
      for (const x of [m.material].flat()) x?.dispose();
    });

    scene.add(new HemisphereLight(0xffffff, 0xc4d2ec, 0.85));
    const key = new DirectionalLight(0xfff2e4, 2.5);
    key.position.set(2.2, 8.5, 5);
    key.target.position.set(0, 1.8, 0);
    key.castShadow = true;
    key.shadow.mapSize.set(1024, 1024);
    Object.assign(key.shadow.camera, {
      left: -2.6,
      right: 2.6,
      top: 2.8,
      bottom: -2.4,
      near: 1,
      far: 16,
    });
    key.shadow.bias = -0.0004;
    key.shadow.normalBias = 0.025;
    key.shadow.radius = 5;
    scene.add(key, key.target);
    cleanups.push(() => key.shadow.map?.dispose());
    const fill = new DirectionalLight(0xdce6ff, 0.7);
    fill.position.set(-5, 2.5, 3);
    const rim = new DirectionalLight(0xcfe0ff, 2.2);
    rim.position.set(-3, 4.5, -5);
    const rim2 = new DirectionalLight(0xffe6cc, 1.0);
    rim2.position.set(4, 3, -4);
    scene.add(fill, rim, rim2);

    // 바닥: 발밑 부드러운 접촉 그림자. 바닥에 떨어지는 실시간 그림자는 캔버스 가장자리에서 잘려 보여 뺌
    // (실시간 그림자는 몸에 지는 그림자에만 씀)
    const blobCanvas = document.createElement('canvas');
    blobCanvas.width = blobCanvas.height = 128;
    {
      const g = blobCanvas.getContext('2d');
      if (!g) throw new Error('2d canvas unavailable');
      const r = g.createRadialGradient(64, 64, 0, 64, 64, 64);
      r.addColorStop(0, 'rgba(11,31,77,.42)');
      r.addColorStop(0.5, 'rgba(11,31,77,.18)');
      r.addColorStop(1, 'rgba(11,31,77,0)');
      g.fillStyle = r;
      g.fillRect(0, 0, 128, 128);
    }
    const blobTex = new CanvasTexture(blobCanvas);
    const blobMat = new MeshBasicMaterial({ map: blobTex, transparent: true, depthWrite: false });
    const blob = new Mesh(new PlaneGeometry(1, 1), blobMat);
    blob.rotation.x = -Math.PI / 2;
    blob.position.y = 0.003;
    blob.scale.set(2.2, 1.5, 1);
    scene.add(blob);
    cleanups.push(() => {
      blob.geometry.dispose();
      blobMat.dispose();
      blobTex.dispose();
    });

    /* ---------- 핀냥 ---------- */
    const py = buildPinyang();
    cleanups.push(() => py.dispose());
    scene.add(py.root);

    /* ---------- 카메라: 2D 그림 자리에 맞춤 + 넘치면 보정 ---------- */
    const camera = new PerspectiveCamera(FOV, 1, 0.1, 60);
    const T = Math.tan(MathUtils.degToRad(FOV / 2));
    const EL = 0.05;
    let camLift = 0,
      fitX = 0,
      fitD = 1;
    function placeBase(aspect: number, sx: number, ds: number) {
      const D = Math.max(HALF_H / T, HALF_W / (T * aspect)) * ds;
      const tx = CX + sx,
        ty = CY + camLift;
      camera.position.set(tx, ty + Math.sin(EL) * D, Math.cos(EL) * D);
      camera.lookAt(tx, ty, 0);
      camera.updateMatrixWorld();
      return D * T * aspect; // 화면 가로 반폭(월드 단위)
    }
    const fitPts: Vector3[] = [],
      _bx = new Box3(),
      _v = new Vector3();
    function gatherPts() {
      let n = 0;
      py.root.updateMatrixWorld(true);
      const walk = (o: Object3D) => {
        if (!o.visible) return;
        const m = o as Mesh;
        if (m.isMesh && !(o as { isInstancedMesh?: boolean }).isInstancedMesh && m.geometry) {
          if (!m.geometry.boundingBox) m.geometry.computeBoundingBox();
          _bx.copy(m.geometry.boundingBox!);
          for (let i = 0; i < 8; i++) {
            const p = fitPts[n] || (fitPts[n] = new Vector3());
            p.set(
              i & 1 ? _bx.max.x : _bx.min.x,
              i & 2 ? _bx.max.y : _bx.min.y,
              i & 4 ? _bx.max.z : _bx.min.z,
            ).applyMatrix4(o.matrixWorld);
            n++;
          }
        }
        for (const c of o.children) walk(c);
      };
      walk(py.root);
      return n;
    }
    /** 보이는 몸·손의 좌우 끝이 8px 여백 밖이면 그만큼만 가로로 옮기고, 그래도 넓으면 뒤로 물림 */
    function placeCamera(aspect: number, pxW: number) {
      const n = gatherPts(),
        lim = 1 - 16 / Math.max(64, pxW);
      let sx = 0,
        ds = 1;
      for (let it = 0; it < 4; it++) {
        const half = placeBase(aspect, sx, ds);
        let lo = Infinity,
          hi = -Infinity;
        for (let i = 0; i < n; i++) {
          const x = _v.copy(fitPts[i]).project(camera).x;
          if (x < lo) lo = x;
          if (x > hi) hi = x;
        }
        if (hi - lo > 2 * lim) {
          ds *= ((hi - lo) / (2 * lim)) * 1.01;
          continue;
        }
        const over = hi > lim ? hi - lim : lo < -lim ? lo + lim : 0;
        if (Math.abs(over) < 1e-4) break;
        sx += over * half * 1.02;
      }
      fitX = sx;
      fitD = ds;
      placeBase(aspect, fitX, fitD);
    }

    /* ---------- 상태 ---------- */
    type Run = {
      face: Face;
      mouth?: Mouth;
      css: CssAct;
      actKey: number;
      act: Act3D;
      actE: number;
      from: Pose;
      blendT: number;
      blendDur: number;
      last: Pose;
      reduce: boolean;
      paused: boolean;
      T: number;
      tilt: number;
      /** 새 자리에 붙은 뒤 첫 그림 전: 기울기·깜빡임을 이어받지 않게 (CV3-06) */
      fresh: boolean;
    };
    const st: Run = {
      face: 'idle',
      css: 'none',
      actKey: 0,
      act: 'idle',
      actE: 0,
      from: zeroPose(),
      blendT: 1,
      blendDur: 0.25,
      last: zeroPose(),
      reduce: false,
      paused: false,
      T: 0,
      tilt: 0,
      fresh: true,
    };
    let dirty = true,
      started = false;
    function doAct(a: Act3D, blend = !st.reduce) {
      st.from = st.last;
      st.act = a;
      st.actE = 0;
      st.blendDur = blend ? 0.25 : 0;
      st.blendT = blend ? 0 : 1;
      dirty = true;
    }
    const tiltTarget = () => (face3D(st.face).tilt || st.act === 'tilt' ? 1 : 0);

    /**
     * props 반영. 값이 실제로 바뀔 때만 다시 그림(CV3-05).
     * 행동(CV3-04): 새 actKey = 새 명령 → none이어도(걱정·말하기 등) 하던 행동을 끊고 가만히로.
     * 같은 actKey에서 none으로 바뀜 = 2D 타이머 종료 → 한 번 하는 행동은 끝까지(3D 길이가 2D보다 김, mapping.ts).
     */
    function update(s: ViewState) {
      let changed = s.face !== st.face || s.mouth !== st.mouth;
      st.face = s.face;
      st.mouth = s.mouth;
      const reduceChanged = s.reduce !== st.reduce;
      st.reduce = s.reduce;
      if (s.act !== st.css || s.actKey !== st.actKey || !started) {
        const newCommand = !started || s.actKey !== st.actKey;
        st.css = s.act;
        st.actKey = s.actKey;
        const next = s.act !== 'none' ? ACT_3D[s.act] : newCommand ? 'idle' : nextActOnNone(st.act);
        if (next) doAct(next, started && !st.reduce);
        started = true;
      } else if (reduceChanged) {
        // 설정만 바뀜: 행동·경과 시간은 그대로(다시 시작하지 않음), 자세 전환만 끝냄 (CV3-R2-01)
        st.blendDur = 0;
        st.blendT = 1;
      }
      if (reduceChanged) changed = true;
      if (s.paused !== st.paused) {
        st.paused = s.paused;
        sync();
      }
      if (changed) dirty = true;
    }

    /* ---------- 그림자: 화면이 작으면(220px 미만) 실시간 그림자 계산 끔 ---------- */
    let small = false;
    function applyShadow() {
      key.castShadow = !small;
      dirty = true;
    }

    let host: HTMLElement | null = null;
    let onLost: (() => void) | null = null;
    let ro: ResizeObserver | null = null;
    let firstFrame: { resolve: () => void; reject: (e: unknown) => void } | null = null;
    function resize() {
      if (!host) return;
      const w = host.clientWidth,
        h = host.clientHeight;
      if (!w || !h) return;
      renderer.setSize(w, h, false);
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
      const s = Math.min(w, h) < 220;
      if (s !== small) {
        small = s;
        applyShadow();
      }
      dirty = true;
    }

    /* ---------- 매 프레임 ---------- */
    let nextBlink = 2.2,
      blinkT = -1,
      renders = 0,
      lastNow = performance.now();
    function frame(now: number) {
      const dt = Math.min(Math.max(0, (now - lastNow) / 1000), 0.05);
      lastNow = now;
      const still = st.reduce;
      st.T += dt;
      st.actE += dt;
      st.blendT += dt;
      const A = ACTIONS3D[st.act];
      if (!('loop' in A && A.loop) && st.actE >= A.dur) doAct('idle'); // 한 번 하는 행동이 끝나면 가만히로
      const tt = tiltTarget();
      if (st.fresh) {
        // 재사용한 장면: 직전 화면의 기울기·감던 눈을 이어받지 않음 (CV3-06)
        st.fresh = false;
        st.tilt = tt;
        blinkT = -1;
        nextBlink = st.T + 2.2 + Math.random() * 2.8;
        dirty = true;
      }
      if (still) st.tilt = tt;
      else if (Math.abs(st.tilt - tt) > 1e-3) {
        st.tilt += (tt - st.tilt) * (1 - Math.exp(-dt * 9));
        dirty = true;
      } else st.tilt = tt;
      if (still && !dirty) return; // 정지: 바뀐 것이 없으면 자세 계산도 하지 않음
      const A2 = ACTIONS3D[st.act];
      const loop = 'loop' in A2 && A2.loop;
      let pose: Pose;
      if (still) pose = loop ? A2.fn(0, 10, 0) : A2.fn(0.5, A2.dur * 0.5, 0);
      else pose = A2.fn(loop ? (st.actE / A2.dur) % 1 : Math.min(1, st.actE / A2.dur), st.actE, 1);
      if (st.blendT < st.blendDur) {
        pose = lerpPose(st.from, pose, smooth(st.blendT / st.blendDur));
        dirty = true;
      }
      if (!still) {
        pose.sq += 0.014 * Math.sin(st.T * 2.1);
        pose.ear += 0.02 * Math.sin(st.T * 2.1 + 0.6);
      }
      st.last = pose;
      dirty = false;
      py.applyPose(pose, st.T, still, st.tilt);

      const f = face3D(st.face);
      if (!still && f.eye !== 'happy') {
        if (st.T > nextBlink && blinkT < 0) blinkT = 0;
        if (blinkT >= 0) {
          blinkT += dt;
          if (blinkT > 0.16) {
            blinkT = -1;
            nextBlink = st.T + 2.2 + Math.random() * 2.8;
          }
        }
      } else blinkT = -1;
      py.applyFace(
        f,
        shownMouth(st.face, st.mouth),
        blinkT >= 0 ? Math.sin((blinkT / 0.16) * Math.PI) : 0,
      );

      camLift = pose.y * 0.3;
      placeCamera(camera.aspect, host?.clientWidth ?? 300);
      blob.scale.set(2.2 - pose.y * 0.8, 1.5 - pose.y * 0.5, 1);
      blobMat.opacity = 1 - pose.y * 0.6;

      renderer.render(scene, camera);
      renders++;
      health(); // 연결 끊김·셰이더 실패면 예외 → 첫 그림이면 거부, 이후면 2D로 (CV3-01·02)
      if (firstFrame) {
        const r = firstFrame;
        firstFrame = null;
        r.resolve();
      }
    }
    /** 장면을 더 쓸 수 없음: 멈추고, 첫 그림을 기다리면 거부, 붙어 있으면 그 화면에, 언제나 관리 모듈에 알림 */
    function breakDown(e: unknown) {
      broken ??= e instanceof Error ? e : new Error(String(e));
      renderer.setAnimationLoop(null);
      const r = firstFrame;
      firstFrame = null;
      if (r) r.reject(broken);
      else {
        console.error(broken);
        onLost?.();
      }
      opts.onBroken?.(broken);
    }
    function tick(now: number) {
      try {
        frame(now);
      } catch (e) {
        breakDown(e);
      }
    }

    /* ---------- 자리·화면 숨김에 따라 그리기 켜고 끄기 ---------- */
    function sync() {
      if (!disposed && host && !st.paused && document.visibilityState === 'visible') {
        lastNow = performance.now();
        dirty = true;
        renderer.setAnimationLoop(tick);
      } else renderer.setAnimationLoop(null);
    }
    document.addEventListener('visibilitychange', sync, { signal });
    canvas.addEventListener(
      'webglcontextlost',
      (e) => {
        // 떼어 둔(소유자 없는) 동안에도 기록하고 알림 (CV3-01)
        e.preventDefault();
        breakDown(new Error('webgl context lost'));
      },
      { signal },
    );

    // 셰이더를 미리(가능하면 병렬로) 준비해 첫 그림에서 멈칫하지 않게
    camera.aspect = HALF_W / HALF_H;
    camera.updateProjectionMatrix();
    placeBase(camera.aspect, 0, 1);
    await renderer.compileAsync(scene, camera);
    if (disposed) throw new Error('disposed');
    health(); // 컴파일 중 연결 끊김·셰이더 실패 (CV3-01·02)

    function detach() {
      renderer.setAnimationLoop(null);
      ro?.disconnect();
      ro = null;
      canvas.remove();
      host = null;
      onLost = null;
      if (firstFrame) {
        firstFrame.reject(new Error('detached'));
        firstFrame = null;
      }
    }
    cleanups.push(detach);

    return {
      attach(el, lost) {
        if (disposed) return Promise.reject(new Error('disposed'));
        if (broken || renderer.getContext().isContextLost())
          return Promise.reject(broken ?? new Error('webgl context lost')); // CV3-01
        detach();
        host = el;
        onLost = lost;
        started = false; // 새 자리: 첫 상태는 전환 없이
        st.fresh = true;
        dirty = true;
        st.from = st.last = zeroPose();
        el.appendChild(canvas);
        ro = new ResizeObserver(resize);
        ro.observe(el);
        resize();
        const p = new Promise<void>((resolve, reject) => {
          firstFrame = { resolve, reject };
        });
        sync();
        return p;
      },
      detach,
      update,
      dispose,
      inspect: () => ({ act: st.act, actE: st.actE, tilt: st.tilt, blink: blinkT, renders }),
    };
  }
}
