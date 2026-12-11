/**
 * 대본 입구 (task CH2.1, chat/prd.md 4장·10장 → chat-v2).
 * - line/ui: 네 언어 대본·문구 + {자리} 채우기
 * - splitSentences: 실제 문장 단위로 나누기(코스 설명 2문장 묶기에 씀)
 * 코스 원고는 src/subway/courses.ts(공식 자료로 쓴 chat-v2 원고).
 */
import type { ContentPlace } from '../shared/data';
import { textFor, type ChatLang } from '../shared/lang';
import { en } from './en';
import { ja } from './ja';
import { ko } from './ko';
import type { LineKey, ScriptTable, UiKey } from './types';
import { zh } from './zh';

export type { LineKey, Lines, ScriptTable, UiKey } from './types';

export const SCRIPTS: Readonly<Record<ChatLang, ScriptTable>> = { ko, en, ja, zh };

export type Vars = Readonly<Record<string, string | number>>;

/** '{이름}' 자리를 채움. 빠진 값이 있으면 오류(빈 자리가 화면에 나오지 않게) */
export function fill(template: string, vars: Vars = {}): string {
  return template.replace(/\{(\w+)\}/g, (_, k: string) => {
    if (!(k in vars)) throw new Error(`fill: {${k}} 값이 없음`);
    return String(vars[k]);
  });
}

export function line(lang: ChatLang, key: LineKey, vars?: Vars): string[] {
  return SCRIPTS[lang].lines[key].map((s) => fill(s, vars));
}

export function ui(lang: ChatLang, key: UiKey, vars?: Vars): string {
  return fill(SCRIPTS[lang].ui[key], vars);
}

/** 한 말풍선 안 문장 잇기 (일본어·중국어는 띄어 쓰지 않음) */
export function joinSentences(lang: ChatLang, sentences: readonly string[]): string {
  return sentences.join(lang === 'ja' || lang === 'zh' ? '' : ' ');
}

export function placeName(lang: ChatLang, place: Pick<ContentPlace, 'name' | 'nameKo'>): string {
  return textFor(lang, place.name, place.nameKo);
}

/**
 * 문장 끝 찾기.
 * - 일본어·중국어 `。！？`: 늘 문장 끝.
 * - 한국어·영어 `. ! ? …`(여러 개 묶음 포함): 뒤가 글 끝이거나 "공백 + 영어 소문자가 아닌 글자"일 때만 끝.
 *   그래서 소수점(2.2)·붙은 부호(Done!2)·따옴표 안 감탄("Go!" and)은 끝이 아님. 약어(Dr. St. a.m.)도 끝이 아님.
 * 끝 뒤에 붙은 닫는 따옴표·괄호는 앞 문장에 남깁니다.
 */
const END_MARK = /([。！？]+|[.!?…]+)(["'”’」』)）]*)/g;
const ABBR = /(?:^|[\s(])(?:Dr|Mr|Mrs|Ms|St|Stn|No|Mt|vs|etc|e\.g|i\.e|a\.m|p\.m)\.$/i;

function isEnd(text: string, mark: string, at: number, end: number): boolean {
  if (/[。！？]/.test(mark)) return true;
  if (end >= text.length) return true;
  const after = text.slice(end);
  if (!/^\s/.test(after)) return false;
  const nextChar = after.trimStart()[0] ?? '';
  if (/[a-z]/.test(nextChar)) return false;
  if (mark === '.' && ABBR.test(text.slice(0, at + 1))) return false;
  return true;
}

export function splitSentences(text: string): string[] {
  const out: string[] = [];
  let start = 0;
  for (const m of text.matchAll(END_MARK)) {
    const end = m.index + m[0].length;
    if (!isEnd(text, m[1], m.index + m[1].length - 1, end)) continue;
    const s = text.slice(start, end).trim();
    if (s) out.push(s);
    start = end;
  }
  const rest = text.slice(start).trim();
  if (rest) out.push(rest);
  return out;
}
