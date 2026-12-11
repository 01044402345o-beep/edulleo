/**
 * chat-v2 화면이 함께 쓰는 이름·지도 값 (task CV1.1~1.7).
 * 이름 규칙: 한국어면 한국어 이름, 그 밖은 원고 번역(없으면 한국어 이름).
 */
import { to } from '../routes';
import { ui } from '../script';
import { parseTarget } from '../subway/target';
import type { ChatLang } from '../shared/lang';
import { courseText } from '../subway/courses';
import { naverTransitUrl, walkUrl } from '../subway/naver';
import {
  getRoute,
  getStation,
  hasCourse,
  isRideMode,
  isTransitCourse,
  legInto,
  walkMinutes,
  type Shop,
  type Stop,
} from '../subway/data';
import type { MapLine, MapPoint } from '../map/SubwayMap';

export function stationName(lang: ChatLang, sid: string): string {
  return getStation(sid)?.name[lang] ?? sid;
}

/** 정류장 순번(0 = 출발역) */
export function stopIndex(sid: string, stopId: string): number {
  return getRoute(sid)?.stops.findIndex((s) => s.id === stopId) ?? -1;
}

export function stopName(lang: ChatLang, sid: string, stop: Stop): string {
  if (lang === 'ko') return stop.nameKo;
  const i = stopIndex(sid, stop.id);
  return courseText(lang, sid)?.stops[i]?.name ?? stop.nameKo;
}

export function shopName(lang: ChatLang, shop: Shop): string {
  return lang === 'ko' ? shop.nameKo : (shop.name?.[lang] ?? shop.nameKo);
}

export function menuName(lang: ChatLang, m: Shop['menus'][number]): string {
  return lang === 'ko' ? m.ko : (m.name?.[lang] ?? m.ko);
}

export function shopKindText(lang: ChatLang, shop: Shop): string {
  return ui(lang, shop.kind === 'cafe' ? 'shopCafe' : 'shopFood');
}

/** 그 정류장으로 가는 구간이 버스·셔틀·택시인지 */
export function rideInto(sid: string, stopId: string): boolean {
  const leg = legInto(sid, stopId);
  return !!leg && isRideMode(leg.mode);
}

/** 그 정류장까지 걷는 분(앞 지점에서). 타는 구간이면 null */
export function walkMinInto(sid: string, stopId: string): number | null {
  const leg = legInto(sid, stopId);
  if (!leg || isRideMode(leg.mode) || leg.distM === null) return null;
  return walkMinutes(leg.distM);
}

/** 코스 지도 값: 출발역 🚇 + 번호 정류장 + 구간선 */
export function courseMapData(sid: string, on?: string): { points: MapPoint[]; lines: MapLine[] } {
  const route = getRoute(sid);
  if (!route) return { points: [], lines: [] };
  const points: MapPoint[] = route.stops.map((s, i) => ({
    id: s.id,
    lat: s.lat,
    lng: s.lng,
    kind: i === 0 ? 'start' : 'stop',
    no: i,
    on: s.id === on,
  }));
  const lines: MapLine[] = route.legs.map((l) => ({ mode: l.mode, geo: l.geo }));
  return { points, lines };
}

export type StationKind = 'walk' | 'ride' | 'none';
/** 노선도 색: 걷는 코스(초록) / 버스·셔틀 코스(주황) / 코스 없음(회색) */
export const stationKind = (sid: string): StationKind =>
  !hasCourse(sid) ? 'none' : isTransitCourse(sid) ? 'ride' : 'walk';

/** [다른 가게]: 이 가게 코스의 마지막 도착 정류장 주변, 없으면 코스 지도 */
export function backToNear(shop: Shop, lastStop: string | null): string {
  const last = parseTarget(lastStop);
  return last?.kind === 'stop' && last.sid === shop.stationId
    ? to.near(last.sid, last.stopId)
    : to.stationMap(shop.stationId);
}

/** 정류장 길안내 주소 — 타는 구간은 대중교통, 아니면 도보 (V4와 V5 다시 열기가 같이 씀, CV1 r1 #2) */
export function stopMapUrl(
  sid: string,
  stop: { id: string; nameKo: string; lat: number; lng: number },
  /** 손님이 V4에서 실제로 연 수단 (없으면 구간 기본값) — CV1 r2 #1 */
  mode?: 'walk' | 'transit',
) {
  const t = { nameKo: stop.nameKo, lat: stop.lat, lng: stop.lng };
  const transit = mode ? mode === 'transit' : rideInto(sid, stop.id);
  return transit ? naverTransitUrl(t) : walkUrl(t);
}

/** "출발: ○○역" — 이름이 이미 역·駅·站으로 끝나면 두 번 붙이지 않음 (CV1 r1 #11) */
export function stationStartText(lang: ChatLang, sid: string): string {
  const name = stationName(lang, sid);
  return ui(lang, 'stationStart', {
    station: lang === 'en' ? name : name.replace(/[역駅站]$/, ''),
  });
}
