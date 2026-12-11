/**
 * 코스·주변 가게 지도 (chat-v2/prd.md V3·V6).
 * - 지도 그림 서버를 OSM France(HOT) → 독일 OSM → OSM 기본 순서로 자동 전환(2026-12-11 Edge 403 대응).
 *   서버마다: 한 장도 못 받고 오류 3번, 또는 8초 안에 한 장도 못 받으면 다음 서버.
 * - 모두 실패·오프라인이면 SVG 약도(네트워크 없음). 한 번 약도로 바뀌면 이 화면에서는 약도 유지.
 * - 지도 묶음(role=group, 이름 = 코스). 지도 위 표시는 누를 수 없고, 고르기는 지도 아래 버튼으로 합니다(키보드·화면 낭독기).
 * - 걷는 길 초록 실선, 버스·셔틀·택시 구간 주황 점선. 번호 = 정류장, 🍽·☕ = 가게.
 */
import L from 'leaflet';
import 'leaflet/dist/leaflet.css';
import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { isRideMode, type LegMode } from '../subway/data';
import { TILE_FAIL_ERRORS, TILE_FIRST_MS, TILE_SERVERS } from './tiles';
import './subwayMap.css';

export type MapPoint = {
  id: string;
  lat: number;
  lng: number;
  /** start = 지하철역(출발), stop = 번호 정류장, food·cafe = 가게 */
  kind: 'start' | 'stop' | 'food' | 'cafe';
  /** 번호 정류장의 번호 */
  no?: number;
  /** 강조(지금 고른 정류장 등) */
  on?: boolean;
};
export type MapLine = { mode: LegMode; geo: readonly (readonly [number, number])[] };

export type SubwayMapProps = {
  points: readonly MapPoint[];
  lines?: readonly MapLine[];
  /** 지도 그림의 이름(화면 낭독기) */
  label: string;
  /** 약도로 바뀌었을 때 보일 안내 */
  fallbackText: string;
};

const WALK = '#17703d';
const RIDE = '#c2410c';

function pinHtml(p: MapPoint): string {
  if (p.kind === 'food') return '<span class="smap-pin smap-pin--food">🍽</span>';
  if (p.kind === 'cafe') return '<span class="smap-pin smap-pin--cafe">☕</span>';
  if (p.kind === 'start') return '<span class="smap-pin smap-pin--start">🚇</span>';
  return `<span class="smap-pin smap-pin--stop${p.on ? ' on' : ''}">${p.no ?? ''}</span>`;
}

/** 기본값을 렌더마다 새 배열로 만들면 지도가 다시 만들어짐 (CV1 r1 #7) */
const NO_LINES: readonly MapLine[] = [];

function TileMap({ points, lines = NO_LINES, onFail }: SubwayMapProps & { onFail: () => void }) {
  const box = useRef<HTMLDivElement>(null);
  const failRef = useRef(onFail);
  useLayoutEffect(() => {
    failRef.current = onFail;
  });
  useEffect(() => {
    const el = box.current;
    if (!el) return;
    const map = L.map(el, {
      zoomControl: true,
      attributionControl: true,
      scrollWheelZoom: false,
      zoomSnap: 0.25,
    });
    map.attributionControl.setPrefix(false);
    const all: L.LatLngExpression[] = [
      ...points.map((p) => L.latLng(p.lat, p.lng)),
      ...lines.flatMap((l) => l.geo.map(([a, b]) => L.latLng(a, b))),
    ];
    if (all.length === 1) map.setView(all[0], 16);
    else map.fitBounds(L.latLngBounds(all), { padding: [24, 24], maxZoom: 17 });

    for (const l of lines) {
      const walk = !isRideMode(l.mode);
      L.polyline(
        l.geo.map(([a, b]) => L.latLng(a, b)),
        {
          color: walk ? WALK : RIDE,
          weight: walk ? 5 : 4,
          opacity: 0.9,
          dashArray: walk ? undefined : '8 8',
          interactive: false,
        },
      ).addTo(map);
    }
    for (const p of points) {
      L.marker([p.lat, p.lng], {
        interactive: false,
        keyboard: false,
        icon: L.divIcon({ className: 'smap-icon', html: pinHtml(p), iconSize: [30, 30] }),
      }).addTo(map);
    }

    // 지도 그림 서버 자동 전환
    let server = 0;
    let layer: L.TileLayer | null = null;
    let timer: number | undefined;
    let dead = false;
    const next = () => {
      window.clearTimeout(timer);
      layer?.remove();
      layer = null;
      if (dead) return;
      if (server >= TILE_SERVERS.length) {
        dead = true;
        failRef.current();
        return;
      }
      const s = TILE_SERVERS[server++];
      let loaded = 0;
      let errors = 0;
      const mine = L.tileLayer(s.url, { maxZoom: 19, attribution: s.attribution });
      layer = mine;
      mine
        .on('tileload', () => {
          loaded++;
          window.clearTimeout(timer);
        })
        .on('tileerror', () => {
          errors++;
          if (loaded === 0 && errors >= TILE_FAIL_ERRORS && layer === mine) next();
        })
        .addTo(map);
      timer = window.setTimeout(() => {
        if (loaded === 0 && layer === mine) next();
      }, TILE_FIRST_MS);
    };
    next();
    return () => {
      dead = true;
      window.clearTimeout(timer);
      map.remove();
    };
  }, [points, lines]);
  return <div ref={box} className="smap-tiles" data-testid="smap-tiles" />;
}

/** SVG 약도: 좌표를 상자에 투영. 배경 장식 없음 */
export function SketchView({ points, lines = NO_LINES }: Pick<SubwayMapProps, 'points' | 'lines'>) {
  const W = 320;
  const H = 220;
  const PAD = 24;
  const all = [...points.map((p) => [p.lat, p.lng] as const), ...lines.flatMap((l) => l.geo)];
  const lats = all.map((x) => x[0]);
  const lngs = all.map((x) => x[1]);
  const [minLat, maxLat] = [Math.min(...lats), Math.max(...lats)];
  const [minLng, maxLng] = [Math.min(...lngs), Math.max(...lngs)];
  // 위도 1도 ≈ 경도 1도 × cos(위도)
  const k = Math.cos(((minLat + maxLat) / 2) * (Math.PI / 180));
  const spanX = Math.max((maxLng - minLng) * k, 1e-6);
  const spanY = Math.max(maxLat - minLat, 1e-6);
  const s = Math.min((W - 2 * PAD) / spanX, (H - 2 * PAD) / spanY);
  const ox = (W - spanX * s) / 2;
  const oy = (H - spanY * s) / 2;
  const xy = (lat: number, lng: number) =>
    [ox + (lng - minLng) * k * s, H - (oy + (lat - minLat) * s)] as const;
  return (
    <svg className="smap-sketch" viewBox={`0 0 ${W} ${H}`} aria-hidden="true">
      <rect width={W} height={H} rx="12" fill="#eef2f7" />
      {lines.map((l, i) => (
        <polyline
          key={i}
          points={l.geo.map(([a, b]) => xy(a, b).join(',')).join(' ')}
          fill="none"
          stroke={isRideMode(l.mode) ? RIDE : WALK}
          strokeWidth={isRideMode(l.mode) ? 3 : 4}
          strokeDasharray={isRideMode(l.mode) ? '6 6' : undefined}
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      ))}
      {points.map((p) => {
        const [x, y] = xy(p.lat, p.lng);
        const label =
          p.kind === 'food' ? '🍽' : p.kind === 'cafe' ? '☕' : p.kind === 'start' ? '🚇' : p.no;
        return (
          <g key={p.id} transform={`translate(${x.toFixed(1)},${y.toFixed(1)})`}>
            <circle r="11" fill="#fff" stroke={p.on ? '#1d5bd6' : '#0f1b33'} strokeWidth="2.5" />
            <text textAnchor="middle" dy="4" fontSize="11" fontWeight="700" fill="#0f1b33">
              {label}
            </text>
          </g>
        );
      })}
    </svg>
  );
}

const startsOffline = () => typeof navigator !== 'undefined' && navigator.onLine === false;

export function SubwayMap(props: SubwayMapProps) {
  const [sketch, setSketch] = useState(startsOffline);
  useEffect(() => {
    const off = () => setSketch(true);
    window.addEventListener('offline', off);
    return () => window.removeEventListener('offline', off);
  }, []);
  return (
    <figure
      className="smap"
      role="group"
      aria-label={props.label}
      data-mode={sketch ? 'sketch' : 'tiles'}
    >
      {sketch ? (
        <SketchView points={props.points} lines={props.lines} />
      ) : (
        <TileMap {...props} onFail={() => setSketch(true)} />
      )}
      {sketch && (
        <figcaption className="smap-note" role="status">
          {props.fallbackText}
        </figcaption>
      )}
    </figure>
  );
}
