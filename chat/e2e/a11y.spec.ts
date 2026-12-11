/**
 * 접근성 점검 (chat/prd.md 11장, task CH4.2). 결과 요약은 reviews/CH4.2_a11y.md, 측정 규칙은 a11y-audit.ts.
 * - 화면 순회 15곳 × 네 언어 × 두 크기(390·360)
 * - 분기 상태: 음성 실패, 목소리 없음, 마이크 듣는 중·못 알아들음, 위치 거절(+ ⋯ 다시 쓰기), 약도, 도착함(C6)
 * - 글자 200%: 흐름으로만 열리는 화면(주문 메뉴·카드·직원·done·C8·⋯ 정보·약도)
 * - 검사가 실제로 잡는지(일부러 틀린 예시), 소리 끄기 완주
 * 키보드만 완주(⑫)·움직임 줄이기(⑪)·360×640 겹침(⑩)은 journeys.spec, 주소로 열리는 화면의 200%는 frame.spec.
 */
import type { Page } from '@playwright/test';
import { audit, zoomProblems } from './a11y-audit';
import { expect, test } from './fixtures';

const LANGS = [
  { code: 'ko', label: '한국어', html: 'ko' },
  { code: 'en', label: 'English', html: 'en' },
  { code: 'ja', label: '日本語', html: 'ja' },
  { code: 'zh', label: '中文', html: 'zh-Hans' },
] as const;
type L = (typeof LANGS)[number];

const SSD = { lat: 36.3277, lng: 127.4273 };

async function choose(page: Page, l: L) {
  await page.goto('./#/');
  await page.getByRole('button', { name: l.label, exact: true }).click();
}

/** 원도심 4곳을 다녀온 기록을 넣고 다시 불러옴 */
async function allVisited(page: Page) {
  await page.evaluate(() => {
    const raw = JSON.parse(localStorage.getItem('edulleo-chat') ?? '{}');
    raw.visited = ['ssd', 'eun', 'mus', 'gwc'];
    raw.savedAt = Date.now();
    localStorage.setItem('edulleo-chat', JSON.stringify(raw));
  });
  await page.reload();
}

/** 200%: 직원 화면 아래 줄(응답 4개·Close)이 화면 높이 안, 문장 영역 높이 > 0 (PRD C7) */
/**
 * 브라우저 200% 확대 = CSS 화면 크기가 절반(360×640 → 180×320). 세로 검사는 이 방식으로 합니다
 * (CSS zoom 2는 100dvh까지 두 배로 키워 세로 위치를 잴 수 없음 — CH6.1 R2).
 */
async function halfViewport<T>(page: Page, fn: () => Promise<T>): Promise<T> {
  const size = page.viewportSize()!;
  await page.setViewportSize({ width: size.width / 2, height: size.height / 2 });
  await page.waitForTimeout(300);
  try {
    return await fn();
  } finally {
    await page.setViewportSize(size);
    await page.waitForTimeout(100);
  }
}

/** 버튼마다 스크롤로 화면 안에 다 들어오는지(잘리거나 가려져 못 닿는 버튼 없음) */
async function reachable(page: Page, selector: string) {
  const out: string[] = [];
  const btns = page.locator(selector);
  for (let i = 0; i < (await btns.count()); i++) {
    const b = btns.nth(i);
    await b.scrollIntoViewIfNeeded();
    const ok = await b.evaluate((el) => {
      const r = el.getBoundingClientRect();
      return r.top >= -1 && r.bottom <= innerHeight + 1 && r.height > 0;
    });
    if (!ok) out.push(`화면 안으로 못 옴: ${(await b.textContent())?.trim()}`);
  }
  return out;
}

/** 200%: 직원 화면의 주문 문장이 다 보이고(높이 0·잘림 없음), 응답 4개·Close에 닿을 수 있음 (PRD C7) */
async function staffBarInView(page: Page) {
  return halfViewport(page, async () => {
    const out = await page.evaluate(() => {
      const res: string[] = [];
      const sc = document.querySelector<HTMLElement>('.staff-scroll');
      if (!sc || sc.clientHeight <= 0) res.push('문장 영역 높이 0');
      if (document.documentElement.scrollWidth > document.documentElement.clientWidth + 1)
        res.push('페이지 가로 스크롤');
      return res;
    });
    return [...out, ...(await reachable(page, '.staff-bar button'))];
  });
}

/** 200%: 응답 단계의 답 버튼에 닿을 수 있음 */
async function answersInView(page: Page) {
  return halfViewport(page, () => reachable(page, '.answers .ans'));
}

const problemsOf = (report: Record<string, string[]>) =>
  Object.entries(report).flatMap(([w, list]) => list.map((p) => `${w}: ${p}`));

for (const l of LANGS) {
  test.describe(`${l.code} 화면 순회`, () => {
    test.use({ fake: { tts: 'silent' } });
    test('C0~C8·직원 화면·품절·응답·⋯ 메뉴·정보 (17곳)', async ({ page }, info) => {
      test.setTimeout(120_000);
      const report: Record<string, string[]> = {};
      const check = async (where: string, lang: string = l.html) => {
        await page.waitForTimeout(300);
        report[where] = await audit(page, lang);
      };
      await page.goto('./#/');
      await check('C0', await page.evaluate(() => document.documentElement.lang));
      await page.getByRole('button', { name: l.label, exact: true }).click();
      await check('C1');
      await page.goto('./#/near');
      await page.locator('.answers .ans.primary').click();
      await expect(page.locator('.course-card')).toHaveCount(2);
      await check('C2');
      for (const [hash, where] of [
        ['#/course/downtown-halfday/intro', 'C3'],
        ['#/course/downtown-halfday/map', 'C4'],
        ['#/go/ssd', 'C5'],
        ['#/arrive/ssd', 'C6'],
        ['#/place/eun', 'C7b'],
      ] as const) {
        await page.goto('./' + hash);
        await expect(page.locator('.bubble')).toBeVisible();
        await check(where);
      }
      await page.goto('./#/order/ssd');
      await page.locator('.menu-card').first().locator('.qty button').last().click();
      await check('C7 메뉴');
      await page.locator('.order-bar .ans.primary').click();
      await expect(page.getByTestId('order-ko')).toBeVisible();
      await check('C7 카드');
      await page.locator('.answers .ans.primary').click();
      await expect(page.getByTestId('staff-lines')).toBeVisible();
      await check('직원 화면');
      await page.locator('.staff-close').click();
      await page.locator('.answers .ans').last().click();
      await check('C7 done');
      // 직원 응답 단계 (PRD C7c): 카드로 돌아가 다시 보여 주고 직원이 품절이라고 답함
      await page.goBack();
      await expect(page.getByTestId('order-ko')).toBeVisible();
      await page.locator('.answers .ans.primary').click();
      await page.locator('.staff-replies .staff-row .ans').first().click();
      await check('직원 화면 품절');
      await page.locator('.staff-choices .ans.primary').click();
      await expect(page.getByTestId('reply-text')).toBeVisible();
      await check('C7 응답');
      await allVisited(page);
      await page.goto('./#/next/gwc');
      await expect(page.locator('.answers .ans.primary')).toBeVisible();
      await check('C8');
      await page.locator('button.more').first().click();
      await check('⋯ 메뉴');
      await page.locator('[aria-expanded]').last().click();
      // 예시 정보·출처·위치 개인정보·온라인 음성·마이크 음성 처리·옛 앱 업데이트 (PRD 7.3·7.4·6·8)
      await expect(page.locator('.menu-info p')).toHaveCount(6);
      await check('⋯ 정보');

      expect(Object.keys(report)).toHaveLength(17);
      await info.attach(`a11y-${l.code}.json`, {
        body: JSON.stringify(report, null, 2),
        contentType: 'application/json',
      });
      expect(problemsOf(report)).toEqual([]);
    });
  });
}

test.describe('분기 상태', () => {
  test.describe('음성 실패', () => {
    test.use({ fake: { tts: 'fail' } });
    for (const l of LANGS)
      test(`${l.code}: C1 [다시 듣기] 제어`, async ({ page }) => {
        await choose(page, l);
        await expect(page.locator('.ctrl button').first()).toBeVisible();
        expect(await audit(page, l.html)).toEqual([]);
      });
  });

  test.describe('목소리 없음', () => {
    // 한국어 목소리만 있음 → 영어·일본어·중국어는 "목소리 없음" 안내 + 자막만
    test.use({ fake: { voices: ['ko'] } });
    for (const l of LANGS.filter((x) => x.code !== 'ko'))
      test(`${l.code}: 안내 + 자막만 알약`, async ({ page }) => {
        await choose(page, l);
        await expect(page.locator('.pill')).toBeVisible();
        expect(await audit(page, l.html)).toEqual([]);
      });
  });

  test.describe('마이크', () => {
    test.use({ fake: { tts: 'silent', stt: { mode: 'heard', text: 'zzz qqq' } } });
    for (const l of LANGS)
      test(`${l.code}: C4 못 알아들음 두 번 → 안내 + "Buttons work too!"`, async ({ page }) => {
        await choose(page, l);
        await page.goto('./#/course/downtown-halfday/map');
        const mic = page.locator('button.mic');
        await mic.click();
        await expect(mic).toHaveAttribute('aria-pressed', 'false');
        await mic.click();
        await expect(page.locator('.mic-hint')).toBeVisible();
        expect(await audit(page, l.html)).toEqual([]);
      });
  });

  test.describe('마이크 듣는 중', () => {
    test.use({ fake: { tts: 'silent', stt: { mode: 'silence' }, sttDelayMs: 20_000 } });
    for (const l of LANGS)
      test(`${l.code}: C2 듣는 중`, async ({ page }) => {
        await choose(page, l);
        await page.goto('./#/near');
        await page.locator('.answers .ans.primary').click();
        await expect(page.locator('.course-card')).toHaveCount(2);
        await page.locator('button.mic').click();
        await expect(page.locator('button.mic')).toHaveAttribute('aria-pressed', 'true');
        expect(await audit(page, l.html)).toEqual([]);
      });
  });

  test.describe('위치 거절', () => {
    test.use({ fake: { tts: 'silent', permission: 'prompt', geo: 'denied' } });
    for (const l of LANGS)
      test(`${l.code}: 모든 코스 + ⋯에 위치 다시 쓰기`, async ({ page }) => {
        await choose(page, l);
        await page.goto('./#/near');
        await page.locator('.answers .ans.primary').click();
        await expect(page.locator('.course-card')).toHaveCount(2);
        expect(await audit(page, l.html)).toEqual([]);
        await page.locator('button.more').first().click();
        expect(await audit(page, l.html)).toEqual([]);
      });
  });

  test.describe('약도', () => {
    test.use({ fake: { tts: 'silent' }, tiles: 'fail' });
    for (const l of LANGS)
      test(`${l.code}: C4 약도(안내 줄·핀)`, async ({ page }) => {
        await choose(page, l);
        await page.goto('./#/course/downtown-halfday/map');
        await expect(page.getByTestId('map-sketch')).toBeVisible();
        expect(await audit(page, l.html)).toEqual([]);
      });
  });

  test.describe('도착함', () => {
    test.use({ fake: { tts: 'silent', geo: { ...SSD, accuracy: 10 } } });
    for (const l of LANGS)
      test(`${l.code}: C6 도착(환호 + [Not here yet?])`, async ({ page }) => {
        await choose(page, l);
        await page.goto('./#/arrive/ssd');
        await expect(page.locator('.answers .ans')).toHaveCount(1);
        expect(await audit(page, l.html)).toEqual([]);
      });
  });
});

test.describe('글자 200% — 흐름으로만 열리는 화면', () => {
  test.use({ fake: { tts: 'silent' } });
  for (const l of LANGS)
    test(`${l.code}: 주문 메뉴·카드·직원·done·응답·C8·⋯ 정보`, async ({ page }) => {
      await choose(page, l);
      const report: Record<string, string[]> = {};
      await page.goto('./#/order/ssd');
      await page.locator('.menu-card').first().locator('.qty button').last().click();
      await page.locator('.menu-card').nth(1).locator('.qty button').last().click();
      report['C7 메뉴'] = await zoomProblems(page);
      await page.locator('.order-bar .ans.primary').click();
      await expect(page.getByTestId('order-ko')).toBeVisible();
      report['C7 카드'] = await zoomProblems(page);
      await page.locator('.answers .ans.primary').click();
      await expect(page.getByTestId('staff-lines')).toBeVisible();
      report['직원 화면'] = await zoomProblems(page);
      report['직원 화면 아래 줄'] = await staffBarInView(page);
      await page.locator('.staff-close').click();
      await page.locator('.answers .ans').last().click();
      report['C7 done'] = await zoomProblems(page);
      await page.goBack();
      await expect(page.getByTestId('order-ko')).toBeVisible();
      await page.locator('.answers .ans.primary').click();
      await page.locator('.staff-replies .staff-row .ans').last().click();
      report['직원 화면 결제'] = await staffBarInView(page);
      await page.locator('.staff-pay input').fill('12000');
      await page.locator('.staff-pay button[type="submit"]').click();
      await expect(page.getByTestId('reply-text')).toBeVisible();
      report['C7 응답'] = await zoomProblems(page);
      report['C7 응답 버튼'] = await answersInView(page);
      await allVisited(page);
      await page.goto('./#/next/gwc');
      await expect(page.locator('.answers .ans.primary')).toBeVisible();
      report['C8'] = await zoomProblems(page);
      await page.locator('button.more').first().click();
      await page.locator('[aria-expanded]').last().click();
      await expect(page.locator('.menu-info')).toBeVisible();
      report['⋯ 정보'] = await zoomProblems(page);
      expect(problemsOf(report)).toEqual([]);
    });

  test.describe('약도', () => {
    test.use({ fake: { tts: 'silent' }, tiles: 'fail' });
    test('en: C4 약도', async ({ page }) => {
      await choose(page, LANGS[1]);
      await page.goto('./#/course/downtown-halfday/map');
      await expect(page.getByTestId('map-sketch')).toBeVisible();
      expect(await zoomProblems(page)).toEqual([]);
    });
  });
});

test.describe('검사가 실제로 잡는지', () => {
  test.use({ fake: { tts: 'silent' } });
  test('일부러 틀린 예시를 모두 문제로 보고', async ({ page }) => {
    await choose(page, LANGS[1]);
    await page.goto('./#/near');
    await expect(page.locator('.bubble')).toBeVisible();
    await page.evaluate(() => {
      const box = document.createElement('div');
      box.innerHTML =
        '<button style="width:43.6px;height:60px">a</button>' + // 반올림하면 44
        '<button class="ans" style="width:200px;min-height:0;height:55.6px">b</button>' + // 반올림하면 56
        '<p style="color:#bbb;background:#fff">faint text</p>' +
        '<p style="color:#000;opacity:.3">ghost text</p>' + // 색은 진하지만 흐림
        '<button style="width:60px;height:60px"><span aria-hidden="true">+</span></button>' +
        '<button style="width:60px;height:60px" aria-labelledby="nope"></button>' +
        '<div aria-hidden="true"><button style="width:60px;height:60px">hidden</button></div>' +
        '<div style="opacity:.5"><p style="background:#000;color:#fff">dim parent</p></div>' +
        '<button style="width:60px;height:60px"><span style="visibility:hidden">ok</span></button>' +
        '<p>성심당</p>';
      document.querySelector('.talk')!.prepend(box);
    });
    const found = await audit(page, 'en');
    const has = (pred: (p: string) => boolean, what: string) =>
      expect(found.some(pred), `${what}\n${found.join('\n')}`).toBe(true);
    has((p) => p.startsWith('작은 영역 43.6'), '43.6px 폭');
    has((p) => p.startsWith('답 버튼 높이 55.6'), '55.6px 답 버튼');
    has((p) => p.startsWith('대비 ') && p.includes('faint'), '낮은 대비');
    has((p) => p.startsWith('대비 ') && p.includes('ghost'), 'opacity로 흐린 글');
    has((p) => p.startsWith('대비 ') && p.includes('dim parent'), '조상 opacity로 흐린 바탕·글');
    // aria-hidden 글만, 없는 id, visibility:hidden 글만 → 이름 없음 셋
    expect(found.filter((p) => p.startsWith('이름 없음')).length).toBeGreaterThanOrEqual(3);
    has((p) => p.startsWith('초점 받는데 aria-hidden'), 'aria-hidden 안의 버튼');
    has((p) => p.startsWith('한글에 lang="ko" 없음'), 'lang 없는 한글');
  });
});

test.describe('200% 검사가 실제로 잡는지', () => {
  test.use({ fake: { tts: 'silent' } });
  test('잘린 말풍선·조상에 잘린 버튼·페이지 가로 스크롤', async ({ page }) => {
    await choose(page, LANGS[1]);
    await page.goto('./#/near');
    await expect(page.locator('.bubble')).toBeVisible();
    await page.evaluate(() => {
      const bubble = document.querySelector<HTMLElement>('.bubble')!;
      bubble.style.overflowY = 'hidden';
      bubble.style.maxHeight = '40px';
      const box = document.createElement('div');
      box.innerHTML =
        '<div style="overflow:hidden;height:30px"><button style="height:60px">clipped</button></div>' +
        // 가로만 스크롤, 세로는 잘림
        '<div style="overflow-x:auto;overflow-y:hidden;height:30px"><button style="height:60px">axis</button></div>' +
        // 가까운 조상은 안 자르고 바깥 조상이 자름
        '<div style="overflow:hidden;height:30px"><div><button style="height:60px">outer</button></div></div>' +
        '<div style="width:900px;height:4px"></div>';
      document.querySelector('.talk')!.prepend(box);
    });
    const found = await zoomProblems(page);
    const has = (pred: (p: string) => boolean, what: string) =>
      expect(found.some(pred), `${what}\n${found.join('\n')}`).toBe(true);
    has((p) => p.startsWith('세로 잘림(hidden)'), '잘린 말풍선');
    has((p) => p.startsWith('조상에 잘림(y): clipped'), '조상에 잘린 버튼');
    has((p) => p.startsWith('조상에 잘림(y): axis'), '가로만 스크롤인 조상의 세로 잘림');
    has((p) => p.startsWith('조상에 잘림(y): outer'), '바깥 조상의 잘림');
    has((p) => p.startsWith('페이지 가로 스크롤'), '페이지 가로 스크롤');
  });

  test('200% 크기(화면 절반)에서 직원 화면을 열면 메뉴 줄이 먼저 보이고 초점은 [이 주문 가능해요]', async ({
    page,
  }) => {
    await choose(page, LANGS[1]);
    await page.goto('./#/order/ssd');
    await page.locator('.menu-card').first().locator('.qty button').last().click();
    await page.locator('.order-bar .ans.primary').click();
    await expect(page.getByTestId('order-ko')).toBeVisible();
    const size = page.viewportSize()!;
    await page.setViewportSize({ width: size.width / 2, height: size.height / 2 });
    await page.locator('.answers .ans.primary').scrollIntoViewIfNeeded();
    await page.locator('.answers .ans.primary').click();
    await expect(page.getByTestId('staff-lines')).toBeVisible();
    await expect(page.locator('.staff-ok')).toBeFocused();
    await page.evaluate(() => window.scrollTo(0, 0));
    await page.waitForTimeout(300);
    const top = await page
      .getByTestId('staff-lines')
      .evaluate((el) => el.getBoundingClientRect().top);
    expect(top).toBeGreaterThanOrEqual(0);
    expect(top).toBeLessThan(size.height / 2); // 메뉴 첫 줄이 화면 안
  });

  test('직원 화면 아래 줄이 화면 밖으로 밀리면 잡음', async ({ page }) => {
    await choose(page, LANGS[1]);
    await page.goto('./#/order/ssd');
    await page.locator('.menu-card').first().locator('.qty button').last().click();
    await page.locator('.order-bar .ans.primary').click();
    await page.locator('.answers .ans.primary').click();
    await expect(page.getByTestId('staff-lines')).toBeVisible();
    expect(await staffBarInView(page)).toEqual([]);
    // 옛 배치(높이 고정·문장만 스크롤·아래 줄 고정)를 강제하고 넘치는 부분은 잘리게
    // → 200%에서 문장 영역이 0이 되고 버튼이 화면 밖에 갇힘
    await page.addStyleTag({
      content:
        '.staff{height:100dvh!important;min-height:0!important;overflow:clip!important}' +
        '.staff-scroll{flex:1 1 auto!important;min-height:0!important;overflow-y:auto!important}' +
        'html,body{overflow:clip!important}',
    });
    const found = await staffBarInView(page);
    expect(
      found.some((p) => p.startsWith('화면 안으로 못 옴')),
      found.join('\n'),
    ).toBe(true);
    expect(found, found.join('\n')).toContain('문장 영역 높이 0');
  });
});

test.describe('소리 끄기 상태에서도 완주 (PRD 11장)', () => {
  test.use({ fake: { permission: 'prompt' } });
  test('C0에서 소리 끄기 → 원도심 코스 4곳 → 완주 (음성 0번)', async ({ page }) => {
    test.setTimeout(120_000);
    await page.goto('./#/');
    await page.locator('.sound-toggle').click();
    await page.getByRole('button', { name: 'English', exact: true }).click();
    // 자막만: 저절로 넘어가지 않으니 직접 다음
    await page.locator('.next-corner, .ctrl button').last().click();
    await expect(page).toHaveURL(/#\/near$/);
    await page.locator('.answers .ans.primary').click();
    await page.locator('.course-card').first().click();
    await page.getByRole('button', { name: 'Skip all ›', exact: true }).click();
    await page.getByRole('button', { name: 'Next ›', exact: true }).click(); // 코스 마무리 말
    await expect(page).toHaveURL(/#\/course\/downtown-halfday\/map$/);
    for (let i = 0; i < 4; i++) {
      await page
        .locator('.stop-btn')
        .filter({ hasNot: page.locator('.stop-no', { hasText: '✓' }) })
        .first()
        .click();
      const popup = page.context().waitForEvent('page');
      await page.locator('a.link-ans').click();
      await (await popup).close();
      await page.getByRole('button', { name: "I'm back", exact: true }).click();
      await page.getByRole('button', { name: "🙌 I'm here!", exact: true }).click();
      await expect(page).toHaveURL(/#\/(order|place)\//);
      if (/#\/order\//.test(page.url())) {
        await page.locator('.menu-card').first().locator('.qty button').last().click();
        await page.locator('.order-bar .ans.primary').click();
        await page.getByRole('button', { name: 'Done ✓', exact: true }).click();
        await page.getByRole('button', { name: 'Next stop ›', exact: true }).click();
      } else {
        await page.getByRole('button', { name: 'Skip all ›', exact: true }).click();
      }
    }
    await expect(page.locator('.bubble')).toContainText('You finished the course!');
    const spoke = await page.evaluate(
      () => window.__fake.log.filter((e) => e.kind === 'speak').length,
    );
    expect(spoke).toBe(0);
  });
});

test.describe('글자만 200% — 직원 화면 (PRD C7c)', () => {
  test('360×640 + 글자 200% + 바뀐 점 띠: 목록이 눌리지 않고 버튼·닫기에 닿음', async ({
    page,
  }) => {
    await page.setViewportSize({ width: 360, height: 640 });
    await choose(page, LANGS[1]);
    await page.goto('./#/order/ssd');
    const cards = page.locator('.menu-card');
    for (let i = 0; i < 3; i++) await cards.nth(i).locator('.qty button').last().click();
    await page.locator('.order-bar .ans.primary').click();
    await page.locator('.answers .ans.primary').click();
    await page.locator('.staff-replies .staff-row .ans').first().click(); // 품절·변경
    await page.locator('.staff-item').first().click();
    await page.locator('.staff-choices .ans.primary').click(); // 품절이라고 알리기
    await page.locator('.answers .ans.primary').click(); // 그 메뉴 빼기
    await expect(page.getByTestId('order-changes')).toBeVisible();
    await page.locator('.answers .ans.primary').click(); // 다시 보여 주기
    await expect(page.getByTestId('staff-changes')).toBeVisible();
    // 화면 크기는 그대로, 글자만 2배(브라우저 글자 크기 설정과 같음)
    await page.addStyleTag({ content: 'html{font-size:200%!important}' });
    await page.waitForTimeout(300);
    const h = await page.locator('.staff-scroll').evaluate((el) => el.clientHeight);
    expect(h).toBeGreaterThanOrEqual(150);
    expect(await reachable(page, '.staff-bar button')).toEqual([]);
    const wide = await page.evaluate(
      () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
    );
    expect(wide).toBeLessThanOrEqual(1);
  });
});
