/**
 * 수량과 단위("한 개", "두 잔")가 줄바꿈으로 갈라지지 않게 사이 공백을 줄바꿈 없는 공백으로
 * (기존 앱 keepCountersTogether와 같은 목적). 수사 1~9 뒤 공백만 바꿈.
 */
const QTY_WORD = /(^|[\s,])(한|두|세|네|다섯|여섯|일곱|여덟|아홉) /g;

export function keepQty(ko: string): string {
  return ko.replace(QTY_WORD, '$1$2\u00a0');
}
