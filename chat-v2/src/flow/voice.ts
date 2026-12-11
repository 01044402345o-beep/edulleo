/**
 * 음성 부품 연결 (chat/prd.md 7.4·8장, task CH2.5).
 * - 앱 전체에서 음성(speech)·듣기(listener) 하나씩.
 * - 다른 앱에서 돌아온 뒤 첫 말은 자동 재생하지 않음: 화면이 숨겨졌다 다시 보이면(또는 bfcache 복귀) '재생 대기' 표시.
 * - 사용자 동작 안에서 바로 시작한 말(언어 버튼 → 인사)을 다음 화면이 이어받는 자리(prestart/takePrestarted).
 * - 첫 마이크 개인정보 안내는 세션에 한 번.
 */
import type { ChatLang } from '../shared/lang';
import { createListener, type Listener } from '../voice/listen';
import { createSpeech, type SpeakHandle, type SpeakOptions, type Speech } from '../voice/speech';

export type Voice = {
  speech: Speech;
  listener: Listener;
};

let voice: Voice | null = null;

/** 앱 전체 음성 부품 (처음 부를 때 만듦). 시험은 setVoice로 바꿔 끼움 */
export function getVoice(): Voice {
  voice ??= { speech: createSpeech(), listener: createListener() };
  return voice;
}
export function setVoice(v: Voice | null): void {
  voice = v;
}

// ── 다른 앱에서 돌아옴 ──
let needPlay = false;
let watching = false;
const leaveListeners = new Set<() => void>();

/** 화면이 숨겨지거나 bfcache로 돌아올 때 알림(지금 말하던 화면이 [▶ Play] 대기로 바뀌게). 돌려준 함수로 해지 */
export function onLeave(fn: () => void): () => void {
  leaveListeners.add(fn);
  return () => leaveListeners.delete(fn);
}
const notifyLeave = () => leaveListeners.forEach((fn) => fn());

/** visibilitychange·pageshow(persisted)를 지켜봄. 앱 시작 때 한 번 */
export function watchReturn(doc: Document = document, win: Window = window): () => void {
  if (watching) return () => {};
  watching = true;
  const onVis = () => {
    if (doc.visibilityState === 'hidden') {
      needPlay = true;
      notifyLeave();
      getVoice().speech.cancel();
      getVoice().listener.cancel();
    }
  };
  const onShow = (e: PageTransitionEvent) => {
    if (e.persisted) {
      needPlay = true;
      notifyLeave();
    }
  };
  doc.addEventListener('visibilitychange', onVis);
  win.addEventListener('pageshow', onShow);
  return () => {
    watching = false;
    doc.removeEventListener('visibilitychange', onVis);
    win.removeEventListener('pageshow', onShow);
  };
}

/** 돌아온 뒤 아직 [▶ Play]를 누르지 않았는지 */
export const returnNeedsPlay = () => needPlay;
/**
 * 다음 말을 저절로 시작하지 않고 [▶ Play]를 기다리게 함 — 소리를 처음 켤 때처럼 사용자 동작 안에서 말을 시작해야 할 때(iOS).
 */
export const requirePlay = () => {
  needPlay = true;
};
/** 사용자가 [▶ Play]를 눌렀거나 다른 동작으로 말을 시작함 */
export const clearReturn = () => {
  needPlay = false;
};

// ── 사용자 동작 안에서 미리 시작한 말 ──
type Pre = { key: string; handle: SpeakHandle; opts: SpeakOptions };
let pre: Pre | null = null;

/**
 * 버튼을 누른 그 순간 말을 시작(iOS는 사용자 동작 없는 음성을 막음). 다음 화면의 useTalk가 같은 글이면 이어받음.
 * 입 움직임 신호는 이어받은 쪽이 붙이도록 opts에 연결해 둠.
 */
export function speakNow(lang: ChatLang, lines: readonly string[]): void {
  clearReturn();
  const opts: SpeakOptions = {};
  const relay: SpeakOptions = {
    onBoundary: () => opts.onBoundary?.(),
    onSentenceStart: (i) => opts.onSentenceStart?.(i),
    onSentenceEnd: (i) => opts.onSentenceEnd?.(i),
  };
  const handle = getVoice().speech.speak(lines, lang, relay);
  pre = { key: keyOf(lang, lines), handle, opts };
}

export function takePrestarted(lang: ChatLang, lines: readonly string[]): Pre | null {
  const p = pre;
  pre = null;
  return p && p.key === keyOf(lang, lines) ? p : null;
}

const keyOf = (lang: ChatLang, lines: readonly string[]) => lang + '\u0001' + lines.join('\u0002');

// ── 첫 마이크 개인정보 안내 ──
let micNoticeShown = false;
export const micNoticeNeeded = () => !micNoticeShown;
export const markMicNotice = () => {
  micNoticeShown = true;
};

/** 시험용: 모듈 상태 처음으로 */
export function resetVoiceFlow(): void {
  needPlay = false;
  pre = null;
  micNoticeShown = false;
  leaveListeners.clear();
}
