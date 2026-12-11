/**
 * 말로 고르기 마이크 (chat/prd.md 8장, task CH2.5 음성 부품 연결).
 * - 지원하지 않거나 이 세션에서 거절·불가가 있었으면 아예 표시하지 않음.
 * - 누르면: 처음 한 번 개인정보 안내 → 핀냥 음성 멈춤 → 듣기(핀냥 '듣기').
 * - 결과: 알아들으면 onHeard가 진행. 못 알아들음·조용함 → 안내 + 핀냥 '갸웃'. 거절 → "Mic is off", 불가 → 안내, 둘 다 마이크 숨김.
 */
import { useEffect, useRef, useState } from 'react';
import type { PinyangControl } from '../pinyang/usePinyang';
import { joinSentences, line, ui } from '../script';
import type { ChatLang } from '../shared/lang';
import { getVoice, markMicNotice, micNoticeNeeded } from '../flow/voice';
import type { ListenHandle } from '../voice/listen';

export type MicProps = {
  lang: ChatLang;
  py: PinyangControl;
  /** 들린 후보들. 알아들었으면 true(화면이 진행), 아니면 false */
  onHeard(texts: string[]): boolean;
  /** 듣기 시작 직전(말하던 핀냥 멈춤 등) */
  onBeforeListen?(): void;
};

export function MicButton({ lang, py, onHeard, onBeforeListen }: MicProps) {
  const { listener, speech } = getVoice();
  const [shown, setShown] = useState(() => listener.available());
  const [listening, setListening] = useState(false);
  const [note, setNote] = useState<string | null>(null);
  const [misses, setMisses] = useState(0);
  const handle = useRef<ListenHandle | null>(null);
  const latest = useRef({ onHeard, py });
  useEffect(() => {
    latest.current = { onHeard, py };
  });
  // 화면을 떠나면: 핸들을 먼저 비워 이미 확정된 결과도 무시한 뒤 취소
  useEffect(
    () => () => {
      const h = handle.current;
      handle.current = null;
      h?.cancel();
    },
    [],
  );

  if (!shown)
    return note ? (
      <p className="mic-note" role="status">
        {note}
      </p>
    ) : null;

  const start = () => {
    if (listening) {
      handle.current?.cancel();
      return;
    }
    const notes: string[] = [];
    if (micNoticeNeeded()) {
      markMicNotice();
      notes.push(joinSentences(lang, line(lang, 'voicePrivacy')));
    }
    speech.cancel();
    onBeforeListen?.();
    py.play('listen');
    setNote(notes.length ? notes.join(' ') : null);
    setListening(true);
    const h = listener.listen(lang);
    handle.current = h;
    void h.done.then((o) => {
      if (handle.current !== h) return;
      handle.current = null;
      setListening(false);
      const { py: p, onHeard: heard } = latest.current;
      if (o.kind === 'cancel') {
        p.play('nod');
        return;
      }
      if (o.kind === 'heard' && heard(o.texts)) {
        setMisses(0);
        return;
      }
      if (o.kind === 'heard' || o.kind === 'silence') {
        p.play('tilt');
        setMisses((n) => n + 1);
        setNote(joinSentences(lang, line(lang, 'notCaught')));
        return;
      }
      p.play('worry');
      setNote(joinSentences(lang, line(lang, o.kind === 'denied' ? 'micOff' : 'voiceInputOff')));
      setShown(false);
    });
  };

  return (
    <div className="mic-wrap">
      <button
        type="button"
        className={listening ? 'mic listening' : 'mic'}
        aria-pressed={listening}
        onClick={start}
      >
        <span aria-hidden="true">🎤</span>
        <span className="mic-label">{listening ? ui(lang, 'listening') : ui(lang, 'sayIt')}</span>
      </button>
      {misses >= 2 && <strong className="mic-hint">{ui(lang, 'buttonsWorkToo')}</strong>}
      <p className="mic-note" role="status">
        {note ?? ''}
      </p>
    </div>
  );
}
