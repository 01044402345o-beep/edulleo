/**
 * 기존 앱 서비스 워커 예외 (chat/prd.md 7.3, task CH0.3).
 * 기존 앱 시험 파일은 만들지 않고, sw.ts를 TypeScript 구문 트리로 읽어 실제 `new NavigationRoute(…, { denylist })`
 * 인자의 정규식을 꺼냅니다(주석 속 글자는 잡히지 않음).
 * Workbox는 `pathname + search`에 정규식을 맞춰 봅니다(해시는 서버로 가지 않음).
 */
import { readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import ts from 'typescript';

const SW = resolve(dirname(fileURLToPath(import.meta.url)), '../../../app/src/sw/sw.ts');

function denylist(): RegExp[] {
  const sf = ts.createSourceFile(SW, readFileSync(SW, 'utf8'), ts.ScriptTarget.Latest, true);
  const found: RegExp[][] = [];
  const visit = (n: ts.Node) => {
    if (
      ts.isNewExpression(n) &&
      ts.isIdentifier(n.expression) &&
      n.expression.text === 'NavigationRoute'
    ) {
      const opts = n.arguments?.[1];
      const list: RegExp[] = [];
      if (opts && ts.isObjectLiteralExpression(opts)) {
        for (const p of opts.properties) {
          if (
            ts.isPropertyAssignment(p) &&
            p.name.getText(sf) === 'denylist' &&
            ts.isArrayLiteralExpression(p.initializer)
          ) {
            for (const e of p.initializer.elements) {
              if (e.kind !== ts.SyntaxKind.RegularExpressionLiteral) continue;
              const t = e.getText(sf);
              const end = t.lastIndexOf('/');
              list.push(new RegExp(t.slice(1, end), t.slice(end + 1)));
            }
          }
        }
      }
      found.push(list);
    }
    ts.forEachChild(n, visit);
  };
  visit(sf);
  if (found.length !== 1) throw new Error(`NavigationRoute가 ${found.length}개`);
  return found[0];
}

const denied = (pathAndSearch: string) => denylist().some((re) => re.test(pathAndSearch));

describe('기존 앱 SW denylist', () => {
  it('실제 인자에 정규식이 하나 있음', () => {
    expect(denylist()).toHaveLength(1);
  });

  it.each([
    '/edulleo/chat',
    '/edulleo/chat?demo=1',
    '/edulleo/chat/',
    '/edulleo/chat/index.html',
    '/edulleo/chat/?demo=1',
    '/edulleo/chat-v2',
    '/edulleo/chat-v2/',
    '/edulleo/chat-v2/index.html',
  ])('%s 는 가로채지 않음', (p) => expect(denied(p)).toBe(true));

  it.each([
    '/edulleo/',
    '/edulleo/index.html',
    '/edulleo/course/x',
    '/edulleo/chatbot',
    '/edulleo/chat-v3/',
    '/edulleo/?demo=1',
  ])('%s 는 기존 앱 셸', (p) => expect(denied(p)).toBe(false));
});
