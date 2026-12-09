/**
 * 핀냥 표정 (chat/prd.md 9.2). 눈 × 입 × 눈썹 조합.
 * '말하기'는 표정이 아니라 입 순서(9.4)라 여기 없음 — 기본 표정에 `mouth`를 바꿔 끼움.
 * '걱정'의 땀·'냠'의 하트 같은 효과는 행동(CH1.2)이 붙입니다.
 */
export const MOUTHS = ['closed', 'small', 'wide', 'o', 'yay', 'flat', 'wobble'] as const;
export type Mouth = (typeof MOUTHS)[number];

export type EyeKind = 'open' | 'happy' | 'wide' | 'sad';
export type BrowKind = 'none' | 'sad' | 'tilt';

export const FACE_NAMES = ['idle', 'happy', 'wow', 'tilt', 'worry', 'yum', 'listen'] as const;
export type Face = (typeof FACE_NAMES)[number];

export type FaceSpec = { eye: EyeKind; mouth: Mouth; brow: BrowKind; blush?: boolean };

export const FACES: Readonly<Record<Face, FaceSpec>> = {
  idle: { eye: 'open', mouth: 'closed', brow: 'none' },
  happy: { eye: 'happy', mouth: 'yay', brow: 'none' },
  wow: { eye: 'wide', mouth: 'o', brow: 'none' },
  tilt: { eye: 'open', mouth: 'flat', brow: 'tilt' },
  worry: { eye: 'sad', mouth: 'wobble', brow: 'sad' },
  yum: { eye: 'happy', mouth: 'yay', brow: 'none', blush: true },
  listen: { eye: 'wide', mouth: 'closed', brow: 'none' },
};
