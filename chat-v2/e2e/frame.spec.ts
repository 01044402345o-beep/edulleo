/**
 * 대화 틀 (task CH2.5): 글자 200%에서 버튼·자막이 잘리지 않음(스크린샷), 겹침 없음, 키보드로 ⋯ 메뉴.
 * 글자 200%는 페이지 확대(zoom 2)로 흉내 냄 — 버튼·말풍선의 글자가 상자 밖으로 넘치거나 화면 밖으로 나가지 않는지 봅니다.
 */
import { expect, test } from './fixtures';

// 음성은 시작하지 않게(화면 배치만 봄) — chat-v2 주소 (task CV1.7)
test.use({ fake: { tts: 'silent' } });

const ROUTES = [
  '#/',
  '#/line',
  '#/station/jungangno',
  '#/station/jungangno/map',
  '#/go/jungangno/jungangno-1',
  '#/arrive/stop/jungangno/jungangno-1',
  '#/near/jungangno/jungangno-1',
  '#/shop/jungangno-shop2',
  '#/arrive/shop/jungangno-shop2',
  '#/order/jungangno-shop2',
  '#/next/jungangno-shop2',
];

/** V0에서 English를 골라 언어를 정함(다른 화면은 언어를 고른 뒤에만 열림) */
async function chooseEnglish(page: import('@playwright/test').Page) {
  await page.goto('./#/');
  await page.getByRole('button', { name: 'English' }).click();
  await expect(page).toHaveURL(/#\/line$/);
}

for (const hash of ROUTES) {
  test(`글자 200%: ${hash}`, async ({ page }, info) => {
    if (hash !== '#/') await chooseEnglish(page);
    await page.goto('./' + hash);
    await expect(page).toHaveURL((url) => url.hash === hash);
    await expect(page.getByRole('heading', { level: 2 })).toBeVisible();
    await page.evaluate(() => {
      document.documentElement.style.setProperty('zoom', '2');
    });
    const problems = await page.evaluate(() => {
      const out: string[] = [];
      const vw = document.documentElement.clientWidth;
      const els = document.querySelectorAll<HTMLElement>(
        'button, a.ans, .bubble, .bubble-text, .pill, .route-strip, .route-nodes, .line1-st, .shop-card, .shop-detail',
      );
      for (const el of els) {
        const r = el.getBoundingClientRect();
        if (r.width === 0) continue;
        const name = (el.textContent ?? '').trim().slice(0, 30) || el.className;
        // 가로로 넘침(잘림) — 말풍선은 세로 스크롤 허용
        if (el.scrollWidth > el.clientWidth + 1) out.push(`넘침: ${name}`);
        if (r.left < -1 || r.right > vw + 1) out.push(`화면 밖: ${name}`);
      }
      return out;
    });
    await page.screenshot({
      path: info.outputPath(`zoom200-${hash.replace(/[#/]/g, '_')}.png`),
      fullPage: true,
    });
    expect(problems).toEqual([]);
  });
}

test('버튼·말풍선·핀냥이 겹치지 않음 (360×640 포함)', async ({ page }) => {
  await chooseEnglish(page);
  await page.goto('./#/near/jungangno/jungangno-1');
  await expect(page.getByRole('heading', { level: 2 })).toBeVisible();
  const boxes = await page.evaluate(() =>
    ['.answers', '.bubble', '.py-slot'].map((s) => {
      const r = document.querySelector(s)!.getBoundingClientRect();
      return { s, top: r.top, bottom: r.bottom };
    }),
  );
  for (let i = 1; i < boxes.length; i++)
    expect(boxes[i].top, `${boxes[i - 1].s} / ${boxes[i].s}`).toBeGreaterThanOrEqual(
      boxes[i - 1].bottom - 0.5,
    );
});

test('키보드로 ⋯ 메뉴: 열면 첫 항목, Esc로 닫으면 ⋯로 초점', async ({ page }) => {
  await chooseEnglish(page);
  const more = page.getByRole('button', { name: 'More' });
  await more.focus();
  await page.keyboard.press('Enter');
  await expect(page.getByRole('button', { name: 'Change language' })).toBeFocused();
  await page.keyboard.press('Escape');
  await expect(page.getByRole('dialog')).toHaveCount(0);
  await expect(more).toBeFocused();
});

test('단계가 바뀌면 말풍선으로 초점, 뒤로 가기 = 직전 단계', async ({ page }) => {
  await chooseEnglish(page);
  await page.getByRole('button', { name: /Jungang-ro/ }).click();
  await expect(page).toHaveURL(/#\/station\/jungangno$/);
  await expect(page.getByRole('heading', { level: 2 })).toBeFocused();
  await page.goBack();
  await expect(page).toHaveURL(/#\/line$/);
  await expect(page.getByRole('heading', { level: 2 })).toContainText("Hi, I'm Pinyang");
});
