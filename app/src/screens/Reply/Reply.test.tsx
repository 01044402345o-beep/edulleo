import { StrictMode } from 'react';
import { fireEvent, render, screen } from '@testing-library/react';
import { MemoryRouter, Route, Routes, useLocation } from 'react-router-dom';
import { DICTS } from '../../i18n';
import { STAFF_KO, STAFF_REPLY_KEYS, type StaffReply } from '../../i18n/staffKo';
import { PATHS } from '../../router/routes';
import { useAppStore } from '../../store/useAppStore';
import type { Lang } from '../../types';
import { AppRoutes } from '../../router/AppRoutes';
import ReplyScreen from '.';
import { REPLY_ORDER, parseReplyInput, replyInput } from './replyState';

function Probe() {
  const loc = useLocation();
  return (
    <div data-testid="probe">
      {loc.pathname}
      {loc.search}|{JSON.stringify(loc.state ?? null)}
    </div>
  );
}

function renderReply(state: unknown, lang: Lang = 'en', currentPlaceId: string | null = 'ssd') {
  useAppStore.setState({
    lang,
    currentPlaceId,
    cart: currentPlaceId ? { [currentPlaceId]: { tw: 1 } } : {},
  });
  return render(
    <MemoryRouter initialEntries={[{ pathname: PATHS.reply, state }]}>
      <Routes>
        <Route path={PATHS.reply} element={<ReplyScreen />} />
        <Route path="*" element={<Probe />} />
      </Routes>
    </MemoryRouter>,
  );
}

const dictValue = (lang: Lang, key: string) =>
  key.split('.').reduce<unknown>((n, k) => (n as Record<string, unknown>)[k], DICTS[lang]);

afterEach(() => {
  useAppStore.setState({ lang: null, cart: {}, currentPlaceId: null });
  localStorage.clear();
});

describe('S09 응답 4종 → 손님 언어로 크게', () => {
  for (const lang of ['en', 'ja', 'zh'] as const) {
    it.each(REPLY_ORDER)(`${lang}: %s`, (reply) => {
      renderReply(replyInput(reply, { src: 'order' }), lang);
      expect(screen.getByTestId('screen-reply')).toHaveClass(`reply--${reply}`);
      expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent(
        dictValue(lang, STAFF_REPLY_KEYS[reply].title) as string,
      );
      expect(
        screen.getByText(dictValue(lang, STAFF_REPLY_KEYS[reply].body) as string),
      ).toBeInTheDocument();
      // 한국어 응답은 언어와 무관하게 고정
      const ko = screen.getByTestId('reply-ko');
      expect(ko).toHaveTextContent(`${STAFF_KO.replyResultPrefix} · ${STAFF_KO.replies[reply]}`);
      expect(ko).toHaveAttribute('lang', 'ko');
    });
  }
});

describe('S09 품절 → 주문 수정', () => {
  it('품절이면 "주문 수정" → 현재 주문 장소의 메뉴 탭', () => {
    renderReply(replyInput('sold', { src: 'order' }));
    fireEvent.click(screen.getByRole('button', { name: 'Change my order' }));
    expect(screen.getByTestId('probe')).toHaveTextContent(
      `/place/ssd|${JSON.stringify({ tab: 'menu' })}`,
    );
  });

  it.each<StaffReply>(['yes', 'wait', 'pay'])('%s에는 주문 수정 없음', (reply) => {
    renderReply(replyInput(reply, { src: 'order' }));
    expect(screen.queryByRole('button', { name: 'Change my order' })).toBeNull();
  });

  it('일반 문장(주문 가능한 장소의 문장) 품절 → 그 장소 메뉴 탭', () => {
    renderReply(replyInput('sold', { src: 'phrase', phraseId: 'gwc-3' }), 'en', null);
    fireEvent.click(screen.getByRole('button', { name: 'Change my order' }));
    expect(screen.getByTestId('probe')).toHaveTextContent('/place/gwc|');
  });

  it('메뉴가 없는 장소의 문장이거나 현재 주문 장소가 없으면 주문 수정 숨김', () => {
    renderReply(replyInput('sold', { src: 'phrase', phraseId: 'eun-2' }));
    expect(screen.queryByRole('button', { name: 'Change my order' })).toBeNull();
  });

  it('현재 주문 장소가 없으면(order) 주문 수정 숨김', () => {
    renderReply(replyInput('sold', { src: 'order' }), 'en', null);
    expect(screen.queryByRole('button', { name: 'Change my order' })).toBeNull();
  });
});

describe('S09 이동', () => {
  it('"직원에게 다시 보여주기" → 같은 입력으로 직원 화면', () => {
    renderReply(replyInput('wait', { src: 'phrase', phraseId: 'ssd-3' }));
    fireEvent.click(screen.getByRole('button', { name: 'Show to staff again' }));
    expect(screen.getByTestId('probe')).toHaveTextContent(
      `${PATHS.staff}|${JSON.stringify({ src: 'phrase', phraseId: 'ssd-3' })}`,
    );
  });

  it('완료 → 그 장소의 코스 (원도심 가게 → 기본 코스)', () => {
    renderReply(replyInput('yes', { src: 'order' }));
    fireEvent.click(screen.getByRole('button', { name: 'Done' }));
    expect(screen.getByTestId('probe')).toHaveTextContent(`${PATHS.course}|`);
  });

  it('완료 → 시장 가게에서 주문했으면 시장 코스로', () => {
    renderReply(replyInput('pay', { src: 'order' }), 'en', 'sy');
    fireEvent.click(screen.getByRole('button', { name: 'Done' }));
    expect(screen.getByTestId('probe')).toHaveTextContent(`${PATHS.course}?c=jungang-market|`);
  });

  it('완료 → 시장 가게의 문장이면 시장 코스로 (현재 주문 장소와 무관)', () => {
    const phraseId = 'sy-1';
    renderReply(replyInput('yes', { src: 'phrase', phraseId }), 'en', 'ssd');
    fireEvent.click(screen.getByRole('button', { name: 'Done' }));
    expect(screen.getByTestId('probe')).toHaveTextContent(`${PATHS.course}?c=jungang-market|`);
  });

  it('완료 → 장소를 모르면 기본 코스', () => {
    renderReply(replyInput('yes', { src: 'order' }), 'en', null);
    fireEvent.click(screen.getByRole('button', { name: 'Done' }));
    expect(screen.getByTestId('probe')).toHaveTextContent(`${PATHS.course}|`);
  });

  it('응답 state가 없거나 틀리면 직원 화면으로', () => {
    renderReply(undefined);
    expect(screen.getByTestId('probe')).toHaveTextContent(PATHS.staff);
  });
});

describe('S09 T6.5 다음 행동·주 버튼', () => {
  const actionButtons = () => [...screen.getByTestId('reply-actions').querySelectorAll('button')];

  it.each([
    ['yes', 'Done', 'Wait for your order, then head to the next stop.'],
    ['sold', 'Change my order', 'Pick something else, then show the staff again.'],
    ['wait', 'Show to staff again', 'When the staff is ready, show your order again.'],
    ['pay', 'Done', 'Pay at the counter, then tap Done.'],
  ] as const)('%s → 주 버튼 "%s"(파랑) + 다음 행동 한 줄', (reply, primary, next) => {
    renderReply(replyInput(reply, { src: 'order' }));
    const [first, ...rest] = actionButtons();
    expect(first).toHaveTextContent(primary);
    expect(first).toHaveClass('ui-btn--ink');
    expect(screen.getByTestId('reply-next')).toHaveTextContent(next);
    // 나머지 버튼은 보조(흰 바탕 + 테두리)
    expect(rest.length).toBeGreaterThan(0);
    for (const b of rest) expect(b).toHaveClass('ui-btn--ghost');
  });

  it('품절인데 주문 수정 대상이 없으면 "다시 보여주기"가 주 버튼', () => {
    renderReply(replyInput('sold', { src: 'order' }), 'en', null);
    expect(actionButtons()[0]).toHaveTextContent('Show to staff again');
  });

  it.each(['en', 'ja', 'zh'] as const)('%s: 응답 화면 어디에도 이모지 없음', (lang) => {
    for (const reply of REPLY_ORDER) {
      const { unmount } = renderReply(replyInput(reply, { src: 'order' }), lang);
      expect(screen.getByTestId('screen-reply').textContent).not.toMatch(
        /\p{Extended_Pictographic}/u,
      );
      unmount();
    }
  });
});

describe('parseReplyInput', () => {
  it('정상 값', () => {
    expect(parseReplyInput({ reply: 'sold', input: { src: 'phrase', phraseId: 'ssd-1' } })).toEqual(
      { reply: 'sold', input: { src: 'phrase', phraseId: 'ssd-1' } },
    );
  });
  it('응답 종류가 틀리면 null', () => {
    expect(parseReplyInput(null)).toBeNull();
    expect(parseReplyInput('sold')).toBeNull();
    expect(parseReplyInput({ reply: 'maybe', input: { src: 'order' } })).toBeNull();
  });
  it('함께 온 입력이 틀리면 order로 대신', () => {
    expect(parseReplyInput({ reply: 'yes', input: { src: 'phrase', phraseId: 'BAD ID' } })).toEqual(
      { reply: 'yes', input: { src: 'order' } },
    );
    expect(parseReplyInput({ reply: 'pay' })).toEqual({ reply: 'pay', input: { src: 'order' } });
  });
});

describe('S09 핀냥 표정 (T6.22: 응답마다, 아이콘·문구 유지)', () => {
  it.each([
    ['yes', 'love', 'yay', 'none'],
    ['sold', 'wide', 'o', 'sweat'],
    ['wait', 'open', 'flat', 'dots'],
    ['pay', 'happy', 'closed', 'none'],
  ] as const)('%s → 눈 %s · 입 %s · 장식 %s', (reply, eyes, mouth, extra) => {
    renderReply(replyInput(reply, { src: 'order' }));
    const face = screen.getByTestId('reply-pinyang');
    expect(face).toHaveAttribute('data-eyes', eyes);
    expect(face).toHaveAttribute('data-mouth', mouth);
    expect(face).toHaveAttribute('data-extra', extra);
    expect(face).toHaveAttribute('aria-hidden', 'true');
    // 기존 아이콘 원·제목·다음 행동은 그대로
    expect(document.querySelector('.reply__hero .reply__ic')).not.toBeNull();
    expect(screen.getByTestId('reply-title')).toBeInTheDocument();
    expect(screen.getByTestId('reply-next')).toBeInTheDocument();
  });
});

describe('S09 새 스탬프 안내 (T6.24a, R2 M-1)', () => {
  afterEach(() => useAppStore.setState({ stamps: {}, stampNote: null }));
  const STATE = { reply: 'yes', input: { src: 'order' } };

  it('직원 화면이 남긴 안내를 한 번 보여 주고 비움: "Stamp collected · n / N" 상태 표시', () => {
    useAppStore.setState({ stamps: { ssd: 1, eun: 2 }, stampNote: 'ssd' });
    const { unmount } = render(
      <StrictMode>
        <MemoryRouter initialEntries={[{ pathname: PATHS.reply, state: STATE }]}>
          <Routes>
            <Route path={PATHS.reply} element={<ReplyScreen />} />
          </Routes>
        </MemoryRouter>
      </StrictMode>,
    );
    const note = screen.getByTestId('reply-stamp');
    expect(note).toHaveTextContent('Stamp collected · 2 / 4');
    expect(note).toHaveAttribute('role', 'status');
    expect(useAppStore.getState().stampNote).toBeNull();
    unmount();
    // 같은 응답으로 다시 열기(새로고침·뒤로/앞으로) → 안내 없음
    renderReply(STATE);
    expect(screen.getByTestId('screen-reply')).toBeInTheDocument();
    expect(screen.queryByTestId('reply-stamp')).toBeNull();
  });

  it('저장소에 없으면(초기화 뒤) 숨김', () => {
    useAppStore.setState({ stamps: {}, stampNote: 'ssd' });
    renderReply(STATE);
    expect(screen.queryByTestId('reply-stamp')).toBeNull();
  });

  it('정류장이 아니면 숨김', () => {
    useAppStore.setState({ stamps: { djs: 1 } as Record<string, number>, stampNote: 'djs' });
    renderReply({ reply: 'pay', input: { src: 'order' } });
    expect(screen.queryByTestId('reply-stamp')).toBeNull();
  });

  it('응답 화면 진입당 screen_view 1회 (안내가 있어도 이동을 만들지 않음)', async () => {
    useAppStore.setState({ lang: 'en', stamps: { ssd: 1 }, stampNote: 'ssd', events: [] });
    render(
      <StrictMode>
        <MemoryRouter initialEntries={[{ pathname: PATHS.reply, state: STATE }]}>
          <AppRoutes />
        </MemoryRouter>
      </StrictMode>,
    );
    expect(await screen.findByTestId('reply-stamp')).toBeInTheDocument();
    const views = useAppStore
      .getState()
      .events.filter((e) => e.type === 'screen_view' && e.screen === 'reply');
    expect(views).toHaveLength(1);
  });
});
