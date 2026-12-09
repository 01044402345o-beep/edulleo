/**
 * 핀냥이 말하기 — 말풍선 묶음 진행 (chat/prd.md 4장 C1·C3, 7.4, 9.6, task CH2.5).
 * - 묶음(1~2문장) 하나씩: 음성이 **정상으로 끝나면**(done) 다음 묶음(auto). 마지막이면 onFinish.
 * - 실패(fail): 자막 유지·입 닫음·핀냥 '걱정' + [↺ Play again][Next ›] — 자동 진행 없음.
 * - 취소(cancel): 아무것도 안 함(우리가 멈췄거나 화면이 바뀜).
 * - 자막만 모드(소리 끔·이 언어 목소리 없음·음성 기능 없음): 입만 '읽어 주는 느낌', [Next ›]를 기다림.
 *   목소리가 없어서면 그 언어에서 처음 한 번 "This phone has no … voice" 묶음을 앞에 붙임.
 * - 다른 앱에서 돌아온 뒤 첫 말: 자동 재생하지 않고 [▶ Play] 대기(waitPlay).
 * - 사용자 동작 안에서 미리 시작한 말(speakNow)이 첫 묶음과 같으면 이어받음.
 */
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import type { PinyangControl } from '../pinyang/usePinyang';
import { joinSentences, line } from '../script';
import type { ChatLang } from '../shared/lang';
import type { SpeakHandle } from '../voice/speech';
import { clearReturn, getVoice, onLeave, returnNeedsPlay, takePrestarted } from './voice';

export type TalkStatus = 'speaking' | 'done' | 'failed' | 'textOnly' | 'waitPlay' | 'paused';
export type TalkMode = 'voice' | 'textOnly';

export type TalkOptions = {
  lang: ChatLang;
  bubbles: readonly (readonly string[])[];
  soundOn: boolean;
  py: PinyangControl;
  /** 음성이 끝나면 다음 묶음으로 (기본 true) */
  auto?: boolean;
  /** 마지막 묶음이 끝남(how='auto': 음성이 정상으로 끝남) · 마지막에서 Next·Skip all(how='user') */
  onFinish?: (how: 'auto' | 'user') => void;
};

export type TalkControl = {
  lang: ChatLang;
  index: number;
  total: number;
  lines: readonly string[];
  text: string;
  status: TalkStatus;
  mode: TalkMode;
  next(): void;
  /** 실패·멈춤 뒤 다시, 또는 [↺ Again] */
  again(): void;
  /** 돌아온 뒤 [▶ Play] */
  play(): void;
  pause(): void;
  resume(): void;
  skipAll(): void;
};

/** 목소리 없다는 안내를 이미 한 언어 (세션) */
const noVoiceTold = new Set<ChatLang>();
export const resetNoVoiceNotice = () => noVoiceTold.clear();

function voiceState(lang: ChatLang, soundOn: boolean): { mode: TalkMode; noVoice: boolean } {
  const { speech } = getVoice();
  if (!soundOn) return { mode: 'textOnly', noVoice: false };
  if (!speech.supported()) return { mode: 'textOnly', noVoice: true };
  return speech.hasVoice(lang) === false
    ? { mode: 'textOnly', noVoice: true }
    : { mode: 'voice', noVoice: false };
}

export function useTalk(opts: TalkOptions): TalkControl {
  const { lang, bubbles, soundOn } = opts;
  // 목소리 목록이 늦게 오면(voiceschanged) 다시 계산
  const [voicesTick, setVoicesTick] = useState(0);
  useEffect(() => getVoice().speech.onVoicesChanged(() => setVoicesTick((t) => t + 1)), []);
  // eslint-disable-next-line react-hooks/exhaustive-deps -- voicesTick은 다시 계산하라는 신호
  const vs = useMemo(() => voiceState(lang, soundOn), [lang, soundOn, voicesTick]);
  // 목소리 없음 안내는 이 언어에서 처음 한 번 — 목소리 없음이 늦게 확인돼도(목록이 늦게 옴·소리를 켬) 붙임
  // 안내는 그때의 대본에만 붙음(대본이 바뀌면 다시 붙이지 않음)
  const bubblesKey = useMemo(() => JSON.stringify(bubbles), [bubbles]);
  const [noticeFor, setNoticeFor] = useState<string | null>(null);
  if (vs.noVoice && noticeFor === null && !noVoiceTold.has(lang)) setNoticeFor(bubblesKey);
  // 한 번 다른 대본으로 바뀌면 안내는 끝난 것(A → B → A로 돌아와도 다시 붙지 않음)
  const [noticeOver, setNoticeOver] = useState(false);
  if (noticeFor !== null && noticeFor !== bubblesKey && !noticeOver) setNoticeOver(true);
  const notice = !noticeOver && noticeFor === bubblesKey;
  useEffect(() => {
    if (noticeFor !== null) noVoiceTold.add(lang);
  }, [noticeFor, lang]);
  const all = useMemo(
    () => (notice ? [line(lang, 'noVoice'), ...bubbles] : bubbles),
    [notice, lang, bubbles],
  );

  const [index, setIndex] = useState(0);
  // 묶음 내용이 바뀌면(같은 화면에서 대본 교체·안내가 붙음) 처음 묶음부터 — 지금 음성은 아래 effect가 취소
  const contentKey = useMemo(() => JSON.stringify(all), [all]);
  const [shownKey, setShownKey] = useState(contentKey);
  if (shownKey !== contentKey) {
    setShownKey(contentKey);
    setIndex(0);
  }
  const [status, setStatus] = useState<TalkStatus>('speaking');
  const handle = useRef<SpeakHandle | null>(null);
  const stopMouth = useRef<(() => void) | null>(null);
  const seq = useRef(0);

  // 최신 값(콜백이 낡은 값을 잡지 않게)
  const latest = useRef({ opts, all, mode: vs.mode, index });
  useLayoutEffect(() => {
    latest.current = { opts, all, mode: vs.mode, index };
  });

  const halt = useCallback(() => {
    seq.current++;
    handle.current?.cancel();
    handle.current = null;
    stopMouth.current?.();
    stopMouth.current = null;
    latest.current.opts.py.talking(false);
  }, []);

  const finish = useCallback((how: 'auto' | 'user') => {
    latest.current.opts.onFinish?.(how);
  }, []);

  const advance = useCallback(
    (from: number, how: 'auto' | 'user') => {
      const { all: list } = latest.current;
      if (from < list.length - 1) setIndex(from + 1);
      else finish(how);
    },
    [finish],
  );

  const run = useCallback(
    (i: number, fromUser: boolean) => {
      halt();
      const { opts: o, all: list, mode } = latest.current;
      const lines = list[i];
      if (!lines) return;
      if (mode === 'textOnly') {
        stopMouth.current = o.py.textOnly(joinSentences(o.lang, lines));
        setStatus('textOnly');
        return;
      }
      if (!fromUser && returnNeedsPlay()) {
        setStatus('waitPlay');
        return;
      }
      if (fromUser) clearReturn();
      const pre = i === 0 && !fromUser ? takePrestarted(o.lang, lines) : null;
      const onBoundary = () => latest.current.opts.py.boundary();
      let h: SpeakHandle;
      if (pre) {
        pre.opts.onBoundary = onBoundary;
        h = pre.handle;
      } else {
        h = getVoice().speech.speak(lines, o.lang, { onBoundary });
      }
      handle.current = h;
      o.py.talking(true);
      setStatus('speaking');
      const token = ++seq.current;
      void h.done.then((r) => {
        if (token !== seq.current) return;
        handle.current = null;
        latest.current.opts.py.talking(false);
        if (r === 'done') {
          setStatus('done');
          if (latest.current.opts.auto !== false) advance(i, 'auto');
        } else if (r === 'fail') {
          setStatus('failed');
          latest.current.opts.py.play('worry');
        }
      });
    },
    [halt, advance],
  );

  // 묶음이 바뀔 때마다 그 묶음을 말함. 화면을 떠나면 멈춤
  // 바깥 장치(음성 합성)와 맞추는 effect라 상태 갱신이 여기서 일어남
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- 음성 시작과 상태 표시를 함께 맞춤
    run(index, false);
  }, [index, contentKey, run]);
  useEffect(() => halt, [halt]);
  // 화면이 숨겨짐(다른 앱으로) → 말을 멈추고, 돌아오면 [▶ Play]
  useEffect(
    () =>
      onLeave(() => {
        if (latest.current.mode !== 'voice') return;
        halt();
        setStatus('waitPlay');
      }),
    [halt],
  );
  // 소리를 켜고 끄면(또는 목소리 목록이 늦게 와 방식이 바뀌면) 지금 묶음을 새 방식으로 다시
  const firstMode = useRef(true);
  useEffect(() => {
    if (firstMode.current) {
      firstMode.current = false;
      return;
    }
    run(latest.current.index, false);
  }, [vs.mode, run]);

  const next = useCallback(() => {
    halt();
    advance(latest.current.index, 'user');
  }, [halt, advance]);
  const again = useCallback(() => run(latest.current.index, true), [run]);
  const pause = useCallback(() => {
    halt();
    setStatus('paused');
  }, [halt]);
  const skipAll = useCallback(() => {
    halt();
    finish('user');
  }, [halt, finish]);

  const lines = all[index] ?? [];
  return {
    lang,
    index,
    total: all.length,
    lines,
    text: joinSentences(lang, lines),
    status,
    mode: vs.mode,
    next,
    again,
    play: again,
    pause,
    resume: again,
    skipAll,
  };
}
