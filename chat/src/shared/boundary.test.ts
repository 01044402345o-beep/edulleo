/**
 * 공유 코드 경계 (chat/prd.md 7.1, task CH0.2)
 * ① chat/src에서 `@shared/`를 쓰는 곳은 src/shared/**와 src/styles/global.css(토큰)뿐
 * ② 직접 가져오는 공유 파일은 허용 목록 안
 * ③ 그 파일들이 기존 앱 안에서 다시 가져오는 파일(전이 닫힘)이 명시 목록과 정확히 같고,
 *    상대 경로가 아닌 import는 허용 패키지뿐(기존 앱 별칭·다른 패키지가 끼어들면 실패)
 */
import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { dirname, join, relative, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { scanSpecifiers } from './importScan';

const CHAT_SRC = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const APP_SRC = resolve(CHAT_SRC, '../../app/src');
const posix = (p: string) => p.split(sep).join('/');

/** PRD 7.1 직접 import 허용 목록 (app/src 기준, 확장자 없이 — CSS는 확장자 포함) */
const ALLOWED = new Set([
  'types',
  'data/index',
  'data/guides',
  'domain/orderSentence',
  'domain/numerals',
  'ui/map/LeafletMap',
  'ui/map/chips',
  'ui/map/projection',
  'ui/map/sketchConstants',
  'ui/map/osm',
  'ui/map/types',
  'ui/map/externalMap',
  'ui/map/map.css',
  'styles/tokens.css',
]);

/** 전이 닫힘으로 들어와도 되는 기존 앱 파일 (app/src 기준 실제 파일 경로) */
const CLOSURE = new Set([
  'types.ts',
  'data/index.ts',
  'data/validate.ts',
  'data/route.ts',
  'data/downtown.json',
  'data/downtown.route.json',
  'data/market.json',
  'data/market.route.json',
  'data/guides.ts',
  'domain/orderSentence.ts',
  'domain/numerals.ts',
  'ui/map/LeafletMap.tsx',
  'ui/map/chips.ts',
  'ui/map/projection.ts',
  'ui/map/sketchConstants.ts',
  'ui/map/osm.ts',
  'ui/map/types.ts',
  'ui/map/externalMap.ts',
  'ui/map/map.css',
  'styles/tokens.css',
]);

/** 공유 파일이 가져와도 되는 패키지 */
const PACKAGES = new Set(['react', 'leaflet', 'leaflet/dist/leaflet.css']);

function walk(dir: string): string[] {
  return readdirSync(dir).flatMap((n) => {
    const p = join(dir, n);
    return statSync(p).isDirectory() ? walk(p) : [p];
  });
}

const specs = (file: string) => scanSpecifiers(file, readFileSync(file, 'utf8'));

const chatFiles = walk(CHAT_SRC).filter(
  (f) => /\.(ts|tsx|css)$/.test(f) && !/\.test\.tsx?$/.test(f),
);
const rel = (f: string) => posix(relative(CHAT_SRC, f));

function resolveFile(base: string): string | null {
  for (const ext of ['', '.ts', '.tsx', '/index.ts']) {
    const f = base + ext;
    if (existsSync(f) && statSync(f).isFile()) return f;
  }
  return null;
}

describe('import 수집기', () => {
  it('정규식이 놓치던 형태도 잡음', () => {
    const ts = [
      "import{x}from'@shared/a';",
      "const m = import('@shared/b');",
      "type T = import('@shared/c').T;",
      "export * from '@shared/d';",
      "import type {\n  Y,\n} from '@shared/e';",
      "import '@shared/f.css';",
    ].join('\n');
    expect(scanSpecifiers('x.ts', ts)).toEqual([
      '@shared/a',
      '@shared/b',
      '@shared/c',
      '@shared/d',
      '@shared/e',
      '@shared/f.css',
    ]);
    const css =
      '@import \'@shared/g.css\';\n@import url("@shared/h.css");\n@import url(@shared/i.css);';
    expect(scanSpecifiers('x.css', css)).toEqual([
      '@shared/g.css',
      '@shared/h.css',
      '@shared/i.css',
    ]);
  });
});

describe('공유 코드 경계', () => {
  it('@shared는 src/shared와 global.css에서만', () => {
    const offenders = chatFiles
      .filter((f) => specs(f).some((s) => s.startsWith('@shared/')))
      .map(rel)
      .filter((r) => !r.startsWith('shared/') && r !== 'styles/global.css');
    expect(offenders).toEqual([]);
  });

  const used = new Set(
    chatFiles.flatMap((f) =>
      specs(f)
        .filter((s) => s.startsWith('@shared/'))
        .map((s) => s.slice('@shared/'.length)),
    ),
  );

  it('직접 가져오는 공유 파일은 허용 목록 안', () => {
    expect([...used].filter((s) => !ALLOWED.has(s))).toEqual([]);
    expect(used.size).toBeGreaterThan(5);
  });

  it('전이 닫힘이 명시 목록과 같고, 패키지는 허용 목록뿐', () => {
    const seen = new Set<string>();
    const badPackages: string[] = [];
    const visit = (file: string) => {
      const r = posix(relative(APP_SRC, file));
      if (seen.has(r)) return;
      seen.add(r);
      if (!/\.(ts|tsx|css)$/.test(file)) return; // JSON은 끝
      const isCss = file.endsWith('.css');
      for (const s of specs(file)) {
        // CSS의 @import는 './'가 없어도 상대 경로. 외부 주소(http·data)는 패키지 목록으로 검사
        const relative_ = s.startsWith('.') || (isCss && !/^(https?:|data:|\/\/)/.test(s));
        if (relative_) {
          const f = resolveFile(resolve(dirname(file), s));
          if (!f) throw new Error(`해석 실패: ${r} → ${s}`);
          visit(f);
        } else if (!PACKAGES.has(s)) badPackages.push(`${r} → ${s}`);
      }
    };
    for (const s of used) {
      const f = resolveFile(join(APP_SRC, s));
      expect(f, s).not.toBeNull();
      visit(f!);
    }
    expect(badPackages).toEqual([]);
    expect([...seen].sort()).toEqual([...CLOSURE].sort());
  });

  it('상대 경로 import도 chat/src 밖(기존 앱 등)으로 나가지 않음', () => {
    const offenders = chatFiles.flatMap((f) =>
      specs(f)
        .filter((s) => s.startsWith('.'))
        .filter((s) => {
          const target = resolve(dirname(f), s);
          const back = relative(CHAT_SRC, target);
          return back.startsWith('..') || resolve(back) === back;
        })
        .map((s) => `${rel(f)} → ${s}`),
    );
    expect(offenders).toEqual([]);
  });
});
