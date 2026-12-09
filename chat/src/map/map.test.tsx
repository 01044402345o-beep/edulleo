/**
 * 옮겨 쓴 약도·지도 (task CH3.3, PRD 7.1).
 * - 같은 입력이면 옮긴 SketchMap이 원본(app/src/ui/map/SketchMap.tsx)과 같은 그림(핀·경로·칩·출발 표시 좌표)을 그림.
 *   글자(하천·대전역 방향)만 props로 바뀌므로 <text> 내용을 빼고 SVG 전체를 비교 — 원본이 바뀌면 여기서 알려 줌.
 * - 지도 화면에서 쓰는 CSS 변수가 모두 정의돼 있음.
 */
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { render } from '@testing-library/react';
// 원본의 번역 기능(useT)은 기존 앱 스토어·React를 따로 불러오므로 시험에서는 글자 키를 그대로 돌려주는 가짜로 바꿈
// (비교에서 <text> 글자는 빼므로 결과에 영향 없음)
vi.mock('../../../app/src/i18n', () => ({ useT: () => (k: string) => k }));
// 원본(시험에서만 — 화면 코드는 원본을 가져오지 않음, boundary.test가 지킴)
import { SketchMap as Original } from '../../../app/src/ui/map/SketchMap';
import { getBundle } from '../shared/data';
import type { MapLeg, MapStop } from '../shared/map';
import { SketchMap } from './SketchMap';

function inputs(courseId: string, withRoute: boolean) {
  const b = getBundle(courseId)!;
  const stops: MapStop[] = b.places.map((p, i) => ({
    id: p.id,
    no: i + 1,
    name: p.name.en,
    category: p.category,
    geo: p.geo,
  }));
  const route = b.route.legs.flatMap((leg, i) => (i === 0 ? leg.path : leg.path.slice(1)));
  const legs: MapLeg[] = b.route.legs.flatMap((leg) => {
    const p = b.places.find((s) => s.id === leg.to);
    return p ? [{ path: leg.path, label: `~${p.walkMinFromPrev} min` }] : [];
  });
  return withRoute
    ? {
        stops,
        route,
        legs,
        start: { label: 'Daejeon Station', geo: b.course.start.geo },
        label: b.course.title.en,
        onSelect: () => {},
      }
    : { stops, label: b.course.title.en, onSelect: () => {} };
}

/** <text> 글자를 지운 SVG 마크업 */
function shape(container: HTMLElement): string {
  const svg = container.querySelector('svg')!.cloneNode(true) as SVGElement;
  svg.querySelectorAll('text').forEach((t) => (t.textContent = ''));
  return svg.outerHTML;
}

describe('옮긴 약도 = 원본 약도 (같은 입력)', () => {
  it.each([
    ['downtown-halfday', true],
    ['jungang-market', true],
    ['downtown-halfday', false],
    ['jungang-market', false],
  ] as const)('%s (경로 %s)', (courseId, withRoute) => {
    const props = inputs(courseId, withRoute);
    const a = render(<Original {...props} />);
    const want = shape(a.container);
    a.unmount();
    const b = render(<SketchMap {...props} text={{ stream: 'S', toStation: 'T' }} />);
    expect(shape(b.container)).toBe(want);
    // 핀 수·출발 표시가 실제로 그려졌는지(빈 그림끼리 같지 않게)
    expect(b.container.querySelectorAll('[data-testid^="map-pin-"]')).toHaveLength(4);
    if (withRoute) expect(b.container.querySelector('[data-testid="map-start"]')).not.toBeNull();
  });

  it('출발점이 없으면 꾸밈 글자는 props 문구로', () => {
    const props = inputs('downtown-halfday', false);
    const { container } = render(
      <SketchMap {...props} text={{ stream: '대전천', toStation: '대전역 방향 →' }} />,
    );
    const texts = [...container.querySelectorAll('text')].map((t) => t.textContent);
    expect(texts).toContain('대전천');
    expect(texts).toContain('대전역 방향 →');
  });
});

describe('지도 화면 CSS 변수가 모두 정의됨', () => {
  const read = (p: string) => readFileSync(resolve(process.cwd(), p), 'utf8');
  const files = {
    tokens: read('../app/src/styles/tokens.css'),
    global: read('src/styles/global.css'),
    stage: read('src/ui/stage.css'),
    screens: read('src/screens/screens.css'),
    pinyang: read('src/pinyang/pinyang.css'),
  };
  const defined = new Set(
    Object.values(files).flatMap((css) =>
      [...css.matchAll(/(--[a-z0-9-]+)\s*:/g)].map((m) => m[1]),
    ),
  );
  const used = (css: string) => [...css.matchAll(/var\((--[a-z0-9-]+)/g)].map((m) => m[1]);

  it.each([
    ['공유 지도 map.css', '../app/src/ui/map/map.css'],
    ['C4 map.css', 'src/screens/Map/map.css'],
    ['C5 confirm.css', 'src/screens/Confirm/confirm.css'],
    ['대화 틀 stage.css', 'src/ui/stage.css'],
    ['C7 order.css', 'src/screens/Order/order.css'],
    ['직원 staff.css', 'src/screens/Staff/staff.css'],
    ['화면 screens.css', 'src/screens/screens.css'],
  ])('%s', (_, path) => {
    const missing = [...new Set(used(read(path)))].filter((v) => !defined.has(v));
    expect(missing).toEqual([]);
  });

  it('분 칩 숫자 .num 클래스가 전역에 있음', () => {
    expect(files.global).toMatch(/\.num\s*\{/);
  });
});
