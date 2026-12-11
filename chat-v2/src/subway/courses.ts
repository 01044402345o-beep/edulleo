/**
 * 코스 원고 (chat-v2/prd.md V2·3장, task CV0.3).
 * 한국어는 공식 자료(대전관광·구청·시설 누리집)로 새로 쓴 원고, 영어·일본어·중국어는 번역 초안.
 * 출처 URL·확인일은 코스마다 `sources`·`checked`.
 */
import coursesJson from '../data/courses.json';
import type { ChatLang } from '../shared/lang';

export type CourseText = {
  title: string;
  /** 주제 (노선도 역 이름 아래 한 단어로도 씀) */
  theme: string;
  intro: string;
  /** routes.json 정류장과 같은 순서·개수 */
  stops: { name: string; desc: string }[];
  tips: string[];
  /** 공식 자료의 권장·소요 시간 안내(없으면 null) */
  recommended: string | null;
};
export type CourseInfo = {
  stationId: string;
  checked: string;
  sources: string[];
  text: Record<ChatLang, CourseText>;
};

export const COURSES: Readonly<Record<string, CourseInfo>> = coursesJson as unknown as Record<
  string,
  CourseInfo
>;

export const courseInfo = (sid: string): CourseInfo | undefined =>
  Object.hasOwn(COURSES, sid) ? COURSES[sid] : undefined;

export const courseText = (lang: ChatLang, sid: string): CourseText | undefined =>
  courseInfo(sid)?.text[lang];
