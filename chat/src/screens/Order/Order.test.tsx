import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import App from '../../App';
import { resetNoVoiceNotice } from '../../flow/useTalk';
import { resetVoiceFlow, setVoice } from '../../flow/voice';
import { fill, joinSentences, line, ui } from '../../script';
import type { ChatLang } from '../../shared/lang';
import { getPlace, places } from '../../shared/data';
import { buildOrderSentence, quantityPhrase, toOrderLines } from '../../shared/order';
import { chatStore } from '../../store/chatStore';
import { fakeVoice } from '../../test/fakeVoice';
import { STAFF_KO } from '../../script/ko';
import { snapshotOf } from '../../domain/talk';
import { talkStore } from '../../store/talkStore';

const withTakeout = places.find((p) => p.orderable && p.takeout && p.menu?.length)!;
const eatInOnly = places.find((p) => p.orderable && !p.takeout && p.menu?.length)!;
const say = (lang: ChatLang, key: Parameters<typeof line>[1]) =>
  joinSentences(lang, line(lang, key));

beforeEach(() => {
  resetVoiceFlow();
  resetNoVoiceNotice();
  chatStore.getState().startOver();
  talkStore.getState().clear();
  window.location.hash = '';
});
afterEach(() => setVoice(null));

function open(path: string, lang: ChatLang = 'en') {
  chatStore.getState().chooseLang(lang);
  const v = fakeVoice();
  window.location.hash = '#' + path;
  render(<App />);
  return v;
}
const addBtn = (lang: ChatLang, name: string) =>
  screen.getByRole('button', { name: `${ui(lang, 'addOne')} — ${name}` });
const lessBtn = (lang: ChatLang, name: string) =>
  screen.getByRole('button', { name: `${ui(lang, 'oneLess')} — ${name}` });

describe('C7 주문 — 메뉴', () => {
  it('시험용 가게가 데이터에 있음(포장 되는 곳·안 되는 곳)', () => {
    expect(withTakeout).toBeDefined();
    expect(eatInOnly).toBeDefined();
  });

  it('메뉴 카드: 대표 메뉴 먼저, 한글 이름, 가격 없으면 "Price: ask staff", 알레르기 확인 전 표시', async () => {
    open(`/order/${withTakeout.id}`);
    await screen.findByText(say('en', 'orderAsk'));
    const cards = screen.getAllByRole('listitem');
    const menu = withTakeout.menu!;
    expect(cards).toHaveLength(menu.length);
    const sigCount = menu.filter((m) => m.signature).length;
    cards.slice(0, sigCount).forEach((c) => {
      expect(within(c).getByText(ui('en', 'signature'))).toBeInTheDocument();
    });
    for (const m of menu) {
      const card = cards.find((c) => within(c).queryByText(m.ko))!;
      expect(card).toBeDefined();
      expect(
        within(card).getByText(
          m.priceKrw === undefined
            ? ui('en', 'priceAskStaff')
            : ui('en', 'samplePrice', { won: m.priceKrw.toLocaleString('en-US') }),
        ),
      ).toBeInTheDocument();
      if (m.allergenStatus === 'unknown')
        expect(within(card).getByText(ui('en', 'allergyNotChecked'))).toBeInTheDocument();
    }
  });

  it('수량: 1~9, 9에서 + 막힘, 0이 되면 빠짐, 담으면 "Good choice!" + 아래 줄', async () => {
    open(`/order/${withTakeout.id}`);
    const item = withTakeout.menu![0];
    const name = item.name.en;
    await screen.findByText(say('en', 'orderAsk'));
    expect(lessBtn('en', name)).toBeDisabled();
    expect(screen.queryByRole('button', { name: ui('en', 'makeOrder') })).toBeNull();
    fireEvent.click(addBtn('en', name));
    expect(await screen.findByText(say('en', 'goodChoice'))).toBeInTheDocument();
    expect(screen.getByRole('button', { name: ui('en', 'makeOrder') })).toBeInTheDocument();
    for (let i = 0; i < 12; i++) fireEvent.click(addBtn('en', name));
    expect(chatStore.getState().cart?.qty[item.id]).toBe(9);
    expect(addBtn('en', name)).toBeDisabled();
    for (let i = 0; i < 9; i++) fireEvent.click(lessBtn('en', name));
    expect(chatStore.getState().cart).toBeNull();
    expect(screen.queryByRole('button', { name: ui('en', 'makeOrder') })).toBeNull();
  });

  it('포장되는 가게: [Takeout·Eat here] 전환이 문장에 반영', async () => {
    open(`/order/${withTakeout.id}`);
    await screen.findByText(say('en', 'orderAsk'));
    fireEvent.click(addBtn('en', withTakeout.menu![0].name.en));
    fireEvent.click(screen.getByRole('button', { name: ui('en', 'takeout') }));
    expect(screen.getByRole('button', { name: ui('en', 'takeout') })).toHaveAttribute(
      'aria-pressed',
      'true',
    );
    fireEvent.click(screen.getByRole('button', { name: ui('en', 'makeOrder') }));
    expect((await screen.findByTestId('order-ko')).textContent).toMatch(/포장해 주세요\.$/);
  });

  it('포장 안 되는 가게: 전환 없음 + "Eat-in only", 문장에 포장 없음', async () => {
    open(`/order/${eatInOnly.id}`);
    await screen.findByText(say('en', 'orderAsk'));
    fireEvent.click(addBtn('en', eatInOnly.menu![0].name.en));
    expect(screen.queryByRole('button', { name: ui('en', 'takeout') })).toBeNull();
    expect(screen.getByText(ui('en', 'eatInOnly'))).toBeInTheDocument();
    chatStore.getState().setTakeout(true); // 저장소도 막음
    fireEvent.click(screen.getByRole('button', { name: ui('en', 'makeOrder') }));
    expect((await screen.findByTestId('order-ko')).textContent).not.toMatch(/포장/);
  });

  it('주문할 수 없는 장소는 C7b로', async () => {
    const story = places.find((p) => !p.orderable)!;
    open(`/order/${story.id}`);
    await waitFor(() => expect(window.location.hash).toBe(`#/place/${story.id}`));
  });
});

describe('C7 주문 카드', () => {
  function cartFor(placeId: string, n = 2) {
    const p = getPlace(placeId)!;
    chatStore.getState().setQty(placeId, p.menu![0].id, n);
    return buildOrderSentence(toOrderLines(p.menu!, { [p.menu![0].id]: n }), false)!;
  }

  it('영어: 문장(buildOrderSentence 그대로) + 로마자 + 뜻, [Play in Korean]은 한국어로 읽음', async () => {
    const v = open(`/order/${withTakeout.id}`);
    const s = cartFor(withTakeout.id);
    fireEvent.click(await screen.findByRole('button', { name: ui('en', 'makeOrder') }));
    expect(await screen.findByTestId('order-ko')).toHaveTextContent(s.ko);
    expect(screen.getByText(s.roman)).toBeInTheDocument();
    expect(screen.getByText(s.meaning.en)).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: ui('en', 'playKorean') }));
    expect(v.last().lang).toBe('ko');
    expect(v.last().lines).toEqual([s.ko]);
  });

  it('일본어: 발음은 가나', async () => {
    chatStore.getState().chooseLang('ja');
    const s = cartFor(withTakeout.id);
    open(`/order/${withTakeout.id}`, 'ja');
    fireEvent.click(await screen.findByRole('button', { name: ui('ja', 'makeOrder') }));
    expect(await screen.findByText(s.kana)).toBeInTheDocument();
    expect(screen.getByText(s.meaning.ja)).toBeInTheDocument();
  });

  it('한국어: 문장만(발음·뜻 없음), [Play in Korean] 없음, [직원에게 보여 주기]는 있음', async () => {
    const s = cartFor(withTakeout.id);
    open(`/order/${withTakeout.id}`, 'ko');
    fireEvent.click(await screen.findByRole('button', { name: ui('ko', 'makeOrder') }));
    expect(await screen.findByTestId('order-ko')).toHaveTextContent(s.ko);
    expect(screen.queryByText(s.roman)).toBeNull();
    expect(screen.queryByText(s.meaning.en)).toBeNull();
    expect(screen.queryByRole('button', { name: ui('ko', 'playKorean') })).toBeNull();
    expect(screen.getByRole('button', { name: ui('ko', 'showStaff') })).toBeInTheDocument();
  });

  it('한국어 메뉴 카드: 이름은 한글만(괄호·중복 없음), 설명 생략', async () => {
    open(`/order/${withTakeout.id}`, 'ko');
    await screen.findByText(say('ko', 'orderAsk'));
    const m = withTakeout.menu![0];
    expect(screen.getAllByText(m.ko)).toHaveLength(1);
    if (m.description) expect(screen.queryByText(m.description.en)).toBeNull();
  });

  it('한국어 음성이 없는 기기: 버튼 대신 안내', async () => {
    chatStore.getState().chooseLang('en');
    const v = fakeVoice();
    (v.speech as { hasVoice: (l: ChatLang) => boolean }).hasVoice = (l) => l !== 'ko';
    cartFor(withTakeout.id);
    window.location.hash = `#/order/${withTakeout.id}`;
    render(<App />);
    fireEvent.click(await screen.findByRole('button', { name: ui('en', 'makeOrder') }));
    expect(await screen.findByText(ui('en', 'noKoreanVoice'))).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: ui('en', 'playKorean') })).toBeNull();
  });

  it('[Done] → "Did it go well?" [Yes!] → C8, 장바구니 비움', async () => {
    cartFor(withTakeout.id);
    open(`/order/${withTakeout.id}`);
    fireEvent.click(await screen.findByRole('button', { name: ui('en', 'makeOrder') }));
    fireEvent.click(await screen.findByRole('button', { name: ui('en', 'done') }));
    expect(await screen.findByText(say('en', 'wentWell'))).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: ui('en', 'yes') }));
    await waitFor(() => expect(window.location.hash).toMatch(/^#\/course\/.+\/map$/));
    expect(chatStore.getState().cart).toBeNull();
  });

  it('done 기록 + 빈 장바구니 → 메뉴, 다시 담아도 메뉴(옛 단계로 안 튐)', async () => {
    cartFor(withTakeout.id);
    open(`/order/${withTakeout.id}`);
    fireEvent.click(await screen.findByRole('button', { name: ui('en', 'makeOrder') }));
    fireEvent.click(await screen.findByRole('button', { name: ui('en', 'done') }));
    await screen.findByText(say('en', 'wentWell'));
    act(() => chatStore.getState().clearCart());
    expect(await screen.findByText(say('en', 'orderAsk'))).toBeInTheDocument();
    fireEvent.click(addBtn('en', withTakeout.menu![0].name.en));
    await act(async () => {});
    expect(screen.queryByText(say('en', 'wentWell'))).toBeNull();
    expect(screen.getByRole('button', { name: ui('en', 'makeOrder') })).toBeInTheDocument();
  });

  it('한국어 음성은 다시 누르거나 직원 화면으로 가면 취소', async () => {
    const v = open(`/order/${withTakeout.id}`);
    cartFor(withTakeout.id);
    fireEvent.click(await screen.findByRole('button', { name: ui('en', 'makeOrder') }));
    const play = await screen.findByRole('button', { name: ui('en', 'playKorean') });
    const cancels: string[] = [];
    const orig = v.speech.speak.getMockImplementation()!;
    v.speech.speak.mockImplementation((lines, lang) => {
      const h = orig(lines, lang);
      return {
        ...h,
        cancel: () => {
          cancels.push(lang);
          h.cancel();
        },
      };
    });
    fireEvent.click(play);
    fireEvent.click(play);
    expect(cancels).toEqual(['ko']);
    fireEvent.click(screen.getByRole('button', { name: ui('en', 'showStaff') }));
    await waitFor(() => expect(window.location.hash).toBe(`#/staff/${withTakeout.id}`));
    expect(cancels.filter((l) => l === 'ko')).toHaveLength(2);
  });

  it('메뉴에서는 핀냥 mini, 카드에서는 dock', async () => {
    cartFor(withTakeout.id);
    open(`/order/${withTakeout.id}`);
    await screen.findByText(say('en', 'orderAsk'));
    expect(document.querySelector('.stage')).toHaveAttribute('data-place', 'mini');
    fireEvent.click(screen.getByRole('button', { name: ui('en', 'makeOrder') }));
    await waitFor(() =>
      expect(document.querySelector('.stage')).toHaveAttribute('data-place', 'dock'),
    );
  });
});

describe('직원 화면 (PRD C7c)', () => {
  const P = withTakeout;
  const [A, B] = P.menu!;
  function toStaff() {
    chatStore.getState().setQty(P.id, A.id, 1);
    open(`/order/${P.id}`);
  }

  it('열면 [이 주문 가능해요]에 초점, 메뉴 줄 목록(한국어·수량 말), Enter로 닫으면 [Show the staff]로 초점', async () => {
    toStaff();
    fireEvent.click(await screen.findByRole('button', { name: ui('en', 'makeOrder') }));
    const show = await screen.findByRole('button', { name: ui('en', 'showStaff') });
    show.focus();
    fireEvent.click(show);
    await waitFor(() => expect(window.location.hash).toBe(`#/staff/${P.id}`));
    expect(screen.getByRole('button', { name: STAFF_KO.ok })).toHaveFocus();
    expect(screen.getByText(STAFF_KO.note).closest('[lang]')).toHaveAttribute('lang', 'ko');
    const lines = screen.getByTestId('staff-lines');
    expect(lines).toHaveTextContent(A.ko);
    expect(lines).toHaveTextContent(quantityPhrase(1, A.counter).ko);
    expect(lines).toHaveTextContent(STAFF_KO.eatHere); // 포장되는 가게의 매장 식사
    // 목록 영역은 키보드로 스크롤할 수 있게 초점을 받음
    expect(lines.parentElement).toHaveAttribute('tabindex', '0');
    const close = screen.getByRole('button', { name: ui('en', 'close') });
    expect(close).toHaveAttribute('lang', 'en');
    expect(close).not.toHaveClass('primary');
    fireEvent.click(close);
    await waitFor(() => expect(window.location.hash).toBe(`#/order/${P.id}`));
    await waitFor(() =>
      expect(screen.getByRole('button', { name: ui('en', 'showStaff') })).toHaveFocus(),
    );
  });

  it('주소로 바로 열고 닫으면 주문 카드로(뒤로 갈 기록 없음)', async () => {
    chatStore.getState().chooseLang('en');
    chatStore.getState().setQty(P.id, A.id, 1);
    fakeVoice();
    window.location.hash = `#/staff/${P.id}`;
    render(<App />);
    fireEvent.click(await screen.findByRole('button', { name: ui('en', 'close') }));
    expect(await screen.findByTestId('order-ko')).toBeInTheDocument();
    await waitFor(() =>
      expect(screen.getByRole('button', { name: ui('en', 'showStaff') })).toHaveFocus(),
    );
  });

  it('주문이 비었으면 주문 화면으로', async () => {
    open(`/staff/${P.id}`);
    await waitFor(() => expect(window.location.hash).toBe(`#/order/${P.id}`));
  });

  it('하위 단계는 제목에 초점, [← 뒤로]로 처음 단계 + [이 주문 가능해요] 초점', async () => {
    chatStore.getState().setQty(P.id, A.id, 1);
    chatStore.getState().setQty(P.id, B.id, 2);
    open(`/staff/${P.id}`);
    fireEvent.click(await screen.findByRole('button', { name: STAFF_KO.sold }));
    expect(screen.getByText(STAFF_KO.pickSold)).toHaveFocus();
    fireEvent.click(screen.getByRole('button', { name: STAFF_KO.back }));
    expect(screen.getByRole('button', { name: STAFF_KO.ok })).toHaveFocus();
  });
});

describe('직원 대화 (PRD C7c)', () => {
  const P = withTakeout;
  const [A, B, C] = P.menu!;
  const en = (id: string) => getPlace(P.id)!.menu!.find((m) => m.id === id)!.name.en;

  /** 장바구니를 담고 주문 카드 → 직원 화면까지 */
  async function toStaffScreen(
    lang: ChatLang = 'en',
    items: Record<string, number> = { [A.id]: 1 },
  ) {
    for (const [id, n] of Object.entries(items)) chatStore.getState().setQty(P.id, id, n);
    open(`/order/${P.id}`, lang);
    fireEvent.click(await screen.findByRole('button', { name: ui(lang, 'makeOrder') }));
    fireEvent.click(await screen.findByRole('button', { name: ui(lang, 'showStaff') }));
    await waitFor(() => expect(window.location.hash).toBe(`#/staff/${P.id}`));
  }
  const k = (name: string) => screen.getByRole('button', { name });
  const itemBtn = (ko: string) => screen.getByRole('button', { name: new RegExp(`^${ko}`) });
  const events = () => talkStore.getState().talk?.events ?? [];

  it('메뉴가 2개 이상이라 시험할 수 있음', () => {
    expect(C).toBeDefined();
  });

  it('[이 주문 가능해요] 한 번 → 응답 단계: 교대 띠·손님 언어 응답·한국어 원문·직원이 본 주문', async () => {
    await toStaffScreen();
    fireEvent.click(k(STAFF_KO.ok));
    await waitFor(() => expect(window.location.hash).toBe(`#/order/${P.id}`));
    expect(await screen.findByText(say('en', 'replyOk'))).toBeInTheDocument();
    expect(screen.getByTestId('reply-text')).toHaveTextContent(ui('en', 'staffOk'));
    expect(screen.getByTestId('reply-ko')).toHaveTextContent(STAFF_KO.actOk);
    expect(screen.getByTestId('reply-ko')).toHaveAttribute('lang', 'ko');
    expect(screen.getByText(STAFF_KO.handback)).toBeInTheDocument();
    expect(screen.getByTestId('reply-order')).toHaveTextContent(`${en(A.id)}×1`);
    expect(k(ui('en', 'done'))).toHaveClass('primary');
    fireEvent.click(k(ui('en', 'done')));
    expect(await screen.findByText(say('en', 'wentWell'))).toBeInTheDocument();
  });

  it('품절: 메뉴 지정 → 빼기 → 바뀐 주문 카드 → 직원 재확인(바뀐 점 표시) → 가능', async () => {
    await toStaffScreen('en', { [A.id]: 2, [B.id]: 1 });
    fireEvent.click(k(STAFF_KO.sold));
    fireEvent.click(itemBtn(B.ko));
    expect(screen.getByText(fill(STAFF_KO.howSold, { item: B.ko }))).toBeInTheDocument();
    fireEvent.click(k(STAFF_KO.tellSold));
    expect(await screen.findByText(say('en', 'replySold'))).toBeInTheDocument();
    expect(screen.getByTestId('reply-text')).toHaveTextContent(
      ui('en', 'staffSold', { item: en(B.id) }),
    );
    // 품절 메뉴는 취소선, 나머지는 그대로
    const saw = screen.getByTestId('reply-order');
    expect(saw.querySelector('del')).toHaveTextContent(en(B.id));
    expect(screen.getByText(ui('en', 'restKept'))).toBeInTheDocument();
    fireEvent.click(k(ui('en', 'removeItem', { item: en(B.id) })));
    expect(chatStore.getState().cart?.qty).toEqual({ [A.id]: 2 });
    expect(await screen.findByTestId('order-changes')).toHaveTextContent(
      ui('en', 'chgRemove', { item: en(B.id), n: 1 }),
    );
    expect(screen.getByText(say('en', 'orderUpdated'))).toBeInTheDocument();
    const again = k(ui('en', 'showStaffAgain'));
    expect(again).toHaveClass('primary');
    fireEvent.click(again);
    await waitFor(() => expect(window.location.hash).toBe(`#/staff/${P.id}`));
    expect(screen.getByText(STAFF_KO.changed)).toBeInTheDocument();
    expect(screen.getByTestId('staff-changes')).toHaveTextContent(
      fill(STAFF_KO.chgRemove, { item: B.ko, q: quantityPhrase(1, B.counter).ko }),
    );
    fireEvent.click(k(STAFF_KO.ok));
    expect(await screen.findByText(say('en', 'replyOk'))).toBeInTheDocument();
    // 기록: 품절(버전 1) → 손님 빼기 → 가능(버전 2)
    expect(events().map((e) => [e.by, e.act.kind, e.rev])).toEqual([
      ['staff', 'sold', 1],
      ['guest', 'remove', 1],
      ['staff', 'ok', 2],
    ]);
  });

  it('주문 줄이 하나면 품절 메뉴 고르기를 건너뜀', async () => {
    await toStaffScreen();
    fireEvent.click(k(STAFF_KO.sold));
    expect(screen.getByText(fill(STAFF_KO.howSold, { item: A.ko }))).toBeInTheDocument();
  });

  it('품절 + 다른 메뉴 권하기 → [Change to …] → 수량 옮김, 권한 메뉴 줄에 [추가]', async () => {
    await toStaffScreen('en', { [A.id]: 2 });
    fireEvent.click(k(STAFF_KO.sold));
    fireEvent.click(k(STAFF_KO.suggest));
    expect(screen.getByText(STAFF_KO.pickAlt)).toBeInTheDocument();
    fireEvent.click(itemBtn(C.ko));
    expect(await screen.findByText(say('en', 'replySuggest'))).toBeInTheDocument();
    expect(screen.getByTestId('reply-text')).toHaveTextContent(
      ui('en', 'staffSuggest', { alt: en(C.id) }),
    );
    const change = k(ui('en', 'changeTo', { item: en(C.id) }));
    expect(change).toHaveClass('primary');
    fireEvent.click(change);
    expect(chatStore.getState().cart?.qty).toEqual({ [C.id]: 2 });
    fireEvent.click(await screen.findByRole('button', { name: ui('en', 'showStaffAgain') }));
    await waitFor(() => expect(window.location.hash).toBe(`#/staff/${P.id}`));
    const line = screen.getByTestId('staff-lines').querySelector(`[data-item="${C.id}"]`);
    expect(line).toHaveTextContent(STAFF_KO.added);
    expect(screen.getByTestId('staff-lines').querySelector('del')).toHaveTextContent(A.ko);
  });

  it('[Choose something else] → 메뉴: 그 메뉴는 빠지고 "Sold out (staff said)" + [+] 막힘', async () => {
    await toStaffScreen('en', { [A.id]: 1, [B.id]: 1 });
    fireEvent.click(k(STAFF_KO.sold));
    fireEvent.click(itemBtn(A.ko));
    fireEvent.click(k(STAFF_KO.tellSold));
    fireEvent.click(await screen.findByRole('button', { name: ui('en', 'chooseElse') }));
    expect(await screen.findByRole('button', { name: ui('en', 'makeOrder') })).toBeInTheDocument();
    expect(chatStore.getState().cart?.qty).toEqual({ [B.id]: 1 });
    expect(addBtn('en', en(A.id))).toBeDisabled();
    expect(screen.getByText(ui('en', 'soldOutStaff'))).toBeInTheDocument();
    expect(addBtn('en', en(B.id))).not.toBeDisabled();
  });

  it('잠시만요 + 10분 → "about 10 min" → [OK, I’ll wait] → 주문 카드', async () => {
    await toStaffScreen();
    fireEvent.click(k(STAFF_KO.wait));
    fireEvent.click(k(fill(STAFF_KO.waitMin, { min: 10 })));
    expect(await screen.findByText(say('en', 'replyWait'))).toBeInTheDocument();
    expect(screen.getByTestId('reply-text')).toHaveTextContent(
      ui('en', 'staffWaitMin', { min: 10 }),
    );
    fireEvent.click(k(ui('en', 'okWait')));
    expect(await screen.findByTestId('order-ko')).toBeInTheDocument();
    expect(events().at(-1)).toMatchObject({ by: 'guest', act: { kind: 'waitOk' } });
  });

  it('잠시만요 시간 모름 → "Please wait a moment."(직원이 하지 않은 말 없음)', async () => {
    await toStaffScreen();
    fireEvent.click(k(STAFF_KO.wait));
    fireEvent.click(k(STAFF_KO.waitUnknown));
    expect(await screen.findByTestId('reply-text')).toHaveTextContent(ui('en', 'staffWait'));
    expect(screen.queryByText(/right with you/)).toBeNull();
  });

  it('계산대 결제: 0·빈 값은 못 보냄, 12000원 → "₩12,000"', async () => {
    await toStaffScreen();
    fireEvent.click(k(STAFF_KO.pay));
    const input = screen.getByLabelText(STAFF_KO.payAmount);
    const send = k(STAFF_KO.paySend);
    expect(send).toBeDisabled();
    fireEvent.change(input, { target: { value: '0' } });
    expect(send).toBeDisabled();
    fireEvent.change(input, { target: { value: '12,000원' } });
    expect(input).toHaveValue('12000');
    expect(send).not.toBeDisabled();
    fireEvent.click(send);
    expect(await screen.findByTestId('reply-text')).toHaveTextContent(
      ui('en', 'staffPayWon', { won: '12,000' }),
    );
    expect(screen.getByTestId('reply-ko')).toHaveTextContent(
      fill(STAFF_KO.actPayWon, { won: '12,000' }),
    );
  });

  it('계산대 결제 금액 없이 → "Please pay at the counter."', async () => {
    await toStaffScreen();
    fireEvent.click(k(STAFF_KO.pay));
    fireEvent.click(k(STAFF_KO.payNoAmount));
    expect(await screen.findByTestId('reply-text')).toHaveTextContent(ui('en', 'staffPay'));
  });

  it('수량 질문 → [Yes, that’s right] → 주문 카드 "Your answer" → 직원 화면 "손님 답"', async () => {
    await toStaffScreen('en', { [A.id]: 3, [B.id]: 1 });
    fireEvent.click(k(STAFF_KO.more));
    fireEvent.click(k(STAFF_KO.askQty));
    fireEvent.click(itemBtn(A.ko));
    expect(await screen.findByText(say('en', 'replyAsk'))).toBeInTheDocument();
    expect(screen.getByTestId('reply-text')).toHaveTextContent(
      ui('en', 'staffAskQty', { item: en(A.id), n: 3 }),
    );
    fireEvent.click(k(ui('en', 'yesRight')));
    expect(await screen.findByTestId('order-answer')).toHaveTextContent(
      ui('en', 'yourAnswer', { answer: ui('en', 'yesRight') }),
    );
    fireEvent.click(k(ui('en', 'showStaffAgain')));
    await waitFor(() => expect(window.location.hash).toBe(`#/staff/${P.id}`));
    expect(screen.getByTestId('staff-answer')).toHaveTextContent(
      fill(STAFF_KO.ansQty, { item: A.ko, q: quantityPhrase(3, A.counter).ko }),
    );
  });

  it('포장 질문 → [Takeout] → 포장으로 바뀌고 바뀐 점 표시', async () => {
    await toStaffScreen();
    fireEvent.click(k(STAFF_KO.more));
    fireEvent.click(k(STAFF_KO.askTakeout));
    fireEvent.click(await screen.findByRole('button', { name: ui('en', 'takeout') }));
    expect(chatStore.getState().cart?.takeout).toBe(true);
    expect(await screen.findByTestId('order-changes')).toHaveTextContent(ui('en', 'chgToGo'));
    expect(screen.getByTestId('order-answer')).toHaveTextContent(ui('en', 'takeout'));
  });

  it('포장 안 되는 가게: [포장인지 묻기] 없음', async () => {
    chatStore.getState().setQty(eatInOnly.id, eatInOnly.menu![0].id, 1);
    open(`/staff/${eatInOnly.id}`);
    fireEvent.click(await screen.findByRole('button', { name: STAFF_KO.more }));
    expect(screen.queryByRole('button', { name: STAFF_KO.askTakeout })).toBeNull();
  });

  it('[응답 고치기] → 응답이 지워지고 직원 화면으로', async () => {
    await toStaffScreen();
    fireEvent.click(k(STAFF_KO.wait));
    fireEvent.click(k(STAFF_KO.waitUnknown));
    fireEvent.click(await screen.findByRole('button', { name: STAFF_KO.undo }));
    await waitFor(() => expect(window.location.hash).toBe(`#/staff/${P.id}`));
    expect(events()).toEqual([]);
    expect(screen.getByRole('button', { name: STAFF_KO.ok })).toBeInTheDocument();
  });

  it('손님이 행동한 뒤 뒤로 가기로 옛 응답을 보면 [Back to my order]만(교대 띠 없음)', async () => {
    await toStaffScreen('en', { [A.id]: 1, [B.id]: 1 });
    fireEvent.click(k(STAFF_KO.sold));
    fireEvent.click(itemBtn(A.ko));
    fireEvent.click(k(STAFF_KO.tellSold));
    fireEvent.click(
      await screen.findByRole('button', { name: ui('en', 'removeItem', { item: en(A.id) }) }),
    );
    await screen.findByTestId('order-changes');
    act(() => window.history.back());
    expect(
      await screen.findByRole('button', { name: ui('en', 'backToOrder') }),
    ).toBeInTheDocument();
    expect(screen.queryByText(STAFF_KO.handback)).toBeNull();
    expect(
      screen.queryByRole('button', { name: ui('en', 'removeItem', { item: en(A.id) }) }),
    ).toBeNull();
  });

  it('응답 단계에서 뒤로 가기 → 주문 카드(직원 화면 기록은 바뀌어 없음)', async () => {
    await toStaffScreen();
    fireEvent.click(k(STAFF_KO.pay));
    fireEvent.click(k(STAFF_KO.payNoAmount));
    await screen.findByTestId('reply-text');
    act(() => window.history.back());
    expect(await screen.findByTestId('order-ko')).toBeInTheDocument();
    expect(window.location.hash).toBe(`#/order/${P.id}`);
  });

  it('주소로 직원 화면에 바로 와서 응답 → 응답 단계, 뒤로 = 주문 카드', async () => {
    chatStore.getState().chooseLang('en');
    chatStore.getState().setQty(P.id, A.id, 1);
    fakeVoice();
    window.location.hash = `#/staff/${P.id}`;
    render(<App />);
    fireEvent.click(await screen.findByRole('button', { name: STAFF_KO.ok }));
    expect(await screen.findByText(say('en', 'replyOk'))).toBeInTheDocument();
    act(() => window.history.back());
    expect(await screen.findByTestId('order-ko')).toBeInTheDocument();
    expect(window.location.hash).toBe(`#/order/${P.id}`);
  });

  it('응답은 직원 화면이 열릴 때의 주문에 묶임(그 뒤 장바구니가 바뀌어도)', async () => {
    await toStaffScreen('en', { [A.id]: 1 });
    act(() => chatStore.getState().setQty(P.id, A.id, 5)); // 다른 탭에서 바뀐 것처럼
    fireEvent.click(k(STAFF_KO.ok));
    await screen.findByTestId('reply-text');
    expect(talkStore.getState().talk?.revs[0].qty).toEqual({ [A.id]: 1 });
    expect(screen.getByTestId('reply-order')).toHaveTextContent(`${en(A.id)}×1`);
  });

  it('기록에 없는 응답 번호(새로고침으로 대화가 없음) → 주문 카드', async () => {
    chatStore.getState().setQty(P.id, A.id, 1);
    chatStore.getState().chooseLang('en');
    fakeVoice();
    window.location.hash = `#/order/${P.id}`;
    window.history.replaceState({ usr: { step: 'reply', ev: 7 }, key: 'x', idx: 0 }, '');
    render(<App />);
    expect(await screen.findByTestId('order-ko')).toBeInTheDocument();
  });

  it('응답 사이를 기록으로 오가도 앞 응답의 표정이 남지 않음', async () => {
    const face = () => document.querySelector('[data-face]')?.getAttribute('data-face');
    await toStaffScreen('en', { [A.id]: 1, [B.id]: 1 });
    fireEvent.click(k(STAFF_KO.sold));
    fireEvent.click(itemBtn(A.ko));
    fireEvent.click(k(STAFF_KO.tellSold));
    await screen.findByText(say('en', 'replySold'));
    await waitFor(() => expect(face()).toBe('worry'));
    fireEvent.click(k(STAFF_KO.undo));
    await waitFor(() => expect(window.location.hash).toBe(`#/staff/${P.id}`));
    fireEvent.click(k(STAFF_KO.wait));
    fireEvent.click(k(STAFF_KO.waitUnknown));
    await screen.findByText(say('en', 'replyWait'));
    await waitFor(() => expect(face()).toBe('idle'));
  });

  it('대화 기록: 손님 언어로 펼쳐 봄', async () => {
    await toStaffScreen('en', { [A.id]: 1, [B.id]: 1 });
    fireEvent.click(k(STAFF_KO.sold));
    fireEvent.click(itemBtn(A.ko));
    fireEvent.click(k(STAFF_KO.tellSold));
    fireEvent.click(
      await screen.findByRole('button', { name: ui('en', 'removeItem', { item: en(A.id) }) }),
    );
    await screen.findByTestId('order-changes');
    expect(screen.getByText(ui('en', 'history'))).toBeInTheDocument();
    expect(
      screen.getByText(ui('en', 'histStaff', { text: ui('en', 'staffSold', { item: en(A.id) }) })),
    ).toBeInTheDocument();
    expect(
      screen.getByText(ui('en', 'histYou', { text: ui('en', 'actRemove', { item: en(A.id) }) })),
    ).toBeInTheDocument();
  });

  it('한국어 사용자: 핀냥 말·버튼 한국어, 한국어 원문 줄은 없음', async () => {
    await toStaffScreen('ko');
    fireEvent.click(k(STAFF_KO.sold));
    fireEvent.click(k(STAFF_KO.tellSold));
    expect(await screen.findByText(say('ko', 'replySold'))).toBeInTheDocument();
    expect(screen.queryByTestId('reply-ko')).toBeNull();
    expect(screen.getByRole('button', { name: ui('ko', 'chooseElse') })).toBeInTheDocument();
  });

  it('주문을 끝내면(C8) 대화 기록도 지움', async () => {
    await toStaffScreen();
    fireEvent.click(k(STAFF_KO.ok));
    fireEvent.click(await screen.findByRole('button', { name: ui('en', 'done') }));
    fireEvent.click(await screen.findByRole('button', { name: ui('en', 'yes') }));
    await waitFor(() => expect(window.location.hash).toMatch(/^#\/course\/.+\/map$/));
    expect(talkStore.getState().talk).toBeNull();
  });

  it('메뉴 하나만 포장으로 담고 권한 메뉴로 바꿔도 포장 그대로', async () => {
    chatStore.getState().setQty(P.id, A.id, 2);
    chatStore.getState().setTakeout(true);
    await toStaffScreen('en', {});
    fireEvent.click(k(STAFF_KO.sold));
    fireEvent.click(k(STAFF_KO.suggest));
    fireEvent.click(itemBtn(C.ko));
    fireEvent.click(
      await screen.findByRole('button', { name: ui('en', 'changeTo', { item: en(C.id) }) }),
    );
    expect(chatStore.getState().cart).toMatchObject({ qty: { [C.id]: 2 }, takeout: true });
  });

  it('바꾸면 9개를 넘으면 [Change to …]를 숨김(조용히 자르지 않음)', async () => {
    await toStaffScreen('en', { [A.id]: 2, [C.id]: 8 });
    fireEvent.click(k(STAFF_KO.sold));
    fireEvent.click(itemBtn(A.ko));
    fireEvent.click(k(STAFF_KO.suggest));
    fireEvent.click(itemBtn(C.ko));
    await screen.findByText(say('en', 'replySuggest'));
    expect(
      screen.queryByRole('button', { name: ui('en', 'changeTo', { item: en(C.id) }) }),
    ).toBeNull();
    expect(k(ui('en', 'removeItem', { item: en(A.id) }))).toHaveClass('primary');
  });

  it('주문은 그대로이고 답만 있으면 "답을 보여 주세요"(주문이 바뀌었다고 하지 않음)', async () => {
    await toStaffScreen();
    fireEvent.click(k(STAFF_KO.more));
    fireEvent.click(k(STAFF_KO.askQty));
    fireEvent.click(await screen.findByRole('button', { name: ui('en', 'yesRight') }));
    expect(await screen.findByText(say('en', 'answerShow'))).toBeInTheDocument();
    expect(screen.queryByText(say('en', 'orderUpdated'))).toBeNull();
    expect(screen.queryByTestId('order-changes')).toBeNull();
  });

  it('끝낸 대화의 기록 state(다른 대화 식별자)는 새 대화 응답을 가리키지 않음', async () => {
    await toStaffScreen();
    fireEvent.click(k(STAFF_KO.ok));
    await screen.findByTestId('reply-text');
    const oldTid = talkStore.getState().talk!.tid;
    act(() => {
      talkStore.getState().clear();
      talkStore.getState().staff(P.id, snapshotOf({ [A.id]: 1 }, false), { kind: 'wait' });
    });
    expect(talkStore.getState().talk!.tid).not.toBe(oldTid);
    expect(await screen.findByTestId('order-ko')).toBeInTheDocument();
    expect(screen.queryByTestId('reply-text')).toBeNull();
  });

  it('다른 가게 장바구니가 생기면 대화 기록을 지움', async () => {
    await toStaffScreen();
    fireEvent.click(k(STAFF_KO.ok));
    await screen.findByTestId('reply-text');
    expect(talkStore.getState().talk).not.toBeNull();
    act(() => chatStore.getState().setQty(eatInOnly.id, eatInOnly.menu![0].id, 1));
    expect(talkStore.getState().talk).toBeNull();
  });

  it('하나뿐인 메뉴가 품절 → 빼면 빈 장바구니 → 메뉴에서 다시 고르면 대화는 이어짐', async () => {
    await toStaffScreen();
    fireEvent.click(k(STAFF_KO.sold));
    fireEvent.click(k(STAFF_KO.tellSold));
    fireEvent.click(
      await screen.findByRole('button', { name: ui('en', 'removeItem', { item: en(A.id) }) }),
    );
    expect(chatStore.getState().cart).toBeNull();
    expect(await screen.findByText(say('en', 'orderAsk'))).toBeInTheDocument();
    expect(addBtn('en', en(A.id))).toBeDisabled();
    fireEvent.click(addBtn('en', en(B.id)));
    fireEvent.click(await screen.findByRole('button', { name: ui('en', 'makeOrder') }));
    expect(await screen.findByTestId('order-changes')).toHaveTextContent(
      ui('en', 'chgAdd', { item: en(B.id), n: 1 }),
    );
    expect(talkStore.getState().talk?.events).toHaveLength(2);
  });

  it('응답 기록 + 빈 장바구니 → 메뉴', async () => {
    await toStaffScreen();
    fireEvent.click(k(STAFF_KO.ok));
    await screen.findByTestId('reply-text');
    act(() => chatStore.getState().clearCart());
    expect(await screen.findByText(say('en', 'orderAsk'))).toBeInTheDocument();
  });
});

describe('C7b 장소 이야기 · C8 다음 행선지', () => {
  it('C7b: 장소 원고를 읽고 끝나면 C8 → 남은 곳이 있으면 C4', async () => {
    const story = places.find((p) => !p.orderable)!;
    const v = open(`/place/${story.id}`);
    await screen.findByRole('button', { name: ui('en', 'skipAll') });
    fireEvent.click(screen.getByRole('button', { name: ui('en', 'skipAll') }));
    await waitFor(() => expect(window.location.hash).toMatch(/^#\/course\/.+\/map$/));
    expect(v.calls.length).toBeGreaterThan(0);
  });

  it('C8: 코스 4곳을 다 다녀왔으면 "You finished the course!" + 다른 코스', async () => {
    const p = places[0];
    chatStore.getState().chooseLang('en');
    const stops = (await import('../../shared/data')).bundleOfPlace(p.id)!.course.stops;
    stops.forEach((id) => chatStore.getState().markVisited(id));
    open(`/next/${p.id}`);
    expect(await screen.findByText(say('en', 'finished'))).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: ui('en', 'tryOtherCourse') }));
    await waitFor(() => expect(window.location.hash).toMatch(/^#\/course\/.+\/intro$/));
    expect(window.location.hash).not.toContain(
      (await import('../../shared/data')).bundleOfPlace(p.id)!.course.id,
    );
  });

  it('C8 [Back to start] → C0', async () => {
    const p = places[0];
    chatStore.getState().chooseLang('en');
    const { bundleOfPlace } = await import('../../shared/data');
    bundleOfPlace(p.id)!.course.stops.forEach((id) => chatStore.getState().markVisited(id));
    open(`/next/${p.id}`);
    fireEvent.click(await screen.findByRole('button', { name: ui('en', 'backToStart') }));
    await waitFor(() => expect(window.location.hash).toBe('#/'));
  });
});

// act 경고 없이 끝나게
afterEach(async () => {
  await act(async () => {});
});
