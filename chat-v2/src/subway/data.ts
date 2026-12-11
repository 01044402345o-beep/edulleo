/**
 * 지하철 노선·코스·가게 데이터 (chat-v2/prd.md 3장, task CV0.2).
 * 원본: data-src/*.json → scripts/build-data.mjs → src/data/*.json
 */
import line1Json from '../data/line1.json';
import routesJson from '../data/routes.json';
import shopsJson from '../data/shops.json';
import { haversineKm, type LatLng } from './geo';
import type { ChatLang } from '../shared/lang';

export type StationName = Record<ChatLang, string>;
export type Station = {
  id: string;
  name: StationName;
  lat: number;
  lng: number;
};
export type LegMode = 'walk' | 'bus' | 'shuttle' | 'opt';
export type Stop = {
  id: string;
  nameKo: string;
  lat: number;
  lng: number;
  /** 지도 검색으로 정확한 위치를 못 찾아 대략 찍은 지점 */
  approx: boolean;
  /** 지하철역인 지점(출발역 또는 끝나는 역) */
  isStation: boolean;
};
export type Leg = {
  from: string;
  to: string;
  mode: LegMode;
  distM: number | null;
  geo: [number, number][];
};
export type CourseRoute = { stationId: string; stops: Stop[]; legs: Leg[] };
export type ShopKind = 'food' | 'cafe';
/** 번역 초안(2026-12-11 Claude 작성, 검수 전) */
export type DraftL10n = { en: string; ja: string; zh: string };
export type ShopMenu = {
  ko: string;
  priceKo: string;
  /** 번역 초안. 없으면 한국어 이름을 그대로 보임 */
  name?: DraftL10n;
  roman?: string;
  kana?: string;
  counter?: '개' | '인분' | '공기';
};
export type Shop = {
  id: string;
  stationId: string;
  kind: ShopKind;
  nameKo: string;
  /** 가게 이름 표기 초안(EN 로마자 등). 없으면 한국어 이름 */
  name?: DraftL10n;
  address: string;
  lat: number;
  lng: number;
  /** 코스 걷는 길까지의 거리(m) */
  routeM: number;
  nearKo: string | null;
  menus: ShopMenu[];
  priceSource: string | null;
  priceDate: string | null;
  snsKo: string | null;
  snsUrl: string | null;
  noteKo: string | null;
  /** 현장 확인 전 예시 정보면 false (지금은 모두 false) */
  verified: boolean;
};

export const STATIONS: readonly Station[] = line1Json.stations as unknown as Station[];
/** 역간 지하철 소요시간(초), STATIONS[i] → STATIONS[i+1] (대전교통공사) */
export const SEGMENT_SEC: readonly number[] = line1Json.segmentSec;
export const SEGMENT_SOURCE = line1Json.segmentSource;
export const ROUTES: Readonly<Record<string, CourseRoute>> = routesJson as unknown as Record<
  string,
  CourseRoute
>;
export const SHOPS: readonly Shop[] = shopsJson as unknown as Shop[];

/** 걷는 빠르기: 시속 4km (2026-12-11 노선도 HTML과 같은 기준) */
export const WALK_M_PER_MIN = 67;
/** 주변 가게 범위: 정류장에서 직선 300m (PRD 8장 결정 4) */
export const NEAR_SHOP_M = 300;

export const getStation = (id: string) => STATIONS.find((s) => s.id === id);
export const hasCourse = (stationId: string) => Object.hasOwn(ROUTES, stationId);
export const getRoute = (stationId: string): CourseRoute | undefined =>
  hasCourse(stationId) ? ROUTES[stationId] : undefined;
/** 버스·택시·셔틀 구간이 있는 코스 (노선도에서 주황) */
export const isTransitCourse = (stationId: string) =>
  !!getRoute(stationId)?.legs.some((l) => isRideMode(l.mode));
/** 버스·셔틀처럼 타는 구간인지. 'opt'(선택 등산)는 걷는 구간 (CV1 r1 #1) */
export const isRideMode = (mode: LegMode) => mode === 'bus' || mode === 'shuttle';

export const walkMinutes = (m: number) => Math.max(1, Math.round(m / WALK_M_PER_MIN));

/** 코스의 걷는 거리 합(m) — 버스·셔틀·선택 구간 제외 */
export function walkDistanceM(stationId: string): number {
  return (getRoute(stationId)?.legs ?? []).reduce(
    (a, l) => a + (l.mode === 'walk' ? (l.distM ?? 0) : 0),
    0,
  );
}

/** 정류장으로 들어오는 구간(코스의 첫 번째로 그 정류장에 도착하는 구간) */
export function legInto(stationId: string, stopId: string): Leg | undefined {
  return getRoute(stationId)?.legs.find((l) => l.to === stopId);
}

/** 목적지로 고를 수 있는 정류장: 출발역을 뺀 나머지(코스 순서) */
export function destinations(stationId: string): Stop[] {
  return (getRoute(stationId)?.stops ?? []).filter((s) => s.id !== stationId);
}

/**
 * 코스 안에서 정류장 찾기. 대전역처럼 여러 코스에 같은 역 id가 있으므로 늘 코스(stationId)와 함께 찾습니다.
 */
export function findStop(stationId: string, stopId: string): Stop | undefined {
  return getRoute(stationId)?.stops.find((s) => s.id === stopId);
}

export const getShop = (id: string) => SHOPS.find((s) => s.id === id);

const distM = (a: LatLng, b: LatLng) => haversineKm(a, b) * 1000;

export type NearShop = { shop: Shop; distM: number };

/**
 * 정류장 주변 가게 (V6): 같은 코스 가게 중 직선 NEAR_SHOP_M 이내, 가까운 순, 식당·카페 각 최대 3.
 * 없으면 `fallback`에 같은 코스 가게 중 가장 가까운 2곳.
 */
export function shopsNear(
  stationId: string,
  at: LatLng,
): { near: NearShop[]; fallback: NearShop[] } {
  // 판정·정렬은 원래 거리로, 화면에 줄 값만 반올림 (300.4m가 300m로 들어오지 않게)
  const all = SHOPS.filter((s) => s.stationId === stationId)
    .map((shop) => ({ shop, raw: distM(at, shop) }))
    .sort((a, b) => a.raw - b.raw);
  const inRange = all.filter((x) => x.raw <= NEAR_SHOP_M);
  const near = [
    ...inRange.filter((x) => x.shop.kind === 'food').slice(0, 3),
    ...inRange.filter((x) => x.shop.kind === 'cafe').slice(0, 3),
  ].sort((a, b) => a.raw - b.raw);
  const out = (xs: typeof all) => xs.map(({ shop, raw }) => ({ shop, distM: Math.round(raw) }));
  return { near: out(near), fallback: near.length ? [] : out(all.slice(0, 2)) };
}
