/**
 * 코스 지도 — 실제 지도 ↔ 약도 전환. 기존 앱 `app/src/ui/map/CourseMap.tsx`의 규칙을 옮겨 씀
 * (chat/prd.md C4·7.1, task CH3.3).
 * - 전환 조건: ① 열 때 이미 오프라인 ② 보는 중 `offline` 이벤트 ③ 타일 실패·8초 안에 묶음이 다 오지 않음(LeafletMap onFail).
 * - 한 번 약도로 바뀌면 이 화면을 떠날 때까지 약도 유지(깜빡이며 오가지 않게).
 * - 약도일 때: 원인 중립 안내 줄(role=status) + 꾸밈 그림 안내 + 경로가 있으면 OSM 출처.
 * - 바뀐 것: 문구는 props(4개 언어), 기존 앱 핀냥 얼굴 대신 바깥(C4 화면)의 핀냥이 말풍선으로 한 번 알림(onSketch).
 */
import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import {
  LeafletMap,
  OSM_COPYRIGHT_URL,
  OSM_CREDIT,
  type MapLeg,
  type MapMode,
  type MapStart,
  type MapStop,
} from '../shared/map';
import type { GeoPoint } from '../shared/types';
import { SketchMap, type SketchText } from './SketchMap';

export type CourseMapText = SketchText & {
  /** "Can't load the map right now — showing a simple map." */
  fallback: string;
  /** 꾸밈 그림 안내 */
  sketchNote: string;
  /** "Walking route data:" */
  routeSource: string;
};

export type CourseMapProps = {
  stops: readonly MapStop[];
  onSelect: (id: string) => void;
  label: string;
  route?: readonly GeoPoint[];
  start?: MapStart;
  legs?: readonly MapLeg[];
  text: CourseMapText;
  /** 약도로 바뀐 순간(열 때부터 약도여도) 한 번 */
  onSketch?: () => void;
};

function initialMode(): MapMode {
  return typeof navigator !== 'undefined' && navigator.onLine === false ? 'sketch' : 'tiles';
}

export function CourseMap({
  stops,
  onSelect,
  label,
  route,
  start,
  legs,
  text,
  onSketch,
}: CourseMapProps) {
  const [mode, setMode] = useState<MapMode>(initialMode);

  useEffect(() => {
    const toSketch = () => setMode('sketch');
    window.addEventListener('offline', toSketch);
    return () => window.removeEventListener('offline', toSketch);
  }, []);

  const notify = useRef(onSketch);
  useLayoutEffect(() => {
    notify.current = onSketch;
  });
  useEffect(() => {
    if (mode === 'sketch') notify.current?.();
  }, [mode]);

  return (
    <div className="cmap" data-mode={mode}>
      <div className="cmap-box">
        {mode === 'tiles' ? (
          <LeafletMap
            stops={stops}
            onSelect={onSelect}
            onFail={() => setMode('sketch')}
            label={label}
            route={route}
            start={start}
            legs={legs}
          />
        ) : (
          <SketchMap
            stops={stops}
            onSelect={onSelect}
            label={label}
            route={route}
            start={start}
            legs={legs}
            text={text}
          />
        )}
      </div>
      {mode === 'sketch' && (
        <>
          <p className="cmap-note cmap-note--offline" role="status">
            {text.fallback}
          </p>
          <p className="cmap-note">{text.sketchNote}</p>
          {route && (
            <p className="cmap-note cmap-src" data-testid="map-route-source">
              {text.routeSource}{' '}
              <a href={OSM_COPYRIGHT_URL} target="_blank" rel="noopener noreferrer">
                {OSM_CREDIT}
              </a>
            </p>
          )}
        </>
      )}
    </div>
  );
}
