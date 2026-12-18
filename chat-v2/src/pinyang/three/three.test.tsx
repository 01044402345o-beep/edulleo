/**
 * 3D 핀냥 (task CV3.3): props → 3D 대응표, 2D 대체 경로, 그리기 하나·정리.
 * jsdom에는 WebGL이 없으므로 그리기(View)는 가짜로 바꿔 끼워(__resetForTest) 연결만 시험합니다.
 */
import { act, render } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ACTIONS as ACTIONS_2D, CSS_ACTS } from '../actions';
import { FACE_NAMES, FACES, MOUTHS } from '../faces';
import { Pinyang } from '../Pinyang';
import { ACTIONS3D } from './character';
import { __resetForTest, can3D, GRACE_MS, isBroken, isLowEnd } from './host';
import { ACT_3D, face3D, HELD_3D, nextActOnNone, shownMouth } from './mapping';
import type { View, ViewState } from './scene';

describe('props → 3D 대응표', () => {
  it.each(FACE_NAMES)('표정 %s: 2D의 눈·입·눈썹 그대로', (f) => {
    const m = face3D(f);
    expect(m.eye).toBe(FACES[f].eye);
    expect(m.mouth).toBe(FACES[f].mouth);
    expect(m.brow).toBe(FACES[f].brow);
    expect(m.blush).toBeGreaterThan(0);
    expect(m.blush).toBeLessThanOrEqual(1);
  });

  it('갸웃은 머리 기울임 + 납작 입 + 한쪽 눈썹, 걱정은 슬픈 눈 + 물결 입 + 슬픈 눈썹, 듣기는 큰 눈 + 닫은 입', () => {
    expect(face3D('tilt')).toMatchObject({ tilt: 1, mouth: 'flat', brow: 'tilt' });
    expect(face3D('worry')).toMatchObject({ tilt: 0, eye: 'sad', mouth: 'wobble', brow: 'sad' });
    expect(face3D('listen')).toMatchObject({ eye: 'wide', mouth: 'closed' });
    for (const f of FACE_NAMES) if (f !== 'tilt') expect(face3D(f).tilt).toBe(0);
  });

  it.each(MOUTHS)('입 %s: 말하는 입이 표정의 입을 덮어씀', (m) => {
    expect(shownMouth('happy', m)).toBe(m);
    expect(shownMouth('happy')).toBe('yay');
  });

  it('2D 행동 9가지가 모두 3D 행동이 있음', () => {
    for (const a of CSS_ACTS) expect(Object.keys(ACTIONS3D)).toContain(ACT_3D[a]);
    expect(ACT_3D.none).toBe('idle');
  });

  it('유지 행동(2D ms=null)은 3D에서도 반복, 한 번 하는 행동은 끝이 있음', () => {
    const held2D = new Set(
      Object.values(ACTIONS_2D)
        .filter((s) => s.ms === null && s.act !== 'none')
        .map((s) => ACT_3D[s.act]),
    );
    for (const a of held2D) expect(HELD_3D.has(a)).toBe(true);
    for (const [name, def] of Object.entries(ACTIONS3D)) {
      const loop = 'loop' in def && def.loop === true;
      expect(HELD_3D.has(name as never), name).toBe(loop);
    }
    expect(nextActOnNone('point')).toBe('idle');
    expect(nextActOnNone('wave')).toBeNull(); // 손 흔들기는 끝까지 하고 가만히로
  });

  it.each(Object.keys(ACTIONS3D))('행동 %s: 모든 순간의 자세가 유한한 값', (name) => {
    const def = ACTIONS3D[name as keyof typeof ACTIONS3D];
    for (const m of [0, 1])
      for (let i = 0; i <= 20; i++) {
        const u = i / 20;
        const p = def.fn(u, u * def.dur, m);
        const nums = [
          p.y,
          p.sq,
          p.rx,
          p.ry,
          p.rz,
          p.ear,
          p.tail,
          ...p.pl,
          ...p.pr,
          ...p.fl,
          ...p.fr,
        ];
        for (const n of nums) expect(Number.isFinite(n)).toBe(true);
      }
  });

  it('한 번 하는 행동은 가만히 자세에서 시작해 가만히 자세로 끝남(이음매 없음)', () => {
    for (const name of ['wave', 'jump', 'cheer', 'nod'] as const) {
      const def = ACTIONS3D[name];
      for (const u of [0, 1]) {
        const p = def.fn(u, u * def.dur, 1);
        for (const n of [p.y, p.rx, p.rz, ...p.pl, ...p.pr]) expect(Math.abs(n)).toBeLessThan(0.02);
      }
    }
  });
});

describe('3D를 쓸지 판단', () => {
  it('jsdom(시험 환경)에서는 3D를 쓰지 않음', () => {
    expect(can3D()).toBe(false);
  });

  it('코어 2개 이하·메모리 2GB 이하면 저사양', () => {
    const nav = (o: object) => o as Navigator;
    expect(isLowEnd(nav({ hardwareConcurrency: 2 }))).toBe(true);
    expect(isLowEnd(nav({ hardwareConcurrency: 8, deviceMemory: 2 }))).toBe(true);
    expect(isLowEnd(nav({ hardwareConcurrency: 8, deviceMemory: 4 }))).toBe(false);
    expect(isLowEnd(nav({ hardwareConcurrency: 4 }))).toBe(false); // 메모리를 모르면 코어만
  });

  it('jsdom에서 Pinyang은 2D SVG 하나만 그림(기존 모습 그대로)', () => {
    const { container } = render(<Pinyang face="worry" fx="sweat" />);
    expect(container.querySelector('.py-box')).toBeNull();
    expect(container.firstElementChild?.tagName.toLowerCase()).toBe('svg');
    expect(container.querySelector('svg.pinyang')).toHaveAttribute('data-face', 'worry');
  });
});

/** 가짜 그리기: attach는 firstFrame을 직접 끝낼 수 있게 */
function fakeView() {
  const calls = { attach: 0, detach: 0, dispose: 0, updates: [] as ViewState[] };
  let lost: (() => void) | null = null;
  let finish: (() => void) | null = null;
  let failFirst: ((e: unknown) => void) | null = null;
  const view: View = {
    attach(host, onLost) {
      calls.attach++;
      lost = onLost;
      host.appendChild(document.createElement('canvas'));
      return new Promise<void>((res, rej) => {
        finish = res;
        failFirst = rej;
      });
    },
    detach() {
      calls.detach++;
    },
    update(s) {
      calls.updates.push(s);
    },
    dispose() {
      calls.dispose++;
    },
    inspect: () => ({ act: 'idle', actE: 0, tilt: 0, blink: -1, renders: 0 }),
  };
  return {
    view,
    calls,
    firstFrame: () => finish?.(),
    failFirstFrame: (e: unknown) => failFirst?.(e),
    loseContext: () => lost?.(),
  };
}

describe('3D 연결 (가짜 그리기)', () => {
  const origUA = Object.getOwnPropertyDescriptor(window.navigator, 'userAgent');
  beforeEach(() => {
    vi.useFakeTimers();
    vi.spyOn(window.navigator, 'userAgent', 'get').mockReturnValue('Mozilla/5.0 Test');
    vi.spyOn(window.navigator, 'hardwareConcurrency', 'get').mockReturnValue(8);
    vi.stubGlobal('WebGLRenderingContext', function WebGLRenderingContext() {});
    vi.spyOn(console, 'warn').mockImplementation(() => {});
  });
  afterEach(() => {
    __resetForTest();
    vi.useRealTimers();
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
    if (origUA) Object.defineProperty(window.navigator, 'userAgent', origUA);
  });

  const flush = () => act(async () => {});

  it('2D를 먼저 그리고, 첫 3D 그림이 준비되면 같은 상자에서 3D로 바뀜', async () => {
    const f = fakeView();
    const loader = vi.fn(async () => f.view);
    __resetForTest(loader);
    expect(can3D()).toBe(true);
    const { container } = render(<Pinyang face="tilt" act="tilt" fx="q" actKey={1} />);
    const box = container.querySelector('.py-box')!;
    expect(box).toHaveAttribute('data-mode', 'wait');
    expect(box).toHaveAttribute('aria-hidden', 'true');
    expect(box.querySelector('svg.pinyang')).toHaveAttribute('data-fx', 'q'); // 2D가 바로 보임
    await flush();
    expect(loader).toHaveBeenCalledTimes(1);
    expect(f.calls.attach).toBe(1);
    expect(box.querySelector('.py-gl canvas')).not.toBeNull();
    expect(f.calls.updates.at(-1)).toMatchObject({ face: 'tilt', act: 'tilt', actKey: 1 });
    await act(async () => f.firstFrame());
    expect(container.querySelector('.py-box')).toHaveAttribute('data-mode', '3d');
    // 효과 층(2D SVG)은 그대로 남아 같은 data 속성을 가짐
    expect(container.querySelector('.py-box svg.pinyang')).toHaveAttribute('data-fx', 'q');
  });

  it('props가 바뀌면 그대로 3D에 전달(말하는 입·행동 다시·멈춤·움직임 줄이기)', async () => {
    const f = fakeView();
    __resetForTest(async () => f.view);
    const { rerender } = render(<Pinyang />);
    await flush();
    await act(async () => f.firstFrame());
    rerender(<Pinyang mouth="wide" />);
    expect(f.calls.updates.at(-1)).toMatchObject({ face: 'idle', mouth: 'wide', act: 'none' });
    rerender(<Pinyang act="wave" actKey={3} paused reduce />);
    expect(f.calls.updates.at(-1)).toMatchObject({
      act: 'wave',
      actKey: 3,
      paused: true,
      reduce: true,
      mouth: undefined,
    });
    rerender(<Pinyang act="dance" />); // 모르는 행동은 가만히
    expect(f.calls.updates.at(-1)).toMatchObject({ act: 'none' });
  });

  it('그리기는 앱에 하나: 두 번째 핀냥은 2D', async () => {
    const f = fakeView();
    __resetForTest(async () => f.view);
    const a = render(<Pinyang />);
    const b = render(<Pinyang />);
    await flush();
    expect(a.container.querySelector('.py-box')).not.toBeNull();
    expect(b.container.querySelector('.py-box')).toBeNull();
    expect(b.container.querySelector('svg.pinyang')).not.toBeNull();
    expect(f.calls.attach).toBe(1);
  });

  it('사라지면 떼어 내고, 잠시 뒤에도 아무도 쓰지 않으면 한 번만 해제', async () => {
    const f = fakeView();
    const loader = vi.fn(async () => f.view);
    __resetForTest(loader);
    const a = render(<Pinyang />);
    await flush();
    await act(async () => f.firstFrame());
    a.unmount();
    expect(f.calls.detach).toBe(1);
    expect(f.calls.dispose).toBe(0);
    // 다음 화면이 곧 빌리면 그대로 다시 씀(새로 만들지 않음)
    const b = render(<Pinyang />);
    await flush();
    expect(loader).toHaveBeenCalledTimes(1);
    expect(f.calls.attach).toBe(2);
    b.unmount();
    await act(async () => vi.advanceTimersByTime(GRACE_MS + 10));
    expect(f.calls.dispose).toBe(1);
    await act(async () => vi.advanceTimersByTime(GRACE_MS * 2));
    expect(f.calls.dispose).toBe(1);
  });

  it('불러오기 실패면 2D로 바뀌고 이후로도 2D', async () => {
    const loader = vi.fn(async (): Promise<View> => {
      throw new Error('no webgl');
    });
    __resetForTest(loader);
    const { container } = render(<Pinyang face="happy" />);
    expect(container.querySelector('.py-box')).not.toBeNull();
    await flush();
    expect(container.querySelector('.py-box')).toBeNull();
    expect(container.querySelector('svg.pinyang')).toHaveAttribute('data-face', 'happy');
    expect(isBroken()).toBe(true);
    const again = render(<Pinyang />);
    expect(again.container.querySelector('.py-box')).toBeNull();
    expect(loader).toHaveBeenCalledTimes(1);
  });

  it('첫 그리기 실패면 해제하고 2D', async () => {
    const f = fakeView();
    __resetForTest(async () => f.view);
    const { container } = render(<Pinyang />);
    await flush();
    await act(async () => f.failFirstFrame(new Error('shader')));
    expect(container.querySelector('.py-box')).toBeNull();
    expect(f.calls.dispose).toBe(1);
    expect(can3D()).toBe(false);
  });

  it('WebGL 연결이 끊기면 해제하고 2D로 고정', async () => {
    const f = fakeView();
    __resetForTest(async () => f.view);
    const { container } = render(<Pinyang />);
    await flush();
    await act(async () => f.firstFrame());
    expect(container.querySelector('.py-box')).toHaveAttribute('data-mode', '3d');
    await act(async () => f.loseContext());
    expect(container.querySelector('.py-box')).toBeNull();
    expect(container.querySelector('svg.pinyang')).not.toBeNull();
    expect(f.calls.dispose).toBe(1);
    expect(can3D()).toBe(false);
  });

  it('저사양이면 3D 조각을 부르지 않음', async () => {
    vi.spyOn(window.navigator, 'hardwareConcurrency', 'get').mockReturnValue(2);
    const loader = vi.fn(async () => fakeView().view);
    __resetForTest(loader);
    const { container } = render(<Pinyang />);
    await flush();
    expect(container.querySelector('.py-box')).toBeNull();
    expect(loader).not.toHaveBeenCalled();
  });
});

describe('검토 r1: 떼어 둔 동안 망가짐·만드는 중 다시 빌림 (CV3-01·03)', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.spyOn(window.navigator, 'userAgent', 'get').mockReturnValue('Mozilla/5.0 Test');
    vi.spyOn(window.navigator, 'hardwareConcurrency', 'get').mockReturnValue(8);
    vi.stubGlobal('WebGLRenderingContext', function WebGLRenderingContext() {});
    vi.spyOn(console, 'warn').mockImplementation(() => {});
  });
  afterEach(() => {
    __resetForTest();
    vi.useRealTimers();
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });
  const flush = () => act(async () => {});

  it('CV3-01: 화면에서 떼어 둔 동안 연결이 끊기면 바로 해제하고, 다음 화면은 2D', async () => {
    const f = fakeView();
    let broken: (() => void) | null = null;
    __resetForTest(async (onBroken) => {
      broken = onBroken;
      return f.view;
    });
    const a = render(<Pinyang />);
    await flush();
    await act(async () => f.firstFrame());
    a.unmount(); // 떼어 둠(유예 시간 동안 보관)
    expect(f.calls.detach).toBe(1);
    await act(async () => broken!()); // 장면이 '연결 끊김'을 알려 옴(소유자 없음)
    expect(f.calls.dispose).toBe(1);
    expect(isBroken()).toBe(true);
    const b = render(<Pinyang face="happy" />);
    await flush();
    expect(b.container.querySelector('.py-box')).toBeNull();
    expect(b.container.querySelector('svg.pinyang')).toHaveAttribute('data-face', 'happy');
    expect(f.calls.attach).toBe(1);
  });

  it('CV3-03: 만드는 시간이 유예 시간보다 길어도 다시 빌리면 하나만 만듦', async () => {
    const f = fakeView();
    let done!: (v: View) => void;
    const loader = vi.fn(() => new Promise<View>((r) => (done = r)));
    __resetForTest(loader);
    const a = render(<Pinyang />);
    await flush();
    a.unmount();
    await act(async () => vi.advanceTimersByTime(GRACE_MS + 50));
    const b = render(<Pinyang />);
    await flush();
    expect(loader).toHaveBeenCalledTimes(1);
    await act(async () => done(f.view));
    expect(f.calls.dispose).toBe(0);
    expect(f.calls.attach).toBe(1);
    await act(async () => f.firstFrame());
    expect(b.container.querySelector('.py-box')).toHaveAttribute('data-mode', '3d');
  });

  it('CV3-03: 다시 빌리지 않으면 다 만든 뒤 한 번만 해제', async () => {
    const f = fakeView();
    let done!: (v: View) => void;
    const loader = vi.fn(() => new Promise<View>((r) => (done = r)));
    __resetForTest(loader);
    const a = render(<Pinyang />);
    await flush();
    a.unmount();
    await act(async () => vi.advanceTimersByTime(GRACE_MS + 50));
    expect(f.calls.dispose).toBe(0);
    await act(async () => done(f.view));
    expect(f.calls.dispose).toBe(1);
    expect(f.calls.attach).toBe(0);
    const b = render(<Pinyang />); // 그 뒤 새 화면은 새로 만듦(망가진 것은 아님)
    await flush();
    expect(loader).toHaveBeenCalledTimes(2);
    b.unmount();
  });
});
