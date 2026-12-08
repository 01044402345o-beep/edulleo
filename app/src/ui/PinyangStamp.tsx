/**
 * 핀냥 스탬프 그림 (T6.24b). 원형 도장 테두리 + 핀냥 얼굴 + 장소 소품, 모두 SVG 도형(글자 없음).
 * 꾸밈 그림(aria-hidden)이라 이름·상태는 늘 옆 글자가 전달합니다.
 * 스탬프가 없는 장소 id면 소품 없이 핀냥만 그립니다.
 */
import type { ReactNode } from 'react';
import { cx } from './cx';
import { Pinyang } from './Pinyang';

const NV = '#0B1F4D';
const BLUE = 'var(--blue, #1E5BD8)';

const line = {
  stroke: NV,
  strokeWidth: 2.4,
  strokeLinejoin: 'round',
  strokeLinecap: 'round',
} as const;

/** 장소별 소품 (오른쪽 아래 약 50×50 자리) */
const STAMP_PROPS: Readonly<Record<string, ReactNode>> = {
  // 성심당: 둥근 빵 + 소보로 알갱이
  ssd: (
    <g>
      <path d="M58 92 C58 70 102 70 102 92 Z" fill="#D9963F" {...line} />
      <path d="M58 92 H102" {...line} />
      {[
        [68, 82],
        [78, 78],
        [88, 80],
        [95, 86],
        [73, 88],
        [84, 87],
      ].map(([x, y]) => (
        <circle key={`${x}-${y}`} cx={x} cy={y} r="2" fill="#F6D08A" />
      ))}
    </g>
  ),
  // 으능정이 문화의거리: 아치 + 불빛
  eun: (
    <g>
      <path d="M60 98 V78 A20 20 0 0 1 100 78 V98" fill="none" {...line} strokeWidth={4} />
      {[
        [62, 76],
        [68, 64],
        [80, 59],
        [92, 64],
        [98, 76],
      ].map(([x, y]) => (
        <circle
          key={`${x}-${y}`}
          cx={x}
          cy={y}
          r="3.2"
          fill="#F2A516"
          stroke={NV}
          strokeWidth="1.2"
        />
      ))}
    </g>
  ),
  // 근현대사전시관: 기둥 건물
  mus: (
    <g>
      <path d="M56 72 L80 58 L104 72 Z" fill="#E8EEF9" {...line} />
      <rect x="58" y="94" width="44" height="6" fill="#E8EEF9" {...line} />
      {[64, 74, 86, 96].map((x) => (
        <rect
          key={x}
          x={x - 2.5}
          y="74"
          width="5"
          height="20"
          fill="#FFFFFF"
          {...line}
          strokeWidth={1.8}
        />
      ))}
    </g>
  ),
  // 광천식당: 두루치기 냄비
  gwc: (
    <g>
      <ellipse cx="80" cy="84" rx="22" ry="9" fill="#C8432F" {...line} />
      <path d="M58 84 V90 C58 99 102 99 102 90 V84" fill="#A8361F" {...line} />
      <path d="M56 86 H50 M104 86 H110" {...line} strokeWidth={3.2} />
      <path
        d="M72 70 q3 -5 0 -10 M80 70 q3 -5 0 -10 M88 70 q3 -5 0 -10"
        fill="none"
        {...line}
        strokeWidth={1.8}
      />
    </g>
  ),
  // 수연분식: 고추튀김 두 개
  sy: (
    <g>
      <path d="M60 96 C62 80 80 70 98 66 C100 72 88 88 64 98 Z" fill="#E7B04A" {...line} />
      <path d="M66 100 C72 86 88 80 104 80 C104 86 92 96 70 102 Z" fill="#F0C060" {...line} />
      <path d="M98 66 l5 -5 M104 80 l6 -3" {...line} stroke="#2E8B57" strokeWidth={3} />
    </g>
  ),
  // 개천식당: 만두
  gc: (
    <g>
      <path d="M56 92 C56 70 104 70 104 92 Z" fill="#F7F1E6" {...line} />
      <path
        d="M62 78 l4 5 M70 73 l3 6 M80 71 v6 M90 73 l-3 6 M98 78 l-4 5"
        {...line}
        strokeWidth={1.8}
      />
    </g>
  ),
  // 생일집: 국밥 그릇 + 김
  sj: (
    <g>
      <path d="M56 80 H104 C104 94 94 100 80 100 C66 100 56 94 56 80 Z" fill="#FFFFFF" {...line} />
      <ellipse cx="80" cy="80" rx="24" ry="5" fill="#E9A66B" {...line} />
      <path
        d="M70 70 q4 -6 0 -12 M80 70 q4 -6 0 -12 M90 70 q4 -6 0 -12"
        fill="none"
        {...line}
        strokeWidth={1.8}
      />
    </g>
  ),
  // 홍가네풀빵: 풀빵 세 개
  hg: (
    <g>
      {[
        [66, 90],
        [86, 90],
        [76, 74],
      ].map(([x, y]) => (
        <g key={`${x}-${y}`}>
          <circle cx={x} cy={y} r="9.5" fill="#D9963F" {...line} />
          <circle cx={x} cy={y} r="4" fill="none" stroke="#8A5A1F" strokeWidth="1.6" />
        </g>
      ))}
    </g>
  ),
};

export type PinyangStampProps = {
  placeId: string;
  /** 지름(px) */
  size?: number;
  className?: string;
  testId?: string;
};

export function PinyangStamp({ placeId, size = 96, className, testId }: PinyangStampProps) {
  return (
    <svg
      className={cx('pinyang-stamp', className)}
      viewBox="0 0 120 120"
      width={size}
      height={size}
      aria-hidden="true"
      focusable="false"
      data-testid={testId}
      data-place={placeId}
    >
      <circle cx="60" cy="60" r="57" fill="#FFFFFF" stroke={BLUE} strokeWidth="4" />
      <circle
        cx="60"
        cy="60"
        r="50"
        fill="none"
        stroke={BLUE}
        strokeWidth="1.6"
        strokeDasharray="4 4"
      />
      <g transform="translate(14 14)">
        <Pinyang size={56} eyes="happy" mouth="yay" />
      </g>
      {STAMP_PROPS[placeId]}
    </svg>
  );
}
