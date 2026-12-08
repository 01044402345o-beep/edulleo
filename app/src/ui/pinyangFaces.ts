/**
 * 화면별 핀냥 표정 (T6.22). 표정은 꾸밈이고, 상태는 늘 옆의 글·아이콘·알림 영역이 전달합니다.
 * 모든 표정은 정지 그림입니다(상태가 바뀔 때만 바뀜, DESIGN.md 8장).
 */
import type { StaffReply } from '../i18n/staffKo';
import type { SttState } from '../types';
import type { PinyangFace } from './Pinyang';

/** 걱정 (실패·미지원·빈 인식) */
export const FACE_WORRIED: PinyangFace = { eyes: 'sad', mouth: 'wobble', extra: 'sweat' };
/** 졸림 (빈 화면·오프라인 약도) */
export const FACE_SLEEPY: PinyangFace = { eyes: 'sleepy', mouth: 'closed', extra: 'zzz' };
/** 기본 미소 */
export const FACE_IDLE: PinyangFace = { eyes: 'open', mouth: 'closed' };
/** 직원 화면 "부탁해요" */
export const FACE_STAFF: PinyangFace = { eyes: 'happy', mouth: 'closed' };

/**
 * 말하기 연습 (계획 R1 M-03 우선순위): 미지원 → 실패 → 빈 인식(empty && idle) → 권한 요청 → 듣는 중 → 처리 중 → 대기.
 * 'result'는 곧 결과 화면으로 넘어가는 순간이라 처리 중과 같게 둡니다.
 */
export function practiceFace(stt: SttState, empty: boolean): PinyangFace {
  if (stt.status === 'unsupported' || 'actions' in stt) return FACE_WORRIED;
  if (empty && stt.status === 'idle') return FACE_WORRIED;
  switch (stt.status) {
    case 'requesting':
      return { eyes: 'open', mouth: 'o' };
    case 'listening':
      return { eyes: 'open', mouth: 'closed', extra: 'listen' };
    case 'processing':
    case 'result':
      return { eyes: 'open', mouth: 'flat', extra: 'dots' };
    default:
      return FACE_IDLE;
  }
}

/** 채점 결과: 좋음(GOOD_SCORE 이상) = 신남, 아쉬움 = 윙크 응원 */
export function resultFace(ok: boolean): PinyangFace {
  return ok ? { eyes: 'happy', mouth: 'yay', extra: 'sparkle' } : { eyes: 'wink', mouth: 'closed' };
}

/** 직원 응답: 네 = 반함, 품절 = 놀람, 잠시만 = 기다림, 계산대 = 미소 */
export const REPLY_FACE: Readonly<Record<StaffReply, PinyangFace>> = {
  yes: { eyes: 'love', mouth: 'yay' },
  sold: { eyes: 'wide', mouth: 'o', extra: 'sweat' },
  wait: { eyes: 'open', mouth: 'flat', extra: 'dots' },
  pay: { eyes: 'happy', mouth: 'closed' },
};
