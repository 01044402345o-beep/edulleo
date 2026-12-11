/**
 * 저장 기록의 모양과 읽을 때 값 검사 (chat/prd.md 7.2 → chat-v2: 역·길안내 대상 키).
 * - `lang`이 CHAT_LANGS 밖이거나 저장 시각이 이상·30일 지남 → 통째로 버림(C0부터).
 * - 그 밖의 칸은 하나씩 검사해 이상하면 그 칸만 비움(모르는 id·범위 밖 수량·이상한 시간).
 * - 가는 중 기록(pending)은 6시간이 지나면 버림. 좌표는 저장하지 않음.
 */
import { places } from '../shared/data';
import { hasCourse } from '../subway/data';
import { isTargetKey } from '../subway/target';
import { isChatLang, type ChatLang } from '../shared/lang';
import { isValidQty } from '../shared/order';

/** chat(v1)과 같은 사이트(origin)라 다른 키를 씀 */
export const STORAGE_KEY = 'edulleo-chat-v2';
export const KEEP_MS = 30 * 24 * 60 * 60 * 1000;
export const PENDING_MS = 6 * 60 * 60 * 1000;
/** 기기 시계가 조금 앞서거나 늦은 것은 봐줌 */
const CLOCK_SLACK_MS = 5 * 60 * 1000;

/** 가는 중 기록. target = 길안내 대상 키(`stop/역/정류장` 또는 `shop/가게`) */
/** 연 길찾기 수단 — V5 [지도 다시]가 같은 수단으로 열도록 (CV1 r2 #1) */
export type TravelMode = 'walk' | 'transit';
export type Pending = { target: string; openedAt: number; handledAt?: number; mode?: TravelMode };
export type Cart = { placeId: string; qty: Record<string, number>; takeout: boolean };

export type SavedData = {
  lang: ChatLang;
  /** 고른 역(코스) */
  stationId: string | null;
  /** 마지막으로 도착한 정류장 키(주변 가게·다음 화면용) */
  lastStop: string | null;
  /** 도착한 대상 키들 */
  visited: string[];
  pending: Pending | null;
  cart: Cart | null;
  soundOn: boolean;
};
export type SavedRecord = SavedData & { savedAt: number };

const isObj = (v: unknown): v is Record<string, unknown> =>
  typeof v === 'object' && v !== null && !Array.isArray(v);
const isTime = (v: unknown, now: number): v is number =>
  typeof v === 'number' && Number.isFinite(v) && v > 0 && v <= now + CLOCK_SLACK_MS;

function readPending(v: unknown, now: number): Pending | null {
  if (!isObj(v)) return null;
  const { target, openedAt, handledAt } = v;
  if (!isTargetKey(target)) return null;
  if (!isTime(openedAt, now) || now - openedAt > PENDING_MS) return null;
  const m = v.mode;
  const mode: { mode?: TravelMode } = m === 'walk' || m === 'transit' ? { mode: m } : {};
  if (handledAt === undefined) return { target, openedAt, ...mode };
  if (!isTime(handledAt, now) || handledAt < openedAt - CLOCK_SLACK_MS) return null;
  // 시계가 조금 뒤로 간 경우는 openedAt으로 맞춤
  return { target, openedAt, handledAt: Math.max(handledAt, openedAt), ...mode };
}

function readCart(v: unknown): Cart | null {
  if (!isObj(v)) return null;
  const { placeId, qty, takeout } = v;
  if (typeof placeId !== 'string') return null;
  const place = places.find((p) => p.id === placeId);
  const menu = place?.menu;
  if (!place || !menu?.length || !isObj(qty) || typeof takeout !== 'boolean') return null;
  const menuIds = new Set(menu.map((m) => m.id));
  const clean: Record<string, number> = {};
  for (const [id, n] of Object.entries(qty))
    if (menuIds.has(id) && typeof n === 'number' && isValidQty(n)) clean[id] = n;
  // 포장은 포장되는 가게에서만 (PRD C7)
  return Object.keys(clean).length
    ? { placeId, qty: clean, takeout: takeout && place.takeout }
    : null;
}

/** 저장 문자열 → 쓸 수 있는 기록, 또는 null(버리고 C0부터) */
export function readSaved(raw: string | null, now: number): SavedRecord | null {
  if (raw === null) return null;
  let v: unknown;
  try {
    v = JSON.parse(raw);
  } catch {
    return null;
  }
  if (!isObj(v)) return null;
  const { lang, savedAt } = v;
  if (!isChatLang(lang)) return null;
  if (!isTime(savedAt, now) || now - savedAt > KEEP_MS) return null;
  const stationId = typeof v.stationId === 'string' && hasCourse(v.stationId) ? v.stationId : null;
  const lastStop =
    typeof v.lastStop === 'string' && v.lastStop.startsWith('stop/') && isTargetKey(v.lastStop)
      ? v.lastStop
      : null;
  const visited = Array.isArray(v.visited) ? [...new Set(v.visited.filter(isTargetKey))] : [];
  return {
    lang,
    stationId,
    lastStop,
    visited,
    pending: readPending(v.pending, now),
    cart: readCart(v.cart),
    soundOn: typeof v.soundOn === 'boolean' ? v.soundOn : true,
    savedAt,
  };
}
