/**
 * 직원에게 보여주기 (chat/prd.md C7, task CH3.5). 별도 주소 #/staff/:placeId.
 * - 흰 바탕, 위쪽 한국어 안내(lang="ko"), 아주 큰 한국어 주문 문장(56px 이상).
 * - 문장 영역만 세로 스크롤, [Close]는 늘 화면 안(아래 고정).
 * - [Close] → 주문 카드로(초점은 [Show the staff]). 앱 안에서 왔으면 뒤로, 주소로 바로 왔으면 주문 카드로 바꿔 감.
 * - 주문이 비었으면(새로고침 등) 주문 화면으로.
 * - 직원 응답(PRD v0.8 C7): 아래 줄에 한국어 응답 버튼 4개. 누르면 이 기록을 주문 화면 응답 단계로 바꿔 감(replace).
 */
import { useEffect, useMemo, useRef } from 'react';
import { Navigate, useLocation, useNavigate, useParams } from 'react-router-dom';
import { to } from '../../routes';
import { ui } from '../../script';
import {
  STAFF_HEADER_KO,
  STAFF_REPLIES_KO,
  STAFF_REPLY_ORDER,
  STAFF_REPLY_PROMPT_KO,
  type StaffReply,
} from '../../script/ko';
import { getPlace } from '../../shared/data';
import { HTML_LANG } from '../../shared/lang';
import { buildOrderSentence, toOrderLines } from '../../shared/order';
import { useChat } from '../../store/chatStore';
import { clearStaffOpen, markStaffOpen } from './staffReturn';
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
    // 초점은 [Close](키보드), 화면은 맨 위(낮은 화면에서 문장이 밀려 올라가지 않게, CH6.1 R3)
    close.current?.focus({ preventScroll: true });
    window.scrollTo(0, 0);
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

  const onReply = (reply: StaffReply) => {
    clearStaffOpen(); // 응답 단계로 가면 [Close] 초점 복귀 표시는 쓰지 않음
    // 주소로 바로 들어왔으면(뒤로 갈 기록 없음) 이 기록을 주문 카드로 바꾸고 응답 단계를 쌓음 → 뒤로 = 주문 카드
    if (location.key === 'default') {
      navigate(to.order(place.id), { replace: true, state: { step: 'card' } });
      navigate(to.order(place.id), { state: { step: 'reply', reply } });
    } else navigate(to.order(place.id), { replace: true, state: { step: 'reply', reply } });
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
        <div className="staff-replies" role="group" aria-labelledby="staff-reply-label" lang="ko">
          <p id="staff-reply-label" className="staff-reply-label">
            {STAFF_REPLY_PROMPT_KO}
          </p>
          {STAFF_REPLY_ORDER.map((r) => (
            <button
              key={r}
              type="button"
              className="ans staff-reply"
              data-reply={r}
              onClick={() => onReply(r)}
            >
              {STAFF_REPLIES_KO[r]}
            </button>
          ))}
        </div>
        <button ref={close} type="button" className="ans primary staff-close" onClick={onClose}>
          {ui(lang, 'close')}
        </button>
      </div>
    </div>
  );
}
