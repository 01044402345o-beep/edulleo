/**
 * 3D 핀냥 관리 (task CV3.2) — 첫 화면 조각에 들어가므로 three를 가져오지 않습니다.
 * - can3D(): 3D를 써도 되는지(WebGL 있음, 시험 환경 아님, 저사양 아님, 앞에서 실패하지 않음).
 * - 그리기(WebGLRenderer)는 앱 전체에 하나: acquire()로 빌리고 release()로 돌려줌. 다른 핀냥이 빌려 쓰는 중이면 2D.
 * - 돌려받은 뒤 GRACE_MS 안에 다음 화면이 빌리면 그대로 다시 씀(화면마다 셰이더를 다시 만들지 않게), 아니면 해제.
 * - 초기화 실패·첫 그리기 실패·연결 끊김·셰이더 실패면 markBroken(): 즉시 해제하고 이번 방문 동안은 계속 2D.
 *   장면이 화면에 붙어 있지 않을 때(떼어 둔 유예 시간) 망가져도 장면이 직접 알려 옴(onBroken, CV3-01).
 * - 만드는 중인 장면은 끝날 때까지 하나를 함께 씀: 유예 시간이 지나도 '해제 예정'만 표시하고,
 *   다 만들어졌을 때 아무도 빌리지 않았으면 그때 해제(CV3-03 — 렌더러가 둘 생기지 않게).
 */
import type { View } from './scene';

export const GRACE_MS = 2500;

type Lease = { readonly id: number };
type Loader = (onBroken: () => void) => Promise<View>;

const defaultLoader: Loader = (onBroken) =>
  import('./scene').then((m) => m.createView({ onBroken }));

let loader: Loader = defaultLoader;
let broken = false;
let owner: Lease | null = null;
let seq = 0;
let view: Promise<View> | null = null;
/** 다 만들어진 장면(view가 끝났을 때만) */
let ready: View | null = null;
/** 유예 시간이 지났지만 아직 만드는 중 → 다 만들어지면 해제 */
let disposeWhenReady = false;
let disposeTimer: ReturnType<typeof setTimeout> | undefined;

type Nav = Navigator & { deviceMemory?: number };

/** 코어 2개 이하 또는 메모리 2GB 이하(알 수 있을 때만)면 저사양 */
export function isLowEnd(nav: Nav | undefined = globalThis.navigator as Nav | undefined): boolean {
  if (!nav) return true;
  const cores = nav.hardwareConcurrency;
  if (typeof cores === 'number' && cores > 0 && cores <= 2) return true;
  const mem = nav.deviceMemory;
  if (typeof mem === 'number' && mem > 0 && mem <= 2) return true;
  return false;
}

export function can3D(): boolean {
  if (broken) return false;
  if (typeof window === 'undefined' || typeof document === 'undefined') return false;
  const nav = globalThis.navigator as Nav | undefined;
  if (!nav || /jsdom/i.test(nav.userAgent)) return false;
  if (typeof window.WebGLRenderingContext === 'undefined') return false;
  return !isLowEnd(nav);
}

export function isBroken() {
  return broken;
}

/** 그리기를 빌림. 3D를 못 쓰거나 다른 핀냥이 쓰는 중이면 null */
export function acquire(): Lease | null {
  if (!can3D() || owner) return null;
  clearTimeout(disposeTimer);
  disposeTimer = undefined;
  disposeWhenReady = false;
  owner = { id: ++seq };
  return owner;
}

export function isOwner(lease: Lease) {
  return owner === lease;
}

/** 3D 조각을 불러 그리기를 만듦(한 번만, 만드는 중이면 그 약속을 함께 씀). 실패하면 2D로 고정 */
export function loadView(): Promise<View> {
  if (broken) return Promise.reject(new Error('3d disabled'));
  if (!view) {
    let p: Promise<View> | null = null;
    // 이 장면이 망가졌다는 알림: 지금 쓰는 장면일 때만(이미 버린 장면의 알림은 무시)
    const onBroken = () => {
      if (p && view === p) markBroken();
    };
    p = loader(onBroken);
    const mine = p;
    view = mine;
    mine.then(
      (v) => {
        if (view !== mine) {
          v.dispose(); // 만드는 동안 버려짐(markBroken 등)
          return;
        }
        ready = v;
        if (disposeWhenReady && !owner) disposeView();
      },
      () => {
        if (view === mine) markBroken();
      },
    );
  }
  return view;
}

/** 돌려줌. 잠시 뒤에도 아무도 빌리지 않으면 해제(만드는 중이면 다 만든 뒤) */
export function release(lease: Lease) {
  if (owner !== lease) return;
  owner = null;
  clearTimeout(disposeTimer);
  disposeTimer = setTimeout(() => {
    disposeTimer = undefined;
    if (owner) return;
    if (ready || !view) disposeView();
    else disposeWhenReady = true;
  }, GRACE_MS);
}

export function markBroken() {
  broken = true;
  disposeView();
}

function disposeView() {
  clearTimeout(disposeTimer);
  disposeTimer = undefined;
  disposeWhenReady = false;
  const v = ready;
  ready = null;
  view = null; // 만드는 중이었다면 끝날 때 then에서 해제
  v?.dispose();
}

/** 시험용: 3D 조각 대신 가짜 그리기, 상태 초기화 */
export function __resetForTest(l: Loader | null = null) {
  disposeView();
  loader = l ?? defaultLoader;
  broken = false;
  owner = null;
  disposeWhenReady = false;
}
