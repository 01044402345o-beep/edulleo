import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import App from '../../App';
import { ARRIVED_NEXT_MS, MIN_AWAY_MS } from '../../domain/return';
import { resetNoVoiceNotice } from '../../flow/useTalk';
import { resetVoiceFlow, setVoice } from '../../flow/voice';
import { joinSentences, line, ui } from '../../script';
import { chatStore } from '../../store/chatStore';
import { fakeVoice } from '../../test/fakeVoice';

const SHOP1 = { lat: 36.32962, lng: 127.43151 }; // 중앙로 코스 가게 1
const SSD = { lat: 36.32824, lng: 127.42835 }; // 중앙로 코스 1번 으능정이 거리
const say = (key: Parameters<typeof line>[1], place: string) =>
  joinSentences('en', line('en', key, { place }));
const SSD_NAME = 'Euneungjeongi Street';
const STOP = 'stop/jungangno/jungangno-1';
/** 대상 키 → 도착 확인 주소 */
const arriveHash = (key: string) => `#/arrive/${key}`;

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

function openArrive(key = STOP) {
  fakeVoice();
  chatStore.getState().openPending(key);
  chatStore.getState().handlePending();
  window.location.hash = arriveHash(key);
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

  it('granted·가깝고 정확함 → "You made it" → 1.5초 뒤 V6 주변 가게, 다녀옴·기록 지움', async () => {
    const g = fakeGeo('granted');
    openArrive();
    await g.respond(SSD.lat, SSD.lng, 15);
    expect(await screen.findByText(say('madeIt', SSD_NAME))).toBeInTheDocument();
    expect(window.location.hash).toBe(arriveHash(STOP));
    await waitFor(() => expect(window.location.hash).toBe('#/near/jungangno/jungangno-1'), {
      timeout: ARRIVED_NEXT_MS + 1000,
    });
    expect(chatStore.getState().visited).toContain(STOP);
    expect(chatStore.getState().pending).toBeNull();
  });

  it('가게 도착(V8) → V9 주문', async () => {
    const g = fakeGeo('granted');
    openArrive('shop/jungangno-shop1');
    await g.respond(SHOP1.lat, SHOP1.lng, 10);
    await waitFor(() => expect(window.location.hash).toBe('#/order/jungangno-shop1'), {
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
    expect(window.location.hash).toBe(arriveHash(STOP));
  });

  it('버튼을 누른 뒤 늦게 온 위치 응답은 버림', async () => {
    const g = fakeGeo('granted');
    openArrive();
    await waitFor(() => expect(g.getCurrentPosition).toHaveBeenCalled());
    fireEvent.click(screen.getByRole('link', { name: ui('en', 'notYet') }));
    await g.respond(SSD.lat, SSD.lng, 10);
    expect(screen.queryByText(say('madeIt', SSD_NAME))).toBeNull();
  });

  it("[I'm here!] → 다녀옴 + V9 (가게)", async () => {
    fakeGeo('prompt');
    openArrive('shop/jungangno-shop2');
    fireEvent.click(await screen.findByRole('button', { name: ui('en', 'imHere') }));
    await waitFor(() => expect(window.location.hash).toBe('#/order/jungangno-shop2'));
    expect(chatStore.getState().visited).toEqual(['shop/jungangno-shop2']);
    expect(chatStore.getState().pending).toBeNull();
  });

  it('[Not yet] → 새 가는 중 기록(handledAt 없음) + 네이버 링크', async () => {
    fakeGeo('prompt');
    openArrive();
    const a = await screen.findByRole('link', { name: ui('en', 'notYet') });
    expect(a.getAttribute('href')).toMatch(/^https:\/\/map\.naver\.com\/p\/directions\/-\//);
    fireEvent.click(a);
    const p = chatStore.getState().pending!;
    expect(p.target).toBe(STOP);
    expect(p.handledAt).toBeUndefined();
  });

  it('[Choose another stop] → 기록 지우고 V3', async () => {
    fakeGeo('prompt');
    openArrive('stop/jungangno/jungangno-2');
    fireEvent.click(await screen.findByRole('button', { name: ui('en', 'chooseAnotherStop') }));
    await waitFor(() => expect(window.location.hash).toBe('#/station/jungangno/map'));
    expect(chatStore.getState().pending).toBeNull();
  });

  it('[Another shop] → 마지막 정류장 주변 가게(V6)', async () => {
    fakeGeo('prompt');
    chatStore.getState().markVisited(STOP);
    openArrive('shop/jungangno-shop1');
    fireEvent.click(await screen.findByRole('button', { name: ui('en', 'otherShop') }));
    await waitFor(() => expect(window.location.hash).toBe('#/near/jungangno/jungangno-1'));
  });
});

describe('돌아옴 → C6 (앱 전체)', () => {
  it('첫 실행에 5초 넘은 기록이 있으면 C6', async () => {
    fakeGeo('prompt');
    fakeVoice();
    const now = Date.now();
    vi.spyOn(Date, 'now').mockReturnValue(now - MIN_AWAY_MS - 10);
    chatStore.getState().openPending(STOP);
    vi.mocked(Date.now).mockRestore();
    window.location.hash = '#/go/jungangno/jungangno-1';
    render(<App />);
    await waitFor(() => expect(window.location.hash).toBe(arriveHash(STOP)));
  });

  it('visibilitychange + pageshow가 함께 와도 C6은 한 번(handledAt)', async () => {
    fakeGeo('prompt');
    fakeVoice();
    window.location.hash = '#/go/jungangno/jungangno-1';
    render(<App />);
    fireEvent.click(await screen.findByRole('link', { name: ui('en', 'openNaver') }));
    const opened = chatStore.getState().pending!.openedAt;
    vi.spyOn(Date, 'now').mockReturnValue(opened + MIN_AWAY_MS + 1000);
    act(() => {
      document.dispatchEvent(new Event('visibilitychange'));
      window.dispatchEvent(new Event('pageshow'));
    });
    await waitFor(() => expect(window.location.hash).toBe(arriveHash(STOP)));
    expect(chatStore.getState().pending?.handledAt).toBeDefined();
    vi.mocked(Date.now).mockRestore();
  });

  it("5초 안에 돌아오면 무시 — C5의 [I'm back]으로 직접 C6", async () => {
    fakeGeo('prompt');
    fakeVoice();
    window.location.hash = '#/go/jungangno/jungangno-1';
    render(<App />);
    expect(screen.queryByRole('button', { name: ui('en', 'imBack') })).toBeNull();
    fireEvent.click(await screen.findByRole('link', { name: ui('en', 'openNaver') }));
    act(() => void document.dispatchEvent(new Event('visibilitychange')));
    expect(window.location.hash).toBe('#/go/jungangno/jungangno-1');
    fireEvent.click(screen.getByRole('button', { name: ui('en', 'imBack') }));
    await waitFor(() => expect(window.location.hash).toBe(arriveHash(STOP)));
  });
});

describe('CH3.4 R1 보완', () => {
  it('5초 안에 돌아온 뒤 화면만 옮기면 C6으로 가지 않음(화면 이동은 복귀가 아님)', async () => {
    fakeGeo('prompt');
    fakeVoice();
    window.location.hash = '#/go/jungangno/jungangno-1';
    render(<App />);
    fireEvent.click(await screen.findByRole('link', { name: ui('en', 'openNaver') }));
    act(() => void document.dispatchEvent(new Event('visibilitychange'))); // 5초 안
    const opened = chatStore.getState().pending!.openedAt;
    vi.spyOn(Date, 'now').mockReturnValue(opened + 60_000);
    fireEvent.click(screen.getByRole('button', { name: ui('en', 'chooseAnother') }));
    await waitFor(() => expect(window.location.hash).toBe('#/station/jungangno/map'));
    await act(async () => {
      await new Promise((r) => setTimeout(r, 30));
    });
    expect(window.location.hash).toBe('#/station/jungangno/map');
    vi.mocked(Date.now).mockRestore();
  });

  it("처리된 기록이면 C5에 [I'm back]이 없음", async () => {
    fakeGeo('prompt');
    fakeVoice();
    chatStore.getState().openPending(STOP);
    chatStore.getState().handlePending();
    window.location.hash = '#/go/jungangno/jungangno-1';
    render(<App />);
    await screen.findByRole('link', { name: ui('en', 'openNaver') });
    expect(screen.queryByRole('button', { name: ui('en', 'imBack') })).toBeNull();
  });

  it('말로 "yes" → 도착 처리, "no" → 지도 다시 열기 링크 강조·초점', async () => {
    fakeGeo('prompt');
    const v = fakeVoice();
    chatStore.getState().openPending(STOP);
    chatStore.getState().handlePending();
    window.location.hash = arriveHash(STOP);
    const r = render(<App />);
    fireEvent.click(await screen.findByRole('button', { name: /Say it/ }));
    await act(async () => {
      v.listens[0].resolve({ kind: 'heard', texts: ['not yet'] });
      await Promise.resolve();
    });
    const link = screen.getByRole('link', { name: ui('en', 'notYet') });
    expect(link).toHaveClass('primary');
    expect(link).toHaveFocus();
    expect(window.location.hash).toBe(arriveHash(STOP));
    fireEvent.click(screen.getByRole('button', { name: /Say it/ }));
    await act(async () => {
      v.listens[1].resolve({ kind: 'heard', texts: ["yes I'm here"] });
      await Promise.resolve();
    });
    await waitFor(() => expect(window.location.hash).toBe('#/near/jungangno/jungangno-1'));
    expect(chatStore.getState().visited).toContain(STOP);
    r.unmount();
  });

  it('자동 도착 중 마이크를 켜면 이동 취소·이후 위치 응답 무시 → 말로 "no" 반영', async () => {
    const g = fakeGeo('granted');
    const v = fakeVoice();
    chatStore.getState().openPending(STOP);
    chatStore.getState().handlePending();
    window.location.hash = arriveHash(STOP);
    render(<App />);
    await g.respond(SSD.lat, SSD.lng, 10);
    expect(await screen.findByText(say('madeIt', SSD_NAME))).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: /Say it/ }));
    const spoken = v.calls.length;
    await act(async () => {
      await new Promise((r) => setTimeout(r, ARRIVED_NEXT_MS + 100));
    });
    expect(window.location.hash).toBe(arriveHash(STOP));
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
    act(() => void (window.location.hash = '#/station/jungangno/map'));
    await screen.findByText(joinSentences('en', line('en', 'pickDest')));
    await g.respond(SSD.lat, SSD.lng, 5);
    await act(async () => {
      await new Promise((r) => setTimeout(r, ARRIVED_NEXT_MS + 100));
    });
    expect(window.location.hash).toBe('#/station/jungangno/map');
    expect(chatStore.getState().visited).toEqual([]);
  });
});
