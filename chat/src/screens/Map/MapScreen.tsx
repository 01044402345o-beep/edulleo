/**
 * C4 코스 지도 + 목적지 묻기 (chat/prd.md C4, task CH3.3).
 * - 위쪽: 기존 앱과 같은 코스 지도(OSM 실제 지도·출발점 이름표·번호 핀·도보 경로·구간 분 칩), 안 되면 약도.
 *   핀(또는 핀에서 Enter·Space) → C5 확인. 핀은 늘 번호(다녀온 ✓는 아래 버튼에만).
 * - 아래: 핀냥(지도 화면용 작은 자리) + "Where shall we go first?"(다녀온 곳이 있으면 "Where next?").
 *   약도로 바뀌면 그때 한 번 "I can't load the map right now…"를 먼저 말함.
 * - 정류장 버튼 2×2: 번호·이름·앞 정류장에서 도보 분(늘 보이고 읽힘), 다녀온 곳 ✓, 처음엔 1번 추천.
 * - 말로 고르기(번호·이름) — 오프라인이면 마이크 숨김. 말로 골라도 C5 확인을 거침.
 */
import { useEffect, useMemo, useState } from 'react';
import { Navigate, useLocation, useNavigate, useParams } from 'react-router-dom';
import { useTalk } from '../../flow/useTalk';
import { CourseMap, type CourseMapText } from '../../map/CourseMap';
import { usePinyang } from '../../pinyang/usePinyang';
import { to } from '../../routes';
import { courseTitle, line, placeName, ui } from '../../script';
import { getBundle, type CourseBundle } from '../../shared/data';
import { textFor, type ChatLang } from '../../shared/lang';
import type { MapLeg, MapStop } from '../../shared/map';
import { chatStore, useChat } from '../../store/chatStore';
import { Stage } from '../../ui/Stage';
import { matchStop, pickFromAlternatives } from '../../voice/match';
import './map.css';

export function MapScreen() {
  const lang = useChat((s) => s.lang);
  const { courseId } = useParams();
  const bundle = courseId ? getBundle(courseId) : undefined;
  if (!lang) return <Navigate to={to.intro()} replace />;
  if (!bundle) return <Navigate to={to.near()} replace />;
  return <MapView key={bundle.course.id} lang={lang} bundle={bundle} />;
}

/** 지금 온라인인지(오프라인이면 마이크를 숨김) */
function useOnline(): boolean {
  const [on, setOn] = useState(
    () => typeof navigator === 'undefined' || navigator.onLine !== false,
  );
  useEffect(() => {
    const up = () => setOn(true);
    const down = () => setOn(false);
    window.addEventListener('online', up);
    window.addEventListener('offline', down);
    return () => {
      window.removeEventListener('online', up);
      window.removeEventListener('offline', down);
    };
  }, []);
  return on;
}

function MapView({ lang, bundle }: { lang: ChatLang; bundle: CourseBundle }) {
  const navigate = useNavigate();
  const location = useLocation();
  const soundOn = useChat((s) => s.soundOn);
  const visited = useChat((s) => s.visited);
  const online = useOnline();
  const py = usePinyang({ initialPlace: 'mini' });
  const { course, places, route } = bundle;

  // 주소로 바로 들어와도 고른 코스를 기억
  useEffect(() => {
    if (chatStore.getState().courseId !== course.id) chatStore.getState().chooseCourse(course.id);
  }, [course.id]);

  const stopIds = useMemo(() => places.map((p) => p.id), [places]);
  const mapStops = useMemo<MapStop[]>(
    () =>
      places.map((p, i) => ({
        id: p.id,
        no: i + 1,
        name: placeName(lang, p),
        category: p.category,
        geo: p.geo,
      })),
    [lang, places],
  );
  const mapStart = useMemo(
    () => ({ label: textFor(lang, course.start.name, course.start.nameKo), geo: course.start.geo }),
    [lang, course.start],
  );
  // 기존 앱 Course 화면과 같은 조합: 선 = route.json 구간, 분 = 도착 장소의 walkMinFromPrev
  const routeLine = useMemo(
    () => route.legs.flatMap((leg, i) => (i === 0 ? leg.path : leg.path.slice(1))),
    [route.legs],
  );
  const mapLegs = useMemo<MapLeg[]>(
    () =>
      route.legs.flatMap((leg) => {
        const p = places.find((s) => s.id === leg.to);
        return p
          ? [{ path: leg.path, label: ui(lang, 'walkMin', { min: p.walkMinFromPrev }) }]
          : [];
      }),
    [route.legs, places, lang],
  );
  const mapText = useMemo<CourseMapText>(
    () => ({
      fallback: ui(lang, 'mapFallback'),
      sketchNote: ui(lang, 'sketchNote'),
      routeSource: ui(lang, 'routeSource'),
      stream: ui(lang, 'mapStream'),
      toStation: ui(lang, 'mapToDaejeonStn'),
    }),
    [lang],
  );

  const doneHere = places.filter((p) => visited.includes(p.id));
  const first = doneHere.length === 0;
  const [sketched, setSketched] = useState(false);
  const bubbles = useMemo(() => {
    const ask = line(lang, first ? 'whereFirst' : 'whereNext');
    return sketched ? [line(lang, 'sketchMap'), ask] : [ask];
  }, [lang, first, sketched]);
  const talk = useTalk({ lang, bubbles, soundOn, py });

  const pick = (id: string) => navigate(to.go(id));

  return (
    <Stage
      lang={lang}
      py={py}
      focusKey={location.pathname}
      talk={talk}
      top={
        <CourseMap
          stops={mapStops}
          onSelect={pick}
          label={courseTitle(lang, course)}
          route={routeLine}
          start={mapStart}
          legs={mapLegs}
          text={mapText}
          onSketch={() => setSketched(true)}
        />
      }
      answers={
        <div className="stop-grid">
          {places.map((p, i) => {
            const done = visited.includes(p.id);
            const recommend = first && i === 0;
            return (
              <button
                key={p.id}
                type="button"
                className={recommend ? 'ans stop-btn primary' : 'ans stop-btn'}
                onClick={() => pick(p.id)}
              >
                <span className="stop-no" aria-hidden="true">
                  {done ? '✓' : i + 1}
                </span>
                <span className="stop-text">
                  <span className="stop-name">
                    <span className="sr-only">{ui(lang, 'stopLabel', { n: i + 1 })} </span>
                    {placeName(lang, p)}
                  </span>
                  <span className="stop-min">
                    {ui(lang, 'walkMin', { min: p.walkMinFromPrev })}
                    {done && <span className="sr-only"> · {ui(lang, 'visited')}</span>}
                  </span>
                </span>
              </button>
            );
          })}
        </div>
      }
      mic={
        online
          ? {
              onHeard: (texts) => {
                const id = pickFromAlternatives(texts, (t) => matchStop(lang, t, stopIds));
                if (!id) return false;
                pick(id); // 말로 골라도 C5 확인을 거침
                return true;
              },
            }
          : undefined
      }
    />
  );
}
