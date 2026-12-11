/**
 * C0 인트로 — 언어 고르기 (chat/prd.md C0, task CH3.1).
 * - 핀냥이 아래에서 손을 흔듦. 말풍선은 네 언어 한 줄씩(음성 없음, 각 줄 lang).
 * - 2×2 언어 버튼(각 버튼 lang). 고른 적이 있으면 그 버튼에 "지난번" — 그래도 C0부터 시작.
 * - 버튼을 누른 그 순간(사용자 동작 안)에 노선도 첫 말을 시작(iOS) → V1 노선도.
 */
import { useEffect } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { getVoice, speakNow } from '../../flow/voice';
import { usePinyang } from '../../pinyang/usePinyang';
import { to } from '../../routes';
import { line, ui } from '../../script';
import { CHAT_LANGS, HTML_LANG, type ChatLang } from '../../shared/lang';
import { chatStore, useChat } from '../../store/chatStore';
import { Stage } from '../../ui/Stage';
import { LANG_LABEL } from '../common';
import '../screens.css';

/** 이 언어로 지금 말할 수 있는지(소리 켬·음성 기능·목소리 있음 또는 아직 모름) */
function canSpeak(lang: ChatLang, soundOn: boolean): boolean {
  const { speech } = getVoice();
  return soundOn && speech.supported() && speech.hasVoice(lang) !== false;
}

export function Intro() {
  const navigate = useNavigate();
  const location = useLocation();
  const last = useChat((s) => s.lang);
  const soundOn = useChat((s) => s.soundOn);
  const py = usePinyang({ initialPlace: 'intro' });
  const { play } = py;
  useEffect(() => {
    play('wave');
  }, [play]);

  const pick = (lang: ChatLang) => {
    chatStore.getState().chooseLang(lang);
    // 누른 그 순간에 노선도 첫 말 시작 — V1의 useTalk가 이어받음
    if (canSpeak(lang, soundOn)) speakNow(lang, line(lang, 'lineHello'));
    navigate(to.line());
  };

  return (
    <Stage
      lang={last ?? 'en'}
      py={py}
      focusKey={location.pathname}
      soundToggleOnly
      answers={
        <div className="lang-grid">
          {CHAT_LANGS.map((l) => (
            <button
              key={l}
              type="button"
              className="ans lang-btn"
              lang={HTML_LANG[l]}
              onClick={() => pick(l)}
            >
              <span>{LANG_LABEL[l]}</span>
              {last === l && <span className="last-badge">{ui(l, 'lastTime')}</span>}
            </button>
          ))}
        </div>
      }
      bubble={CHAT_LANGS.map((l) => (
        <span key={l} className="bubble-line" lang={HTML_LANG[l]}>
          {line(l, 'chooseLang').join(' ')}
        </span>
      ))}
    />
  );
}
