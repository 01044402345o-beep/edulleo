import { defineConfig } from '@playwright/test';

// 대화형 앱 E2E 기반 (chat/task.md CH0.5, PRD 12장)
// - 대상: `npm run build`(base /edulleo/chat-v2/) 후 `vite preview` (포트 4176 — 기존 앱 4173과 겹치지 않게)
// - 브라우저: 설치된 Microsoft Edge(channel msedge). Playwright 브라우저는 내려받지 않습니다.
// - 뷰포트: 390×844, 360×640 (PRD 12장 ⑩)
// - 위치·음성(TTS)·음성 인식·권한은 e2e/fixtures.ts의 가짜로 주입합니다.
const mobile = (width: number, height: number) => ({
  channel: 'msedge',
  viewport: { width, height },
  deviceScaleFactor: 3,
  isMobile: true,
  hasTouch: true,
  locale: 'en-US',
  timezoneId: 'Asia/Seoul',
});

export default defineConfig({
  testDir: './e2e',
  fullyParallel: true,
  workers: 4,
  retries: 0,
  timeout: 60_000,
  expect: { timeout: 7_000 },
  reporter: [['list']],
  use: {
    baseURL: 'http://localhost:4176/edulleo/chat-v2/',
    trace: 'retain-on-failure',
    screenshot: 'only-on-failure',
  },
  webServer: {
    command: 'npm run build && npm run preview -- --port 4176 --strictPort',
    url: 'http://localhost:4176/edulleo/chat-v2/',
    reuseExistingServer: true,
    timeout: 180_000,
  },
  projects: [
    { name: 'm390', use: mobile(390, 844) },
    { name: 'm360', use: mobile(360, 640) },
  ],
});
