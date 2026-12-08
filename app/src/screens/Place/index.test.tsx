import { act, fireEvent, render, screen, within } from '@testing-library/react';
import { MemoryRouter, Route, Routes, useLocation, useNavigate } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { getPlace } from '../../data';
import { STORAGE_KEY, useAppStore } from '../../store/useAppStore';
import type { Lang } from '../../types';
import { ToastProvider } from '../../ui';
import { googlePlaceUrl, naverWalkUrl } from '../../ui/map/externalMap';
import PlaceScreen from './index';

const fake = vi.hoisted(() => ({
  tts: {
    init: vi.fn(async () => 'ready' as const),
    getState: vi.fn(() => 'ready' as const),
    speak: vi.fn<(text: string, rate?: number, onEnd?: () => void) => 'started'>(() => 'started'),
    cancel: vi.fn(),
    bindAutoCancel: vi.fn(() => () => {}),
  },
}));

// 사진 없는 장소(글자 타일) 경우를 만들려고, 여기에 넣은 장소 id는 사진이 없는 것으로 봅니다(T6.9 이후 실제 데이터는 모든 정류장에 사진).
const noPhoto = vi.hoisted(() => new Set<string>());
afterEach(() => noPhoto.clear());
vi.mock('../../data/photos', async (orig) => {
  const mod = await orig<typeof import('../../data/photos')>();
  return {
    ...mod,
    photoForPlace: (id: string) => (noPhoto.has(id) ? undefined : mod.photoForPlace(id)),
  };
});

vi.mock('../../speech/tts', async (orig) => {
  const mod = await orig<typeof import('../../speech/tts')>();
  return { ...mod, getTts: () => fake.tts };
});

function Probe() {
  const loc = useLocation();
  return (
    <div data-testid="probe" data-path={loc.pathname}>
      {JSON.stringify(loc.state ?? null)}
    </div>
  );
}

function renderAt(path: string, state?: unknown) {
  return render(
    <ToastProvider>
      <MemoryRouter initialEntries={[{ pathname: path, state }]}>
        <Routes>
          <Route path="/place/:id" element={<PlaceScreen />} />
          <Route path="*" element={<Probe />} />
        </Routes>
      </MemoryRouter>
    </ToastProvider>,
  );
}

function resetStore(lang: Lang = 'en') {
  useAppStore.setState({
    lang,
    cart: {},
    currentPlaceId: null,
    takeout: false,
    pendingPlace: null,
    saved: { places: [], phrases: [] },
    reports: [],
    events: [],
  });
}

const menuCard = (id: string) => screen.getByTestId(`menu-${id}`);
const addIn = (id: string) =>
  fireEvent.click(within(menuCard(id)).getAllByRole('button', { name: /^Add one/ })[0]);
const removeIn = (id: string) =>
  fireEvent.click(within(menuCard(id)).getByRole('button', { name: /^Remove one/ }));

beforeEach(() => {
  localStorage.clear();
  resetStore();
  vi.clearAllMocks();
});

afterEach(() => {
  vi.useRealTimers();
});

describe('S03·S04 장소 상세 — 탭', () => {
  it('주문 가능한 장소는 메뉴/주문 방법/문장 탭, 메뉴 탭으로 엶', () => {
    renderAt('/place/ssd');
    expect(screen.getByTestId('screen-place')).toBeInTheDocument();
    const tabs = screen.getAllByRole('tab');
    expect(tabs.map((t) => t.textContent)).toEqual(['Menu', 'How to order', 'Phrases']);
    expect(screen.getByRole('tab', { name: 'Menu' })).toHaveAttribute('aria-selected', 'true');
    expect(menuCard('tw')).toBeInTheDocument();
  });

  it('orderable:false 장소는 메뉴 탭 없이 이용 방법 탭으로 엶', () => {
    renderAt('/place/eun');
    const tabs = screen.getAllByRole('tab');
    expect(tabs.map((t) => t.textContent)).toEqual(['How to visit', 'Phrases']);
    expect(tabs[0]).toHaveAttribute('aria-selected', 'true');
    expect(screen.queryByTestId('menu-tw')).toBeNull();
    // 단계 안내
    expect(screen.getAllByRole('listitem')).toHaveLength(getPlace('eun')!.steps.length);
  });

  it('탭 전환: 문장 탭에서 장소 문장 목록', () => {
    renderAt('/place/ssd');
    fireEvent.click(screen.getByRole('tab', { name: 'Phrases' }));
    for (const ph of getPlace('ssd')!.phrases) {
      expect(screen.getByTestId(`phrase-${ph.id}`)).toHaveTextContent(ph.ko);
    }
  });

  it('location.state.tab으로 탭 지정 (S09 품절 → 주문 수정은 메뉴 탭)', () => {
    renderAt('/place/ssd', { tab: 'phrases' });
    expect(screen.getByRole('tab', { name: 'Phrases' })).toHaveAttribute('aria-selected', 'true');
  });

  it('state.tab이 이 장소에 없는 탭(eun의 menu)이거나 잘못된 값이면 기본 탭', () => {
    const { unmount } = renderAt('/place/eun', { tab: 'menu' });
    expect(screen.getByRole('tab', { name: 'How to visit' })).toHaveAttribute(
      'aria-selected',
      'true',
    );
    unmount();
    renderAt('/place/ssd', { tab: 42 });
    expect(screen.getByRole('tab', { name: 'Menu' })).toHaveAttribute('aria-selected', 'true');
  });

  it('없는 장소 ID는 코스로 이동', () => {
    renderAt('/place/nope');
    expect(screen.getByTestId('probe')).toHaveAttribute('data-path', '/course');
  });
});

describe('확인 배지·영업 상태·알레르기·비제휴 안내', () => {
  it('verified:false 장소는 확인일 대신 "현장 확인 전 · 예시 정보"', () => {
    renderAt('/place/ssd');
    const badge = screen.getByTestId('verified-badge');
    expect(badge).toHaveTextContent('Not yet verified on site · sample info');
    expect(badge).not.toHaveTextContent('Checked');
  });

  it('메뉴가 없는 장소도 같은 규칙', () => {
    renderAt('/place/mus');
    expect(screen.getByTestId('verified-badge')).toHaveTextContent('Not yet verified');
  });

  it('verified:true 장소는 확인일 표시 (메뉴 verified와 무관)', () => {
    const p = getPlace('ssd')!;
    p.verified = true;
    try {
      renderAt('/place/ssd');
      expect(screen.getByTestId('verified-badge')).toHaveTextContent(`Checked ${p.checkedAt}`);
    } finally {
      p.verified = false;
    }
  });

  it('영업 상태는 Asia/Seoul 시간표 기준 (서울 10:00 → 영업 중, 23:00 → 영업 종료)', () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date('2026-11-24T01:00:00Z')); // 서울 10:00 화요일
    const { unmount } = renderAt('/place/ssd');
    expect(screen.getByTestId('open-status')).toHaveTextContent('Open now');
    unmount();
    vi.setSystemTime(new Date('2026-11-24T14:00:00Z')); // 서울 23:00
    renderAt('/place/ssd');
    expect(screen.getByTestId('open-status')).toHaveTextContent('Closed now');
  });

  it('휴무일(월) 전시관은 영업 종료 + 휴무 요일 표시', () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date('2026-11-23T03:00:00Z')); // 서울 월요일 12:00
    renderAt('/place/mus');
    expect(screen.getByTestId('open-status')).toHaveTextContent('Closed now');
    expect(screen.getByText('Closed: Mon')).toBeInTheDocument();
    expect(screen.getByText(/Based on the listed hours \(Korea time\)/)).toBeInTheDocument();
  });

  it('알레르기 미확인은 "확인 필요"', () => {
    renderAt('/place/ssd');
    expect(screen.getByTestId('allergy')).toHaveTextContent('Allergens: to be confirmed');
  });

  it('비제휴 안내 문구 표시', () => {
    renderAt('/place/gwc');
    expect(screen.getByText(/not affiliated with this store/)).toBeInTheDocument();
  });
});

describe('길찾기 (F-04)', () => {
  it('네이버 지도 웹 길찾기(기본) + Google Maps 장소 보기(보조), 새 창', () => {
    renderAt('/place/ssd');
    fireEvent.click(screen.getByRole('tab', { name: 'How to order' }));
    const p = getPlace('ssd')!;
    const naver = screen.getByTestId('dir-naver');
    expect(naver).toHaveAttribute('href', naverWalkUrl(p));
    expect(naver).toHaveTextContent('Directions');
    expect(naver).toHaveAttribute('target', '_blank');
    expect(naver).toHaveAttribute('rel', 'noopener noreferrer');
    const google = screen.getByTestId('dir-google');
    expect(google).toHaveAttribute('href', googlePlaceUrl(p));
    expect(google).toHaveTextContent('View in Google Maps');
    expect(screen.getByTestId('dir-hint')).toHaveTextContent(
      'Directions open in the NAVER Map app. No app? Use the course map and walk times.',
    );
  });
});

describe('장소 북마크 (F-13)', () => {
  it('추가·해제 + 토스트 + 저장소에 남음(새로고침 후 유지)', () => {
    renderAt('/place/ssd');
    const btn = screen.getByRole('button', { name: 'Save this place' });
    expect(btn).toHaveAttribute('aria-pressed', 'false');
    fireEvent.click(btn);
    expect(useAppStore.getState().saved.places).toEqual(['ssd']);
    expect(screen.getByRole('button', { name: 'Remove from saved' })).toHaveAttribute(
      'aria-pressed',
      'true',
    );
    expect(screen.getByTestId('toast-region')).toHaveTextContent('Saved');
    const stored = JSON.parse(localStorage.getItem(STORAGE_KEY)!);
    expect(stored.state.saved.places).toEqual(['ssd']);

    fireEvent.click(screen.getByRole('button', { name: 'Remove from saved' }));
    expect(useAppStore.getState().saved.places).toEqual([]);
    expect(screen.getByTestId('toast-region')).toHaveTextContent('Removed');
  });

  it('저장된 상태로 다시 열면 해제 버튼으로 표시', () => {
    useAppStore.setState({ saved: { places: ['gwc'], phrases: [] } });
    renderAt('/place/gwc');
    expect(screen.getByRole('button', { name: 'Remove from saved' })).toBeInTheDocument();
  });
});

describe('정보가 달라요 (F-14, ui/ReportSheet)', () => {
  it('깃발 → 제보 시트 → 종류 선택 시 이 장소로 제보 저장', () => {
    renderAt('/place/gwc');
    fireEvent.click(screen.getByRole('button', { name: 'Info looks wrong?' }));
    const dialog = screen.getByRole('dialog');
    fireEvent.click(within(dialog).getByRole('button', { name: /Price changed/ }));
    const { reports } = useAppStore.getState();
    expect(reports).toHaveLength(1);
    expect(reports[0]).toMatchObject({ kind: 'price', placeId: 'gwc' });
    expect(screen.queryByRole('dialog')).toBeNull();
  });
});

describe('메뉴 담기 (F-05)', () => {
  it('+ → 수량 1, 주문 바(수량·합계 예시가) 표시, 다시 + → 2', () => {
    renderAt('/place/ssd');
    expect(screen.queryByTestId('orderbar')).toBeNull();
    addIn('tw');
    expect(useAppStore.getState().currentPlaceId).toBe('ssd');
    expect(within(menuCard('tw')).getByText('1')).toBeInTheDocument();
    const bar = screen.getByTestId('orderbar');
    expect(bar).toHaveTextContent('View my order');
    expect(bar).toHaveTextContent('Est. ₩1,700');
    addIn('tw');
    addIn('bu');
    expect(useAppStore.getState().cart.ssd).toEqual({ tw: 2, bu: 1 });
    expect(screen.getByTestId('orderbar')).toHaveTextContent('3');
    expect(screen.getByTestId('orderbar')).toHaveTextContent('Est. ₩5,400');
  });

  it('1에서 − → 항목 삭제, 주문이 비면 주문 바 대신 연습 버튼', () => {
    renderAt('/place/ssd');
    addIn('tw');
    removeIn('tw');
    expect(useAppStore.getState().cart.ssd).toEqual({});
    expect(within(menuCard('tw')).queryByRole('button', { name: /^Remove one/ })).toBeNull();
    expect(screen.queryByTestId('orderbar')).toBeNull();
    // T6.4: 떠 있는 연습 버튼은 없앰 (연습은 Phrases 탭 안에서)
    expect(screen.queryByRole('button', { name: /Practice/ })).toBeNull();
  });

  it('수량 9에서 + → 9 유지, 안내 토스트', () => {
    useAppStore.setState({ currentPlaceId: 'ssd', cart: { ssd: { tw: 9 } } });
    renderAt('/place/ssd');
    addIn('tw');
    expect(useAppStore.getState().cart.ssd.tw).toBe(9);
    expect(screen.getByTestId('toast-region')).toHaveTextContent('Up to 9 per item');
  });

  it('가격 미확인 메뉴는 중립 회색 "직원에게 확인", 담으면 주문 바에 "총액 확인 필요"', () => {
    renderAt('/place/ssd');
    expect(menuCard('bm')).toHaveTextContent('Price: ask staff');
    expect(within(menuCard('bm')).getByTestId('price-ask')).toHaveClass('mrow__ask');
    addIn('tw');
    addIn('bm');
    const bar = screen.getByTestId('orderbar');
    expect(bar).toHaveTextContent('Total: to be confirmed at the counter');
    expect(bar).not.toHaveTextContent('₩');
  });

  it('인분 메뉴는 1인분 가격 표기', () => {
    renderAt('/place/gwc');
    expect(menuCard('dt')).toHaveTextContent('₩8,000 per person');
  });

  it('주문 바 → 내 주문', () => {
    renderAt('/place/ssd');
    addIn('tw');
    fireEvent.click(screen.getByTestId('orderbar'));
    expect(screen.getByTestId('probe')).toHaveAttribute('data-path', '/order');
  });

  it('주문 바의 수량·합계는 다른 장소 주문을 섞지 않음', () => {
    useAppStore.setState({ currentPlaceId: 'gwc', cart: { gwc: { dt: 2 } } });
    renderAt('/place/ssd');
    expect(screen.queryByTestId('orderbar')).toBeNull();
    expect(within(menuCard('tw')).queryByRole('button', { name: /^Remove one/ })).toBeNull();
  });
});

describe('다른 장소에서 담기 → 기존 주문 비울지 확인 시트', () => {
  beforeEach(() => {
    useAppStore.setState({ currentPlaceId: 'gwc', cart: { gwc: { dt: 2 } } });
  });

  it('확인 시트에 기존 장소 이름, "유지"는 기존 주문 그대로', () => {
    renderAt('/place/ssd');
    addIn('tw');
    const dialog = screen.getByRole('dialog', { name: 'Start a new order here?' });
    expect(dialog).toHaveTextContent('Your order at Gwangcheon Sikdang will be cleared.');
    fireEvent.click(within(dialog).getByRole('button', { name: 'Keep my order' }));
    const s = useAppStore.getState();
    expect(s.currentPlaceId).toBe('gwc');
    expect(s.cart).toEqual({ gwc: { dt: 2 } });
    expect(s.pendingPlace).toBeNull();
    expect(screen.queryByRole('dialog')).toBeNull();
  });

  it('"비우고 계속" → 기존 주문 비우고 새 장소에 1개 담음', () => {
    renderAt('/place/ssd');
    addIn('tw');
    fireEvent.click(screen.getByRole('button', { name: 'Clear and continue' }));
    const s = useAppStore.getState();
    expect(s.currentPlaceId).toBe('ssd');
    expect(s.cart).toEqual({ ssd: { tw: 1 } });
    expect(screen.getByTestId('orderbar')).toHaveTextContent('Est. ₩1,700');
  });

  it('Esc(바탕 닫기)도 유지와 같음', () => {
    renderAt('/place/ssd');
    addIn('tw');
    fireEvent.keyDown(document, { key: 'Escape' });
    expect(useAppStore.getState().currentPlaceId).toBe('gwc');
    expect(useAppStore.getState().pendingPlace).toBeNull();
  });
});

describe('이용 기록', () => {
  it('place_view를 실제 장소 ID로 1회 기록 (screen_view는 기록하지 않음)', () => {
    renderAt('/place/gwc');
    const events = useAppStore.getState().events;
    expect(events.filter((e) => e.type === 'place_view')).toEqual([
      expect.objectContaining({ type: 'place_view', placeId: 'gwc' }),
    ]);
    expect(events.some((e) => e.type === 'screen_view')).toBe(false);
  });

  it('문장 듣기 → TTS + phrase_play(src phrase, 장소·문장 ID)', async () => {
    renderAt('/place/ssd');
    fireEvent.click(screen.getByRole('tab', { name: 'Phrases' }));
    const ph = getPlace('ssd')!.phrases[1];
    await act(async () => {});
    fireEvent.click(
      within(screen.getByTestId(`phrase-${ph.id}`)).getByRole('button', { name: 'Listen' }),
    );
    expect(fake.tts.speak).toHaveBeenCalledWith(ph.ko, 1, expect.any(Function));
    expect(useAppStore.getState().events.at(-1)).toMatchObject({
      type: 'phrase_play',
      src: 'phrase',
      placeId: 'ssd',
      phraseId: ph.id,
    });
  });

  it('문장 누르기 → 연습 화면에 { src: phrase, phraseId }', () => {
    renderAt('/place/eun');
    fireEvent.click(screen.getByRole('tab', { name: 'Phrases' }));
    const ph = getPlace('eun')!.phrases[0];
    fireEvent.click(within(screen.getByTestId(`phrase-${ph.id}`)).getAllByRole('button')[0]);
    const probe = screen.getByTestId('probe');
    expect(probe).toHaveAttribute('data-path', '/practice');
    expect(JSON.parse(probe.textContent!)).toEqual({ src: 'phrase', phraseId: ph.id });
  });

  it('떠 있는 연습 버튼 없음 (T6.4) — 문장 탭 첫 문장 → 이 장소 첫 문장으로 연습', () => {
    renderAt('/place/mus');
    expect(screen.queryByRole('button', { name: /Practice/ })).toBeNull();
    fireEvent.click(screen.getByRole('tab', { name: 'Phrases' }));
    fireEvent.click(within(screen.getByTestId('phrase-mus-1')).getAllByRole('button')[0]);
    expect(JSON.parse(screen.getByTestId('probe').textContent!)).toEqual({
      src: 'phrase',
      phraseId: 'mus-1',
    });
  });
});

/** 같은 /place/:id로 새 history entry를 만드는 버튼 (S09 '주문 수정'과 같은 이동) */
function SamePlaceNav({ to, state }: { to: string; state: unknown }) {
  const navigate = useNavigate();
  return (
    <button type="button" data-testid="nav-same" onClick={() => navigate(to, { state })}>
      go
    </button>
  );
}

function renderWithNav(path: string, state: unknown) {
  return render(
    <ToastProvider>
      <MemoryRouter initialEntries={[path]}>
        <SamePlaceNav to={path} state={state} />
        <Routes>
          <Route path="/place/:id" element={<PlaceScreen />} />
          <Route path="*" element={<Probe />} />
        </Routes>
      </MemoryRouter>
    </ToastProvider>,
  );
}

describe('영업 상태 참고값 안내 (R1 M-02)', () => {
  it.each(['Menu', 'How to order', 'Phrases'])('%s 탭에서도 상태 옆에 안내가 보임', (tabName) => {
    renderAt('/place/ssd');
    fireEvent.click(screen.getByRole('tab', { name: tabName }));
    const note = screen.getByTestId('status-note');
    expect(note).toHaveTextContent('Based on the listed hours (Korea time). For reference only.');
    expect(screen.getByTestId('open-status')).toHaveAttribute('aria-describedby', note.id);
    // 같은 안내가 두 번 나오지 않음
    expect(screen.getAllByText(/Based on the listed hours/)).toHaveLength(1);
  });

  it('시간표를 읽을 수 없어 상태가 없으면 안내도 숨김', () => {
    const p = getPlace('ssd')!;
    const hours = p.hours;
    p.hours = 'n/a';
    try {
      renderAt('/place/ssd');
      expect(screen.queryByTestId('open-status')).toBeNull();
      expect(screen.queryByTestId('status-note')).toBeNull();
    } finally {
      p.hours = hours;
    }
  });
});

describe('같은 장소 재이동 시 state.tab 반영 (R1 L-01)', () => {
  it('이용 방법 탭에서 같은 경로로 { tab: menu } 이동 → 메뉴 탭', () => {
    renderWithNav('/place/ssd', { tab: 'menu' });
    fireEvent.click(screen.getByRole('tab', { name: 'How to order' }));
    expect(screen.getByRole('tab', { name: 'How to order' })).toHaveAttribute(
      'aria-selected',
      'true',
    );
    fireEvent.click(screen.getByTestId('nav-same'));
    expect(screen.getByRole('tab', { name: 'Menu' })).toHaveAttribute('aria-selected', 'true');
  });

  it('탭을 직접 누르는 것은 이동이 아니므로 초기화되지 않음, 새 진입은 place_view를 다시 기록', () => {
    renderWithNav('/place/ssd', { tab: 'phrases' });
    fireEvent.click(screen.getByRole('tab', { name: 'How to order' }));
    fireEvent.click(screen.getByRole('tab', { name: 'Phrases' }));
    fireEvent.click(screen.getByRole('tab', { name: 'How to order' }));
    expect(screen.getByRole('tab', { name: 'How to order' })).toHaveAttribute(
      'aria-selected',
      'true',
    );
    expect(useAppStore.getState().events.filter((e) => e.type === 'place_view')).toHaveLength(1);
    fireEvent.click(screen.getByTestId('nav-same'));
    expect(screen.getByRole('tab', { name: 'Phrases' })).toHaveAttribute('aria-selected', 'true');
    expect(useAppStore.getState().events.filter((e) => e.type === 'place_view')).toHaveLength(2);
  });
});

describe('언어 전환', () => {
  it('ja: 장소 이름·탭·발음(가타카나) 일본어', () => {
    resetStore('ja');
    renderAt('/place/ssd');
    expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent('聖心堂 本店');
    fireEvent.click(screen.getAllByRole('tab')[2]);
    const ph = getPlace('ssd')!.phrases[0];
    expect(screen.getByTestId(`phrase-${ph.id}`)).toHaveTextContent(ph.kana);
  });
});

describe('T6.4 머리·진행 표시·닫힘·주문 바', () => {
  it('사진이 있는 장소(ssd): 사진 머리(eager) + 짧은 출처 + 큰 한글 이름', () => {
    renderAt('/place/ssd');
    const hero = screen.getByTestId('place-hero');
    expect(hero).toHaveClass('place-hero--photo');
    const img = within(hero).getByRole('img');
    expect(img).toHaveAttribute('loading', 'eager');
    expect(img.getAttribute('src')).toMatch(/photos\/.+\.webp$/);
    expect(img).toHaveAccessibleName(/Sungsimdang/);
    expect(screen.getByTestId('photo-credit')).toHaveTextContent(
      'Photo: Trainholic · CC BY-SA 4.0',
    );
    const h1 = screen.getByRole('heading', { level: 1 });
    expect(within(h1).getByText('성심당 본점')).toHaveAttribute('lang', 'ko');
    expect(h1).toHaveTextContent('Sungsimdang Main Store');
  });

  // T6.10 이후 모든 정류장에 사진이 있어 mock으로 사진을 없앤 경우를 만듭니다
  it.each(['gwc', 'sy', 'gc'])(
    '사진이 없는 장소(%s): 파란 글자 머리, 사진·출처·예시 표시 없음',
    (id) => {
      noPhoto.add(id);
      renderAt(`/place/${id}`);
      const hero = screen.getByTestId('place-hero');
      expect(hero).toHaveClass('place-hero--text');
      expect(hero).toHaveAttribute('data-photo', 'none');
      expect(within(hero).queryByRole('img')).toBeNull();
      expect(screen.queryByTestId('photo-credit')).toBeNull();
      expect(screen.queryByTestId('dish-example-label')).toBeNull();
      expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent(getPlace(id)!.nameKo);
    },
  );

  it.each([
    ['gwc', 'own-gwangcheon-sikdang', /Gwangcheon Sikdang storefront/],
    ['sy', 'own-suyeon-bunsik', /Suyeon Bunsik/],
  ] as const)(
    '운영자 직접 촬영 사진(%s, T6.10): 실제 가게 사진 머리, 예시 표시 없음, 직접 촬영 출처',
    (id, photoId, alt) => {
      renderAt(`/place/${id}`);
      const hero = screen.getByTestId('place-hero');
      expect(hero).toHaveClass('place-hero--photo');
      expect(hero).toHaveAttribute('data-photo', photoId);
      expect(hero).toHaveAttribute('data-photo-kind', 'place');
      const img = within(hero).getByRole('img');
      expect(img).toHaveAccessibleName(alt);
      expect(screen.queryByTestId('dish-example-label')).toBeNull();
      expect(screen.getByTestId('photo-credit')).toHaveTextContent(
        'Photo: Edulleo team (own photo)',
      );
      expect(screen.getByTestId('photo-credit')).not.toHaveTextContent(/CC |운영자/);
    },
  );

  it.each([
    ['ja', '写真: Edulleo運営チーム撮影'],
    ['zh', '照片：Edulleo 团队自行拍摄'],
  ] as const)('직접 촬영 출처 (%s, 광천식당)', (lang, credit) => {
    resetStore(lang);
    renderAt('/place/gwc');
    expect(screen.getByTestId('photo-credit')).toHaveTextContent(credit);
  });

  it('음식 예시 사진(gc, T6.9): 사진 머리 + "이 가게 사진 아님" 표시 + 예시 사진 출처', () => {
    renderAt('/place/gc');
    const hero = screen.getByTestId('place-hero');
    expect(hero).toHaveClass('place-hero--photo');
    expect(hero).toHaveAttribute('data-photo', 'dish-manduguk');
    expect(hero).toHaveAttribute('data-photo-kind', 'dish-example');
    const img = within(hero).getByRole('img');
    expect(img.getAttribute('src')).toMatch(/photos\/dish-manduguk\.webp$/);
    expect(img).toHaveAccessibleName(/Example photo of dumpling soup.+not taken at Gaecheon/);
    // 표시는 글자 막(.place-hero__tx) 안 — 사진 위 글자 대비 규칙
    const label = screen.getByTestId('dish-example-label');
    expect(label).toHaveTextContent('Example photo of the dish · not this shop');
    expect(label.closest('.place-hero__tx')).not.toBeNull();
    expect(screen.getByTestId('photo-credit')).toHaveTextContent(
      'Example photo: avlxyz · CC BY-SA 2.0',
    );
  });

  it.each([
    [
      'ja',
      '料理のイメージ写真 · この店の写真ではありません',
      'イメージ写真: avlxyz · CC BY-SA 2.0',
    ],
    ['zh', '菜品示例照片 · 非本店照片', '示例照片：avlxyz · CC BY-SA 2.0'],
  ] as const)('음식 예시 표시·출처 (%s, 개천식당)', (lang, label, credit) => {
    resetStore(lang);
    renderAt('/place/gc');
    expect(screen.getByTestId('dish-example-label')).toHaveTextContent(label);
    expect(screen.getByTestId('photo-credit')).toHaveTextContent(credit);
  });

  it('장소 사진(ssd)에는 예시 표시 없음', () => {
    renderAt('/place/ssd');
    expect(screen.getByTestId('place-hero')).toHaveAttribute('data-photo-kind', 'place');
    expect(screen.queryByTestId('dish-example-label')).toBeNull();
  });

  it('진행 표시: Stop n of N + 다음 정류장, 마지막 정류장', () => {
    const { unmount } = renderAt('/place/ssd');
    const prog = screen.getByTestId('place-progress');
    expect(prog).toHaveTextContent('Stop 1 of 4');
    expect(prog).toHaveTextContent('Next: Euneungjeongi Culture Street, 2 min walk');
    expect(prog.querySelectorAll('.place-prog__dot')).toHaveLength(4);
    expect(prog.querySelector('.place-prog__dot.is-cur')).toBe(
      prog.querySelectorAll('.place-prog__dot')[0],
    );
    unmount();
    renderAt('/place/gwc');
    expect(screen.getByTestId('place-progress')).toHaveTextContent('Stop 4 of 4 · Last stop');
  });

  it('지금 닫힘: 중립색 표시 + 다음 영업 시각 (영업 중이면 시간표)', () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date('2026-11-24T14:00:00Z')); // 서울 화 23:00
    const { unmount } = renderAt('/place/ssd');
    expect(screen.getByTestId('open-status')).toHaveClass('is-closed');
    expect(screen.getByTestId('next-open')).toHaveTextContent('Opens tomorrow at 08:00');
    unmount();
    vi.setSystemTime(new Date('2026-11-22T10:00:00Z')); // 서울 일 19:00, 월 휴무
    const r2 = renderAt('/place/mus');
    expect(screen.getByTestId('next-open')).toHaveTextContent('Opens Tue at 10:00');
    r2.unmount();
    vi.setSystemTime(new Date('2026-11-24T01:00:00Z')); // 서울 화 10:00
    renderAt('/place/ssd');
    expect(screen.getByTestId('open-status')).toHaveClass('is-open');
    expect(screen.queryByTestId('next-open')).toBeNull();
    expect(screen.getByText('08:00–22:00')).toBeInTheDocument();
  });

  it('지금 닫힘 다음 영업 시각: ja·zh 문구', () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date('2026-11-23T22:00:00Z')); // 서울 화 07:00
    resetStore('ja');
    const { unmount } = renderAt('/place/ssd');
    expect(screen.getByTestId('next-open')).toHaveTextContent('08:00から営業');
    unmount();
    resetStore('zh');
    renderAt('/place/ssd');
    expect(screen.getByTestId('next-open')).toHaveTextContent('08:00 开始营业');
  });

  it('주문 바는 담은 메뉴가 있을 때만, 담은 줄은 선택 표시', () => {
    renderAt('/place/ssd');
    expect(screen.queryByTestId('orderbar')).toBeNull();
    expect(menuCard('tw')).not.toHaveClass('is-sel');
    addIn('tw');
    expect(menuCard('tw')).toHaveClass('is-sel');
    expect(screen.getByTestId('orderbar')).toBeInTheDocument();
  });

  it('비주문 장소(eun)는 메뉴 탭·주문 바 없음', () => {
    renderAt('/place/eun');
    expect(screen.queryByRole('tab', { name: 'Menu' })).toBeNull();
    expect(screen.queryByTestId('orderbar')).toBeNull();
  });
});

describe('T6.4 R1 L-01 숫자 글꼴', () => {
  it('다음 영업 시각·주문 합계는 치환값만 .num, 문장은 일반 글꼴', () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date('2026-11-24T14:00:00Z')); // 서울 화 23:00
    renderAt('/place/ssd');
    const next = screen.getByTestId('next-open');
    expect(next).toHaveTextContent('Opens tomorrow at 08:00');
    expect(next).not.toHaveClass('num');
    expect(within(next).getByText('08:00')).toHaveClass('num');
    addIn('tw');
    const bar = screen.getByTestId('orderbar');
    expect(bar).toHaveTextContent('Est. ₩1,700');
    expect(within(bar).getByText('₩1,700')).toHaveClass('num');
  });
});

describe('음성 가이드 (T6.14)', () => {
  it.each(['ssd', 'eun', 'mus', 'gwc', 'sy', 'gc', 'sj', 'hg'])(
    '%s: 진행 막대와 탭 사이 "Listen to the guide" → 팝업 제목 = 장소 이름, 원고 글 표시',
    (id) => {
      renderAt(`/place/${id}`);
      const btn = screen.getByTestId('place-guide');
      expect(btn).toHaveTextContent('Listen to the guide');
      // 위치: 진행 막대 다음, 탭 앞
      const prog = screen.getByTestId('place-progress');
      const tabs = screen.getByRole('tablist');
      expect(prog.compareDocumentPosition(btn) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
      expect(btn.compareDocumentPosition(tabs) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
      fireEvent.click(btn);
      const dialog = screen.getByRole('dialog', { name: getPlace(id)!.name.en });
      expect(within(dialog).getByTestId('guide-s-0')).toHaveTextContent(/\S/);
    },
  );

  it('일본어 화면이면 일본어 버튼·원고', () => {
    resetStore('ja');
    renderAt('/place/ssd');
    fireEvent.click(screen.getByTestId('place-guide'));
    expect(screen.getByRole('dialog')).toHaveTextContent('聖心堂は大田で一番有名なパン屋');
  });
});

describe('도착 → 스탬프 (T6.24a)', () => {
  afterEach(() => useAppStore.setState({ stamps: {} }));

  it('가이드 옆 "I’m here!" → 스탬프 1회 + 축하 시트(n / N) → 가이드 듣기 = 시트 닫고 가이드 팝업', () => {
    useAppStore.setState({ stamps: {} });
    renderAt('/place/eun');
    const btn = screen.getByTestId('place-arrive');
    expect(btn).toHaveTextContent('I’m here!');
    expect(btn.compareDocumentPosition(screen.getByRole('tablist')) & 4).toBeTruthy();
    fireEvent.click(btn);
    expect(Object.keys(useAppStore.getState().stamps)).toEqual(['eun']);
    const sheet = screen.getByRole('dialog', { name: 'Stamp collected!' });
    expect(within(sheet).getByTestId('arrive-count')).toHaveTextContent(
      'Stamps on this course: 1 / 4',
    );
    expect(within(sheet).getByTestId('arrive-stamp')).toHaveAttribute('data-place', 'eun');
    expect(within(sheet).queryByTestId('arrive-see-card')).toBeNull();
    fireEvent.click(within(sheet).getByTestId('arrive-listen'));
    expect(screen.queryByRole('dialog', { name: 'Stamp collected!' })).toBeNull();
    expect(screen.getByRole('dialog', { name: getPlace('eun')!.name.en })).toBeInTheDocument();
    expect(screen.getByTestId('place-arrive')).toHaveTextContent('Stamp collected');
  });

  it('다시 눌러도 시각은 그대로, 시트는 다시 열림', () => {
    useAppStore.setState({ stamps: { ssd: 777 } });
    renderAt('/place/ssd');
    expect(screen.getByTestId('place-arrive')).toHaveTextContent('Stamp collected');
    fireEvent.click(screen.getByTestId('place-arrive'));
    expect(useAppStore.getState().stamps).toEqual({ ssd: 777 });
    expect(screen.getByRole('dialog', { name: 'Stamp collected!' })).toBeInTheDocument();
  });

  it('코스를 다 모으면 주 버튼 = 완주 카드 보기 → /complete?c=', () => {
    useAppStore.setState({ stamps: { ssd: 1, eun: 2, mus: 3 } });
    renderAt('/place/gwc');
    fireEvent.click(screen.getByTestId('place-arrive'));
    const sheet = screen.getByRole('dialog', { name: 'Stamp collected!' });
    expect(within(sheet).getByTestId('arrive-count')).toHaveTextContent('4 / 4');
    const card = within(sheet).getByTestId('arrive-see-card');
    const buttons = within(sheet).getAllByRole('button');
    // 닫기 아이콘 다음 첫 버튼이 완주 카드
    expect(buttons.indexOf(card)).toBeLessThan(
      buttons.indexOf(within(sheet).getByTestId('arrive-listen')),
    );
    fireEvent.click(card);
    expect(screen.getByTestId('probe')).toHaveAttribute('data-path', '/complete');
  });

  it('닫기 → 초점이 도착 버튼으로', () => {
    useAppStore.setState({ stamps: {} });
    renderAt('/place/mus');
    const btn = screen.getByTestId('place-arrive');
    btn.focus();
    fireEvent.click(btn);
    // 아이콘 닫기·글자 닫기 둘 다 같은 동작 — 글자 버튼(마지막)으로
    const closes = within(screen.getByRole('dialog')).getAllByRole('button', { name: 'Close' });
    expect(closes).toHaveLength(2);
    fireEvent.click(closes[1]);
    expect(document.activeElement).toBe(btn);
  });
});
