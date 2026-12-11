# chat-v2 원본 데이터 (2026-12-11)
- `points.json`: 역·코스 지점 좌표 `[lat, lon, approx]` (OSM Nominatim 검색, approx=1은 대략 위치)
- `routes.json`: 코스별 구간 `{from,to,mode,dist,geo}` (walk 구간은 routing.openstreetmap.de 도보 경로, m)
- `seg.json`: 역간 소요시간(초) 21개, 판암→반석 (대전교통공사)
- `shops.json`: 코스 걷는 길 100m 이내 식당·카페 80곳 (카카오맵 장소 정보·블로그 후기 근거, 예시 정보·현장 확인 전)
- `stations.json`: 22역 id·4개 언어 이름
`node scripts/build-data.mjs` 로 `src/data/*.json` 을 만듭니다.
