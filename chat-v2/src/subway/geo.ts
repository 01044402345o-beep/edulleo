/** 거리 계산 (다른 데이터 모듈을 불러오지 않음 — 모듈 고리 방지) */
export type LatLng = { lat: number; lng: number };

const R_KM = 6371;

/** 두 점 사이 직선거리(km) */
export function haversineKm(a: LatLng, b: LatLng): number {
  const rad = (d: number) => (d * Math.PI) / 180;
  const dLat = rad(b.lat - a.lat);
  const dLng = rad(b.lng - a.lng);
  const h =
    Math.sin(dLat / 2) ** 2 + Math.cos(rad(a.lat)) * Math.cos(rad(b.lat)) * Math.sin(dLng / 2) ** 2;
  return 2 * R_KM * Math.asin(Math.min(1, Math.sqrt(h)));
}
