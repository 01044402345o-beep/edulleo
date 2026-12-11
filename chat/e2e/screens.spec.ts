/**
 * C0 언어 · C1 인사 · C2 위치·코스 묻기 (task CH3.1).
 * - 네 언어 C0~C2 스크린샷(390·360) + 가로 넘침 없음
 * - 실제 브라우저에서 핀냥 행동 재시작: 같은 행동(끄덕임)을 두 번 → 두 번째는 애니메이션이 처음부터
 * - ?demo=1 → "Demo location"
 */
import type { Page } from '@playwright/test';
import { en } from '../src/script/en';
import { ja } from '../src/script/ja';
import { ko, STAFF_KO } from '../src/script/ko';
import { zh } from '../src/script/zh';
import { expect, setFake, test } from './fixtures';

const T = { ko, en, ja, zh } as const;

const LANGS = [
  { code: 'ko', label: '한국어' },
  { code: 'en', label: 'English' },
  { code: 'ja', label: '日本語' },
  { code: 'zh', label: '中文' },
] as const;

/** 가로로 넘치거나 화면 밖으로 나간 버튼·글 */
async function overflow(page: Page) {
  return page.evaluate(() => {
    const out: string[] = [];
    const vw = document.documentElement.clientWidth;
    for (const el of document.querySelectorAll<HTMLElement>(
      'button, a.ans, .bubble, .pill, .route-strip, .route-nodes, .menu-card, .okcard, .staff-line',
    )) {
      const r = el.getBoundingClientRect();
      if (r.width === 0) continue;
      const name = (el.textContent ?? '').trim().slice(0, 30) || el.className;
      if (el.scrollWidth > el.clientWidth + 1) out.push(`넘침: ${name}`);
      if (r.left < -1 || r.right > vw + 1) out.push(`화면 밖: ${name}`);
    }
    return out;
  });
}

test.describe('네 언어 C0~C2', () => {
  // 음성은 시작하지 않음(C1이 저절로 넘어가지 않게). 위치 = 대전역
  test.use({ fake: { tts: 'silent' } });
  for (const { code, label } of LANGS) {
    test(`${code}: C0 → C1 → C2 묻기 → 코스`, async ({ page }, info) => {
      const shot = async (name: string) => {
        expect(await overflow(page), name).toEqual([]);
        await page.screenshot({ path: info.outputPath(`${code}-${name}.png`), fullPage: true });
      };
      await page.goto('./#/');
      await expect(page.getByRole('button', { name: label })).toBeVisible();
      await shot('C0');
      await page.getByRole('button', { name: label }).click();
      await expect(page).toHaveURL(/#\/hello$/);
      await expect(page.locator('html')).toHaveAttribute('lang', code === 'zh' ? 'zh-Hans' : code);
      await page.waitForTimeout(1300); // 등장·점프가 끝난 모습
      await shot('C1');
      await page.locator('button.next-corner, .ctrl button').last().click();
      await expect(page).toHaveURL(/#\/near$/);
      await expect(page.locator('.answers .ans.primary')).toBeVisible();
      await page.waitForTimeout(600);
      await shot('C2-ask');
      await page.locator('.answers .ans.primary').click();
      await expect(page.locator('.course-card')).toHaveCount(2);
      await expect(page.locator('.course-start')).toHaveCount(2);
      await shot('C2-courses');
      await page.locator('.course-card').first().click();
      await expect(page).toHaveURL(/#\/course\/[^/]+\/intro$/);
    });
  }
});

test.describe('핀냥 행동 재시작 (CH1.2 R1에서 넘겨받음)', () => {
  test.use({ fake: { tts: 'silent', geo: { lat: 37.5665, lng: 126.978, accuracy: 30 } } });
  test('끄덕임을 두 번 → 두 번째는 처음부터', async ({ page }) => {
    await page.goto('./#/');
    await page.getByRole('button', { name: 'English' }).click();
    await page.goto('./#/near');
    await expect(page.locator('.answers .ans.primary')).toBeVisible();
    const nodTime = () =>
      page.evaluate(() => {
        const el = document.querySelector('.pinyang .whole');
        const a = el?.getAnimations().find((x) => (x as CSSAnimation).animationName === 'py-nod');
        return a ? Number(a.currentTime) : null;
      });
    await page.locator('.answers .ans.primary').click(); // 위치 → 끄덕임
    await expect(page.locator('.link-btn')).toBeVisible(); // 멂 → [Pretend]
    await page.waitForTimeout(300);
    const first = await nodTime();
    expect(first).not.toBeNull();
    expect(first!).toBeGreaterThan(200);
    await page.locator('.link-btn').click(); // 같은 행동 다시
    const second = await nodTime();
    expect(second).not.toBeNull();
    expect(second!).toBeLessThan(first!);
    expect(second!).toBeLessThan(150);
  });
});

test('?demo=1 → 묻지 않고 대전역 기준 + Demo location', async ({ page }) => {
  await page.goto('./#/');
  await page.getByRole('button', { name: 'English' }).click();
  await page.goto('./#/near?demo=1');
  await expect(page.getByText('Demo location')).toBeVisible();
  await expect(page.getByText('There are 2 courses near you.')).toBeVisible();
  await expect(page.locator('.course-card')).toHaveCount(2);
});

test.describe('C3 코스 설명', () => {
  test.use({ fake: { tts: 'silent' } });
  for (const { code, label } of LANGS) {
    test(`${code}: 노선 그림·전체 제어, 넘침 없음`, async ({ page }, info) => {
      await page.goto('./#/');
      await page.getByRole('button', { name: label }).click();
      await page.goto('./#/course/downtown-halfday/intro');
      await expect(page.locator('.route-node')).toHaveCount(5);
      await expect(page.locator('.dots i').first()).toBeVisible();
      expect(await overflow(page)).toEqual([]);
      await page.screenshot({ path: info.outputPath(`${code}-C3.png`), fullPage: true });
    });
  }
});

test.describe('C4 지도 · C5 확인', () => {
  test.use({ fake: { tts: 'silent' } });
  for (const { code, label } of LANGS) {
    test(`${code}: 약도(오프라인 전환)·정류장 버튼 2×2, 넘침 없음 → C5`, async ({
      page,
      context,
    }, info) => {
      await page.goto('./#/');
      await page.getByRole('button', { name: label }).click();
      await page.goto('./#/course/downtown-halfday/map');
      await expect(page.locator('.stop-btn')).toHaveCount(4);
      await context.setOffline(true);
      await expect(page.getByTestId('map-sketch')).toBeVisible();
      await expect(page.locator('.cmap-note--offline')).toBeVisible();
      // 약도 핀 터치 영역: 지름 44px 이상(PRD C4)
      const hit = await page
        .locator('[data-testid^="map-pin-"] circle[fill="transparent"]')
        .evaluateAll((els) => els.map((e) => e.getBoundingClientRect().width));
      expect(hit).toHaveLength(4);
      for (const w of hit) expect(w).toBeGreaterThanOrEqual(44);
      expect(await overflow(page)).toEqual([]);
      await page.screenshot({ path: info.outputPath(`${code}-C4.png`), fullPage: true });
      await page.getByTestId('map-pin-eun').click();
      await expect(page).toHaveURL(/#\/go\/eun$/);
      await expect(page.locator('a.link-ans')).toHaveAttribute(
        'href',
        /map\.naver\.com\/p\/directions\/-\//,
      );
      expect(await overflow(page)).toEqual([]);
      await page.screenshot({ path: info.outputPath(`${code}-C5.png`), fullPage: true });
      await context.setOffline(false);
    });
  }
});

test.describe('C6 도착 확인 (실제 브라우저 권한·위치)', () => {
  test.use({ fake: { tts: 'silent', permission: 'granted' } });
  test('C5 링크 → [I\'m back] → 가까우면 "You made it" → C7', async ({ page, context }, info) => {
    await page.goto('./#/');
    await page.getByRole('button', { name: 'English' }).click();
    await page.goto('./#/go/ssd');
    await setFake(page, { geo: { lat: 36.3277, lng: 127.4273, accuracy: 15 } });
    const popup = context.waitForEvent('page');
    await page.getByRole('link', { name: /Open Naver Map/ }).click();
    await (await popup).close();
    await page.getByRole('button', { name: "I'm back" }).click();
    await expect(page).toHaveURL(/#\/arrive\/ssd$/);
    await expect(page.getByText(/You made it to/)).toBeVisible();
    expect(await overflow(page)).toEqual([]);
    await page.screenshot({ path: info.outputPath('C6-here.png'), fullPage: true });
    await expect(page).toHaveURL(/#\/order\/ssd$/, { timeout: 4000 });
  });

  test('멀면 질문 + 세 버튼', async ({ page, context }, info) => {
    await page.goto('./#/');
    await page.getByRole('button', { name: 'English' }).click();
    await page.goto('./#/go/sy');
    const popup = context.waitForEvent('page');
    await page.getByRole('link', { name: /Open Naver Map/ }).click();
    await (await popup).close();
    await page.getByRole('button', { name: "I'm back" }).click();
    await expect(page.getByText(/Did you arrive at/)).toBeVisible();
    await expect(page.getByRole('button', { name: /I'm here/ })).toBeVisible();
    expect(await overflow(page)).toEqual([]);
    await page.screenshot({ path: info.outputPath('C6-ask.png'), fullPage: true });
  });
});

test.describe('C7 주문 · 직원 화면', () => {
  test.use({ fake: { tts: 'silent' } });
  for (const { code, label } of LANGS) {
    test(`${code}: 메뉴 → 주문 카드 → 직원 화면(56px·닫기 화면 안·초점 복귀)`, async ({
      page,
    }, info) => {
      await page.goto('./#/');
      await page.getByRole('button', { name: label }).click();
      await page.goto('./#/order/ssd');
      await expect(page.locator('.menu-card').first()).toBeVisible();
      await page.locator('.menu-card').first().locator('.qty button').last().click();
      await page.locator('.menu-card').nth(1).locator('.qty button').last().click();
      const make = page.locator('.order-bar .ans.primary');
      await expect(make).toBeInViewport();
      expect(await overflow(page)).toEqual([]);
      await page.screenshot({ path: info.outputPath(`${code}-C7.png`), fullPage: true });
      await make.click();
      await expect(page.getByTestId('order-ko')).toBeVisible();
      expect(await overflow(page)).toEqual([]);
      await page.screenshot({ path: info.outputPath(`${code}-C7-card.png`), fullPage: true });
      const show = page.locator('.answers .ans.primary');
      await show.focus();
      await page.keyboard.press('Enter');
      await expect(page).toHaveURL(/#\/staff\/ssd$/);
      // 메뉴 줄은 직원이 떨어져서도 읽게 크게(PRD C7c 28px 이상)
      const size = await page
        .locator('.staff-line')
        .first()
        .evaluate((el) => parseFloat(getComputedStyle(el).fontSize));
      expect(size).toBeGreaterThanOrEqual(28);
      await expect(page.locator('.staff-ok')).toBeFocused();
      const close = page.locator('.staff-close');
      await expect(close).toBeInViewport({ ratio: 1 });
      expect(await overflow(page)).toEqual([]);
      await page.screenshot({ path: info.outputPath(`${code}-staff.png`) });
      await close.focus();
      await page.keyboard.press('Enter');
      await expect(page).toHaveURL(/#\/order\/ssd$/);
      await expect(page.locator('.answers .ans.primary')).toBeFocused();
    });
  }

  // 직원 대화 (PRD C7c): 언어마다 다른 흐름 하나씩 → 응답 단계 → 손님 선택
  for (const { code, label } of LANGS) {
    test(`${code}: 직원 대화 → 응답 단계 → 손님 선택`, async ({ page }, info) => {
      await page.goto('./#/');
      await page.getByRole('button', { name: label }).click();
      await page.goto('./#/order/ssd');
      await page.locator('.menu-card').first().locator('.qty button').last().click();
      await page.locator('.menu-card').nth(1).locator('.qty button').last().click();
      await page.locator('.order-bar .ans.primary').click();
      await page.locator('.answers .ans.primary').click();
      await expect(page).toHaveURL(/#\/staff\/ssd$/);
      const bar = page.locator('.staff-bar');
      await expect(page.locator('.staff-ok')).toBeFocused();
      for (const b of await bar.locator('button').all())
        await expect(b).toBeInViewport({ ratio: 1 });
      expect(await overflow(page)).toEqual([]);
      await page.screenshot({ path: info.outputPath(`${code}-staff-main.png`) });
      // 키보드만으로 응답
      let line: 'replyOk' | 'replySold' | 'replyWait' | 'replyPay';
      if (code === 'ko') {
        await page.keyboard.press('Enter'); // [이 주문 가능해요]
        line = 'replyOk';
      } else if (code === 'en') {
        await bar.getByRole('button', { name: STAFF_KO.sold }).click();
        await expect(page.locator('.staff-sub-title')).toBeFocused();
        await bar.locator('.staff-item').first().click();
        await bar.getByRole('button', { name: STAFF_KO.tellSold }).click();
        line = 'replySold';
      } else if (code === 'ja') {
        await bar.getByRole('button', { name: STAFF_KO.wait }).click();
        await bar.getByRole('button', { name: STAFF_KO.waitMin.replace('{min}', '10') }).click();
        line = 'replyWait';
      } else {
        await bar.getByRole('button', { name: STAFF_KO.pay }).click();
        await page.getByLabel(STAFF_KO.payAmount).fill('12000');
        await bar.getByRole('button', { name: STAFF_KO.paySend }).click();
        line = 'replyPay';
      }
      await expect(page).toHaveURL(/#\/order\/ssd$/);
      await expect(page.getByTestId('reply-text')).toBeVisible();
      await expect(page.locator('.talk-band')).toContainText(STAFF_KO.handback);
      await expect(page.getByTestId('reply-order')).toBeVisible();
      await expect(page.locator('.bubble')).toContainText(T[code].lines[line][0]);
      await page.waitForTimeout(700);
      expect(await overflow(page)).toEqual([]);
      await page.screenshot({ path: info.outputPath(`${code}-C7-reply.png`), fullPage: true });
      // 뒤로 가기 = 주문 카드 (직원 화면 기록은 응답 단계로 바뀜), 앞으로 = 응답 단계
      await page.goBack();
      await expect(page.getByTestId('order-ko')).toBeVisible();
      await page.goForward();
      await expect(page.getByTestId('reply-text')).toBeVisible();
      // 주 버튼(키보드) → 응답별 다음 단계
      await page.locator('.answers .ans.primary').focus();
      await page.keyboard.press('Enter');
      if (code === 'ko' || code === 'zh')
        await expect(page.locator('.bubble')).toContainText(T[code].lines.wentWell[0]);
      else if (code === 'ja') await expect(page.getByTestId('order-ko')).toBeVisible();
      else {
        // 품절 메뉴를 빼면 바뀐 점 + [Show the staff again] → 직원 화면에 바뀐 점
        await expect(page.getByTestId('order-changes')).toBeVisible();
        expect(await overflow(page)).toEqual([]);
        await page.screenshot({ path: info.outputPath(`${code}-C7-updated.png`), fullPage: true });
        await page.locator('.answers .ans.primary').click();
        await expect(page).toHaveURL(/#\/staff\/ssd$/);
        await expect(page.getByTestId('staff-changes')).toBeVisible();
        await expect(page.locator('.staff-lines del').first()).toBeVisible();
        expect(await overflow(page)).toEqual([]);
        await page.screenshot({ path: info.outputPath(`${code}-staff-changed.png`) });
      }
    });
  }

  test('새로고침해도 응답 단계·대화 기록이 그대로(같은 탭)', async ({ page }) => {
    await page.goto('./#/');
    await page.getByRole('button', { name: 'English' }).click();
    await page.goto('./#/order/ssd');
    await page.locator('.menu-card').first().locator('.qty button').last().click();
    await page.locator('.order-bar .ans.primary').click();
    await page.locator('.answers .ans.primary').click();
    await page.getByRole('button', { name: STAFF_KO.wait }).click();
    await page.getByRole('button', { name: STAFF_KO.waitUnknown }).click();
    await expect(page.getByTestId('reply-text')).toHaveText(T.en.ui.staffWait);
    await page.reload();
    await expect(page.getByTestId('reply-text')).toHaveText(T.en.ui.staffWait);
    await expect(page.locator('.talk-band')).toBeVisible();
    await page.getByRole('button', { name: T.en.ui.okWait }).click();
    await expect(page.getByTestId('order-ko')).toBeVisible();
    await page.reload();
    await expect(page.locator('.talk-hist')).toBeVisible();
  });

  test('키보드만: 수량 질문 → 답 → 다시 보여 주기 → 포장 질문 → 응답 고치기', async ({ page }) => {
    await page.goto('./#/');
    await page.getByRole('button', { name: 'English' }).click();
    await page.goto('./#/order/ssd');
    await page.locator('.menu-card').first().locator('.qty button').last().click();
    await page.locator('.order-bar .ans.primary').click();
    await page.locator('.answers .ans.primary').focus();
    await page.keyboard.press('Enter');
    await expect(page.locator('.staff-ok')).toBeFocused();
    const press = async (name: string) => {
      // 단계가 바뀌면 앱이 초점을 말풍선·제목으로 옮김 — 그 뒤에 누름(사람 속도, journeys의 keyTo와 같음)
      await page.waitForTimeout(250);
      const b = page.getByRole('button', { name, exact: true });
      await b.focus();
      await expect(b).toBeFocused();
      await page.keyboard.press('Enter');
    };
    await press(STAFF_KO.more);
    await expect(page.locator('.staff-sub-title')).toBeFocused();
    await press(STAFF_KO.askQty); // 메뉴가 하나라 바로 질문
    await expect(page.getByTestId('reply-text')).toBeVisible();
    await press(T.en.ui.yesRight);
    await expect(page.getByTestId('order-answer')).toBeVisible();
    await press(T.en.ui.showStaffAgain);
    await expect(page.getByTestId('staff-answer')).toBeVisible();
    await press(STAFF_KO.more);
    await press(STAFF_KO.askTakeout);
    await expect(page.getByTestId('reply-text')).toHaveText(T.en.ui.staffAskTakeout);
    await press(STAFF_KO.undo);
    await expect(page).toHaveURL(/#\/staff\/ssd$/);
    await expect(page.locator('.staff-ok')).toBeFocused();
  });

  test('직원 화면: 메뉴가 많아도 아래 버튼·닫기는 화면 안', async ({ page }) => {
    await page.goto('./#/');
    await page.getByRole('button', { name: 'English' }).click();
    await page.goto('./#/order/ssd');
    const cards = page.locator('.menu-card');
    const n = await cards.count();
    for (let i = 0; i < n; i++) await cards.nth(i).locator('.qty button').last().click();
    await page.locator('.order-bar .ans.primary').click();
    await page.locator('.answers .ans.primary').click();
    await expect(page).toHaveURL(/#\/staff\/ssd$/);
    await expect(page.locator('.staff-close')).toBeInViewport({ ratio: 1 });
    for (const b of await page.locator('.staff-replies button').all())
      await expect(b).toBeInViewport({ ratio: 1 });
    const doc = await page.evaluate(() => document.documentElement.scrollHeight - innerHeight);
    expect(doc).toBeLessThanOrEqual(1);
  });
});
