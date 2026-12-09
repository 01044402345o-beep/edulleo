/**
 * 핀냥 행동표 (chat/prd.md 9.2·9.5, task CH1.2).
 * 행동 하나 = CSS 행동(data-act) + 효과(data-fx) + 기본 표정 + 길이. 움직임 자체는 pinyang.css가 맡습니다.
 * - ms가 null이면 다음 행동이 올 때까지 유지(가리키기·갸웃·걷기·듣기·걱정).
 * - 한 번에 행동은 하나: 새 행동이 오면 이전 행동·효과·타이머는 바로 취소(usePinyang).
 */
import type { Face } from './faces';

export const CSS_ACTS = [
  'none',
  'wave',
  'jump',
  'cheer',
  'point',
  'nod',
  'tilt',
  'walk',
  'listen',
] as const;
export type CssAct = (typeof CSS_ACTS)[number];

export const EFFECTS = ['none', 'sparkle', 'q', 'heart', 'sweat', 'listen'] as const;
export type Effect = (typeof EFFECTS)[number];

export type ActionSpec = {
  act: CssAct;
  fx: Effect;
  /** 행동과 함께 바꿀 표정(없으면 지금 표정 유지) */
  face?: Face;
  /** 한 번 하는 행동의 길이(ms). null = 유지 */
  ms: number | null;
};

/** PRD 9.5 행동 12가지. 등장(appear)·말하기(talk)는 자리·입 담당이라 usePinyang이 따로 처리 */
export const ACTIONS = {
  wave: { act: 'wave', fx: 'none', face: 'happy', ms: 1200 },
  jump: { act: 'jump', fx: 'none', face: 'happy', ms: 600 },
  cheer: { act: 'cheer', fx: 'sparkle', face: 'happy', ms: 1000 },
  point: { act: 'point', fx: 'none', ms: null },
  nod: { act: 'nod', fx: 'none', ms: 600 },
  tilt: { act: 'tilt', fx: 'q', face: 'tilt', ms: null },
  walk: { act: 'walk', fx: 'none', face: 'happy', ms: null },
  listen: { act: 'listen', fx: 'listen', face: 'listen', ms: null },
  worry: { act: 'none', fx: 'sweat', face: 'worry', ms: null },
  yum: { act: 'jump', fx: 'heart', face: 'yum', ms: 600 },
  appear: { act: 'none', fx: 'none', face: 'happy', ms: 600 },
  talk: { act: 'none', fx: 'none', ms: null },
} as const satisfies Record<string, ActionSpec>;
export type ActionName = keyof typeof ACTIONS;

/** 자리(PRD 9.3) */
export const PLACES = ['intro', 'full', 'dock', 'mini'] as const;
export type Place = (typeof PLACES)[number];

/** 자리 바뀜 움직임: intro→full = 등장(0.6s), full→dock = 자리로(0.5s), 움직임 줄이기면 흐려짐(0.2s) */
export type Moving = 'appear' | 'dock' | 'fade';
export const MOVING_MS: Readonly<Record<Moving, number>> = { appear: 600, dock: 500, fade: 200 };

export function movingFor(from: Place, to: Place, reduce: boolean): Moving | null {
  if (from === to) return null;
  if (reduce) return 'fade';
  if (to === 'full') return 'appear';
  if (from === 'full' && to === 'dock') return 'dock';
  return null;
}

/** 말하는 입 순서(기존 useTalkingMouth와 같음, PRD 9.4) — 150ms마다 하나 */
export const TALK_SEQ = [
  'small',
  'wide',
  'small',
  'o',
  'wide',
  'small',
  'closed',
  'wide',
  'o',
  'small',
] as const;
export const TALK_STEP_MS = 150;

/** 자막만 모드에서 '읽어 주는 느낌'으로 입을 움직일 시간: 글자 수 × 60ms, 최대 6초 (PRD 9.4·9.6) */
export const TEXT_ONLY_MS_PER_CHAR = 60;
export const TEXT_ONLY_MAX_MS = 6000;
export function textOnlyMouthMs(text: string): number {
  return Math.min([...text].length * TEXT_ONLY_MS_PER_CHAR, TEXT_ONLY_MAX_MS);
}
