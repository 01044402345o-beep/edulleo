/**
 * 가게 → chat 주문 화면이 쓰는 장소 모양(ContentPlace) (chat-v2/prd.md V9, 4장).
 * - 메뉴 이름 번역은 초안(검수 전). 설명·알레르기 없음 → allergenStatus 'unknown'.
 * - 가격 "N원"만 숫자로, 그 밖("가격 미확인")은 없음 → 주문 화면이 "가격: 직원에게 문의".
 * - 포장 여부 데이터가 없음: 카페는 포장 가능, 식당은 매장 식사(직원 화면에서 물을 수 있음). 확인 필요.
 * - 모두 예시 정보(verified false).
 */
import type { ContentMenuItem, ContentPlace } from '../shared/data';
import { SHOPS, type Shop, type ShopMenu } from './data';

/** "12,000원" → 12000, 그 밖은 undefined */
export function parsePrice(priceKo: string): number | undefined {
  const m = /^([\d,]+)원$/.exec(priceKo.trim());
  if (!m) return undefined;
  const n = Number(m[1].replace(/,/g, ''));
  return Number.isSafeInteger(n) && n > 0 ? n : undefined;
}

export const menuId = (shopId: string, i: number) => `${shopId}-m${i + 1}`;

function toMenuItem(shop: Shop, m: ShopMenu, i: number): ContentMenuItem {
  const price = parsePrice(m.priceKo);
  return {
    id: menuId(shop.id, i),
    ko: m.ko,
    name: m.name ?? { en: m.ko, ja: m.ko, zh: m.ko },
    roman: m.roman ?? '',
    kana: m.kana ?? '',
    counter: m.counter ?? '개',
    ...(price !== undefined ? { priceKrw: price } : {}),
    signature: i === 0,
    verified: false,
    allergenStatus: 'unknown',
  };
}

/** "대전 동구 대동천좌안5길 25" → "동구" */
function districtOf(address: string): string {
  return address.split(/\s+/)[1] ?? '';
}

export function toPlace(shop: Shop, order: number): ContentPlace {
  const area = districtOf(shop.address);
  return {
    id: shop.id,
    order,
    category: 'food',
    nameKo: shop.nameKo,
    name: shop.name ?? { en: shop.nameKo, ja: shop.nameKo, zh: shop.nameKo },
    area,
    areaLocal: { en: area, ja: area, zh: area },
    hours: '',
    checkedAt: '2026-12-11',
    verified: false,
    walkMinFromPrev: 0,
    transitHint: { en: '', ja: '', zh: '' },
    orderable: shop.menus.length > 0,
    // 포장 여부는 자료에 없음 → 막지 않고 손님이 고르면 직원이 답함 (CV1 r1 #4)
    takeout: true,
    steps: [],
    menu: shop.menus.map((m, i) => toMenuItem(shop, m, i)),
    phrases: [],
    geo: { lat: shop.lat, lng: shop.lng },
  };
}

/** 주문 화면·저장 검사가 쓰는 장소 목록 (가게 80곳) */
export const places: ContentPlace[] = SHOPS.map((s, i) => toPlace(s, i + 1));

const BY_ID = new Map(places.map((p) => [p.id, p]));
export const getPlace = (id: string): ContentPlace | undefined => BY_ID.get(id);
