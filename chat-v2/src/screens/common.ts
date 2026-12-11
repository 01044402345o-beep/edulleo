/** 화면이 함께 쓰는 값 (task CH3.1 → chat-v2). 컴포넌트 파일에 두면 fast refresh가 깨져 따로 둡니다 */
import type { ChatLang } from '../shared/lang';

/** 언어 버튼 이름(그 언어로) */
export const LANG_LABEL: Readonly<Record<ChatLang, string>> = {
  ko: '한국어',
  en: 'English',
  ja: '日本語',
  zh: '中文',
};
