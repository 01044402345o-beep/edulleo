/**
 * C2 위치 확인과 코스 묻기 (chat/prd.md C2, 4.3, 6장, task CH3.1).
 * 1. 핀냥(전체 화면 → 대화 자리)이 위치를 물음: [Use my location] [Show all courses]. 위치는 버튼을 눌렀을 때만.
 * 2. 가까움(3km 이내 코스 1개 이상) / 멂(+ [Pretend I'm in Daejeon]) / 거절·실패·10초 초과 → 전체 코스.
 * 3. 코스 카드(버튼): 이름·정류장 수·거리·걸리는 시간, 가까울 때만 "출발점까지 약 ○분(직선 기준)".
 * 4. 말로 고르기: 화면에 보이는 순서가 번호.
 * 시연용 위치(?demo=1·Pretend)면 묻지 않고 대전역 기준 결과 + "Demo location" 알약.
 */
import { useEffect, useMemo, useRef, useState } from 'react';
import { Navigate, useLocation, useNavigate } from 'react-router-dom';
import {
  classify,
  DEMO_POS,
  isDemo,
  locate,
  setDemo,
  walkMinutes,
  type CourseDistance,
  type Nearness,
  isLocationDenied,
  useDemo,
  useLocationDenied,
} from '../../domain/location';
import { useTalk } from '../../flow/useTalk';
import { usePinyang } from '../../pinyang/usePinyang';
import { to } from '../../routes';
import { courseTitle, line, ui } from '../../script';
import { courses, type ContentCourse } from '../../shared/data';
import { HTML_LANG, type ChatLang } from '../../shared/lang';
import { chatStore, useChat } from '../../store/chatStore';
import { Stage } from '../../ui/Stage';
import { matchCourse, pickFromAlternatives } from '../../voice/match';
import { durationText } from '../common';
import '../screens.css';

/** all.denied: 위치를 거절해서 전체 코스(⋯ 메뉴로 다시 시도하면 묻기로 돌아감) */
type Phase = { kind: 'ask' } | { kind: 'locating' } | { kind: 'all'; denied?: boolean } | Nearness;

function firstPhase(): Phase {
  if (isDemo()) return classify(DEMO_POS);
  // 거절했으면 다시 묻지 않음(PRD 6장)
  if (isLocationDenied()) return { kind: 'all', denied: true };
  return { kind: 'ask' };
}

export function AskCourse() {
  const lang = useChat((s) => s.lang);
  if (!lang) return <Navigate to={to.intro()} replace />;
  return <AskCourseScreen lang={lang} />;
}

function bubblesFor(lang: ChatLang, phase: Phase): string[][] {
  switch (phase.kind) {
    case 'ask':
    case 'locating':
      return [line(lang, 'askLocation')];
    case 'near':
      return [
        phase.near.length === 1
          ? line(lang, 'nearOne')
          : line(lang, 'nearMany', { n: phase.near.length }),
      ];
    case 'far':
      return [line(lang, 'far')];
    case 'all':
      return [line(lang, 'allCourses')];
  }
}

const byId = new Map(courses.map((c) => [c.id, c]));

function AskCourseScreen({ lang }: { lang: ChatLang }) {
  const navigate = useNavigate();
  const location = useLocation();
  const soundOn = useChat((s) => s.soundOn);
  const fromGreet = (location.state as { from?: string } | null)?.from === 'hello';
  const py = usePinyang({ initialPlace: fromGreet ? 'full' : 'dock' });
  const { setPlace, play } = py;
  useEffect(() => {
    setPlace('dock');
  }, [setPlace]);

  const [phase, setPhase] = useState<Phase>(firstPhase);
  // 시연용 위치가 켜지는 순간(주소에 ?demo=1이 붙음 등) 어느 단계든 대전역 기준으로 다시 계산
  const demoOn = useDemo();
  const [seenDemo, setSeenDemo] = useState(demoOn);
  if (demoOn !== seenDemo) {
    setSeenDemo(demoOn);
    if (demoOn) setPhase(classify(DEMO_POS));
  }
  // ⋯ 메뉴에서 "위치 다시 시도" → 다시 묻기
  const denied = useLocationDenied();
  if (!denied && phase.kind === 'all' && phase.denied) setPhase({ kind: 'ask' });
  const alive = useRef(true);
  useEffect(() => {
    alive.current = true; // StrictMode가 effect를 다시 돌려도 살아 있음
    return () => {
      alive.current = false;
    };
  }, []);

  const bubbles = useMemo(() => bubblesFor(lang, phase), [lang, phase]);
  const talk = useTalk({ lang, bubbles, soundOn, py });

  const locateMe = async () => {
    play('nod');
    setPhase({ kind: 'locating' });
    const r = await locate();
    if (!alive.current) return;
    // 기다리는 사이 시연 위치가 켜졌으면 실제 결과는 버림(이미 대전역 기준)
    if (isDemo()) return;
    setPhase(
      r.kind === 'pos'
        ? classify(r.pos)
        : { kind: 'all', denied: r.kind === 'denied' || undefined },
    );
  };
  const showAll = () => {
    play('nod');
    setPhase({ kind: 'all' });
  };
  const pretend = () => {
    play('nod');
    setDemo(true);
    setPhase(classify(DEMO_POS));
  };
  const pick = (id: string) => {
    chatStore.getState().chooseCourse(id);
    navigate(to.courseIntro(id));
  };

  // 보이는 순서(말로 고를 때 번호): 가까움 → 가까운 코스 + 조금 먼 코스, 멂 → 가까운 순, 전체 → 데이터 순
  const groups: {
    near: readonly CourseDistance[] | null;
    rest: readonly (CourseDistance | ContentCourse)[];
  } | null =
    phase.kind === 'near'
      ? { near: phase.near, rest: phase.farther }
      : phase.kind === 'far'
        ? { near: null, rest: phase.all }
        : phase.kind === 'all'
          ? { near: null, rest: courses }
          : null;
  const shown = groups
    ? [...(groups.near ?? []), ...groups.rest].map((x) => ('courseId' in x ? x.courseId : x.id))
    : [];

  const card = (x: CourseDistance | ContentCourse, near: boolean) => {
    const c = 'courseId' in x ? byId.get(x.courseId) : x;
    if (!c) return null;
    return (
      <li key={c.id}>
        <button type="button" className="course-card" onClick={() => pick(c.id)}>
          <span className="course-name">{courseTitle(lang, c)}</span>
          <span className="course-meta">
            {[
              ui(lang, 'stopsCount', { n: c.stops.length }),
              ui(lang, 'distanceKm', { km: c.distanceKm }),
              durationText(lang, c.durationMin),
            ].join(' · ')}
          </span>
          {near && 'startKm' in x && (
            <span className="course-start">
              {ui(lang, 'toStart', { min: walkMinutes(x.startKm) })}
            </span>
          )}
        </button>
      </li>
    );
  };

  const asking = phase.kind === 'ask' || phase.kind === 'locating';
  return (
    <Stage
      lang={lang}
      py={py}
      focusKey={location.pathname}
      talk={talk}
      top={
        groups && (
          <div className="courses" lang={HTML_LANG[lang]}>
            {groups.near && (
              <ul className="course-list">{groups.near.map((x) => card(x, true))}</ul>
            )}
            {groups.near && groups.rest.length > 0 && (
              <p className="farther">{ui(lang, 'aBitFarther')}</p>
            )}
            {groups.rest.length > 0 && (
              <ul className="course-list">{groups.rest.map((x) => card(x, false))}</ul>
            )}
          </div>
        )
      }
      answers={
        asking ? (
          <>
            <button
              type="button"
              className="ans primary"
              disabled={phase.kind === 'locating'}
              onClick={() => void locateMe()}
            >
              {ui(lang, 'useLocation')}
            </button>
            <button
              type="button"
              className="ans"
              disabled={phase.kind === 'locating'}
              onClick={showAll}
            >
              {ui(lang, 'showAllCourses')}
            </button>
          </>
        ) : phase.kind === 'far' ? (
          <button type="button" className="link-btn" onClick={pretend}>
            {ui(lang, 'pretendDaejeon')}
          </button>
        ) : undefined
      }
      mic={
        groups
          ? {
              onHeard: (texts) => {
                const id = pickFromAlternatives(texts, (t) => matchCourse(lang, t, shown));
                if (!id) return false;
                pick(id);
                return true;
              },
            }
          : undefined
      }
    />
  );
}
