import { createSpeech, endTimeoutMs, pickVoice, START_TIMEOUT_MS, type SpeechEnv } from './speech';

type Voice = { lang: string; name: string; localService: boolean };

class FakeUtterance {
  text: string;
  lang = '';
  rate = 1;
  voice: Voice | null = null;
  onstart: (() => void) | null = null;
  onend: (() => void) | null = null;
  onerror: ((e: { error: string }) => void) | null = null;
  onboundary: ((e?: { name?: string }) => void) | null = null;
  constructor(text: string) {
    this.text = text;
  }
}

function makeEnv(voices: Voice[] = []) {
  const spoken: FakeUtterance[] = [];
  const listeners = new Set<() => void>();
  const synth = {
    speaking: false,
    pending: false,
    voices,
    cancels: 0,
    getVoices: () => synth.voices,
    speak: (u: FakeUtterance) => {
      spoken.push(u);
    },
    cancel: () => {
      synth.cancels++;
      // 실제 브라우저처럼 멈출 때 지금 발화에 동기로 오류가 옴
      const last = spoken[spoken.length - 1];
      last?.onerror?.({ error: 'canceled' });
    },
    addEventListener: (_: string, fn: () => void) => listeners.add(fn),
    removeEventListener: (_: string, fn: () => void) => listeners.delete(fn),
  };
  const env: SpeechEnv = {
    synth: synth as unknown as SpeechEnv['synth'],
    Utterance: FakeUtterance as unknown as SpeechEnv['Utterance'],
    setTimeout: (fn, ms) => setTimeout(fn, ms) as unknown as number,
    clearTimeout: (h) => clearTimeout(h),
  };
  const last = () => spoken[spoken.length - 1];
  /** 지금 발화를 시작하고 끝냄 */
  const play = () => {
    const u = last();
    u.onstart?.();
    u.onend?.();
  };
  const changeVoices = (v: Voice[]) => {
    synth.voices = v;
    listeners.forEach((fn) => fn());
  };
  return { env, synth, spoken, last, play, changeVoices, listeners };
}

beforeEach(() => vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] }));
afterEach(() => vi.useRealTimers());

async function resultOf(p: Promise<string>) {
  let r: string | undefined;
  void p.then((x) => (r = x));
  await vi.advanceTimersByTimeAsync(0);
  return r;
}

describe('목소리 고르기', () => {
  const V = (lang: string, name: string, localService: boolean): Voice => ({
    lang,
    name,
    localService,
  });
  it('기기 안 음성 우선, 그다음 지역 일치', () => {
    const voices = [
      V('en-GB', 'gb-online', false),
      V('en-US', 'us-online', false),
      V('en-GB', 'gb-local', true),
    ];
    expect(pickVoice(voices, 'en')?.name).toBe('gb-local');
    expect(pickVoice([V('en-GB', 'a', false), V('en-US', 'b', false)], 'en')?.name).toBe('b');
  });
  it('언어 경계: ko는 ko-KR, en이 eng 같은 다른 태그에 걸리지 않음', () => {
    expect(pickVoice([V('ko_KR', 'k', false)], 'ko')?.name).toBe('k');
    expect(pickVoice([V('eng', 'x', true)], 'en')).toBeNull();
  });
  it('중국어: 표준어 우선, 광둥어 마지막', () => {
    const voices = [V('zh-HK', 'hk', true), V('zh-TW', 'tw', true), V('zh-CN', 'cn', false)];
    expect(pickVoice(voices, 'zh')?.name).toBe('tw');
    expect(pickVoice([V('zh-HK', 'hk', true), V('zh-CN', 'cn', true)], 'zh')?.name).toBe('cn');
    expect(pickVoice([V('zh-HK', 'hk', true)], 'zh')?.name).toBe('hk');
  });
});

describe('speak', () => {
  it('문장 단위로 차례로 읽고 끝까지 읽으면 done', async () => {
    const f = makeEnv([{ lang: 'en-US', name: 'e', localService: true }]);
    const s = createSpeech(f.env);
    const starts: number[] = [];
    const h = s.speak(['Hi. Nice to meet you!', 'Bye.'], 'en', {
      onSentenceStart: (i) => starts.push(i),
    });
    // 첫 문장은 부른 그 순간 동기로
    expect(f.spoken.map((u) => u.text)).toEqual(['Hi.']);
    expect(f.last().lang).toBe('en-US');
    expect(f.last().voice?.name).toBe('e');
    f.play();
    expect(f.last().text).toBe('Nice to meet you!');
    f.play();
    f.play();
    expect(await resultOf(h.done)).toBe('done');
    expect(starts).toEqual([0, 1, 2]);
  });

  it('목소리 목록이 비어도 기다리지 않고 언어만 지정해 바로 시작, 목록이 오면 다음 문장부터 반영', () => {
    const f = makeEnv([]);
    const s = createSpeech(f.env);
    s.speak(['하나.', '둘.'], 'ko');
    expect(f.spoken).toHaveLength(1);
    expect(f.last().lang).toBe('ko-KR');
    expect(f.last().voice).toBeNull();
    expect(f.last().rate).toBe(0.9);
    f.changeVoices([{ lang: 'ko-KR', name: 'yuna', localService: true }]);
    f.play();
    expect(f.last().voice?.name).toBe('yuna');
  });

  it('오류면 fail', async () => {
    const f = makeEnv();
    const s = createSpeech(f.env);
    const h = s.speak(['A.', 'B.'], 'en');
    f.last().onerror?.({ error: 'synthesis-failed' });
    expect(await resultOf(h.done)).toBe('fail');
    expect(f.spoken).toHaveLength(1);
  });

  it('3초 안에 onstart가 없으면 fail + 엔진 멈춤', async () => {
    const f = makeEnv();
    const s = createSpeech(f.env);
    const h = s.speak(['A.'], 'en');
    await vi.advanceTimersByTimeAsync(START_TIMEOUT_MS - 1);
    expect(await resultOf(h.done)).toBeUndefined();
    await vi.advanceTimersByTimeAsync(1);
    expect(await resultOf(h.done)).toBe('fail');
    expect(f.synth.cancels).toBe(1);
  });

  it('시작한 뒤에는 3초가 지나도 실패가 아님', async () => {
    const f = makeEnv();
    const s = createSpeech(f.env);
    const text = 'A long sentence.';
    const h = s.speak([text], 'en');
    f.last().onstart?.();
    await vi.advanceTimersByTimeAsync(endTimeoutMs(text) - 1);
    f.last().onend?.();
    expect(await resultOf(h.done)).toBe('done');
  });

  it('시작한 뒤 끝 신호가 끝내 없으면 fail + 엔진 멈춤 (문장마다 새로 셈)', async () => {
    const f = makeEnv();
    const s = createSpeech(f.env);
    const h = s.speak(['First one.', 'Second.'], 'en');
    f.last().onstart?.();
    await vi.advanceTimersByTimeAsync(endTimeoutMs('First one.') - 10);
    f.play(); // 첫 문장 끝 → 두 번째 시작
    expect(f.last().text).toBe('Second.');
    f.last().onstart?.();
    await vi.advanceTimersByTimeAsync(endTimeoutMs('Second.') - 1);
    expect(await resultOf(h.done)).toBeUndefined();
    await vi.advanceTimersByTimeAsync(1);
    expect(await resultOf(h.done)).toBe('fail');
    expect(f.synth.cancels).toBe(1);
  });

  it('일시정지된 엔진은 풀고 시작', () => {
    const f = makeEnv();
    let resumed = 0;
    Object.assign(f.synth, { paused: true, resume: () => resumed++ });
    createSpeech(f.env).speak(['A.'], 'en');
    expect(resumed).toBe(1);
  });

  it('cancel → cancel, 늦게 온 onend로 다음 문장을 읽지 않음', async () => {
    const f = makeEnv();
    const s = createSpeech(f.env);
    const h = s.speak(['A.', 'B.'], 'en');
    const first = f.last();
    first.onstart?.();
    h.cancel();
    expect(await resultOf(h.done)).toBe('cancel');
    first.onend?.();
    first.onerror?.({ error: 'interrupted' });
    expect(f.spoken).toHaveLength(1);
  });

  it('새 speak는 이전 일을 cancel로 끝내고, 이전 발화의 늦은 이벤트는 새 일에 영향 없음', async () => {
    const f = makeEnv();
    const s = createSpeech(f.env);
    const a = s.speak(['A1.', 'A2.'], 'en');
    const oldU = f.last();
    const b = s.speak(['B1.'], 'en');
    expect(await resultOf(a.done)).toBe('cancel');
    const newU = f.last();
    expect(newU.text).toBe('B1.');
    oldU.onend?.();
    oldU.onerror?.({ error: 'synthesis-failed' });
    expect(f.spoken.map((u) => u.text)).toEqual(['A1.', 'B1.']);
    expect(await resultOf(b.done)).toBeUndefined();
    newU.onstart?.();
    newU.onend?.();
    expect(await resultOf(b.done)).toBe('done');
    // 끝난 일의 cancel은 아무것도 안 함
    const before = f.synth.cancels;
    a.cancel();
    expect(f.synth.cancels).toBe(before);
  });

  it('우리가 멈추지 않았는데 온 interrupted는 실패', async () => {
    const f = makeEnv();
    const s = createSpeech(f.env);
    const h = s.speak(['A.'], 'en');
    f.last().onstart?.();
    f.last().onerror?.({ error: 'interrupted' });
    expect(await resultOf(h.done)).toBe('fail');
  });

  it('늦은 시간 초과는 끝난 일에 영향 없음', async () => {
    const f = makeEnv();
    const s = createSpeech(f.env);
    const h = s.speak(['A.'], 'en');
    h.cancel();
    await vi.advanceTimersByTimeAsync(START_TIMEOUT_MS * 2);
    expect(await resultOf(h.done)).toBe('cancel');
    expect(f.synth.cancels).toBe(1);
  });

  it('남은 대기열이 있으면 먼저 비움', () => {
    const f = makeEnv();
    f.synth.speaking = true;
    createSpeech(f.env).speak(['A.'], 'en');
    expect(f.synth.cancels).toBe(1);
  });

  it('지원 안 함 → fail, 빈 줄 → done', async () => {
    const none = createSpeech(null);
    expect(none.supported()).toBe(false);
    expect(await resultOf(none.speak(['A.'], 'en').done)).toBe('fail');
    expect(none.hasVoice('en')).toBe(false);
    const f = makeEnv();
    expect(await resultOf(createSpeech(f.env).speak([], 'en').done)).toBe('done');
  });

  it('입 신호: 단어 경계는 지금 일에서만', () => {
    const f = makeEnv();
    const s = createSpeech(f.env);
    let n = 0;
    const h = s.speak(['A.'], 'en', { onBoundary: () => n++ });
    const u = f.last();
    u.onstart?.();
    u.onboundary?.();
    u.onboundary?.({ name: 'word' });
    u.onboundary?.({ name: 'sentence' });
    h.cancel();
    u.onboundary?.({ name: 'word' });
    expect(n).toBe(2);
  });
});

describe('목소리 있음 신호 (PRD 7.4·9.6)', () => {
  it('목록이 비면 모름(null), 그 언어가 없으면 false, 있으면 true', () => {
    const f = makeEnv([]);
    const s = createSpeech(f.env);
    expect(s.hasVoice('ja')).toBeNull();
    let changed = 0;
    const off = s.onVoicesChanged(() => changed++);
    f.changeVoices([{ lang: 'en-US', name: 'e', localService: true }]);
    expect(changed).toBe(1);
    expect(s.hasVoice('ja')).toBe(false);
    expect(s.hasVoice('en')).toBe(true);
    off();
    f.changeVoices([]);
    expect(changed).toBe(1);
  });
});

describe('브라우저가 발화 중 예외를 던질 때 (CH3.1 실제 브라우저에서 발견)', () => {
  it('목소리를 넣지 못해도 말은 함(언어로 고르게)', async () => {
    function StrictUtterance(text: string) {
      const u = new FakeUtterance(text);
      Object.defineProperty(u, 'voice', {
        get: () => null,
        set: () => {
          throw new TypeError("Failed to convert value to 'SpeechSynthesisVoice'.");
        },
      });
      return u;
    }
    const f = makeEnv([{ lang: 'en-US', name: 'A', localService: true }]);
    f.env.Utterance = StrictUtterance as unknown as SpeechEnv['Utterance'];
    const s = createSpeech(f.env);
    const h = s.speak(['Hello.'], 'en');
    expect(f.last().lang).toBe('en-US');
    f.play();
    expect(await resultOf(h.done)).toBe('done');
  });

  it('발화 객체를 못 만들거나 speak가 던지면 fail(던지지 않음)', async () => {
    const f = makeEnv();
    f.env.Utterance = function () {
      throw new Error('x');
    } as unknown as SpeechEnv['Utterance'];
    const s = createSpeech(f.env);
    expect(await resultOf(s.speak(['Hi.'], 'en').done)).toBe('fail');

    const g = makeEnv();
    g.synth.speak = () => {
      throw new Error('y');
    };
    const s2 = createSpeech(g.env);
    expect(await resultOf(s2.speak(['Hi.'], 'en').done)).toBe('fail');
  });
});
