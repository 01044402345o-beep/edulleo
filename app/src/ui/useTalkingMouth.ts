/**
 * 핀냥 말하는 입모양 (T6.21, 사용자 요청 2026-12-08: "핀냥이 이야기하는 것과 같이 입모양이 바뀌는 것").
 * 브라우저 음성은 소리 크기·발음을 알려 주지 않으므로 '말하는 느낌' 수준으로 움직입니다.
 * - talking(문장을 읽는 동안)이면 MOUTH_STEP_MS마다 MOUTH_SEQ 순서로 입모양을 바꿉니다(기계적으로 보이지 않게 섞은 순서).
 * - 단어 신호(wordTick이 바뀜)가 오면 WORD_POP_MS 동안 크게 벌렸다가 다음 칸으로(말과 박자를 맞춤). 강조 중·강조 뒤 WORD_COOL_MS
 *   동안 온 신호는 무시하므로 신호가 아무리 잦아도 기본 모양 구간이 생김. 기본 간격은 그대로 돎.
 * - talking이 아니거나(문장 사이·멈춤·끝·오류) 움직임 줄이기면 닫힌 입.
 */
import { useEffect, useState } from 'react';

export type Mouth = 'closed' | 'small' | 'wide' | 'o';

export const MOUTH_STEP_MS = 150;
/** 단어 신호로 크게 벌린 입을 유지하는 시간 */
export const WORD_POP_MS = 90;
/** 강조가 끝난 뒤 다음 강조까지 최소 간격 (그동안 기본 모양) */
export const WORD_COOL_MS = 70;
export const MOUTH_SEQ: readonly Mouth[] = [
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
];

export function useTalkingMouth(talking: boolean, wordTick: number, reduce: boolean): Mouth {
  const [step, setStep] = useState(0);
  const [seenTick, setSeenTick] = useState(wordTick);
  /** 단어 신호로 크게 벌린 중 (WORD_POP_MS 뒤 다음 칸으로) */
  const [pop, setPop] = useState(false);
  /** 강조가 끝난 뒤 쉬는 중: 이 동안 온 단어 신호는 무시 (R2 M-01: 신호가 아무리 잦아도 기본 모양 구간 보장) */
  const [cool, setCool] = useState(false);
  // 단어 신호: 렌더 중 이전 값과 비교 (effect 안 setState를 피함). 강조 중·쉬는 중이면 새 강조를 시작하지 않음
  const moving = talking && !reduce;
  if (seenTick !== wordTick) {
    setSeenTick(wordTick);
    // 움직이지 않을 때 온 신호는 소비만 (R3 L-01: 멈춘 동안의 신호로 다음 재생이 '크게'로 시작하지 않게)
    if (moving && !pop && !cool) setPop(true);
  }
  // 멈춤·움직임 줄이기: 강조·쉬는 상태를 비움 → 다음 재생은 기본 순서부터 (R3 L-01)
  if (!moving && (pop || cool)) {
    setPop(false);
    setCool(false);
  }
  // 기본 간격 움직임 (단어 신호와 독립: 신호가 MOUTH_STEP_MS보다 자주 와도 멈추지 않음, T6.21 R1 M-02 E2E)
  useEffect(() => {
    if (!moving) return;
    const id = window.setInterval(() => setStep((s) => s + 1), MOUTH_STEP_MS);
    return () => window.clearInterval(id);
  }, [moving]);
  // 단어 강조는 짧게: 크게 → WORD_POP_MS 뒤 다음 칸 (신호가 연달아 와도 입이 벌어진 채로 굳지 않음)
  useEffect(() => {
    if (!pop || !moving) return;
    const id = window.setTimeout(() => {
      setPop(false);
      setCool(true);
      setStep((s) => s + 1);
    }, WORD_POP_MS);
    return () => window.clearTimeout(id);
  }, [pop, moving]);
  useEffect(() => {
    if (!cool || !moving) return;
    const id = window.setTimeout(() => setCool(false), WORD_COOL_MS);
    return () => window.clearTimeout(id);
  }, [cool, moving]);
  if (!moving) return 'closed';
  if (pop) return 'wide';
  return MOUTH_SEQ[step % MOUTH_SEQ.length];
}

function reducedNow(): boolean {
  return (
    typeof window !== 'undefined' &&
    typeof window.matchMedia === 'function' &&
    window.matchMedia('(prefers-reduced-motion: reduce)').matches
  );
}

/** 움직임 줄이기 설정 (바뀌면 따라감) */
export function usePrefersReducedMotion(): boolean {
  const [reduce, setReduce] = useState(reducedNow);
  useEffect(() => {
    if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return;
    const mq = window.matchMedia('(prefers-reduced-motion: reduce)');
    const on = () => setReduce(mq.matches);
    mq.addEventListener?.('change', on);
    return () => mq.removeEventListener?.('change', on);
  }, []);
  return reduce;
}
