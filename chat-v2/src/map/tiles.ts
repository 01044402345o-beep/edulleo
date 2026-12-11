/** 지도 그림 서버 순서와 전환 기준 (chat-v2 V3·V6, 2026-12-11 Edge 403 대응) */
export const TILE_SERVERS = [
  {
    url: 'https://tile.openstreetmap.fr/hot/{z}/{x}/{y}.png',
    attribution:
      '© <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener noreferrer">OpenStreetMap</a> contributors, tiles: HOT, hosted by OSM France',
  },
  {
    url: 'https://tile.openstreetmap.de/{z}/{x}/{y}.png',
    attribution:
      '© <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener noreferrer">OpenStreetMap</a> contributors',
  },
  {
    url: 'https://tile.openstreetmap.org/{z}/{x}/{y}.png',
    attribution:
      '© <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener noreferrer">OpenStreetMap</a> contributors',
  },
] as const;
export const TILE_FAIL_ERRORS = 3;
export const TILE_FIRST_MS = 8000;
