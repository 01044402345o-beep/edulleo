/**
 * 2D 핀냥 props → 3D 핀냥 대응표 (task CV3.2). three를 가져오지 않으므로 첫 화면 조각·시험에서 그냥 씀.
 * - 표정: 2D 표정(faces.ts)의 눈·입·눈썹을 그대로 옮김. 갸웃은 머리 기울임(tilt)도 함께.
 * - 입: 2D 입 7가지를 3D 얼굴에 같은 도형으로 그림(말하는 입 순서가 그대로 보임).
 * - 행동: 2D CSS 행동 9가지(none 포함) → 3D 행동. 효과는 2D SVG를 위에 겹쳐 보임(3D로 옮기지 않음).
 */
import { FACES, type BrowKind, type EyeKind, type Face, type Mouth } from '../faces';
import type { CssAct } from '../actions';

export type Eye3D = EyeKind;

export type Face3D = {
  eye: Eye3D;
  mouth: Mouth;
  brow: BrowKind;
  /** 볼 진하기 0~1 */
  blush: number;
  /** 머리 기울임(갸웃) 0~1 */
  tilt: number;
};

export function face3D(face: Face): Face3D {
  const F = FACES[face];
  const blush = F.blush ? 1 : F.eye === 'happy' ? 0.92 : F.eye === 'sad' ? 0.55 : 0.72;
  return { eye: F.eye, mouth: F.mouth, brow: F.brow, blush, tilt: face === 'tilt' ? 1 : 0 };
}

/** 2D CSS 행동 → 3D 행동. none = 가만히(숨쉬기) */
export const ACT_3D = {
  none: 'idle',
  wave: 'wave',
  jump: 'jump',
  cheer: 'cheer',
  point: 'point',
  nod: 'nod',
  tilt: 'tilt',
  walk: 'walk',
  listen: 'listen',
} as const satisfies Record<CssAct, string>;
export type Act3DName = (typeof ACT_3D)[CssAct];

/** 다음 행동까지 자세를 유지하는 행동(2D에서 ms가 null). 2D가 none으로 돌아오면 3D도 가만히로 */
export const HELD_3D: ReadonlySet<Act3DName> = new Set(['idle', 'point', 'tilt', 'walk', 'listen']);

/**
 * 같은 actKey에서 2D act가 none으로 바뀔 때(2D 타이머 종료): 유지 행동이면 바로 가만히로, 한 번 하는 행동이면 끝까지.
 * 3D 한 번 행동 길이는 일부러 2D보다 김(손 흔들기 1.9 / 점프 1.15 / 환호 1.7 / 끄덕 0.8초 vs 2D 1.2 / 0.6 / 1.0 / 0.6초) —
 * 3D 자세가 자연스럽게 끝나도록. 새 명령(새 actKey)은 none이어도 바로 끊으므로(scene.ts update) 다음 행동을 막지 않음.
 */
export function nextActOnNone(current: Act3DName): Act3DName | null {
  return HELD_3D.has(current) ? 'idle' : null;
}

/** 실제로 그릴 입: 말하는 입(mouth)이 있으면 그것, 없으면 표정의 입 */
export const shownMouth = (face: Face, mouth?: Mouth): Mouth => mouth ?? FACES[face].mouth;
