/**
 * C7 주문 (chat/prd.md C7·C7c·4.4, task CH3.5·CH6.2). 한 주소 안에서 네 단계(기록 state, 뒤로 가기 = 직전 단계):
 * - menu: 메뉴 카드(대표 먼저, 이름·한글·설명·예시 가격·매운맛, 가격 없음 "Price: ask staff",
 *   알레르기 확인 전 "Allergy info not checked"), 수량 −/+ (1~9, 0이면 빠짐).
 *   이 대화에서 직원이 품절이라고 한 메뉴는 "Sold out (staff said)" + [+] 막힘.
 *   담은 것이 있으면 아래 고정 줄: [Takeout·Eat here](포장되는 가게만, 아니면 "Eat-in only") [Make my order].
 * - card: 주문 카드 — 한국어 문장(buildOrderSentence 그대로) + 발음 + 내 언어 뜻.
 *   직원이 답한 버전과 지금 주문이 다르면 "Updated order" + 바뀐 점 + [Show the staff again]. 질문에 답했으면 "Your answer".
 * - done: "Did it go well?" [Yes!] [Next stop] → C8 (대화 기록도 지움).
 * - reply: 직원 응답(PRD C7c, 기록 state.ev = 대화 기록 번호). 교대 띠·[응답 고치기], 응답 카드, 직원이 본 주문,
 *   응답별 손님 선택지. 그 뒤에 기록이 더 쌓였으면 [Back to my order]만.
 */
import { useEffect, useMemo, useRef, useState } from 'react';
import { Navigate, useLocation, useNavigate, useParams } from 'react-router-dom';
import {
  diffSnapshots,
  findEvent,
  isLastEvent,
  lastAnsweredRev,
  pendingAnswer,
  snapshotOf,
  soldItems,
  type GuestAct,
  type StaffAct,
  type Talk,
  type TalkEvent,
} from '../../domain/talk';
import { useTalk } from '../../flow/useTalk';
import { getVoice } from '../../flow/voice';
import type { ActionName } from '../../pinyang/actions';
import type { Face } from '../../pinyang/faces';
import { usePinyang } from '../../pinyang/usePinyang';
import { to } from '../../routes';
import { line, placeName, ui, type LineKey } from '../../script';
import { getPlace, type ContentMenuItem, type ContentPlace } from '../../shared/data';
import { HTML_LANG, textFor, type ChatLang } from '../../shared/lang';
import { buildOrderSentence, QTY_MAX, toOrderLines } from '../../shared/order';
import { chatStore, useChat } from '../../store/chatStore';
import { talkStore, useTalkStore } from '../../store/talkStore';
import { Stage } from '../../ui/Stage';
import { keepQty } from '../Staff/keepQty';
import { markStaffOpen, takeStaffReturn } from '../Staff/staffReturn';
import {
  changeText,
  eventText,
  guestActText,
  itemName,
  ko,
  staffActKo,
  staffActText,
} from '../talkText';
import './order.css';

type Step = 'menu' | 'card' | 'done' | 'reply';
type StaffEvent = Extract<TalkEvent, { by: 'staff' }>;

/** 응답별 핀냥 말·행동 (PRD C7c). 표정은 늘 명시(응답 사이를 기록으로 오가도 앞 응답의 표정이 남지 않게) */
function replyTalk(act: StaffAct): { line: LineKey; act: ActionName; face: Face } {
  switch (act.kind) {
    case 'ok':
      return { line: 'replyOk', act: 'cheer', face: 'happy' };
    case 'sold':
      return act.alt
        ? { line: 'replySuggest', act: 'nod', face: 'idle' }
        : { line: 'replySold', act: 'worry', face: 'worry' };
    case 'wait':
      return { line: 'replyWait', act: 'nod', face: 'idle' };
    case 'pay':
      return { line: 'replyPay', act: 'nod', face: 'idle' };
    case 'askQty':
    case 'askTakeout':
      return { line: 'replyAsk', act: 'nod', face: 'idle' };
  }
}

/** 기록 state에서 단계·응답 번호·대화 식별자 읽기 (모르는 값은 menu / 번호 없음) */
function readState(state: unknown): { step: Step; ev: number | null; tid: string | null } {
  const st = (state ?? {}) as { step?: unknown; ev?: unknown; tid?: unknown };
  const tid = typeof st.tid === 'string' ? st.tid : null;
  const ev =
    typeof st.ev === 'number' && Number.isInteger(st.ev) && st.ev > 0 && tid !== null
      ? st.ev
      : null;
  const step: Step =
    st.step === 'card' || st.step === 'done'
      ? st.step
      : st.step === 'reply'
        ? ev !== null
          ? 'reply'
          : 'card' // 번호·대화 식별자가 틀린 응답 기록 → 주문 카드
        : 'menu';
  return { step, ev, tid };
}

/** 말풍선 한 묶음(키가 같으면 같은 배열) */
function useLineBubbles(lang: ChatLang, key: LineKey) {
  return useMemo(() => [line(lang, key)], [lang, key]);
}

export function Order() {
  const lang = useChat((s) => s.lang);
  const { placeId } = useParams();
  const place = placeId ? getPlace(placeId) : undefined;
  if (!lang) return <Navigate to={to.intro()} replace />;
  if (!place) return <Navigate to={to.line()} replace />;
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
  const talkAll = useTalkStore((s) => s.talk);
  const talk: Talk | null = talkAll?.placeId === place.id ? talkAll : null;
  const py = usePinyang({ initialPlace: 'mini' });
  const { play } = py;
  const menu = useMemo(() => sortMenu(place.menu ?? []), [place.menu]);
  const menuOrder = useMemo(() => (place.menu ?? []).map((m) => m.id), [place.menu]);

  const mine = cart?.placeId === place.id ? cart : null;
  const qty = useMemo(() => mine?.qty ?? {}, [mine]);
  const takeout = !!mine?.takeout && place.takeout === true;
  const sentence = useMemo(
    () => buildOrderSentence(toOrderLines(place.menu ?? [], qty), takeout),
    [place.menu, qty, takeout],
  );

  // 직원 대화: 응답 번호 → 기록. 기록에 없는 번호(새로고침으로 대화가 사라짐 등)면 주문 카드로
  // 다른 대화(끝낸 주문·지운 대화)의 기록 state는 주문 카드로
  const { step: wanted, ev: evId, tid } = readState(location.state);
  const found = evId === null || tid !== talk?.tid ? undefined : findEvent(talk, evId);
  const staffEv: StaffEvent | null = found?.by === 'staff' ? found : null;
  const wantedStep: Step = wanted === 'reply' && !staffEv ? 'card' : wanted;
  // 단계: 담은 것이 없으면 늘 메뉴(새로고침으로 장바구니가 비었을 때 등)
  const step: Step = sentence ? wantedStep : 'menu';
  const goStep = (s: Step) => navigate(location.pathname, { state: { step: s } });
  const leaving = useRef(false);
  // 장바구니가 비어 메뉴로 돌아왔으면 기록 단계도 menu로(다시 담았을 때 옛 단계로 튀지 않게)
  useEffect(() => {
    if (leaving.current) return; // C8로 가며 장바구니를 비운 경우
    if (!sentence && wanted !== 'menu') navigate(location.pathname, { replace: true, state: null });
  }, [sentence, wanted, navigate, location.pathname]);

  // 직원이 답한 버전과 지금 주문의 차이(주문 카드), 질문에 대한 내 답
  const answeredRev = lastAnsweredRev(talk);
  const nowSnap = useMemo(() => snapshotOf(qty, takeout), [qty, takeout]);
  const changes = answeredRev ? diffSnapshots(answeredRev, nowSnap, menuOrder) : [];
  const myAnswer = pendingAnswer(talk);
  const again = changes.length > 0 || myAnswer !== null;
  const sold = soldItems(talk);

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
  // 원시값으로 나눠 둠(객체를 의존성에 두면 매번 바뀌어 핀냥 행동이 다시 재생됨)
  const rk = step === 'reply' && staffEv ? replyTalk(staffEv.act) : null;
  const replyLine = rk?.line ?? null;
  const replyAct = rk?.act ?? null;
  const replyFace = rk?.face ?? null;
  const bubbleKey: LineKey =
    step === 'card'
      ? changes.length > 0
        ? 'orderUpdated'
        : myAnswer
          ? 'answerShow'
          : 'orderCard'
      : step === 'done'
        ? 'wentWell'
        : replyLine
          ? replyLine
          : picked > 0
            ? 'goodChoice'
            : 'orderAsk';
  const bubbles = useLineBubbles(lang, bubbleKey);
  const talkFlow = useTalk({ lang, bubbles, soundOn, py });

  // 응답 단계를 떠나면 걱정 표정·땀 효과가 남지 않게 끄덕이며 기본 얼굴로
  const wasReply = useRef(false);
  useEffect(() => {
    if (step === 'done') play('jump', { keepTalking: true });
    else if (replyAct && replyFace) play(replyAct, { face: replyFace, keepTalking: true });
    else if (wasReply.current) play('nod', { face: 'idle', keepTalking: true });
    wasReply.current = step === 'reply';
  }, [step, evId, replyAct, replyFace, play]);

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
    talkStore.getState().clear();
    navigate(to.next(place.id));
  };

  const isKo = lang === 'ko';
  const speech = getVoice().speech;
  const koVoice = speech.hasVoice('ko');

  const showStaffBtn = (primary: boolean, label: 'showStaff' | 'showStaffAgain' = 'showStaff') => (
    <button
      ref={staffBtn}
      type="button"
      className={primary ? 'ans primary' : 'ans'}
      onClick={() => {
        markStaffOpen(place.id);
        navigate(to.staff(place.id));
      }}
    >
      {ui(lang, label)}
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
  const btn = (label: string, onClick: () => void, primary = false) => (
    <button type="button" className={primary ? 'ans primary' : 'ans'} onClick={onClick}>
      {label}
    </button>
  );

  const revQty = (rev: number, item: string) => talk?.revs[rev - 1]?.qty[item] ?? 0;
  const history = talk && talk.events.length > 0 && (
    <details className="talk-hist">
      <summary>{ui(lang, 'history')}</summary>
      <ol>
        {talk.events.map((e) => (
          <li key={e.id}>{eventText(lang, place, e, revQty)}</li>
        ))}
      </ol>
    </details>
  );

  /** 응답 단계 (PRD C7c) */
  const renderReply = (ev: StaffEvent) => {
    const act = ev.act;
    const snap = talk?.revs[ev.rev - 1];
    const latest = isLastEvent(talk, ev.id);
    const qtyOf = (item: string) => revQty(ev.rev, item);
    const name = (item: string) => itemName(lang, place, item);
    const soldId = act.kind === 'sold' ? act.item : null;
    const guest = (g: GuestAct) => talkStore.getState().guest(place.id, ev.id, g);
    const toCard = () => navigate(location.pathname, { state: { step: 'card' } });
    const st = chatStore.getState();

    const replyTop = (
      <div className="order">
        {latest && (
          <div className="talk-band" lang="ko">
            <span>{ko('handback')}</span>
            <button
              type="button"
              onClick={() => {
                if (!talkStore.getState().undo(place.id, ev.id)) return;
                markStaffOpen(place.id);
                navigate(to.staff(place.id), { replace: true });
              }}
            >
              {ko('undo')}
            </button>
          </div>
        )}
        <PlaceTitle lang={lang} place={place} />
        <section className="okcard reply-card" aria-labelledby="reply-label">
          <p id="reply-label" className="reply-label">
            {ui(lang, 'staffReply')}
          </p>
          <p className="reply-main" data-testid="reply-text">
            {staffActText(lang, place, act, qtyOf)}
          </p>
          {!isKo && (
            <p className="reply-ko" lang="ko" data-testid="reply-ko">
              {staffActKo(place, act)}
            </p>
          )}
        </section>
        {snap && (
          <section className="talk-card" aria-labelledby="saw-label">
            <p id="saw-label" className="reply-label">
              {ui(lang, 'orderStaffSaw')}
            </p>
            <ul className="talk-lines" data-testid="reply-order">
              {menuOrder
                .filter((id) => (snap.qty[id] ?? 0) > 0)
                .map((id) => (
                  <li key={id} className={id === soldId ? 'gone' : undefined}>
                    {id === soldId ? <del>{name(id)}</del> : <span>{name(id)}</span>}
                    <span className="num">×{snap.qty[id]}</span>
                  </li>
                ))}
            </ul>
            {soldId && Object.keys(snap.qty).length > 1 && (
              <p className="talk-note">{ui(lang, 'restKept')}</p>
            )}
          </section>
        )}
        {history}
      </div>
    );

    if (!latest) {
      return { top: replyTop, answers: btn(ui(lang, 'backToOrder'), toCard, true) };
    }

    const addOrChange = btn(ui(lang, 'addOrChange'), () => goStep('menu'));
    let replyAnswers;
    switch (act.kind) {
      case 'ok':
        replyAnswers = (
          <>
            {doneBtn(true)}
            {addOrChange}
          </>
        );
        break;
      case 'sold': {
        const item = act.item;
        const remove = () => {
          st.setQty(place.id, item, 0);
          guest({ kind: 'remove', item });
          toCard();
        };
        const other = () => {
          st.setQty(place.id, item, 0);
          guest({ kind: 'pickOther', item });
          goStep('menu');
        };
        // 바꾸기: 품절 메뉴 수량을 권한 메뉴로 옮김. 합이 9를 넘으면 조용히 자르지 않고 버튼을 숨김(메뉴에서 직접)
        const moved = (qty[item] ?? 0) || qtyOf(item) || 1;
        const alt = act.alt && (qty[act.alt] ?? 0) + moved <= QTY_MAX ? act.alt : undefined;
        const swap = () => {
          if (!alt) return;
          // 권한 메뉴를 먼저 담고 뺌 — 장바구니가 비는 순간이 없어 포장 선택이 그대로
          st.setQty(place.id, alt, (qty[alt] ?? 0) + moved);
          st.setQty(place.id, item, 0);
          guest({ kind: 'swap', item, alt });
          toCard();
        };
        replyAnswers = (
          <>
            {alt && btn(ui(lang, 'changeTo', { item: name(alt) }), swap, true)}
            {btn(ui(lang, 'removeItem', { item: name(item) }), remove, !alt)}
            {btn(ui(lang, 'chooseElse'), other)}
          </>
        );
        break;
      }
      case 'wait':
        replyAnswers = (
          <>
            {btn(
              ui(lang, 'okWait'),
              () => {
                guest({ kind: 'waitOk' });
                toCard();
              },
              true,
            )}
            {addOrChange}
          </>
        );
        break;
      case 'pay':
        replyAnswers = (
          <>
            {doneBtn(true)}
            {showStaffBtn(false)}
          </>
        );
        break;
      case 'askQty': {
        const item = act.item;
        replyAnswers = (
          <>
            {btn(
              ui(lang, 'yesRight'),
              () => {
                guest({ kind: 'answerQty', item });
                toCard();
              },
              true,
            )}
            {btn(ui(lang, 'changeQty'), () => goStep('menu'))}
          </>
        );
        break;
      }
      case 'askTakeout': {
        const answer = (t: boolean) => () => {
          st.setTakeout(t);
          guest({ kind: 'answerTakeout', takeout: t });
          toCard();
        };
        replyAnswers = (
          <>
            {btn(ui(lang, 'takeout'), answer(true), true)}
            {btn(ui(lang, 'eatHere'), answer(false))}
          </>
        );
        break;
      }
    }
    return { top: replyTop, answers: replyAnswers };
  };

  let top;
  let answers;
  if (step === 'menu') {
    top = (
      <div className="order">
        <PlaceTitle lang={lang} place={place} />
        <p className="order-sample">
          {ui(lang, 'sampleInfo')}
          {lang !== 'ko' && ` · ${ui(lang, 'menuDraft')}`}
        </p>
        <ul className="menu-list">
          {menu.map((item) => (
            <MenuCard
              key={item.id}
              lang={lang}
              item={item}
              qty={qty[item.id] ?? 0}
              soldOut={sold.includes(item.id)}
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
        {changes.length > 0 && (
          <section className="talk-card talk-chg" aria-labelledby="talk-chg-label">
            <p id="talk-chg-label" className="reply-label">
              {ui(lang, 'updatedOrder')}
            </p>
            <ul data-testid="order-changes">
              {changes.map((c, i) => (
                <li key={i}>{changeText(lang, place, c)}</li>
              ))}
            </ul>
          </section>
        )}
        {myAnswer && (
          <p className="talk-answer" data-testid="order-answer">
            {ui(lang, 'yourAnswer', { answer: guestActText(lang, place, myAnswer.act) })}
          </p>
        )}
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
        {history}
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
                talkFlow.pause(); // 핀냥 말을 멈추고 한국어 문장만
                koSay.current?.cancel();
                koSay.current = speech.speak([sentence.ko], 'ko');
              }}
            >
              {ui(lang, 'playKorean')}
            </button>
          ))}
        {showStaffBtn(true, again ? 'showStaffAgain' : 'showStaff')}
        {doneBtn(false)}
      </>
    );
  } else if (step === 'reply' && staffEv) {
    const r = renderReply(staffEv);
    top = r.top;
    answers = r.answers;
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
      focusKey={`${location.pathname}#${step}#${evId ?? ''}`}
      talk={talkFlow}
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
  soldOut,
  onQty,
}: {
  lang: ChatLang;
  item: ContentMenuItem;
  qty: number;
  soldOut: boolean;
  onQty: (n: number) => void;
}) {
  const isKo = lang === 'ko';
  const name = menuName(lang, item);
  const desc = !isKo ? item.description?.[lang] : undefined;
  let allergy: string;
  if (item.allergenStatus === 'unknown') allergy = ui(lang, 'allergyNotChecked');
  else if (isKo || !item.allergens) allergy = ui(lang, 'allergyAskStaff');
  else allergy = item.allergens[lang];
  const cls = ['menu-card', qty > 0 ? 'on' : '', soldOut ? 'sold' : ''].filter(Boolean).join(' ');
  return (
    <li className={cls}>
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
        {(item.signature || item.spicy || soldOut) && (
          <p className="menu-tags">
            {soldOut && <span className="tag sold">{ui(lang, 'soldOutStaff')}</span>}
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
          disabled={qty >= QTY_MAX || soldOut}
          onClick={() => onQty(qty + 1)}
        >
          +
        </button>
      </div>
    </li>
  );
}
