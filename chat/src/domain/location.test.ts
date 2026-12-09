import {
  classify,
  courseDistances,
  DEMO_POS,
  demoFromUrl,
  haversineKm,
  isDemo,
  locate,
  LOCATE_TIMEOUT_MS,
  NEAR_KM,
  resetLocation,
  REUSE_MS,
  setDemo,
  walkMinutes,
} from './location';

/** 원도심 코스 서쪽 약 2.2km — 원도심만 3km 이내, 시장 코스는 3km 밖 */
const WEST = { lat: 36.3273, lng: 127.3961 };
const SEOUL = { lat: 37.5665, lng: 126.978 };

function fakeGeo() {
  const calls: { ok: PositionCallback; err: PositionErrorCallback; opts?: PositionOptions }[] = [];
  return {
    calls,
    geo: {
      getCurrentPosition: vi.fn(
        (ok: PositionCallback, err?: PositionErrorCallback | null, opts?: PositionOptions) => {
          calls.push({ ok, err: err!, opts });
        },
      ),
    },
    succeed(i: number, lat: number, lng: number) {
      calls[i].ok({ coords: { latitude: lat, longitude: lng } } as GeolocationPosition);
    },
    fail(i: number, code: number) {
      calls[i].err({ code } as GeolocationPositionError);
    },
  };
}

beforeEach(() => resetLocation());
afterEach(() => vi.useRealTimers());

describe('거리 (하버사인)', () => {
  it('같은 점 0, 대전역 → 서울시청 약 140km', () => {
    expect(haversineKm(DEMO_POS, DEMO_POS)).toBe(0);
    const d = haversineKm(DEMO_POS, SEOUL);
    expect(d).toBeGreaterThan(135);
    expect(d).toBeLessThan(145);
  });

  it('경도 0.01° ≈ 0.9km (위도 36.3°)', () => {
    const d = haversineKm({ lat: 36.33, lng: 127.4 }, { lat: 36.33, lng: 127.41 });
    expect(d).toBeCloseTo(0.896, 2);
  });

  it('코스 거리 = 출발점·정류장 중 가장 가까운 곳, 출발점 거리는 따로', () => {
    const [down, market] = courseDistances(WEST);
    expect(down.courseId).toBe('downtown-halfday');
    // 원도심에서 가장 가까운 곳은 출발점(대전역)이 아니라 서쪽 정류장
    expect(down.km).toBeLessThan(down.startKm);
    expect(down.km).toBeLessThan(NEAR_KM);
    expect(market.km).toBeGreaterThan(NEAR_KM);
  });
});

describe('가까움 판정', () => {
  it('대전역: 두 코스 모두 가까움(가까운 순)', () => {
    const r = classify(DEMO_POS);
    expect(r.kind).toBe('near');
    if (r.kind !== 'near') return;
    expect(r.near.map((x) => x.courseId).sort()).toEqual(['downtown-halfday', 'jungang-market']);
    expect(r.near[0].km).toBeLessThanOrEqual(r.near[1].km);
    expect(r.farther).toEqual([]);
  });

  it('서쪽 2.2km: 하나는 가까움, 하나는 조금 멂', () => {
    const r = classify(WEST);
    expect(r.kind).toBe('near');
    if (r.kind !== 'near') return;
    expect(r.near.map((x) => x.courseId)).toEqual(['downtown-halfday']);
    expect(r.farther.map((x) => x.courseId)).toEqual(['jungang-market']);
  });

  it('서울: 모두 멂(가까운 순)', () => {
    const r = classify(SEOUL);
    expect(r.kind).toBe('far');
    if (r.kind !== 'far') return;
    expect(r.all).toHaveLength(2);
    expect(r.all[0].km).toBeLessThanOrEqual(r.all[1].km);
  });

  it('3km 경계는 가까움에 포함', () => {
    // 출발점에서 정확히 북쪽으로 약 3km 안쪽
    const lat = DEMO_POS.lat + 2.99 / 111.195;
    const r = classify({ lat, lng: DEMO_POS.lng });
    expect(r.kind).toBe('near');
  });

  it('걷는 시간: 직선 km → 분(최소 1분)', () => {
    expect(walkMinutes(0)).toBe(1);
    expect(walkMinutes(0.7)).toBe(10);
    expect(walkMinutes(2.1)).toBe(30);
  });
});

describe('위치 요청', () => {
  it('정확도 높음 끔·10초·5분 재사용 옵션, 받은 좌표', async () => {
    const g = fakeGeo();
    const p = locate(g.geo);
    expect(g.calls[0].opts).toEqual({
      enableHighAccuracy: false,
      timeout: LOCATE_TIMEOUT_MS,
      maximumAge: REUSE_MS,
    });
    g.succeed(0, 36.33, 127.43);
    expect(await p).toEqual({ kind: 'pos', pos: { lat: 36.33, lng: 127.43 } });
  });

  it('거절 → denied, 그 밖의 오류 → fail', async () => {
    const g = fakeGeo();
    const p1 = locate(g.geo);
    g.fail(0, 1);
    expect(await p1).toEqual({ kind: 'denied' });
    const p2 = locate(g.geo);
    g.fail(1, 2);
    expect(await p2).toEqual({ kind: 'fail' });
  });

  it('미지원 → fail, 요청 중 예외 → fail', async () => {
    expect(await locate(undefined)).toEqual({ kind: 'fail' });
    const bad = {
      getCurrentPosition: () => {
        throw new Error('x');
      },
    };
    expect(await locate(bad)).toEqual({ kind: 'fail' });
  });

  it('10초 안에 답이 없으면 fail, 늦게 온 좌표는 버리고 기억하지도 않음', async () => {
    vi.useFakeTimers();
    const g = fakeGeo();
    const p = locate(g.geo);
    vi.advanceTimersByTime(LOCATE_TIMEOUT_MS);
    expect(await p).toEqual({ kind: 'fail' });
    g.succeed(0, 36.33, 127.43); // 늦은 응답
    const p2 = locate(g.geo);
    expect(g.calls).toHaveLength(2); // 늦은 값으로 재사용하지 않고 다시 요청
    g.succeed(1, 36.1, 127.1);
    expect(await p2).toEqual({ kind: 'pos', pos: { lat: 36.1, lng: 127.1 } });
  });

  it('5분 안에는 받은 값을 다시 씀, 지나면 새로 요청', async () => {
    let t = 1_000_000;
    const now = () => t;
    const g = fakeGeo();
    const p = locate(g.geo, now);
    g.succeed(0, 36.33, 127.43);
    await p;
    t += REUSE_MS;
    expect(await locate(g.geo, now)).toEqual({ kind: 'pos', pos: { lat: 36.33, lng: 127.43 } });
    expect(g.calls).toHaveLength(1);
    t += 1;
    void locate(g.geo, now);
    expect(g.calls).toHaveLength(2);
  });
});

describe('시연용 위치', () => {
  it('?demo=1만 켬', () => {
    expect(demoFromUrl('?demo=1')).toBe(true);
    expect(demoFromUrl('?x=2&demo=1')).toBe(true);
    expect(demoFromUrl('?demo=0')).toBe(false);
    expect(demoFromUrl('')).toBe(false);
  });

  it('켜고 끄기', () => {
    expect(isDemo()).toBe(false);
    setDemo(true);
    expect(isDemo()).toBe(true);
    resetLocation();
    expect(isDemo()).toBe(false);
  });

  it('시연 위치 = 대전역(코스 출발점)', () => {
    expect(DEMO_POS).toEqual({ lat: 36.3315, lng: 127.4325 });
  });
});
