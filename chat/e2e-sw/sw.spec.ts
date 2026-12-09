/**
 * E2E ⑭ 기존 앱 서비스 워커 (chat/prd.md 7.3·12장, task CH4.1).
 * 배포와 같은 모양의 사이트(기존 앱 /edulleo/ + 대화형 앱 /edulleo/chat/)에서
 * - 새 설치: 기존 앱 워커가 페이지를 맡은 뒤에도 /chat·/chat/·/chat/?demo=1·/chat/index.html은 대화형 앱.
 * - 업그레이드: 옛 워커(예외 없음)가 맡은 기기 → 그대로면 /chat/에 기존 앱이 보임(PRD 7.3 한계, 문서화된 동작)
 *   → 기존 앱의 업데이트 안내에서 [업데이트]를 누른 뒤에는 대화형 앱.
 */
import { expect, test, type Page } from '@playwright/test';

const CHAT_TITLE = 'Edulleo · Pinyang';
const APP_TITLE = 'Edulleo';

/** 기존 앱 워커가 이 페이지를 맡을 때까지 */
async function controlled(page: Page) {
  await page.waitForFunction(() => !!navigator.serviceWorker?.controller, null, {
    timeout: 30_000,
  });
}

async function use(page: Page, which: 'old' | 'new') {
  const r = await page.request.get(`/__use/${which}`);
  expect(await r.text()).toBe(which);
}

async function expectChat(page: Page, path: string) {
  await page.goto(path);
  await expect(page).toHaveTitle(CHAT_TITLE);
  await expect(page.getByRole('button', { name: '한국어' })).toBeVisible();
}

// 바깥 요청(웹 글꼴 CSS)은 빈 응답, 그 밖의 바깥 요청이 있으면 실패
let external: string[] = [];
test.beforeEach(async ({ context }) => {
  external = [];
  await context.route(
    (url) => url.hostname !== 'localhost' && url.protocol.startsWith('http'),
    (route) => {
      external.push(route.request().url());
      return route.abort('blockedbyclient');
    },
  );
  await context.route(/^https:\/\/(fonts\.googleapis\.com|cdn\.jsdelivr\.net)\//, (route) =>
    route.fulfill({ status: 200, contentType: 'text/css', body: '' }),
  );
});

test.afterEach(async ({ page }) => {
  await use(page, 'new');
  expect(external, '가짜 응답이 없는 바깥 요청').toEqual([]);
});

test('새 설치: 기존 앱 워커가 맡은 뒤에도 /chat 주소들은 대화형 앱', async ({ page }) => {
  await use(page, 'new');
  await page.goto('./');
  await expect(page).toHaveTitle(APP_TITLE);
  await controlled(page);
  for (const path of ['./chat', './chat/', './chat/?demo=1', './chat/index.html']) {
    await expectChat(page, path);
  }
  // 대화형 앱 문서는 워커 캐시가 아니라 네트워크에서(워커가 가로채지 않음)
  const fromSw = await page.evaluate(async () => {
    const e = performance.getEntriesByType('navigation')[0] as PerformanceNavigationTiming;
    return e.workerStart > 0 && e.transferSize === 0;
  });
  expect(fromSw).toBe(false);
  // 기존 앱은 그대로
  await page.goto('./');
  await expect(page).toHaveTitle(APP_TITLE);
});

test('업그레이드: 옛 워커 기기 → 업데이트 뒤 /chat/은 대화형 앱', async ({ page }) => {
  await use(page, 'old');
  await page.goto('./');
  await controlled(page);
  // 옛 워커는 /edulleo/ 아래 모든 페이지 이동을 기존 앱으로 답함 (PRD 7.3 한계)
  await page.goto('./chat/');
  await expect(page).toHaveTitle(APP_TITLE);

  // 새 버전 배포 → 기존 앱을 다시 열면 새 워커가 대기 → 기존 앱의 업데이트 안내에서 [업데이트]
  await use(page, 'new');
  await page.goto('./');
  await page.evaluate(async () => {
    // 브라우저가 페이지 이동 때 하는 업데이트 확인을 바로 하게
    await (await navigator.serviceWorker.getRegistration())!.update();
  });
  await expect(page.getByTestId('update-toast')).toBeVisible({ timeout: 30_000 });
  const swapped = page.evaluate(
    () =>
      new Promise((ok) =>
        navigator.serviceWorker.addEventListener('controllerchange', ok, { once: true }),
      ),
  );
  await page.getByTestId('update-apply').click();
  await swapped.catch(() => {}); // 업데이트 뒤 페이지가 새로 불러와지면 이 약속은 끊길 수 있음
  await page.waitForLoadState();
  await controlled(page);
  await expectChat(page, './chat/');
  await expectChat(page, './chat');
});
