/**
 * C5 목적지 확인 → 네이버 지도 (chat/prd.md C5, 7.2, task CH3.3).
 * - 핀냥: "Okay, stop 2, Euneungjeongi Culture Street. I'll open Naver Map for walking directions."
 * - [Open Naver Map]은 진짜 링크(새 탭, noopener) — 기존 naverWalkUrl(도보, 출발지는 네이버가 묻게).
 *   여는 순간 '가는 중' 기록 {placeId, openedAt} 저장(C6 돌아옴 처리용).
 * - [Choose another] → 그 코스의 C4.
 * - 지도를 연 뒤에는 [I'm back](수동 복구, CH3.4) — 돌아옴 이벤트가 안 와도 C6으로.
 * 말로 골랐을 때도 늘 이 확인을 거침(잘못 알아들어도 바로 지도가 열리지 않게).
 */
import { useEffect, useMemo } from 'react';
import { Navigate, useLocation, useNavigate, useParams } from 'react-router-dom';
import { manualBack } from '../../domain/return';
import { useTalk } from '../../flow/useTalk';
import { usePinyang } from '../../pinyang/usePinyang';
import { to } from '../../routes';
import { line, placeName, ui } from '../../script';
import { bundleOfPlace, type CourseBundle } from '../../shared/data';
import type { ChatLang } from '../../shared/lang';
import { naverWalkUrl } from '../../shared/map';
import { chatStore, useChat } from '../../store/chatStore';
import { Stage } from '../../ui/Stage';
import './confirm.css';

export function Confirm() {
  const lang = useChat((s) => s.lang);
  const { placeId } = useParams();
  const bundle = placeId ? bundleOfPlace(placeId) : undefined;
  if (!lang) return <Navigate to={to.intro()} replace />;
  if (!bundle || !placeId) return <Navigate to={to.near()} replace />;
  return <ConfirmView key={placeId} lang={lang} bundle={bundle} placeId={placeId} />;
}

function ConfirmView({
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
  const index = bundle.places.findIndex((p) => p.id === placeId);
  const place = bundle.places[index];
  const name = placeName(lang, place);

  const bubbles = useMemo(
    () => [line(lang, 'confirmStop', { n: index + 1, place: name })],
    [lang, index, name],
  );
  const talk = useTalk({ lang, bubbles, soundOn, py });
  useEffect(() => {
    play('point', { keepTalking: true });
  }, [play]);

  // 이 장소 기록이 있고 아직 처리 전일 때만 [I'm back] (PRD C6: 수동도 handledAt 확인)
  const opened = useChat(
    (s) => s.pending?.placeId === placeId && s.pending.handledAt === undefined,
  );
  const record = () => chatStore.getState().openPending(placeId);
  const href = naverWalkUrl({ nameKo: place.nameKo, geo: place.geo });
  return (
    <Stage
      lang={lang}
      py={py}
      focusKey={location.pathname}
      talk={talk}
      answers={
        <>
          <a
            className="ans primary link-ans"
            href={href}
            target="_blank"
            rel="noopener"
            onClick={record}
            // 가운데 버튼으로 새 탭에 열어도 기록
            onAuxClick={(e) => {
              if (e.button === 1) record();
            }}
          >
            {ui(lang, 'openNaver')}
          </a>
          {opened && (
            // 늘 쓸 수 있는 수동 복구: 돌아옴 이벤트가 안 와도 직접 C6으로 (PRD C6)
            <button
              type="button"
              className="ans"
              onClick={() => manualBack(placeId, { go: (p) => navigate(p) })}
            >
              {ui(lang, 'imBack')}
            </button>
          )}
          <button
            type="button"
            className="ans"
            onClick={() => navigate(to.courseMap(bundle.course.id))}
          >
            {ui(lang, 'chooseAnother')}
          </button>
        </>
      }
    />
  );
}
