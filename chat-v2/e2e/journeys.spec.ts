/**
 * chat-v2 흐름 E2E (task CV1.7). 화면 하나하나의 모양은 frame·a11y spec이 보고, 여기서는 처음부터 끝까지.
 * - 네 언어 × 중앙로 코스 완주 (V0 → V1 → V2 → V3 → V4 → V5 → V6 → V7 → V8 → 주문 → V10)
 * - 현충원: 대중교통 링크가 먼저
 * - 월평: 300m 안 가게 없음 안내
 * - 가게에서 바로 주문 ([이미 왔어요])
 * - 360×640: 노선도·가게 목록 겹침 없음, 가로 스크롤 없음
 * 지도 타일·네이버 지도는 fixtures의 가짜 서버.
 */
import type { Page } from '@playwright/test';
import { en } from '../src/script/en';
import { ja } from '../src/script/ja';
import { ko } from '../src/script/ko';
import { zh } from '../src/script/zh';
import { expect, test } from './fixtures';

const T = { ko, en, ja, zh } as const;
type Code = keyof typeof T;
type UiKey = keyof typeof en.ui;
const ui = (c: Code, k: UiKey) => T[c].ui[k];
const LABEL: Record<Code, string> = { ko: '한국어', en: 'English', ja: '日本語', zh: '中文' };
const JUNGANGNO: Record<Code, string> = {
  ko: '중앙로',
  en: 'Jungang-ro',
  ja: 'チュンアンノ',
  zh: '中央路',
};
const btn = (page: Page, name: string) => page.getByRole('button', { name, exact: true });

async function chooseLang(page: Page, c: Code) {
  await page.goto('./#/');
  await btn(page, LABEL[c]).click();
  await expect(page).toHaveURL(/#\/line$/);
}

/** 네이버 지도 새 탭을 열고 닫은 뒤 도착 화면으로(자동 복귀가 먼저 오면 그대로, 아니면 [I'm back]) */
async function openMapAndReturn(page: Page, c: Code, link = page.locator('a.link-ans').first()) {
  const popup = page.context().waitForEvent('page');
  await link.click();
  await (await popup).close();
  await page.bringToFront();
  if (!/#\/arrive\//.test(page.url())) await btn(page, ui(c, 'imBack')).click();
  await expect(page).toHaveURL(/#\/arrive\//);
}

/** 노선도에서 역을 고르고 코스 소개를 건너뛰어 V3까지 */
async function toStationMap(page: Page, c: Code, sid: string, name: string) {
  await page.locator('.line1-st').filter({ hasText: name }).first().click();
  await expect(page).toHaveURL(new RegExp(`#/station/${sid}$`));
  await btn(page, ui(c, 'skipAll')).click();
  await btn(page, ui(c, 'next')).click(); // 마무리 말 "코스를 다 보여 줄게요!" 다음
  await expect(page).toHaveURL(new RegExp(`#/station/${sid}/map$`));
}

test.describe('① 네 언어 × 중앙로 코스 완주 (마지막 곳에서 가게 주문)', () => {
  // 위치는 멀리(서울) — 기본 가짜 위치가 대전역이라 마지막 목적지에서 '도착함' 자동 판정이 버튼과 겹침
  test.use({
    fake: { speakMs: 30, tts: 'silent', geo: { lat: 37.5665, lng: 126.978, accuracy: 20 } },
  });
  for (const c of Object.keys(T) as Code[]) {
    test(c, async ({ page }) => {
      test.setTimeout(150_000);
      await chooseLang(page, c);
      await toStationMap(page, c, 'jungangno', JUNGANGNO[c]);
      for (let i = 0; i < 4; i++) {
        await page
          .locator('.stop-btn')
          .filter({ hasNot: page.locator('.stop-no', { hasText: '✓' }) })
          .first()
          .click();
        await expect(page).toHaveURL(/#\/go\/jungangno\//);
        const href = await page.locator('a.link-ans').first().getAttribute('href');
        expect(href).toMatch(
          /^https:\/\/map\.naver\.com\/p\/directions\/-\/127\.\d+,36\.\d+,.+\/-\/walk$/,
        );
        await openMapAndReturn(page, c);
        await btn(page, ui(c, 'imHere')).click();
        await expect(page).toHaveURL(/#\/near\/jungangno\//);
        if (i < 3) {
          await btn(page, ui(c, 'nextDestination')).click();
          await expect(page).toHaveURL(/#\/station\/jungangno\/map$/);
          continue;
        }
        // V6 → V7 → [길 안내] → V8 → 주문
        await page.locator('.shop-card').first().click();
        await expect(page).toHaveURL(/#\/shop\//);
        await expect(page.locator('.shop-detail')).toContainText(ui(c, 'sampleInfo'));
        await openMapAndReturn(page, c);
        await btn(page, ui(c, 'imHere')).click();
        await expect(page).toHaveURL(/#\/order\//);
        await page.locator('.menu-card').first().locator('.qty button').last().click();
        await page.locator('.order-bar .ans.primary').click();
        await expect(page.getByTestId('order-ko')).toBeVisible();
        await btn(page, ui(c, 'done')).click();
        await btn(page, ui(c, 'yes')).click();
        await expect(page).toHaveURL(/#\/next\//);
      }
      // 4곳 모두 다녀옴 → 완주
      const finished = (T[c].lines.finished as readonly string[])[0];
      await expect(page.locator('.bubble')).toContainText(finished);
      await btn(page, ui(c, 'toLineMap')).click();
      await expect(page).toHaveURL(/#\/line$/);
      // 다녀온 기록이 남음
      const saved = await page.evaluate(() => JSON.parse(localStorage.getItem('edulleo-chat-v2')!));
      expect(saved.visited).toEqual(
        expect.arrayContaining(
          ['jungangno-1', 'jungangno-2', 'jungangno-3', 'daejeon'].map(
            (s) => `stop/jungangno/${s}`,
          ),
        ),
      );
      // chat(옛 앱) 저장 키는 건드리지 않음
      expect(await page.evaluate(() => localStorage.getItem('edulleo-chat'))).toBeNull();
    });
  }
});

test.describe('② 현충원: 셔틀·대중교통 구간은 대중교통 링크가 먼저', () => {
  test.use({ fake: { tts: 'silent' } });
  test('en', async ({ page }) => {
    await chooseLang(page, 'en');
    await toStationMap(page, 'en', 'cemetery', 'National Cemetery');
    await expect(page.locator('.stop-btn').first()).toContainText(ui('en', 'transitBadge'));
    await page.locator('.stop-btn').first().click();
    const links = page.locator('a.link-ans');
    await expect(links).toHaveCount(2);
    await expect(links.first()).toHaveText(ui('en', 'openNaverTransit'));
    await expect(links.first()).toHaveClass(/primary/);
    expect(await links.first().getAttribute('href')).toMatch(/\/-\/transit$/);
    expect(await links.last().getAttribute('href')).toMatch(/\/-\/walk$/);
    await openMapAndReturn(page, 'en', links.first());
  });
});

test.describe('③ 월평: 300m 안에 가게가 없으면 안내', () => {
  test.use({ fake: { tts: 'silent' } });
  test('en', async ({ page }) => {
    await chooseLang(page, 'en');
    await page.goto('./#/near/wolpyeong/wolpyeong-1');
    await expect(page.locator('.bubble')).toBeVisible();
    await expect(page.locator('.shop-card')).toHaveCount(0);
    await btn(page, ui('en', 'otherStation')).click();
    await expect(page).toHaveURL(/#\/line$/);
    // 가게가 없어도 코스 두 곳을 다 돌면 완주 (CV1 r1 #5)
    await toStationMap(page, 'en', 'wolpyeong', 'Wolpyeong');
    for (let i = 0; i < 2; i++) {
      await page
        .locator('.stop-btn')
        .filter({ hasNot: page.locator('.stop-no', { hasText: '✓' }) })
        .first()
        .click();
      await openMapAndReturn(page, 'en');
      await btn(page, ui('en', 'imHere')).click();
      await expect(page).toHaveURL(/#\/near\/wolpyeong\//);
      await btn(page, ui('en', 'nextDestination')).click();
    }
    await expect(page).toHaveURL(/#\/finish\/wolpyeong$/);
    await expect(page.locator('.bubble')).toContainText('You finished the course!');
  });
});

test.describe('④ 가게에서 바로 주문 ([이미 왔어요])', () => {
  test.use({ fake: { tts: 'silent' } });
  test('ja', async ({ page }) => {
    await chooseLang(page, 'ja');
    await page.goto('./#/near/jungangno/jungangno-1');
    await page.locator('.shop-card').first().click();
    await btn(page, ui('ja', 'alreadyHere')).click();
    await expect(page).toHaveURL(/#\/order\//);
    await expect(page.locator('.menu-card').first()).toBeVisible();
  });
});

test.describe('⑤ 360×640 배치', () => {
  test.use({ fake: { tts: 'silent' }, viewport: { width: 360, height: 640 } });
  for (const hash of ['#/line', '#/near/jungangno/jungangno-1', '#/shop/jungangno-shop2']) {
    test(hash, async ({ page }, info) => {
      await chooseLang(page, 'en');
      await page.goto('./' + hash);
      await expect(page.locator('.bubble')).toBeVisible();
      const wide = await page.evaluate(
        () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
      );
      expect(wide).toBeLessThanOrEqual(1);
      // 보이는 버튼·링크가 가로로 화면 밖에 나가지 않음
      const out = await page.evaluate(() =>
        [...document.querySelectorAll<HTMLElement>('button, a[href], .shop-card, .line1-st')]
          .filter((el) => el.getBoundingClientRect().width > 0)
          .filter((el) => {
            const r = el.getBoundingClientRect();
            return r.left < -1 || r.right > innerWidth + 1;
          })
          .map((el) => (el.textContent ?? '').trim().slice(0, 30)),
      );
      expect(out).toEqual([]);
      await page.screenshot({ path: info.outputPath('360.png'), fullPage: true });
    });
  }
});

/** Tab만 눌러 조건에 맞는 요소로 초점을 옮김(최대 80번) */
async function tabTo(page: Page, match: (el: { text: string; cls: string }) => boolean) {
  for (let i = 0; i < 80; i++) {
    await page.keyboard.press('Tab');
    const el = await page.evaluate(() => {
      const a = document.activeElement as HTMLElement | null;
      return { text: (a?.textContent ?? '').trim(), cls: a?.className ?? '' };
    });
    if (match(el)) return;
  }
  throw new Error('Tab으로 닿지 못함');
}

test.describe('⑥ 키보드만으로 V1 → V2 → V3 → V4 (PRD 11장 ⑫)', () => {
  test.use({ fake: { tts: 'silent' } });
  test('en', async ({ page }) => {
    await chooseLang(page, 'en');
    await expect(page.getByRole('heading', { level: 2 })).toBeFocused();
    await tabTo(page, (e) => e.cls.includes('line1-st') && e.text.startsWith('Jungang-ro'));
    await page.keyboard.press('Enter');
    await expect(page).toHaveURL(/#\/station\/jungangno$/);
    await expect(page.getByRole('heading', { level: 2 })).toBeFocused(); // 화면이 바뀌면 말풍선으로 초점이 옴
    await tabTo(page, (e) => e.text === ui('en', 'skipAll'));
    await page.keyboard.press('Enter');
    await expect(btn(page, ui('en', 'next'))).toBeVisible(); // 마무리 말이 나온 뒤
    await tabTo(page, (e) => e.text === ui('en', 'next'));
    await page.keyboard.press('Enter');
    await expect(page).toHaveURL(/#\/station\/jungangno\/map$/);
    await expect(page.getByRole('heading', { level: 2 })).toBeFocused(); // 화면이 바뀌면 말풍선으로 초점이 옴
    await tabTo(page, (e) => e.cls.includes('stop-btn'));
    await page.keyboard.press('Enter');
    await expect(page).toHaveURL(/#\/go\/jungangno\//);
    await expect(page.getByRole('heading', { level: 2 })).toBeFocused(); // 화면이 바뀌면 말풍선으로 초점이 옴
    await tabTo(page, (e) => e.cls.includes('link-ans'));
  });
});

test.describe('⑦ 움직임 줄이기 (PRD 11장 ⑪)', () => {
  test.use({ fake: { tts: 'silent' }, contextOptions: { reducedMotion: 'reduce' } });
  test('노선도·코스 화면에서 도는 애니메이션 없음', async ({ page }) => {
    await chooseLang(page, 'en');
    for (const hash of ['#/line', '#/station/jungangno', '#/arrive/stop/jungangno/jungangno-1']) {
      await page.goto('./' + hash);
      await expect(page.locator('.bubble')).toBeVisible();
      await page.waitForTimeout(400);
      const running = await page.evaluate(
        () =>
          document
            .getAnimations()
            .filter((a) => a.playState === 'running')
            .filter((a) => {
              const t = (a.effect as KeyframeEffect | null)?.getComputedTiming();
              return t?.iterations === Infinity || Number(t?.duration ?? 0) > 200;
            }).length,
      );
      expect(running, hash).toBe(0);
    }
  });
});
