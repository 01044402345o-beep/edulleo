import { StrictMode } from 'react';
import { act, render, screen } from '@testing-library/react';
import { Pinyang } from './Pinyang';
import {
  MOUTH_SEQ,
  MOUTH_STEP_MS,
  WORD_COOL_MS,
  WORD_POP_MS,
  useTalkingMouth,
} from './useTalkingMouth';

function Probe({ talking, tick, reduce }: { talking: boolean; tick: number; reduce: boolean }) {
  const m = useTalkingMouth(talking, tick, reduce);
  return <span data-testid="m">{m}</span>;
}

const m = () => screen.getByTestId('m').textContent;

describe('useTalkingMouth (T6.21)', () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => vi.useRealTimers());

  it('말하지 않으면 닫힘, 말하면 MOUTH_STEP_MS마다 MOUTH_SEQ 순서', () => {
    const { rerender } = render(<Probe talking={false} tick={0} reduce={false} />);
    expect(m()).toBe('closed');
    rerender(<Probe talking tick={0} reduce={false} />);
    const got: string[] = [m()!];
    for (let i = 0; i < 4; i++) {
      act(() => vi.advanceTimersByTime(MOUTH_STEP_MS));
      got.push(m()!);
    }
    expect(got).toEqual(MOUTH_SEQ.slice(0, 5));
    rerender(<Probe talking={false} tick={0} reduce={false} />);
    expect(m()).toBe('closed');
  });

  it('단어 신호마다 WORD_POP_MS 동안 크게, 그 뒤 다음 칸', () => {
    const { rerender } = render(<Probe talking tick={0} reduce={false} />);
    act(() => vi.advanceTimersByTime(MOUTH_STEP_MS * 2));
    rerender(<Probe talking tick={1} reduce={false} />);
    expect(m()).toBe('wide');
    act(() => vi.advanceTimersByTime(WORD_POP_MS - 1));
    expect(m()).toBe('wide');
    act(() => vi.advanceTimersByTime(1));
    expect(m()).not.toBe('wide');
  });

  it('단어 신호가 기본 간격보다 자주 와도 입이 벌어진 채로 굳지 않음 (계속 바뀜)', () => {
    const { rerender } = render(<Probe talking tick={0} reduce={false} />);
    const seen: string[] = [];
    for (let k = 1; k <= 12; k++) {
      rerender(<Probe talking tick={k} reduce={false} />);
      act(() => vi.advanceTimersByTime(60));
      seen.push(m()!);
      act(() => vi.advanceTimersByTime(60));
      seen.push(m()!);
    }
    const changes = seen.filter((x, i) => i > 0 && x !== seen[i - 1]).length;
    expect(changes).toBeGreaterThanOrEqual(8);
    expect(seen.some((x) => x !== 'wide')).toBe(true);
  });

  it.each([60, 30, 45, 95, 20])(
    'R2 M-01: 단어 신호가 %ims마다 와도 크게로 굳지 않고 기본 모양 구간이 생김',
    (gap) => {
      const { rerender } = render(<Probe talking tick={0} reduce={false} />);
      const seen: string[] = [];
      for (let k = 1; k <= 40; k++) {
        rerender(<Probe talking tick={k} reduce={false} />);
        act(() => vi.advanceTimersByTime(gap));
        seen.push(m()!);
      }
      expect(seen.filter((x) => x !== 'wide').length).toBeGreaterThanOrEqual(
        Math.floor(seen.length / 5),
      );
      const changes = seen.filter((x, i) => i > 0 && x !== seen[i - 1]).length;
      expect(changes).toBeGreaterThanOrEqual(6);
    },
  );

  it('말하는 중 움직임 줄이기로 바뀌면 즉시 닫힘 + 타이머 해제, 다시 끄면 재개 (R1 M-02)', () => {
    const { rerender } = render(<Probe talking tick={0} reduce={false} />);
    expect(vi.getTimerCount()).toBe(1);
    rerender(<Probe talking tick={0} reduce />);
    expect(m()).toBe('closed');
    expect(vi.getTimerCount()).toBe(0);
    rerender(<Probe talking tick={0} reduce={false} />);
    expect(vi.getTimerCount()).toBe(1);
  });

  it('R3 L-01: 강조 중 멈춤 → 다시 재생하면 기본 순서부터(크게가 아님), 타이머 0', () => {
    const { rerender } = render(<Probe talking tick={0} reduce={false} />);
    rerender(<Probe talking tick={1} reduce={false} />);
    expect(m()).toBe('wide');
    act(() => vi.advanceTimersByTime(20));
    rerender(<Probe talking={false} tick={1} reduce={false} />);
    expect(vi.getTimerCount()).toBe(0);
    act(() => vi.advanceTimersByTime(1000));
    rerender(<Probe talking tick={1} reduce={false} />);
    expect(m()).not.toBe('wide');
    // 새 신호는 바로 받음
    rerender(<Probe talking tick={2} reduce={false} />);
    expect(m()).toBe('wide');
  });

  it('R3 L-01: 쉬는 시간 중 멈춤 → 타이머 0, 다시 재생하면 첫 신호를 바로 받음', () => {
    const { rerender } = render(<Probe talking tick={0} reduce={false} />);
    rerender(<Probe talking tick={1} reduce={false} />);
    act(() => vi.advanceTimersByTime(WORD_POP_MS + 10)); // 쉬는 시간 안
    rerender(<Probe talking={false} tick={1} reduce={false} />);
    expect(vi.getTimerCount()).toBe(0);
    rerender(<Probe talking tick={2} reduce={false} />);
    expect(m()).toBe('wide');
  });

  it('R3 L-01: 움직임 줄이기 중 온 단어 신호는 설정을 풀어도 강조를 만들지 않음', () => {
    const { rerender } = render(<Probe talking tick={0} reduce />);
    rerender(<Probe talking tick={1} reduce />);
    expect(m()).toBe('closed');
    expect(vi.getTimerCount()).toBe(0);
    act(() => vi.advanceTimersByTime(1000));
    rerender(<Probe talking tick={1} reduce={false} />);
    expect(m()).not.toBe('wide');
    expect(vi.getTimerCount()).toBe(1); // 기본 간격만
  });

  it('StrictMode: 시작·멈춤·언마운트 뒤 타이머가 남지 않음', () => {
    const { rerender, unmount } = render(
      <StrictMode>
        <Probe talking tick={0} reduce={false} />
      </StrictMode>,
    );
    expect(vi.getTimerCount()).toBe(1);
    rerender(
      <StrictMode>
        <Probe talking tick={1} reduce={false} />
      </StrictMode>,
    );
    expect(vi.getTimerCount()).toBe(2); // 간격 + 단어 강조
    act(() => vi.advanceTimersByTime(WORD_POP_MS));
    expect(vi.getTimerCount()).toBe(2); // 간격 + 쉬는 시간
    act(() => vi.advanceTimersByTime(WORD_COOL_MS));
    expect(vi.getTimerCount()).toBe(1);
    rerender(
      <StrictMode>
        <Probe talking={false} tick={1} reduce={false} />
      </StrictMode>,
    );
    expect(vi.getTimerCount()).toBe(0);
    rerender(
      <StrictMode>
        <Probe talking tick={1} reduce={false} />
      </StrictMode>,
    );
    unmount();
    expect(vi.getTimerCount()).toBe(0);
  });

  it('움직임 줄이기면 말해도 닫힘, 타이머가 돌지 않음', () => {
    render(<Probe talking tick={0} reduce />);
    expect(m()).toBe('closed');
    expect(vi.getTimerCount()).toBe(0);
  });
});

describe('Pinyang (T6.21)', () => {
  it.each(['closed', 'small', 'wide', 'o'] as const)(
    '입모양 %s, 꾸밈 그림(aria-hidden)',
    (mouth) => {
      render(<Pinyang mouth={mouth} testId="p" />);
      const svg = screen.getByTestId('p');
      expect(svg).toHaveAttribute('data-mouth', mouth);
      expect(svg).toHaveAttribute('aria-hidden', 'true');
      expect(svg.querySelectorAll('.pinyang__eye')).toHaveLength(2);
    },
  );

  it('윙크면 뜬 눈 하나', () => {
    render(<Pinyang eyes="wink" testId="p" />);
    expect(screen.getByTestId('p').querySelectorAll('.pinyang__eye')).toHaveLength(1);
  });
});
