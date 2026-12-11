/**
 * V1 노선도 — 역 고르기 (chat-v2/prd.md V1, task CV1.1).
 * - 판암 → 반석 22역 세로 1줄 목록(위쪽, 스크롤). 처음 열면 대전역이 보이게.
 * - 코스 있는 역: 초록(걷는 코스) / 주황(버스·택시·셔틀 코스). 누르면 바로 V2.
 * - 코스 없는 역: 회색, aria-disabled — 누르면 핀냥 "이 역은 아직 코스가 없어요"(이동 없음).
 * - 역 사이: 지하철 이동 시간(대전교통공사 공식 값, 분으로 반올림).
 * - 역 이름 아래: 코스 주제(고른 언어).
 * - 첫 말: "안녕하세요, 핀냥이에요! 지하철역을 선택해 주세요."
 */
import { useEffect, useMemo, useRef, useState } from 'react';
import { Navigate, useLocation, useNavigate } from 'react-router-dom';
import { useTalk } from '../../flow/useTalk';
import { usePinyang } from '../../pinyang/usePinyang';
import { to } from '../../routes';
import { line, ui } from '../../script';
import type { ChatLang } from '../../shared/lang';
import { chatStore, useChat } from '../../store/chatStore';
import { courseText } from '../../subway/courses';
import { hasCourse, SEGMENT_SEC, STATIONS } from '../../subway/data';
import { stationKind } from '../subwayText';
import { Stage } from '../../ui/Stage';
import '../screens.css';
import './line.css';

/** 처음 보이게 할 역 */
const FOCUS_STATION = 'daejeon';

export function Line() {
  const lang = useChat((s) => s.lang);
  if (!lang) return <Navigate to={to.intro()} replace />;
  return <LineView lang={lang} />;
}

function LineView({ lang }: { lang: ChatLang }) {
  const navigate = useNavigate();
  const location = useLocation();
  const soundOn = useChat((s) => s.soundOn);
  const py = usePinyang({ initialPlace: 'dock' });
  const { play } = py;
  // 코스 없는 역을 누른 횟수(같은 역을 또 눌러도 다시 말하게)
  const [noCourseTap, setNoCourseTap] = useState(0);
  const bubbles = useMemo(
    () => [line(lang, noCourseTap ? 'noCourse' : 'lineHello')],
    [lang, noCourseTap],
  );
  const talk = useTalk({ lang, bubbles, soundOn, py });
  useEffect(() => {
    play(noCourseTap ? 'tilt' : 'wave');
  }, [noCourseTap, play]);

  const list = useRef<HTMLOListElement>(null);
  useEffect(() => {
    const box = list.current;
    const row = box?.querySelector<HTMLElement>(`[data-sid="${FOCUS_STATION}"]`);
    if (box && row) box.scrollTop = Math.max(0, row.offsetTop - box.clientHeight / 3);
  }, []);

  const pick = (sid: string) => {
    if (!hasCourse(sid)) {
      setNoCourseTap((n) => n + 1);
      return;
    }
    chatStore.getState().chooseStation(sid);
    navigate(to.station(sid));
  };

  return (
    <Stage
      lang={lang}
      py={py}
      focusKey={`${location.pathname}#${noCourseTap}`}
      talk={talk}
      top={
        <nav className="line1" aria-label={ui(lang, 'lineTitle')}>
          <h1 className="line1-title">{ui(lang, 'lineTitle')}</h1>
          <ol className="line1-list" ref={list}>
            {STATIONS.map((st, i) => {
              const kind = stationKind(st.id);
              const theme = kind === 'none' ? null : courseText(lang, st.id)?.theme;
              const sec = SEGMENT_SEC[i];
              return (
                <li key={st.id} className="line1-item" data-sid={st.id}>
                  <button
                    type="button"
                    className={`line1-st line1-st--${kind}`}
                    aria-disabled={kind === 'none' ? 'true' : undefined}
                    onClick={() => pick(st.id)}
                  >
                    <span className="line1-dot" aria-hidden="true" />
                    <span className="line1-text">
                      <span className="line1-name">{st.name[lang]}</span>
                      {kind === 'none' ? (
                        <span className="line1-sub">{ui(lang, 'noCourseBadge')}</span>
                      ) : (
                        <span className="line1-sub">
                          {theme}
                          {kind === 'ride' && (
                            <span className="line1-ride"> · {ui(lang, 'transitBadge')}</span>
                          )}
                        </span>
                      )}
                    </span>
                  </button>
                  {sec !== undefined && (
                    <span className="line1-gap">
                      {ui(lang, 'subwayMin', { min: Math.max(1, Math.round(sec / 60)) })}
                    </span>
                  )}
                </li>
              );
            })}
          </ol>
        </nav>
      }
    />
  );
}
