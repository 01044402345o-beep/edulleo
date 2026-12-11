/**
 * 대화 단계 주소 (chat-v2/prd.md 2장·4장): HashRouter, 단계 하나 = 주소 하나 → 뒤로 가기·새로고침에 안전.
 * 가게 주문·직원 화면(order·staff)은 chat과 같은 이름(placeId = 가게 id)을 씁니다.
 */
export const ROUTES = {
  intro: '/', // V0 언어
  line: '/line', // V1 노선도
  station: '/station/:sid', // V2 코스 설명
  stationMap: '/station/:sid/map', // V3 목적지 고르기
  go: '/go/:sid/:stopId', // V4 확인 → 네이버 지도
  arriveStop: '/arrive/stop/:sid/:stopId', // V5 목적지 도착 확인
  near: '/near/:sid/:stopId', // V6 주변 가게
  shop: '/shop/:placeId', // V7 가게 길안내 묻기
  arriveShop: '/arrive/shop/:placeId', // V8 가게 도착 확인
  order: '/order/:placeId', // V9 주문
  staff: '/staff/:placeId', // 직원에게 보여주기
  next: '/next/:placeId', // V10 다음 (가게 주문을 마치고)
  finish: '/finish/:sid', // V10 다음 (코스 기준 — 가게 없는 코스도 완주, CV1 r1 #5)
} as const;

export type RouteName = keyof typeof ROUTES;

const enc = encodeURIComponent;

/** 주소 만들기 */
export const to = {
  intro: () => ROUTES.intro,
  line: () => ROUTES.line,
  station: (sid: string) => `/station/${enc(sid)}`,
  stationMap: (sid: string) => `/station/${enc(sid)}/map`,
  go: (sid: string, stopId: string) => `/go/${enc(sid)}/${enc(stopId)}`,
  arriveStop: (sid: string, stopId: string) => `/arrive/stop/${enc(sid)}/${enc(stopId)}`,
  near: (sid: string, stopId: string) => `/near/${enc(sid)}/${enc(stopId)}`,
  shop: (placeId: string) => `/shop/${enc(placeId)}`,
  arriveShop: (placeId: string) => `/arrive/shop/${enc(placeId)}`,
  order: (placeId: string) => `/order/${enc(placeId)}`,
  staff: (placeId: string) => `/staff/${enc(placeId)}`,
  next: (placeId: string) => `/next/${enc(placeId)}`,
  finish: (sid: string) => `/finish/${enc(sid)}`,
  /** chat에서 쓰던 이름(주문 화면): 주문할 수 없는 곳 → 가게 길안내 화면 */
  place: (placeId: string) => `/shop/${enc(placeId)}`,
};
