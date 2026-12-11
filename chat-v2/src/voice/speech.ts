/**
 * 기기 내장 음성 (chat/prd.md 7.4·9.6, task CH2.2).
 *
 * - speak(lines, lang) → 결과 하나: 'done'(끝까지 읽음) | 'fail'(오류·3초 안에 시작 안 함·지원 안 함) | 'cancel'(우리가 멈춤).
 * - 문장 단위로 하나씩 읽습니다(긴 발화 끊김 예방). 원고 한 항목에 문장이 둘이면 나눠 읽음.
 * - 첫 문장은 speak()를 부른 그 순간 동기로 시작(사용자 동작 안 — iOS가 동작 없는 음성을 막음). 목소리 목록을 기다리지 않고,
 *   목록이 비어 있으면 언어만 지정해 기본 목소리로. 목소리는 문장마다 다시 고르므로 `voiceschanged` 뒤에는 다음 문장부터 반영.
 * - 목소리 고르기: 그 언어 중 기기 안 음성(localService) 우선, 그다음 지역 일치(ko-KR·en-US·ja-JP·zh-CN). 중국어 광둥어는 마지막.
 * - 취소: 새 speak()나 cancel()은 이전 일을 'cancel'로 끝냄. 끝난 일의 늦은 이벤트(onend·onerror·onstart)는 무시.
 *   우리가 멈추지 않았는데 온 'canceled'·'interrupted'(다른 앱 등)는 실패로 봄.
 * - 한국어 주문 문장 듣기는 speak(lines, 'ko') — ko-KR.
 */
import type { ChatLang } from '../shared/lang';
import { splitSentences } from '../script';

export type SpeakResult = 'done' | 'fail' | 'cancel';

export const VOICE_LOCALE: Readonly<Record<ChatLang, string>> = {
  ko: 'ko-KR',
  en: 'en-US',
  ja: 'ja-JP',
  zh: 'zh-CN',
};

/** 이 시간 안에 onstart가 없으면 실패 (PRD 7.4) */
export const START_TIMEOUT_MS = 3000;

/**
 * 시작한 뒤 끝 감시: 이 시간 안에 onend·onerror가 없으면 멈춘 것으로 보고 실패(자막은 남고 [다시]로 복구).
 * 일부 브라우저는 긴 발화가 중간에 멈추며 끝 이벤트를 보내지 않습니다. 느린 말(한국어 0.9배)도 넉넉히 들어가게.
 */
export const endTimeoutMs = (text: string) => 5000 + text.length * 250;

type VoiceLike = Pick<SpeechSynthesisVoice, 'lang' | 'name' | 'localService'>;

type SynthLike = {
  speaking: boolean;
  pending: boolean;
  paused?: boolean;
  resume?(): void;
  getVoices(): VoiceLike[];
  speak(u: SpeechSynthesisUtterance): void;
  cancel(): void;
  addEventListener?(type: 'voiceschanged', fn: () => void): void;
  removeEventListener?(type: 'voiceschanged', fn: () => void): void;
};

export type SpeechEnv = {
  synth: SynthLike;
  Utterance: new (text: string) => SpeechSynthesisUtterance;
  setTimeout: (fn: () => void, ms: number) => number;
  clearTimeout: (h: number) => void;
};

export type SpeakOptions = {
  /** 말 빠르기 (기본: 한국어 0.9, 그 밖 1) */
  rate?: number;
  onSentenceStart?: (index: number) => void;
  onSentenceEnd?: (index: number) => void;
  /** 단어 경계 신호 (입을 크게 — PRD 9.4) */
  onBoundary?: () => void;
};

export type SpeakHandle = {
  readonly done: Promise<SpeakResult>;
  cancel(): void;
};

/** 언어가 맞는지와 우선순위(작을수록 좋음). 맞지 않으면 null */
function rank(v: VoiceLike, lang: ChatLang): number | null {
  const tag = v.lang.replace('_', '-').toLowerCase();
  const local = v.localService ? 0 : 10;
  if (lang === 'zh') {
    if (/^yue(-|$)/.test(tag) || tag === 'zh-hk' || /cantonese/i.test(v.name)) return 100 + local;
    if (!/^(zh|cmn)(-|$)/.test(tag)) return null;
    const exact = tag === 'zh-cn' || tag === 'zh-hans' || tag === 'zh' || tag.startsWith('cmn');
    return local + (exact ? 0 : 1);
  }
  if (!tag.startsWith(lang) || (tag.length > 2 && tag[2] !== '-')) return null;
  return local + (tag === VOICE_LOCALE[lang].toLowerCase() ? 0 : 1);
}

export function pickVoice<V extends VoiceLike>(voices: readonly V[], lang: ChatLang): V | null {
  let best: V | null = null;
  let bestRank = Infinity;
  for (const v of voices) {
    const r = rank(v, lang);
    if (r !== null && r < bestRank) {
      best = v;
      bestRank = r;
    }
  }
  return best;
}

function browserEnv(): SpeechEnv | null {
  if (typeof window === 'undefined') return null;
  const synth = (window as { speechSynthesis?: SynthLike }).speechSynthesis;
  const Utterance = (window as { SpeechSynthesisUtterance?: SpeechEnv['Utterance'] })
    .SpeechSynthesisUtterance;
  if (!synth || !Utterance) return null;
  return {
    synth,
    Utterance,
    setTimeout: (fn, ms) => window.setTimeout(fn, ms),
    clearTimeout: (h) => window.clearTimeout(h),
  };
}

type Job = {
  utter: SpeechSynthesisUtterance | null;
  timer: number;
  finished: boolean;
  finish(r: SpeakResult): void;
};

export function createSpeech(env: SpeechEnv | null = browserEnv()) {
  let current: Job | null = null;

  /** 이 일을 'cancel'로 끝냄. 엔진을 멈추기 전에 utter를 비워, 멈출 때 동기로 오는 onerror·onend를 무시 */
  function stop(job: Job | null) {
    if (!job || job.finished) return;
    job.utter = null;
    env?.synth.cancel();
    job.finish('cancel');
  }

  function speak(lines: readonly string[], lang: ChatLang, opts: SpeakOptions = {}): SpeakHandle {
    stop(current);
    const sentences = lines.flatMap(splitSentences);
    let resolve!: (r: SpeakResult) => void;
    const done = new Promise<SpeakResult>((r) => (resolve = r));
    const job: Job = {
      utter: null,
      timer: 0,
      finished: false,
      finish(r) {
        if (job.finished) return;
        job.finished = true;
        job.utter = null;
        env?.clearTimeout(job.timer);
        if (current === job) current = null;
        resolve(r);
      },
    };
    const handle: SpeakHandle = { done, cancel: () => stop(job) };
    if (!env) {
      job.finish('fail');
      return handle;
    }
    if (sentences.length === 0) {
      job.finish('done');
      return handle;
    }
    current = job;
    // 앞선 다른 재생(기존 대기열)이 남아 있으면 비움
    if (env.synth.speaking || env.synth.pending) env.synth.cancel();
    // 일시정지된 엔진은 cancel()로 풀리지 않아 새 발화가 시작되지 않음
    if (env.synth.paused) env.synth.resume?.();

    let i = 0;
    const next = () => {
      if (job.finished) return;
      if (i >= sentences.length) {
        job.finish('done');
        return;
      }
      const index = i++;
      let u: SpeechSynthesisUtterance;
      try {
        u = new env.Utterance(sentences[index]);
      } catch {
        job.finish('fail'); // 음성 오류가 화면 동작(누른 버튼의 이동 등)을 막지 않게
        return;
      }
      u.lang = VOICE_LOCALE[lang];
      const voice = pickVoice(env.synth.getVoices(), lang);
      try {
        if (voice) u.voice = voice as SpeechSynthesisVoice;
      } catch {
        // 목소리 객체를 못 받는 브라우저 — 언어(lang)만으로 고르게 둠
      }
      u.rate = opts.rate ?? (lang === 'ko' ? 0.9 : 1);
      let started = false;
      const mine = () => job.utter === u && !job.finished;
      const giveUp = () => {
        if (!mine()) return;
        job.utter = null;
        env.synth.cancel();
        job.finish('fail');
      };
      u.onstart = () => {
        if (!mine()) return;
        started = true;
        env.clearTimeout(job.timer);
        job.timer = env.setTimeout(giveUp, endTimeoutMs(sentences[index]));
        opts.onSentenceStart?.(index);
      };
      // 단어 경계만 입 신호(문장 경계 제외). 이름을 주지 않는 브라우저는 단어로 봄
      u.onboundary = (e?: SpeechSynthesisEvent) => {
        if (mine() && (!e?.name || e.name === 'word')) opts.onBoundary?.();
      };
      u.onend = () => {
        if (!mine()) return;
        env.clearTimeout(job.timer);
        opts.onSentenceEnd?.(index);
        next();
      };
      u.onerror = () => {
        if (!mine()) return;
        // 우리가 멈춘 경우는 stop()이 utter를 먼저 비워 여기 오지 않음 → 여기 온 오류는 모두 실패
        job.finish('fail');
      };
      job.utter = u;
      try {
        env.synth.speak(u);
      } catch {
        job.utter = null;
        job.finish('fail');
        return;
      }
      job.timer = env.setTimeout(() => {
        if (!started) giveUp();
      }, START_TIMEOUT_MS);
    };
    next();
    return handle;
  }

  return {
    /** 이 브라우저에 음성 합성이 있는지 */
    supported: () => env !== null,
    speak,
    /** 지금 읽는 것을 멈춤('cancel') */
    cancel: () => stop(current),
    /**
     * 그 언어 목소리가 있는지. 목록이 아직 비어 있으면 null(모름 — voiceschanged를 기다려 다시 물음).
     * false면 PRD 7.4·9.6의 자막만 모드 신호.
     */
    hasVoice(lang: ChatLang): boolean | null {
      if (!env) return false;
      const voices = env.synth.getVoices();
      if (voices.length === 0) return null;
      return pickVoice(voices, lang) !== null;
    },
    /** 목소리 목록이 바뀌면 알림. 돌려준 함수로 해지 */
    onVoicesChanged(fn: () => void): () => void {
      const synth = env?.synth;
      if (!synth?.addEventListener) return () => {};
      synth.addEventListener('voiceschanged', fn);
      return () => synth.removeEventListener?.('voiceschanged', fn);
    },
  };
}

export type Speech = ReturnType<typeof createSpeech>;
