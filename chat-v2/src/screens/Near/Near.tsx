/**
 * V6 주변 가게 (chat-v2/prd.md V6, task CV1.4).
 * - 정류장에서 직선 300m 안의 식당(최대 3)·카페(최대 3)를 가까운 순으로. 없으면 같은 코스 가장 가까운 2곳("조금 떨어진 곳").
 *   하나도 없으면(월평 등) "이 근처에는 안내할 가게가 없어요" + [다음 목적지] [다른 역].
 * - 지도: 정류장(번호, 강조) + 가게(🍽·☕).
 * - 가게 카드: 이름(내 언어 + 한글), 종류, 거리(m, 직선)·걷는 분, 대표 메뉴 1개·가격(예시). 누르면 V7.
 * - 아래 안내: 예시 정보(현장 확인 전)·가격 기준 시점.
 */
import { useEffect, useMemo } from 'react';
import { Navigate, useLocation, useNavigate, useParams } from 'react-router-dom';
import { useTalk } from '../../flow/useTalk';
import { usePinyang } from '../../pinyang/usePinyang';
import { to } from '../../routes';
import { line, ui } from '../../script';
import type { ChatLang } from '../../shared/lang';
import { useChat } from '../../store/chatStore';
import {
  destinations,
  findStop,
  shopsNear,
  walkMinutes,
  type NearShop,
  type Stop,
} from '../../subway/data';
import { stopKey } from '../../subway/target';
import { SubwayMap, type MapPoint } from '../../map/SubwayMap';
import { Stage } from '../../ui/Stage';
import '../screens.css';
import { menuName, shopKindText, shopName, stopIndex, stopName } from '../subwayText';
import { PriceAsOf } from '../PriceAsOf';
import './near.css';

export function Near() {
  const lang = useChat((s) => s.lang);
  const { sid, stopId } = useParams();
  const stop = sid && stopId ? findStop(sid, stopId) : undefined;
  if (!lang) return <Navigate to={to.intro()} replace />;
  if (!stop || !sid) return <Navigate to={to.line()} replace />;
  return <NearView key={`${sid}/${stop.id}`} lang={lang} sid={sid} stop={stop} />;
}

function NearView({ lang, sid, stop }: { lang: ChatLang; sid: string; stop: Stop }) {
  const navigate = useNavigate();
  const location = useLocation();
  const soundOn = useChat((s) => s.soundOn);
  // 코스를 다 돌았으면 [다음 목적지]는 완주 화면으로 (가게 없는 코스도 완주, CV1 r1 #5)
  const allDone = useChat((s) =>
    destinations(sid).every((d) => s.visited.includes(stopKey(sid, d.id))),
  );
  const py = usePinyang({ initialPlace: 'dock' });
  const { play } = py;
  const { near, fallback } = useMemo(() => shopsNear(sid, stop), [sid, stop]);
  const list = near.length ? near : fallback;
  const say = near.length ? 'nearShops' : fallback.length ? 'nearFar' : 'nearNone';

  const bubbles = useMemo(() => [line(lang, say)], [lang, say]);
  const talk = useTalk({ lang, bubbles, soundOn, py });
  useEffect(() => {
    play(list.length ? 'point' : 'tilt', { keepTalking: true });
  }, [play, list.length]);

  const points = useMemo<MapPoint[]>(
    () => [
      {
        id: stop.id,
        lat: stop.lat,
        lng: stop.lng,
        kind: stopIndex(sid, stop.id) === 0 ? 'start' : 'stop',
        no: stopIndex(sid, stop.id),
        on: true,
      },
      ...list.map(({ shop }) => ({
        id: shop.id,
        lat: shop.lat,
        lng: shop.lng,
        kind: shop.kind,
      })),
    ],
    [sid, stop, list],
  );
  const dates = [...new Set(list.flatMap((x) => (x.shop.priceDate ? [x.shop.priceDate] : [])))];

  return (
    <Stage
      lang={lang}
      py={py}
      focusKey={location.pathname}
      talk={talk}
      top={
        list.length > 0 ? (
          <div className="near-top">
            <SubwayMap
              points={points}
              label={stopName(lang, sid, stop)}
              fallbackText={ui(lang, 'mapFallback')}
            />
            <p className="near-note">
              {ui(lang, 'sampleInfo')}
              <PriceAsOf lang={lang} dates={dates} />
            </p>
          </div>
        ) : undefined
      }
      answers={
        <>
          {list.length > 0 && (
            <ul className="shop-list">
              {list.map((x) => (
                <li key={x.shop.id}>
                  <ShopCard lang={lang} item={x} onPick={() => navigate(to.shop(x.shop.id))} />
                </li>
              ))}
            </ul>
          )}
          <button
            type="button"
            className={list.length ? 'ans' : 'ans primary'}
            onClick={() => navigate(allDone ? to.finish(sid) : to.stationMap(sid))}
          >
            {ui(lang, 'nextDestination')}
          </button>
          <button type="button" className="ans" onClick={() => navigate(to.line())}>
            {ui(lang, 'otherStation')}
          </button>
        </>
      }
    />
  );
}

function ShopCard({ lang, item, onPick }: { lang: ChatLang; item: NearShop; onPick: () => void }) {
  const { shop, distM } = item;
  const top = shop.menus[0];
  const local = shopName(lang, shop);
  return (
    <button type="button" className="ans shop-card" onClick={onPick}>
      <span className="shop-icon" aria-hidden="true">
        {shop.kind === 'cafe' ? '☕' : '🍽'}
      </span>
      <span className="shop-text">
        <span className="shop-name">
          {local}
          {lang !== 'ko' && (
            <span className="shop-ko" lang="ko">
              {' '}
              {shop.nameKo}
            </span>
          )}
        </span>
        <span className="shop-sub">
          {shopKindText(lang, shop)} · {ui(lang, 'distWalk', { m: distM, min: walkMinutes(distM) })}
        </span>
        {top && (
          <span className="shop-menu">
            {menuName(lang, top)} · <span lang="ko">{top.priceKo}</span>
          </span>
        )}
      </span>
    </button>
  );
}
