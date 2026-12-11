/**
 * V4 목적지 확인 → 네이버 지도 (chat-v2/prd.md V4, task CV1.3).
 * - 걷는 구간: "{정류장}(으)로 가요. 네이버 지도로 걷는 길을 열어 줄게요." [🗺 네이버 지도 열기](도보).
 * - 그 정류장으로 가는 구간이 버스·셔틀·택시면: "…버스나 셔틀을 타야 해요." [🚌 대중교통](주) + [🗺 도보](보조).
 * - 링크는 진짜 링크(새 탭, noopener). 여는 순간 가는 중 기록 {target: stop/역/정류장, openedAt}(chat C5 규칙).
 * - 연 뒤에는 [돌아왔어요](수동 복구). [다른 곳 고르기] → V3.
 */
import { useEffect, useMemo } from 'react';
import { Navigate, useLocation, useNavigate, useParams } from 'react-router-dom';
import { manualBack } from '../../domain/return';
import { useTalk } from '../../flow/useTalk';
import { usePinyang } from '../../pinyang/usePinyang';
import { to } from '../../routes';
import { line, ui } from '../../script';
import type { ChatLang } from '../../shared/lang';
import { useChat } from '../../store/chatStore';
import { findStop, type Stop } from '../../subway/data';
import { naverTransitUrl, walkUrl } from '../../subway/naver';
import { stopKey } from '../../subway/target';
import { pendingLinkProps } from '../pendingLink';
import { Stage } from '../../ui/Stage';
import '../screens.css';
import { rideInto, stopIndex, stopName } from '../subwayText';

export function Go() {
  const lang = useChat((s) => s.lang);
  const { sid, stopId } = useParams();
  const stop = sid && stopId ? findStop(sid, stopId) : undefined;
  if (!lang) return <Navigate to={to.intro()} replace />;
  // 출발역(0번)은 목적지가 아님
  if (!stop || !sid || stopIndex(sid, stop.id) < 1) return <Navigate to={to.line()} replace />;
  return <GoView key={`${sid}/${stop.id}`} lang={lang} sid={sid} stop={stop} />;
}

function GoView({ lang, sid, stop }: { lang: ChatLang; sid: string; stop: Stop }) {
  const navigate = useNavigate();
  const location = useLocation();
  const soundOn = useChat((s) => s.soundOn);
  const py = usePinyang({ initialPlace: 'dock' });
  const { play } = py;
  const name = stopName(lang, sid, stop);
  const ride = rideInto(sid, stop.id);
  const key = stopKey(sid, stop.id);

  const bubbles = useMemo(
    () => [line(lang, ride ? 'goTransit' : 'goWalk', { place: name })],
    [lang, ride, name],
  );
  const talk = useTalk({ lang, bubbles, soundOn, py });
  useEffect(() => {
    play('point', { keepTalking: true });
  }, [play]);

  const opened = useChat((s) => s.pending?.target === key && s.pending.handledAt === undefined);
  const naverTarget = { nameKo: stop.nameKo, lat: stop.lat, lng: stop.lng };
  return (
    <Stage
      lang={lang}
      py={py}
      focusKey={location.pathname}
      talk={talk}
      answers={
        <>
          {ride && (
            <a
              className="ans primary link-ans"
              href={naverTransitUrl(naverTarget)}
              {...pendingLinkProps(key, 'transit')}
            >
              {ui(lang, 'openNaverTransit')}
            </a>
          )}
          <a
            className={ride ? 'ans link-ans' : 'ans primary link-ans'}
            href={walkUrl(naverTarget)}
            {...pendingLinkProps(key, 'walk')}
          >
            {ui(lang, 'openNaver')}
          </a>
          {opened && (
            <button
              type="button"
              className="ans"
              onClick={() => manualBack(key, { go: (p) => navigate(p) })}
            >
              {ui(lang, 'imBack')}
            </button>
          )}
          <button type="button" className="ans" onClick={() => navigate(to.stationMap(sid))}>
            {ui(lang, 'chooseAnother')}
          </button>
        </>
      }
    />
  );
}
