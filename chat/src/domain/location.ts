/**
 * 위치 — 코스 추천용 (chat/prd.md C2·4.3·6장, task CH3.1).
 * - [Use my location]을 누를 때만 요청: 정확도 높음 끔, 10초 제한, 5분 이내 값 재사용(3km 판정이라 대략이면 충분).
 * - 하버사인 직선거리. 코스별 거리 = 출발점과 정류장 중 가장 가까운 곳.
 * - 좌표는 저장하지 않음(이 모듈의 메모리에만, 5분).
 * - 시연용: "대전에 있다고 치기" 또는 주소 `?demo=1` → 대전역(코스 출발점) 좌표, 화면에 "Demo location" 알약.
 */
import { useSyncExternalStore } from 'react';
import { courses, getPlace, type ContentCourse } from '../shared/data';

export type LatLng = { lat: number; lng: number };

/** 가까움 기준 (PRD 6장 — 현장에서 조정하는 상수) */
export const NEAR_KM = 3;
export const LOCATE_TIMEOUT_MS = 10_000;
export const REUSE_MS = 5 * 60 * 1000;
/**
 * "출발점까지 약 ○분(직선 기준)" 계산용 걷는 빠르기(분당 m). 직선거리라 실제보다 짧게 나오는 대략값임을 화면 글에 밝힘.
 * 현장에서 조정하는 상수.
 */
export const WALK_M_PER_MIN = 70;

const R_KM = 6371;
export function haversineKm(a: LatLng, b: LatLng): number {
  const rad = (d: number) => (d * Math.PI) / 180;
  const dLat = rad(b.lat - a.lat);
  const dLng = rad(b.lng - a.lng);
  const h =
    Math.sin(dLat / 2) ** 2 + Math.cos(rad(a.lat)) * Math.cos(rad(b.lat)) * Math.sin(dLng / 2) ** 2;
  return 2 * R_KM * Math.asin(Math.min(1, Math.sqrt(h)));
}

export type CourseDistance = {
  courseId: string;
  /** 출발점·정류장 중 가장 가까운 곳까지(km) */
  km: number;
  /** 출발점까지(km) */
  startKm: number;
};

function points(c: ContentCourse): LatLng[] {
  return [c.start.geo, ...c.stops.map((id) => getPlace(id)?.geo).filter((g): g is LatLng => !!g)];
}

export function courseDistances(
  pos: LatLng,
  list: readonly ContentCourse[] = courses,
): CourseDistance[] {
  return list.map((c) => ({
    courseId: c.id,
    km: Math.min(...points(c).map((p) => haversineKm(pos, p))),
    startKm: haversineKm(pos, c.start.geo),
  }));
}

export type Nearness =
  | { kind: 'near'; near: CourseDistance[]; farther: CourseDistance[] }
  | { kind: 'far'; all: CourseDistance[] };

/** 가까운 코스(3km 이내)를 위에, 나머지는 "A bit farther". 모두 멀면 'far'. 각 묶음은 가까운 순 */
export function classify(pos: LatLng, list: readonly ContentCourse[] = courses): Nearness {
  const d = courseDistances(pos, list).sort((a, b) => a.km - b.km);
  const near = d.filter((x) => x.km <= NEAR_KM);
  if (near.length === 0) return { kind: 'far', all: d };
  return { kind: 'near', near, farther: d.filter((x) => x.km > NEAR_KM) };
}

/** 출발점까지 걷는 시간(분, 직선 기준) — 1분 미만은 1분 */
export function walkMinutes(km: number): number {
  return Math.max(1, Math.round((km * 1000) / WALK_M_PER_MIN));
}

// ── 위치 요청 ──
export type LocateResult = { kind: 'pos'; pos: LatLng } | { kind: 'denied' } | { kind: 'fail' };

type GeoLike = Pick<Geolocation, 'getCurrentPosition'>;
let cache: { pos: LatLng; at: number } | null = null;

// 위치를 거절했는지(이 세션, 메모리) — 거절하면 다시 묻지 않음. ⋯ 메뉴의 "위치 다시 시도"로만 풂(PRD 6장)
let denied = false;
const deniedSubs = new Set<() => void>();
const setDenied = (v: boolean) => {
  denied = v;
  deniedSubs.forEach((f) => f());
};
export const isLocationDenied = () => denied;
/** ⋯ 메뉴 "위치 다시 시도" */
export const retryLocation = () => setDenied(false);
export function useLocationDenied(): boolean {
  return useSyncExternalStore(
    (f) => {
      deniedSubs.add(f);
      return () => deniedSubs.delete(f);
    },
    () => denied,
  );
}

/**
 * 현재 위치 한 번. 거절 → denied, 미지원·오류·10초 초과 → fail. 5분 안에 받은 값이 있으면 그대로.
 * 결과는 정확히 한 번(늦게 온 응답은 무시).
 */
export function locate(
  geo: GeoLike | undefined = typeof navigator === 'undefined' ? undefined : navigator.geolocation,
  now: () => number = Date.now,
): Promise<LocateResult> {
  if (cache && now() - cache.at <= REUSE_MS)
    return Promise.resolve({ kind: 'pos', pos: cache.pos });
  if (!geo) return Promise.resolve({ kind: 'fail' });
  return new Promise((resolve) => {
    let done = false;
    const finish = (r: LocateResult) => {
      if (done) return;
      done = true;
      clearTimeout(timer);
      resolve(r);
    };
    const timer = setTimeout(() => finish({ kind: 'fail' }), LOCATE_TIMEOUT_MS);
    try {
      geo.getCurrentPosition(
        (p) => {
          const pos = { lat: p.coords.latitude, lng: p.coords.longitude };
          if (!done) cache = { pos, at: now() };
          finish({ kind: 'pos', pos });
        },
        (e) => {
          if (e.code === 1 && !done) setDenied(true);
          finish({ kind: e.code === 1 ? 'denied' : 'fail' });
        },
        { enableHighAccuracy: false, timeout: LOCATE_TIMEOUT_MS, maximumAge: REUSE_MS },
      );
    } catch {
      finish({ kind: 'fail' });
    }
  });
}

// ── 시연용 위치 ──
/** 대전역 (두 코스의 출발점) */
export const DEMO_POS: LatLng = courses[0].start.geo;

let demo = false;
const subs = new Set<() => void>();
export function setDemo(on: boolean): void {
  demo = on;
  subs.forEach((f) => f());
}
export const isDemo = () => demo;
export function useDemo(): boolean {
  return useSyncExternalStore(
    (f) => {
      subs.add(f);
      return () => subs.delete(f);
    },
    () => demo,
  );
}
/** 주소에 `?demo=1`이 있으면 시연용 위치 */
export function demoFromUrl(
  search: string = typeof location === 'undefined' ? '' : location.search,
) {
  return new URLSearchParams(search).get('demo') === '1';
}

/** 시험용 */
export function resetLocation(): void {
  cache = null;
  demo = false;
  subs.forEach((f) => f());
  setDenied(false);
}
