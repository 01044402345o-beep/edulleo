/**
 * E2E ⑭용 사이트 만들기 (chat/prd.md 7.3·12장, task CH4.1).
 * 배포와 같은 모양(기존 앱 /edulleo/ + 대화형 앱 /edulleo/chat/)을 chat/.sw-site/ 아래에 두 벌 만듭니다.
 * - new: 지금 코드 그대로(기존 앱 sw.js에 /edulleo/chat 예외가 있음).
 * - old: new를 복사한 뒤 sw.js의 예외 정규식만 아무것도 안 맞는 것으로 바꾼 "옛 워커"(예외를 넣기 전과 같은 동작).
 *   sw.js 바이트가 달라 브라우저가 new를 업데이트로 받습니다.
 * 기존 앱 소스는 건드리지 않고, 빌드 결과만 이 폴더에 씁니다(app/dist도 쓰지 않음).
 */
import { execSync } from 'node:child_process';
import { cpSync, existsSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const CHAT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const APP = resolve(CHAT, '../app');
const OUT = join(CHAT, '.sw-site');
const NEW = join(OUT, 'new');
const OLD = join(OUT, 'old');

const run = (cmd, cwd) => execSync(cmd, { cwd, stdio: 'inherit' });

rmSync(OUT, { recursive: true, force: true });
// 기존 앱: 형 검사(tsc)는 app 쪽 CI가 하므로 여기서는 vite 빌드만, 출력은 이 폴더로
run(`npx vite build --outDir "${NEW}" --emptyOutDir`, APP);
run('npm run build', CHAT);
cpSync(join(CHAT, 'dist'), join(NEW, 'chat'), { recursive: true });
if (!existsSync(join(NEW, 'chat', 'index.html'))) throw new Error('chat/index.html 없음');

cpSync(NEW, OLD, { recursive: true });
const swPath = join(OLD, 'sw.js');
const sw = readFileSync(swPath, 'utf8');
const DENY = String.raw`/^\/edulleo\/chat(?:\/|\?|$)/`;
if (!sw.includes(DENY)) throw new Error(`sw.js에서 예외 정규식을 찾지 못함: ${DENY}`);
writeFileSync(swPath, sw.split(DENY).join(String.raw`/^\/never-match-old-worker$/`));
console.log(`sw-site 준비: ${NEW} · ${OLD}`);
