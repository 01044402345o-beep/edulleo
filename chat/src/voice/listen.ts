/**
 * 음성 인식 감싸개 (chat/prd.md 8장, task CH2.3).
 *
 * - 지원 확인: `SpeechRecognition || webkitSpeechRecognition`. 없으면 마이크를 아예 보이지 않음(supported() false).
 * - 고른 언어로 한 번 듣고 끝(continuous=false), 8초 제한(넘으면 멈추고 'silence').
 * - 결과 하나만: 'heard'(들은 말 후보들) | 'silence'(no-speech·아무 말 없음) | 'denied'(마이크 거절) |
 *   'unavailable'(network·service-not-allowed·language-not-supported·audio-capture·시작 실패) | 'cancel'(우리가 멈춤·aborted).
 * - 인식마다 번호: cancel·새 listen 뒤에 늦게 온 결과·오류는 버림.
 * - 'denied'·'unavailable'이면 그 세션 동안 마이크를 숨김(available() false) — 생성자가 있어도 실제로 되는지는 첫 시도에서 압니다.
 * - 듣기 전에 핀냥 음성을 멈추는 것은 부르는 쪽(대화 틀)이 합니다.
 */
import type { ChatLang } from '../shared/lang';
import { VOICE_LOCALE } from './speech';

export const LISTEN_LIMIT_MS = 8000;

export type ListenOutcome =
  | { kind: 'heard'; texts: string[] }
  | { kind: 'silence' }
  | { kind: 'denied' }
  | { kind: 'unavailable' }
  | { kind: 'cancel' };

type ResultList = ArrayLike<ArrayLike<{ transcript: string }> & { isFinal?: boolean }>;

type RecognitionLike = {
  lang: string;
  continuous: boolean;
  interimResults: boolean;
  maxAlternatives: number;
  onresult: ((e: { results: ResultList; resultIndex?: number }) => void) | null;
  onerror: ((e: { error: string }) => void) | null;
  onend: (() => void) | null;
  start(): void;
  abort(): void;
};

export type ListenEnv = {
  Recognition: (new () => RecognitionLike) | null;
  setTimeout: (fn: () => void, ms: number) => number;
  clearTimeout: (h: number) => void;
};

function browserEnv(): ListenEnv {
  const w = (typeof window === 'undefined' ? {} : window) as {
    SpeechRecognition?: new () => RecognitionLike;
    webkitSpeechRecognition?: new () => RecognitionLike;
  };
  return {
    Recognition: w.SpeechRecognition ?? w.webkitSpeechRecognition ?? null,
    setTimeout: (fn, ms) => window.setTimeout(fn, ms),
    clearTimeout: (h) => window.clearTimeout(h),
  };
}

const DENIED = new Set(['not-allowed']);
const UNAVAILABLE = new Set([
  'network',
  'service-not-allowed',
  'language-not-supported',
  'audio-capture',
  'bad-grammar',
]);

export type ListenHandle = { readonly done: Promise<ListenOutcome>; cancel(): void };

export function createListener(env: ListenEnv = browserEnv()) {
  let disabled = false;
  let seq = 0;
  let current: { id: number; stop(): void } | null = null;

  function listen(lang: ChatLang): ListenHandle {
    current?.stop();
    const id = ++seq;
    let resolve!: (o: ListenOutcome) => void;
    const done = new Promise<ListenOutcome>((r) => (resolve = r));
    let finished = false;
    let rec: RecognitionLike | null = null;
    let timer = 0;
    let heard: string[] | null = null;

    const finish = (o: ListenOutcome) => {
      if (finished) return;
      finished = true;
      env.clearTimeout(timer);
      if (current?.id === id) current = null;
      if (o.kind === 'denied' || o.kind === 'unavailable') disabled = true;
      // 늦은 이벤트가 오지 않게 끊고 멈춤
      if (rec) {
        rec.onresult = null;
        rec.onerror = null;
        rec.onend = null;
        try {
          rec.abort();
        } catch {
          /* 이미 끝남 */
        }
      }
      resolve(o);
    };
    const stop = () => finish({ kind: 'cancel' });
    const handle: ListenHandle = { done, cancel: () => (current?.id === id ? stop() : undefined) };

    if (!env.Recognition || disabled) {
      finished = true;
      resolve({ kind: 'unavailable' });
      return handle;
    }
    current = { id, stop };
    try {
      rec = new env.Recognition();
      rec.lang = VOICE_LOCALE[lang];
      rec.continuous = false;
      rec.interimResults = false;
      rec.maxAlternatives = 3;
      rec.onresult = (e) => {
        if (finished || current?.id !== id) return;
        const texts: string[] = [];
        for (let i = e.resultIndex ?? 0; i < e.results.length; i++) {
          const r = e.results[i];
          if (r.isFinal === false) continue;
          for (let j = 0; j < r.length; j++) {
            const t = r[j]?.transcript?.trim();
            if (t) texts.push(t);
          }
        }
        if (texts.length) heard = texts;
        // 한 번 듣기: 결과가 오면 바로 끝냄(onend를 기다리지 않음)
        if (heard) finish({ kind: 'heard', texts: heard });
      };
      rec.onerror = (e) => {
        if (finished || current?.id !== id) return;
        if (DENIED.has(e.error)) finish({ kind: 'denied' });
        else if (UNAVAILABLE.has(e.error)) finish({ kind: 'unavailable' });
        else if (e.error === 'aborted') finish({ kind: 'cancel' });
        else finish({ kind: 'silence' }); // no-speech 등
      };
      rec.onend = () => {
        if (finished || current?.id !== id) return;
        finish(heard ? { kind: 'heard', texts: heard } : { kind: 'silence' });
      };
      rec.start();
    } catch {
      finish({ kind: 'unavailable' });
      return handle;
    }
    timer = env.setTimeout(() => finish({ kind: 'silence' }), LISTEN_LIMIT_MS);
    return handle;
  }

  return {
    /** 이 브라우저에 음성 인식 생성자가 있는지 (없으면 마이크를 아예 표시하지 않음) */
    supported: () => env.Recognition !== null,
    /** 지금 마이크를 보여도 되는지 (지원 + 이 세션에서 거절·불가가 없었음) */
    available: () => env.Recognition !== null && !disabled,
    listen,
    cancel: () => current?.stop(),
  };
}

export type Listener = ReturnType<typeof createListener>;
