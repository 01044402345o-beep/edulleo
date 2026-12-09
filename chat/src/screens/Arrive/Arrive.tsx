/**
 * C6 돌아옴 — 도착 확인 (chat/prd.md C6, task CH3.4).
 * - 들어오면(권한이 지금 granted일 때만) 새 위치를 한 번 잼. 재는 동안에도 질문과 버튼을 쓸 수 있고,
 *   버튼을 누르거나 화면이 바뀌면 늦게 온 응답은 버림(요청 번호 비교).
 * - 정확도 ≤50m·거리 ≤150m → '환호' + "You made it to {가게}!" → 1.5초 뒤 C7(주문 가능) 또는 C7b. [Not here yet?]도 있음.
 * - 그 밖 → '갸웃' + "Did you arrive at {가게}?" [I'm here!] [Not yet — open map again] [Choose another stop].
 * - 말로(지원 기기): 예 → 도착 처리, 아니오 → 질문 + [Not yet — open map again] 강조·초점.
 * - 기록: 도착(자동 포함)·I'm here·Choose another stop → 가는 중 기록 지움. Not yet → 새 기록(handledAt 없음)으로 지도 다시.
 */
import { useEffect, useMemo, useRef, useState } from 'react';
import { Navigate, useLocation, useNavigate, useParams } from 'react-router-dom';
import { ARRIVED_NEXT_MS, checkArrival } from '../../domain/return';
import { useTalk } from '../../flow/useTalk';
import { matchArrival, pickFromAlternatives } from '../../voice/match';
import { usePinyang } from '../../pinyang/usePinyang';
import { to } from '../../routes';
import { line, placeName, ui } from '../../script';
import { bundleOfPlace, type CourseBundle } from '../../shared/data';
import type { ChatLang } from '../../shared/lang';
import { naverWalkUrl } from '../../shared/map';
import { chatStore, useChat } from '../../store/chatStore';
import { Stage } from '../../ui/Stage';
import '../Confirm/confirm.css';

export function Arrive() {
  const lang = useChat((s) => s.lang);
  const { placeId } = useParams();
  const location = useLocation();
  const bundle = placeId ? bundleOfPlace(placeId) : undefined;
  if (!lang) return <Navigate to={to.intro()} replace />;
  if (!bundle || !placeId) return <Navigate to={to.near()} replace />;
  // 같은 주소로 다시 와도(지도 다시 → 돌아옴) 처음부터
  return <ArriveView key={location.key} lang={lang} bundle={bundle} placeId={placeId} />;
}

type Phase = 'ask' | 'here';

function ArriveView({
  lang,
  bundle,
  placeId,
}: {
  lang: ChatLang;
  bundle: CourseBundle;
  placeId: string;
}) {
  const navigate = useNavigate();
  const location = useLocation();
  const soundOn = useChat((s) => s.soundOn);
  const py = usePinyang({ initialPlace: 'dock' });
  const { play } = py;
  const place = bundle.places.find((p) => p.id === placeId)!;
  const name = placeName(lang, place);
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
    void checkArrival(place.geo).then((r) => {
      if (alive && mine === req.current && r === 'here') setPhase('here');
    });
    return () => {
      alive = false;
    };
  }, [place.geo]);
  const stopWaiting = () => {
    req.current++;
  };

  const nextPath = place.orderable ? to.order(placeId) : to.place(placeId);
  const arrived = () => {
    stopWaiting();
    chatStore.getState().markVisited(placeId); // 가는 중 기록도 지움
    navigate(nextPath);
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

  const href = naverWalkUrl({ nameKo: place.nameKo, geo: place.geo });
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
              onClick={() => {
                stopWaiting();
                chatStore.getState().openPending(placeId); // 새 기록(handledAt 없음)
              }}
              onAuxClick={(e) => {
                if (e.button === 1) {
                  stopWaiting();
                  chatStore.getState().openPending(placeId);
                }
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
                navigate(to.courseMap(bundle.course.id));
              }}
            >
              {ui(lang, 'chooseAnotherStop')}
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
