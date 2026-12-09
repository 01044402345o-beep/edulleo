/**
 * 대화 틀 (chat/prd.md 4장 공통 배치, 9.3, 11장, task CH2.5).
 * 위에서 아래로: 머리줄(로고·알약·⋯) → 위쪽 내용 → 답 버튼 → 말풍선(자막) + 진행 점 + 제어 줄 → 핀냥.
 * 전체 화면 자리(C1)에서는 핀냥 아래에 큰 자막.
 * - 말풍선: aria-live="polite", 제목 역할(tabindex=-1). 단계(focusKey)가 바뀌면 말풍선으로 초점.
 * - 모든 제어는 진짜 버튼. 말풍선 누르기는 보조(제어가 'full'일 때 다음 묶음).
 */
import { useEffect, useRef, type ReactNode } from 'react';
import { useDemo } from '../domain/location';
import { Pinyang } from '../pinyang/Pinyang';
import type { PinyangControl } from '../pinyang/usePinyang';
import { ui } from '../script';
import { HTML_LANG, type ChatLang } from '../shared/lang';
import type { TalkControl } from '../flow/useTalk';
import { MicButton, type MicProps } from './MicButton';
import { MoreMenu, SoundToggle } from './MoreMenu';
import './stage.css';

export type StageProps = {
  /** 화면 글 언어 (C0처럼 아직 모르면 저장된 언어 또는 en) */
  lang: ChatLang;
  py: PinyangControl;
  /** 단계가 바뀌었다는 표시(보통 주소). 바뀌면 말풍선으로 초점 */
  focusKey: string;
  talk?: TalkControl;
  /** talk 대신 직접 그리는 말풍선 내용(C0 네 언어) */
  bubble?: ReactNode;
  /** full = 진행 점 + [멈춤][다시][다음][건너뛰기] (C3). basic = 필요할 때만(실패·재생 대기·자막만·멈춤) */
  controls?: 'full' | 'basic';
  answers?: ReactNode;
  top?: ReactNode;
  mic?: Omit<MicProps, 'lang' | 'py'>;
  /** "Demo location" 알약. 주지 않으면 시연용 위치가 켜져 있을 때 */
  demo?: boolean;
  /** ⋯ 메뉴 대신 작은 소리 끄기(C0) */
  soundToggleOnly?: boolean;
};

export function Stage({
  lang,
  py,
  focusKey,
  talk,
  bubble,
  controls = 'basic',
  answers,
  top,
  mic,
  demo,
  soundToggleOnly = false,
}: StageProps) {
  const demoOn = useDemo();
  const showDemo = demo ?? demoOn;
  const head = useRef<HTMLDivElement>(null);
  useEffect(() => {
    head.current?.focus({ preventScroll: true });
  }, [focusKey]);

  const textOnly = talk?.mode === 'textOnly';
  const bubbleClick = controls === 'full' && talk ? talk.next : undefined;

  const say = (
    <div className="say">
      <div className="bubble" aria-live="polite" onClick={bubbleClick}>
        <div ref={head} role="heading" aria-level={2} tabIndex={-1} className="bubble-text">
          {talk ? <span lang={HTML_LANG[talk.lang]}>{talk.text}</span> : bubble}
        </div>
      </div>
      {talk && <Controls talk={talk} mode={controls} />}
    </div>
  );

  return (
    <div className="stage" data-place={py.place} lang={HTML_LANG[lang]}>
      <header className="bar">
        <span className="logo">Edulleo</span>
        <span className="pills">
          {showDemo && <span className="pill">{ui(lang, 'demoLocation')}</span>}
          {textOnly && <span className="pill">{ui(lang, 'textOnly')}</span>}
        </span>
        {soundToggleOnly ? <SoundToggle lang={lang} /> : <MoreMenu lang={lang} />}
      </header>
      {top && <main className="top">{top}</main>}
      <section className="talk">
        {answers && <div className="answers">{answers}</div>}
        {mic && <MicButton lang={lang} py={py} {...mic} />}
        {/* 말풍선은 늘 같은 자리(DOM) — 자리가 바뀌어도 다시 만들어지지 않아 초점·읽는 위치가 유지됨.
            전체 화면 자리에서는 CSS order로 핀냥 아래에 보임 */}
        {say}
        <div {...py.slotProps}>
          <Pinyang {...py.pinyangProps} />
        </div>
      </section>
    </div>
  );
}

function Controls({ talk, mode }: { talk: TalkControl; mode: 'full' | 'basic' }) {
  const L = talk.lang;
  const { status } = talk;
  const last = talk.index >= talk.total - 1;

  if (mode === 'basic') {
    if (status === 'failed')
      return (
        <div className="ctrl">
          <button type="button" onClick={talk.again}>
            {ui(L, 'playAgain')}
          </button>
          <button type="button" onClick={talk.next}>
            {ui(L, 'next')}
          </button>
        </div>
      );
    if (status === 'waitPlay')
      return (
        <div className="ctrl">
          <button type="button" onClick={talk.play}>
            {ui(L, 'play')}
          </button>
          <button type="button" onClick={talk.next}>
            {ui(L, 'next')}
          </button>
        </div>
      );
    if (status === 'textOnly' || status === 'paused')
      return (
        <div className="ctrl">
          {status === 'paused' && (
            <button type="button" onClick={talk.resume}>
              {ui(L, 'resume')}
            </button>
          )}
          <button type="button" onClick={talk.next}>
            {ui(L, 'next')}
          </button>
        </div>
      );
    return null;
  }

  const stopped = status === 'paused' || status === 'waitPlay';
  return (
    <>
      <div
        className="dots"
        role="img"
        aria-label={ui(L, 'progress', { n: talk.index + 1, total: talk.total })}
      >
        {Array.from({ length: talk.total }, (_, i) => (
          <i key={i} className={i === talk.index ? 'on' : undefined} />
        ))}
      </div>
      <div className="ctrl">
        {status !== 'textOnly' && (
          <button type="button" onClick={stopped ? talk.play : talk.pause}>
            {stopped ? ui(L, status === 'waitPlay' ? 'play' : 'resume') : ui(L, 'pause')}
          </button>
        )}
        <button type="button" onClick={talk.again}>
          {status === 'failed' ? ui(L, 'playAgain') : ui(L, 'again')}
        </button>
        <button type="button" onClick={talk.next}>
          {ui(L, 'next')}
        </button>
        {!last && (
          <button type="button" onClick={talk.skipAll}>
            {ui(L, 'skipAll')}
          </button>
        )}
      </div>
    </>
  );
}
