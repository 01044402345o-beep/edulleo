/**
 * C1 인사 — 전체 화면 핀냥 (chat/prd.md C1, 9.5, task CH3.1).
 * - 들어오면 '등장'(아래 → 가운데) → 점프 → 손 흔들기. 말하는 입은 행동과 함께 계속.
 * - 인사 음성은 C0에서 버튼을 누른 순간 시작(speakNow) — useTalk가 이어받음.
 * - 음성이 정상으로 끝나면 1초 뒤 C2. 음성이 없거나 실패하면 [Next]를 기다림. [Next]는 늘 보임.
 * - 언어를 아직 안 골랐으면 C0으로.
 */
import { useEffect, useRef, useState } from 'react';
import { Navigate, useLocation, useNavigate } from 'react-router-dom';
import { useTalk } from '../../flow/useTalk';
import { usePinyang } from '../../pinyang/usePinyang';
import { to } from '../../routes';
import { line, ui } from '../../script';
import type { ChatLang } from '../../shared/lang';
import { useChat } from '../../store/chatStore';
import { Stage } from '../../ui/Stage';
import { FROM_GREET, GREET_NEXT_MS } from '../common';
import '../screens.css';

/** 등장(0.6s) 뒤 점프(0.6s) 뒤 손 흔들기 */
const JUMP_AT = 600;
const WAVE_AT = 1200;

export function Greet() {
  const lang = useChat((s) => s.lang);
  if (!lang) return <Navigate to={to.intro()} replace />;
  return <GreetScreen lang={lang} />;
}

function GreetScreen({ lang }: { lang: ChatLang }) {
  const navigate = useNavigate();
  const location = useLocation();
  const soundOn = useChat((s) => s.soundOn);
  const py = usePinyang({ initialPlace: 'intro' });

  // 등장은 말하기(useTalk)보다 먼저 — 행동을 시작하면 말하는 입이 멈추므로
  const { play } = py;
  useEffect(() => {
    play('appear');
  }, [play]);

  const leave = useRef<ReturnType<typeof setTimeout> | null>(null);
  const goNear = () => navigate(to.near(), { state: FROM_GREET });
  const [bubbles] = useState(() => [line(lang, 'greet')]);
  const talk = useTalk({
    lang,
    bubbles,
    soundOn,
    py,
    onFinish: (how) => {
      if (leave.current) clearTimeout(leave.current);
      if (how === 'auto') leave.current = setTimeout(goNear, GREET_NEXT_MS);
      else goNear();
    },
  });
  useEffect(
    () => () => {
      if (leave.current) clearTimeout(leave.current);
    },
    [],
  );

  // 점프·손 흔들기: 몸만 움직이고 입(말하기·자막만)은 계속
  useEffect(() => {
    const t1 = setTimeout(() => play('jump', { keepTalking: true }), JUMP_AT);
    const t2 = setTimeout(() => play('wave', { keepTalking: true }), WAVE_AT);
    return () => {
      clearTimeout(t1);
      clearTimeout(t2);
    };
  }, [play]);

  // 실패·재생 대기·자막만이면 제어 줄에 [Next ›]가 이미 있음 — 같은 버튼을 두 번 두지 않음
  const ctrlHasNext = talk.status !== 'speaking' && talk.status !== 'done';
  return (
    <Stage
      lang={lang}
      py={py}
      focusKey={location.pathname}
      talk={talk}
      answers={
        ctrlHasNext ? undefined : (
          <button type="button" className="ans next-corner" onClick={talk.skipAll}>
            {ui(lang, 'next')}
          </button>
        )
      }
    />
  );
}
