/**
 * 네이버 지도 길찾기 링크 (chat-v2/prd.md V4·V7).
 * 도보는 공유 naverWalkUrl 그대로, 버스·셔틀 구간은 같은 형식의 대중교통(`/transit`).
 * 출발지는 비워 둠(네이버 지도가 현재 위치를 씀). 지점은 `경도,위도,이름,,`.
 */
import { naverWalkUrl } from '../shared/map';

export type NaverTarget = { nameKo: string; lat: number; lng: number };

const coord = (n: number) => String(Number(n.toFixed(6)));

export const walkUrl = (t: NaverTarget) =>
  naverWalkUrl({ nameKo: t.nameKo, geo: { lat: t.lat, lng: t.lng } });

export function naverTransitUrl(t: NaverTarget): string {
  const goal = `${coord(t.lng)},${coord(t.lat)},${encodeURIComponent(t.nameKo)},,`;
  return `https://map.naver.com/p/directions/-/${goal}/-/transit`;
}
