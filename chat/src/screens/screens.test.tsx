import { StrictMode } from 'react';
import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import App from '../App';
import { DEMO_POS, resetLocation } from '../domain/location';
import { resetNoVoiceNotice } from '../flow/useTalk';
import { resetVoiceFlow, setVoice } from '../flow/voice';
import { joinSentences, line, ui } from '../script';
import { chatStore } from '../store/chatStore';
import { fakeVoice } from '../test/fakeVoice';
import { GREET_NEXT_MS } from './common';

const WEST = { lat: 36.3273, lng: 127.3961 };
const SEOUL = { lat: 37.5665, lng: 126.978 };

/** navigator.geolocation 가짜: 다음 요청에 줄 답 */
function geoAnswer(a: { lat: number; lng: number } | 'denied' | 'none') {
  const getCurrentPosition = vi.fn((ok: PositionCallback, err: PositionErrorCallback) => {
    if (a === 'none') return;
    if (a === 'denied') err({ code: 1 } as GeolocationPositionError);
    else ok({ coords: { latitude: a.lat, longitude: a.lng } } as GeolocationPosition);
  });
  Object.defineProperty(navigator, 'geolocation', {
    value: { getCurrentPosition },
    configurable: true,
  });
  return getCurrentPosition;
}

const bubble = () => document.querySelector('.bubble-text') as HTMLElement;
const say = (lang: Parameters<typeof line>[0], key: Parameters<typeof line>[1], vars?: object) =>
  joinSentences(lang, line(lang, key, vars as never));

beforeEach(() => {
  resetVoiceFlow();
  resetNoVoiceNotice();
  resetLocation();
  chatStore.getState().startOver();
  window.location.hash = '';
});
afterEach(() => {
  setVoice(null);
  vi.useRealTimers();
});

describe('C0 언어 고르기', () => {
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

  it('누른 그 순간 인사 음성 시작 → C1이 이어받음(두 번 말하지 않음)', async () => {
    const v = fakeVoice();
    render(<App />);
    fireEvent.click(await screen.findByRole('button', { name: 'English' }));
    // 클릭 처리 안에서 이미 speak (iOS 사용자 동작)
    expect(v.speech.speak).toHaveBeenCalledTimes(1);
    expect(v.last().lines).toEqual(line('en', 'greet'));
    expect(chatStore.getState().lang).toBe('en');
    await waitFor(() => expect(window.location.hash).toBe('#/hello'));
    expect(bubble()).toHaveTextContent(say('en', 'greet'));
    expect(v.speech.speak).toHaveBeenCalledTimes(1);
  });

  it('소리를 꺼 두었으면 누를 때 말하지 않고, C1은 자막만 + [Next]', async () => {
    const v = fakeVoice();
    chatStore.getState().setSoundOn(false);
    render(<App />);
    fireEvent.click(await screen.findByRole('button', { name: '한국어' }));
    await waitFor(() => expect(window.location.hash).toBe('#/hello'));
    expect(v.speech.speak).not.toHaveBeenCalled();
    expect(bubble()).toHaveTextContent(say('ko', 'greet'));
    expect(screen.getAllByRole('button', { name: ui('ko', 'next') })).toHaveLength(1);
  });
});

describe('C1 인사', () => {
  it('음성이 정상으로 끝나면 1초 뒤 C2', async () => {
    const v = fakeVoice();
    chatStore.getState().chooseLang('en');
    window.location.hash = '#/hello';
    render(<App />);
    await screen.findByText(say('en', 'greet'));
    vi.useFakeTimers();
    await v.finish('done');
    act(() => void vi.advanceTimersByTime(GREET_NEXT_MS - 10));
    expect(window.location.hash).toBe('#/hello');
    act(() => void vi.advanceTimersByTime(20));
    expect(window.location.hash).toBe('#/near');
  });

  it('음성 실패면 넘어가지 않고 [Play again][Next] — Next는 바로 C2', async () => {
    const v = fakeVoice();
    chatStore.getState().chooseLang('en');
    window.location.hash = '#/hello';
    render(<App />);
    await screen.findByText(say('en', 'greet'));
    await v.finish('fail');
    expect(screen.getByRole('button', { name: ui('en', 'playAgain') })).toBeInTheDocument();
    const nexts = screen.getAllByRole('button', { name: ui('en', 'next') });
    expect(nexts).toHaveLength(1);
    fireEvent.click(nexts[0]);
    await waitFor(() => expect(window.location.hash).toBe('#/near'));
  });

  it('말하는 중에도 [Next]가 있고 누르면 바로 C2(음성 멈춤)', async () => {
    const v = fakeVoice();
    chatStore.getState().chooseLang('en');
    window.location.hash = '#/hello';
    render(<App />);
    fireEvent.click(await screen.findByRole('button', { name: ui('en', 'next') }));
    await waitFor(() => expect(window.location.hash).toBe('#/near'));
    expect(v.calls[0]).toBeDefined();
  });
});

describe('C2 위치·코스 묻기', () => {
  async function openNear(lang: 'en' | 'ko' = 'en') {
    const v = fakeVoice();
    chatStore.getState().chooseLang(lang);
    window.location.hash = '#/near';
    render(<App />);
    await screen.findByText(say(lang, 'askLocation'));
    return v;
  }
  const cards = () =>
    [...document.querySelectorAll('.course-card .course-name')].map((e) => e.textContent);

  it('묻기 전에는 위치를 요청하지 않음', async () => {
    const g = geoAnswer(WEST);
    await openNear();
    expect(g).not.toHaveBeenCalled();
    expect(screen.queryByText(ui('en', 'demoLocation'))).toBeNull();
  });

  it('거절 → "No problem!" + 전체 코스(데이터 순), 다시 묻지 않음', async () => {
    geoAnswer('denied');
    await openNear();
    fireEvent.click(screen.getByRole('button', { name: ui('en', 'useLocation') }));
    expect(await screen.findByText(say('en', 'allCourses'))).toBeInTheDocument();
    expect(cards()).toEqual(['Old Downtown Half-day', 'Jungang Market Food Walk']);
    expect(screen.queryByRole('button', { name: ui('en', 'useLocation') })).toBeNull();
    expect(document.querySelector('.course-start')).toBeNull();
  });

  it('Show all courses → 전체 코스, 위치 요청 없음', async () => {
    const g = geoAnswer(WEST);
    await openNear();
    fireEvent.click(screen.getByRole('button', { name: ui('en', 'showAllCourses') }));
    expect(await screen.findByText(say('en', 'allCourses'))).toBeInTheDocument();
    expect(g).not.toHaveBeenCalled();
  });

  it('하나만 가까움 → 단수 문장, 가까운 카드에만 출발점까지 시간, 나머지는 "A bit farther"', async () => {
    geoAnswer(WEST);
    await openNear();
    fireEvent.click(screen.getByRole('button', { name: ui('en', 'useLocation') }));
    expect(await screen.findByText(say('en', 'nearOne'))).toBeInTheDocument();
    expect(cards()).toEqual(['Old Downtown Half-day', 'Jungang Market Food Walk']);
    expect(screen.getByText(ui('en', 'aBitFarther'))).toBeInTheDocument();
    expect(document.querySelectorAll('.course-start')).toHaveLength(1);
    expect(document.querySelector('.course-card')).toHaveTextContent(/to the start/);
  });

  it('모두 멂 → 먼 문장 + [Pretend] → 대전역 기준 "2 courses near you" + Demo location 알약', async () => {
    geoAnswer(SEOUL);
    await openNear();
    fireEvent.click(screen.getByRole('button', { name: ui('en', 'useLocation') }));
    expect(await screen.findByText(say('en', 'far'))).toBeInTheDocument();
    expect(cards()).toHaveLength(2);
    expect(screen.queryByText(ui('en', 'demoLocation'))).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: ui('en', 'pretendDaejeon') }));
    expect(await screen.findByText(say('en', 'nearMany', { n: 2 }))).toBeInTheDocument();
    expect(screen.getByText(ui('en', 'demoLocation'))).toBeInTheDocument();
    expect(document.querySelectorAll('.course-start')).toHaveLength(2);
    expect(screen.queryByText(ui('en', 'aBitFarther'))).toBeNull();
  });

  it('응답이 없으면 10초 뒤 전체 코스', async () => {
    geoAnswer('none');
    await openNear();
    vi.useFakeTimers();
    fireEvent.click(screen.getByRole('button', { name: ui('en', 'useLocation') }));
    expect(screen.getByRole('button', { name: ui('en', 'useLocation') })).toBeDisabled();
    await act(async () => {
      vi.advanceTimersByTime(10_000);
      await Promise.resolve();
    });
    expect(screen.getByText(say('en', 'allCourses'))).toBeInTheDocument();
  });

  it('코스 카드 → 코스 저장 + C3', async () => {
    geoAnswer('denied');
    await openNear();
    fireEvent.click(screen.getByRole('button', { name: ui('en', 'showAllCourses') }));
    fireEvent.click(await screen.findByRole('button', { name: /Jungang Market/ }));
    await waitFor(() => expect(window.location.hash).toBe('#/course/jungang-market/intro'));
    expect(chatStore.getState().courseId).toBe('jungang-market');
  });

  it('카드 내용: 정류장 수·거리·시간(한국어)', async () => {
    await openNear('ko');
    fireEvent.click(screen.getByRole('button', { name: ui('ko', 'showAllCourses') }));
    const first = (await screen.findAllByRole('button', { name: /곳/ }))[0];
    expect(first).toHaveTextContent(ui('ko', 'stopsCount', { n: 4 }));
    expect(first).toHaveTextContent(ui('ko', 'distanceKm', { km: 2.2 }));
    expect(first).toHaveTextContent(ui('ko', 'durationHours', { h: 3 }));
  });

  it('말로 고르기: 보이는 순서가 번호', async () => {
    const v = await openNear();
    fireEvent.click(screen.getByRole('button', { name: ui('en', 'showAllCourses') }));
    await screen.findByText(say('en', 'allCourses'));
    fireEvent.click(screen.getByRole('button', { name: /Say it/ }));
    await act(async () => {
      v.listens[0].resolve({ kind: 'heard', texts: ['the second one'] });
      await Promise.resolve();
    });
    await waitFor(() => expect(window.location.hash).toBe('#/course/jungang-market/intro'));
  });

  it('?demo=1이면 묻지 않고 대전역 기준 결과 + 알약', async () => {
    const g = geoAnswer(SEOUL);
    fakeVoice();
    chatStore.getState().chooseLang('en');
    window.location.hash = '#/near?demo=1';
    render(<App />);
    expect(await screen.findByText(ui('en', 'demoLocation'))).toBeInTheDocument();
    expect(await screen.findByText(say('en', 'nearMany', { n: 2 }))).toBeInTheDocument();
    expect(g).not.toHaveBeenCalled();
    expect(DEMO_POS).toEqual({ lat: 36.3315, lng: 127.4325 });
  });
});

describe('CH3.1 R1 보완', () => {
  it('StrictMode에서도 위치 결과가 반영됨', async () => {
    geoAnswer(WEST);
    fakeVoice();
    chatStore.getState().chooseLang('en');
    window.location.hash = '#/near';
    render(
      <StrictMode>
        <App />
      </StrictMode>,
    );
    fireEvent.click(await screen.findByRole('button', { name: ui('en', 'useLocation') }));
    expect(await screen.findByText(say('en', 'nearOne'))).toBeInTheDocument();
  });

  it('거절한 뒤 C2에 다시 와도 묻지 않음, ⋯ "위치 다시 시도"로만 다시 물음', async () => {
    const g = geoAnswer('denied');
    fakeVoice();
    chatStore.getState().chooseLang('en');
    window.location.hash = '#/near';
    const first = render(<App />);
    fireEvent.click(await screen.findByRole('button', { name: ui('en', 'useLocation') }));
    await screen.findByText(say('en', 'allCourses'));
    first.unmount();
    window.location.hash = '#/near';
    render(<App />);
    expect(await screen.findByText(say('en', 'allCourses'))).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: ui('en', 'useLocation') })).toBeNull();
    expect(g).toHaveBeenCalledTimes(1);
    fireEvent.click(screen.getByRole('button', { name: ui('en', 'more') }));
    fireEvent.click(screen.getByRole('button', { name: ui('en', 'useLocation') }));
    expect(await screen.findByText(say('en', 'askLocation'))).toBeInTheDocument();
    expect(g).toHaveBeenCalledTimes(1); // 다시 묻기만, 요청은 버튼을 눌러야
  });

  it('결과를 본 뒤 ?demo=1이 붙으면 대전역 기준으로 다시', async () => {
    geoAnswer(SEOUL);
    fakeVoice();
    chatStore.getState().chooseLang('en');
    window.location.hash = '#/near';
    render(<App />);
    fireEvent.click(await screen.findByRole('button', { name: ui('en', 'useLocation') }));
    await screen.findByText(say('en', 'far'));
    act(() => void (window.location.hash = '#/near?demo=1'));
    expect(await screen.findByText(say('en', 'nearMany', { n: 2 }))).toBeInTheDocument();
    expect(screen.getByText(ui('en', 'demoLocation'))).toBeInTheDocument();
  });

  it('위치를 기다리는 사이 시연 위치가 켜지면 늦은 실제 결과는 버림', async () => {
    let answer!: (lat: number, lng: number) => void;
    Object.defineProperty(navigator, 'geolocation', {
      value: {
        getCurrentPosition: (ok: PositionCallback) => {
          answer = (lat, lng) =>
            ok({ coords: { latitude: lat, longitude: lng } } as GeolocationPosition);
        },
      },
      configurable: true,
    });
    fakeVoice();
    chatStore.getState().chooseLang('en');
    window.location.hash = '#/near';
    render(<App />);
    fireEvent.click(await screen.findByRole('button', { name: ui('en', 'useLocation') }));
    act(() => void (window.location.hash = '#/near?demo=1'));
    expect(await screen.findByText(say('en', 'nearMany', { n: 2 }))).toBeInTheDocument();
    await act(async () => {
      answer(SEOUL.lat, SEOUL.lng);
      await Promise.resolve();
    });
    expect(screen.getByText(say('en', 'nearMany', { n: 2 }))).toBeInTheDocument();
    expect(screen.queryByText(say('en', 'far'))).toBeNull();
  });

  it('C1 자막만: 점프·손 흔들기 뒤에도 입이 계속 움직임', async () => {
    fakeVoice();
    chatStore.getState().chooseLang('en');
    chatStore.getState().setSoundOn(false);
    vi.useFakeTimers();
    window.location.hash = '#/hello';
    render(<App />);
    const mouthOf = () => document.querySelector('.pinyang')?.getAttribute('data-mouth');
    const seen = new Set<string | null | undefined>();
    for (let t = 0; t < 2400; t += 75) {
      act(() => void vi.advanceTimersByTime(75));
      if (t > 1300) seen.add(mouthOf());
    }
    // 손 흔들기(1.2초) 뒤에도 입 모양이 바뀜
    expect(seen.size).toBeGreaterThan(1);
  });
});
