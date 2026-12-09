import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import App from '../../App';
import { resetNoVoiceNotice } from '../../flow/useTalk';
import { resetVoiceFlow, setVoice } from '../../flow/voice';
import { joinSentences, line, ui } from '../../script';
import { getBundle } from '../../shared/data';
import { chatStore } from '../../store/chatStore';
import { fakeVoice } from '../../test/fakeVoice';

const say = (key: Parameters<typeof line>[1], vars?: Record<string, string | number>) =>
  joinSentences('en', line('en', key, vars));
const setOnline = (v: boolean) =>
  Object.defineProperty(navigator, 'onLine', { value: v, configurable: true });

beforeEach(() => {
  resetVoiceFlow();
  resetNoVoiceNotice();
  chatStore.getState().startOver();
  chatStore.getState().chooseLang('en');
  window.location.hash = '';
  setOnline(true);
});
afterEach(() => {
  setVoice(null);
  setOnline(true);
});

function openMap(courseId = 'downtown-halfday') {
  const v = fakeVoice();
  window.location.hash = `#/course/${courseId}/map`;
  render(<App />);
  return v;
}

describe('C4 지도 + 목적지 묻기', () => {
  it('처음: "Where shall we go first?" + 정류장 버튼 4개(번호·이름·도보 분), 1번 추천', async () => {
    openMap();
    expect(await screen.findByText(say('whereFirst'))).toBeInTheDocument();
    const b = getBundle('downtown-halfday')!;
    const btns = document.querySelectorAll('.stop-btn');
    expect(btns).toHaveLength(4);
    b.places.forEach((p, i) => {
      expect(btns[i]).toHaveTextContent(p.name.en);
      expect(btns[i]).toHaveTextContent(ui('en', 'walkMin', { min: p.walkMinFromPrev }));
      expect(btns[i]).toHaveAccessibleName(new RegExp(`Stop ${i + 1}`));
    });
    expect(btns[0]).toHaveClass('primary');
    expect(btns[1]).not.toHaveClass('primary');
  });

  it('다녀온 곳이 있으면 "Where next?", 다녀온 버튼에 ✓(지도 핀은 번호 그대로)', async () => {
    chatStore.getState().markVisited('ssd');
    openMap();
    expect(await screen.findByText(say('whereNext'))).toBeInTheDocument();
    const first = document.querySelectorAll('.stop-btn')[0];
    expect(first).toHaveTextContent('✓');
    expect(first).toHaveAccessibleName(new RegExp(ui('en', 'visited')));
    expect(first).not.toHaveClass('primary');
  });

  it('정류장 버튼 → C5 확인(바로 지도를 열지 않음)', async () => {
    openMap();
    fireEvent.click((await screen.findAllByRole('button', { name: /Stop 2/ }))[0]);
    await waitFor(() => expect(window.location.hash).toBe('#/go/eun'));
  });

  it('열 때 오프라인 → 약도 + 안내 줄 + 핀냥이 한 번 알린 뒤 질문, 마이크 숨김', async () => {
    setOnline(false);
    const v = openMap();
    expect(await screen.findByTestId('map-sketch')).toBeInTheDocument();
    expect(screen.getByRole('status')).toHaveTextContent(ui('en', 'mapFallback'));
    expect(screen.getByText(ui('en', 'sketchNote'))).toBeInTheDocument();
    expect(screen.getByTestId('map-route-source')).toHaveTextContent('OpenStreetMap');
    expect(await screen.findByText(say('sketchMap'))).toBeInTheDocument();
    await v.finish('done');
    expect(screen.getByText(say('whereFirst'))).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Say it/ })).toBeNull();
  });

  it('보는 중 offline 이벤트 → 약도로 바뀌고 유지, 약도 핀 Enter → C5', async () => {
    openMap('jungang-market');
    await screen.findByText(say('whereFirst'));
    expect(screen.queryByTestId('map-sketch')).toBeNull();
    act(() => {
      setOnline(false);
      window.dispatchEvent(new Event('offline'));
    });
    expect(await screen.findByTestId('map-sketch')).toBeInTheDocument();
    act(() => {
      setOnline(true);
      window.dispatchEvent(new Event('online'));
    });
    expect(screen.getByTestId('map-sketch')).toBeInTheDocument(); // 떠날 때까지 약도
    fireEvent.keyDown(screen.getByTestId('map-pin-gc'), { key: 'Enter' });
    await waitFor(() => expect(window.location.hash).toBe('#/go/gc'));
  });

  it('말로 고르기: "number three" → C5', async () => {
    const v = openMap();
    await screen.findByText(say('whereFirst'));
    fireEvent.click(screen.getByRole('button', { name: /Say it/ }));
    await act(async () => {
      v.listens[0].resolve({ kind: 'heard', texts: ['number three'] });
      await Promise.resolve();
    });
    await waitFor(() => expect(window.location.hash).toBe('#/go/mus'));
  });

  it('없는 코스 → C2', async () => {
    fakeVoice();
    window.location.hash = '#/course/nope/map';
    render(<App />);
    await waitFor(() => expect(window.location.hash).toBe('#/near'));
  });
});

describe('C5 확인 → 네이버 지도', () => {
  it('"Okay, stop 2, …" + 진짜 링크(새 탭·noopener, 네이버 도보 주소) → 누르면 가는 중 기록', async () => {
    fakeVoice();
    window.location.hash = '#/go/eun';
    render(<App />);
    const p = getBundle('downtown-halfday')!.places[1];
    expect(
      await screen.findByText(say('confirmStop', { n: 2, place: p.name.en })),
    ).toBeInTheDocument();
    const a = screen.getByRole('link', { name: ui('en', 'openNaver') });
    expect(a).toHaveAttribute('target', '_blank');
    expect(a.getAttribute('rel')).toContain('noopener');
    const href = a.getAttribute('href')!;
    expect(href).toBe(
      `https://map.naver.com/p/directions/-/${p.geo.lng},${p.geo.lat},${encodeURIComponent(p.nameKo)},,/-/walk`,
    );
    const before = Date.now();
    fireEvent.click(a);
    const pending = chatStore.getState().pending!;
    expect(pending.placeId).toBe('eun');
    expect(pending.openedAt).toBeGreaterThanOrEqual(before);
  });

  it('가운데 클릭으로 열어도 가는 중 기록', async () => {
    fakeVoice();
    window.location.hash = '#/go/sy';
    render(<App />);
    const a = await screen.findByRole('link', { name: ui('en', 'openNaver') });
    fireEvent(a, new MouseEvent('auxclick', { bubbles: true, button: 1 }));
    expect(chatStore.getState().pending?.placeId).toBe('sy');
  });

  it('[Choose another] → 그 코스의 C4', async () => {
    fakeVoice();
    window.location.hash = '#/go/hg';
    render(<App />);
    fireEvent.click(await screen.findByRole('button', { name: ui('en', 'chooseAnother') }));
    await waitFor(() => expect(window.location.hash).toBe('#/course/jungang-market/map'));
  });

  it('없는 장소 → C2', async () => {
    fakeVoice();
    window.location.hash = '#/go/nope';
    render(<App />);
    await waitFor(() => expect(window.location.hash).toBe('#/near'));
  });
});
