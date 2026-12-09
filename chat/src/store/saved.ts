/**
 * 저장 기록의 모양과 읽을 때 값 검사 (chat/prd.md 7.2).
 * - `lang`이 CHAT_LANGS 밖이거나 저장 시각이 이상·30일 지남 → 통째로 버림(C0부터).
 * - 그 밖의 칸은 하나씩 검사해 이상하면 그 칸만 비움(모르는 id·범위 밖 수량·이상한 시간).
 * - 가는 중 기록(pending)은 6시간이 지나면 버림. 좌표는 저장하지 않음.
 */
import { courses, places } from '../shared/data';
import { isChatLang, type ChatLang } from '../shared/lang';
import { isValidQty } from '../shared/order';

export const STORAGE_KEY = 'edulleo-chat';
export const KEEP_MS = 30 * 24 * 60 * 60 * 1000;
export const PENDING_MS = 6 * 60 * 60 * 1000;
/** 기기 시계가 조금 앞서거나 늦은 것은 봐줌 */
const CLOCK_SLACK_MS = 5 * 60 * 1000;

export type Pending = { placeId: string; openedAt: number; handledAt?: number };
export type Cart = { placeId: string; qty: Record<string, number>; takeout: boolean };

export type SavedData = {
  lang: ChatLang;
  courseId: string | null;
  visited: string[];
  pending: Pending | null;
  cart: Cart | null;
  soundOn: boolean;
};
export type SavedRecord = SavedData & { savedAt: number };

const COURSE_IDS = new Set(courses.map((c) => c.id));
const PLACE_IDS = new Set(places.map((p) => p.id));

const isObj = (v: unknown): v is Record<string, unknown> =>
  typeof v === 'object' && v !== null && !Array.isArray(v);
const isTime = (v: unknown, now: number): v is number =>
  typeof v === 'number' && Number.isFinite(v) && v > 0 && v <= now + CLOCK_SLACK_MS;

function readPending(v: unknown, now: number): Pending | null {
  if (!isObj(v)) return null;
  const { placeId, openedAt, handledAt } = v;
  if (typeof placeId !== 'string' || !PLACE_IDS.has(placeId)) return null;
  if (!isTime(openedAt, now) || now - openedAt > PENDING_MS) return null;
  if (handledAt === undefined) return { placeId, openedAt };
  if (!isTime(handledAt, now) || handledAt < openedAt - CLOCK_SLACK_MS) return null;
  // 시계가 조금 뒤로 간 경우는 openedAt으로 맞춤
  return { placeId, openedAt, handledAt: Math.max(handledAt, openedAt) };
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
  const courseId = typeof v.courseId === 'string' && COURSE_IDS.has(v.courseId) ? v.courseId : null;
  const visited = Array.isArray(v.visited)
    ? [...new Set(v.visited.filter((x): x is string => typeof x === 'string' && PLACE_IDS.has(x)))]
    : [];
  return {
    lang,
    courseId,
    visited,
    pending: readPending(v.pending, now),
    cart: readCart(v.cart),
    soundOn: typeof v.soundOn === 'boolean' ? v.soundOn : true,
    savedAt,
  };
}
