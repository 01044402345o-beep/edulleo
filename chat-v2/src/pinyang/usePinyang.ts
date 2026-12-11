/**
 * 핀냥 조종 훅 (chat/prd.md 9.3~9.6, task CH1.2).
 * - play(행동): 이전 행동·효과·타이머를 취소하고 새로 시작. 같은 행동을 다시 불러도 처음부터.
 * - setPlace(자리): 자리 바뀜 움직임(등장·자리로, 움직임 줄이기면 0.2초 흐려짐).
 * - talking(on): 150ms마다 입 순서. boundary()는 음성 단어 신호 → 크게. 움직임 줄이기면 입은 표정 그대로.
 * - textOnly(글): 자막만 모드의 입 움직임(글자 수 × 60ms, 최대 6초).
 * - 화면이 숨겨지면(visibilitychange) 반복 움직임·입 타이머 멈춤.
 */
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { FACES, type Face, type Mouth } from './faces';
import {
  ACTIONS,
  MOVING_MS,
  movingFor,
  TALK_SEQ,
  TALK_STEP_MS,
  textOnlyMouthMs,
  type ActionName,
  type CssAct,
  type Effect,
  type Moving,
  type Place,
} from './actions';

const REDUCE_QUERY = '(prefers-reduced-motion: reduce)';

/** 기기의 움직임 줄이기 설정 (바뀌면 따라감) */
export function useReducedMotion(): boolean {
  const mq = useMemo(
    () =>
      typeof window !== 'undefined' && window.matchMedia ? window.matchMedia(REDUCE_QUERY) : null,
    [],
  );
  const [on, setOn] = useState(() => mq?.matches ?? false);
  useEffect(() => {
    if (!mq) return;
    const onChange = () => setOn(mq.matches);
    onChange();
    mq.addEventListener?.('change', onChange);
    return () => mq.removeEventListener?.('change', onChange);
  }, [mq]);
  return on;
}

function usePageHidden(): boolean {
  const [hidden, setHidden] = useState(() => typeof document !== 'undefined' && document.hidden);
  useEffect(() => {
    const onChange = () => setHidden(document.hidden);
    document.addEventListener('visibilitychange', onChange);
    return () => document.removeEventListener('visibilitychange', onChange);
  }, []);
  return hidden;
}

export type PinyangOptions = {
  /** 앱 설정의 움직임 줄이기(기기 설정과 함께 — 둘 중 하나라도 켜지면 줄임) */
  reduceSetting?: boolean;
  initialPlace?: Place;
  initialFace?: Face;
};

export type PinyangControl = {
  face: Face;
  mouth: Mouth | undefined;
  act: CssAct;
  fx: Effect;
  place: Place;
  moving: Moving | null;
  reduce: boolean;
  paused: boolean;
  isTalking: boolean;
  /** keepTalking: 몸만 움직이는 행동(점프·손 흔들기)을 하면서 입(말하기·자막만)은 계속 */
  play(action: ActionName, opts?: { face?: Face; keepTalking?: boolean }): void;
  setFace(face: Face): void;
  setPlace(place: Place): void;
  talking(on: boolean): void;
  boundary(): void;
  /** 자막만 모드: 글 길이만큼 입을 움직이다 멈춤. 돌려준 함수로 일찍 멈춤 */
  textOnly(text: string): () => void;
  /** <Pinyang {...pinyangProps} /> */
  pinyangProps: {
    face: Face;
    mouth: Mouth | undefined;
    act: CssAct;
    fx: Effect;
    actKey: number;
    reduce: boolean;
    paused: boolean;
  };
  /** 핀냥을 담는 자리 상자 <div {...slotProps}> */
  slotProps: {
    ref: (el: HTMLElement | null) => void;
    className: 'py-slot';
    'data-place': Place;
    'data-moving'?: Moving;
    'data-reduce': 'true' | 'false';
    'data-paused': 'true' | 'false';
  };
};

export function usePinyang(opts: PinyangOptions = {}): PinyangControl {
  const mediaReduce = useReducedMotion();
  const reduce = mediaReduce || opts.reduceSetting === true;
  const paused = usePageHidden();

  const [face, setFaceState] = useState<Face>(opts.initialFace ?? 'idle');
  const [act, setAct] = useState<CssAct>('none');
  const [fx, setFx] = useState<Effect>('none');
  const [actKey, setActKey] = useState(0);
  const [place, setPlaceState] = useState<Place>(opts.initialPlace ?? 'dock');
  const [moving, setMoving] = useState<Moving | null>(null);
  const [talkOn, setTalkOn] = useState(false);
  const [mouth, setMouth] = useState<Mouth | undefined>(undefined);

  // 행동·자리·자막 타이머: 화면이 숨겨지면 남은 시간을 보관했다가 돌아오면 이어서(CSS도 멈춰 있으므로)
  const [timers] = useState(() => ({
    act: new PausableTimer(),
    move: new PausableTimer(),
    text: new PausableTimer(),
  }));
  const step = useRef(0);
  const speech = useRef(0);
  const placeRef = useRef(place);
  const reduceRef = useRef(reduce);
  useLayoutEffect(() => {
    reduceRef.current = reduce;
  }, [reduce]);
  const [moveKey, setMoveKey] = useState(0);

  const startMoving = useCallback(
    (m: Moving | null) => {
      const t = timers;
      t.move.clear();
      setMoving(m);
      if (!m) return;
      setMoveKey((k) => k + 1);
      t.move.start(() => setMoving(null), MOVING_MS[m]);
    },
    [timers],
  );

  const stopTalking = useCallback(() => {
    timers.text.clear();
    speech.current++;
    setMouth(undefined); // 다시 말할 때 지난 입모양이 잠깐 보이지 않게
    setTalkOn(false);
  }, [timers]);

  const play = useCallback(
    (action: ActionName, o?: { face?: Face; keepTalking?: boolean }) => {
      // 한 번에 행동은 하나: 이전 행동·효과·자막 타이머·말하기·자리 움직임을 모두 정리하고 시작
      // (keepTalking이면 입은 그대로 — 말하면서 손 흔들기)
      const t = timers;
      t.act.clear();
      if (!o?.keepTalking) stopTalking();
      const spec = ACTIONS[action];
      setAct(spec.act);
      setFx(spec.fx);
      setActKey((k) => k + 1);
      const f = o?.face ?? ('face' in spec ? spec.face : undefined);
      if (f) setFaceState(f);
      if (action === 'appear') {
        // 등장 = 자리 전체 화면으로(이미 전체 화면이어도 다시 등장)
        const m: Moving = reduceRef.current ? 'fade' : 'appear';
        placeRef.current = 'full';
        setPlaceState('full');
        startMoving(m);
      } else {
        startMoving(null);
      }
      if (action === 'talk') setTalkOn(true);
      // 한 번 하는 행동은 끝나면 기본 자세(효과는 다음 행동까지 남김 — 반짝·하트는 마지막 모습으로 멈춰 있음)
      if (spec.ms !== null) t.act.start(() => setAct('none'), spec.ms);
    },
    [timers, startMoving, stopTalking],
  );

  const setPlace = useCallback(
    (next: Place) => {
      const m = movingFor(placeRef.current, next, reduceRef.current);
      placeRef.current = next;
      setPlaceState(next);
      startMoving(m);
    },
    [startMoving],
  );

  const talking = useCallback(
    (on: boolean) => {
      stopTalking();
      if (on) setTalkOn(true);
    },
    [stopTalking],
  );

  // 화면 숨김: 타이머 멈춤·이어서
  useEffect(() => {
    const t = timers;
    for (const x of [t.act, t.move, t.text]) {
      if (paused) x.pause();
      else x.resume();
    }
  }, [timers, paused]);

  // 말하는 입: 움직임 줄이기·화면 숨김이면 멈춤(입은 표정 그대로)
  const talkActive = talkOn && !reduce && !paused;
  useEffect(() => {
    if (!talkActive) return; // 멈추면 아래 shownMouth가 표정 입으로
    const id = setInterval(() => {
      setMouth(TALK_SEQ[step.current++ % TALK_SEQ.length]);
    }, TALK_STEP_MS);
    return () => clearInterval(id);
  }, [talkActive]);

  const boundary = useCallback(() => {
    if (talkActive) setMouth('wide');
  }, [talkActive]);

  const textOnly = useCallback(
    (text: string) => {
      talking(true);
      const id = speech.current;
      timers.text.start(() => {
        if (speech.current === id) stopTalking();
      }, textOnlyMouthMs(text));
      // 이 발화일 때만 멈춤(뒤에 시작한 말은 건드리지 않음)
      return () => {
        if (speech.current === id) stopTalking();
      };
    },
    [timers, talking, stopTalking],
  );

  useEffect(
    () => () => {
      const t = timers;
      t.act.clear();
      t.move.clear();
      t.text.clear();
    },
    [timers],
  );

  // 자리 상자: 같은 움직임이 다시 오면(moveKey) data-moving을 끊었다 되돌려 처음부터
  const slotEl = useRef<HTMLElement | null>(null);
  const slotRef = useCallback((el: HTMLElement | null) => {
    slotEl.current = el;
  }, []);
  useLayoutEffect(() => {
    const el = slotEl.current;
    if (!el || moveKey === 0) return;
    const v = el.getAttribute('data-moving');
    if (v === null) return;
    el.removeAttribute('data-moving');
    void el.getBoundingClientRect();
    el.setAttribute('data-moving', v);
  }, [moveKey]);

  const shownMouth = talkActive ? mouth : undefined;
  return {
    face,
    mouth: shownMouth,
    act,
    fx,
    place,
    moving,
    reduce,
    paused,
    isTalking: talkOn,
    play,
    setFace: setFaceState,
    setPlace,
    talking,
    boundary,
    textOnly,
    pinyangProps: { face, mouth: shownMouth, act, fx, actKey, reduce, paused },
    slotProps: {
      ref: slotRef,
      className: 'py-slot',
      'data-place': place,
      ...(moving ? { 'data-moving': moving } : {}),
      'data-reduce': reduce ? 'true' : 'false',
      'data-paused': paused ? 'true' : 'false',
    },
  };
}

/** 멈췄다 이어 갈 수 있는 setTimeout 하나 */
export class PausableTimer {
  private id: ReturnType<typeof setTimeout> | undefined;
  private fn: (() => void) | null = null;
  private due = 0;
  private left: number | null = null;
  private paused = false;
  start(fn: () => void, ms: number) {
    this.clear();
    this.fn = fn;
    // 화면이 숨겨진 동안 시작하면 바로 돌리지 않고 남은 시간으로 보관
    if (this.paused) this.left = ms;
    else this.run(ms);
  }
  private run(ms: number) {
    this.due = Date.now() + ms;
    this.left = null;
    this.id = setTimeout(() => {
      const f = this.fn;
      this.fn = null;
      this.id = undefined;
      f?.();
    }, ms);
  }
  pause() {
    this.paused = true;
    if (this.id === undefined || !this.fn) return;
    clearTimeout(this.id);
    this.id = undefined;
    this.left = Math.max(0, this.due - Date.now());
  }
  resume() {
    this.paused = false;
    if (this.left === null || !this.fn) return;
    this.run(this.left);
  }
  clear() {
    clearTimeout(this.id);
    this.id = undefined;
    this.fn = null;
    this.left = null;
  }
}

/** 표정의 기본 입 (말하지 않을 때) */
export const restingMouth = (face: Face): Mouth => FACES[face].mouth;
