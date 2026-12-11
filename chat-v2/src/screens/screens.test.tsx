import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import App from '../App';
import { resetNoVoiceNotice } from '../flow/useTalk';
import { resetVoiceFlow, setVoice } from '../flow/voice';
import { joinSentences, line, ui } from '../script';
import { chatStore } from '../store/chatStore';
import { courseText } from '../subway/courses';
import { getShop, STATIONS } from '../subway/data';
import { fakeVoice } from '../test/fakeVoice';

const bubble = () => document.querySelector('.bubble-text') as HTMLElement;
const say = (lang: Parameters<typeof line>[0], key: Parameters<typeof line>[1], vars?: object) =>
  joinSentences(lang, line(lang, key, vars as never));

beforeEach(() => {
  resetVoiceFlow();
  resetNoVoiceNotice();
  chatStore.getState().startOver();
  window.location.hash = '';
});
afterEach(() => {
  setVoice(null);
  vi.useRealTimers();
});

/** 언어를 고른 상태로 주소 열기(자막만 — 소리 끔) */
function open(path: string, lang: 'en' | 'ko' | 'ja' | 'zh' = 'en') {
  fakeVoice();
  chatStore.getState().chooseLang(lang);
  chatStore.getState().setSoundOn(false);
  window.location.hash = '#' + path;
  return render(<App />);
}

describe('V0 언어 고르기', () => {
  it('2×2 버튼·네 언어 말풍선(각 lang), 들어올 때 음성 없음', async () => {
    const v = fakeVoice();
    render(<App />);
    const ko = await screen.findByRole('button', { name: '한국어' });
    expect(ko).toHaveAttribute('lang', 'ko');
    expect(screen.getByRole('button', { name: '中文' })).toHaveAttribute('lang', 'zh-Hans');
    const lines = bubble().querySelectorAll('.bubble-line');
    expect([...lines].map((l) => l.getAttribute('lang'))).toEqual(['ko', 'en', 'ja', 'zh-Hans']);
    expect(lines[1]).toHaveTextContent('Choose a language');
    expect(v.speech.speak).not.toHaveBeenCalled();
    // C0에는 ⋯ 대신 작은 소리 끄기
    expect(screen.queryByRole('button', { name: ui('en', 'more') })).toBeNull();
  });

  it('고른 적이 있으면 그 버튼에 "지난번"(그 언어로)', async () => {
    fakeVoice();
    chatStore.getState().chooseLang('ja');
    render(<App />);
    const ja = await screen.findByRole('button', { name: /日本語/ });
    expect(within(ja).getByText(ui('ja', 'lastTime'))).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'English' })).not.toHaveTextContent(
      ui('en', 'lastTime'),
    );
  });

  it('누른 그 순간 노선도 첫 말 시작 → V1이 이어받음(두 번 말하지 않음)', async () => {
    const v = fakeVoice();
    render(<App />);
    fireEvent.click(await screen.findByRole('button', { name: 'English' }));
    // 클릭 처리 안에서 이미 speak (iOS 사용자 동작)
    expect(v.speech.speak).toHaveBeenCalledTimes(1);
    expect(v.last().lines).toEqual(line('en', 'lineHello'));
    expect(chatStore.getState().lang).toBe('en');
    await waitFor(() => expect(window.location.hash).toBe('#/line'));
    expect(bubble()).toHaveTextContent(say('en', 'lineHello'));
    expect(v.speech.speak).toHaveBeenCalledTimes(1);
  });

  it('소리를 꺼 두었으면 누를 때 말하지 않고, V1은 자막만', async () => {
    const v = fakeVoice();
    chatStore.getState().setSoundOn(false);
    render(<App />);
    fireEvent.click(await screen.findByRole('button', { name: '한국어' }));
    await waitFor(() => expect(window.location.hash).toBe('#/line'));
    expect(v.speech.speak).not.toHaveBeenCalled();
    expect(bubble()).toHaveTextContent(say('ko', 'lineHello'));
  });
});

describe('V1 노선도', () => {
  it('22역 세로 목록, 첫 말, 역 사이 시간, 코스 없는 역은 aria-disabled', async () => {
    open('/line');
    expect(await screen.findByText(say('en', 'lineHello'))).toBeInTheDocument();
    const nav = screen.getByRole('navigation', { name: ui('en', 'lineTitle') });
    const rows = within(nav).getAllByRole('listitem');
    expect(rows).toHaveLength(22);
    expect(rows.map((r) => r.getAttribute('data-sid'))).toEqual(STATIONS.map((s) => s.id));
    // 판암→신흥 2분(120초)
    expect(rows[0]).toHaveTextContent(ui('en', 'subwayMin', { min: 2 }));
    expect(rows[21].querySelector('.line1-gap')).toBeNull(); // 끝 역 아래에는 시간 없음
    const sinheung = within(rows[1]).getByRole('button');
    expect(sinheung).toHaveAttribute('aria-disabled', 'true');
    expect(sinheung).toHaveTextContent(ui('en', 'noCourseBadge'));
    // 주황(버스·셔틀 코스)과 초록
    expect(within(rows[0]).getByRole('button')).toHaveClass('line1-st--ride');
    expect(within(rows[4]).getByRole('button')).toHaveClass('line1-st--walk');
    expect(rows[4]).toHaveTextContent(courseText('en', 'jungangno')!.theme);
  });

  it('코스 없는 역 → 이동 없이 핀냥 안내, 코스 있는 역 → 역 저장 + V2', async () => {
    open('/line');
    const nav = await screen.findByRole('navigation', { name: ui('en', 'lineTitle') });
    fireEvent.click(within(nav).getByRole('button', { name: /Sinheung/ }));
    expect(await screen.findByText(say('en', 'noCourse'))).toBeInTheDocument();
    expect(window.location.hash).toBe('#/line');
    fireEvent.click(within(nav).getByRole('button', { name: /Jungang-ro/ }));
    await waitFor(() => expect(window.location.hash).toBe('#/station/jungangno'));
    expect(chatStore.getState().stationId).toBe('jungangno');
  });

  it('언어를 고르기 전에는 V0으로', async () => {
    fakeVoice();
    window.location.hash = '#/line';
    render(<App />);
    expect(await screen.findByRole('button', { name: '한국어' })).toBeInTheDocument();
  });
});

describe('V2 코스 설명', () => {
  it('코스 카드(제목·출발역·걷는 시간)와 첫 말풍선 = 코스 소개, [Skip all] → V3', async () => {
    open('/station/jungangno');
    const t = courseText('en', 'jungangno')!;
    expect(await screen.findByText(t.title)).toBeInTheDocument();
    expect(
      screen.getByText(new RegExp(ui('en', 'stationStart', { station: 'Jungang-ro' }))),
    ).toBeInTheDocument();
    expect(bubble()).toHaveTextContent(t.intro.split('. ')[0]);
    // 정류장 순서 그림: 출발역 + 4곳
    expect(document.querySelectorAll('.route-node')).toHaveLength(5);
    fireEvent.click(screen.getByRole('button', { name: ui('en', 'skipAll') }));
    expect(await screen.findByText(say('en', 'showWholeCourse'))).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: ui('en', 'next') }));
    await waitFor(() => expect(window.location.hash).toBe('#/station/jungangno/map'));
  });

  it('버스·셔틀 코스는 주황 칩', async () => {
    open('/station/cemetery');
    expect(await screen.findByText(ui('en', 'transitBadge'))).toBeInTheDocument();
  });

  it('코스 없는 역 주소는 노선도로', async () => {
    open('/station/sinheung');
    await waitFor(() => expect(window.location.hash).toBe('#/line'));
  });
});

describe('V3 목적지 고르기', () => {
  it('출발역을 뺀 정류장 버튼(번호·걷는 분), 다녀온 곳 ✓, 누르면 V4', async () => {
    chatStore.getState().markVisited('stop/jungangno/jungangno-2');
    open('/station/jungangno/map');
    expect(await screen.findByText(say('en', 'pickNext'))).toBeInTheDocument();
    const btns = document.querySelectorAll('.stop-btn');
    expect(btns).toHaveLength(4);
    expect(btns[0]).toHaveTextContent('Euneungjeongi');
    expect(btns[0]).toHaveTextContent(ui('en', 'walkMin', { min: 5 })); // 329m ÷ 67m/분
    expect(btns[1]).toHaveTextContent(ui('en', 'visited'));
    fireEvent.click(btns[0]);
    await waitFor(() => expect(window.location.hash).toBe('#/go/jungangno/jungangno-1'));
  });

  it('버스 구간으로 가는 정류장은 "Bus · shuttle"', async () => {
    open('/station/cemetery/map');
    await screen.findByText(say('en', 'pickDest'));
    const btns = [...document.querySelectorAll('.stop-btn')];
    expect(btns.some((b) => b.textContent?.includes(ui('en', 'transitBadge')))).toBe(true);
  });
});

describe('V4 목적지 확인', () => {
  it("걷는 구간: 도보 링크 하나(새 탭) → 누르면 가는 중 기록 + [I'm back]", async () => {
    open('/go/jungangno/jungangno-1');
    expect(
      await screen.findByText(say('en', 'goWalk', { place: 'Euneungjeongi Street' })),
    ).toBeInTheDocument();
    const a = screen.getByRole('link', { name: ui('en', 'openNaver') });
    expect(a).toHaveAttribute('href', expect.stringMatching(/\/walk$/));
    expect(a).toHaveAttribute('target', '_blank');
    expect(screen.queryByRole('link', { name: ui('en', 'openNaverTransit') })).toBeNull();
    fireEvent.click(a);
    expect(chatStore.getState().pending?.target).toBe('stop/jungangno/jungangno-1');
    expect(await screen.findByRole('button', { name: ui('en', 'imBack') })).toBeInTheDocument();
  });

  it('버스·셔틀 구간: 대중교통 링크가 주 버튼, 도보 링크는 보조', async () => {
    open('/station/cemetery/map');
    await screen.findByText(say('en', 'pickDest'));
    const ride = [...document.querySelectorAll<HTMLButtonElement>('.stop-btn')].find((b) =>
      b.textContent?.includes(ui('en', 'transitBadge')),
    )!;
    fireEvent.click(ride);
    const t = await screen.findByRole('link', { name: ui('en', 'openNaverTransit') });
    expect(t).toHaveAttribute('href', expect.stringMatching(/\/transit$/));
    expect(t).toHaveClass('primary');
    expect(screen.getByRole('link', { name: ui('en', 'openNaver') })).not.toHaveClass('primary');
  });

  it('출발역·모르는 정류장은 노선도로', async () => {
    open('/go/jungangno/jungangno');
    await waitFor(() => expect(window.location.hash).toBe('#/line'));
  });
});

describe('V6 주변 가게', () => {
  it('300m 안 가게 카드(이름·한글·거리·대표 메뉴), 누르면 V7', async () => {
    open('/near/jungangno/jungangno-1');
    expect(await screen.findByText(say('en', 'nearShops'))).toBeInTheDocument();
    const cards = [...document.querySelectorAll<HTMLButtonElement>('.shop-card')];
    expect(cards.length).toBeGreaterThan(0);
    expect(cards.length).toBeLessThanOrEqual(6);
    const first = cards[0];
    expect(first.querySelector('[lang="ko"]')).not.toBeNull();
    expect(first.textContent).toMatch(/m · about \d+ min walk/);
    expect(screen.getByText(new RegExp(ui('en', 'sampleInfo')))).toBeInTheDocument();
    fireEvent.click(first);
    await waitFor(() => expect(window.location.hash).toMatch(/^#\/shop\/jungangno-shop\d$/));
  });

  it('가게가 없는 코스(월평) → 안내 + [Next place]가 주 버튼', async () => {
    open('/near/wolpyeong/wolpyeong-1');
    expect(await screen.findByText(say('en', 'nearNone'))).toBeInTheDocument();
    expect(document.querySelectorAll('.shop-card')).toHaveLength(0);
    expect(screen.getByRole('button', { name: ui('en', 'nextDestination') })).toHaveClass(
      'primary',
    );
  });
});

describe('V7 가게 길안내 묻기', () => {
  it("메뉴·가격·예시 안내, [Yes, guide me] = 도보 링크 + 기록, [I'm already here] → 주문", async () => {
    const shop = getShop('jungangno-shop2')!;
    open('/shop/jungangno-shop2');
    expect(
      await screen.findByText(say('en', 'shopAsk', { place: shop.name!.en })),
    ).toBeInTheDocument();
    for (const m of shop.menus) expect(screen.getAllByText(m.priceKo).length).toBeGreaterThan(0);
    expect(screen.getByText(new RegExp(ui('en', 'menuDraft')))).toBeInTheDocument();
    const a = screen.getByRole('link', { name: ui('en', 'yesGuide') });
    expect(a).toHaveAttribute('href', expect.stringMatching(/\/walk$/));
    fireEvent.click(a);
    expect(chatStore.getState().pending?.target).toBe('shop/jungangno-shop2');
    fireEvent.click(screen.getByRole('button', { name: ui('en', 'alreadyHere') }));
    await waitFor(() => expect(window.location.hash).toBe('#/order/jungangno-shop2'));
    expect(chatStore.getState().visited).toContain('shop/jungangno-shop2');
    expect(chatStore.getState().pending).toBeNull();
  });

  it('[Another shop] → 마지막 정류장 주변, 없으면 코스 지도', async () => {
    open('/shop/jungangno-shop2');
    fireEvent.click(await screen.findByRole('button', { name: ui('en', 'otherShop') }));
    await waitFor(() => expect(window.location.hash).toBe('#/station/jungangno/map'));
  });
});

describe('V10 다음', () => {
  it('목적지가 남았으면 [Next place] → V3, 마지막 정류장이 이 코스면 [Other shops nearby]', async () => {
    chatStore.getState().markVisited('stop/jungangno/jungangno-1');
    open('/next/jungangno-shop2');
    expect(await screen.findByText(say('en', 'nextAsk'))).toBeInTheDocument();
    expect(screen.getByRole('button', { name: ui('en', 'otherShops') })).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: ui('en', 'nextDestination') }));
    await waitFor(() => expect(window.location.hash).toBe('#/station/jungangno/map'));
  });

  it('목적지를 모두 다녀왔으면 "You finished the course!" + [Back to the subway map]', async () => {
    for (const id of ['jungangno-1', 'jungangno-2', 'jungangno-3', 'daejeon'])
      chatStore.getState().markVisited(`stop/jungangno/${id}`);
    open('/next/jungangno-shop2');
    expect(await screen.findByText(say('en', 'finished'))).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: ui('en', 'toLineMap') }));
    await waitFor(() => expect(window.location.hash).toBe('#/line'));
  });
});

describe('네 언어', () => {
  it.each(['ko', 'ja', 'zh'] as const)('%s: 노선도·코스 이름이 그 언어로', async (lang) => {
    open('/station/jungangno', lang);
    expect(await screen.findByText(courseText(lang, 'jungangno')!.title)).toBeInTheDocument();
    await act(async () => {});
  });
});

describe('CV1 r1 고친 것', () => {
  it('#1 선택 등산(opt)은 타는 구간이 아님, #2 타는 구간 다시 열기는 /transit', async () => {
    const { rideInto, stopMapUrl } = await import('./subwayText');
    const { getRoute } = await import('../subway/data');
    expect(rideInto('panam', 'panam-2')).toBe(false);
    expect(rideInto('panam', 'panam-1')).toBe(true);
    const c = getRoute('cemetery')!.stops[1];
    expect(stopMapUrl('cemetery', c)).toMatch(/\/-\/transit$/);
    expect(stopMapUrl('jungangno', getRoute('jungangno')!.stops[1])).toMatch(/\/-\/walk$/);
  });

  it('#2 V5 [지도 다시 열기]도 처음 안내와 같은 이동수단', async () => {
    fakeVoice();
    open('/arrive/stop/cemetery/cemetery-1');
    const links = await screen.findAllByRole('link');
    expect(links.some((a) => /\/-\/transit$/.test(a.getAttribute('href') ?? ''))).toBe(true);
    expect(links.some((a) => /\/-\/walk$/.test(a.getAttribute('href') ?? ''))).toBe(false);
  });

  it('#3 걷는 거리 자료가 없는 코스는 "걷기 약 N분"을 보이지 않음, #11 대전역역 없음', async () => {
    fakeVoice();
    open('/station/cemetery', 'ko');
    const meta = await screen.findByText(/출발:/);
    expect(meta.textContent).not.toMatch(/걷기/);
    const { stationStartText } = await import('./subwayText');
    expect(stationStartText('ko', 'daejeon')).toBe('출발: 대전역');
    expect(stationStartText('ja', 'daejeon')).toBe('出発: テジョン駅');
    expect(stationStartText('zh', 'daejeon')).toBe('出发：大田站');
    expect(stationStartText('ko', 'jungangno')).toBe('출발: 중앙로역');
  });

  it('#5 가게 없는 코스도 다 돌면 V6 [다음 목적지] → 완주', async () => {
    fakeVoice();
    const { destinations } = await import('../subway/data');
    chatStore.getState().chooseLang('en');
    for (const d of destinations('wolpyeong'))
      chatStore.getState().markVisited(`stop/wolpyeong/${d.id}`);
    open('/near/wolpyeong/wolpyeong-1');
    fireEvent.click(await screen.findByRole('button', { name: ui('en', 'nextDestination') }));
    await waitFor(() => expect(window.location.hash).toBe('#/finish/wolpyeong'));
    expect(await screen.findByRole('button', { name: ui('en', 'toLineMap') })).toBeInTheDocument();
  });

  it('#6 휴무·영업 메모는 외국어에서도 (한국어 원문, lang="ko")', async () => {
    fakeVoice();
    open('/shop/daejeon-shop1');
    const note = await screen.findByText(getShop('daejeon-shop1')!.noteKo!);
    expect(note).toHaveAttribute('lang', 'ko');
  });
});

describe('CV1 r2 고친 것', () => {
  it('#1 V4에서 도보 링크를 열었으면 V5 [지도 다시]도 도보', async () => {
    fakeVoice();
    open('/go/cemetery/cemetery-1');
    const walk = await screen.findByRole('link', { name: ui('en', 'openNaver') });
    fireEvent.click(walk);
    expect(chatStore.getState().pending).toMatchObject({ mode: 'walk' });
    window.location.hash = '#/arrive/stop/cemetery/cemetery-1';
    const again = await screen.findByRole('link', { name: ui('en', 'notYet') });
    expect(again.getAttribute('href')).toMatch(/\/-\/walk$/);
    fireEvent.click(again);
    expect(chatStore.getState().pending).toMatchObject({ mode: 'walk' });
  });

  it('#2 타는 구간이 섞인 코스는 "걷는 구간만", 걷기만 하는 코스는 "모두 걸으면"', async () => {
    const { stationPlan } = await import('./Station/stationPlan');
    const has = (sid: string, key: Parameters<typeof line>[1]) =>
      stationPlan('ko', sid).some(
        (b) => b.lines.join() === line('ko', key, { n: 2, min: 18 }).join(),
      );
    expect(has('wolpyeong', 'courseStopsWalkPart')).toBe(true);
    expect(stationPlan('ko', 'wolpyeong').some((b) => b.lines.join().includes('모두 걸으면'))).toBe(
      false,
    );
    expect(stationPlan('ko', 'jungangno').some((b) => b.lines.join().includes('모두 걸으면'))).toBe(
      true,
    );
  });
});
