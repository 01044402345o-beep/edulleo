import { buildOrderSentence, toOrderLines } from '../shared/order';
import { naverTransitUrl, walkUrl } from './naver';
import { getPlace, parsePrice, places } from './shopPlaces';
import { parseTarget, shopKey, stopKey } from './target';

describe('가게 → 주문 장소 변환 (CV1.6)', () => {
  it('가격: "N원"만 숫자, 그 밖은 없음(직원에게 문의)', () => {
    expect(parsePrice('12,000원')).toBe(12000);
    expect(parsePrice(' 6,800원 ')).toBe(6800);
    expect(parsePrice('가격 미확인')).toBeUndefined();
    expect(parsePrice('0원')).toBeUndefined();
    expect(parsePrice('12,000원~')).toBeUndefined();
  });

  it('80곳 모두 주문 가능, 메뉴는 번역 초안·발음·예시(verified false)·알레르기 미확인', () => {
    expect(places).toHaveLength(80);
    for (const p of places) {
      expect(p.orderable, p.id).toBe(true);
      expect(p.verified).toBe(false);
      for (const m of p.menu!) {
        expect(m.verified).toBe(false);
        expect(m.allergenStatus).toBe('unknown');
        expect(m.roman.trim(), m.ko).not.toBe('');
        expect(m.kana.trim(), m.ko).not.toBe('');
        for (const l of ['en', 'ja', 'zh'] as const)
          expect(/[가-힣]/.test(m.name[l]), m.ko).toBe(false);
      }
    }
    const unknown = places.flatMap((p) => p.menu!).filter((m) => m.priceKrw === undefined);
    expect(unknown.length).toBeGreaterThan(0); // "가격 미확인" 메뉴가 실제로 있음
  });

  it('포장: 자료에 없으므로 막지 않음 — 손님이 고르면 직원이 답함 (CV1 r1 #4)', () => {
    expect(places.every((p) => p.takeout)).toBe(true);
  });

  it('주문 문장이 만들어짐 (chat 주문 규칙 그대로)', () => {
    const p = getPlace('jungangno-shop2')!;
    const s = buildOrderSentence(toOrderLines(p.menu!, { [p.menu![0].id]: 2 }), false);
    expect(s?.ko).toContain(p.menu![0].ko);
  });
});

describe('길안내 대상 키', () => {
  it('정류장은 코스 안에서만, 가게는 있는 가게만', () => {
    expect(parseTarget(stopKey('jungangno', 'daejeon'))).toMatchObject({
      kind: 'stop',
      sid: 'jungangno',
    });
    expect(parseTarget(stopKey('daejeon', 'jungangno-1'))).toBeNull();
    expect(parseTarget(shopKey('jungangno-shop1'))).toMatchObject({ kind: 'shop' });
    for (const bad of ['shop/nope', 'stop/x', 'stop/constructor/a', 'x/y', '', null, 3])
      expect(parseTarget(bad), String(bad)).toBeNull();
  });
});

describe('네이버 길찾기 링크', () => {
  const t = { nameKo: '국립대전현충원', lat: 36.36, lng: 127.3 };
  it('도보는 /walk, 대중교통은 /transit, 출발지 비움, 이름은 인코딩', () => {
    expect(walkUrl(t)).toBe(
      `https://map.naver.com/p/directions/-/127.3,36.36,${encodeURIComponent('국립대전현충원')},,/-/walk`,
    );
    expect(naverTransitUrl(t)).toBe(
      `https://map.naver.com/p/directions/-/127.3,36.36,${encodeURIComponent('국립대전현충원')},,/-/transit`,
    );
  });
});
