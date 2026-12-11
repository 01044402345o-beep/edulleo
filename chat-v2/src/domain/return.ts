/**
 * 돌아옴 처리와 도착 확인 (chat/prd.md C6, 7.2, task CH3.4 → chat-v2 V5·V8: 대상 = 정류장 또는 가게).
 *
 * 복귀 처리는 handleReturn 한 곳. 부르는 곳: visibilitychange(visible), pageshow(bfcache 포함), 앱 첫 실행.
 * C6을 여는 조건(모두): 화면이 보임 · 유효한 가는 중 기록(아는 장소, 연 지 5초~6시간) · handledAt 없음.
 * 열 때 handledAt을 남겨 같은 복귀에 이벤트가 둘 와도 한 번만. 6시간이 넘은 기록은 지움.
 *
 * 도착용 위치(코스 추천용과 옵션 분리): 권한이 지금 granted일 때만(Permissions API 미지원이면 건너뜀 —
 * 권한 창을 새로 띄우지 않음) 새 측정(maximumAge 0·고정밀·8초). 정확도 50m 이하이고 거리 150m 이하면 도착.
 */
import { useEffect, useLayoutEffect, useRef } from 'react';
import { useNavigate } from 'react-router-dom';
import type { StoreApi } from 'zustand';
import { chatStore, type ChatState } from '../store/chatStore';
import { haversineKm, type LatLng } from '../subway/geo';
import { arrivePath, parseTarget } from '../subway/target';

export const MIN_AWAY_MS = 5_000;
export const MAX_AWAY_MS = 6 * 60 * 60 * 1000;
/** 도착 기준 (PRD 6장 — 현장에서 조정하는 상수) */
export const ARRIVE_M = 150;
export const ARRIVE_ACCURACY_M = 50;
export const ARRIVE_TIMEOUT_MS = 8_000;
/** 자동 도착 뒤 다음 화면(C7·C7b)까지 */
export const ARRIVED_NEXT_MS = 1_500;

export type ReturnDeps = {
  doc?: Pick<Document, 'visibilityState'>;
  now?: () => number;
  store?: StoreApi<ChatState>;
  go: (path: string) => void;
};

/** 조건이 맞으면 C6을 열고 true */
export function handleReturn({
  doc = document,
  now = Date.now,
  store = chatStore,
  go,
}: ReturnDeps): boolean {
  if (doc.visibilityState !== 'visible') return false;
  const p = store.getState().pending;
  const target = p ? parseTarget(p.target) : null;
  if (!p || !target) return false;
  if (p.handledAt !== undefined) return false;
  const away = now() - p.openedAt;
  if (away > MAX_AWAY_MS) {
    store.getState().clearPending();
    return false;
  }
  if (away < MIN_AWAY_MS) return false; // 링크를 누른 직후의 깜빡임
  store.getState().handlePending();
  go(arrivePath(target));
  return true;
}

/**
 * [I'm back] (수동): 5초 규칙 없이 handledAt만 확인(PRD C6). 이 장소의 처리 전 기록이면 처리 표시 후 C6.
 * C5는 이 조건일 때만 버튼을 보임(canGoBack).
 */
export function canGoBack(target: string, store: StoreApi<ChatState> = chatStore): boolean {
  const p = store.getState().pending;
  return !!p && p.target === target && p.handledAt === undefined;
}

export function manualBack(
  target: string,
  { store = chatStore, go }: Pick<ReturnDeps, 'store' | 'go'>,
): boolean {
  const t = parseTarget(target);
  if (!t || !canGoBack(target, store)) return false;
  store.getState().handlePending();
  go(arrivePath(t));
  return true;
}

/** 앱에서 한 번: 첫 실행 + visibilitychange(visible) + pageshow. 라우터 안에서 씀 */
export function useReturnWatch(): void {
  const navigate = useNavigate();
  // navigate는 주소가 바뀔 때마다 새 함수 — 그때마다 다시 확인하지 않도록 ref로(화면 이동은 복귀가 아님)
  const nav = useRef(navigate);
  useLayoutEffect(() => {
    nav.current = navigate;
  });
  useEffect(() => {
    const go = (path: string) => nav.current(path);
    const check = () => handleReturn({ go });
    const onVis = () => {
      if (document.visibilityState === 'visible') check();
    };
    check(); // 첫 실행(새로 불러온 경우 저장된 기록으로)
    document.addEventListener('visibilitychange', onVis);
    window.addEventListener('pageshow', check);
    return () => {
      document.removeEventListener('visibilitychange', onVis);
      window.removeEventListener('pageshow', check);
    };
  }, []);
}

// ── 도착용 위치 ──
type PermLike = Pick<Permissions, 'query'>;
type GeoLike = Pick<Geolocation, 'getCurrentPosition'>;

/** 위치 권한이 지금 granted인지. 미지원·오류면 false(묻지 않음) */
export async function locationGranted(
  // null = 미지원(시험용). 주지 않으면 navigator.permissions
  perms: PermLike | null | undefined = typeof navigator === 'undefined'
    ? undefined
    : navigator.permissions,
): Promise<boolean> {
  if (!perms?.query) return false;
  try {
    const s = await perms.query({ name: 'geolocation' as PermissionName });
    return s.state === 'granted';
  } catch {
    return false;
  }
}

export type ArrivalCheck = 'here' | 'unsure';

/** 새 측정 한 번. 정확도 ≤50m이고 거리 ≤150m면 here, 그 밖(멂·정확도 낮음·실패·8초 초과)은 unsure */
export function measureArrival(
  target: LatLng,
  geo: GeoLike | null | undefined = typeof navigator === 'undefined'
    ? undefined
    : navigator.geolocation,
): Promise<ArrivalCheck> {
  if (!geo) return Promise.resolve('unsure');
  return new Promise((resolve) => {
    let done = false;
    const finish = (r: ArrivalCheck) => {
      if (done) return;
      done = true;
      clearTimeout(timer);
      resolve(r);
    };
    const timer = setTimeout(() => finish('unsure'), ARRIVE_TIMEOUT_MS);
    try {
      geo.getCurrentPosition(
        (p) => {
          const m = haversineKm({ lat: p.coords.latitude, lng: p.coords.longitude }, target) * 1000;
          finish(p.coords.accuracy <= ARRIVE_ACCURACY_M && m <= ARRIVE_M ? 'here' : 'unsure');
        },
        () => finish('unsure'),
        { enableHighAccuracy: true, maximumAge: 0, timeout: ARRIVE_TIMEOUT_MS },
      );
    } catch {
      finish('unsure');
    }
  });
}

/** 권한이 granted일 때만 측정. 아니면 위치를 요청하지 않고 unsure */
export async function checkArrival(
  target: LatLng,
  deps: { perms?: PermLike | null; geo?: GeoLike | null } = {},
): Promise<ArrivalCheck> {
  if (!(await locationGranted(deps.perms))) return 'unsure';
  return measureArrival(target, deps.geo);
}
