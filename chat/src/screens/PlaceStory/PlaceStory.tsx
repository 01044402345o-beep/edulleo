/**
 * C7b 장소 이야기 (chat/prd.md C7b, task CH3.5): 주문 없는 장소.
 * 핀냥이 장소 원고(기존 PLACE_GUIDES, 한국어는 guides.ko.ts)를 2문장씩 읽음(C3과 같은 제어). 끝나면 C8.
 */
import { useEffect, useMemo } from 'react';
import { Navigate, useLocation, useNavigate, useParams } from 'react-router-dom';
import { useTalk } from '../../flow/useTalk';
import { usePinyang } from '../../pinyang/usePinyang';
import { to } from '../../routes';
import { placeGuide, placeName, toBubbles } from '../../script';
import { getPlace, type ContentPlace } from '../../shared/data';
import type { ChatLang } from '../../shared/lang';
import { useChat } from '../../store/chatStore';
import { Stage } from '../../ui/Stage';

export function PlaceStory() {
  const lang = useChat((s) => s.lang);
  const { placeId } = useParams();
  const place = placeId ? getPlace(placeId) : undefined;
  if (!lang) return <Navigate to={to.intro()} replace />;
  if (!place) return <Navigate to={to.near()} replace />;
  return <PlaceStoryView key={place.id} lang={lang} place={place} />;
}

function PlaceStoryView({ lang, place }: { lang: ChatLang; place: ContentPlace }) {
  const navigate = useNavigate();
  const location = useLocation();
  const soundOn = useChat((s) => s.soundOn);
  const py = usePinyang({ initialPlace: 'dock' });
  const { play } = py;
  const bubbles = useMemo(() => toBubbles(placeGuide(lang, place.id)), [lang, place.id]);
  const talk = useTalk({
    lang,
    bubbles,
    soundOn,
    py,
    onFinish: () => navigate(to.next(place.id)),
  });
  useEffect(() => {
    play('nod', { keepTalking: true });
  }, [talk.index, play]);

  return (
    <Stage
      lang={lang}
      py={py}
      focusKey={location.pathname}
      talk={talk}
      controls="full"
      top={<h1 className="story-title">{placeName(lang, place)}</h1>}
    />
  );
}
