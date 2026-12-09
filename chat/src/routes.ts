/**
 * 대화 단계 주소 (chat/prd.md 7.1): HashRouter, 단계 하나 = 주소 하나 → 뒤로 가기·새로고침에 안전.
 * 화면은 CH2.5·Phase C-3에서 채웁니다.
 */
export const ROUTES = {
  intro: '/', // C0 언어
  hello: '/hello', // C1 인사
  near: '/near', // C2 위치·코스 묻기
  courseIntro: '/course/:courseId/intro', // C3 코스 설명
  courseMap: '/course/:courseId/map', // C4 지도 + 목적지
  go: '/go/:placeId', // C5 확인 → 네이버 지도
  arrive: '/arrive/:placeId', // C6 돌아옴·도착 확인
  order: '/order/:placeId', // C7 주문
  place: '/place/:placeId', // C7b 장소 이야기
  next: '/next/:placeId', // C8 다음 행선지
  staff: '/staff/:placeId', // 직원에게 보여주기
} as const;

export type RouteName = keyof typeof ROUTES;

const enc = encodeURIComponent;

/** 주소 만들기 */
export const to = {
  intro: () => ROUTES.intro,
  hello: () => ROUTES.hello,
  near: () => ROUTES.near,
  courseIntro: (courseId: string) => `/course/${enc(courseId)}/intro`,
  courseMap: (courseId: string) => `/course/${enc(courseId)}/map`,
  go: (placeId: string) => `/go/${enc(placeId)}`,
  arrive: (placeId: string) => `/arrive/${enc(placeId)}`,
  order: (placeId: string) => `/order/${enc(placeId)}`,
  place: (placeId: string) => `/place/${enc(placeId)}`,
  next: (placeId: string) => `/next/${enc(placeId)}`,
  staff: (placeId: string) => `/staff/${enc(placeId)}`,
};
