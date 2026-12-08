import { act, fireEvent, render, screen } from '@testing-library/react';
import { MemoryRouter, Route, Routes, useLocation } from 'react-router-dom';
import { useAppStore } from '../../store/useAppStore';
import { completeDate, inlineCssVars, serializeCard } from './cardImage';
import CompleteScreen from '.';

const png = vi.hoisted(() => ({ fn: vi.fn<() => Promise<Blob>>() }));
vi.mock('./cardImage', async (orig) => ({
  ...(await orig<typeof import('./cardImage')>()),
  cardToPng: () => png.fn(),
}));

function Probe() {
  const loc = useLocation();
  return (
    <div data-testid="probe">
      {loc.pathname}
      {loc.search}
    </div>
  );
}

function renderAt(url: string) {
  return render(
    <MemoryRouter initialEntries={[url]}>
      <Routes>
        <Route path="/complete" element={<CompleteScreen />} />
        <Route path="*" element={<Probe />} />
      </Routes>
    </MemoryRouter>,
  );
}

// 2026-12-07 23:30 UTC = 서울 12월 8일 08:30
const LAST = Date.UTC(2026, 11, 7, 23, 30);
const ALL_DOWN = { ssd: LAST - 3000, eun: LAST, mus: LAST - 2000, gwc: LAST - 1000 };

let created: string[];
let revoked: string[];
beforeEach(() => {
  useAppStore.setState({ lang: 'en', stamps: {} });
  png.fn.mockReset();
  created = [];
  revoked = [];
  let n = 0;
  URL.createObjectURL = vi.fn(() => {
    const u = ['blob:card', ++n].join('-');
    created.push(u);
    return u;
  });
  URL.revokeObjectURL = vi.fn((u: string) => void revoked.push(u));
});
afterEach(() => useAppStore.setState({ lang: null, stamps: {} }));

describe('S14 완주 주소 (T6.24c)', () => {
  it('c 없음·모르는 코스 → 기본 코스 완주 주소로 → 미완주면 그 코스 화면', () => {
    renderAt('/complete');
    expect(screen.getByTestId('probe')).toHaveTextContent(/^\/course$/);
  });

  it('모르는 c + 기본 코스 완주 → 기본 코스 완주 화면', () => {
    useAppStore.setState({ stamps: ALL_DOWN });
    renderAt('/complete?c=nope');
    expect(screen.getByTestId('screen-complete')).toBeInTheDocument();
  });

  it('시장 코스 미완주 → /course?c=jungang-market', () => {
    useAppStore.setState({ stamps: { ...ALL_DOWN, sy: 1 } });
    renderAt('/complete?c=jungang-market');
    expect(screen.getByTestId('probe')).toHaveTextContent('/course?c=jungang-market');
  });
});

describe('S14 완주 화면', () => {
  it('제목·n개·완주일(서울 날짜, 최댓값)·카드 그림(img 이름)', () => {
    useAppStore.setState({ stamps: ALL_DOWN });
    renderAt('/complete?c=downtown-halfday');
    expect(screen.getByRole('heading', { name: 'Course complete!', level: 2 })).toBeInTheDocument();
    expect(screen.getByTestId('complete-date')).toHaveTextContent('Completed on December 8, 2026');
    const card = screen.getByRole('img', { name: /^Completion card for / });
    expect(card.querySelectorAll('svg.pinyang-stamp')).toHaveLength(4);
  });

  it('이미지 만들기 → 미리보기 img + 내려받기(a[download]) + 길게 눌러 저장 안내, 떠나면 주소 해제', async () => {
    useAppStore.setState({ stamps: ALL_DOWN });
    png.fn.mockResolvedValue(new Blob(['x'], { type: 'image/png' }));
    const { unmount } = renderAt('/complete?c=downtown-halfday');
    await act(async () => fireEvent.click(screen.getByTestId('complete-make')));
    const img = screen.getByTestId('complete-png');
    expect(img).toHaveAttribute('src', 'blob:card-1');
    expect(img).toHaveAccessibleName(/^Completion card for /);
    const dl = screen.getByTestId('complete-download');
    expect(dl).toHaveAttribute('href', 'blob:card-1');
    expect(dl.getAttribute('download')).toMatch(/^edulleo-downtown-halfday-complete\.png$/);
    expect(screen.getByTestId('complete-hint')).toHaveTextContent('press and hold');
    // 카드 svg는 숨김(같은 이름의 img 하나만 보임)
    expect(screen.getAllByRole('img', { name: /^Completion card for / })).toHaveLength(1);
    unmount();
    expect(revoked).toEqual(['blob:card-1']);
  });

  it('다 만들면 초점 = 내려받기, 상태 영역 알림 (R1 M-3)', async () => {
    useAppStore.setState({ stamps: ALL_DOWN });
    let done!: (b: Blob) => void;
    png.fn.mockReturnValue(new Promise<Blob>((r) => (done = r)));
    renderAt('/complete?c=downtown-halfday');
    const make = screen.getByTestId('complete-make');
    make.focus();
    fireEvent.click(make);
    expect(screen.getByRole('status')).toHaveTextContent('Making the image');
    expect(make).toBeDisabled();
    await act(async () => done(new Blob(['x'])));
    expect(screen.getByRole('status')).toHaveTextContent('Image ready');
    expect(document.activeElement).toBe(screen.getByTestId('complete-download'));
  });

  it('만드는 동안 사용자가 다른 버튼으로 초점을 옮기면 그대로 둠 (R2 M-2)', async () => {
    useAppStore.setState({ stamps: ALL_DOWN });
    let done!: (b: Blob) => void;
    png.fn.mockReturnValue(new Promise<Blob>((r) => (done = r)));
    renderAt('/complete?c=downtown-halfday');
    const make = screen.getByTestId('complete-make');
    make.focus();
    fireEvent.click(make);
    const back = screen.getByTestId('complete-back');
    back.focus();
    await act(async () => done(new Blob(['x'])));
    expect(screen.getByRole('status')).toHaveTextContent('Image ready');
    expect(document.activeElement).toBe(back);
  });

  it('만드는 중에 떠나면 이미지 주소를 만들지 않음 (R1 M-1)', async () => {
    useAppStore.setState({ stamps: ALL_DOWN });
    let done!: (b: Blob) => void;
    png.fn.mockReturnValue(new Promise<Blob>((r) => (done = r)));
    const { unmount } = renderAt('/complete?c=downtown-halfday');
    fireEvent.click(screen.getByTestId('complete-make'));
    unmount();
    await act(async () => done(new Blob(['x'])));
    expect(created).toEqual([]);
  });

  it('저장 안내 + 메모리 저장 경고 자리 (R1 M-4)', () => {
    useAppStore.setState({ stamps: ALL_DOWN });
    renderAt('/complete?c=downtown-halfday');
    expect(screen.getByTestId('complete-storage-note')).toHaveTextContent('Images you saved stay');
  });

  it('만들기 실패 → 안내(alert), 다시 시도 가능', async () => {
    useAppStore.setState({ stamps: ALL_DOWN });
    png.fn.mockRejectedValue(new Error('x'));
    renderAt('/complete?c=downtown-halfday');
    await act(async () => fireEvent.click(screen.getByTestId('complete-make')));
    expect(screen.getByRole('alert')).toHaveTextContent('Couldn’t make the image');
    expect(screen.getByTestId('complete-make')).toBeEnabled();
  });

  it('코스로 돌아가기', () => {
    useAppStore.setState({ stamps: ALL_DOWN, lang: 'ja' });
    renderAt('/complete?c=downtown-halfday');
    expect(screen.getByTestId('complete-date')).toHaveTextContent('2026年12月8日');
    fireEvent.click(screen.getByTestId('complete-back'));
    expect(screen.getByTestId('probe')).toHaveTextContent(/^\/course$/);
  });
});

describe('카드 이미지 도우미', () => {
  it('var(--x, 대체값)는 실제 값 → 없으면 대체값 → 둘 다 없으면 빈 값', () => {
    const svg = '<path fill="var(--blue, #1E5BD8)"/><text font-family="var(--sans-ja)"/>';
    expect(inlineCssVars(svg)).toBe('<path fill="#1E5BD8"/><text font-family=""/>');
    expect(inlineCssVars(svg, (n) => (n === '--sans-ja' ? " 'A', sans-serif" : ''))).toBe(
      '<path fill="#1E5BD8"/><text font-family="\'A\', sans-serif"/>',
    );
  });

  it('내보낸 SVG: 색·글꼴 var()가 모두 값으로(영어 글꼴도 비지 않음), 크기 720×960 (R1 M-2·L-7)', () => {
    useAppStore.setState({ stamps: ALL_DOWN, lang: 'en' });
    renderAt('/complete?c=downtown-halfday');
    const out = serializeCard(screen.getByTestId('complete-card') as unknown as SVGSVGElement);
    expect(out).not.toContain('var(');
    expect(out).toMatch(/font-family="[^"]+"/);
    expect(out).toContain('width="720"');
    expect(out).toContain('height="960"');
    expect(out).not.toContain('style=');
  });

  it('완주일은 서울 날짜, 언어별 형식', () => {
    expect(completeDate(LAST, 'en')).toBe('December 8, 2026');
    expect(completeDate(LAST, 'zh')).toBe('2026年12月8日');
  });
});
