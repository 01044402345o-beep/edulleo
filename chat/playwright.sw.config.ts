import { defineConfig } from '@playwright/test';

// E2E ⑭ 기존 앱 서비스 워커 (chat/prd.md 7.3·12장, task CH4.1)
// - 배포와 같은 모양으로 합친 사이트(scripts/build-sw-site.mjs)를 작은 서버(scripts/sw-site-server.mjs)로.
// - 서버가 old/new 벌을 바꾸는 상태를 가지므로 한 번에 하나씩(workers 1).
export default defineConfig({
  testDir: './e2e-sw',
  fullyParallel: false,
  workers: 1,
  retries: 0,
  timeout: 60_000,
  expect: { timeout: 10_000 },
  reporter: [['list']],
  use: {
    baseURL: 'http://localhost:4175/edulleo/',
    channel: 'msedge',
    viewport: { width: 390, height: 844 },
    locale: 'en-US',
    serviceWorkers: 'allow',
  },
  webServer: {
    command: 'node scripts/build-sw-site.mjs && node scripts/sw-site-server.mjs',
    url: 'http://localhost:4175/edulleo/',
    reuseExistingServer: false,
    timeout: 300_000,
  },
});
