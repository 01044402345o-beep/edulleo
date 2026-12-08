import { STAMP_PLACE_IDS, courseStamps, isStampPlace } from './stamps';

describe('스탬프 대상·코스 현황 (T6.24)', () => {
  it('대상 = 두 코스 정류장 8곳, 출발지 제외', () => {
    expect([...STAMP_PLACE_IDS].sort()).toEqual(
      ['eun', 'gc', 'gwc', 'hg', 'mus', 'sj', 'ssd', 'sy'].sort(),
    );
    expect(isStampPlace('djs')).toBe(false);
  });

  it('코스별로 그 코스 정류장만 세고, 완주 시각은 최댓값', () => {
    const st = { ssd: 10, eun: 30, mus: 20, sy: 99 };
    const d = courseStamps('downtown-halfday', st)!;
    expect(d).toMatchObject({ got: 3, total: 4, complete: false, completedAt: null });
    expect(d.stopIds).toEqual(['ssd', 'eun', 'mus', 'gwc']);
    const done = courseStamps('downtown-halfday', { ...st, gwc: 25 })!;
    expect(done).toMatchObject({ got: 4, complete: true, completedAt: 30 });
    expect(courseStamps('jungang-market', st)).toMatchObject({ got: 1, total: 4, complete: false });
    expect(courseStamps('nope', st)).toBeNull();
  });
});
