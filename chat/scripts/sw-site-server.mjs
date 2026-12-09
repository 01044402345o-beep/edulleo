/**
 * E2E ⑭ 정적 서버: chat/.sw-site/{old|new}를 /edulleo/ 아래로 (GitHub Pages처럼).
 * - 폴더 주소에 / 가 없으면 301로 / 를 붙임(/edulleo/chat → /edulleo/chat/).
 * - GET /__use/old · /__use/new 로 내보내는 벌을 바꿈(같은 출처에서 옛 워커 → 업데이트 재현).
 */
import { createReadStream, existsSync, statSync } from 'node:fs';
import { createServer } from 'node:http';
import { dirname, extname, join, normalize, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '../.sw-site');
const PORT = Number(process.env.PORT ?? 4175);
const BASE = '/edulleo/';
let current = 'new';

const TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.webmanifest': 'application/manifest+json',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.ico': 'image/x-icon',
  '.woff2': 'font/woff2',
  '.txt': 'text/plain; charset=utf-8',
};

createServer((req, res) => {
  const url = new URL(req.url ?? '/', 'http://x');
  const use = url.pathname.match(/^\/__use\/(old|new)$/);
  if (use) {
    current = use[1];
    res.writeHead(200, { 'content-type': 'text/plain' }).end(current);
    return;
  }
  if (!url.pathname.startsWith(BASE)) {
    res.writeHead(404).end();
    return;
  }
  const dir = join(ROOT, current);
  const rel = decodeURIComponent(url.pathname.slice(BASE.length));
  let file = normalize(join(dir, rel));
  if (!file.startsWith(dir)) {
    res.writeHead(403).end();
    return;
  }
  if (existsSync(file) && statSync(file).isDirectory()) {
    if (!url.pathname.endsWith('/')) {
      res.writeHead(301, { location: url.pathname + '/' + url.search }).end();
      return;
    }
    file = join(file, 'index.html');
  }
  if (!existsSync(file)) {
    res.writeHead(404).end();
    return;
  }
  res.writeHead(200, {
    'content-type': TYPES[extname(file)] ?? 'application/octet-stream',
    'cache-control': 'no-cache',
  });
  createReadStream(file).pipe(res);
}).listen(PORT, () => console.log(`sw-site: http://localhost:${PORT}${BASE} (${current})`));
