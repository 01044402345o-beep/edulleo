// T6.24 핀냥 스탬프: 도착 버튼·축하 시트·스탬프북·완주 화면·이미지 내려받기·주문 스탬프·언어 화면 인사.
// SHOTS=1이면 화면을 test-results/에 저장.
import type { Locator, Page } from '@playwright/test';
import { LANGS, buildSsdOrder, chooseLanguage, expect, openPlace, tab, test, tr } from './support';

const DOWN = ['ssd', 'eun', 'mus', 'gwc'] as const;
const MARKET = ['sy', 'gc', 'sj', 'hg'] as const;

type Box = { x: number; y: number; width: number; height: number };
const overlap = (a: Box, b: Box) =>
  a.x < b.x + b.width - 0.5 &&
  b.x < a.x + a.width - 0.5 &&
  a.y < b.y + b.height - 0.5 &&
  b.y < a.y + a.height - 0.5;

/** 저장소에 스탬프를 직접 넣고 새로 열기 (저장 형식 = zustand persist, 버전 1) */
async function seedStamps(page: Page, stamps: Record<string, number>) {
  await page.evaluate((st) => {
    const raw = JSON.parse(localStorage.getItem('detour-app') ?? '{}');
    raw.state = { ...(raw.state ?? {}), stamps: st };
    raw.version = raw.version ?? 1;
    localStorage.setItem('detour-app', JSON.stringify(raw));
  }, stamps);
}

/** 카드 SVG 안 글자 폭 ≤ 카드 안쪽(720 - 2×40) — 긴 코스 이름도 잘리지 않음 */
async function expectCardTextFits(page: Page) {
  const widths = await page
    .getByTestId('complete-card')
    .evaluate((svg) =>
      [...svg.querySelectorAll(':scope > text')].map((t) =>
        (t as SVGTextContentElement).getComputedTextLength(),
      ),
    );
  expect(widths.length).toBeGreaterThanOrEqual(5);
  for (const w of widths) expect(w).toBeLessThanOrEqual(640);
}

/** 만든 PNG: 1440×1920, 가로 띠별 잉크 — 제목 줄(짙은 글자)·스탬프 4칸(파란 테두리)·날짜 줄 */
async function expectCardInk(page: Page) {
  const png = page.getByTestId('complete-png');
  await expect(png).toBeVisible();
  const ink = await png.evaluate(async (img: HTMLImageElement) => {
    await img.decode();
    const c = document.createElement('canvas');
    c.width = 720;
    c.height = 960;
    const ctx = c.getContext('2d')!;
    ctx.drawImage(img, 0, 0, 720, 960);
    const count = (
      x0: number,
      y0: number,
      w: number,
      h: number,
      test: (r: number, g: number, b: number) => boolean,
    ) => {
      const d = ctx.getImageData(x0, y0, w, h).data;
      let n = 0;
      for (let i = 0; i < d.length; i += 4) if (test(d[i], d[i + 1], d[i + 2])) n++;
      return n;
    };
    const dark = (r: number, g: number, b: number) => r < 80 && g < 80 && b < 110;
    const blue = (r: number, _g: number, b: number) => r < 90 && b > 170;
    return {
      size: [img.naturalWidth, img.naturalHeight],
      title: count(60, 455, 600, 60, dark),
      stamps: [0, 1, 2, 3].map((i) => count(67 + i * 150, 590, 136, 136, blue)),
      date: count(60, 770, 600, 40, (r, _g, b) => r < 60 && b > 100),
    };
  });
  expect(ink.size).toEqual([1440, 1920]);
  expect(ink.title).toBeGreaterThan(200);
  for (const n of ink.stamps) expect(n).toBeGreaterThan(200);
  expect(ink.date).toBeGreaterThan(100);
}

/** 요소 가운데를 누르면 그 요소(또는 안쪽)가 받는지 — 다른 막(고정 바 등)에 가리지 않음 */
async function hittable(l: Locator) {
  await l.scrollIntoViewIfNeeded();
  const ok = await l.evaluate((el) => {
    const r = el.getBoundingClientRect();
    const hit = document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2);
    return !!hit && (hit === el || el.contains(hit));
  });
  expect(ok, `가려짐: ${await l.getAttribute('data-testid')}`).toBe(true);
}

async function shot(page: Page, name: string) {
  if (process.env.SHOTS) await page.screenshot({ path: test.info().outputPath(`${name}.png`) });
}

async function noHorizontalOverflow(page: Page) {
  const over = await page.evaluate(
    () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
  );
  expect(over).toBeLessThanOrEqual(0);
}

async function inViewportX(page: Page, l: Locator) {
  const b = (await l.boundingBox())!;
  expect(b.x).toBeGreaterThanOrEqual(0);
  expect(b.x + b.width).toBeLessThanOrEqual(page.viewportSize()!.width);
}

for (const lang of LANGS) {
  test(`S00 핀냥 인사 [${lang}]`, async ({ page }) => {
    await page.goto('./');
    await expect(page.getByTestId('screen-lang')).toBeVisible();
    await page.getByTestId(`lang-${lang}`).click();
    const greet = page.getByTestId('lang-greet');
    await expect(greet).toHaveText(tr(lang, 'lang.greet'));
    await inViewportX(page, greet);
    const g = (await greet.boundingBox())!;
    const logo = (await page.locator('.lang-logo').boundingBox())!;
    const overlapX = g.x < logo.x + logo.width && logo.x < g.x + g.width;
    const overlapY = g.y < logo.y + logo.height && logo.y < g.y + g.height;
    expect(overlapX && overlapY, '로고와 겹침').toBe(false);
    await noHorizontalOverflow(page);
    await shot(page, `lang-greet-${lang}`);
  });

  test(`S03 도착 → 스탬프 → 완주 카드 [${lang}]`, async ({ page }) => {
    await chooseLanguage(page, lang);
    await tab(page, lang, 'course');
    await expect(page.getByTestId('stampbook-count')).toHaveText(
      tr(lang, 'stamp.bookCount', { n: 0, total: 4 }),
    );

    for (const [i, id] of DOWN.entries()) {
      await openPlace(page, lang, id);
      const arrive = page.getByTestId('place-arrive');
      await expect(arrive).toHaveText(tr(lang, 'stamp.arrive'));
      expect((await arrive.boundingBox())!.height).toBeGreaterThanOrEqual(44);
      await inViewportX(page, arrive);
      await arrive.click();
      const sheet = page.getByRole('dialog', { name: tr(lang, 'stamp.sheetTitle') });
      await expect(sheet).toBeVisible();
      await expect(sheet.getByTestId('arrive-count')).toHaveText(
        tr(lang, 'stamp.progress', { n: i + 1, total: 4 }),
      );
      await noHorizontalOverflow(page);
      if (i === 0) {
        await shot(page, `arrive-${lang}`);
        // 가이드 듣기 → 시트 닫히고 가이드 팝업, 닫으면 초점은 도착 버튼
        await sheet.getByTestId('arrive-listen').click();
        await expect(sheet).toBeHidden();
        const guide = page.getByRole('dialog');
        await expect(guide).toBeVisible();
        await guide
          .getByRole('button', { name: tr(lang, 'common.close') })
          .first()
          .click();
        await expect(page.getByRole('dialog')).toHaveCount(0);
        await expect(arrive).toBeFocused();
        await expect(arrive).toHaveText(tr(lang, 'stamp.arrived'));
      } else if (i < DOWN.length - 1) {
        await page.keyboard.press('Escape');
        await expect(sheet).toBeHidden();
        await expect(arrive).toBeFocused();
      }
    }

    // 4번째: 완주 카드 보기가 주 버튼
    await page.getByTestId('arrive-see-card').click();
    await expect(page.getByTestId('screen-complete')).toBeVisible();
    await expect(page).toHaveURL(/#\/complete\?c=downtown-halfday$/);
    const card = page.getByTestId('complete-card');
    await expect(card).toBeVisible();
    await inViewportX(page, card);
    await noHorizontalOverflow(page);
    await shot(page, `complete-${lang}`);

    await expectCardTextFits(page);
    await page.getByTestId('complete-make').click();
    await expectCardInk(page);
    await expect(page.getByTestId('complete-hint')).toHaveText(tr(lang, 'complete.saveHint'));
    const [download] = await Promise.all([
      page.waitForEvent('download'),
      page.getByTestId('complete-download').click(),
    ]);
    expect(download.suggestedFilename()).toBe('edulleo-downtown-halfday-complete.png');
    await shot(page, `complete-png-${lang}`);

    // 새로 열어도 스탬프 유지 → 코스 스탬프북 4 / 4 + 완주 카드 버튼
    await page.reload();
    await expect(page.getByTestId('screen-complete')).toBeVisible();
    await page.getByTestId('complete-back').click();
    await expect(page.getByTestId('screen-course')).toBeVisible();
    await expect(page.getByTestId('stampbook-count')).toHaveText(
      tr(lang, 'stamp.bookCount', { n: 4, total: 4 }),
    );
    await expect(page.getByTestId('stampbook-see-card')).toBeVisible();
    for (const id of DOWN)
      await expect(page.getByTestId(`stamp-${id}`)).toHaveAttribute('data-got', 'true');
    await noHorizontalOverflow(page);
    await shot(page, `stampbook-${lang}`);
  });
}

test('S08 주문 + 네 → 그 가게 스탬프, 응답 화면 안내 (한 번만)', async ({ page }) => {
  const lang = 'en';
  await chooseLanguage(page, lang);
  await buildSsdOrder(page, lang);
  await page.getByRole('button', { name: tr(lang, 'order.showStaff') }).click();
  await expect(page.getByTestId('screen-staff')).toBeVisible();
  await page.locator('[data-reply="yes"]').click();
  await expect(page.getByTestId('reply-stamp')).toHaveText(
    tr(lang, 'stamp.toast', { n: 1, total: 4 }),
  );
  // 다시 보여 주고 네 → 이미 받음, 안내 없음
  await page.goBack();
  await expect(page.getByTestId('screen-staff')).toBeVisible();
  await page.locator('[data-reply="yes"]').click();
  await expect(page.getByTestId('screen-reply')).toBeVisible();
  await expect(page.getByTestId('reply-stamp')).toHaveCount(0);
  await page.goto('./#/course');
  await expect(page.getByTestId('stamp-ssd')).toHaveAttribute('data-got', 'true');
});

test('S14 미완주 주소는 코스 화면으로', async ({ page }) => {
  await chooseLanguage(page, 'en');
  await page.goto('./#/complete?c=jungang-market');
  await expect(page.getByTestId('screen-course')).toBeVisible();
  await expect(page).toHaveURL(/#\/course\?c=jungang-market$/);
});

for (const lang of LANGS) {
  test(`S03 주문 바 + 도착 버튼, 부분 수집 스탬프북 배치 [${lang}]`, async ({ page }) => {
    await chooseLanguage(page, lang);
    await page.getByTestId('hub-downtown').click();
    await openPlace(page, lang, 'ssd');
    await page
      .getByTestId('menu-tw')
      .getByRole('button', { name: tr(lang, 'menu.increase') })
      .click();
    const bar = page.getByTestId('orderbar');
    await expect(bar).toBeVisible();
    const arrive = page.getByTestId('place-arrive');
    await hittable(arrive);
    expect(overlap((await arrive.boundingBox())!, (await bar.boundingBox())!)).toBe(false);
    expect((await arrive.boundingBox())!.height).toBeGreaterThanOrEqual(44);
    // 글자 잘림 없음
    expect(await arrive.evaluate((el) => el.scrollWidth <= el.clientWidth + 0.5)).toBe(true);
    await inViewportX(page, arrive);
    await arrive.click();
    await page.keyboard.press('Escape');
    await noHorizontalOverflow(page);
    await shot(page, `place-arrive-bar-${lang}`);

    await page.goto('./#/course');
    const book = page.getByTestId('stampbook');
    await expect(book).toBeVisible();
    await expect(page.getByTestId('stamp-ssd')).toHaveAttribute('data-got', 'true');
    await expect(page.getByTestId('stamp-eun')).toHaveAttribute('data-got', 'false');
    for (const id of DOWN) {
      const cell = page.getByTestId(`stamp-${id}`);
      const b = (await cell.boundingBox())!;
      expect(b.width).toBeGreaterThanOrEqual(44);
      expect(b.height).toBeGreaterThanOrEqual(44);
      await hittable(cell);
    }
    // 칸 이름 전체: "번호. 장소 · 상태" — 장소 이름은 정류장 목록의 이름과 같음
    for (const [i, id] of DOWN.entries()) {
      const label = (await page.getByTestId(`stamp-${id}`).getAttribute('aria-label')) ?? '';
      const state = tr(lang, id === 'ssd' ? 'stamp.arrived' : 'stamp.notYet');
      const place = (
        await page.getByTestId(`stop-${id}`).locator('.course-stop__name').innerText()
      ).trim();
      expect(label).toBe(tr(lang, 'stamp.stopLabel', { n: i + 1, place, state }));
    }
    // 길찾기 팝업을 펼친 상태에서도 스탬프 칸을 (스크롤해) 누를 수 있음, 접은 뒤에도 그대로
    await page.getByTestId('walk-pick-toggle').click();
    await expect(page.getByTestId('walk-panel')).toBeVisible();
    for (const id of DOWN) await hittable(page.getByTestId(`stamp-${id}`));
    await shot(page, `stampbook-walk-open-${lang}`);
    await page.getByTestId('walk-pick-toggle').click();
    await expect(page.getByTestId('walk-panel')).toBeHidden();
    await hittable(page.getByTestId('stamp-gwc'));
    await inViewportX(page, book);
    await noHorizontalOverflow(page);
  });

  test(`S14 시장 코스 카드: 제목·스탬프가 이미지에 그려짐, 긴 제목도 카드 안 [${lang}]`, async ({
    page,
  }) => {
    await chooseLanguage(page, lang);
    const t0 = Date.UTC(2026, 11, 8, 3);
    await seedStamps(page, Object.fromEntries(MARKET.map((id, i) => [id, t0 + i * 60_000])));
    // 새로 읽혀야 메모리 상태가 시드를 덮어쓰지 않음 → 새로고침 뒤 같은 페이지 안에서 이동
    await page.reload();
    await page.goto('./#/complete?c=jungang-market');
    await expect(page.getByTestId('screen-complete')).toBeVisible();
    await expectCardTextFits(page);
    await page.getByTestId('complete-make').click();
    await expect(page.getByTestId('complete-download')).toBeFocused();
    await expectCardInk(page);
    await shot(page, `complete-market-${lang}`);
  });
}

test('S09 새 스탬프 안내는 새로고침하면 다시 나오지 않음', async ({ page }) => {
  const lang = 'en';
  await chooseLanguage(page, lang);
  await buildSsdOrder(page, lang);
  await page.getByRole('button', { name: tr(lang, 'order.showStaff') }).click();
  await page.locator('[data-reply="pay"]').click();
  await expect(page.getByTestId('reply-stamp')).toBeVisible();
  await page.reload();
  await expect(page.getByTestId('screen-reply')).toBeVisible();
  await expect(page.getByTestId('reply-stamp')).toHaveCount(0);
});
