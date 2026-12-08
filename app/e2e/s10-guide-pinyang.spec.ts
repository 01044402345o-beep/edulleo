// T6.21 음성 가이드 핀냥: 읽는 동안 입이 움직이고 문장 사이·멈춤에서 닫힘, 마지막 묶음은 '핀냥의 한마디'(라벨·윙크).
// 360·390 폭에서 3개 언어 배치(핀냥·재생 버튼·천천히가 한 줄, 가로 넘침 없음). SHOTS=1이면 화면을 test-results/에 저장.
import type { Page } from '@playwright/test';
import { LANGS, chooseLanguage, expect, openPlace, test, tr } from './support';

/** 가이드용 음성 목: 큐 재생, onstart → 단어 신호(60ms 간격, 잦은 신호에서도 굳지 않는지) → 900ms 뒤 onend */
async function installGuideVoices(page: Page) {
  await page.addInitScript(() => {
    type U = {
      text: string;
      lang: string;
      rate: number;
      voice: unknown;
      onstart: (() => void) | null;
      onend: (() => void) | null;
      onerror: ((e: { error: string }) => void) | null;
      onboundary: ((e: { name: string }) => void) | null;
    };
    const voices = ['en-US', 'ja-JP', 'zh-CN', 'ko-KR'].map((lang) => ({
      voiceURI: `mock-${lang}`,
      name: `Mock ${lang}`,
      lang,
      localService: true,
      default: lang === 'en-US',
    }));
    class FakeUtterance implements U {
      lang = '';
      rate = 1;
      voice: unknown = null;
      onstart: (() => void) | null = null;
      onend: (() => void) | null = null;
      onerror: ((e: { error: string }) => void) | null = null;
      onboundary: ((e: { name: string }) => void) | null = null;
      constructor(public text: string) {}
    }
    const queue: U[] = [];
    const timers: ReturnType<typeof setTimeout>[] = [];
    let busy = false;
    const next = () => {
      const u = queue[0];
      if (!u) {
        busy = false;
        return;
      }
      busy = true;
      timers.push(setTimeout(() => u.onstart?.(), 10));
      for (let t = 70; t < 900; t += 60)
        timers.push(setTimeout(() => u.onboundary?.({ name: 'word' }), t));
      timers.push(
        setTimeout(() => {
          queue.shift();
          u.onend?.();
          next();
        }, 900),
      );
    };
    const synth = {
      getVoices: () => voices,
      speak(u: U) {
        queue.push(u);
        if (!busy) next();
      },
      cancel() {
        timers.splice(0).forEach(clearTimeout);
        const dropped = queue.splice(0);
        busy = false;
        setTimeout(() => dropped.forEach((u) => u.onerror?.({ error: 'interrupted' })), 0);
      },
      pause() {},
      resume() {},
      addEventListener() {},
      removeEventListener() {},
      dispatchEvent: () => true,
    };
    Object.defineProperty(window, 'speechSynthesis', { configurable: true, value: synth });
    Object.defineProperty(window, 'SpeechSynthesisUtterance', {
      configurable: true,
      value: FakeUtterance,
    });
  });
}

for (const lang of LANGS) {
  test(`S10 가이드 핀냥 입모양·핀냥의 한마디·배치 [${lang}]`, async ({ page }, info) => {
    await installGuideVoices(page);
    await chooseLanguage(page, lang);
    await openPlace(page, lang, 'ssd');
    await page.getByTestId('place-guide').click();
    const sheet = page.getByTestId('place-guide-sheet');
    await expect(sheet).toBeVisible();
    const face = page.getByTestId('guide-pinyang');
    await expect(face).toBeVisible();

    // 읽는 동안 입모양이 여러 번 바뀜
    // 1.5초 동안(문장 두 개 이상) 입모양 바뀜을 페이지 안에서 모두 기록: 계속 바뀌어야 함(한 번 바뀌고 멈추면 실패)
    const samples = await face.evaluate(
      (el) =>
        new Promise<string[]>((resolve) => {
          const seen: string[] = [el.getAttribute('data-mouth') ?? ''];
          const mo = new MutationObserver(() => seen.push(el.getAttribute('data-mouth') ?? ''));
          mo.observe(el, { attributes: true, attributeFilter: ['data-mouth'] });
          setTimeout(() => {
            mo.disconnect();
            resolve(seen);
          }, 1500);
        }),
    );
    const changes = samples.filter((m, i) => i > 0 && m !== samples[i - 1]).length;
    expect(changes).toBeGreaterThanOrEqual(6);
    expect(new Set(samples.filter((m) => m !== 'closed')).size).toBeGreaterThanOrEqual(2);
    if (process.env.SHOTS) {
      await page.waitForTimeout(400); // 묶음 전환(0.28초) 뒤
      await sheet.screenshot({ path: info.outputPath(`talk-${lang}.png`) });
    }

    // 멈추면 닫힘
    await page.getByTestId('guide-toggle').click();
    await expect(face).toHaveAttribute('data-mouth', 'closed');

    // 배치: 핀냥·재생·천천히가 한 줄, 화면 안, 가로 넘침 없음, 재생 버튼 44px 이상
    const vw = page.viewportSize()!.width;
    const f = (await face.boundingBox())!;
    const play = (await page.getByTestId('guide-toggle').boundingBox())!;
    const slow = (await page.getByTestId('guide-slow').boundingBox())!;
    expect(f.x).toBeGreaterThanOrEqual(0);
    expect(f.x + f.width).toBeLessThanOrEqual(play.x);
    expect(play.x + play.width).toBeLessThanOrEqual(slow.x + 1);
    expect(slow.x + slow.width).toBeLessThanOrEqual(vw);
    expect(play.width).toBeGreaterThanOrEqual(44);
    expect(play.height).toBeGreaterThanOrEqual(44);
    expect(slow.height).toBeGreaterThanOrEqual(44);
    expect(Math.abs(f.y + f.height / 2 - (play.y + play.height / 2))).toBeLessThan(6);
    const overflow = await page.evaluate(
      () => document.documentElement.scrollWidth > document.documentElement.clientWidth,
    );
    expect(overflow).toBe(false);

    // 마지막 묶음 = 핀냥의 한마디: 라벨·윙크
    const nextBtn = page.getByTestId('guide-next');
    while (await nextBtn.isEnabled()) await nextBtn.click();
    const label = page.getByTestId('guide-tip-label');
    await expect(label).toBeVisible();
    await expect(label).toHaveText(tr(lang, 'guide.tip'));
    await expect(face).toHaveAttribute('data-eyes', 'wink');
    const lb = (await label.boundingBox())!;
    expect(lb.x + lb.width).toBeLessThanOrEqual(vw);
    if (process.env.SHOTS) {
      await page.waitForTimeout(400); // 묶음 전환(0.28초) 뒤
      await sheet.screenshot({ path: info.outputPath(`tip-${lang}.png`) });
    }
  });
}
