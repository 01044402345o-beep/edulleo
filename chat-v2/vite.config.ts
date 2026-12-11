/// <reference types="vitest/config" />
import { writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { defineConfig, type Plugin } from 'vite';
import react from '@vitejs/plugin-react';

/**
 * 지하철 대화형 앱 chat-v2 (chat-v2/prd.md 4장, chat에서 복사).
 * - 배포 주소: https://01044402345o-beep.github.io/edulleo/chat-v2/ (기존 앱 /edulleo/ 아래)
 * - 공유 코드: `@shared` → ../app/src (읽기 전용, 가져올 파일은 src/shared/에서만 — CH0.2 시험)
 * - 공유 파일(app/src 안)이 가져오는 패키지(react·leaflet 등)는 dedupe로 chat/node_modules 한 벌만 씁니다.
 *   app/node_modules가 없거나 있어도 같은 결과여야 합니다(check:dupes).
 */
const BASE = '/edulleo/chat-v2/';
const CHAT_ROOT = fileURLToPath(new URL('.', import.meta.url));
const SHARED = fileURLToPath(new URL('../app/src', import.meta.url));

/** CHAT_MODULE_REPORT=<파일>이면 빌드에 들어간 모듈 id 목록을 그 파일에 적습니다 (중복 검사용) */
function moduleReport(): Plugin {
  return {
    name: 'chat-module-report',
    apply: 'build',
    generateBundle(_, bundle) {
      const out = process.env.CHAT_MODULE_REPORT;
      if (!out) return;
      const ids = new Set<string>();
      for (const item of Object.values(bundle)) {
        if (item.type === 'chunk') item.moduleIds.forEach((id) => ids.add(id));
      }
      writeFileSync(out, JSON.stringify([...ids], null, 1));
    },
  };
}

export default defineConfig({
  base: BASE,
  plugins: [react(), moduleReport()],
  // check:dupes 때만 공유 지도까지 묶는 검사용 진입점을 씁니다(scripts/dupes-probe.ts)
  build: process.env.CHAT_DUPES_PROBE
    ? {
        rollupOptions: {
          input: fileURLToPath(new URL('./scripts/dupes-probe.ts', import.meta.url)),
        },
      }
    : {},
  resolve: {
    alias: { '@shared': SHARED },
    dedupe: ['react', 'react-dom', 'react-router-dom', 'leaflet'],
  },
  // 의존성 미리 묶기는 앱 진입점만 훑습니다(mockup/*.html의 CDN import를 찾지 않게)
  optimizeDeps: { entries: ['index.html'] },
  server: {
    // 명시하면 기본 허용 목록을 대체하므로 chat 루트도 함께 둡니다
    fs: { allow: [CHAT_ROOT, SHARED] },
  },
  test: {
    environment: 'jsdom',
    globals: true,
    setupFiles: ['./src/test/setup.ts'],
    include: ['src/**/*.test.{ts,tsx}'],
  },
});
