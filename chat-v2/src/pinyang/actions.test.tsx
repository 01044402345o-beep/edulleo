import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { act, render, renderHook } from '@testing-library/react';
import { ACTIONS, MOVING_MS, movingFor, TALK_STEP_MS, textOnlyMouthMs } from './actions';
import { FACE_CIRCLE, PAW_L, PAW_R } from './parts';
import { Pinyang } from './Pinyang';
import { PausableTimer, usePinyang } from './usePinyang';

// vitest는 chat/에서 돌아감
const CSS = readFileSync(resolve(process.cwd(), 'src/pinyang/pinyang.css'), 'utf8');

/** @keyframes 이름 → [백분율, translate x, y] 목록 (CSS 파일 그대로 읽음) */
function keyframes(name: string): [number, number, number][] {
  const start = CSS.indexOf(`@keyframes ${name} {`);
  expect(start, name).toBeGreaterThanOrEqual(0);
  let depth = 0;
  let end = start;
  for (let i = CSS.indexOf('{', start); i < CSS.length; i++) {
    if (CSS[i] === '{') depth++;
    if (CSS[i] === '}' && --depth === 0) {
      end = i;
      break;
    }
  }
  const body = CSS.slice(CSS.indexOf('{', start) + 1, end);
  const out: [number, number, number][] = [];
  for (const m of body.matchAll(/([\d%,\s\w]+?)\{([^}]*)\}/g)) {
    const sel = m[1].split(',').map((s) => s.trim());
    const tr = /translate\((-?[\d.]+)px,\s*(-?[\d.]+)px\)/.exec(m[2]);
    const [x, y] = tr ? [Number(tr[1]), Number(tr[2])] : [0, 0];
    for (const s of sel) {
      const pct = s === 'from' ? 0 : s === 'to' ? 100 : Number(s.replace('%', ''));
      out.push([pct, x, y]);
    }
  }
  if (!out.some(([p]) => p === 0)) out.push([0, 0, 0]);
  if (!out.some(([p]) => p === 100)) out.push([100, 0, 0]);
  return out.sort((a, b) => a[0] - b[0]);
}

describe('손 경로: 모든 중간 프레임에서 손과 얼굴 사이 간격(핀냥 몸 기준 좌표)이 쉬는 자세보다 줄지 않음', () => {
  const cases = [
    ['py-wave', PAW_R],
    ['py-point', PAW_L],
    ['py-cheer-l', PAW_L],
    ['py-cheer-r', PAW_R],
  ] as const;
  // 기준: 손(반지름 12 원) 외곽과 얼굴(원) 외곽 사이의 최단 간격이 쉬는 자세보다 줄지 않음.
  // - 간격은 핀냥 몸 기준 좌표(.whole 안)에서 잼. .whole 변형(점프 눌림·끄덕이기·갸웃)은 손과 얼굴에 똑같이 걸려
  //   화면 위 거리 값은 바뀌어도 '손이 얼굴을 가리는지'는 바꾸지 않음(같은 아핀 변환은 겹침을 보존) — 이 시험의 목적은 가림 여부.
  // - 손 회전은 손 원 중심 기준이라 외곽이 그대로.
  // - 얼굴만 움직이는 것은 .bodyg 숨쉬기(scaleY 1→1.02, 아래 끝 기준)뿐 → 두 끝값 모두에서 검사(쉬는 자세도 같은 조건).
  const PAW_R_SIZE = 12;
  const BODY_BOTTOM = 187; // HOOD 아래 끝 186 + 테두리
  const gap = (px: number, py: number, s: number) => {
    const cy = BODY_BOTTOM - (BODY_BOTTOM - FACE_CIRCLE.cy) * s;
    let min = Infinity;
    for (let k = 0; k < 720; k++) {
      const a = (k / 720) * 2 * Math.PI;
      const ex = FACE_CIRCLE.cx + FACE_CIRCLE.r * Math.cos(a);
      const ey = cy + FACE_CIRCLE.r * s * Math.sin(a);
      min = Math.min(min, Math.hypot(px - ex, py - ey));
    }
    return min - PAW_R_SIZE;
  };
  it.each(cases)('%s', (name, paw) => {
    const frames = keyframes(name);
    expect(frames.length).toBeGreaterThan(2);
    for (const s of [1, 1.02]) {
      const rest = gap(paw.cx, paw.cy, s);
      // 키프레임 사이는 직선(이징은 시간만 바꾸고, 쓰는 곡선은 넘침이 없음) — 구간마다 촘촘히 표본
      for (let i = 1; i < frames.length; i++) {
        const [, ax, ay] = frames[i - 1];
        const [, bx, by] = frames[i];
        for (let j = 0; j <= 40; j++) {
          const t = j / 40;
          const g = gap(paw.cx + ax + (bx - ax) * t, paw.cy + ay + (by - ay) * t, s);
          expect(
            g,
            `${name} s=${s} ${frames[i - 1][0]}%→${frames[i][0]}% t=${t}`,
          ).toBeGreaterThanOrEqual(rest - 1e-6);
        }
      }
    }
    // 먼저 옆(바깥)으로: 첫 움직임은 x가 얼굴 반대쪽으로
    const first = frames.find(([p, x, y]) => p > 0 && (x !== 0 || y !== 0))!;
    expect(Math.sign(first[1])).toBe(Math.sign(paw.cx - FACE_CIRCLE.cx));
    expect(Math.abs(first[1])).toBeGreaterThan(Math.abs(first[2]));
  });

  it('움직임 줄이기의 최종 자세 = 키프레임 마지막', () => {
    const last = (n: string) => keyframes(n).at(-1)!;
    const fixed = (sel: string) => {
      const m = new RegExp(
        `${sel.replace(/[[\]'.]/g, '\\$&')}\\s*\\{\\s*transform: translate\\((-?\\d+)px, (-?\\d+)px\\)`,
      ).exec(CSS);
      return m ? [Number(m[1]), Number(m[2])] : null;
    };
    expect(fixed(".pinyang[data-reduce='true'][data-act='point'] .paw-l")).toEqual(
      last('py-point').slice(1),
    );
    expect(fixed(".pinyang[data-reduce='true'][data-act='cheer'] .paw-l")).toEqual(
      last('py-cheer-l').slice(1),
    );
    expect(fixed(".pinyang[data-reduce='true'][data-act='cheer'] .paw-r")).toEqual(
      last('py-cheer-r').slice(1),
    );
  });
});

describe('움직임 줄이기: 반복 애니메이션 없음', () => {
  it('모든 행동·효과에서 animation-iteration-count가 무한인 요소 0', () => {
    const style = document.createElement('style');
    style.textContent = CSS;
    document.head.appendChild(style);
    try {
      for (const [name, spec] of Object.entries(ACTIONS)) {
        const { container, unmount } = render(
          <Pinyang face="idle" act={spec.act} fx={spec.fx} reduce />,
        );
        const els = [container.querySelector('svg')!, ...container.querySelectorAll('svg *')];
        const infinite = els.filter((el) => {
          const cs = getComputedStyle(el);
          return (
            cs.animationIterationCount === 'infinite' ||
            /\binfinite\b/.test(cs.animation) ||
            (cs.animationName !== '' && cs.animationName !== 'none')
          );
        });
        expect(infinite.length, name).toBe(0);
        unmount();
      }
      // 시험이 실제로 CSS를 읽는지 확인: 줄이기를 끄면 반복이 보여야 함
      const { container } = render(<Pinyang act="walk" fx="listen" reduce={false} />);
      const walking = [...container.querySelectorAll('svg *')].filter((el) =>
        /\binfinite\b/.test(getComputedStyle(el).animation),
      );
      expect(walking.length).toBeGreaterThan(0);
    } finally {
      style.remove();
    }
  });
});

describe('입·자막만 모드', () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => vi.useRealTimers());

  it('자막만 모드 입 시간 = 글자 수 × 60ms, 최대 6초', () => {
    expect(textOnlyMouthMs('')).toBe(0);
    expect(textOnlyMouthMs('Hello')).toBe(300);
    expect(textOnlyMouthMs('안녕하세요')).toBe(300);
    expect(textOnlyMouthMs('x'.repeat(100))).toBe(6000);
    expect(textOnlyMouthMs('x'.repeat(101))).toBe(6000);
  });

  it('말하는 동안 150ms마다 입이 바뀌고, 멈추면 표정 입으로', () => {
    const { result } = renderHook(() => usePinyang({ reduceSetting: false }));
    act(() => result.current.talking(true));
    const seen = new Set<string | undefined>();
    for (let i = 0; i < 6; i++) {
      act(() => vi.advanceTimersByTime(TALK_STEP_MS));
      seen.add(result.current.mouth);
    }
    expect(seen.size).toBeGreaterThan(1);
    act(() => result.current.talking(false));
    expect(result.current.mouth).toBeUndefined();
  });

  it('움직임 줄이기: 가짜 시계로 시간이 가도 입모양이 바뀌지 않음', () => {
    const { result } = renderHook(() => usePinyang({ reduceSetting: true }));
    act(() => result.current.talking(true));
    act(() => result.current.boundary());
    for (let i = 0; i < 20; i++) {
      act(() => vi.advanceTimersByTime(TALK_STEP_MS));
      expect(result.current.mouth).toBeUndefined();
      expect(result.current.pinyangProps.mouth).toBeUndefined();
    }
  });

  it('자막만 모드: 글 길이만큼 움직이고 멈춤', () => {
    const { result } = renderHook(() => usePinyang({ reduceSetting: false }));
    act(() => void result.current.textOnly('Hello there'));
    act(() => vi.advanceTimersByTime(TALK_STEP_MS * 2));
    expect(result.current.isTalking).toBe(true);
    act(() => vi.advanceTimersByTime(textOnlyMouthMs('Hello there')));
    expect(result.current.isTalking).toBe(false);
    expect(result.current.mouth).toBeUndefined();
  });

  it('화면이 숨겨지면 입 타이머·움직임 멈춤', () => {
    const { result } = renderHook(() => usePinyang({ reduceSetting: false }));
    act(() => result.current.talking(true));
    act(() => vi.advanceTimersByTime(TALK_STEP_MS * 2));
    const hidden = vi.spyOn(document, 'hidden', 'get').mockReturnValue(true);
    act(() => void document.dispatchEvent(new Event('visibilitychange')));
    expect(result.current.paused).toBe(true);
    expect(result.current.pinyangProps.paused).toBe(true);
    expect(result.current.mouth).toBeUndefined();
    hidden.mockReturnValue(false);
    act(() => void document.dispatchEvent(new Event('visibilitychange')));
    expect(result.current.paused).toBe(false);
    hidden.mockRestore();
  });
});

describe('행동 연속 호출', () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => vi.useRealTimers());

  it('이전 행동·효과가 남지 않고, 이전 타이머가 새 행동을 끊지 않음', () => {
    const { result } = renderHook(() => usePinyang({ reduceSetting: false }));
    act(() => result.current.play('cheer'));
    expect(result.current).toMatchObject({ act: 'cheer', fx: 'sparkle', face: 'happy' });
    act(() => vi.advanceTimersByTime(500));
    act(() => result.current.play('point'));
    expect(result.current).toMatchObject({ act: 'point', fx: 'none' });
    act(() => vi.advanceTimersByTime(2000)); // cheer의 1초 타이머가 point를 지우지 않음
    expect(result.current.act).toBe('point');
    act(() => result.current.play('tilt'));
    expect(result.current).toMatchObject({ act: 'tilt', fx: 'q', face: 'tilt' });
    act(() => result.current.play('worry'));
    expect(result.current).toMatchObject({ act: 'none', fx: 'sweat', face: 'worry' });
    act(() => result.current.play('nod'));
    expect(result.current.fx).toBe('none');
  });

  it('한 번 하는 행동은 끝나면 기본 자세, 같은 행동을 다시 부르면 처음부터(actKey)', () => {
    const { result } = renderHook(() => usePinyang({ reduceSetting: false }));
    act(() => result.current.play('wave'));
    const k1 = result.current.pinyangProps.actKey;
    act(() => vi.advanceTimersByTime(ACTIONS.wave.ms));
    expect(result.current.act).toBe('none');
    act(() => result.current.play('wave'));
    expect(result.current.act).toBe('wave');
    expect(result.current.pinyangProps.actKey).toBeGreaterThan(k1);
  });

  it('Pinyang: actKey가 바뀌면 data-act를 none으로 한 번 끊었다가 되돌림', () => {
    const { container, rerender } = render(<Pinyang act="wave" actKey={1} />);
    const svg = container.querySelector('svg')!;
    const obs = new MutationObserver(() => undefined);
    obs.observe(svg, { attributes: true, attributeFilter: ['data-act'], attributeOldValue: true });
    rerender(<Pinyang act="wave" actKey={2} />);
    // 값 순서: wave → none → wave (기록의 oldValue: 'wave', 'none')
    expect(obs.takeRecords().map((r) => r.oldValue)).toEqual(['wave', 'none']);
    expect(svg.getAttribute('data-act')).toBe('wave');
    rerender(<Pinyang act="wave" actKey={2} />);
    expect(obs.takeRecords()).toHaveLength(0); // actKey가 그대로면 끊지 않음
    obs.disconnect();
  });
});

describe('자리', () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => vi.useRealTimers());

  it('등장·자리로·움직임 줄이기 흐려짐', () => {
    expect(movingFor('intro', 'full', false)).toBe('appear');
    expect(movingFor('full', 'dock', false)).toBe('dock');
    expect(movingFor('dock', 'mini', false)).toBeNull();
    expect(movingFor('dock', 'mini', true)).toBe('fade');
    expect(movingFor('dock', 'dock', true)).toBeNull();
  });

  it('훅: 자리 바뀜 표시는 정해진 시간 뒤 사라짐', () => {
    const { result } = renderHook(() =>
      usePinyang({ initialPlace: 'intro', reduceSetting: false }),
    );
    act(() => result.current.play('appear'));
    expect(result.current.slotProps).toMatchObject({
      'data-place': 'full',
      'data-moving': 'appear',
    });
    act(() => vi.advanceTimersByTime(MOVING_MS.appear));
    expect(result.current.slotProps['data-moving']).toBeUndefined();
    act(() => result.current.setPlace('dock'));
    expect(result.current.moving).toBe('dock');
  });

  it('훅: 움직임 줄이기면 자리 바뀜은 흐려짐만', () => {
    const { result } = renderHook(() => usePinyang({ initialPlace: 'intro', reduceSetting: true }));
    act(() => result.current.play('appear'));
    expect(result.current.moving).toBe('fade');
    act(() => vi.advanceTimersByTime(MOVING_MS.fade));
    expect(result.current.moving).toBeNull();
    act(() => result.current.setPlace('mini'));
    expect(result.current.slotProps).toMatchObject({
      'data-moving': 'fade',
      'data-reduce': 'true',
    });
  });
});

describe('R1 보완', () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => vi.useRealTimers());

  it('새 행동은 말하기·자막 타이머·등장 움직임까지 정리', () => {
    const { result } = renderHook(() =>
      usePinyang({ initialPlace: 'intro', reduceSetting: false }),
    );
    act(() => result.current.play('talk'));
    expect(result.current.isTalking).toBe(true);
    act(() => result.current.play('listen'));
    expect(result.current.isTalking).toBe(false);
    act(() => result.current.play('appear'));
    expect(result.current.moving).toBe('appear');
    act(() => result.current.play('point'));
    expect(result.current.moving).toBeNull();
    // 자막만 말하기 도중 'talk' — 이전 자막 타이머가 새 말하기를 끊지 않음
    act(() => void result.current.textOnly('Hi'));
    act(() => result.current.play('talk'));
    act(() => vi.advanceTimersByTime(textOnlyMouthMs('Hi') + 500));
    expect(result.current.isTalking).toBe(true);
  });

  it('이전 발화의 취소 함수는 새 발화를 멈추지 않음', () => {
    const { result } = renderHook(() => usePinyang({ reduceSetting: false }));
    let cancelA = () => {};
    act(() => void (cancelA = result.current.textOnly('first sentence here')));
    act(() => void result.current.textOnly('second'));
    act(() => cancelA());
    expect(result.current.isTalking).toBe(true);
    act(() => vi.advanceTimersByTime(textOnlyMouthMs('second')));
    expect(result.current.isTalking).toBe(false);
  });

  it('화면이 숨겨진 동안 행동 시계도 멈추고, 돌아오면 남은 시간만큼', () => {
    const { result } = renderHook(() => usePinyang({ reduceSetting: false }));
    act(() => result.current.play('wave'));
    act(() => vi.advanceTimersByTime(400));
    const hidden = vi.spyOn(document, 'hidden', 'get').mockReturnValue(true);
    act(() => void document.dispatchEvent(new Event('visibilitychange')));
    act(() => vi.advanceTimersByTime(5000));
    expect(result.current.act).toBe('wave');
    hidden.mockReturnValue(false);
    act(() => void document.dispatchEvent(new Event('visibilitychange')));
    act(() => vi.advanceTimersByTime(799));
    expect(result.current.act).toBe('wave');
    act(() => vi.advanceTimersByTime(1));
    expect(result.current.act).toBe('none');
    hidden.mockRestore();
  });

  it('숨겨진 동안 새로 시작한 행동·자막도 시계가 멈춰 있음', () => {
    const { result } = renderHook(() => usePinyang({ reduceSetting: false }));
    const hidden = vi.spyOn(document, 'hidden', 'get').mockReturnValue(true);
    act(() => void document.dispatchEvent(new Event('visibilitychange')));
    act(() => result.current.play('wave'));
    act(() => void result.current.textOnly('Hello'));
    act(() => vi.advanceTimersByTime(10_000));
    expect(result.current.isTalking).toBe(true);
    hidden.mockReturnValue(false);
    act(() => void document.dispatchEvent(new Event('visibilitychange')));
    act(() => vi.advanceTimersByTime(textOnlyMouthMs('Hello')));
    expect(result.current.isTalking).toBe(false);
    hidden.mockRestore();
  });

  it('자리 상자도 숨김 표시를 받음(CSS가 자리 움직임을 멈춤)', () => {
    const { result } = renderHook(() => usePinyang({ reduceSetting: false }));
    const hidden = vi.spyOn(document, 'hidden', 'get').mockReturnValue(true);
    act(() => void document.dispatchEvent(new Event('visibilitychange')));
    expect(result.current.slotProps['data-paused']).toBe('true');
    hidden.mockRestore();
    const rule = CSS.slice(CSS.indexOf(".py-slot[data-paused='true'] {"));
    expect(rule.slice(0, rule.indexOf('}'))).toContain('animation-play-state: paused !important;');
  });

  it('PausableTimer: 멈춤·이어서·지우기', () => {
    const fn = vi.fn();
    const t = new PausableTimer();
    t.start(fn, 1000);
    vi.advanceTimersByTime(300);
    t.pause();
    vi.advanceTimersByTime(5000);
    expect(fn).not.toHaveBeenCalled();
    t.resume();
    vi.advanceTimersByTime(699);
    expect(fn).not.toHaveBeenCalled();
    vi.advanceTimersByTime(1);
    expect(fn).toHaveBeenCalledTimes(1);
    t.start(fn, 100);
    t.clear();
    t.resume();
    vi.advanceTimersByTime(1000);
    expect(fn).toHaveBeenCalledTimes(1);
  });

  it('같은 효과(cheer→cheer)도 data-fx를 끊었다 되돌림', () => {
    const { container, rerender } = render(<Pinyang act="cheer" fx="sparkle" actKey={1} />);
    const svg = container.querySelector('svg')!;
    const obs = new MutationObserver(() => undefined);
    obs.observe(svg, { attributes: true, attributeFilter: ['data-fx'], attributeOldValue: true });
    rerender(<Pinyang act="cheer" fx="sparkle" actKey={2} />);
    expect(obs.takeRecords().map((r) => r.oldValue)).toEqual(['sparkle', 'none']);
    obs.disconnect();
  });

  it('자리 상자: 같은 움직임이 다시 오면 data-moving을 끊었다 되돌림', () => {
    function Slot() {
      const py = usePinyang({ initialPlace: 'intro', reduceSetting: false });
      return (
        <>
          <div {...py.slotProps} data-testid="slot" />
          <button onClick={() => py.play('appear')}>appear</button>
        </>
      );
    }
    const { getByTestId, getByText } = render(<Slot />);
    act(() => getByText('appear').click());
    const slot = getByTestId('slot');
    expect(slot.getAttribute('data-moving')).toBe('appear');
    const obs = new MutationObserver(() => undefined);
    obs.observe(slot, {
      attributes: true,
      attributeFilter: ['data-moving'],
      attributeOldValue: true,
    });
    act(() => vi.advanceTimersByTime(200));
    act(() => getByText('appear').click());
    expect(obs.takeRecords().map((r) => r.oldValue)).toEqual(['appear', null]);
    expect(slot.getAttribute('data-moving')).toBe('appear');
    obs.disconnect();
  });
});
