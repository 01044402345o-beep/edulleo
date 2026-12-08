/**
 * 핀냥 스탬프 (T6.24). 코스 정류장마다 한 번, 처음 찍은 시각(ms)만 기기 안에 저장합니다.
 * 스탬프는 실제 방문·결제의 증거가 아니며 리포트 지표에 쓰지 않습니다(PRD F-23).
 */
import { bundles, getBundle } from '../data';

export type Stamps = Record<string, number>;

/** 스탬프를 찍을 수 있는 장소 = 모든 코스의 정류장 (출발지 제외) */
export const STAMP_PLACE_IDS: ReadonlySet<string> = new Set(
  bundles.flatMap((b) => b.places.map((p) => p.id)),
);

/** 저장값으로 받아들이는 가장 이른 시각 (2020-01-01 UTC) */
export const STAMP_MIN_MS = Date.UTC(2020, 0, 1);
const DAY_MS = 24 * 60 * 60 * 1000;

export function isStampPlace(id: unknown): id is string {
  return typeof id === 'string' && STAMP_PLACE_IDS.has(id);
}

/** 손상된 저장값 걸러내기: 정류장 id + 2020-01-01 ~ 지금+1일 사이 정수 ms 만 (계획 R1 M-01) */
export function sanitizeStamps(raw: unknown, now: number): Stamps {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return {};
  const out: Stamps = {};
  for (const [id, t] of Object.entries(raw as Record<string, unknown>)) {
    if (!isStampPlace(id)) continue;
    if (typeof t !== 'number' || !Number.isInteger(t)) continue;
    if (t < STAMP_MIN_MS || t > now + DAY_MS) continue;
    out[id] = t;
  }
  return out;
}

export type CourseStampState = {
  courseId: string;
  /** 정류장 id (방문 순서) */
  stopIds: string[];
  got: number;
  total: number;
  complete: boolean;
  /** 완주 시각 = 그 코스 스탬프 시각의 최댓값 (완주가 아니면 null) */
  completedAt: number | null;
};

/** 코스별 스탬프 현황. 그 코스 정류장만 셉니다 (출발지·다른 코스 제외, 계획 R1 M-03) */
export function courseStamps(courseId: string, stamps: Stamps): CourseStampState | null {
  const b = getBundle(courseId);
  if (!b) return null;
  const stopIds = b.places.map((p) => p.id);
  const times = stopIds.map((id) => stamps[id]).filter((t): t is number => typeof t === 'number');
  const complete = times.length === stopIds.length && stopIds.length > 0;
  return {
    courseId,
    stopIds,
    got: times.length,
    total: stopIds.length,
    complete,
    completedAt: complete ? Math.max(...times) : null,
  };
}
