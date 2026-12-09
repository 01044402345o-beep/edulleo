/**
 * 빌드에 들어간 모듈 목록에서 react·react-dom·react-router·leaflet이 chat/node_modules 한 벌뿐인지 확인합니다
 * (task CH0.1). app/node_modules 경로가 하나라도 있으면 실패합니다.
 */
import { execSync } from 'node:child_process';
import { mkdtempSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, sep } from 'node:path';
import { fileURLToPath } from 'node:url';

const chatRoot = fileURLToPath(new URL('..', import.meta.url));
const report = join(mkdtempSync(join(tmpdir(), 'chat-mods-')), 'modules.json');
execSync(`npx vite build --outDir "${join(report, '..', 'dist')}" --emptyOutDir`, {
  cwd: chatRoot,
  stdio: 'inherit',
  env: { ...process.env, CHAT_MODULE_REPORT: report, CHAT_DUPES_PROBE: '1' },
});
const ids = JSON.parse(readFileSync(report, 'utf8')).map((id) => id.split(sep).join('/'));
const chatNm = join(chatRoot, 'node_modules').replaceAll(sep, '/');
const PKGS = ['react', 'react-dom', 'react-router', 'leaflet'];
let bad = 0;
for (const pkg of PKGS) {
  const hits = ids.filter((id) => id.includes(`/node_modules/${pkg}/`));
  const roots = new Set(hits.map((id) => id.slice(0, id.indexOf(`/node_modules/${pkg}/`))));
  const outside = hits.filter((id) => !id.startsWith(chatNm + '/'));
  console.log(`${pkg}: 모듈 ${hits.length}개, 설치 위치 ${roots.size}곳`);
  if (outside.length || roots.size > 1) {
    bad++;
    console.error(`  ✗ chat/node_modules 밖: ${outside.slice(0, 3).join(', ')}`);
  }
}
for (const pkg of PKGS) {
  if (!ids.some((id) => id.includes(`/node_modules/${pkg}/`))) {
    console.error(`✗ ${pkg}이(가) 빌드에 없음 — 검사 대상이 비었습니다`);
    bad++;
  }
}
if (bad) process.exit(1);
console.log('✓ 공유 패키지 한 벌 (chat/node_modules)');
