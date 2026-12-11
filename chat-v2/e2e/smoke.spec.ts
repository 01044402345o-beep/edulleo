import { expect, test } from './fixtures';

test('빈 화면이 /edulleo/chat-v2/ 에서 열림 (C0 주소)', async ({ page }) => {
  await page.goto('./');
  await expect(page.getByRole('button', { name: '한국어' })).toBeVisible();
  expect(new URL(page.url()).pathname).toBe('/edulleo/chat-v2/');
  // HashRouter는 첫 주소에 해시를 붙이지 않음 — 없음 또는 '#/'
  expect(['', '#/']).toContain(new URL(page.url()).hash);
});
