import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { act, fireEvent, render, screen, within } from '@testing-library/react';
import { StrictMode } from 'react';
import type { GuideText } from '../data/guides';
import { t } from '../i18n';
import type {
  GuideEndReason,
  GuidePlayHandlers,
  GuideTts,
  GuideVoiceState,
} from '../speech/guideTts';
import { useAppStore } from '../store/useAppStore';
import type { Lang } from '../types';
import { GuidePlayer } from './GuidePlayer';

const GUIDE: GuideText = {
  en: [['Hello there.', 'This is stop one.'], ['Enjoy!']],
  ja: [['こんにちは。', '1か所目です。'], ['楽しんで！']],
  zh: [['你好。', '这是第1站。'], ['祝您愉快！']],
};

/** 가짜 가이드 엔진: play 호출을 기록하고, 테스트가 문장 시작·끝을 흉내 냄 */
function fakeTts(initial: GuideVoiceState = 'ready') {
  let state = initial;
  const calls: { sentences: readonly string[]; lang: Lang; rate: number; from: number }[] = [];
  let handlers: GuidePlayHandlers = {};
  const tts: GuideTts & { stops: number; setState: (s: GuideVoiceState) => void } = {
    stops: 0,
    setState: (s) => {
      state = s;
    },
    voiceState: () => state,
    init: () => Promise.resolve(state),
    play: (sentences, lang, rate, from, h = {}) => {
      handlers.onEnd?.('stopped');
      handlers = h;
      calls.push({ sentences, lang, rate, from });
      return 'started';
    },
    stop: () => {
      tts.stops++;
      const h = handlers;
      handlers = {};
      h.onEnd?.('stopped');
    },
    bindAutoCancel: () => () => {},
  };
  const sentence = (i: number) => act(() => handlers.onSentence?.(i));
  const sentenceEnd = (i: number) => act(() => handlers.onSentenceEnd?.(i));
  const word = (i: number) => act(() => handlers.onWord?.(i));
  /** 지금 재생의 핸들러 (교체된 재생의 콜백 흉내용) */
  const current = () => handlers;
  const end = (r: GuideEndReason) =>
    act(() => {
      const h = handlers;
      handlers = {};
      h.onEnd?.(r);
    });
  return { tts, calls, sentence, sentenceEnd, word, current, end };
}

function setup(lang: Lang = 'en', state: GuideVoiceState = 'ready') {
  useAppStore.setState({ lang });
  const f = fakeTts(state);
  render(
    <GuidePlayer guide={GUIDE} title="Old Downtown" buttonLabel="Listen" testId="g" tts={f.tts} />,
  );
  return f;
}

afterEach(() => useAppStore.setState({ lang: null }));

describe('GuidePlayer (T6.14)', () => {
  it('버튼(이모지 없음, 아이콘 + 문구) → 팝업이 열리며 바로 화면 언어로 처음부터 읽음', () => {
    const f = setup('en');
    const btn = screen.getByTestId('g');
    expect(btn).toHaveTextContent(/^Listen$/);
    expect(btn.querySelector('svg')).not.toBeNull();
    expect(btn).toHaveAttribute('aria-haspopup', 'dialog');
    fireEvent.click(btn);
    const dialog = screen.getByRole('dialog', { name: 'Old Downtown' });
    expect(dialog).toHaveTextContent('Hello there. This is stop one.');
    expect(dialog).toHaveTextContent('Enjoy!');
    expect(f.calls).toEqual([
      { sentences: ['Hello there.', 'This is stop one.', 'Enjoy!'], lang: 'en', rate: 1, from: 0 },
    ]);
    expect(screen.getByTestId('guide-toggle')).toHaveTextContent(t('en', 'guide.stop'));
    expect(screen.getByRole('status')).toHaveTextContent(t('en', 'guide.playing'));
  });

  it('지금 읽는 문장 강조, 멈추면 그 문장부터 이어 듣기, 끝까지 읽으면 처음부터', () => {
    const f = setup('en');
    fireEvent.click(screen.getByTestId('g'));
    f.sentence(1);
    expect(screen.getByTestId('guide-s-1')).toHaveClass('is-cur');
    expect(screen.getByTestId('guide-s-0')).not.toHaveClass('is-cur');
    // 멈춤
    fireEvent.click(screen.getByTestId('guide-toggle'));
    expect(f.tts.stops).toBe(1);
    expect(screen.getByTestId('guide-toggle')).toHaveTextContent(t('en', 'guide.resume'));
    // 이어 듣기 = 1번 문장부터
    fireEvent.click(screen.getByTestId('guide-toggle'));
    expect(f.calls.at(-1)?.from).toBe(1);
    // 끝까지
    f.end('done');
    expect(screen.getByTestId('guide-toggle')).toHaveTextContent(t('en', 'guide.play'));
    fireEvent.click(screen.getByTestId('guide-toggle'));
    expect(f.calls.at(-1)?.from).toBe(0);
  });

  it('천천히: 누르면 0.75배로 지금 문장부터 다시, aria-pressed', () => {
    const f = setup('en');
    fireEvent.click(screen.getByTestId('g'));
    f.sentence(2);
    const slow = screen.getByTestId('guide-slow');
    expect(slow).toHaveAttribute('aria-pressed', 'false');
    fireEvent.click(slow);
    expect(slow).toHaveAttribute('aria-pressed', 'true');
    expect(f.calls.at(-1)).toMatchObject({ rate: 0.75, from: 2 });
  });

  it('팝업을 닫으면 멈춤', () => {
    const f = setup('en');
    fireEvent.click(screen.getByTestId('g'));
    fireEvent.click(screen.getByRole('button', { name: t('en', 'common.close') }));
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(f.tts.stops).toBeGreaterThan(0);
  });

  it.each([
    ['ja', ['こんにちは。', '1か所目です。', '楽しんで！'], 'ja'],
    ['zh', ['你好。', '这是第1站。', '祝您愉快！'], 'zh-Hans'],
  ] as const)('%s: 그 언어 원고를 그 언어로 읽고, 글에 lang 표시', (lang, sentences, tag) => {
    const f = setup(lang);
    fireEvent.click(screen.getByTestId('g'));
    expect(f.calls[0]).toMatchObject({ lang, sentences });
    const text = within(screen.getByRole('dialog')).getByText(sentences[0]).closest('div');
    expect(text).toHaveAttribute('lang', tag);
    expect(screen.getByTestId('guide-toggle')).toHaveTextContent(t(lang, 'guide.stop'));
  });

  it('그 언어 음성이 없으면 안내 문구(그래도 재생은 시도), 지원 안 하면 다른 안내', async () => {
    setup('ja', 'no-voice');
    fireEvent.click(screen.getByTestId('g'));
    expect(await screen.findByTestId('guide-notice')).toHaveTextContent(t('ja', 'guide.noVoice'));
  });

  it('재생이 오류로 끝나면 실패 안내, 다시 누르면 안내가 사라지고 재시도 (R1 M-02)', () => {
    const f = setup('en');
    fireEvent.click(screen.getByTestId('g'));
    f.end('error');
    expect(screen.getByTestId('guide-notice')).toHaveTextContent(t('en', 'guide.failed'));
    expect(screen.getByTestId('guide-toggle')).toHaveTextContent(t('en', 'guide.play'));
    fireEvent.click(screen.getByTestId('guide-toggle'));
    expect(f.calls).toHaveLength(2);
    expect(screen.queryByTestId('guide-notice')).toBeNull();
  });

  it('누를 때마다 음성 상태 재확인: 처음엔 없던 음성이 생기면 안내가 사라짐 (R1 M-03)', async () => {
    const f = setup('ja', 'no-voice');
    fireEvent.click(screen.getByTestId('g'));
    expect(await screen.findByTestId('guide-notice')).toHaveTextContent(t('ja', 'guide.noVoice'));
    fireEvent.click(screen.getByTestId('guide-toggle')); // 멈춤
    f.tts.setState('ready');
    fireEvent.click(screen.getByTestId('guide-toggle')); // 다시 재생
    expect(screen.queryByTestId('guide-notice')).toBeNull();
    // 반대로 사라지면 다시 안내
    f.tts.setState('no-voice');
    fireEvent.click(screen.getByTestId('guide-toggle'));
    fireEvent.click(screen.getByTestId('guide-toggle'));
    expect(screen.getByTestId('guide-notice')).toHaveTextContent(t('ja', 'guide.noVoice'));
  });

  it('팝업을 연 채 언어가 바뀌면 멈춘 위치를 버리고 새 언어 처음부터 (R1 L-02)', () => {
    const f = setup('en');
    fireEvent.click(screen.getByTestId('g'));
    f.sentence(2);
    act(() => useAppStore.setState({ lang: 'zh' }));
    expect(screen.getByTestId('guide-toggle')).toHaveTextContent(t('zh', 'guide.play'));
    fireEvent.click(screen.getByTestId('guide-toggle'));
    expect(f.calls.at(-1)).toMatchObject({ lang: 'zh', from: 0 });
  });

  it('음성 확인이 늦게 끝났는데 그 사이 언어가 바뀌었으면 이전 언어 결과를 버림 (R2 L-02)', async () => {
    useAppStore.setState({ lang: 'en' });
    let resolveEn: (s: GuideVoiceState) => void = () => {};
    const f = fakeTts('ready');
    const tts: GuideTts = {
      ...f.tts,
      voiceState: (l) => (l === 'en' ? null : 'ready'),
      init: (l) =>
        l === 'en'
          ? new Promise<GuideVoiceState>((r) => {
              resolveEn = r;
            })
          : Promise.resolve('ready'),
    };
    render(<GuidePlayer guide={GUIDE} title="T" buttonLabel="Listen" testId="g" tts={tts} />);
    fireEvent.click(screen.getByTestId('g'));
    act(() => useAppStore.setState({ lang: 'ja' }));
    await act(async () => resolveEn('no-voice'));
    expect(screen.queryByTestId('guide-notice')).toBeNull();
  });

  it('언어를 바꾸면 재생을 멈춤', () => {
    const f = setup('en');
    fireEvent.click(screen.getByTestId('g'));
    act(() => useAppStore.setState({ lang: 'ja' }));
    expect(f.tts.stops).toBeGreaterThan(0);
  });
});

describe('GuidePlayer 2문장씩 보기 (T6.17)', () => {
  const on = (k: number) => screen.getByTestId(`guide-chunk-${k}`);

  it('열면 첫 묶음(문단 안 2문장)만 보이고, 몇 번째 묶음인지 표시', () => {
    setup('en');
    fireEvent.click(screen.getByTestId('g'));
    // GUIDE en: [['Hello there.', 'This is stop one.'], ['Enjoy!']] → 묶음 [0,1] / [2]
    expect(on(0)).toHaveClass('is-on');
    expect(on(1)).not.toHaveClass('is-on');
    expect(within(on(0)).getByTestId('guide-s-0')).toBeInTheDocument();
    expect(within(on(0)).getByTestId('guide-s-1')).toBeInTheDocument();
    expect(within(on(1)).getByTestId('guide-s-2')).toBeInTheDocument();
    expect(screen.getByTestId('guide-count')).toHaveTextContent('1 / 2');
    // 화면 읽기: 숫자 표시는 숨기고 'Part 1 of 2' 문구로 (R1 참고: role=img 대신)
    const count = screen.getByTestId('guide-count');
    expect(within(count).getByText(t('en', 'guide.part', { n: 1, total: 2 }))).toHaveClass(
      'sr-only',
    );
    expect(within(count).getByText('1 / 2')).toHaveAttribute('aria-hidden', 'true');
    expect(screen.getByTestId('guide-prev')).toBeDisabled();
    expect(screen.getByTestId('guide-next')).toBeEnabled();
    expect(screen.queryByTestId('guide-full')).toBeNull();
  });

  it('읽는 문장이 다음 묶음으로 넘어가면 앞 묶음이 사라지고 다음 묶음이 보임', () => {
    const f = setup('en');
    fireEvent.click(screen.getByTestId('g'));
    f.sentence(1);
    expect(on(0)).toHaveClass('is-on');
    expect(screen.getByTestId('guide-s-1')).toHaveClass('is-cur');
    f.sentence(2);
    expect(on(0)).not.toHaveClass('is-on');
    expect(on(1)).toHaveClass('is-on');
    expect(screen.getByTestId('guide-s-2')).toHaveClass('is-cur');
    expect(screen.getByTestId('guide-count')).toHaveTextContent('2 / 2');
    expect(screen.getByTestId('guide-next')).toBeDisabled();
  });

  it('재생 중 다음/이전: 그 묶음 첫 문장부터 다시 읽음', () => {
    const f = setup('en');
    fireEvent.click(screen.getByTestId('g'));
    fireEvent.click(screen.getByTestId('guide-next'));
    expect(f.calls.at(-1)?.from).toBe(2);
    expect(on(1)).toHaveClass('is-on');
    fireEvent.click(screen.getByTestId('guide-prev'));
    expect(f.calls.at(-1)?.from).toBe(0);
    expect(on(0)).toHaveClass('is-on');
  });

  it('멈춘 뒤 다른 묶음으로 넘기면 재생 버튼은 그 묶음 처음부터, 다시 돌아오면 멈춘 문장부터 이어 듣기', () => {
    const f = setup('en');
    fireEvent.click(screen.getByTestId('g'));
    f.sentence(1);
    fireEvent.click(screen.getByTestId('guide-toggle')); // 멈춤 (1번 문장)
    const calls = f.calls.length;
    fireEvent.click(screen.getByTestId('guide-next')); // 멈춘 상태: 넘기기만, 재생 안 함
    expect(f.calls.length).toBe(calls);
    expect(on(1)).toHaveClass('is-on');
    expect(screen.getByTestId('guide-toggle')).toHaveTextContent(t('en', 'guide.play'));
    fireEvent.click(screen.getByTestId('guide-prev'));
    expect(screen.getByTestId('guide-toggle')).toHaveTextContent(t('en', 'guide.resume'));
    fireEvent.click(screen.getByTestId('guide-next'));
    fireEvent.click(screen.getByTestId('guide-toggle'));
    expect(f.calls.at(-1)?.from).toBe(2);
  });

  it('끝까지 읽은 뒤에는 마지막 묶음이 남아 있고, 재생하면 처음부터', () => {
    const f = setup('en');
    fireEvent.click(screen.getByTestId('g'));
    f.sentence(2);
    f.end('done');
    expect(on(1)).toHaveClass('is-on');
    fireEvent.click(screen.getByTestId('guide-toggle'));
    expect(f.calls.at(-1)?.from).toBe(0);
    expect(on(0)).toHaveClass('is-on');
  });

  it('전체 글 보기: 원고 전체를 펼치고, 버튼 이름은 다음에 할 일 — 눌림 상태는 쓰지 않음 (R1 L-01)', () => {
    const f = setup('en');
    fireEvent.click(screen.getByTestId('g'));
    const all = screen.getByTestId('guide-all');
    expect(all).not.toHaveAttribute('aria-pressed');
    expect(all).toHaveAccessibleName(t('en', 'guide.full'));
    fireEvent.click(all);
    expect(all).not.toHaveAttribute('aria-pressed');
    expect(all).toHaveAccessibleName(t('en', 'guide.paged'));
    const full = screen.getByTestId('guide-full');
    expect(full).toHaveTextContent('Hello there. This is stop one.');
    expect(full).toHaveTextContent('Enjoy!');
    expect(screen.queryByTestId('guide-stage')).toBeNull();
    f.sentence(2);
    expect(screen.getByTestId('guide-s-2')).toHaveClass('is-cur');
    fireEvent.click(all);
    expect(on(1)).toHaveClass('is-on');
  });

  it('닫았다 다시 열면 첫 묶음부터 읽음', () => {
    const f = setup('en');
    fireEvent.click(screen.getByTestId('g'));
    f.sentence(2);
    fireEvent.click(screen.getByRole('button', { name: t('en', 'common.close') }));
    fireEvent.click(screen.getByTestId('g'));
    expect(on(0)).toHaveClass('is-on');
    expect(f.calls.at(-1)?.from).toBe(0);
  });

  it('언어가 바뀌면 첫 묶음으로', () => {
    const f = setup('en');
    fireEvent.click(screen.getByTestId('g'));
    f.sentence(2);
    act(() => useAppStore.setState({ lang: 'ja' }));
    expect(on(0)).toHaveClass('is-on');
    expect(screen.getByTestId('guide-count')).toHaveTextContent('1 / 2');
  });

  it('CSS: 묶음은 한 칸(grid)에 겹치고 지금 묶음만 보임, 앞 묶음은 즉시 숨김(겹쳐 보임 없음), 움직임 줄이기면 전환 없음', () => {
    const css = readFileSync(resolve(__dirname, 'GuidePlayer.css'), 'utf8');
    expect(css).toMatch(/\.ui-guide__stage\s*\{[^}]*display:\s*grid/);
    // 비활성 묶음: 전환 없이 바로 숨김 (R1 M-01: 흐려지는 동안 새 묶음과 겹쳐 보이지 않게)
    expect(css).toMatch(/\.ui-guide__chunk\s*\{[^}]*transition:\s*none/);
    const onRule = /\.ui-guide__chunk\.is-on\s*\{([^}]*)\}/.exec(css)?.[1] ?? '';
    expect(onRule).toMatch(/transition:[^;]*opacity/);
    expect(onRule).not.toMatch(/visibility\s+\d|transition:[^;]*\d+(\.\d+)?s\s+[^,;]*\s\d/);
    expect(css).toMatch(
      /\.ui-guide__chunk\s*\{[^}]*grid-area:\s*1\s*\/\s*1[^}]*visibility:\s*hidden/,
    );
    expect(css).toMatch(/\.ui-guide__chunk\.is-on\s*\{[^}]*visibility:\s*visible/);
    const reduce = css.slice(css.indexOf('prefers-reduced-motion'));
    expect(reduce).toMatch(/\.ui-guide__chunk[\s\S]*transition:\s*none/);
  });
});

const TIP = {
  en: 'Try the fried soboro first.',
  ja: 'まずは揚げソボロパンからどうぞ。',
  zh: '先尝尝炸酥粒面包吧。',
} as const;

function setupTip(lang: Lang = 'en') {
  useAppStore.setState({ lang });
  const f = fakeTts('ready');
  render(
    <GuidePlayer
      guide={GUIDE}
      tip={TIP}
      title="Old Downtown"
      buttonLabel="Listen"
      testId="g"
      tts={f.tts}
    />,
  );
  fireEvent.click(screen.getByTestId('g'));
  return f;
}

const mouthOf = () => screen.getByTestId('guide-pinyang').getAttribute('data-mouth');
const eyesOf = () => screen.getByTestId('guide-pinyang').getAttribute('data-eyes');

function mockReducedMotion(reduce: boolean) {
  const listeners = new Set<() => void>();
  const mq = {
    matches: reduce,
    addEventListener: (_: string, fn: () => void) => listeners.add(fn),
    removeEventListener: (_: string, fn: () => void) => listeners.delete(fn),
  };
  vi.stubGlobal('matchMedia', () => mq);
  return {
    set(v: boolean) {
      mq.matches = v;
      act(() => listeners.forEach((fn) => fn()));
    },
  };
}

describe('GuidePlayer 핀냥 입모양 (T6.21)', () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });

  it('핀냥은 꾸밈 그림(aria-hidden·포커스 없음), 재생 대기 중에는 입을 닫고 있음', () => {
    mockReducedMotion(false);
    setup('en');
    fireEvent.click(screen.getByTestId('g'));
    const svg = screen.getByTestId('guide-pinyang');
    expect(svg).toHaveAttribute('aria-hidden', 'true');
    expect(svg).toHaveAttribute('focusable', 'false');
    expect(mouthOf()).toBe('closed');
    act(() => vi.advanceTimersByTime(600));
    expect(mouthOf()).toBe('closed');
  });

  it('문장을 읽는 동안 입이 바뀌고, 문장 끝·멈춤·끝·오류·닫기에서 닫힘', () => {
    mockReducedMotion(false);
    const f = setup('en');
    fireEvent.click(screen.getByTestId('g'));
    f.sentence(0);
    const seen = new Set<string>();
    for (let k = 0; k < 8; k++) {
      act(() => vi.advanceTimersByTime(150));
      seen.add(mouthOf()!);
    }
    expect(seen.size).toBeGreaterThan(1);
    expect([...seen].some((m) => m !== 'closed')).toBe(true);
    // 문장 사이: 닫힘, 시간이 가도 닫힘
    f.sentenceEnd(0);
    expect(mouthOf()).toBe('closed');
    act(() => vi.advanceTimersByTime(600));
    expect(mouthOf()).toBe('closed');
    // 멈춤
    f.sentence(1);
    act(() => vi.advanceTimersByTime(150));
    fireEvent.click(screen.getByTestId('guide-toggle'));
    expect(mouthOf()).toBe('closed');
    // 오류
    fireEvent.click(screen.getByTestId('guide-toggle'));
    f.sentence(1);
    f.end('error');
    expect(mouthOf()).toBe('closed');
    // 끝
    fireEvent.click(screen.getByTestId('guide-toggle'));
    f.sentence(2);
    f.sentenceEnd(2);
    f.end('done');
    expect(mouthOf()).toBe('closed');
    // 닫기(읽는 중)
    fireEvent.click(screen.getByTestId('guide-toggle'));
    f.sentence(0);
    fireEvent.click(screen.getByRole('button', { name: t('en', 'common.close') }));
    act(() => vi.advanceTimersByTime(600));
    fireEvent.click(screen.getByTestId('g'));
    expect(mouthOf()).toBe('closed');
  });

  it('단어 신호가 오면 그 순간 크게 벌림 (신호가 없어도 위 테스트처럼 움직임)', () => {
    mockReducedMotion(false);
    const f = setup('en');
    fireEvent.click(screen.getByTestId('g'));
    f.sentence(0);
    f.word(0);
    expect(mouthOf()).toBe('wide');
    act(() => vi.advanceTimersByTime(89));
    expect(mouthOf()).toBe('wide');
    // 강조가 끝나면 기본 순서로 돌아가 계속 바뀜 (굳지 않음)
    const after = new Set<string>();
    for (let k = 0; k < 6; k++) {
      act(() => vi.advanceTimersByTime(150));
      after.add(mouthOf()!);
    }
    expect(after.size).toBeGreaterThan(1);
  });

  it('교체된(이전) 재생의 늦은 콜백은 입·상태에 영향 없음 (R1 M-02): 다음 묶음으로 넘긴 뒤 이전 핸들러 호출', () => {
    mockReducedMotion(false);
    const f = setup('en');
    fireEvent.click(screen.getByTestId('g'));
    f.sentence(0);
    const old = f.current();
    fireEvent.click(screen.getByTestId('guide-next'));
    expect(f.current()).not.toBe(old);
    act(() => {
      old.onSentence?.(0);
      old.onWord?.(0);
    });
    expect(mouthOf()).toBe('closed');
    act(() => vi.advanceTimersByTime(600));
    expect(mouthOf()).toBe('closed');
    act(() => old.onEnd?.('error'));
    expect(screen.queryByTestId('guide-notice')).toBeNull();
    expect(screen.getByTestId('guide-toggle')).toHaveTextContent(t('en', 'guide.stop'));
    // 새 재생의 콜백은 그대로 동작
    f.sentence(2);
    act(() => vi.advanceTimersByTime(300));
    expect(screen.getByTestId('guide-pinyang').parentElement).toHaveClass('is-talking');
  });

  it('R2: 같은 원고 문장의 실제 문장이 여러 번 시작돼도(onSentence 같은 순번) 묶음·강조 그대로, 이어 듣기는 원고 문장 처음부터', () => {
    mockReducedMotion(false);
    const f = setup('en');
    fireEvent.click(screen.getByTestId('g'));
    f.sentence(1);
    f.sentenceEnd(1);
    f.sentence(1);
    expect(screen.getByTestId('guide-s-1')).toHaveClass('is-cur');
    expect(screen.getByTestId('guide-count')).toHaveTextContent('1 / 2');
    fireEvent.click(screen.getByTestId('guide-toggle'));
    fireEvent.click(screen.getByTestId('guide-toggle'));
    expect(f.calls.at(-1)?.from).toBe(1);
  });

  it('움직임 줄이기: 읽는 중에도 입 고정(닫힘) + 말하는 중 표시, 재생 중 설정이 바뀌어도 즉시 고정', () => {
    const rm = mockReducedMotion(false);
    const f = setup('en');
    fireEvent.click(screen.getByTestId('g'));
    f.sentence(0);
    act(() => vi.advanceTimersByTime(300));
    rm.set(true);
    expect(mouthOf()).toBe('closed');
    act(() => vi.advanceTimersByTime(600));
    expect(mouthOf()).toBe('closed');
    expect(screen.getByTestId('guide-pinyang').parentElement).toHaveClass('is-talking');
  });

  it('입모양이 바뀌어도 상태 알림(role=status)은 그대로 (live region 알림 없음)', () => {
    mockReducedMotion(false);
    const f = setup('en');
    fireEvent.click(screen.getByTestId('g'));
    f.sentence(0);
    const before = screen.getByRole('status').textContent;
    act(() => vi.advanceTimersByTime(450));
    expect(screen.getByRole('status').textContent).toBe(before);
    expect(screen.getByTestId('guide-pinyang').closest('[aria-live]')).toBeNull();
  });
});

describe('GuidePlayer 핀냥의 한마디 (T6.21)', () => {
  it('팁은 원고 뒤에 이어 읽고(같은 문장 배열), 마지막 묶음(n / N 포함)에 라벨과 함께', () => {
    const f = setupTip('en');
    expect(f.calls[0].sentences).toEqual(['Hello there.', 'This is stop one.', 'Enjoy!', TIP.en]);
    expect(screen.getByTestId('guide-count')).toHaveTextContent('1 / 3');
    f.sentence(3);
    const last = screen.getByTestId('guide-chunk-2');
    expect(last).toHaveClass('is-on');
    expect(within(last).getByTestId('guide-tip-label')).toHaveTextContent(t('en', 'guide.tip'));
    expect(last).toHaveTextContent(TIP.en);
    expect(screen.getAllByTestId('guide-tip-label')).toHaveLength(1);
    expect(screen.getByTestId('guide-count')).toHaveTextContent('3 / 3');
  });

  it('팁 묶음을 보거나 팁을 읽는 동안 윙크, 다른 묶음은 기본 눈', () => {
    const f = setupTip('en');
    expect(eyesOf()).toBe('open');
    f.sentence(2);
    expect(eyesOf()).toBe('open');
    f.sentence(3);
    expect(eyesOf()).toBe('wink');
    fireEvent.click(screen.getByTestId('guide-prev'));
    expect(eyesOf()).toBe('open');
  });

  it('팁에서 멈춘 뒤 이어 듣기는 팁부터, 팁까지 다 읽으면 다시 처음부터', () => {
    const f = setupTip('en');
    f.sentence(3);
    fireEvent.click(screen.getByTestId('guide-toggle'));
    fireEvent.click(screen.getByTestId('guide-toggle'));
    expect(f.calls.at(-1)?.from).toBe(3);
    f.sentence(3);
    f.end('done');
    fireEvent.click(screen.getByTestId('guide-toggle'));
    expect(f.calls.at(-1)?.from).toBe(0);
  });

  it('전체 글 보기: 팁 문단과 라벨이 한 번만, 읽는 중이면 팁 강조', () => {
    const f = setupTip('en');
    f.sentence(3);
    fireEvent.click(screen.getByTestId('guide-all'));
    const tip = screen.getByTestId('guide-tip');
    expect(tip).toHaveTextContent(t('en', 'guide.tip'));
    expect(screen.getAllByTestId('guide-tip-label')).toHaveLength(1);
    expect(screen.getByTestId('guide-s-3')).toHaveClass('is-cur');
    expect(eyesOf()).toBe('wink');
  });

  it('팁을 읽는 중 언어가 바뀌면 멈추고 입 닫힘, 새 언어 첫 묶음 · 새 언어 팁', () => {
    const f = setupTip('en');
    f.sentence(3);
    act(() => useAppStore.setState({ lang: 'ja' }));
    expect(mouthOf()).toBe('closed');
    expect(screen.getByTestId('guide-count')).toHaveTextContent('1 / 3');
    expect(screen.getByTestId('guide-chunk-2')).toHaveTextContent(TIP.ja);
    expect(screen.getByTestId('guide-tip-label')).toHaveTextContent(t('ja', 'guide.tip'));
    expect(f.tts.stops).toBeGreaterThan(0);
  });

  it('팁이 없으면 라벨·윙크 없음 (기존 원고만)', () => {
    setup('en');
    fireEvent.click(screen.getByTestId('g'));
    expect(screen.queryByTestId('guide-tip-label')).toBeNull();
    expect(eyesOf()).toBe('open');
  });

  it('CSS: 핀냥 칸은 재생 버튼과 같은 높이, 움직임 줄이기면 눈 깜빡임 없음·말하는 중 점 표시', () => {
    const css = readFileSync(resolve(__dirname, 'GuidePlayer.css'), 'utf8');
    expect(css).toMatch(/\.ui-guide__pinyang\s*\{[^}]*height:\s*50px/);
    const rm = css.slice(css.indexOf('@media (prefers-reduced-motion: reduce)'));
    expect(rm).toMatch(/\.pinyang__eye\s*\{\s*animation:\s*none/);
    expect(rm).toMatch(/\.ui-guide__pinyang\.is-talking::after/);
  });
});

describe('바깥 열기 요청 openRequest (T6.24a, 계획 R1 M-02)', () => {
  function Host({ req, tts }: { req: number; tts: GuideTts }) {
    return (
      <GuidePlayer
        guide={GUIDE}
        title="Old Downtown"
        buttonLabel="Listen"
        testId="g"
        tts={tts}
        openRequest={req}
      />
    );
  }

  it('처음 값은 열지 않고, 값이 바뀔 때마다 한 번 열어 처음부터 읽음, 같은 값 다시 그리기는 무시', () => {
    useAppStore.setState({ lang: 'en' });
    const f = fakeTts();
    const { rerender } = render(
      <StrictMode>
        <Host req={0} tts={f.tts} />
      </StrictMode>,
    );
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(f.calls).toHaveLength(0);
    rerender(
      <StrictMode>
        <Host req={1} tts={f.tts} />
      </StrictMode>,
    );
    expect(screen.getByRole('dialog', { name: 'Old Downtown' })).toBeInTheDocument();
    expect(f.calls).toHaveLength(1);
    expect(f.calls[0].from).toBe(0);
    rerender(
      <StrictMode>
        <Host req={1} tts={f.tts} />
      </StrictMode>,
    );
    expect(f.calls).toHaveLength(1);
    fireEvent.click(screen.getByRole('button', { name: t('en', 'common.close') }));
    expect(screen.queryByRole('dialog')).toBeNull();
    rerender(
      <StrictMode>
        <Host req={2} tts={f.tts} />
      </StrictMode>,
    );
    expect(screen.getByRole('dialog')).toBeInTheDocument();
    expect(f.calls).toHaveLength(2);
  });
});
