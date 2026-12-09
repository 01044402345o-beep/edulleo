/**
 * ⋯ 메뉴 (chat/prd.md 4장 공통 요소, 6장, 7.2, 11장): 언어 바꾸기·소리 켜기/끄기·(위치를 거절했으면) 위치 다시 시도·처음부터·정보.
 * 열면 첫 항목에 초점, Esc·바깥 누름·[Close]로 닫으면 ⋯ 버튼으로 초점 복귀.
 */
import { useEffect, useId, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { to } from '../routes';
import { joinSentences, line, ui } from '../script';
import { HTML_LANG, type ChatLang } from '../shared/lang';
import { chatStore, useChat } from '../store/chatStore';
import { getVoice, requirePlay } from '../flow/voice';
import { retryLocation, useLocationDenied } from '../domain/location';

export function MoreMenu({ lang }: { lang: ChatLang }) {
  const [open, setOpen] = useState(false);
  const [info, setInfo] = useState(false);
  const soundOn = useChat((s) => s.soundOn);
  const locationDenied = useLocationDenied();
  const navigate = useNavigate();
  const btn = useRef<HTMLButtonElement>(null);
  const first = useRef<HTMLButtonElement>(null);
  const panelId = useId();

  const panel = useRef<HTMLDivElement>(null);
  // 닫은 뒤(초점 가두기를 푼 다음) ⋯ 버튼으로 초점을 돌려줌
  const refocus = useRef(false);
  useEffect(() => {
    if (!open) {
      if (refocus.current) btn.current?.focus();
      refocus.current = false;
      return;
    }
    first.current?.focus();
    // 초점 가두기: 패널 밖으로 초점이 나가면 첫 항목으로
    const onFocusIn = (e: FocusEvent) => {
      if (panel.current && !panel.current.contains(e.target as Node)) first.current?.focus();
    };
    document.addEventListener('focusin', onFocusIn);
    return () => document.removeEventListener('focusin', onFocusIn);
  }, [open]);

  const close = () => {
    refocus.current = true;
    setOpen(false);
    setInfo(false);
  };

  const toggleSound = () => {
    const next = !soundOn;
    if (!next) getVoice().speech.cancel();
    else requirePlay(); // 켤 때: 다음 말은 [▶ Play](사용자 동작 안에서 시작)
    chatStore.getState().setSoundOn(next);
  };

  return (
    <>
      <button
        ref={btn}
        type="button"
        className="more"
        aria-label={ui(lang, 'more')}
        aria-haspopup="dialog"
        aria-expanded={open}
        aria-controls={open ? panelId : undefined}
        onClick={() => (open ? close() : setOpen(true))}
      >
        ⋯
      </button>
      {open && (
        <div className="menu-scrim" onClick={close}>
          <div
            id={panelId}
            className="menu-panel"
            role="dialog"
            aria-modal="true"
            aria-label={ui(lang, 'more')}
            lang={HTML_LANG[lang]}
            onClick={(e) => e.stopPropagation()}
            ref={panel}
            onKeyDown={(e) => {
              if (e.key === 'Escape') {
                e.stopPropagation();
                close();
                return;
              }
              if (e.key === 'Tab' && panel.current) {
                // Tab·Shift+Tab을 패널 안에서 돌림
                const items = [...panel.current.querySelectorAll<HTMLElement>('button')];
                const i = items.indexOf(document.activeElement as HTMLElement);
                const last = items.length - 1;
                if (e.shiftKey && i <= 0) {
                  e.preventDefault();
                  items[last]?.focus();
                } else if (!e.shiftKey && i === last) {
                  e.preventDefault();
                  items[0]?.focus();
                }
              }
            }}
          >
            <button
              ref={first}
              type="button"
              className="menu-item"
              onClick={() => {
                close();
                navigate(to.intro());
              }}
            >
              {ui(lang, 'changeLanguage')}
            </button>
            <button
              type="button"
              className="menu-item"
              aria-pressed={!soundOn}
              onClick={toggleSound}
            >
              {soundOn ? ui(lang, 'soundOff') : ui(lang, 'soundOn')}
            </button>
            {locationDenied && (
              <button
                type="button"
                className="menu-item"
                onClick={() => {
                  retryLocation(); // C2가 다시 위치를 물음(누르면 그때 요청)
                  close();
                  navigate(to.near());
                }}
              >
                {ui(lang, 'useLocation')}
              </button>
            )}
            <button
              type="button"
              className="menu-item"
              onClick={() => {
                getVoice().speech.cancel();
                chatStore.getState().startOver();
                retryLocation();
                close();
                navigate(to.intro(), { replace: true });
              }}
            >
              {ui(lang, 'startOver')}
            </button>
            <button
              type="button"
              className="menu-item"
              aria-expanded={info}
              onClick={() => setInfo((v) => !v)}
            >
              {ui(lang, 'info')}
            </button>
            {info && (
              <div className="menu-info">
                <p>{ui(lang, 'infoSample')}</p>
                <p>{ui(lang, 'infoCredits')}</p>
                <p>{ui(lang, 'infoPrivacy')}</p>
                <p>{ui(lang, 'infoVoice')}</p>
                <p>{joinSentences(lang, line(lang, 'voicePrivacy'))}</p>
                <p>{ui(lang, 'infoUpdate')}</p>
              </div>
            )}
            <button type="button" className="menu-item menu-close" onClick={close}>
              {ui(lang, 'close')}
            </button>
          </div>
        </div>
      )}
    </>
  );
}

/** C0의 작은 소리 끄기 (스크린리더와 음성이 겹치지 않게, PRD 11장) */
export function SoundToggle({ lang }: { lang: ChatLang }) {
  const soundOn = useChat((s) => s.soundOn);
  return (
    <button
      type="button"
      className="sound-toggle"
      aria-pressed={!soundOn}
      onClick={() => {
        if (soundOn) getVoice().speech.cancel();
        else requirePlay();
        chatStore.getState().setSoundOn(!soundOn);
      }}
    >
      {soundOn ? `🔇 ${ui(lang, 'soundOff')}` : `🔊 ${ui(lang, 'soundOn')}`}
    </button>
  );
}
