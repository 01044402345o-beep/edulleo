/**
 * V10 다음 (chat-v2/prd.md V10, task CV1.7). 주문을 마친 가게(/next/:placeId)나
 * 코스(/finish/:sid — 가게가 없는 코스도 완주할 수 있게)에서 들어옴.
 * - 핀냥: "다음은 어디로 갈까요?" [다음 목적지](V3) [근처 다른 가게](V6, 마지막 정류장이 이 코스일 때) [다른 역 고르기](V1).
 * - 이 코스 목적지를 모두 다녀왔으면 '환호' + "코스를 다 걸었어요!" [노선도로]가 먼저.
 */
import { useEffect, useMemo } from 'react';
import { Navigate, useLocation, useNavigate, useParams } from 'react-router-dom';
import { useTalk } from '../../flow/useTalk';
import { usePinyang } from '../../pinyang/usePinyang';
import { to } from '../../routes';
import { line, ui } from '../../script';
import type { ChatLang } from '../../shared/lang';
import { useChat } from '../../store/chatStore';
import { destinations, getShop, hasCourse } from '../../subway/data';
import { parseTarget, stopKey } from '../../subway/target';
import { Stage } from '../../ui/Stage';
import '../screens.css';

export function Next() {
  const lang = useChat((s) => s.lang);
  const { placeId } = useParams();
  const shop = placeId ? getShop(placeId) : undefined;
  if (!lang) return <Navigate to={to.intro()} replace />;
  if (!shop) return <Navigate to={to.line()} replace />;
  return <NextView key={shop.id} lang={lang} sid={shop.stationId} />;
}

export function Finish() {
  const lang = useChat((s) => s.lang);
  const { sid } = useParams();
  if (!lang) return <Navigate to={to.intro()} replace />;
  if (!sid || !hasCourse(sid)) return <Navigate to={to.line()} replace />;
  return <NextView key={sid} lang={lang} sid={sid} />;
}

function NextView({ lang, sid }: { lang: ChatLang; sid: string }) {
  const navigate = useNavigate();
  const location = useLocation();
  const soundOn = useChat((s) => s.soundOn);
  const visited = useChat((s) => s.visited);
  const lastStop = useChat((s) => s.lastStop);
  const py = usePinyang({ initialPlace: 'dock' });
  const { play } = py;
  const all = destinations(sid).every((s) => visited.includes(stopKey(sid, s.id)));
  const last = parseTarget(lastStop);
  const nearStop = last?.kind === 'stop' && last.sid === sid ? last : null;

  const bubbles = useMemo(() => [line(lang, all ? 'finished' : 'nextAsk')], [lang, all]);
  const talk = useTalk({ lang, bubbles, soundOn, py });
  useEffect(() => {
    play(all ? 'cheer' : 'nod', { keepTalking: true });
  }, [all, play]);

  return (
    <Stage
      lang={lang}
      py={py}
      focusKey={location.pathname}
      talk={talk}
      answers={
        <>
          {all ? (
            <button type="button" className="ans primary" onClick={() => navigate(to.line())}>
              {ui(lang, 'toLineMap')}
            </button>
          ) : (
            <button
              type="button"
              className="ans primary"
              onClick={() => navigate(to.stationMap(sid))}
            >
              {ui(lang, 'nextDestination')}
            </button>
          )}
          {nearStop && (
            <button
              type="button"
              className="ans"
              onClick={() => navigate(to.near(nearStop.sid, nearStop.stopId))}
            >
              {ui(lang, 'otherShops')}
            </button>
          )}
          {all ? (
            <button type="button" className="ans" onClick={() => navigate(to.stationMap(sid))}>
              {ui(lang, 'nextDestination')}
            </button>
          ) : (
            <button type="button" className="ans" onClick={() => navigate(to.line())}>
              {ui(lang, 'otherStation')}
            </button>
          )}
        </>
      }
    />
  );
}
