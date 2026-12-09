import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import App from '../../App';
import { ARRIVED_NEXT_MS, MIN_AWAY_MS } from '../../domain/return';
import { resetNoVoiceNotice } from '../../flow/useTalk';
import { resetVoiceFlow, setVoice } from '../../flow/voice';
import { joinSentences, line, ui } from '../../script';
import { chatStore } from '../../store/chatStore';
import { fakeVoice } from '../../test/fakeVoice';

const SSD = { lat: 36.3277, lng: 127.4273 };
const say = (key: Parameters<typeof line>[1], place: string) =>
  joinSentences('en', line('en', key, { place }));
const SSD_NAME = 'Sungsimdang Main Store';

/** 권한·위치 가짜. answer를 부르면 그때 위치 응답 */
function fakeGeo(permission: PermissionState | 'unsupported') {
  let answer: ((lat: number, lng: number, acc: number) => void) | null = null;
  const getCurrentPosition = vi.fn((ok: PositionCallback) => {
    answer = (lat, lng, accuracy) =>
      ok({ coords: { latitude: lat, longitude: lng, accuracy } } as GeolocationPosition);
  });
  Object.defineProperty(navigator, 'geolocation', {
    value: { getCurrentPosition },
    configurable: true,
  });
  Object.defineProperty(navigator, 'permissions', {
    value:
      permission === 'unsupported'
        ? undefined
        : { query: async () => ({ state: permission }) as PermissionStatus },
    configurable: true,
  });
  return {
    getCurrentPosition,
    respond: async (lat: number, lng: number, acc: number) => {
      await waitFor(() => expect(answer).not.toBeNull());
      await act(async () => {
        answer!(lat, lng, acc);
        await Promise.resolve();
      });
    },
  };
}

beforeEach(() => {
  resetVoiceFlow();
  resetNoVoiceNotice();
  chatStore.getState().startOver();
  chatStore.getState().chooseLang('en');
  window.location.hash = '';
});
afterEach(() => {
  setVoice(null);
  vi.useRealTimers();
});

function openArrive(placeId = 'ssd') {
  fakeVoice();
  chatStore.getState().openPending(placeId);
  chatStore.getState().handlePending();
  window.location.hash = `#/arrive/${placeId}`;
  render(<App />);
}

describe('C6 도착 확인', () => {
  it.each(['prompt', 'denied', 'unsupported'] as const)(
    '권한 %s → 위치 요청 0회, 바로 질문',
    async (perm) => {
      const g = fakeGeo(perm);
      openArrive();
      expect(await screen.findByText(say('didArrive', SSD_NAME))).toBeInTheDocument();
      await act(async () => {
        await new Promise((r) => setTimeout(r, 20));
      });
      expect(g.getCurrentPosition).not.toHaveBeenCalled();
      expect(screen.getByRole('button', { name: ui('en', 'imHere') })).toBeInTheDocument();
      expect(screen.getByRole('link', { name: ui('en', 'notYet') })).toBeInTheDocument();
      expect(
        screen.getByRole('button', { name: ui('en', 'chooseAnotherStop') }),
      ).toBeInTheDocument();
    },
  );

  it('granted·가깝고 정확함 → "You made it" → 1.5초 뒤 C7(주문 가능), 다녀옴·기록 지움', async () => {
    const g = fakeGeo('granted');
    openArrive();
    await g.respond(SSD.lat, SSD.lng, 15);
    expect(await screen.findByText(say('madeIt', SSD_NAME))).toBeInTheDocument();
    expect(window.location.hash).toBe('#/arrive/ssd');
    await waitFor(() => expect(window.location.hash).toBe('#/order/ssd'), {
      timeout: ARRIVED_NEXT_MS + 1000,
    });
    expect(chatStore.getState().visited).toContain('ssd');
    expect(chatStore.getState().pending).toBeNull();
  });

  it('주문할 수 없는 곳(거리)은 C7b로', async () => {
    const g = fakeGeo('granted');
    openArrive('eun');
    await g.respond(36.3289, 127.4262, 10);
    await waitFor(() => expect(window.location.hash).toBe('#/place/eun'), {
      timeout: ARRIVED_NEXT_MS + 1000,
    });
  });

  it('정확도 낮음(80m) → 질문 그대로', async () => {
    const g = fakeGeo('granted');
    openArrive();
    await g.respond(SSD.lat, SSD.lng, 80);
    expect(screen.getByText(say('didArrive', SSD_NAME))).toBeInTheDocument();
    expect(screen.queryByText(say('madeIt', SSD_NAME))).toBeNull();
  });

  it('[Not here yet?] → 질문(자동으로 넘어가지 않음)', async () => {
    const g = fakeGeo('granted');
    openArrive();
    await g.respond(SSD.lat, SSD.lng, 10);
    fireEvent.click(await screen.findByRole('button', { name: ui('en', 'notHereYet') }));
    expect(await screen.findByText(say('didArrive', SSD_NAME))).toBeInTheDocument();
    await act(async () => {
      await new Promise((r) => setTimeout(r, ARRIVED_NEXT_MS + 100));
    });
    expect(window.location.hash).toBe('#/arrive/ssd');
  });

  it('버튼을 누른 뒤 늦게 온 위치 응답은 버림', async () => {
    const g = fakeGeo('granted');
    openArrive();
    await waitFor(() => expect(g.getCurrentPosition).toHaveBeenCalled());
    fireEvent.click(screen.getByRole('link', { name: ui('en', 'notYet') }));
    await g.respond(SSD.lat, SSD.lng, 10);
    expect(screen.queryByText(say('madeIt', SSD_NAME))).toBeNull();
  });

  it("[I'm here!] → 다녀옴 + C7", async () => {
    fakeGeo('prompt');
    openArrive('sy');
    fireEvent.click(await screen.findByRole('button', { name: ui('en', 'imHere') }));
    await waitFor(() => expect(window.location.hash).toBe('#/order/sy'));
    expect(chatStore.getState().visited).toEqual(['sy']);
    expect(chatStore.getState().pending).toBeNull();
  });

  it('[Not yet] → 새 가는 중 기록(handledAt 없음) + 네이버 링크', async () => {
    fakeGeo('prompt');
    openArrive();
    const a = await screen.findByRole('link', { name: ui('en', 'notYet') });
    expect(a.getAttribute('href')).toMatch(/^https:\/\/map\.naver\.com\/p\/directions\/-\//);
    fireEvent.click(a);
    const p = chatStore.getState().pending!;
    expect(p.placeId).toBe('ssd');
    expect(p.handledAt).toBeUndefined();
  });

  it('[Choose another stop] → 기록 지우고 C4', async () => {
    fakeGeo('prompt');
    openArrive('gc');
    fireEvent.click(await screen.findByRole('button', { name: ui('en', 'chooseAnotherStop') }));
    await waitFor(() => expect(window.location.hash).toBe('#/course/jungang-market/map'));
    expect(chatStore.getState().pending).toBeNull();
  });
});

describe('돌아옴 → C6 (앱 전체)', () => {
  it('첫 실행에 5초 넘은 기록이 있으면 C6', async () => {
    fakeGeo('prompt');
    fakeVoice();
    const now = Date.now();
    vi.spyOn(Date, 'now').mockReturnValue(now - MIN_AWAY_MS - 10);
    chatStore.getState().openPending('ssd');
    vi.mocked(Date.now).mockRestore();
    window.location.hash = '#/go/ssd';
    render(<App />);
    await waitFor(() => expect(window.location.hash).toBe('#/arrive/ssd'));
  });

  it('visibilitychange + pageshow가 함께 와도 C6은 한 번(handledAt)', async () => {
    fakeGeo('prompt');
    fakeVoice();
    window.location.hash = '#/go/ssd';
    render(<App />);
    fireEvent.click(await screen.findByRole('link', { name: ui('en', 'openNaver') }));
    const opened = chatStore.getState().pending!.openedAt;
    vi.spyOn(Date, 'now').mockReturnValue(opened + MIN_AWAY_MS + 1000);
    act(() => {
      document.dispatchEvent(new Event('visibilitychange'));
      window.dispatchEvent(new Event('pageshow'));
    });
    await waitFor(() => expect(window.location.hash).toBe('#/arrive/ssd'));
    expect(chatStore.getState().pending?.handledAt).toBeDefined();
    vi.mocked(Date.now).mockRestore();
  });

  it("5초 안에 돌아오면 무시 — C5의 [I'm back]으로 직접 C6", async () => {
    fakeGeo('prompt');
    fakeVoice();
    window.location.hash = '#/go/ssd';
    render(<App />);
    expect(screen.queryByRole('button', { name: ui('en', 'imBack') })).toBeNull();
    fireEvent.click(await screen.findByRole('link', { name: ui('en', 'openNaver') }));
    act(() => void document.dispatchEvent(new Event('visibilitychange')));
    expect(window.location.hash).toBe('#/go/ssd');
    fireEvent.click(screen.getByRole('button', { name: ui('en', 'imBack') }));
    await waitFor(() => expect(window.location.hash).toBe('#/arrive/ssd'));
  });
});

describe('CH3.4 R1 보완', () => {
  it('5초 안에 돌아온 뒤 화면만 옮기면 C6으로 가지 않음(화면 이동은 복귀가 아님)', async () => {
    fakeGeo('prompt');
    fakeVoice();
    window.location.hash = '#/go/ssd';
    render(<App />);
    fireEvent.click(await screen.findByRole('link', { name: ui('en', 'openNaver') }));
    act(() => void document.dispatchEvent(new Event('visibilitychange'))); // 5초 안
    const opened = chatStore.getState().pending!.openedAt;
    vi.spyOn(Date, 'now').mockReturnValue(opened + 60_000);
    fireEvent.click(screen.getByRole('button', { name: ui('en', 'chooseAnother') }));
    await waitFor(() => expect(window.location.hash).toBe('#/course/downtown-halfday/map'));
    await act(async () => {
      await new Promise((r) => setTimeout(r, 30));
    });
    expect(window.location.hash).toBe('#/course/downtown-halfday/map');
    vi.mocked(Date.now).mockRestore();
  });

  it("처리된 기록이면 C5에 [I'm back]이 없음", async () => {
    fakeGeo('prompt');
    fakeVoice();
    chatStore.getState().openPending('ssd');
    chatStore.getState().handlePending();
    window.location.hash = '#/go/ssd';
    render(<App />);
    await screen.findByRole('link', { name: ui('en', 'openNaver') });
    expect(screen.queryByRole('button', { name: ui('en', 'imBack') })).toBeNull();
  });

  it('말로 "yes" → 도착 처리, "no" → 지도 다시 열기 링크 강조·초점', async () => {
    fakeGeo('prompt');
    const v = fakeVoice();
    chatStore.getState().openPending('ssd');
    chatStore.getState().handlePending();
    window.location.hash = '#/arrive/ssd';
    const r = render(<App />);
    fireEvent.click(await screen.findByRole('button', { name: /Say it/ }));
    await act(async () => {
      v.listens[0].resolve({ kind: 'heard', texts: ['not yet'] });
      await Promise.resolve();
    });
    const link = screen.getByRole('link', { name: ui('en', 'notYet') });
    expect(link).toHaveClass('primary');
    expect(link).toHaveFocus();
    expect(window.location.hash).toBe('#/arrive/ssd');
    fireEvent.click(screen.getByRole('button', { name: /Say it/ }));
    await act(async () => {
      v.listens[1].resolve({ kind: 'heard', texts: ["yes I'm here"] });
      await Promise.resolve();
    });
    await waitFor(() => expect(window.location.hash).toBe('#/order/ssd'));
    expect(chatStore.getState().visited).toContain('ssd');
    r.unmount();
  });

  it('자동 도착 중 마이크를 켜면 이동 취소·이후 위치 응답 무시 → 말로 "no" 반영', async () => {
    const g = fakeGeo('granted');
    const v = fakeVoice();
    chatStore.getState().openPending('ssd');
    chatStore.getState().handlePending();
    window.location.hash = '#/arrive/ssd';
    render(<App />);
    await g.respond(SSD.lat, SSD.lng, 10);
    expect(await screen.findByText(say('madeIt', SSD_NAME))).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: /Say it/ }));
    const spoken = v.calls.length;
    await act(async () => {
      await new Promise((r) => setTimeout(r, ARRIVED_NEXT_MS + 100));
    });
    expect(window.location.hash).toBe('#/arrive/ssd');
    // 듣는 동안 말풍선은 그대로, 음성도 다시 나오지 않음
    expect(screen.getByText(say('madeIt', SSD_NAME))).toBeInTheDocument();
    expect(v.calls.length).toBe(spoken);
    await act(async () => {
      v.listens[0].resolve({ kind: 'heard', texts: ['no'] });
      await Promise.resolve();
    });
    expect(screen.getByRole('link', { name: ui('en', 'notYet') })).toHaveClass('primary');
    expect(chatStore.getState().visited).toEqual([]);
  });

  it('Not yet → 지도에서 돌아와 같은 주소 C6 → 새로 측정, 이전 응답은 무시', async () => {
    const g = fakeGeo('granted');
    openArrive();
    await waitFor(() => expect(g.getCurrentPosition).toHaveBeenCalledTimes(1));
    const first = g.getCurrentPosition.mock.calls[0][0];
    fireEvent.click(screen.getByRole('link', { name: ui('en', 'notYet') }));
    const opened = chatStore.getState().pending!.openedAt;
    vi.spyOn(Date, 'now').mockReturnValue(opened + MIN_AWAY_MS + 1);
    act(() => void document.dispatchEvent(new Event('visibilitychange')));
    await waitFor(() => expect(g.getCurrentPosition).toHaveBeenCalledTimes(2));
    vi.mocked(Date.now).mockRestore();
    // 이전 요청의 응답(가까움)이 늦게 와도 무시
    await act(async () => {
      first({
        coords: { latitude: SSD.lat, longitude: SSD.lng, accuracy: 5 },
      } as GeolocationPosition);
      await Promise.resolve();
    });
    expect(screen.queryByText(say('madeIt', SSD_NAME))).toBeNull();
    // 새 요청의 응답은 반영
    await g.respond(SSD.lat, SSD.lng, 5);
    expect(await screen.findByText(say('madeIt', SSD_NAME))).toBeInTheDocument();
  });

  it('화면을 떠난 뒤 온 응답은 무시', async () => {
    const g = fakeGeo('granted');
    openArrive();
    await waitFor(() => expect(g.getCurrentPosition).toHaveBeenCalled());
    act(() => void (window.location.hash = '#/course/downtown-halfday/map'));
    await screen.findByText(joinSentences('en', line('en', 'whereFirst')));
    await g.respond(SSD.lat, SSD.lng, 5);
    await act(async () => {
      await new Promise((r) => setTimeout(r, ARRIVED_NEXT_MS + 100));
    });
    expect(window.location.hash).toBe('#/course/downtown-halfday/map');
    expect(chatStore.getState().visited).toEqual([]);
  });
});
