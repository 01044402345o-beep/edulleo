import {
  NEAR_SHOP_M,
  ROUTES,
  SEGMENT_SEC,
  SHOPS,
  STATIONS,
  destinations,
  findStop,
  getRoute,
  hasCourse,
  isTransitCourse,
  legInto,
  shopsNear,
  walkDistanceM,
  walkMinutes,
} from './data';

describe('노선 데이터 (CV0.2)', () => {
  it('22역, 판암→반석 순서, 4개 언어 이름', () => {
    expect(STATIONS).toHaveLength(22);
    expect(STATIONS[0].id).toBe('panam');
    expect(STATIONS[21].id).toBe('banseok');
    for (const s of STATIONS)
      for (const l of ['ko', 'en', 'ja', 'zh'] as const) expect(s.name[l]).toBeTruthy();
    expect(new Set(STATIONS.map((s) => s.id)).size).toBe(22);
  });
  it('역간 시간 21구간, 합 2,400초(대전교통공사 판암→반석 40분)', () => {
    expect(SEGMENT_SEC).toHaveLength(21);
    expect(SEGMENT_SEC.reduce((a, b) => a + b, 0)).toBe(2400);
  });
  it('코스 17개, 코스 없는 역 5개', () => {
    expect(Object.keys(ROUTES)).toHaveLength(17);
    expect(STATIONS.filter((s) => !hasCourse(s.id)).map((s) => s.id)).toEqual([
      'sinheung',
      'oryong',
      'tanbang',
      'jijok',
      'banseok',
    ]);
  });
  it('버스·셔틀 코스는 판암·서대전네거리·월평·현충원', () => {
    expect(STATIONS.filter((s) => isTransitCourse(s.id)).map((s) => s.id)).toEqual([
      'panam',
      'seodaejeon',
      'wolpyeong',
      'cemetery',
    ]);
  });
  it('모든 구간의 양 끝이 정류장에 있고, 걷는 구간은 거리·경로가 있음', () => {
    for (const r of Object.values(ROUTES)) {
      const ids = new Set(r.stops.map((s) => s.id));
      expect(ids.has(r.stationId)).toBe(true);
      for (const l of r.legs) {
        expect(ids.has(l.from) && ids.has(l.to)).toBe(true);
        if (l.mode === 'walk') {
          expect(l.distM).toBeGreaterThan(0);
          expect(l.geo.length).toBeGreaterThan(1);
        }
      }
      for (const s of r.stops) {
        expect(s.lat).toBeGreaterThan(36.2);
        expect(s.lat).toBeLessThan(36.5);
        expect(s.lng).toBeGreaterThan(127.2);
        expect(s.lng).toBeLessThan(127.6);
      }
    }
  });
  it('목적지는 출발역을 빼고, 들어오는 구간이 있음', () => {
    for (const id of Object.keys(ROUTES)) {
      const d = destinations(id);
      expect(d.length).toBeGreaterThan(0);
      for (const s of d) expect(legInto(id, s.id)).toBeDefined();
    }
  });
  it('걷는 시간 계산(시속 4km)', () => {
    expect(walkMinutes(329)).toBe(5);
    expect(walkMinutes(10)).toBe(1);
    expect(walkDistanceM('jungangno')).toBe(1278);
  });
});

describe('가게 데이터 (CV0.2)', () => {
  it('80곳, id 중복 없음, 코스 있는 역, 걷는 길 100m 이내, 메뉴 있음', () => {
    expect(SHOPS).toHaveLength(80);
    expect(new Set(SHOPS.map((s) => s.id)).size).toBe(80);
    for (const s of SHOPS) {
      expect(hasCourse(s.stationId)).toBe(true);
      expect(s.routeM).toBeLessThanOrEqual(100);
      expect(s.menus.length).toBeGreaterThan(0);
      expect(['food', 'cafe']).toContain(s.kind);
      expect(s.verified).toBe(false);
      expect(Number.isFinite(s.lat) && s.lat > 36.2 && s.lat < 36.5).toBe(true);
      expect(Number.isFinite(s.lng) && s.lng > 127.2 && s.lng < 127.6).toBe(true);
    }
  });
  it('월평 코스는 가게가 없음', () => {
    expect(SHOPS.filter((s) => s.stationId === 'wolpyeong')).toHaveLength(0);
    const stop = ROUTES.wolpyeong.stops[1];
    expect(shopsNear('wolpyeong', stop)).toEqual({ near: [], fallback: [] });
  });
  it('주변 가게: 300m 이내 가까운 순, 종류별 최대 3', () => {
    const stop = ROUTES.jungangno.stops.find((s) => s.nameKo === '중앙시장')!;
    const { near } = shopsNear('jungangno', stop);
    expect(near.length).toBeGreaterThan(0);
    for (let i = 1; i < near.length; i++)
      expect(near[i].distM).toBeGreaterThanOrEqual(near[i - 1].distM);
    expect(near.every((x) => x.distM <= 300)).toBe(true);
    expect(near.filter((x) => x.shop.kind === 'food').length).toBeLessThanOrEqual(3);
  });
  it('300m 안에 없으면 같은 코스의 가장 가까운 2곳을 대신 줌', () => {
    const far = { lat: 36.3, lng: 127.3 };
    const r = shopsNear('jungangno', far);
    expect(r.near).toEqual([]);
    expect(r.fallback).toHaveLength(2);
  });
  it('반경 판정은 반올림 전 거리로 (300.4m는 밖)', () => {
    const shop = SHOPS.find((s) => s.stationId === 'jungangno')!;
    // 가게에서 북쪽으로 약 300.4m 떨어진 지점
    const at = { lat: shop.lat + 300.4 / 111_195, lng: shop.lng };
    const { near } = shopsNear('jungangno', at);
    expect(near.some((x) => x.shop.id === shop.id)).toBe(false);
    expect(NEAR_SHOP_M).toBe(300);
  });
});

describe('잘못된 id (CV0.2 r1)', () => {
  it('상속 속성 이름은 코스가 아님', () => {
    expect(hasCourse('constructor')).toBe(false);
    expect(isTransitCourse('constructor')).toBe(false);
    expect(getRoute('toString')).toBeUndefined();
    expect(destinations('nope')).toEqual([]);
  });
  it('대전역은 코스마다 따로 찾음 (중앙로 코스의 끝 대전역 ≠ 대전역 코스의 출발)', () => {
    expect(findStop('jungangno', 'daejeon')?.nameKo).toBe('대전역');
    expect(legInto('jungangno', 'daejeon')?.from).toBe('jungangno-3');
    expect(legInto('jungangno', 'daejeon')?.distM).toBe(323);
    expect(findStop('daejeon', 'jungangno-3')).toBeUndefined();
  });
});
