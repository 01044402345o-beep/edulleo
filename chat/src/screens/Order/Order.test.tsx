import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import App from '../../App';
import { resetNoVoiceNotice } from '../../flow/useTalk';
import { resetVoiceFlow, setVoice } from '../../flow/voice';
import { joinSentences, line, ui } from '../../script';
import type { ChatLang } from '../../shared/lang';
import { getPlace, places } from '../../shared/data';
import { buildOrderSentence, toOrderLines } from '../../shared/order';
import { chatStore } from '../../store/chatStore';
import { fakeVoice } from '../../test/fakeVoice';
import { STAFF_REPLIES_KO, STAFF_REPLY_ORDER, STAFF_REPLY_PROMPT_KO } from '../../script/ko';
import { STAFF_NOTE_KO } from '../Staff/Staff';

const withTakeout = places.find((p) => p.orderable && p.takeout && p.menu?.length)!;
const eatInOnly = places.find((p) => p.orderable && !p.takeout && p.menu?.length)!;
const say = (lang: ChatLang, key: Parameters<typeof line>[1]) =>
  joinSentences(lang, line(lang, key));

beforeEach(() => {
  resetVoiceFlow();
  resetNoVoiceNotice();
  chatStore.getState().startOver();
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

describe('직원 화면', () => {
  function toStaff() {
    const p = withTakeout;
    chatStore.getState().setQty(p.id, p.menu![0].id, 1);
    open(`/order/${p.id}`);
  }

  it('키보드: 열면 [Close]에 초점, Enter로 닫으면 주문 카드의 [Show the staff]로 초점', async () => {
    toStaff();
    fireEvent.click(await screen.findByRole('button', { name: ui('en', 'makeOrder') }));
    const show = await screen.findByRole('button', { name: ui('en', 'showStaff') });
    show.focus();
    fireEvent.click(show);
    await waitFor(() => expect(window.location.hash).toBe(`#/staff/${withTakeout.id}`));
    const close = screen.getByRole('button', { name: ui('en', 'close') });
    expect(close).toHaveFocus();
    expect(screen.getByText(STAFF_NOTE_KO)).toHaveAttribute('lang', 'ko');
    expect(screen.getByTestId('staff-ko')).toHaveAttribute('lang', 'ko');
    // 문장 영역은 키보드로 스크롤할 수 있게 초점을 받음
    expect(screen.getByTestId('staff-ko').parentElement).toHaveAttribute('tabindex', '0');
    fireEvent.click(close);
    await waitFor(() => expect(window.location.hash).toBe(`#/order/${withTakeout.id}`));
    await waitFor(() =>
      expect(screen.getByRole('button', { name: ui('en', 'showStaff') })).toHaveFocus(),
    );
  });

  it('주소로 바로 열고 닫으면 주문 카드로(뒤로 갈 기록 없음)', async () => {
    chatStore.getState().chooseLang('en');
    chatStore.getState().setQty(withTakeout.id, withTakeout.menu![0].id, 1);
    fakeVoice();
    window.location.hash = `#/staff/${withTakeout.id}`;
    render(<App />);
    fireEvent.click(await screen.findByRole('button', { name: ui('en', 'close') }));
    expect(await screen.findByTestId('order-ko')).toBeInTheDocument();
    await waitFor(() =>
      expect(screen.getByRole('button', { name: ui('en', 'showStaff') })).toHaveFocus(),
    );
  });

  it('주문이 비었으면 주문 화면으로', async () => {
    open(`/staff/${withTakeout.id}`);
    await waitFor(() => expect(window.location.hash).toBe(`#/order/${withTakeout.id}`));
  });
});

describe('직원 응답 (PRD v0.8 C7)', () => {
  /** 주문 카드 → 직원 화면까지 */
  async function toStaffScreen(lang: ChatLang = 'en') {
    chatStore.getState().setQty(withTakeout.id, withTakeout.menu![0].id, 1);
    open(`/order/${withTakeout.id}`, lang);
    fireEvent.click(await screen.findByRole('button', { name: ui(lang, 'makeOrder') }));
    fireEvent.click(await screen.findByRole('button', { name: ui(lang, 'showStaff') }));
    await waitFor(() => expect(window.location.hash).toBe(`#/staff/${withTakeout.id}`));
  }
  const replyBtn = (ko: string) => screen.getByRole('button', { name: ko });

  it('직원 화면: "직원분 응답" + 한국어 버튼 4개(순서대로, lang="ko") + [Close]', async () => {
    await toStaffScreen();
    const group = screen.getByRole('group', { name: STAFF_REPLY_PROMPT_KO });
    expect(group).toHaveAttribute('lang', 'ko');
    expect(
      within(group)
        .getAllByRole('button')
        .map((b) => b.textContent),
    ).toEqual(STAFF_REPLY_ORDER.map((r) => STAFF_REPLIES_KO[r]));
    expect(screen.getByRole('button', { name: ui('en', 'close') })).toHaveFocus();
  });

  const CASES = [
    { reply: 'yes', say: 'replyYes', primary: 'done', other: 'showStaff' },
    { reply: 'sold', say: 'replySold', primary: 'changeOrder', other: 'showStaff' },
    { reply: 'wait', say: 'replyWait', primary: 'showStaff', other: 'done' },
    { reply: 'pay', say: 'replyPay', primary: 'done', other: 'showStaff' },
  ] as const;

  it.each(CASES)('$reply → 주문 화면 응답 단계: 핀냥 말·응답 카드·버튼', async (c) => {
    await toStaffScreen();
    fireEvent.click(replyBtn(STAFF_REPLIES_KO[c.reply]));
    await waitFor(() => expect(window.location.hash).toBe(`#/order/${withTakeout.id}`));
    expect(await screen.findByText(say('en', c.say))).toBeInTheDocument();
    expect(screen.getByTestId('reply-ko')).toHaveTextContent(STAFF_REPLIES_KO[c.reply]);
    expect(screen.getByTestId('reply-ko')).toHaveAttribute('lang', 'ko');
    expect(screen.getByText(ui('en', 'staffReply'))).toBeInTheDocument();
    const primary = screen.getByRole('button', { name: ui('en', c.primary) });
    expect(primary).toHaveClass('primary');
    expect(screen.getByRole('button', { name: ui('en', c.other) })).not.toHaveClass('primary');
  });

  it('네 → [Done ✓] → "Did it go well?"', async () => {
    await toStaffScreen();
    fireEvent.click(replyBtn(STAFF_REPLIES_KO.yes));
    fireEvent.click(await screen.findByRole('button', { name: ui('en', 'done') }));
    expect(await screen.findByText(say('en', 'wentWell'))).toBeInTheDocument();
  });

  it('품절 → [Change my order] → 메뉴(담은 것 그대로)', async () => {
    await toStaffScreen();
    fireEvent.click(replyBtn(STAFF_REPLIES_KO.sold));
    fireEvent.click(await screen.findByRole('button', { name: ui('en', 'changeOrder') }));
    expect(await screen.findByRole('button', { name: ui('en', 'makeOrder') })).toBeInTheDocument();
    expect(chatStore.getState().cart?.qty[withTakeout.menu![0].id]).toBe(1);
  });

  it('응답 단계에서 다시 보여 주고 [Close] → 응답 단계 + [Show the staff]에 초점', async () => {
    await toStaffScreen();
    fireEvent.click(replyBtn(STAFF_REPLIES_KO.wait));
    const show = await screen.findByRole('button', { name: ui('en', 'showStaff') });
    fireEvent.click(show);
    await waitFor(() => expect(window.location.hash).toBe(`#/staff/${withTakeout.id}`));
    fireEvent.click(screen.getByRole('button', { name: ui('en', 'close') }));
    expect(await screen.findByTestId('reply-ko')).toHaveTextContent(STAFF_REPLIES_KO.wait);
    await waitFor(() =>
      expect(screen.getByRole('button', { name: ui('en', 'showStaff') })).toHaveFocus(),
    );
  });

  it('응답 단계에서 뒤로 가기 → 주문 카드(직원 화면 기록은 바뀌어 없음)', async () => {
    await toStaffScreen();
    fireEvent.click(replyBtn(STAFF_REPLIES_KO.pay));
    await screen.findByTestId('reply-ko');
    act(() => window.history.back());
    expect(await screen.findByTestId('order-ko')).toBeInTheDocument();
    expect(window.location.hash).toBe(`#/order/${withTakeout.id}`);
  });

  it('주소로 직원 화면에 바로 와서 응답 → 응답 단계', async () => {
    chatStore.getState().chooseLang('en');
    chatStore.getState().setQty(withTakeout.id, withTakeout.menu![0].id, 1);
    fakeVoice();
    window.location.hash = `#/staff/${withTakeout.id}`;
    render(<App />);
    fireEvent.click(await screen.findByRole('button', { name: STAFF_REPLIES_KO.yes }));
    expect(await screen.findByText(say('en', 'replyYes'))).toBeInTheDocument();
    // 뒤로 가기 = 주문 카드(직원 기록이 카드로 바뀜)
    act(() => window.history.back());
    expect(await screen.findByTestId('order-ko')).toBeInTheDocument();
    expect(window.location.hash).toBe(`#/order/${withTakeout.id}`);
  });

  it('응답 사이를 기록으로 오가도 앞 응답의 표정이 남지 않음', async () => {
    const face = () => document.querySelector('[data-face]')?.getAttribute('data-face');
    await toStaffScreen();
    fireEvent.click(replyBtn(STAFF_REPLIES_KO.sold));
    await screen.findByText(say('en', 'replySold'));
    await waitFor(() => expect(face()).toBe('worry'));
    fireEvent.click(screen.getByRole('button', { name: ui('en', 'showStaff') }));
    await waitFor(() => expect(window.location.hash).toBe(`#/staff/${withTakeout.id}`));
    fireEvent.click(replyBtn(STAFF_REPLIES_KO.wait));
    await screen.findByText(say('en', 'replyWait'));
    await waitFor(() => expect(face()).toBe('idle'));
    act(() => window.history.back());
    await screen.findByText(say('en', 'replySold'));
    await waitFor(() => expect(face()).toBe('worry'));
    act(() => window.history.forward());
    await screen.findByText(say('en', 'replyWait'));
    await waitFor(() => expect(face()).toBe('idle'));
  });

  it('한국어 사용자: 핀냥 말·버튼이 한국어', async () => {
    await toStaffScreen('ko');
    fireEvent.click(replyBtn(STAFF_REPLIES_KO.sold));
    expect(await screen.findByText(say('ko', 'replySold'))).toBeInTheDocument();
    expect(screen.getByRole('button', { name: ui('ko', 'changeOrder') })).toBeInTheDocument();
  });

  it('응답 기록 + 빈 장바구니 → 메뉴', async () => {
    await toStaffScreen();
    fireEvent.click(replyBtn(STAFF_REPLIES_KO.yes));
    await screen.findByTestId('reply-ko');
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
