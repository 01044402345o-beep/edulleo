/**
 * V3 목적지 고르기 — 코스 지도 (chat-v2/prd.md V3, task CV1.3).
 * - 위: 코스 지도(걷는 길 초록 실선·버스 구간 주황 점선·번호 정류장·출발역 🚇). 지도 서버 자동 전환, 모두 실패면 약도.
 * - 아래: 정류장 버튼(번호·이름·앞 지점에서 걷는 분 또는 "버스·셔틀", 다녀온 곳 ✓). 출발역은 뺌.
 * - 정류장을 누르면 V4. 다녀온 곳이 있으면 "다음은 어디로 갈까요?".
 */
import { useEffect, useMemo } from 'react';
import { Navigate, useLocation, useNavigate, useParams } from 'react-router-dom';
import { useTalk } from '../../flow/useTalk';
import { usePinyang } from '../../pinyang/usePinyang';
import { to } from '../../routes';
import { line, ui } from '../../script';
import type { ChatLang } from '../../shared/lang';
import { useChat } from '../../store/chatStore';
import { courseText } from '../../subway/courses';
import { destinations, hasCourse } from '../../subway/data';
import { stopKey } from '../../subway/target';
import { SubwayMap } from '../../map/SubwayMap';
import { Stage } from '../../ui/Stage';
import '../screens.css';
import {
  courseMapData,
  rideInto,
  stationName,
  stopIndex,
  stopName,
  walkMinInto,
} from '../subwayText';
import './stationMap.css';

export function StationMap() {
  const lang = useChat((s) => s.lang);
  const { sid } = useParams();
  if (!lang) return <Navigate to={to.intro()} replace />;
  if (!sid || !hasCourse(sid)) return <Navigate to={to.line()} replace />;
  return <StationMapView key={sid} lang={lang} sid={sid} />;
}

function StationMapView({ lang, sid }: { lang: ChatLang; sid: string }) {
  const navigate = useNavigate();
  const location = useLocation();
  const soundOn = useChat((s) => s.soundOn);
  const visited = useChat((s) => s.visited);
  const py = usePinyang({ initialPlace: 'dock' });
  const { play } = py;
  const stops = useMemo(() => destinations(sid), [sid]);
  const anyVisited = stops.some((s) => visited.includes(stopKey(sid, s.id)));

  const bubbles = useMemo(
    () => [line(lang, anyVisited ? 'pickNext' : 'pickDest')],
    [lang, anyVisited],
  );
  const talk = useTalk({ lang, bubbles, soundOn, py });
  useEffect(() => {
    play('point', { keepTalking: true });
  }, [play]);

  const map = useMemo(() => courseMapData(sid), [sid]);
  const title = courseText(lang, sid)?.title ?? stationName(lang, sid);

  return (
    <Stage
      lang={lang}
      py={py}
      focusKey={location.pathname}
      talk={talk}
      top={
        <SubwayMap
          points={map.points}
          lines={map.lines}
          label={ui(lang, 'courseMapLabel', { course: title })}
          fallbackText={ui(lang, 'mapFallback')}
        />
      }
      answers={
        <div className="stop-grid">
          {stops.map((s) => {
            const no = stopIndex(sid, s.id);
            const done = visited.includes(stopKey(sid, s.id));
            const min = walkMinInto(sid, s.id);
            return (
              <button
                key={s.id}
                type="button"
                className="ans stop-btn"
                onClick={() => navigate(to.go(sid, s.id))}
              >
                <span className="stop-no" aria-hidden="true">
                  {done ? '✓' : no}
                </span>
                <span className="stop-text">
                  <span className="stop-name">
                    <span className="sr-only">{ui(lang, 'stopLabel', { n: no })} </span>
                    {stopName(lang, sid, s)}
                    {s.approx && <span aria-hidden="true"> ≈</span>}
                  </span>
                  <span className="stop-min">
                    {rideInto(sid, s.id)
                      ? ui(lang, 'transitBadge')
                      : min !== null
                        ? ui(lang, 'walkMin', { min })
                        : ''}
                    {done && ` · ${ui(lang, 'visited')}`}
                  </span>
                </span>
              </button>
            );
          })}
        </div>
      }
    />
  );
}
