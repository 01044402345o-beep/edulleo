/**
 * C8 다음 행선지 (chat/prd.md C8, task CH3.5).
 * - 코스에 안 가 본 곳이 남았으면 → C4("Where next?", 다녀온 곳 ✓). 주소를 바꿔 감(뒤로 가기가 이 화면에 걸리지 않게).
 * - 4곳 모두 다녀왔으면 핀냥 '환호' + "You finished the course!" [Back to start] [Try the other course].
 */
import { useEffect, useMemo } from 'react';
import { Navigate, useLocation, useNavigate, useParams } from 'react-router-dom';
import { useTalk } from '../../flow/useTalk';
import { usePinyang } from '../../pinyang/usePinyang';
import { to } from '../../routes';
import { courseTitle, line, ui } from '../../script';
import { bundleOfPlace, courses, type ContentCourse } from '../../shared/data';
import type { ChatLang } from '../../shared/lang';
import { useChat } from '../../store/chatStore';
import { Stage } from '../../ui/Stage';

export function Next() {
  const lang = useChat((s) => s.lang);
  const visited = useChat((s) => s.visited);
  const { placeId } = useParams();
  const bundle = placeId ? bundleOfPlace(placeId) : undefined;
  if (!lang) return <Navigate to={to.intro()} replace />;
  if (!bundle) return <Navigate to={to.near()} replace />;
  const course = bundle.course;
  const done = course.stops.every((id) => visited.includes(id));
  if (!done) return <Navigate to={to.courseMap(course.id)} replace />;
  return <Finished lang={lang} course={course} />;
}

function Finished({ lang, course }: { lang: ChatLang; course: ContentCourse }) {
  const navigate = useNavigate();
  const location = useLocation();
  const soundOn = useChat((s) => s.soundOn);
  const py = usePinyang({ initialPlace: 'dock' });
  const { play } = py;
  const bubbles = useMemo(() => [line(lang, 'finished')], [lang]);
  const talk = useTalk({ lang, bubbles, soundOn, py });
  useEffect(() => {
    play('cheer', { keepTalking: true });
  }, [play]);
  const other = courses.find((c) => c.id !== course.id);

  return (
    <Stage
      lang={lang}
      py={py}
      focusKey={location.pathname}
      talk={talk}
      top={<h1 className="story-title">{courseTitle(lang, course)}</h1>}
      answers={
        <>
          <button type="button" className="ans" onClick={() => navigate(to.intro())}>
            {ui(lang, 'backToStart')}
          </button>
          {other && (
            <button
              type="button"
              className="ans primary"
              onClick={() => navigate(to.courseIntro(other.id))}
            >
              {ui(lang, 'tryOtherCourse')}
            </button>
          )}
        </>
      }
    />
  );
}
