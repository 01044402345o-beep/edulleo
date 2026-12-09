/**
 * 직원에게 보여주기 (chat/prd.md C7, task CH3.5). 별도 주소 #/staff/:placeId.
 * - 흰 바탕, 위쪽 한국어 안내(lang="ko"), 아주 큰 한국어 주문 문장(56px 이상).
 * - 문장 영역만 세로 스크롤, [Close]는 늘 화면 안(아래 고정).
 * - [Close] → 주문 카드로(초점은 [Show the staff]). 앱 안에서 왔으면 뒤로, 주소로 바로 왔으면 주문 카드로 바꿔 감.
 * - 주문이 비었으면(새로고침 등) 주문 화면으로.
 */
import { useEffect, useMemo, useRef } from 'react';
import { Navigate, useLocation, useNavigate, useParams } from 'react-router-dom';
import { to } from '../../routes';
import { ui } from '../../script';
import { STAFF_HEADER_KO } from '../../script/ko';
import { getPlace } from '../../shared/data';
import { HTML_LANG } from '../../shared/lang';
import { buildOrderSentence, toOrderLines } from '../../shared/order';
import { useChat } from '../../store/chatStore';
import { markStaffOpen } from './staffReturn';
import { keepQty } from './keepQty';
import './staff.css';

/** 위쪽 한국어 안내 (대본 표의 문구) */
export const STAFF_NOTE_KO = STAFF_HEADER_KO;

export function Staff() {
  const lang = useChat((s) => s.lang);
  const cart = useChat((s) => s.cart);
  const { placeId } = useParams();
  const navigate = useNavigate();
  const location = useLocation();
  const place = placeId ? getPlace(placeId) : undefined;
  const sentence = useMemo(() => {
    if (!place?.menu || cart?.placeId !== place.id) return null;
    return buildOrderSentence(
      toOrderLines(place.menu, cart.qty),
      cart.takeout && place.takeout === true,
    );
  }, [place, cart]);

  const close = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    close.current?.focus();
  }, []);

  if (!lang) return <Navigate to={to.intro()} replace />;
  if (!place) return <Navigate to={to.near()} replace />;
  if (!sentence) return <Navigate to={to.order(place.id)} replace />;

  const onClose = () => {
    markStaffOpen(place.id);
    // 앱 안에서 열었으면 뒤로(주문 카드 기록), 주소로 바로 들어왔으면 주문 카드로 바꿔 감
    if (location.key !== 'default') navigate(-1);
    else navigate(to.order(place.id), { replace: true, state: { step: 'card' } });
  };

  return (
    <div className="staff" lang={HTML_LANG[lang]}>
      <p className="staff-note" lang="ko">
        {STAFF_NOTE_KO}
      </p>
      <div className="staff-scroll" tabIndex={0} aria-label={STAFF_NOTE_KO}>
        <p className="staff-ko" lang="ko" data-testid="staff-ko">
          {keepQty(sentence.ko)}
        </p>
      </div>
      <div className="staff-bar">
        <button ref={close} type="button" className="ans primary" onClick={onClose}>
          {ui(lang, 'close')}
        </button>
      </div>
    </div>
  );
}
