/**
 * V5·V8 돌아옴 — 도착 확인 (chat-v2/prd.md V5·V8 = chat C6 규칙, task CV1.4·CV1.5).
 * 대상: 코스 정류장(`/arrive/stop/:sid/:stopId`) 또는 가게(`/arrive/shop/:placeId`).
 * - 들어오면(위치 권한이 지금 granted일 때만) 새 위치를 한 번 잼. 정확도 ≤50m·거리 ≤150m → '환호' + "도착했어요!" → 1.5초 뒤 다음.
 * - 그 밖 → "{대상}에 도착했어요?" [도착했어요] [아직이에요 — 지도 다시] [다른 곳 고르기].
 * - 다음: 정류장 → V6 주변 가게, 가게 → V9 주문. 다른 곳: 정류장 → V3, 가게 → V6(또는 V3).
 * - 말로(지원 기기): 예 → 도착, 아니오 → 질문 + 지도 다시 강조.
 */
import { useEffect, useMemo, useRef, useState } from 'react';
import { Navigate, useLocation, useNavigate, useParams } from 'react-router-dom';
import { ARRIVED_NEXT_MS, checkArrival } from '../../domain/return';
import { useTalk } from '../../flow/useTalk';
import { matchArrival, pickFromAlternatives } from '../../voice/match';
import { usePinyang } from '../../pinyang/usePinyang';
import { to } from '../../routes';
import { line, ui } from '../../script';
import type { ChatLang } from '../../shared/lang';
import { chatStore, useChat } from '../../store/chatStore';
import { walkUrl } from '../../subway/naver';
import { parseTarget, shopKey, stopKey, targetGeo, type Target } from '../../subway/target';
import { Stage } from '../../ui/Stage';
import '../screens.css';
import { backToNear, shopName, stopMapUrl, stopName } from '../subwayText';
import '../StationMap/stationMap.css';

export function ArriveStop() {
  const { sid, stopId } = useParams();
  return <ArriveGate tkey={sid && stopId ? stopKey(sid, stopId) : ''} />;
}

export function ArriveShop() {
  const { placeId } = useParams();
  return <ArriveGate tkey={placeId ? shopKey(placeId) : ''} />;
}

function ArriveGate({ tkey }: { tkey: string }) {
  const lang = useChat((s) => s.lang);
  const location = useLocation();
  const target = useMemo(() => parseTarget(tkey), [tkey]);
  if (!lang) return <Navigate to={to.intro()} replace />;
  if (!target) return <Navigate to={to.line()} replace />;
  // 같은 주소로 다시 와도(지도 다시 → 돌아옴) 처음부터
  return <ArriveView key={location.key} lang={lang} target={target} tkey={tkey} />;
}

/** 도착 뒤 갈 곳 */
function nextPathOf(t: Target): string {
  return t.kind === 'stop' ? to.near(t.sid, t.stopId) : to.order(t.placeId);
}

/** [다른 곳 고르기] */
function otherPathOf(t: Target, lastStop: string | null): string {
  return t.kind === 'stop' ? to.stationMap(t.sid) : backToNear(t.shop, lastStop);
}

type Phase = 'ask' | 'here';

function ArriveView({ lang, target, tkey }: { lang: ChatLang; target: Target; tkey: string }) {
  const navigate = useNavigate();
  const location = useLocation();
  const soundOn = useChat((s) => s.soundOn);
  const py = usePinyang({ initialPlace: 'dock' });
  const { play } = py;
  const name =
    target.kind === 'stop' ? stopName(lang, target.sid, target.stop) : shopName(lang, target.shop);
  const geo = useMemo(() => targetGeo(target), [target]);
  const [phase, setPhase] = useState<Phase>('ask');
  // 말로 "아니오" → 지도 다시 열기 링크를 강조하고 초점(새 탭은 사용자가 눌러야 열림)
  const [suggestMap, setSuggestMap] = useState(false);
  const mapLink = useRef<HTMLAnchorElement>(null);
  useEffect(() => {
    if (suggestMap) mapLink.current?.focus();
  }, [suggestMap]);

  // 위치 확인: 요청 번호가 바뀌면(버튼·화면 바뀜) 늦은 응답은 버림
  const req = useRef(0);
  useEffect(() => {
    const mine = ++req.current;
    let alive = true; // 화면이 바뀌면 버림
    void checkArrival(geo).then((r) => {
      if (alive && mine === req.current && r === 'here') setPhase('here');
    });
    return () => {
      alive = false;
    };
  }, [geo]);
  const stopWaiting = () => {
    req.current++;
  };
  // 다시 열 때도 처음 연 수단 그대로 (CV1 r2 #1)
  const mode = useChat((s) => (s.pending?.target === tkey ? s.pending.mode : undefined));
  const reopen = () => {
    stopWaiting();
    chatStore.getState().openPending(tkey, mode);
  };

  const arrived = () => {
    stopWaiting();
    chatStore.getState().markVisited(tkey); // 가는 중 기록도 지움
    navigate(nextPathOf(target));
  };

  useEffect(() => {
    play(phase === 'here' ? 'cheer' : 'tilt');
  }, [phase, play]);
  // 자동 이동: 마이크로 듣는 중이면(autoHold) 멈춤 — 말풍선은 그대로(질문 음성을 다시 틀지 않음)
  const [autoHold, setAutoHold] = useState(false);
  useEffect(() => {
    if (phase !== 'here' || autoHold) return;
    const t = setTimeout(arrived, ARRIVED_NEXT_MS);
    return () => clearTimeout(t);
    // arrived는 매 렌더 새 함수지만 하는 일은 같음
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [phase, autoHold]);

  const bubbles = useMemo(
    () => [line(lang, phase === 'here' ? 'madeIt' : 'didArrive', { place: name })],
    [lang, phase, name],
  );
  const talk = useTalk({ lang, bubbles, soundOn, py });

  const p = target.kind === 'stop' ? target.stop : target.shop;
  const href =
    target.kind === 'stop'
      ? stopMapUrl(target.sid, target.stop, mode)
      : walkUrl({ nameKo: p.nameKo, lat: p.lat, lng: p.lng });
  return (
    <Stage
      lang={lang}
      py={py}
      focusKey={`${location.pathname}#${phase}`}
      talk={talk}
      answers={
        phase === 'here' ? (
          <button type="button" className="ans" onClick={() => setPhase('ask')}>
            {ui(lang, 'notHereYet')}
          </button>
        ) : (
          <>
            <button type="button" className={suggestMap ? 'ans' : 'ans primary'} onClick={arrived}>
              {ui(lang, 'imHere')}
            </button>
            <a
              ref={mapLink}
              className={suggestMap ? 'ans primary link-ans' : 'ans link-ans'}
              href={href}
              target="_blank"
              rel="noopener"
              // 새 기록(handledAt 없음)
              onClick={reopen}
              onAuxClick={(e) => {
                if (e.button === 1) reopen();
              }}
            >
              {ui(lang, 'notYet')}
            </a>
            <button
              type="button"
              className="ans"
              onClick={() => {
                stopWaiting();
                chatStore.getState().clearPending();
                navigate(otherPathOf(target, chatStore.getState().lastStop));
              }}
            >
              {ui(lang, target.kind === 'stop' ? 'chooseAnotherStop' : 'otherShop')}
            </button>
          </>
        )
      }
      mic={{
        // 듣는 동안 위치 결과·자동 이동이 끼어들지 않게(말로 "아니오"가 늦게 와도 반영)
        onBeforeListen: () => {
          stopWaiting();
          setAutoHold(true);
        },
        onHeard: (texts) => {
          const r = pickFromAlternatives(texts, (t) => matchArrival(lang, t));
          if (r === 'yes') arrived();
          else if (r === 'no') {
            stopWaiting();
            setPhase('ask');
            setSuggestMap(true);
          } else return false;
          return true;
        },
      }}
    />
  );
}
