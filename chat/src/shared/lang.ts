/**
 * 새 앱 언어 (chat/prd.md 7.1·4.4, task CH0.2).
 * 공유 `Lang`·`LANGS`는 en | ja | zh 세 개라 그대로 쓰지 않고, 한국어를 더한 `ChatLang`을 씁니다.
 * 공유 데이터의 `L10n`(3개 언어)을 읽는 곳은 `textFor` 한 곳으로 모읍니다. ko면 L10n에서 찾지 않고
 * 한국어 대본·원고 표의 값(koText)을 씁니다.
 */
import { LANGS, type L10n, type Lang } from '@shared/types';

export type ChatLang = 'ko' | Lang;

/** 화면 순서(C0 버튼 순서와 같음) */
export const CHAT_LANGS: readonly ChatLang[] = ['ko', ...LANGS];

export function isChatLang(v: unknown): v is ChatLang {
  return typeof v === 'string' && (CHAT_LANGS as readonly string[]).includes(v);
}

/** `<html lang>` 값 */
export const HTML_LANG: Readonly<Record<ChatLang, string>> = {
  ko: 'ko',
  en: 'en',
  ja: 'ja',
  zh: 'zh-Hans',
};

/**
 * 공유 L10n 글을 고른 언어로. ko면 koText(한국어 표의 값)를 씁니다.
 * 빈 값이면 오류입니다 — 다른 언어로 숨기지 않습니다. 한국어가 없어 생략하는 글(PRD 4.4: 메뉴 설명 등)은
 * 호출하는 쪽에서 이 함수를 부르지 않습니다.
 */
export function textFor(lang: ChatLang, l10n: L10n, koText: string): string {
  const v = lang === 'ko' ? koText : l10n[lang];
  if (!v || !v.trim()) throw new Error(`textFor: ${lang} 글이 비었습니다`);
  return v;
}
