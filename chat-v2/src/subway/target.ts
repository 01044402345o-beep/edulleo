/**
 * 길안내 대상 (chat-v2/prd.md V4·V7, 4장): 코스 정류장(stop) 또는 가게(shop).
 * 저장·주소에는 글자 키를 씀 — `stop/{역}/{정류장}`, `shop/{가게}`. 읽을 때 데이터에 있는지 검사합니다.
 */
import { to } from '../routes';
import { findStop, getShop, type Shop, type Stop } from './data';

export type Target =
  | { kind: 'stop'; sid: string; stopId: string; stop: Stop }
  | { kind: 'shop'; placeId: string; shop: Shop };

export const stopKey = (sid: string, stopId: string) => `stop/${sid}/${stopId}`;
export const shopKey = (placeId: string) => `shop/${placeId}`;

/** 키 → 대상. 모르는 역·정류장·가게면 null */
export function parseTarget(key: unknown): Target | null {
  if (typeof key !== 'string') return null;
  const parts = key.split('/');
  if (parts[0] === 'stop' && parts.length === 3) {
    const stop = findStop(parts[1], parts[2]);
    return stop ? { kind: 'stop', sid: parts[1], stopId: parts[2], stop } : null;
  }
  if (parts[0] === 'shop' && parts.length === 2) {
    const shop = getShop(parts[1]);
    return shop ? { kind: 'shop', placeId: parts[1], shop } : null;
  }
  return null;
}

export const isTargetKey = (key: unknown): key is string => parseTarget(key) !== null;

/** 도착 확인 화면 주소 */
export function arrivePath(t: Target): string {
  return t.kind === 'stop' ? to.arriveStop(t.sid, t.stopId) : to.arriveShop(t.placeId);
}

export function targetGeo(t: Target): { lat: number; lng: number } {
  const p = t.kind === 'stop' ? t.stop : t.shop;
  return { lat: p.lat, lng: p.lng };
}
