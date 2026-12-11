/**
 * "가격 기준: {date}" — 날짜 원문에 한글("날짜 미표기 …")이 있으면 그 부분만 lang="ko" (외국어 화면 접근성).
 */
import { ui } from '../script';
import type { ChatLang } from '../shared/lang';

const MARK = '\u0000';

export function PriceAsOf({ lang, dates }: { lang: ChatLang; dates: readonly string[] }) {
  if (!dates.length) return null;
  const [before, after = ''] = ui(lang, 'priceAsOf', { date: MARK }).split(MARK);
  return (
    <>
      {' · '}
      {before}
      {dates.map((d, i) => (
        <span key={d}>
          {i > 0 && ', '}
          {lang !== 'ko' && /[가-힣]/.test(d) ? <span lang="ko">{d}</span> : d}
        </span>
      ))}
      {after}
    </>
  );
}
