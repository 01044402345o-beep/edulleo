/**
 * C7 주문 (chat/prd.md C7·4.4, task CH3.5). 한 주소 안에서 세 단계(기록 state, 뒤로 가기 = 직전 단계):
 * - menu: 메뉴 카드(대표 먼저, 이름·한글·설명·예시 가격·매운맛, 가격 없음 "Price: ask staff",
 *   알레르기 확인 전 "Allergy info not checked"), 수량 −/+ (1~9, 0이면 빠짐).
 *   담은 것이 있으면 아래 고정 줄: [Takeout·Eat here](포장되는 가게만, 아니면 "Eat-in only") [Make my order].
 *   담을 때 핀냥 '냠' + "Good choice!".
 * - card: 주문 카드 — 한국어 문장(buildOrderSentence 그대로) + 발음(일본어는 가나, 그 밖은 로마자) + 내 언어 뜻,
 *   [🔊 Play in Korean] [Show the staff] [Done ✓]. 한국어 사용자는 문장만(발음·뜻·듣기 없음).
 * - done: "Did it go well?" [Yes!] [Next stop] → C8.
 * - reply: 직원 응답(PRD v0.8 C7) — 직원 화면에서 누른 응답(기록 state.reply)을 손님 언어로.
 *   네 → [Done ✓] / 품절 → [Change my order](메뉴) / 잠시만요 → [Show the staff] / 결제 → [Done ✓], 나머지 하나는 보조.
 */
import { useEffect, useMemo, useRef, useState } from 'react';
import { Navigate, useLocation, useNavigate, useParams } from 'react-router-dom';
import { useTalk } from '../../flow/useTalk';
import { getVoice } from '../../flow/voice';
import { usePinyang } from '../../pinyang/usePinyang';
import { to } from '../../routes';
import { line, placeName, ui, type LineKey } from '../../script';
import { STAFF_REPLIES_KO, STAFF_REPLY_ORDER, type StaffReply } from '../../script/ko';
import type { ActionName } from '../../pinyang/actions';
import type { Face } from '../../pinyang/faces';
import { getPlace, type ContentMenuItem, type ContentPlace } from '../../shared/data';
import { HTML_LANG, textFor, type ChatLang } from '../../shared/lang';
import { buildOrderSentence, QTY_MAX, toOrderLines } from '../../shared/order';
import { chatStore, useChat } from '../../store/chatStore';
import { Stage } from '../../ui/Stage';
import { markStaffOpen, takeStaffReturn } from '../Staff/staffReturn';
import { keepQty } from '../Staff/keepQty';
import './order.css';

type Step = 'menu' | 'card' | 'done' | 'reply';

/** 응답별 핀냥 말·행동 (PRD C7 직원 응답 표) */
/** 표정은 늘 명시(응답 사이를 기록으로 오가도 앞 응답의 표정이 남지 않게) */
const REPLY_TALK: Record<StaffReply, { line: LineKey; act: ActionName; face: Face }> = {
  yes: { line: 'replyYes', act: 'cheer', face: 'happy' },
  sold: { line: 'replySold', act: 'worry', face: 'worry' },
  wait: { line: 'replyWait', act: 'nod', face: 'idle' },
  pay: { line: 'replyPay', act: 'nod', face: 'idle' },
};

/** 기록 state에서 단계·응답 읽기 (모르는 값은 menu / 응답 없음) */
function readState(state: unknown): { step: Step; reply: StaffReply | null } {
  const st = (state ?? {}) as { step?: unknown; reply?: unknown };
  const reply = STAFF_REPLY_ORDER.find((r) => r === st.reply) ?? null;
  const step: Step =
    st.step === 'card' || st.step === 'done'
      ? st.step
      : st.step === 'reply' && reply
        ? 'reply'
        : 'menu';
  return { step, reply };
}

export function Order() {
  const lang = useChat((s) => s.lang);
  const { placeId } = useParams();
  const place = placeId ? getPlace(placeId) : undefined;
  if (!lang) return <Navigate to={to.intro()} replace />;
  if (!place) return <Navigate to={to.near()} replace />;
  // 주문할 수 없는 곳은 장소 이야기로
  if (!place.orderable || !place.menu?.length) return <Navigate to={to.place(place.id)} replace />;
  return <OrderView key={place.id} lang={lang} place={place} />;
}

const menuName = (lang: ChatLang, item: ContentMenuItem) => textFor(lang, item.name, item.ko);

/** 대표 메뉴 먼저(그 안에서는 데이터 순서) */
const sortMenu = (menu: readonly ContentMenuItem[]) =>
  [...menu].sort((a, b) => Number(!!b.signature) - Number(!!a.signature));

function OrderView({ lang, place }: { lang: ChatLang; place: ContentPlace }) {
  const navigate = useNavigate();
  const location = useLocation();
  const soundOn = useChat((s) => s.soundOn);
  const cart = useChat((s) => s.cart);
  const py = usePinyang({ initialPlace: 'mini' });
  const { play } = py;
  const menu = useMemo(() => sortMenu(place.menu ?? []), [place.menu]);

  const mine = cart?.placeId === place.id ? cart : null;
  const qty = useMemo(() => mine?.qty ?? {}, [mine]);
  const takeout = !!mine?.takeout && place.takeout === true;
  const sentence = useMemo(
    () => buildOrderSentence(toOrderLines(place.menu ?? [], qty), takeout),
    [place.menu, qty, takeout],
  );

  // 단계: 담은 것이 없으면 늘 메뉴(새로고침으로 장바구니가 비었을 때 등)
  const { step: wanted, reply } = readState(location.state);
  const step: Step = sentence ? wanted : 'menu';
  const goStep = (s: Step) => navigate(location.pathname, { state: { step: s } });
  const leaving = useRef(false);
  // 장바구니가 비어 메뉴로 돌아왔으면 기록 단계도 menu로(다시 담았을 때 옛 단계로 튀지 않게)
  useEffect(() => {
    if (leaving.current) return; // C8로 가며 장바구니를 비운 경우
    if (!sentence && wanted !== 'menu') navigate(location.pathname, { replace: true, state: null });
  }, [sentence, wanted, navigate, location.pathname]);

  // 메뉴 목록이 보일 때는 핀냥 작게(PRD 9.3 mini), 카드·done은 대화 자리
  const { setPlace } = py;
  useEffect(() => {
    setPlace(step === 'menu' ? 'mini' : 'dock');
  }, [step, setPlace]);

  // [Play in Korean] 음성: 다시 누름·단계 바뀜·화면 떠남에 취소
  const koSay = useRef<{ cancel(): void } | null>(null);
  useEffect(
    () => () => {
      koSay.current?.cancel();
      koSay.current = null;
    },
    [step],
  );

  const [picked, setPicked] = useState(0); // 담을 때마다 늘어 "Good choice!"
  const bubbles = useMemo(() => {
    if (step === 'card') return [line(lang, 'orderCard')];
    if (step === 'done') return [line(lang, 'wentWell')];
    if (step === 'reply' && reply) return [line(lang, REPLY_TALK[reply].line)];
    return [line(lang, picked > 0 ? 'goodChoice' : 'orderAsk')];
  }, [lang, step, picked, reply]);
  const talk = useTalk({ lang, bubbles, soundOn, py });

  // 응답 단계를 떠나면 걱정 표정·땀 효과가 남지 않게 끄덕이며 기본 얼굴로
  const wasReply = useRef(false);
  useEffect(() => {
    if (step === 'done') play('jump', { keepTalking: true });
    else if (step === 'reply' && reply)
      play(REPLY_TALK[reply].act, { face: REPLY_TALK[reply].face, keepTalking: true });
    else if (wasReply.current) play('nod', { face: 'idle', keepTalking: true });
    wasReply.current = step === 'reply';
  }, [step, reply, play]);

  const setQty = (item: ContentMenuItem, n: number) => {
    const before = qty[item.id] ?? 0;
    chatStore.getState().setQty(place.id, item.id, n);
    if (n > before) {
      play('yum', { keepTalking: true });
      setPicked((x) => x + 1);
    }
  };

  // 직원 화면에서 닫고 돌아오면 [Show the staff]로 초점
  const staffBtn = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    if ((step === 'card' || step === 'reply') && takeStaffReturn(place.id))
      staffBtn.current?.focus();
  }, [step, place.id]);

  const finish = () => {
    leaving.current = true;
    chatStore.getState().clearCart();
    navigate(to.next(place.id));
  };

  const isKo = lang === 'ko';
  const speech = getVoice().speech;
  const koVoice = speech.hasVoice('ko');

  const showStaffBtn = (primary: boolean) => (
    <button
      ref={staffBtn}
      type="button"
      className={primary ? 'ans primary' : 'ans'}
      onClick={() => {
        markStaffOpen(place.id);
        navigate(to.staff(place.id));
      }}
    >
      {ui(lang, 'showStaff')}
    </button>
  );
  const doneBtn = (primary: boolean) => (
    <button
      type="button"
      className={primary ? 'ans primary' : 'ans'}
      onClick={() => goStep('done')}
    >
      {ui(lang, 'done')}
    </button>
  );

  let top;
  let answers;
  if (step === 'menu') {
    top = (
      <div className="order">
        <PlaceTitle lang={lang} place={place} />
        <p className="order-sample">{ui(lang, 'sampleInfo')}</p>
        <ul className="menu-list">
          {menu.map((item) => (
            <MenuCard
              key={item.id}
              lang={lang}
              item={item}
              qty={qty[item.id] ?? 0}
              onQty={(n) => setQty(item, n)}
            />
          ))}
        </ul>
        {sentence && (
          <div className="order-bar">
            {place.takeout === true ? (
              <div
                className="seg"
                role="group"
                aria-label={`${ui(lang, 'takeout')} / ${ui(lang, 'eatHere')}`}
              >
                <button
                  type="button"
                  aria-pressed={takeout}
                  onClick={() => chatStore.getState().setTakeout(true)}
                >
                  {ui(lang, 'takeout')}
                </button>
                <button
                  type="button"
                  aria-pressed={!takeout}
                  onClick={() => chatStore.getState().setTakeout(false)}
                >
                  {ui(lang, 'eatHere')}
                </button>
              </div>
            ) : (
              <p className="order-eatin">{ui(lang, 'eatInOnly')}</p>
            )}
            <button type="button" className="ans primary" onClick={() => goStep('card')}>
              {ui(lang, 'makeOrder')}
            </button>
          </div>
        )}
      </div>
    );
  } else if (step === 'card' && sentence) {
    top = (
      <div className="order">
        <PlaceTitle lang={lang} place={place} />
        <section className="okcard" aria-label={ui(lang, 'showStaff')}>
          <p className="okcard-ko" lang="ko" data-testid="order-ko">
            {keepQty(sentence.ko)}
          </p>
          {!isKo && (
            <>
              <p className="okcard-pr" lang={lang === 'ja' ? 'ja' : 'ko-Latn'}>
                {lang === 'ja' ? sentence.kana : sentence.roman}
              </p>
              <p className="okcard-mn" lang={HTML_LANG[lang]}>
                {sentence.meaning[lang]}
              </p>
            </>
          )}
        </section>
      </div>
    );
    answers = (
      <>
        {!isKo &&
          (koVoice === false ? (
            <p className="order-novoice">{ui(lang, 'noKoreanVoice')}</p>
          ) : (
            <button
              type="button"
              className="ans"
              onClick={() => {
                talk.pause(); // 핀냥 말을 멈추고 한국어 문장만
                koSay.current?.cancel();
                koSay.current = speech.speak([sentence.ko], 'ko');
              }}
            >
              {ui(lang, 'playKorean')}
            </button>
          ))}
        {showStaffBtn(true)}
        {doneBtn(false)}
      </>
    );
  } else if (step === 'reply' && reply) {
    top = (
      <div className="order">
        <PlaceTitle lang={lang} place={place} />
        <section className="okcard reply-card" aria-labelledby="reply-label">
          <p id="reply-label" className="reply-label">
            {ui(lang, 'staffReply')}
          </p>
          <p className="okcard-ko" lang="ko" data-testid="reply-ko">
            {STAFF_REPLIES_KO[reply]}
          </p>
        </section>
      </div>
    );
    answers =
      reply === 'sold' ? (
        <>
          <button type="button" className="ans primary" onClick={() => goStep('menu')}>
            {ui(lang, 'changeOrder')}
          </button>
          {showStaffBtn(false)}
        </>
      ) : reply === 'wait' ? (
        <>
          {showStaffBtn(true)}
          {doneBtn(false)}
        </>
      ) : (
        <>
          {doneBtn(true)}
          {showStaffBtn(false)}
        </>
      );
  } else {
    answers = (
      <>
        <button type="button" className="ans primary" onClick={finish}>
          {ui(lang, 'yes')}
        </button>
        <button type="button" className="ans" onClick={finish}>
          {ui(lang, 'nextStop')}
        </button>
      </>
    );
  }

  return (
    <Stage
      lang={lang}
      py={py}
      focusKey={`${location.pathname}#${step}`}
      talk={talk}
      top={top}
      answers={answers}
    />
  );
}

function PlaceTitle({ lang, place }: { lang: ChatLang; place: ContentPlace }) {
  return (
    <h1 className="order-place">
      {placeName(lang, place)}
      {lang !== 'ko' && (
        <>
          {' · '}
          <span lang="ko">{place.nameKo}</span>
        </>
      )}
    </h1>
  );
}

function MenuCard({
  lang,
  item,
  qty,
  onQty,
}: {
  lang: ChatLang;
  item: ContentMenuItem;
  qty: number;
  onQty: (n: number) => void;
}) {
  const isKo = lang === 'ko';
  const name = menuName(lang, item);
  const desc = !isKo ? item.description?.[lang] : undefined;
  let allergy: string;
  if (item.allergenStatus === 'unknown') allergy = ui(lang, 'allergyNotChecked');
  else if (isKo || !item.allergens) allergy = ui(lang, 'allergyAskStaff');
  else allergy = item.allergens[lang];
  return (
    <li className={qty > 0 ? 'menu-card on' : 'menu-card'}>
      <div className="menu-text">
        <p className="menu-name">
          {name}
          {!isKo && (
            <>
              {' '}
              <span className="menu-ko" lang="ko">
                {item.ko}
              </span>
            </>
          )}
        </p>
        {(item.signature || item.spicy) && (
          <p className="menu-tags">
            {item.signature && <span className="tag">{ui(lang, 'signature')}</span>}
            {item.spicy && <span className="tag">{ui(lang, 'spicy')}</span>}
          </p>
        )}
        {desc && <p className="menu-desc">{desc}</p>}
        <p className="menu-price">
          {item.priceKrw === undefined
            ? ui(lang, 'priceAskStaff')
            : ui(lang, 'samplePrice', { won: item.priceKrw.toLocaleString('en-US') })}
        </p>
        <p className="menu-allergy">{allergy}</p>
      </div>
      <div className="qty" role="group" aria-label={name}>
        <button
          type="button"
          aria-label={`${ui(lang, 'oneLess')} — ${name}`}
          disabled={qty === 0}
          onClick={() => onQty(qty - 1)}
        >
          −
        </button>
        <output aria-live="polite" aria-label={`${name} ×${qty}`}>
          {qty}
        </output>
        <button
          type="button"
          aria-label={`${ui(lang, 'addOne')} — ${name}`}
          disabled={qty >= QTY_MAX}
          onClick={() => onQty(qty + 1)}
        >
          +
        </button>
      </div>
    </li>
  );
}
