import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { render } from '@testing-library/react';
import type { SttState } from '../types';
import { SKETCH_EAR_TIP, sketchEars } from './map/sketchConstants';
import { Pinyang, type PinyangEyes, type PinyangExtra, type PinyangMouth } from './Pinyang';
import { FACE_WORRIED, REPLY_FACE, practiceFace, resultFace } from './pinyangFaces';

const noop = () => {};
const fail = { retry: noop, showStaff: noop };

describe('practiceFace 우선순위 (T6.22 계획 R1 M-03)', () => {
  it.each<[string, SttState, boolean, ReturnType<typeof practiceFace>]>([
    ['미지원', { status: 'unsupported', actions: { showStaff: noop } }, false, FACE_WORRIED],
    ['실패 denied', { status: 'denied', actions: fail }, false, FACE_WORRIED],
    ['실패 no-speech', { status: 'no-speech', actions: fail }, false, FACE_WORRIED],
    ['실패 + empty 표시가 남아도 실패', { status: 'timeout', actions: fail }, true, FACE_WORRIED],
    ['빈 인식 (empty && idle)', { status: 'idle' }, true, FACE_WORRIED],
    [
      '권한 요청 (empty가 남아도 진행 상태 우선)',
      { status: 'requesting' },
      true,
      { eyes: 'open', mouth: 'o' },
    ],
    ['듣는 중', { status: 'listening' }, false, { eyes: 'open', mouth: 'closed', extra: 'listen' }],
    ['처리 중', { status: 'processing' }, false, { eyes: 'open', mouth: 'flat', extra: 'dots' }],
    [
      '결과 직전',
      { status: 'result', transcript: 'x' },
      false,
      { eyes: 'open', mouth: 'flat', extra: 'dots' },
    ],
    ['대기', { status: 'idle' }, false, { eyes: 'open', mouth: 'closed' }],
  ])('%s', (_, stt, empty, want) => {
    expect(practiceFace(stt, empty)).toEqual(want);
  });
});

describe('결과·응답 표정', () => {
  it('결과: 좋음 = 신남 + 반짝, 아쉬움 = 윙크 응원', () => {
    expect(resultFace(true)).toEqual({ eyes: 'happy', mouth: 'yay', extra: 'sparkle' });
    expect(resultFace(false)).toEqual({ eyes: 'wink', mouth: 'closed' });
  });

  it('응답 4종은 서로 다른 표정', () => {
    const keys = Object.values(REPLY_FACE).map((f) => JSON.stringify(f));
    expect(new Set(keys).size).toBe(4);
  });
});

describe('Pinyang 그림 (T6.22 표정 확장)', () => {
  const EYES: PinyangEyes[] = ['open', 'wink', 'happy', 'wide', 'sleepy', 'sad', 'love'];
  const MOUTHS: PinyangMouth[] = ['closed', 'small', 'wide', 'o', 'yay', 'wobble', 'flat'];
  const EXTRAS: PinyangExtra[] = ['sparkle', 'zzz', 'sweat', 'listen', 'dots'];

  it('모든 표정 조합: 꾸밈 그림(aria-hidden·초점 없음), 글자·이모지 없음, viewBox 그대로', () => {
    for (const eyes of EYES)
      for (const mouth of MOUTHS) {
        const { container, unmount } = render(<Pinyang eyes={eyes} mouth={mouth} />);
        const svg = container.querySelector('svg')!;
        expect(svg).toHaveAttribute('aria-hidden', 'true');
        expect(svg).toHaveAttribute('focusable', 'false');
        expect(svg).toHaveAttribute('viewBox', '26 6 148 180');
        expect(svg.textContent).toBe('');
        expect(svg.querySelector('text')).toBeNull();
        unmount();
      }
  });

  it('표정마다 다른 그림 (같은 기본 위에 눈·입이 바뀜)', () => {
    const html = (p: Parameters<typeof Pinyang>[0]) =>
      render(<Pinyang {...p} />).container.querySelector('svg')!.innerHTML;
    expect(new Set(EYES.map((eyes) => html({ eyes }))).size).toBe(EYES.length);
    expect(new Set(MOUTHS.map((mouth) => html({ mouth }))).size).toBe(MOUTHS.length);
    expect(new Set(EXTRAS.map((extra) => html({ extra }))).size).toBe(EXTRAS.length);
  });

  it('size = 높이, 너비는 비율 (148:180), 장식 없으면 data-extra none', () => {
    const svg = render(<Pinyang size={72} />).container.querySelector('svg')!;
    expect(svg).toHaveAttribute('height', '72');
    expect(svg).toHaveAttribute('width', String(Math.round((72 * 148) / 180)));
    expect(svg).toHaveAttribute('data-extra', 'none');
  });
});

describe('움직임: 깜빡임은 음성 가이드 안에서만 (T6.22 계획 R1 M-01·M-04)', () => {
  const css = (f: string) =>
    readFileSync(resolve(process.cwd(), f), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '');

  it('pinyang 깜빡임 규칙의 선택자는 .ui-guide__pinyang 하위뿐', () => {
    const g = css('src/ui/GuidePlayer.css');
    const sels = [...g.matchAll(/([^{}]+)\{[^{}]*animation:\s*pinyang-blink/g)].map((m) =>
      m[1].trim(),
    );
    expect(sels).toEqual(['.ui-guide__pinyang .pinyang__eye']);
  });

  it('다른 화면 CSS에는 핀냥 애니메이션이 없음', () => {
    for (const f of [
      'src/screens/Practice/practice.css',
      'src/screens/Result/result.css',
      'src/screens/Staff/staff.css',
      'src/screens/Reply/reply.css',
      'src/screens/Saved/Saved.css',
      'src/screens/Order/order.css',
      'src/ui/map/map.css',
    ]) {
      const rules = [...css(f).matchAll(/([^{}]*pinyang[^{}]*)\{([^{}]*)\}/g)];
      for (const [, sel, body] of rules)
        expect(`${sel}${body}`).not.toMatch(/animation|transition/);
    }
  });
});

describe('지도 핀 귀 경계 (T6.22 계획 R1 H-01)', () => {
  it('약도: 귀 끝은 장애물 사각형(반 17) 안, 누름 원(25) 안, 좌우 대칭', () => {
    expect(Math.abs(SKETCH_EAR_TIP.x)).toBeLessThanOrEqual(17);
    expect(Math.abs(SKETCH_EAR_TIP.y)).toBeLessThanOrEqual(17);
    expect(Math.hypot(SKETCH_EAR_TIP.x, SKETCH_EAR_TIP.y)).toBeLessThan(25);
    const nums = sketchEars(100, 50)
      .match(/-?\d+(\.\d+)?/g)!
      .map(Number);
    const xs = nums.filter((_, i) => i % 2 === 0);
    const ys = nums.filter((_, i) => i % 2 === 1);
    for (const x of xs) expect(Math.abs(x - 100)).toBeLessThanOrEqual(17);
    for (const y of ys) expect(Math.abs(y - 50)).toBeLessThanOrEqual(17);
    expect(xs.reduce((a, b) => a + b, 0) / xs.length).toBeCloseTo(100);
  });

  it('타일: 귀 삼각형 꼭짓점이 36px 상자 안(중심 18,18 기준 사각형 반 18, 누름 원 22 안), 포인터 없음', () => {
    const m = css();
    function css() {
      return readFileSync(resolve(process.cwd(), 'src/ui/map/map.css'), 'utf8');
    }
    expect(m).toMatch(/\.cmap-pin__dot::after\s*\{[^}]*\}/);
    expect(m).toMatch(/pointer-events: none;/);
    const polys = [
      ...m.matchAll(/\.cmap-pin__dot::(?:before|after)\s*\{\s*clip-path: polygon\(([^)]*)\)/g),
    ];
    expect(polys).toHaveLength(2);
    for (const [, p] of polys)
      for (const pt of p.split(',')) {
        const [x, y] = pt
          .trim()
          .split(/\s+/)
          .map((v) => parseFloat(v) - 18);
        expect(Math.abs(x)).toBeLessThanOrEqual(18);
        expect(Math.abs(y)).toBeLessThanOrEqual(18);
        expect(Math.hypot(x, y)).toBeLessThan(22);
      }
  });
});
