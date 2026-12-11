/**
 * 파일 안의 모듈 지정자 모으기 (경계 시험용, task CH0.2).
 * TS/TSX: 구문 트리로 import·export from·동적 import()·import('x').T·require.
 * CSS: `@import '…'`·`@import "…"`·`@import url(…)`.
 */
import ts from 'typescript';

export function scanSpecifiers(fileName: string, text: string): string[] {
  if (fileName.endsWith('.css')) {
    return [...text.matchAll(/@import\s+(?:url\(\s*)?['"]?([^'")\s;]+)/g)].map((m) => m[1]);
  }
  const kind = fileName.endsWith('.tsx') ? ts.ScriptKind.TSX : ts.ScriptKind.TS;
  const sf = ts.createSourceFile(fileName, text, ts.ScriptTarget.Latest, true, kind);
  const out: string[] = [];
  const lit = (n: ts.Node | undefined) => {
    if (n && ts.isStringLiteralLike(n)) out.push(n.text);
  };
  const visit = (n: ts.Node) => {
    if (ts.isImportDeclaration(n) || ts.isExportDeclaration(n)) lit(n.moduleSpecifier);
    else if (ts.isImportTypeNode(n) && ts.isLiteralTypeNode(n.argument)) lit(n.argument.literal);
    else if (
      ts.isCallExpression(n) &&
      (n.expression.kind === ts.SyntaxKind.ImportKeyword ||
        (ts.isIdentifier(n.expression) && n.expression.text === 'require'))
    )
      lit(n.arguments[0]);
    ts.forEachChild(n, visit);
  };
  visit(sf);
  return out;
}
