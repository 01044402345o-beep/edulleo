/** 길찾기 링크 공통 속성 (chat-v2 V4·V5·V7): 새 탭(noopener) + 여는 순간 가는 중 기록 */
import { chatStore } from '../store/chatStore';
import type { TravelMode } from '../store/saved';

/** 링크를 연 순간 기록(가운데 버튼으로 새 탭에 열어도) */
export function pendingLinkProps(target: string, mode?: TravelMode) {
  const record = () => {
    chatStore.getState().openPending(target, mode);
  };
  return {
    target: '_blank',
    rel: 'noopener',
    onClick: record,
    onAuxClick: (e: { button: number }) => {
      if (e.button === 1) record();
    },
  } as const;
}
