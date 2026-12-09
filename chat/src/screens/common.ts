/** C0~C2 화면이 함께 쓰는 값 (task CH3.1). 컴포넌트 파일에 두면 fast refresh가 깨져 따로 둡니다 */
import { ui } from '../script';
import type { ChatLang } from '../shared/lang';

/** 언어 버튼 이름(그 언어로) */
export const LANG_LABEL: Readonly<Record<ChatLang, string>> = {
  ko: '한국어',
  en: 'English',
  ja: '日本語',
  zh: '中文',
};

/** C1: 음성이 끝난 뒤 C2로 넘어가기까지 */
export const GREET_NEXT_MS = 1000;

/** C1 → C2 이동 표시: C2가 '전체 화면 → 대화 자리'로 내려가는 움직임을 함 */
export const FROM_GREET = { from: 'hello' } as const;

/** 걸리는 시간: 1시간 이상이면 시간(0.5 단위), 아니면 분 */
export function durationText(lang: ChatLang, min: number): string {
  if (min < 60) return ui(lang, 'durationMin', { min });
  return ui(lang, 'durationHours', { h: Math.round(min / 30) / 2 });
}
