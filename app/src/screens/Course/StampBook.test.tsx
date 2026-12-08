import { fireEvent, render, screen, within } from '@testing-library/react';
import { MemoryRouter, Route, Routes, useLocation } from 'react-router-dom';
import { getBundle } from '../../data';
import { useAppStore } from '../../store/useAppStore';
import { StampBook } from './StampBook';

function Probe() {
  const loc = useLocation();
  return (
    <div data-testid="probe">
      {loc.pathname}
      {loc.search}
    </div>
  );
}

const down = getBundle('downtown-halfday')!;

function renderBook(mode: 'local' | 'memory' = 'local') {
  return render(
    <MemoryRouter initialEntries={['/course']}>
      <Routes>
        <Route
          path="/course"
          element={<StampBook courseId={down.course.id} stops={down.places} storageMode={mode} />}
        />
        <Route path="*" element={<Probe />} />
      </Routes>
    </MemoryRouter>,
  );
}

beforeEach(() => useAppStore.setState({ lang: 'en', stamps: {} }));
afterEach(() => useAppStore.setState({ lang: null, stamps: {} }));

describe('내 스탬프 (T6.24b)', () => {
  it('제목 + n / N, 칸은 정류장 순서 버튼(이름 = 번호·장소·상태), 안 받은 칸은 번호', () => {
    useAppStore.setState({ stamps: { eun: 5 } });
    renderBook();
    const book = screen.getByTestId('stampbook');
    expect(within(book).getByRole('heading', { name: /My stamps\s*1 \/ 4/ })).toBeInTheDocument();
    const cells = within(book).getAllByRole('button', { name: /^\d\. / });
    expect(cells.map((c) => c.getAttribute('aria-label'))).toEqual([
      `1. ${down.places[0].name.en} · Not yet`,
      `2. ${down.places[1].name.en} · Stamp collected`,
      `3. ${down.places[2].name.en} · Not yet`,
      `4. ${down.places[3].name.en} · Not yet`,
    ]);
    expect(cells[1].querySelector('svg.pinyang-stamp')).not.toBeNull();
    expect(cells[0]).toHaveTextContent('1');
    expect(within(book).queryByTestId('stampbook-see-card')).toBeNull();
    expect(screen.getByTestId('stampbook-note')).toHaveTextContent('only in this browser');
    expect(screen.queryByTestId('stampbook-memory')).toBeNull();
  });

  it('칸 누르면 그 장소로', () => {
    renderBook();
    fireEvent.click(screen.getByTestId('stamp-mus'));
    expect(screen.getByTestId('probe')).toHaveTextContent('/place/mus');
  });

  it('다른 코스 스탬프는 세지 않음, 다 모으면 완주 카드 보기 → /complete?c=', () => {
    useAppStore.setState({ stamps: { sy: 1, gc: 2 } });
    const { unmount } = renderBook();
    expect(screen.getByTestId('stampbook-count')).toHaveTextContent('0 / 4');
    unmount();
    useAppStore.setState({ stamps: { ssd: 1, eun: 2, mus: 3, gwc: 4 } });
    renderBook();
    fireEvent.click(screen.getByTestId('stampbook-see-card'));
    expect(screen.getByTestId('probe')).toHaveTextContent('/complete?c=downtown-halfday');
  });

  it('메모리 저장이면 사라질 수 있다는 안내', () => {
    renderBook('memory');
    expect(screen.getByTestId('stampbook-memory')).toHaveTextContent('close the app');
  });
});
