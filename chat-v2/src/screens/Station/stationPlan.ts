/**
 * V2 코스 설명 대본 (chat-v2/prd.md V2, task CV1.2).
 * 순서: ① 코스 소개 ② 들를 곳 수·걷는 시간(데이터 값) ③ 버스·셔틀 안내(해당 코스) ④ 정류장 설명(순서대로)
 *       ⑤ 공식 권장 시간(있으면) ⑥ 알아두면 좋은 점 최대 2개 ⑦ "가게 정보는 예시예요".
 * 말풍선은 실제 문장 2개씩(문단을 넘어 묶지 않음). 정류장 설명 묶음은 그 정류장 번호를 함께 줌(그림 강조).
 */
import { line, splitSentences } from '../../script';
import type { ChatLang } from '../../shared/lang';
import { courseText } from '../../subway/courses';
import { getRoute, isTransitCourse, walkDistanceM, walkMinutes } from '../../subway/data';

export type PlanBubble = { lines: string[]; stop: number | null };

const MAX_TIPS = 2;

function pairs(text: string, stop: number | null): PlanBubble[] {
  const s = splitSentences(text);
  const out: PlanBubble[] = [];
  for (let i = 0; i < s.length; i += 2) out.push({ lines: s.slice(i, i + 2), stop });
  return out;
}

export function stationPlan(lang: ChatLang, sid: string): PlanBubble[] {
  const t = courseText(lang, sid);
  const route = getRoute(sid);
  if (!t || !route) return [];
  const plan: PlanBubble[] = [...pairs(t.intro, null)];
  const walkM = walkDistanceM(sid);
  const n = route.stops.length - 1;
  // 걷는 거리 자료가 없으면 분을 말하지 않음(CV1 r1 #3), 타는 구간이 섞이면 "걷는 구간만"(CV1 r2 #2)
  const key =
    walkM <= 0 ? 'courseStopsOnly' : isTransitCourse(sid) ? 'courseStopsWalkPart' : 'courseStops';
  plan.push({ lines: line(lang, key, { n, min: walkMinutes(walkM) }), stop: null });
  if (isTransitCourse(sid)) plan.push({ lines: line(lang, 'courseTransit'), stop: null });
  t.stops.forEach((s, i) => plan.push(...pairs(s.desc, i)));
  if (t.recommended) plan.push(...pairs(t.recommended, null));
  for (const tip of t.tips.slice(0, MAX_TIPS)) plan.push(...pairs(tip, null));
  plan.push({ lines: line(lang, 'shopSample'), stop: null });
  return plan;
}
