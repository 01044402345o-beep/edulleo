/**
 * 데이터 입구. chat-v2의 장소(places·getPlace)는 지하철 코스 주변 가게(src/subway/shopPlaces.ts)입니다.
 * 타입은 기존 앱 주문 화면과 같은 모양(ContentPlace·ContentMenuItem)을 씁니다.
 */
export type { ContentMenuItem, ContentPlace } from '@shared/data/index';
export { getPlace, places } from '../subway/shopPlaces';
