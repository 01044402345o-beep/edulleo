import { useEffect, useState } from 'react';
import {
  HashRouter,
  Navigate,
  Route,
  Routes,
  useLocation,
  useNavigate,
  useParams,
} from 'react-router-dom';
import { demoFromUrl, setDemo } from './domain/location';
import { useReturnWatch } from './domain/return';
import { watchReturn } from './flow/voice';
import { usePinyang } from './pinyang/usePinyang';
import { ROUTES, type RouteName } from './routes';
import { ui } from './script';
import { HTML_LANG } from './shared/lang';
import { useChat } from './store/chatStore';
import { AskCourse } from './screens/AskCourse/AskCourse';
import { Confirm } from './screens/Confirm/Confirm';
import { Arrive } from './screens/Arrive/Arrive';
import { CourseTalk } from './screens/CourseTalk/CourseTalk';
import { Greet } from './screens/Greet/Greet';
import { Intro } from './screens/Intro/Intro';
import { MapScreen } from './screens/Map/MapScreen';
import { Next } from './screens/Next/Next';
import { Order } from './screens/Order/Order';
import { PlaceStory } from './screens/PlaceStory/PlaceStory';
import { Staff } from './screens/Staff/Staff';
import { Stage } from './ui/Stage';

/** 화면이 생기기 전 단계 순서(빈 자리의 [Next ›]용). 실제 화면은 Phase C-3에서 바꿉니다 */
const FLOW: readonly RouteName[] = [
  'intro',
  'hello',
  'near',
  'courseIntro',
  'courseMap',
  'go',
  'arrive',
  'order',
  'place',
  'next',
  'staff',
];

/** 빈 자리(CH0.1) — CH2.5부터 대화 틀 위에 그림. 실제 단계 화면은 CH3.x에서 바꿉니다 */
function Placeholder({ name }: { name: RouteName }) {
  const params = useParams();
  const location = useLocation();
  const navigate = useNavigate();
  const lang = useChat((s) => s.lang) ?? 'en';
  const py = usePinyang({ initialPlace: name === 'intro' ? 'intro' : 'dock' });
  const arg = params.courseId ?? params.placeId;
  const title = arg ? `${name} · ${arg}` : name;
  const nextName = FLOW[FLOW.indexOf(name) + 1];
  const nextPath = nextName ? ROUTES[nextName].replace(/:(courseId|placeId)/, arg ?? 'x') : null;
  return (
    <Stage
      lang={lang}
      py={py}
      focusKey={location.pathname}
      soundToggleOnly={name === 'intro'}
      top={<h1 className="placeholder">{title}</h1>}
      bubble={title}
      answers={
        nextPath ? (
          <button type="button" className="ans primary" onClick={() => navigate(nextPath)}>
            {ui(lang, 'next')}
          </button>
        ) : undefined
      }
    />
  );
}

/** 지도(네이버)에서 돌아옴 → C6 (PRD C6: 첫 실행·visibilitychange·pageshow를 한 곳에서) */
function ReturnWatch() {
  useReturnWatch();
  return null;
}

/** 앱 안에서 주소에 ?demo=1이 붙어도(해시만 바뀜) 시연용 위치를 켬 */
function DemoFromRoute() {
  const { search } = useLocation();
  useEffect(() => {
    if (demoFromUrl(search)) setDemo(true);
  }, [search]);
  return null;
}

/** `<html lang>`을 고른 언어로 (PRD 11장). 고르기 전에는 en */
function HtmlLang() {
  const lang = useChat((s) => s.lang);
  useEffect(() => {
    document.documentElement.lang = HTML_LANG[lang ?? 'en'];
  }, [lang]);
  return null;
}

/** 만든 화면(나머지는 빈 자리) */
const SCREENS: Partial<Record<RouteName, () => React.JSX.Element>> = {
  intro: Intro,
  hello: Greet,
  near: AskCourse,
  courseIntro: CourseTalk,
  courseMap: MapScreen,
  go: Confirm,
  arrive: Arrive,
  order: Order,
  place: PlaceStory,
  next: Next,
  staff: Staff,
};

/** `?demo=1` — 주소 앞쪽(…/chat/?demo=1#/near) 또는 해시 안(#/near?demo=1) */
function demoInUrl(): boolean {
  const hashQuery = window.location.hash.split('?')[1] ?? '';
  return demoFromUrl(window.location.search) || demoFromUrl('?' + hashQuery);
}

export default function App() {
  useEffect(() => watchReturn(), []);
  // 첫 화면을 그리기 전에 켬(C2가 처음부터 시연 위치로 시작하게)
  useState(() => {
    if (demoInUrl()) setDemo(true);
  });
  return (
    <HashRouter>
      <HtmlLang />
      <DemoFromRoute />
      <ReturnWatch />
      <Routes>
        {(Object.keys(ROUTES) as RouteName[]).map((name) => {
          const Screen = SCREENS[name];
          return (
            <Route
              key={name}
              path={ROUTES[name]}
              element={Screen ? <Screen /> : <Placeholder key={name} name={name} />}
            />
          );
        })}
        <Route path="*" element={<Navigate to={ROUTES.intro} replace />} />
      </Routes>
    </HashRouter>
  );
}
