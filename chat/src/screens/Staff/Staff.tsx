/**
 * 직원에게 보여주기 · 직원 대화 (chat/prd.md C7·C7c, task CH3.5·CH6.1·CH6.2). 별도 주소 #/staff/:placeId.
 * - 한국어 고정(lang="ko"). 위: 안내·바뀐 점·손님 답 / 가운데: 메뉴 줄 목록(스크롤) / 아래 고정: 응답 버튼.
 * - 화면이 열릴 때의 주문을 고정(shown)하고, 응답은 그 버전에 묶어 기록(talkStore) → 주문 화면 응답 단계로 replace.
 * - 하위 단계(품절 대상·안내 방식·권할 메뉴·대기 분·금액·확인 질문)는 화면 안 상태, 모두 [← 뒤로].
 * - [Close](손님 언어) → 주문 카드로(초점은 [Show the staff]). 주문이 비었으면 주문 화면으로.
 */
import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { Navigate, useLocation, useNavigate, useParams } from 'react-router-dom';
import {
  diffSnapshots,
  isWon,
  lastAnsweredRev,
  pendingAnswer,
  snapshotOf,
  soldItems,
  WAIT_MINUTES,
  WON_MAX,
  type Snapshot,
  type StaffAct,
} from '../../domain/talk';
import { to } from '../../routes';
import { ui } from '../../script';
import { getPlace, type ContentPlace } from '../../shared/data';
import { HTML_LANG, type ChatLang } from '../../shared/lang';
import { useChat } from '../../store/chatStore';
import { talkStore, useTalkStore } from '../../store/talkStore';
import { answerKo, changeKo, guestActKo, itemKo, ko, qtyKo, staffActKo } from '../talkText';
import { clearStaffOpen, markStaffOpen } from './staffReturn';
import './staff.css';

type View =
  | { v: 'main' }
  | { v: 'sold' }
  | { v: 'soldHow'; item: string }
  | { v: 'alt'; item: string }
  | { v: 'wait' }
  | { v: 'pay' }
  | { v: 'ask' }
  | { v: 'askQty' };

export function Staff() {
  const lang = useChat((s) => s.lang);
  const cart = useChat((s) => s.cart);
  const { placeId } = useParams();
  const place = placeId ? getPlace(placeId) : undefined;
  if (!lang) return <Navigate to={to.intro()} replace />;
  if (!place) return <Navigate to={to.near()} replace />;
  const has =
    !!place.menu?.length && cart?.placeId === place.id && Object.keys(cart.qty).length > 0;
  if (!has || !cart) return <Navigate to={to.order(place.id)} replace />;
  return (
    <StaffView
      key={place.id}
      lang={lang}
      place={place}
      initial={snapshotOf(cart.qty, cart.takeout && place.takeout === true)}
    />
  );
}

function StaffView({
  lang,
  place,
  initial,
}: {
  lang: ChatLang;
  place: ContentPlace;
  initial: Snapshot;
}) {
  const navigate = useNavigate();
  const location = useLocation();
  // 화면이 열릴 때 보여 준 주문을 고정 (그 뒤 다른 탭에서 장바구니가 바뀌어도 응답은 이 주문에)
  const [shown] = useState(initial);
  const [view, setView] = useState<View>({ v: 'main' });
  const talkAll = useTalkStore((s) => s.talk);
  const talk = talkAll?.placeId === place.id ? talkAll : null;

  const menu = useMemo(() => place.menu ?? [], [place.menu]);
  const order = useMemo(() => menu.map((m) => m.id), [menu]);
  const lines = menu.filter((m) => (shown.qty[m.id] ?? 0) > 0);
  const prev = lastAnsweredRev(talk);
  const changes = prev ? diffSnapshots(prev, shown, order) : [];
  const added = new Set(changes.flatMap((c) => (c.t === 'add' ? [c.item] : [])));
  const removed = changes.flatMap((c) => (c.t === 'remove' ? [c] : []));
  const answer = pendingAnswer(talk);
  const sold = soldItems(talk);
  const altChoices = (item: string) => menu.filter((m) => m.id !== item && !sold.includes(m.id));

  const okBtn = useRef<HTMLButtonElement>(null);
  const subHead = useRef<HTMLParagraphElement>(null);
  const first = useRef(true);
  useEffect(() => {
    // 처음엔 [이 주문 가능해요](가장 흔한 답), 화면은 맨 위(낮은 화면에서 목록이 밀려 올라가지 않게, CH6.1 R3)
    okBtn.current?.focus({ preventScroll: true });
    window.scrollTo(0, 0);
  }, []);
  useEffect(() => {
    if (first.current) {
      first.current = false;
      return;
    }
    // 하위 단계는 제목으로, 처음 단계로 돌아오면 [이 주문 가능해요]로 초점
    if (view.v === 'main') okBtn.current?.focus();
    else subHead.current?.focus();
  }, [view]);

  const onClose = () => {
    markStaffOpen(place.id);
    // 앱 안에서 열었으면 뒤로(주문 카드 기록), 주소로 바로 들어왔으면 주문 카드로 바꿔 감
    if (location.key !== 'default') navigate(-1);
    else navigate(to.order(place.id), { replace: true, state: { step: 'card' } });
  };

  const send = (act: StaffAct) => {
    const ev = talkStore.getState().staff(place.id, shown, act);
    if (ev === null) return;
    clearStaffOpen(); // 응답 단계로 가면 [Close] 초점 복귀 표시는 쓰지 않음
    const reply = { step: 'reply', ev, tid: talkStore.getState().talk?.tid };
    // 주소로 바로 들어왔으면(뒤로 갈 기록 없음) 이 기록을 주문 카드로 바꾸고 응답 단계를 쌓음 → 뒤로 = 주문 카드
    if (location.key === 'default') {
      navigate(to.order(place.id), { replace: true, state: { step: 'card' } });
      navigate(to.order(place.id), { state: reply });
    } else navigate(to.order(place.id), { replace: true, state: reply });
  };

  /** 메뉴가 하나면 고르기 단계를 건너뜀 */
  const pickOr = (next: (item: string) => void, pickView: View) => {
    if (lines.length === 1) next(lines[0].id);
    else setView(pickView);
  };

  const sub = (title: string, body: ReactNode) => (
    <div className="staff-sub" role="group" aria-labelledby="staff-sub-title">
      <p id="staff-sub-title" className="staff-sub-title" tabIndex={-1} ref={subHead}>
        {title}
      </p>
      <div className="staff-choices">{body}</div>
      <button type="button" className="ans staff-back" onClick={() => setView({ v: 'main' })}>
        {ko('back')}
      </button>
    </div>
  );
  const itemButtons = (onPick: (item: string) => void, items = lines) =>
    items.map((m) => (
      <button key={m.id} type="button" className="ans staff-item" onClick={() => onPick(m.id)}>
        <span>{m.ko}</span>
        {(shown.qty[m.id] ?? 0) > 0 && (
          <span className="staff-item-q">{qtyKo(place, m.id, shown.qty[m.id])}</span>
        )}
      </button>
    ));

  let bar: ReactNode;
  switch (view.v) {
    case 'main':
      bar = (
        <div className="staff-replies" role="group" aria-label={ko('note')}>
          <button
            ref={okBtn}
            type="button"
            className="ans primary staff-ok"
            onClick={() => send({ kind: 'ok' })}
          >
            {ko('ok')}
          </button>
          <div className="staff-row">
            <button
              type="button"
              className="ans"
              onClick={() => pickOr((item) => setView({ v: 'soldHow', item }), { v: 'sold' })}
            >
              {ko('sold')}
            </button>
            <button type="button" className="ans" onClick={() => setView({ v: 'wait' })}>
              {ko('wait')}
            </button>
            <button type="button" className="ans" onClick={() => setView({ v: 'pay' })}>
              {ko('pay')}
            </button>
          </div>
          <button type="button" className="ans staff-more" onClick={() => setView({ v: 'ask' })}>
            {ko('more')}
          </button>
        </div>
      );
      break;
    case 'sold':
      bar = sub(
        ko('pickSold'),
        itemButtons((item) => setView({ v: 'soldHow', item })),
      );
      break;
    case 'soldHow':
      bar = sub(
        ko('howSold', { item: itemKo(place, view.item) }),
        <>
          <button
            type="button"
            className="ans primary"
            onClick={() => send({ kind: 'sold', item: view.item })}
          >
            {ko('tellSold')}
          </button>
          {altChoices(view.item).length > 0 && (
            <button
              type="button"
              className="ans"
              onClick={() => setView({ v: 'alt', item: view.item })}
            >
              {ko('suggest')}
            </button>
          )}
        </>,
      );
      break;
    case 'alt':
      bar = sub(
        ko('pickAlt'),
        itemButtons((alt) => send({ kind: 'sold', item: view.item, alt }), altChoices(view.item)),
      );
      break;
    case 'wait':
      bar = sub(
        ko('waitHow'),
        <>
          <button type="button" className="ans" onClick={() => send({ kind: 'wait' })}>
            {ko('waitUnknown')}
          </button>
          <div className="staff-min">
            {WAIT_MINUTES.map((min) => (
              <button
                key={min}
                type="button"
                className="ans"
                onClick={() => send({ kind: 'wait', min })}
              >
                {ko('waitMin', { min })}
              </button>
            ))}
          </div>
        </>,
      );
      break;
    case 'pay':
      bar = sub(ko('payHow'), <PayForm onSend={(won) => send({ kind: 'pay', won })} />);
      break;
    case 'ask':
      bar = sub(
        ko('askWhat'),
        <>
          <button
            type="button"
            className="ans"
            onClick={() => pickOr((item) => send({ kind: 'askQty', item }), { v: 'askQty' })}
          >
            {ko('askQty')}
          </button>
          {place.takeout === true && (
            <button type="button" className="ans" onClick={() => send({ kind: 'askTakeout' })}>
              {ko('askTakeout')}
            </button>
          )}
        </>,
      );
      break;
    case 'askQty':
      bar = sub(
        ko('pickAskQty'),
        itemButtons((item) => send({ kind: 'askQty', item })),
      );
      break;
  }

  const revQty = (rev: number, item: string) => talk?.revs[rev - 1]?.qty[item] ?? 0;

  return (
    <div className="staff" lang="ko">
      <div className="staff-head">
        <p className="staff-note">{changes.length ? ko('changed') : ko('note')}</p>
        {changes.length > 0 && (
          <ul className="staff-chg" data-testid="staff-changes">
            {changes.map((c, i) => (
              <li key={i}>{changeKo(place, c)}</li>
            ))}
          </ul>
        )}
        {answer && (
          <p className="staff-answer" data-testid="staff-answer">
            {ko('guestAnswer', {
              answer: answerKo(place, answer.act, (item) => revQty(answer.rev, item)),
            })}
          </p>
        )}
      </div>
      <div className="staff-scroll" tabIndex={0} aria-label={ko('listLabel')}>
        <ul className="staff-lines" data-testid="staff-lines">
          {lines.map((m) => (
            <li key={m.id} className="staff-line" data-item={m.id}>
              <span className="staff-line-name">
                {added.has(m.id) && <span className="staff-new">{ko('added')}</span>}
                {m.ko}
              </span>
              <span className="staff-line-q">{qtyKo(place, m.id, shown.qty[m.id])}</span>
            </li>
          ))}
          {removed.map((c) => (
            <li key={c.item} className="staff-line gone" data-item={c.item}>
              <del className="staff-line-name">{itemKo(place, c.item)}</del>
              <del className="staff-line-q">{qtyKo(place, c.item, c.from)}</del>
            </li>
          ))}
          {place.takeout === true && (
            <li className="staff-line opt">{shown.takeout ? ko('takeout') : ko('eatHere')}</li>
          )}
        </ul>
        {talk && talk.events.length > 0 && (
          <details className="staff-hist">
            <summary>{ko('history')}</summary>
            <ol>
              {talk.events.map((e) => (
                <li key={e.id}>
                  {e.by === 'staff' ? staffActKo(place, e.act) : guestActKo(place, e.act)}
                </li>
              ))}
            </ol>
          </details>
        )}
      </div>
      <div className="staff-bar">
        {bar}
        <button type="button" className="ans staff-close" lang={HTML_LANG[lang]} onClick={onClose}>
          {ui(lang, 'close')}
        </button>
      </div>
    </div>
  );
}

/** 계산대 결제: 금액 없이 또는 숫자(1~9,999,999원) */
function PayForm({ onSend }: { onSend: (won?: number) => void }) {
  const [text, setText] = useState('');
  const n = text === '' ? NaN : Number(text);
  const valid = isWon(n);
  return (
    <>
      <button type="button" className="ans" onClick={() => onSend()}>
        {ko('payNoAmount')}
      </button>
      <form
        className="staff-pay"
        onSubmit={(e) => {
          e.preventDefault();
          if (valid) onSend(n);
        }}
      >
        <label>
          <span>{ko('payAmount')}</span>
          <input
            type="text"
            inputMode="numeric"
            autoComplete="off"
            maxLength={String(WON_MAX).length}
            value={text}
            onChange={(e) => setText(e.target.value.replace(/\D/g, '').replace(/^0+/, ''))}
          />
        </label>
        <button type="submit" className="ans primary" disabled={!valid}>
          {ko('paySend')}
        </button>
      </form>
    </>
  );
}
