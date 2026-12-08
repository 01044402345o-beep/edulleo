/**
 * 완주 카드 그림 (T6.24c). 720×960 자체 완결 SVG: 글꼴·색을 속성으로 직접 지정(페이지 CSS 없이도 같게 그려짐).
 * 글자는 모두 번역/콘텐츠에서 받고, 그림(핀냥·스탬프)은 SVG 도형.
 */
import { forwardRef } from 'react';
import { Pinyang } from '../../ui';
import { PinyangStamp } from '../../ui/PinyangStamp';
import type { Lang } from '../../types';
import { CARD_H, CARD_W } from './cardImage';

/** 화면 언어 글꼴 토큰 (영어는 기본 --sans). 토큰이 없을 때도 비지 않게 sans-serif 대체 (R1 M-2) */
const FONT_VAR: Record<Lang, string> = {
  en: 'var(--sans, sans-serif)',
  ja: 'var(--sans-ja, sans-serif)',
  zh: 'var(--sans-zh, sans-serif)',
};

export type CompleteCardProps = {
  heading: string;
  courseTitle: string;
  body: string;
  date: string;
  stopIds: readonly string[];
  label: string;
  lang: Lang;
  hidden?: boolean;
};

export const CompleteCard = forwardRef<SVGSVGElement, CompleteCardProps>(function CompleteCard(
  { heading, courseTitle, body, date, stopIds, label, lang, hidden },
  ref,
) {
  const cols = Math.min(stopIds.length, 4);
  const cell = 150;
  const gridX = (CARD_W - cols * cell) / 2;
  return (
    <svg
      ref={ref}
      className="complete-card"
      viewBox={[0, 0, CARD_W, CARD_H].join(' ')}
      role="img"
      aria-label={label}
      data-testid="complete-card"
      style={hidden ? { display: 'none' } : undefined}
      fontFamily={FONT_VAR[lang]}
    >
      <rect width={CARD_W} height={CARD_H} fill="var(--ground, #f4f7fb)" />
      <rect
        x="28"
        y="28"
        width={CARD_W - 56}
        height={CARD_H - 56}
        rx="36"
        fill="var(--surface, #ffffff)"
        stroke="var(--blue, #1d5bd6)"
        strokeWidth="6"
      />
      <rect x="28" y="28" width={CARD_W - 56} height="120" rx="36" fill="var(--blue, #1d5bd6)" />
      <rect x="28" y="110" width={CARD_W - 56} height="38" fill="var(--blue, #1d5bd6)" />
      <text
        x={CARD_W / 2}
        y="108"
        textAnchor="middle"
        fill="var(--surface, #ffffff)"
        fontSize="46"
        fontWeight="700"
      >
        {heading}
      </text>
      <g transform={['translate(', CARD_W / 2 - 110, ' 178)'].join('')}>
        <Pinyang size={268} eyes="love" mouth="yay" extra="sparkle" />
      </g>
      <text
        x={CARD_W / 2}
        y="500"
        textAnchor="middle"
        fill="var(--ink, #0f1b33)"
        fontSize="40"
        fontWeight="700"
      >
        {courseTitle}
      </text>
      <text x={CARD_W / 2} y="550" textAnchor="middle" fill="var(--mute, #55627a)" fontSize="26">
        {body}
      </text>
      {stopIds.map((id, i) => (
        <g key={id} transform={['translate(', gridX + i * cell + 7, ' 590)'].join('')}>
          <PinyangStamp placeId={id} size={136} />
        </g>
      ))}
      <text
        x={CARD_W / 2}
        y="800"
        textAnchor="middle"
        fill="var(--blue-deep, #0e3a8f)"
        fontSize="28"
        fontWeight="700"
      >
        {date}
      </text>
      <text
        x={CARD_W / 2}
        y="880"
        textAnchor="middle"
        fill="var(--blue, #1d5bd6)"
        fontSize="30"
        fontWeight="700"
        letterSpacing="2"
      >
        Edulleo
      </text>
    </svg>
  );
});
