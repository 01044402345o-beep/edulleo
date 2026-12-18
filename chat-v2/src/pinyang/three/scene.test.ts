/**
 * 3D 장면(scene.ts)을 가짜 WebGLRenderer로 실제 코드 그대로 돌림 (검토 CV3_r1).
 * three의 나머지(도형·재질·수학)는 진짜, 그리기와 환경맵만 가짜. 2D 캔버스·Path2D·ResizeObserver도 가짜.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

type Hook = ((r: FakeR) => void) | null;
type FakeR = {
  domElement: HTMLCanvasElement;
  debug: { checkShaderErrors: boolean; onShaderError: ((gl: unknown, p: unknown) => void) | null };
  gl: { isContextLost(): boolean; getProgramInfoLog(): string };
  lost: boolean;
  loop: ((t: number) => void) | null;
  disposed: number;
};
const hooks: { compile: Hook; render: Hook; last: FakeR | null } = {
  compile: null,
  render: null,
  last: null,
};

vi.mock('three', async (importOriginal) => {
  const t = await importOriginal<typeof import('three')>();
  class WebGLRenderer {
    domElement = document.createElement('canvas');
    shadowMap = { enabled: false, type: 0 };
    debug: FakeR['debug'] = { checkShaderErrors: true, onShaderError: null };
    outputColorSpace = '';
    toneMapping = 0;
    toneMappingExposure = 1;
    lost = false;
    disposed = 0;
    loop: FakeR['loop'] = null;
    gl = { isContextLost: () => this.lost, getProgramInfoLog: () => 'fake link error' };
    constructor() {
      hooks.last = this as unknown as FakeR;
    }
    getContext() {
      return this.gl;
    }
    setPixelRatio() {}
    setClearColor() {}
    setSize() {}
    forceContextLoss() {}
    dispose() {
      this.disposed++;
    }
    setAnimationLoop(f: FakeR['loop']) {
      this.loop = f;
    }
    async compileAsync() {
      hooks.compile?.(this as unknown as FakeR);
    }
    render() {
      hooks.render?.(this as unknown as FakeR);
    }
  }
  class PMREMGenerator {
    fromScene() {
      return { texture: null, dispose() {} };
    }
    dispose() {}
  }
  return { ...t, WebGLRenderer, PMREMGenerator };
});

import { createView, type ViewState } from './scene';

const S = (o: Partial<ViewState> = {}): ViewState => ({
  face: 'idle',
  act: 'none',
  actKey: 0,
  reduce: false,
  paused: false,
  ...o,
});

let now = 0;
/** n 프레임(16ms씩) 돌림 */
function frames(n: number) {
  for (let i = 0; i < n; i++) {
    now += 16;
    hooks.last!.loop?.(now);
  }
}

beforeEach(() => {
  hooks.compile = hooks.render = null;
  now = performance.now() + 1;
  const g = new Proxy(
    {},
    {
      get(_t, k) {
        if (k === 'createImageData')
          return (w: number, h: number) => ({ data: new Uint8ClampedArray(w * h * 4) });
        if (k === 'createRadialGradient' || k === 'createLinearGradient')
          return () => ({ addColorStop() {} });
        return () => {};
      },
      set: () => true,
    },
  );
  vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockImplementation(
    () => g as unknown as CanvasRenderingContext2D,
  );
  vi.stubGlobal(
    'Path2D',
    class {
      ellipse() {}
    },
  );
  vi.stubGlobal(
    'ResizeObserver',
    class {
      observe() {}
      disconnect() {}
    },
  );
  Object.defineProperty(document, 'visibilityState', { value: 'visible', configurable: true });
  vi.spyOn(console, 'error').mockImplementation(() => {});
});
afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

async function attached(onBroken = vi.fn(), s: Partial<ViewState> = {}) {
  const v = await createView({ onBroken });
  const host = document.createElement('div');
  const lost = vi.fn();
  const first = v.attach(host, lost);
  v.update(S(s));
  frames(1);
  await first;
  return { v, host, lost, onBroken };
}

describe('CV3-01 연결 끊김', () => {
  it('떼어 둔 동안 끊겨도 기록하고 관리 모듈에 알림, 다시 붙이면 거부', async () => {
    const { v, lost, onBroken } = await attached();
    v.detach();
    const r = hooks.last!;
    r.lost = true;
    r.domElement.dispatchEvent(new Event('webglcontextlost', { cancelable: true }));
    expect(onBroken).toHaveBeenCalledTimes(1);
    expect(lost).not.toHaveBeenCalled(); // 떼어 낸 화면에는 알리지 않음
    await expect(v.attach(document.createElement('div'), vi.fn())).rejects.toThrow(/lost/);
    v.dispose();
  });

  it('알림 없이 끊겨 있어도(isContextLost) 다시 붙일 때 거부', async () => {
    const { v } = await attached();
    v.detach();
    hooks.last!.lost = true;
    await expect(v.attach(document.createElement('div'), vi.fn())).rejects.toThrow(/lost/);
    v.dispose();
  });

  it('첫 그림 직후 끊겨 있으면 성공으로 보지 않음', async () => {
    const v = await createView();
    hooks.render = (r) => {
      r.lost = true;
    };
    const p = v.attach(document.createElement('div'), vi.fn());
    v.update(S());
    frames(1);
    await expect(p).rejects.toThrow(/lost/);
    v.dispose();
  });
});

describe('CV3-02 셰이더 실패', () => {
  it('미리 컴파일 중 셰이더 연결 실패면 만들기 실패(자원 해제)', async () => {
    hooks.compile = (r) => r.debug.onShaderError?.(r.gl, {});
    await expect(createView()).rejects.toThrow(/shader/);
    expect(hooks.last!.disposed).toBe(1);
  });

  it('첫 그림에서 셰이더 실패면 첫 그림 거부 + 관리 모듈에 알림', async () => {
    const onBroken = vi.fn();
    const v = await createView({ onBroken });
    hooks.render = (r) => r.debug.onShaderError?.(r.gl, {});
    const p = v.attach(document.createElement('div'), vi.fn());
    v.update(S());
    frames(1);
    await expect(p).rejects.toThrow(/shader/);
    expect(onBroken).toHaveBeenCalledTimes(1);
    v.dispose();
  });

  it('첫 그림 뒤에 새 재질이 실패해도 그 화면을 2D로(onLost) 바꾸고 그리기를 멈춤', async () => {
    const { v, lost, onBroken } = await attached();
    hooks.render = (r) => r.debug.onShaderError?.(r.gl, {});
    frames(1);
    expect(lost).toHaveBeenCalledTimes(1);
    expect(onBroken).toHaveBeenCalledTimes(1);
    expect(hooks.last!.loop).toBeNull();
    v.dispose();
  });
});

describe('CV3-04 새 명령의 none', () => {
  it('손 흔들기 도중 걱정(새 actKey, act none) → 바로 가만히로', async () => {
    const { v } = await attached(vi.fn(), { act: 'wave', actKey: 1 });
    frames(10);
    expect(v.inspect().act).toBe('wave');
    v.update(S({ face: 'worry', act: 'none', actKey: 2 }));
    frames(1);
    expect(v.inspect().act).toBe('idle');
    v.dispose();
  });

  it('점프 도중 말하기(새 actKey, act none) → 바로 가만히로', async () => {
    const { v } = await attached(vi.fn(), { act: 'jump', actKey: 1 });
    frames(5);
    v.update(S({ act: 'none', actKey: 2 }));
    frames(1);
    expect(v.inspect().act).toBe('idle');
    v.dispose();
  });

  it('같은 actKey에서 none(2D 타이머 끝)이면 한 번 행동은 끝까지', async () => {
    const { v } = await attached(vi.fn(), { act: 'wave', actKey: 1 });
    frames(10);
    v.update(S({ act: 'none', actKey: 1 }));
    frames(1);
    expect(v.inspect().act).toBe('wave');
    frames(200); // 1.9초 넘게
    expect(v.inspect().act).toBe('idle');
    v.dispose();
  });

  it('같은 행동을 새 키로 → 처음부터 다시', async () => {
    const { v } = await attached(vi.fn(), { act: 'wave', actKey: 1 });
    frames(40);
    expect(v.inspect().actE).toBeGreaterThan(0.5);
    v.update(S({ act: 'wave', actKey: 2 }));
    frames(1);
    expect(v.inspect().act).toBe('wave');
    expect(v.inspect().actE).toBeLessThan(0.05);
    v.dispose();
  });
});

describe('CV3-05 같은 props로 다시 렌더', () => {
  it('움직임 줄이기에서 같은 값이면 다시 그리지 않고, 바뀌면 한 번만 그림', async () => {
    const { v } = await attached(vi.fn(), { reduce: true });
    frames(5);
    const n = v.inspect().renders;
    for (let i = 0; i < 5; i++) {
      v.update(S({ reduce: true }));
      frames(2);
    }
    expect(v.inspect().renders).toBe(n);
    v.update(S({ reduce: true, mouth: 'wide' }));
    frames(3);
    expect(v.inspect().renders).toBe(n + 1);
    v.dispose();
  });
});

describe('CV3-06 재사용 장면', () => {
  it('갸웃 화면에서 기본 화면으로 바뀌면 첫 그림부터 기울기 0, 깜빡임 처음부터', async () => {
    const { v } = await attached(vi.fn(), { face: 'tilt', act: 'tilt', actKey: 1 });
    frames(90);
    expect(v.inspect().tilt).toBeGreaterThan(0.95);
    v.detach();
    const p = v.attach(document.createElement('div'), vi.fn());
    v.update(S({ face: 'idle' }));
    frames(1);
    await p;
    expect(v.inspect().tilt).toBe(0);
    expect(v.inspect().blink).toBe(-1);
    v.dispose();
  });
});

describe('CV3-R2-01 움직임 줄이기 전환', () => {
  it('같은 키의 none 뒤 설정만 바꿔도 손 흔들기를 다시 시작하지 않고 원래 끝 시점에 가만히로', async () => {
    const { v } = await attached(vi.fn(), { act: 'wave', actKey: 1, reduce: true });
    frames(78); // 약 1.25초
    v.update(S({ act: 'none', actKey: 1, reduce: true })); // 2D 타이머 종료
    frames(3);
    const e = v.inspect().actE;
    expect(v.inspect().act).toBe('wave');
    expect(e).toBeGreaterThan(1.2);
    v.update(S({ act: 'none', actKey: 1, reduce: false })); // 설정만 끔
    frames(1);
    expect(v.inspect().act).toBe('wave');
    expect(v.inspect().actE).toBeGreaterThan(e); // 0으로 돌아가지 않음
    frames(40); // 1.9초를 넘김
    expect(v.inspect().act).toBe('idle');
    v.update(S({ act: 'none', actKey: 1, reduce: true })); // 다시 켜도 가만히 그대로
    frames(1);
    expect(v.inspect().act).toBe('idle');
    v.dispose();
  });
});
