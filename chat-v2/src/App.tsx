import { useEffect } from 'react';
import { HashRouter, Navigate, Route, Routes } from 'react-router-dom';
import { useReturnWatch } from './domain/return';
import { watchReturn } from './flow/voice';
import { ROUTES, type RouteName } from './routes';
import { HTML_LANG } from './shared/lang';
import { useChat } from './store/chatStore';
import { ArriveShop, ArriveStop } from './screens/Arrive/Arrive';
import { Go } from './screens/Go/Go';
import { Intro } from './screens/Intro/Intro';
import { Line } from './screens/Line/Line';
import { Near } from './screens/Near/Near';
import { Finish, Next } from './screens/Next/Next';
import { Order } from './screens/Order/Order';
import { Shop } from './screens/Shop/Shop';
import { Staff } from './screens/Staff/Staff';
import { Station } from './screens/Station/Station';
import { StationMap } from './screens/StationMap/StationMap';

/** 지도(네이버)에서 돌아옴 → C6 (PRD C6: 첫 실행·visibilitychange·pageshow를 한 곳에서) */
function ReturnWatch() {
  useReturnWatch();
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

/** 단계별 화면 (chat-v2/prd.md 2장) */
const SCREENS: Record<RouteName, () => React.JSX.Element> = {
  intro: Intro,
  line: Line,
  station: Station,
  stationMap: StationMap,
  go: Go,
  arriveStop: ArriveStop,
  near: Near,
  shop: Shop,
  arriveShop: ArriveShop,
  order: Order,
  staff: Staff,
  next: Next,
  finish: Finish,
};

export default function App() {
  useEffect(() => watchReturn(), []);
  return (
    <HashRouter>
      <HtmlLang />
      <ReturnWatch />
      <Routes>
        {(Object.keys(ROUTES) as RouteName[]).map((name) => {
          const Screen = SCREENS[name];
          return <Route key={name} path={ROUTES[name]} element={<Screen />} />;
        })}
        <Route path="*" element={<Navigate to={ROUTES.intro} replace />} />
      </Routes>
    </HashRouter>
  );
}
