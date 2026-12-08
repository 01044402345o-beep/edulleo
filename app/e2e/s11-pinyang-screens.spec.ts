// T6.22 핀냥 1순위 화면: 연습·결과·직원·응답·빈 화면·지도 귀.
// 360·390 폭 × 3개 언어: 핀냥이 글·버튼과 겹치지 않고 화면 안, 가로 넘침 없음, 정지 그림(깜빡임 없음).
// SHOTS=1이면 화면을 test-results/에 저장.
import type { Locator, Page } from '@playwright/test';
import {
  KO,
  LANGS,
  SSD_ORDER,
  buildSsdOrder,
  chooseLanguage,
  expect,
  tab,
  test,
  tr,
} from './support';

test.use({ speech: { stt: 'success', transcript: SSD_ORDER.ko } });

type Box = { x: number; y: number; width: number; height: number };
const overlap = (a: Box, b: Box) =>
  a.x < b.x + b.width - 0.5 &&
  b.x < a.x + a.width - 0.5 &&
  a.y < b.y + b.height - 0.5 &&
  b.y < a.y + a.height - 0.5;

async function box(l: Locator): Promise<Box> {
  const b = await l.boundingBox();
  expect(b, 'boundingBox').not.toBeNull();
  return b!;
}

/**
 * 핀냥이 화면 폭 안, 주어진 요소들과 겹치지 않음, 가로 넘침 없음, 애니메이션 없음.
 * required = 반드시 보여야 하는 비교 대상(없거나 숨으면 실패, R1 M-03), optional = 있을 때만 비교.
 */
async function expectCalm(
  page: Page,
  face: Locator,
  required: Locator[],
  optional: Locator[] = [],
) {
  await expect(face).toBeVisible();
  const f = await box(face);
  const vw = page.viewportSize()!.width;
  expect(f.x).toBeGreaterThanOrEqual(0);
  expect(f.x + f.width).toBeLessThanOrEqual(vw);
  const check = async (el: Locator) =>
    expect(overlap(f, await box(el)), `겹침: ${await el.getAttribute('class')}`).toBe(false);
  for (const o of required) {
    const all = await o.all();
    expect(all.length, `필수 비교 대상 없음: ${o}`).toBeGreaterThan(0);
    for (const el of all) {
      await expect(el).toBeVisible();
      await check(el);
    }
  }
  for (const o of optional)
    for (const el of await o.all()) if (await el.isVisible()) await check(el);
  const anim = await face.evaluate((svg) =>
    [svg, ...svg.querySelectorAll('*')]
      .map((e) => getComputedStyle(e).animationName)
      .filter((n) => n !== 'none'),
  );
  expect(anim).toEqual([]);
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(
    true,
  );
}

/** 버튼이 화면 안으로 스크롤되고, 가운데 지점을 다른 요소가 가리지 않음 */
async function expectReachable(btn: Locator) {
  await btn.scrollIntoViewIfNeeded();
  await expect(btn).toBeInViewport();
  const hit = await btn.evaluate((el) => {
    const r = el.getBoundingClientRect();
    const top = document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2);
    return !!top && (top === el || el.contains(top));
  });
  expect(hit).toBe(true);
}

/** 직원 큰 문장의 계산된 글자 크기: 핀냥이 있을 때와 숨겼을 때 같아야 함 (계획 R1 M-02) */
async function sentencePxWithAndWithoutPinyang(page: Page): Promise<[string, string]> {
  const px = () => page.getByTestId('staff-sentence').evaluate((e) => getComputedStyle(e).fontSize);
  const withFace = await px();
  const tag = await page.addStyleTag({ content: '.staff__pinyang{display:none!important}' });
  await page.evaluate(() => window.dispatchEvent(new Event('resize')));
  await page.waitForTimeout(100);
  const without = await px();
  await tag.evaluate((n) => (n as Element).remove());
  await page.evaluate(() => window.dispatchEvent(new Event('resize')));
  await page.waitForTimeout(100);
  return [withFace, without];
}

/** 응답별 하단 버튼 순서 (Reply actionOrder, 주문 장소 성심당은 주문 수정 가능) */
const REPLY_ACTIONS = {
  yes: ['done', 'again'],
  sold: ['edit', 'again', 'done'],
  wait: ['again', 'done'],
  pay: ['done', 'again'],
} as const;
const ACTION_LABEL = {
  edit: 'reply.edit',
  again: 'reply.backToStaff',
  done: 'common.done',
} as const;
const ACTION_DEST = { edit: 'screen-place', again: 'screen-staff', done: 'screen-course' } as const;

async function shot(page: Page, name: string) {
  if (process.env.SHOTS) await page.screenshot({ path: test.info().outputPath(`${name}.png`) });
}

for (const lang of LANGS) {
  test(`S11 연습·결과·직원·응답 핀냥 [${lang}]`, async ({ page }) => {
    await chooseLanguage(page, lang);
    await buildSsdOrder(page, lang);

    await page.getByRole('button', { name: tr(lang, 'order.practice') }).click();
    const pf = page.getByTestId('practice-pinyang');
    await expect(pf.locator('svg')).toHaveAttribute('data-eyes', 'open');
    await expectCalm(page, pf, [
      page.getByTestId('practice-mic'),
      page.getByTestId('practice-status'),
      page.locator('.pr-notice'),
      page.locator('.pr-wave'),
    ]);
    await expect(pf).toBeInViewport();
    // 마이크 바깥 고리(10px)와도 떨어짐
    const mic = await box(page.getByTestId('practice-mic'));
    expect((await box(pf)).x + (await box(pf)).width).toBeLessThanOrEqual(mic.x - 10);
    await shot(page, `practice-${lang}`);

    await page.getByRole('button', { name: tr(lang, 'practice.micStart') }).click();
    await expect(page.getByTestId('screen-result')).toBeVisible();
    const rf = page.getByTestId('result-pinyang');
    await expect(rf.locator('svg')).toHaveAttribute('data-eyes', 'happy');
    await expectCalm(page, rf, [
      page.locator('.rs-ring > svg'),
      page.getByTestId('result-score'),
      page.getByRole('heading', { level: 1 }),
      page.locator('.rs-sub'),
      page.locator('.rs-note'),
    ]);
    await shot(page, `result-${lang}`);

    await page.getByRole('button', { name: tr(lang, 'result.instead') }).click();
    await expect(page.getByTestId('screen-staff')).toBeVisible();
    const sf = page.getByTestId('staff-pinyang');
    await expectCalm(page, sf, [page.getByTestId('staff-sentence'), page.locator('.staff__dot')]);
    // 안내 줄 안, 큰 문장보다 위
    const note = await box(page.getByTestId('staff-note'));
    const sfb = await box(sf);
    expect(sfb.y).toBeGreaterThanOrEqual(note.y - 0.5);
    expect(sfb.y + sfb.height).toBeLessThanOrEqual(note.y + note.height + 0.5);
    expect(sfb.y + sfb.height).toBeLessThanOrEqual(
      (await box(page.getByTestId('staff-sentence'))).y,
    );
    // 안내 글자와 겹치지 않음 (글자 범위의 실제 상자)
    const textRight = await page.getByTestId('staff-note').evaluate((p) => {
      const r = document.createRange();
      const t = [...p.childNodes].find(
        (n) => n.nodeType === Node.TEXT_NODE && n.textContent?.trim(),
      )!;
      r.selectNodeContents(t);
      return Math.max(...[...r.getClientRects()].map((c) => c.right));
    });
    expect(sfb.x).toBeGreaterThanOrEqual(textRight);
    await shot(page, `staff-${lang}`);

    // 글자 크기 A−(가장 작게)~A+(가장 크게) 모든 단계: 큰 문장 글자 크기가 핀냥 유무와 같고, 핀냥은 안내 줄에 그대로
    const smaller = page.locator('.staff__band button').nth(1);
    const bigger = page.locator('.staff__band button').last();
    while (await smaller.isEnabled()) await smaller.click();
    const seen: string[] = [];
    for (let i = 0; i < 6; i++) {
      const [withFace, without] = await sentencePxWithAndWithoutPinyang(page);
      expect(withFace).toBe(without);
      seen.push(withFace);
      await expectCalm(page, sf, [page.getByTestId('staff-sentence')]);
      if (!(await bigger.isEnabled())) break;
      await bigger.click();
    }
    expect(new Set(seen).size, '글자 크기 단계가 실제로 바뀜').toBeGreaterThan(1);

    for (const reply of ['yes', 'sold', 'wait', 'pay'] as const) {
      await page.locator(`[data-reply="${reply}"]`).click();
      await expect(page.getByTestId('screen-reply')).toBeVisible();
      await expect(page.getByTestId('reply-ko')).toContainText(KO.replies[reply]);
      const yf = page.getByTestId('reply-pinyang');
      await expectCalm(page, yf, [
        page.locator('.reply__ic'),
        page.getByTestId('reply-ko'),
        page.getByTestId('reply-title'),
        page.getByTestId('reply-next'),
        page.getByTestId('reply-actions'),
      ]);
      await shot(page, `reply-${reply}-${lang}`);
      // 하단 행동 버튼: 응답별 이름·순서 그대로, 모두 활성·스크롤로 닿고 가려지지 않으며, 누르면 맞는 화면으로 (R2 M-1)
      const actions = page.getByTestId('reply-actions').getByRole('button');
      const want = REPLY_ACTIONS[reply];
      await expect(actions).toHaveText(want.map((k) => tr(lang, ACTION_LABEL[k])));
      for (const [i, k] of want.entries()) {
        const b = actions.nth(i);
        await expect(b).toBeEnabled();
        await expectReachable(b);
        await b.click();
        await expect(page.getByTestId(ACTION_DEST[k])).toBeVisible();
        if (k === 'edit') await expect(page).toHaveURL(/\/place\/ssd$/);
        await page.goBack();
        await expect(page.getByTestId('screen-reply')).toBeVisible();
        await expect(page.getByTestId('reply-ko')).toContainText(KO.replies[reply]);
      }
      await page.goBack();
      await expect(page.getByTestId('screen-staff')).toBeVisible();
    }
  });

  test(`S11 빈 저장·빈 주문 핀냥 [${lang}]`, async ({ page }) => {
    await chooseLanguage(page, lang);
    await tab(page, lang, 'saved');
    const sv = page.getByTestId('saved-pinyang');
    await expectCalm(page, sv, [
      page.locator('.sav-empty__title'),
      page.locator('.sav-empty__how'),
    ]);
    const card = await box(page.getByTestId('saved-empty'));
    const svb = await box(sv);
    expect(svb.y).toBeGreaterThanOrEqual(card.y);
    await shot(page, `saved-empty-${lang}`);

    await page.goto('./#/order');
    const of = page.getByTestId('order-pinyang');
    await expectCalm(page, of, [page.getByTestId('order-empty').locator('b, span')]);
    await expect(page.getByRole('button', { name: tr(lang, 'order.showStaff') })).toBeDisabled();
    await shot(page, `order-empty-${lang}`);
  });
}

test('S11 빈 직원 화면 핀냥', async ({ page }) => {
  await chooseLanguage(page, 'en');
  await page.goto('./#/staff');
  const face = page.getByTestId('staff-pinyang');
  await expect(face).toHaveAttribute('data-eyes', 'sleepy');
  await expectCalm(page, face, [
    page.locator('.staff__empty-title'),
    page.locator('.staff__empty-hint'),
  ]);
  await expectReachable(page.locator('.staff__empty').getByRole('button'));
});

/** 1×1 투명 PNG (타일 응답 고정용) */
const PNG_1PX = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNkYAAAAAYAAjCB0C8AAAAASUVORK5CYII=',
  'base64',
);

const COURSES = [
  { path: './#/course', first: 'ssd' },
  { path: './#/course?c=jungang-market', first: 'sy' },
] as const;

for (const mode of ['tiles', 'sketch'] as const) {
  for (const c of COURSES) {
    test(`S11 지도 핀 귀 [${mode} · ${c.first}]: 귀 근처 누름·키보드 선택 그대로, 초점이면 귀 숨김`, async ({
      page,
    }) => {
      // 타일은 고정 응답(네트워크와 무관), 약도는 타일 실패로 확정
      await page.route('**/*.tile.openstreetmap.org/**', (r) =>
        mode === 'tiles'
          ? r.fulfill({ status: 200, contentType: 'image/png', body: PNG_1PX })
          : r.abort(),
      );
      await page.route('**/tile.openstreetmap.org/**', (r) =>
        mode === 'tiles'
          ? r.fulfill({ status: 200, contentType: 'image/png', body: PNG_1PX })
          : r.abort(),
      );
      await chooseLanguage(page, 'en');
      await page.goto(c.path);
      await expect(page.getByTestId('screen-course')).toBeVisible();
      await expect(page.getByTestId(mode === 'tiles' ? 'map-tiles' : 'map-sketch')).toBeVisible();
      const pin = page.getByTestId(`map-pin-${c.first}`);
      await expect(pin).toBeVisible();

      // 귀가 실제로 그려졌고 포인터를 받지 않음
      const earsVisible = () =>
        mode === 'tiles'
          ? pin.locator('.cmap-pin__dot').evaluate((d) =>
              ['::before', '::after'].map((p) => {
                const st = getComputedStyle(d, p);
                return (
                  st.display !== 'none' &&
                  st.clipPath.includes('polygon') &&
                  st.pointerEvents === 'none'
                );
              }),
            )
          : pin
              .locator('.cmap-sketch__ears')
              .evaluate((e) => [
                getComputedStyle(e).display !== 'none' &&
                  e.getAttribute('pointer-events') === 'none',
              ]);
      expect((await earsVisible()).every(Boolean)).toBe(true);
      if (mode === 'sketch') {
        // 귀 경계(화면 상자)가 핀 누름 원 안
        const hitR = await pin
          .locator('circle')
          .first()
          .evaluate((c) => c.getBoundingClientRect().width / 2);
        const pb = await box(pin.locator('circle').first());
        const eb = await box(pin.locator('.cmap-sketch__ears'));
        const cx = pb.x + pb.width / 2;
        const cy = pb.y + pb.height / 2;
        for (const [x, y] of [
          [eb.x, eb.y],
          [eb.x + eb.width, eb.y],
        ])
          expect(Math.hypot(x - cx, y - cy)).toBeLessThanOrEqual(hitR + 0.5);
      }
      await shot(page, `map-${mode}-${c.first}`);

      /** 지도 맞춤(확대·이동 애니메이션)이 끝나 핀 위치가 멈출 때까지 — 움직이는 중에는 Leaflet이 누름을 받지 않음 */
      const settle = async () => {
        let prev = '';
        await expect
          .poll(async () => {
            const b = JSON.stringify(await pin.boundingBox());
            const same = b === prev;
            prev = b;
            return same;
          })
          .toBe(true);
      };
      await settle();

      // 키보드 초점 → 귀 숨김(초점 표시와 겹치지 않음) → Enter로 같은 장소
      await pin.focus();
      await page.keyboard.press('Tab');
      await page.keyboard.press('Shift+Tab');
      await expect(pin).toBeFocused();
      expect((await earsVisible()).some(Boolean)).toBe(false);
      // 눈에 보이는 초점 표시 그대로 (R2 M-2): 타일 = 짙은 파랑 3px 외곽선(offset −4px), 약도 = 짙은 파랑 5px 테두리
      const blueDeep = await page.evaluate(() => {
        const t = document.createElement('i');
        t.style.color = 'var(--blue-deep)';
        document.body.append(t);
        const c = getComputedStyle(t).color;
        t.remove();
        return c;
      });
      if (mode === 'tiles') {
        const o = await pin.evaluate((e) => {
          const st = getComputedStyle(e);
          return [st.outlineStyle, st.outlineWidth, st.outlineOffset, st.outlineColor];
        });
        expect(o).toEqual(['solid', '3px', '-4px', blueDeep]);
      } else {
        const d = await pin.locator('.cmap-sketch__dot').evaluate((e) => {
          const st = getComputedStyle(e);
          return [st.stroke, st.strokeWidth];
        });
        expect(d).toEqual([blueDeep, '5px']);
      }
      // Enter로 그 장소 (타일 핀은 T6.23에서 고침), 돌아와 Space도 같게
      await page.keyboard.press('Enter');
      await expect(page).toHaveURL(new RegExp(`/place/${c.first}$`));
      await page.goBack();
      await expect(pin).toBeVisible();
      await settle();
      await pin.focus();
      await page.keyboard.press(' ');
      await expect(page).toHaveURL(new RegExp(`/place/${c.first}$`));
      await page.goBack();
      await expect(pin).toBeVisible();
      // 초점을 빼면 귀가 다시 보임
      await page.mouse.click(5, 5);
      await expect.poll(async () => (await earsVisible()).every(Boolean)).toBe(true);

      // 귀 끝 바로 안쪽 지점을 눌러도 같은 핀 (누름 영역 그대로)
      await settle();
      const pb = await box(pin);
      const px = pb.x + pb.width / 2 - 10;
      const py = pb.y + pb.height / 2 - 14;
      const hitId = await page.evaluate(
        ([x, y]) =>
          document.elementFromPoint(x, y)?.closest('[data-testid]')?.getAttribute('data-testid') ??
          '',
        [px, py],
      );
      expect(hitId).toBe(`map-pin-${c.first}`);
      await page.mouse.click(px, py);
      await expect(page).toHaveURL(new RegExp(`/place/${c.first}$`));
    });
  }
}
