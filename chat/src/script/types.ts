/** 대본 표 모양 (task CH2.1). 키 기준은 en.ts — 네 언어가 같은 키를 갖도록 타입과 시험으로 강제합니다. */
import type { en } from './en';

/** 한 말풍선: 항목 1~2개 (PRD 10장 "한 말풍선 = 최대 2문장") */
export type Lines = readonly [string] | readonly [string, string];

export type LineKey = keyof typeof en.lines;
export type UiKey = keyof typeof en.ui;

export type ScriptTable = {
  readonly lines: { readonly [K in LineKey]: Lines };
  readonly ui: { readonly [K in UiKey]: string };
};
