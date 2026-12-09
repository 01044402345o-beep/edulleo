import { createListener, LISTEN_LIMIT_MS, type ListenEnv } from './listen';

type Results = { transcript: string }[][];

function makeEnv(opts: { throwOnStart?: boolean } = {}) {
  const made: FakeRec[] = [];
  class FakeRec {
    lang = '';
    continuous = true;
    interimResults = true;
    maxAlternatives = 1;
    onresult: ((e: { results: unknown }) => void) | null = null;
    onerror: ((e: { error: string }) => void) | null = null;
    onend: (() => void) | null = null;
    started = 0;
    aborted = 0;
    constructor() {
      made.push(this);
    }
    start() {
      if (opts.throwOnStart) throw new Error('InvalidStateError');
      this.started++;
    }
    abort() {
      this.aborted++;
    }
    /** 들은 말 보내기 (최종 결과) */
    say(alts: string[]) {
      const results: Results & { isFinal?: boolean }[] = [
        alts.map((transcript) => ({ transcript })),
      ];
      (results[0] as unknown as { isFinal: boolean }).isFinal = true;
      this.onresult?.({ results });
    }
  }
  const env: ListenEnv = {
    Recognition: FakeRec as unknown as ListenEnv['Recognition'],
    setTimeout: (fn, ms) => setTimeout(fn, ms) as unknown as number,
    clearTimeout: (h) => clearTimeout(h),
  };
  return { env, made, last: () => made[made.length - 1] };
}

beforeEach(() => vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] }));
afterEach(() => vi.useRealTimers());

async function outcome<T>(p: Promise<T>) {
  let r: T | undefined;
  void p.then((x) => (r = x));
  await vi.advanceTimersByTimeAsync(0);
  return r;
}

describe('음성 인식 감싸개', () => {
  it('지원 안 함: 마이크를 보이지 않음', async () => {
    const l = createListener({
      Recognition: null,
      setTimeout,
      clearTimeout,
    } as unknown as ListenEnv);
    expect(l.supported()).toBe(false);
    expect(l.available()).toBe(false);
    expect(await outcome(l.listen('en').done)).toEqual({ kind: 'unavailable' });
  });

  it('고른 언어로 한 번 듣기, 결과 후보들을 돌려줌', async () => {
    const f = makeEnv();
    const l = createListener(f.env);
    const h = l.listen('ja');
    const r = f.last();
    expect(r.lang).toBe('ja-JP');
    expect(r.continuous).toBe(false);
    expect(r.interimResults).toBe(false);
    expect(r.started).toBe(1);
    r.say(['二番', 'にばん']);
    expect(await outcome(h.done)).toEqual({ kind: 'heard', texts: ['二番', 'にばん'] });
    expect(r.aborted).toBe(1);
    expect(r.onresult).toBeNull();
  });

  it.each([
    ['ko', 'ko-KR'],
    ['en', 'en-US'],
    ['zh', 'zh-CN'],
  ] as const)('%s → %s', (lang, locale) => {
    const f = makeEnv();
    createListener(f.env).listen(lang);
    expect(f.last().lang).toBe(locale);
  });

  it('no-speech·아무 말 없이 끝남 → silence (마이크는 그대로)', async () => {
    const f = makeEnv();
    const l = createListener(f.env);
    const a = l.listen('en');
    f.last().onerror?.({ error: 'no-speech' });
    expect(await outcome(a.done)).toEqual({ kind: 'silence' });
    const b = l.listen('en');
    f.last().onend?.();
    expect(await outcome(b.done)).toEqual({ kind: 'silence' });
    expect(l.available()).toBe(true);
  });

  it('8초 제한 → silence + 멈춤', async () => {
    const f = makeEnv();
    const h = createListener(f.env).listen('en');
    await vi.advanceTimersByTimeAsync(LISTEN_LIMIT_MS - 1);
    expect(await outcome(h.done)).toBeUndefined();
    await vi.advanceTimersByTimeAsync(1);
    expect(await outcome(h.done)).toEqual({ kind: 'silence' });
    expect(f.last().aborted).toBe(1);
  });

  it('마이크 거절 → denied, 그 세션 동안 숨김', async () => {
    const f = makeEnv();
    const l = createListener(f.env);
    const h = l.listen('en');
    f.last().onerror?.({ error: 'not-allowed' });
    expect(await outcome(h.done)).toEqual({ kind: 'denied' });
    expect(l.supported()).toBe(true);
    expect(l.available()).toBe(false);
    expect(await outcome(l.listen('en').done)).toEqual({ kind: 'unavailable' });
    expect(f.made).toHaveLength(1);
  });

  it.each(['network', 'service-not-allowed', 'language-not-supported', 'audio-capture'])(
    '%s → unavailable, 숨김',
    async (error) => {
      const f = makeEnv();
      const l = createListener(f.env);
      const h = l.listen('ko');
      f.last().onerror?.({ error });
      expect(await outcome(h.done)).toEqual({ kind: 'unavailable' });
      expect(l.available()).toBe(false);
    },
  );

  it('시작 자체가 실패 → unavailable, 숨김', async () => {
    const f = makeEnv({ throwOnStart: true });
    const l = createListener(f.env);
    expect(await outcome(l.listen('en').done)).toEqual({ kind: 'unavailable' });
    expect(l.available()).toBe(false);
  });

  it('aborted → cancel (아무것도 안 함)', async () => {
    const f = makeEnv();
    const h = createListener(f.env).listen('en');
    f.last().onerror?.({ error: 'aborted' });
    expect(await outcome(h.done)).toEqual({ kind: 'cancel' });
  });

  it('cancel 뒤 늦게 온 결과는 버림', async () => {
    const f = makeEnv();
    const l = createListener(f.env);
    const h = l.listen('en');
    const r = f.last();
    const onresult = r.onresult;
    h.cancel();
    expect(await outcome(h.done)).toEqual({ kind: 'cancel' });
    // 이미 연결을 끊었지만, 끊기 전 잡아 둔 처리기로 늦게 와도 무시
    onresult?.({ results: [[{ transcript: 'two' }]] });
    expect(await outcome(h.done)).toEqual({ kind: 'cancel' });
    expect(r.aborted).toBe(1);
  });

  it('새 listen은 이전 인식을 cancel로 끝내고, 이전 인식의 늦은 결과는 새 인식에 들어가지 않음', async () => {
    const f = makeEnv();
    const l = createListener(f.env);
    const a = l.listen('en');
    const oldRec = f.last();
    const oldHandler = oldRec.onresult;
    const b = l.listen('en');
    expect(await outcome(a.done)).toEqual({ kind: 'cancel' });
    oldHandler?.({ results: [[{ transcript: 'one' }]] });
    expect(await outcome(b.done)).toBeUndefined();
    f.last().say(['three']);
    expect(await outcome(b.done)).toEqual({ kind: 'heard', texts: ['three'] });
    // 끝난 인식의 cancel은 새 인식에 영향 없음
    const c = l.listen('en');
    a.cancel();
    expect(await outcome(c.done)).toBeUndefined();
  });

  it('중간 결과(isFinal false)는 쓰지 않음', async () => {
    const f = makeEnv();
    const h = createListener(f.env).listen('en');
    const r = f.last();
    const interim = [[{ transcript: 'tw' }]] as unknown as { isFinal: boolean }[];
    interim[0].isFinal = false;
    r.onresult?.({ results: interim });
    expect(await outcome(h.done)).toBeUndefined();
    r.onend?.();
    expect(await outcome(h.done)).toEqual({ kind: 'silence' });
  });
});
