import { createChatStore } from '../store/chatStore';
import { createSafeStorage } from '../store/storage';
import {
  ARRIVE_TIMEOUT_MS,
  checkArrival,
  handleReturn,
  locationGranted,
  manualBack,
  MAX_AWAY_MS,
  measureArrival,
  MIN_AWAY_MS,
} from './return';

const SSD = { lat: 36.3277, lng: 127.4273 };

function setup(t0 = 1_000_000) {
  let t = t0;
  const now = () => t;
  const store = createChatStore({ storage: createSafeStorage(() => undefined), now });
  const go = vi.fn();
  const doc = { visibilityState: 'visible' as DocumentVisibilityState };
  return {
    store,
    go,
    doc,
    advance: (ms: number) => (t += ms),
    ret: () => handleReturn({ doc, now, store, go }),
  };
}

describe('handleReturn', () => {
  it('5초 이상 떠났다 돌아오면 C6 한 번 — 이벤트가 둘 와도(visibilitychange + pageshow)', () => {
    const s = setup();
    s.store.getState().openPending('stop/jungangno/jungangno-1');
    s.advance(MIN_AWAY_MS);
    expect(s.ret()).toBe(true);
    expect(s.ret()).toBe(false);
    expect(s.go).toHaveBeenCalledTimes(1);
    expect(s.go).toHaveBeenCalledWith('/arrive/stop/jungangno/jungangno-1');
    expect(s.store.getState().pending?.handledAt).toBeDefined();
  });

  it('5초 미만은 무시(링크 누른 직후 깜빡임) — 기록은 남아 뒤에 다시 판단', () => {
    const s = setup();
    s.store.getState().openPending('stop/jungangno/jungangno-1');
    s.advance(MIN_AWAY_MS - 1);
    expect(s.ret()).toBe(false);
    expect(s.store.getState().pending?.handledAt).toBeUndefined();
    s.advance(1);
    expect(s.ret()).toBe(true);
  });

  it('6시간 초과는 버리고 기록을 지움', () => {
    const s = setup();
    s.store.getState().openPending('stop/jungangno/jungangno-1');
    s.advance(MAX_AWAY_MS + 1);
    expect(s.ret()).toBe(false);
    expect(s.store.getState().pending).toBeNull();
    expect(s.go).not.toHaveBeenCalled();
  });

  it('6시간 정각까지는 C6', () => {
    const s = setup();
    s.store.getState().openPending('stop/jungangno/jungangno-1');
    s.advance(MAX_AWAY_MS);
    expect(s.ret()).toBe(true);
  });

  it('화면이 숨겨져 있으면·기록이 없으면 열지 않음', () => {
    const s = setup();
    expect(s.ret()).toBe(false);
    s.store.getState().openPending('stop/jungangno/jungangno-1');
    s.advance(10_000);
    s.doc.visibilityState = 'hidden';
    expect(s.ret()).toBe(false);
    s.doc.visibilityState = 'visible';
    expect(s.ret()).toBe(true);
  });

  it("[I'm back]은 5초 규칙 없이, 다른 장소 기록이면 아무것도 안 함", () => {
    const s = setup();
    s.store.getState().openPending('stop/jungangno/jungangno-1');
    expect(manualBack('shop/jungangno-shop1', { store: s.store, go: s.go })).toBe(false);
    expect(manualBack('stop/jungangno/jungangno-1', { store: s.store, go: s.go })).toBe(true);
    expect(s.go).toHaveBeenCalledWith('/arrive/stop/jungangno/jungangno-1');
    // 처리 표시가 남아 자동 복귀도, 수동도 다시 열지 않음(PRD: 수동도 handledAt 확인)
    s.advance(10_000);
    expect(s.ret()).toBe(false);
    expect(manualBack('stop/jungangno/jungangno-1', { store: s.store, go: s.go })).toBe(false);
    expect(s.go).toHaveBeenCalledTimes(1);
  });
});

describe('도착용 위치', () => {
  const perms = (state: PermissionState) => ({
    query: vi.fn(async () => ({ state }) as PermissionStatus),
  });
  function geoAnswer(lat: number, lng: number, accuracy: number) {
    return {
      getCurrentPosition: vi.fn((ok: PositionCallback, _e?: unknown, o?: PositionOptions) => {
        void o;
        ok({ coords: { latitude: lat, longitude: lng, accuracy } } as GeolocationPosition);
      }),
    };
  }

  it('권한: granted만 true, prompt·denied·미지원·오류는 false', async () => {
    expect(await locationGranted(perms('granted'))).toBe(true);
    expect(await locationGranted(perms('prompt'))).toBe(false);
    expect(await locationGranted(perms('denied'))).toBe(false);
    expect(await locationGranted(null)).toBe(false);
    expect(
      await locationGranted({
        query: async () => {
          throw new Error('x');
        },
      }),
    ).toBe(false);
  });

  it.each(['prompt', 'denied'] as const)('권한 %s → 위치 요청 0회', async (state) => {
    const geo = geoAnswer(SSD.lat, SSD.lng, 10);
    expect(await checkArrival(SSD, { perms: perms(state), geo })).toBe('unsure');
    expect(geo.getCurrentPosition).not.toHaveBeenCalled();
  });

  it('Permissions API 미지원 → 위치 요청 0회', async () => {
    const geo = geoAnswer(SSD.lat, SSD.lng, 10);
    expect(await checkArrival(SSD, { perms: null, geo })).toBe('unsure');
    expect(geo.getCurrentPosition).not.toHaveBeenCalled();
  });

  it('granted → 새 측정(maximumAge 0·고정밀·8초), 가깝고 정확하면 here', async () => {
    const geo = geoAnswer(SSD.lat, SSD.lng, 20);
    expect(await checkArrival(SSD, { perms: perms('granted'), geo })).toBe('here');
    expect(geo.getCurrentPosition.mock.calls[0][2]).toEqual({
      enableHighAccuracy: true,
      maximumAge: 0,
      timeout: ARRIVE_TIMEOUT_MS,
    });
  });

  it('정확도 50m 초과 → unsure(가까워도)', async () => {
    expect(await measureArrival(SSD, geoAnswer(SSD.lat, SSD.lng, 51))).toBe('unsure');
    expect(await measureArrival(SSD, geoAnswer(SSD.lat, SSD.lng, 50))).toBe('here');
  });

  it('거리 150m 경계: 약 140m는 here, 약 170m는 unsure', async () => {
    const dLat = (m: number) => m / 111_195;
    expect(await measureArrival(SSD, geoAnswer(SSD.lat + dLat(140), SSD.lng, 10))).toBe('here');
    expect(await measureArrival(SSD, geoAnswer(SSD.lat + dLat(170), SSD.lng, 10))).toBe('unsure');
  });

  it('오류·미지원 → unsure, 8초 안에 답이 없으면 unsure', async () => {
    expect(
      await measureArrival(SSD, {
        getCurrentPosition: (_ok, err) => err?.({ code: 1 } as GeolocationPositionError),
      }),
    ).toBe('unsure');
    expect(await measureArrival(SSD, null)).toBe('unsure');
    vi.useFakeTimers();
    const p = measureArrival(SSD, { getCurrentPosition: () => {} });
    vi.advanceTimersByTime(ARRIVE_TIMEOUT_MS);
    expect(await p).toBe('unsure');
    vi.useRealTimers();
  });
});

describe('가게 대상 (chat-v2 V8)', () => {
  it('가게로 길안내를 열고 돌아오면 가게 도착 확인으로', () => {
    let t = 1_800_000_000_000;
    const store = createChatStore({ storage: createSafeStorage(() => undefined), now: () => t });
    store.getState().chooseLang('en');
    store.getState().openPending('shop/jungangno-shop1');
    t += 10_000;
    const go = vi.fn();
    expect(handleReturn({ doc: { visibilityState: 'visible' }, now: () => t, store, go })).toBe(true);
    expect(go).toHaveBeenCalledWith('/arrive/shop/jungangno-shop1');
  });
  it('모르는 대상 키는 열지 않음', () => {
    const store = createChatStore({ storage: createSafeStorage(() => undefined) });
    store.getState().chooseLang('en');
    store.getState().openPending('shop/nope');
    expect(store.getState().pending).toBeNull();
  });
});
