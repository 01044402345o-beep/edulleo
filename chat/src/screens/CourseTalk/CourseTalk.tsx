/**
 * C3 코스 설명 (chat/prd.md C3, 9.5, 9.6, 11장, task CH3.2).
 * - 위쪽: 코스 노선(출발 → 1 → 2 → 3 → 4) 가로 그림, 지금 이야기하는 정류장 강조(aria-current).
 * - 핀냥(대화 자리)이 2문장씩 말함. 정상으로 끝나면 다음 묶음, 실패·자막만이면 멈춰 기다림.
 *   묶음마다 정류장 이야기면 '가리키기', 아니면 '끄덕이기'(몸만, 입은 계속).
 * - 제어: [⏸ 멈춤/▶ 계속] [↺ 다시] [Next ›] [Skip all ›] + 진행 점, 말풍선 누르기 = 다음(보조).
 * - 끝(또는 Skip all)나면 '환호' + "Let me show you the whole course!" → C4.
 */
import { useEffect, useMemo, useState } from 'react';
import { Navigate, useLocation, useNavigate, useParams } from 'react-router-dom';
import { useTalk } from '../../flow/useTalk';
import { usePinyang } from '../../pinyang/usePinyang';
import { to } from '../../routes';
import { courseTitle, line, placeName, ui } from '../../script';
import { courses, getPlace, type ContentCourse } from '../../shared/data';
import { textFor, type ChatLang } from '../../shared/lang';
import { chatStore, useChat } from '../../store/chatStore';
import { Stage } from '../../ui/Stage';
import { talkPlan } from './talkPlan';
import './courseTalk.css';

export function CourseTalk() {
  const lang = useChat((s) => s.lang);
  const { courseId } = useParams();
  const course = courses.find((c) => c.id === courseId);
  if (!lang) return <Navigate to={to.intro()} replace />;
  if (!course) return <Navigate to={to.near()} replace />;
  return <CourseTalkScreen key={course.id} lang={lang} course={course} />;
}

function CourseTalkScreen({ lang, course }: { lang: ChatLang; course: ContentCourse }) {
  const navigate = useNavigate();
  const location = useLocation();
  const soundOn = useChat((s) => s.soundOn);
  const py = usePinyang({ initialPlace: 'dock' });
  const { play } = py;

  // 주소로 바로 들어와도 고른 코스를 기억
  useEffect(() => {
    if (chatStore.getState().courseId !== course.id) chatStore.getState().chooseCourse(course.id);
  }, [course.id]);

  const plan = useMemo(() => talkPlan(lang, course.id), [lang, course.id]);
  const guideBubbles = useMemo(() => plan.map((b) => b.lines), [plan]);
  const [outro, setOutro] = useState(false);
  const outroBubbles = useMemo(() => [line(lang, 'showWholeCourse')], [lang]);
  const goMap = () => navigate(to.courseMap(course.id));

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

  // 묶음마다 몸짓(입은 계속). 목소리 없음 안내가 앞에 붙으면 묶음 번호가 하나 밀림
  const offset = talk.total - (outro ? outroBubbles.length : guideBubbles.length);
  const current = outro ? null : (plan[talk.index - offset] ?? null);
  const stops = current?.stops ?? [];
  const pointing = stops.length > 0;
  useEffect(() => {
    if (outro) return;
    play(pointing ? 'point' : 'nod', { keepTalking: true });
  }, [talk.index, pointing, outro, play]);

  return (
    <Stage
      lang={lang}
      py={py}
      focusKey={outro ? `${location.pathname}#outro` : location.pathname}
      talk={talk}
      controls={outro ? 'basic' : 'full'}
      top={<RouteStrip lang={lang} course={course} active={outro ? [] : stops} />}
    />
  );
}

/** 코스 노선 가로 그림: 출발점 + 정류장 번호, 강조된 곳 이름은 아래에 */
function RouteStrip({
  lang,
  course,
  active,
}: {
  lang: ChatLang;
  course: ContentCourse;
  active: readonly number[];
}) {
  const startName = textFor(lang, course.start.name, course.start.nameKo);
  const nodes = [
    { n: 0, label: '🚉', name: startName },
    ...course.stops.map((id, i) => {
      const p = getPlace(id);
      return { n: i + 1, label: String(i + 1), name: p ? placeName(lang, p) : id };
    }),
  ];
  const names = nodes.filter((x) => active.includes(x.n)).map((x) => x.name);
  return (
    <figure className="route-strip">
      <figcaption className="route-title">{courseTitle(lang, course)}</figcaption>
      <ol className="route-nodes">
        {nodes.map((x) => (
          <li
            key={x.n}
            className={active.includes(x.n) ? 'route-node on' : 'route-node'}
            aria-current={active.includes(x.n) ? 'step' : undefined}
            aria-label={x.n === 0 ? x.name : `${ui(lang, 'stopLabel', { n: x.n })} ${x.name}`}
          >
            <span aria-hidden="true">{x.label}</span>
          </li>
        ))}
      </ol>
      <p className="route-now" aria-hidden="true">
        {names.join(' · ')}
      </p>
    </figure>
  );
}
