/** 가짜 주입 자체 시험 (CH0.5) — 이후 시나리오가 기대는 동작을 고정 */
import { expect, fakeLog, setFake, test } from './fixtures';

type Rec = {
  lang: string;
  start(): void;
  abort(): void;
  onresult:
    | ((e: {
        results: ArrayLike<ArrayLike<{ transcript: string }> & { isFinal: boolean }>;
      }) => void)
    | null;
  onerror: ((e: { error: string }) => void) | null;
  onend: (() => void) | null;
};

test.describe('말하기', () => {
  test('목소리·끝·실패·취소 구분·줄 세우기', async ({ page }) => {
    await page.goto('./');
    const r = await page.evaluate(async () => {
      const say = (text: string, cancelAfter?: number) =>
        new Promise<string>((res) => {
          const u = new SpeechSynthesisUtterance(text);
          u.onend = () => res('end');
          u.onerror = (e) => res('error:' + e.error);
          speechSynthesis.speak(u);
          if (cancelAfter !== undefined) setTimeout(() => speechSynthesis.cancel(), cancelAfter);
        });
      const voices = speechSynthesis.getVoices().map((v) => v.lang);
      const ended = await say('a');
      const before = await say('b', 0); // 시작 전 취소
      const during = await say('c', 100); // 시작 뒤 취소
      // 줄 세우기: 두 문장이 차례로 끝남
      const both = await Promise.all([say('d'), say('e')]);
      return { voices, ended, before, during, both };
    });
    expect(r).toEqual({
      voices: ['ko-KR', 'en-US', 'ja-JP', 'zh-CN'],
      ended: 'end',
      before: 'error:canceled',
      during: 'error:interrupted',
      both: ['end', 'end'],
    });
    const ends = (await fakeLog(page))
      .filter((e) => e.kind === 'speak-end')
      .map((e) => (e.detail as { text: string }).text);
    expect(ends).toEqual(['a', 'd', 'e']);

    await setFake(page, { tts: 'fail' });
    const failed = await page.evaluate(async () => {
      const errors: string[] = [];
      await new Promise<void>((res) => {
        const u = new SpeechSynthesisUtterance('x');
        u.onerror = (e) => {
          errors.push(e.error);
          res();
        };
        speechSynthesis.speak(u);
      });
      // 실패한 발화에 cancel이 오류를 다시 보내지 않음
      speechSynthesis.cancel();
      await new Promise((r) => setTimeout(r, 50));
      return { errors, speaking: speechSynthesis.speaking };
    });
    expect(failed).toEqual({ errors: ['synthesis-failed'], speaking: false });
  });

  test('onend 안에서 cancel 뒤 다시 말해도 새 발화가 끝남', async ({ page }) => {
    await page.goto('./');
    const r = await page.evaluate(
      () =>
        new Promise<string[]>((res) => {
          const ev: string[] = [];
          const a = new SpeechSynthesisUtterance('a');
          a.onerror = (e) => ev.push('a-error:' + e.error);
          a.onend = () => {
            ev.push('a-end');
            speechSynthesis.cancel();
            const b = new SpeechSynthesisUtterance('b');
            b.onerror = (e) => res([...ev, 'b-error:' + e.error]);
            b.onend = () => res([...ev, 'b-end']);
            speechSynthesis.speak(b);
          };
          speechSynthesis.speak(a);
        }),
    );
    expect(r).toEqual(['a-end', 'b-end']);
  });

  test.describe('실패 콜백', () => {
    test.use({ fake: { tts: 'fail' } });
    test('onerror 안에서 cancel 뒤 다시 말해도 새 발화가 끝나고 오류가 더 오지 않음', async ({
      page,
    }) => {
      await page.goto('./');
      const r = await page.evaluate(
        () =>
          new Promise<string[]>((res) => {
            const ev: string[] = [];
            const a = new SpeechSynthesisUtterance('a');
            a.onerror = (e) => {
              ev.push('a-error:' + e.error);
              if (ev.length > 1) return;
              window.__fake.set({ tts: 'done' });
              speechSynthesis.cancel();
              const b = new SpeechSynthesisUtterance('b');
              b.onerror = (e2) => res([...ev, 'b-error:' + e2.error]);
              b.onend = () => setTimeout(() => res([...ev, 'b-end']), 50);
              speechSynthesis.speak(b);
            };
            speechSynthesis.speak(a);
          }),
      );
      expect(r).toEqual(['a-error:synthesis-failed', 'b-end']);
    });
  });

  test.describe('무응답', () => {
    test.use({ fake: { tts: 'silent' } });
    test('onstart가 없고 speaking은 false, pending은 true', async ({ page }) => {
      await page.goto('./');
      const r = await page.evaluate(async () => {
        let started = false;
        const u = new SpeechSynthesisUtterance('x');
        u.onstart = () => (started = true);
        speechSynthesis.speak(u);
        await new Promise((res) => setTimeout(res, 500));
        return { started, speaking: speechSynthesis.speaking, pending: speechSynthesis.pending };
      });
      expect(r).toEqual({ started: false, speaking: false, pending: true });
    });
  });

  test.describe('목소리 늦게 준비', () => {
    test.use({ fake: { voices: [] } });
    test('voiceschanged가 두 구독 방식 모두에 옴', async ({ page }) => {
      await page.goto('./');
      await page.evaluate(() => {
        const w = window as unknown as { __vc: string[] };
        w.__vc = [];
        speechSynthesis.onvoiceschanged = () => w.__vc.push('on');
        speechSynthesis.addEventListener('voiceschanged', () => w.__vc.push('listener'));
      });
      expect(await page.evaluate(() => speechSynthesis.getVoices().length)).toBe(0);
      await setFake(page, { voices: ['ko'] });
      const r = await page.evaluate(() => ({
        vc: (window as unknown as { __vc: string[] }).__vc.sort(),
        voices: speechSynthesis.getVoices().map((v) => v.lang),
      }));
      expect(r).toEqual({ vc: ['listener', 'on'], voices: ['ko-KR'] });
    });
  });

  test.describe('미지원', () => {
    test.use({ fake: { tts: 'none' } });
    test('speechSynthesis가 없음', async ({ page }) => {
      await page.goto('./');
      expect(await page.evaluate(() => 'speechSynthesis' in window)).toBe(false);
    });
  });
});

test.describe('음성 인식', () => {
  test('미지원 → 지원 전환, 최종 결과 모양', async ({ page }) => {
    await page.goto('./');
    expect(await page.evaluate(() => 'webkitSpeechRecognition' in window)).toBe(false);
    await setFake(page, { stt: { mode: 'heard', text: 'number two' } });
    const r = await page.evaluate(async () => {
      const R = (window as unknown as { webkitSpeechRecognition: new () => Rec })
        .webkitSpeechRecognition;
      return new Promise<{ text: string; isFinal: boolean; n: number }>((res) => {
        const rec = new R();
        rec.onresult = (e) =>
          res({
            text: e.results[0][0].transcript,
            isFinal: e.results[0].isFinal,
            n: e.results.length,
          });
        rec.start();
      });
    });
    expect(r).toEqual({ text: 'number two', isFinal: true, n: 1 });
    await setFake(page, { stt: { mode: 'none' } });
    expect(
      await page.evaluate(
        () => 'SpeechRecognition' in window || 'webkitSpeechRecognition' in window,
      ),
    ).toBe(false);
  });

  test.describe('취소 뒤 늦은 결과', () => {
    test.use({ fake: { stt: { mode: 'heard', text: 'late' }, sttLate: true, sttDelayMs: 300 } });
    test('abort 뒤에도 결과가 옴', async ({ page }) => {
      await page.goto('./');
      const r = await page.evaluate(async () => {
        const R = (window as unknown as { SpeechRecognition: new () => Rec }).SpeechRecognition;
        const events: string[] = [];
        const rec = new R();
        rec.onresult = (e) => events.push('result:' + e.results[0][0].transcript);
        rec.onerror = (e) => events.push('error:' + e.error);
        rec.onend = () => events.push('end');
        rec.start();
        setTimeout(() => rec.abort(), 50);
        await new Promise((res) => setTimeout(res, 600));
        return events;
      });
      expect(r).toEqual(['error:aborted', 'end', 'result:late']);
    });
  });

  test.describe('오류·무음', () => {
    test.use({ fake: { stt: { mode: 'silence' } } });
    test('no-speech 뒤 end', async ({ page }) => {
      await page.goto('./');
      const r = await page.evaluate(
        () =>
          new Promise<string[]>((res) => {
            const ev: string[] = [];
            const rec = new (
              window as unknown as { SpeechRecognition: new () => Rec }
            ).SpeechRecognition();
            rec.onerror = (e) => ev.push(e.error);
            rec.onend = () => res([...ev, 'end']);
            rec.start();
          }),
      );
      expect(r).toEqual(['no-speech', 'end']);
    });
  });
});

test.describe('권한·위치', () => {
  test.use({ fake: { permission: 'prompt' } });
  test('prompt → 위치 성공 후 granted로 바뀌고 change가 옴', async ({ page }) => {
    await page.goto('./');
    const r = await page.evaluate(async () => {
      const s = await navigator.permissions.query({ name: 'geolocation' });
      const events: string[] = [];
      s.onchange = () => events.push('on:' + s.state);
      s.addEventListener('change', () => events.push('listener:' + s.state));
      const first = s.state;
      const lat = await new Promise<number>((res, rej) =>
        navigator.geolocation.getCurrentPosition((p) => res(p.coords.latitude), rej),
      );
      return { first, lat, now: s.state, events: events.sort() };
    });
    expect(r).toEqual({
      first: 'prompt',
      lat: 36.3315,
      now: 'granted',
      events: ['listener:granted', 'on:granted'],
    });
  });

  test('setFake로 철회하면 같은 상태 객체가 denied, 위치는 바로 거절', async ({ page }) => {
    await page.goto('./');
    await page.evaluate(async () => {
      (window as unknown as { __s: PermissionStatus }).__s = await navigator.permissions.query({
        name: 'geolocation',
      });
    });
    await setFake(page, { permission: 'denied' });
    const r = await page.evaluate(async () => {
      const code = await new Promise<number>((res) =>
        navigator.geolocation.getCurrentPosition(
          () => res(0),
          (e) => res(e.code),
        ),
      );
      return { state: (window as unknown as { __s: PermissionStatus }).__s.state, code };
    });
    expect(r).toEqual({ state: 'denied', code: 1 });
    await setFake(page, { permission: 'unsupported' });
    expect(await page.evaluate(() => navigator.permissions === undefined)).toBe(true);
  });

  test.describe('응답 없는 위치', () => {
    test.use({ fake: { geo: 'timeout' } });
    test('geo timeout은 옵션 timeout이 지나야 TIMEOUT', async ({ page }) => {
      await page.clock.install();
      await page.goto('./');
      await page.evaluate(() => {
        const w = window as unknown as { __code: number };
        w.__code = -1;
        navigator.geolocation.getCurrentPosition(
          () => (w.__code = 0),
          (e) => (w.__code = e.code),
          { timeout: 8000 },
        );
      });
      const code = () => page.evaluate(() => (window as unknown as { __code: number }).__code);
      await page.clock.runFor(7_900);
      expect(await code()).toBe(-1);
      await page.clock.runFor(200);
      expect(await code()).toBe(3);
    });
  });

  test('요청 timeout 반영', async ({ page }) => {
    await page.goto('./');
    await setFake(page, { permission: 'granted', geoDelayMs: 2000 });
    const r = await page.evaluate(async () => {
      const t0 = performance.now();
      const code = await new Promise<number>((res) =>
        navigator.geolocation.getCurrentPosition(
          () => res(0),
          (e) => res(e.code),
          { timeout: 200 },
        ),
      );
      return { code, fast: performance.now() - t0 < 1500 };
    });
    expect(r).toEqual({ code: 3, fast: true });
  });

  test.describe('위치 거절', () => {
    test.use({ fake: { permission: 'prompt', geo: 'denied' } });
    test('prompt에서 거절하면 denied', async ({ page }) => {
      await page.goto('./');
      const r = await page.evaluate(async () => {
        const code = await new Promise<number>((res) =>
          navigator.geolocation.getCurrentPosition(
            () => res(0),
            (e) => res(e.code),
          ),
        );
        return { code, state: (await navigator.permissions.query({ name: 'geolocation' })).state };
      });
      expect(r).toEqual({ code: 1, state: 'denied' });
    });
  });
});

test.describe('가짜 시계', () => {
  test('page.clock으로 위치 지연을 앞당김', async ({ page }) => {
    await page.clock.install();
    await page.goto('./');
    await setFake(page, { geoDelayMs: 60_000 });
    await page.evaluate(() => {
      const w = window as unknown as { __done: boolean };
      w.__done = false;
      navigator.geolocation.getCurrentPosition(() => (w.__done = true));
    });
    await page.clock.runFor(59_000);
    expect(await page.evaluate(() => (window as unknown as { __done: boolean }).__done)).toBe(
      false,
    );
    await page.clock.runFor(2_000);
    expect(await page.evaluate(() => (window as unknown as { __done: boolean }).__done)).toBe(true);
  });
});
