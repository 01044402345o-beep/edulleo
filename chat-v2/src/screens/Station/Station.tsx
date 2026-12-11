/**
 * V2 코스 설명 (chat-v2/prd.md V2, task CV1.2).
 * - 위: 코스 카드 — 제목, 주제·버스 칩, 걷는 시간·거리, 출발역, 정류장 순서(번호, 지금 이야기하는 곳 강조), 공식 권장 시간.
 * - 핀냥이 2문장씩 설명(chat C3 조작: 멈춤·다시·다음·건너뛰기, 음성 실패면 멈춰 기다림).
 * - 끝(또는 건너뛰기)나면 '환호' + "코스 전체를 지도로 보여 줄게요!" → V3.
 */
import { useEffect, useMemo, useState } from 'react';
import { Navigate, useLocation, useNavigate, useParams } from 'react-router-dom';
import { useTalk } from '../../flow/useTalk';
import { usePinyang } from '../../pinyang/usePinyang';
import { to } from '../../routes';
import { line, ui } from '../../script';
import type { ChatLang } from '../../shared/lang';
import { chatStore, useChat } from '../../store/chatStore';
import { courseText } from '../../subway/courses';
import {
  getRoute,
  hasCourse,
  isTransitCourse,
  walkDistanceM,
  walkMinutes,
} from '../../subway/data';
import { Stage } from '../../ui/Stage';
import '../screens.css';
import { stationName, stationStartText, stopName } from '../subwayText';
import { stationPlan } from './stationPlan';
import './station.css';

export function Station() {
  const lang = useChat((s) => s.lang);
  const { sid } = useParams();
  if (!lang) return <Navigate to={to.intro()} replace />;
  if (!sid || !hasCourse(sid)) return <Navigate to={to.line()} replace />;
  return <StationView key={sid} lang={lang} sid={sid} />;
}

function StationView({ lang, sid }: { lang: ChatLang; sid: string }) {
  const navigate = useNavigate();
  const location = useLocation();
  const soundOn = useChat((s) => s.soundOn);
  const py = usePinyang({ initialPlace: 'dock' });
  const { play } = py;

  // 주소로 바로 들어와도 고른 역을 기억
  useEffect(() => {
    if (chatStore.getState().stationId !== sid) chatStore.getState().chooseStation(sid);
  }, [sid]);

  const plan = useMemo(() => stationPlan(lang, sid), [lang, sid]);
  const guideBubbles = useMemo(() => plan.map((b) => b.lines), [plan]);
  const [outro, setOutro] = useState(false);
  const outroBubbles = useMemo(() => [line(lang, 'showWholeCourse')], [lang]);
  const goMap = () => navigate(to.stationMap(sid));

  const talk = useTalk({
    lang,
    bubbles: outro ? outroBubbles : guideBubbles,
    soundOn,
    py,
    onFinish: () => {
      if (!outro) {
        play('cheer', { keepTalking: true });
        setOutro(true);
      } else goMap();
    },
  });

  // 목소리 없음 안내가 앞에 붙으면 묶음 번호가 하나 밀림
  const offset = talk.total - (outro ? outroBubbles.length : guideBubbles.length);
  const current = outro ? null : (plan[talk.index - offset] ?? null);
  const active = current?.stop ?? null;
  useEffect(() => {
    if (outro) return;
    play(active !== null ? 'point' : 'nod', { keepTalking: true });
  }, [talk.index, active, outro, play]);

  return (
    <Stage
      lang={lang}
      py={py}
      focusKey={outro ? `${location.pathname}#outro` : location.pathname}
      talk={talk}
      controls={outro ? 'basic' : 'full'}
      top={<CourseCard lang={lang} sid={sid} active={outro ? null : active} />}
    />
  );
}

function CourseCard({ lang, sid, active }: { lang: ChatLang; sid: string; active: number | null }) {
  const t = courseText(lang, sid);
  const route = getRoute(sid)!;
  const m = walkDistanceM(sid);
  const ride = isTransitCourse(sid);
  const names = route.stops.map((s) => stopName(lang, sid, s));
  return (
    <figure className="route-strip course-card">
      <figcaption className="route-title">{t?.title ?? stationName(lang, sid)}</figcaption>
      <p className="course-chips">
        {t?.theme && <span className="chip">{t.theme}</span>}
        {ride && <span className="chip chip--ride">{ui(lang, 'transitBadge')}</span>}
      </p>
      <p className="course-meta">
        {stationStartText(lang, sid)}
        {/* 걷는 거리 자료가 없는 코스(버스·셔틀만)는 분·km를 지어내지 않음 (CV1 r1 #3) */}
        {m > 0 && (
          <>
            {' · '}
            {ui(lang, 'walkTotal', { min: walkMinutes(m), km: (m / 1000).toFixed(1) })}
          </>
        )}
      </p>
      <ol className="route-nodes">
        {route.stops.map((s, i) => (
          <li
            key={s.id}
            className={active === i ? 'route-node on' : 'route-node'}
            aria-current={active === i ? 'step' : undefined}
            aria-label={i === 0 ? names[0] : `${ui(lang, 'stopLabel', { n: i })} ${names[i]}`}
          >
            <span aria-hidden="true">{i === 0 ? '🚇' : i}</span>
          </li>
        ))}
      </ol>
      <p className="route-now" aria-hidden="true">
        {active !== null ? names[active] : ''}
      </p>
      {t?.recommended && (
        <p className="course-rec">
          <span className="chip">{ui(lang, 'officialWalk')}</span> {t.recommended}
        </p>
      )}
    </figure>
  );
}
