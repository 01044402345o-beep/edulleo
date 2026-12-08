/**
 * 핀냥 얼굴 (T6.21). 캐릭터 도안 v0.1(지도 핀 모양 파란 후드를 쓴 고양이)의 머리를 SVG로 그립니다.
 * 꾸밈 그림이라 화면 읽기에서 빠집니다(aria-hidden). 색은 도안 색(후드는 앱 브랜드 파랑 토큰).
 * - mouth: 닫힌 미소·조금·크게·'o' (useTalkingMouth)
 * - eyes: 'open'(깜빡임은 CSS, 움직임 줄이기면 없음) | 'wink'(핀냥의 한마디)
 */
import type { Mouth } from './useTalkingMouth';
import { cx } from './cx';

export type PinyangProps = {
  mouth?: Mouth;
  eyes?: 'open' | 'wink';
  /** 높이(px). 너비는 비율대로 */
  size?: number;
  className?: string;
  testId?: string;
};

const NV = '#0B1F4D';
const MOUTH_FILL = '#E26A7E';

function MouthShape({ m }: { m: Mouth }) {
  switch (m) {
    case 'small':
      return (
        <ellipse
          cx="100"
          cy="110"
          rx="5.5"
          ry="3.6"
          fill={MOUTH_FILL}
          stroke={NV}
          strokeWidth="2.2"
        />
      );
    case 'wide':
      return (
        <path
          d="M91 106 Q100 122 109 106Z"
          fill={MOUTH_FILL}
          stroke={NV}
          strokeWidth="2.4"
          strokeLinejoin="round"
        />
      );
    case 'o':
      return (
        <ellipse
          cx="100"
          cy="111"
          rx="4.6"
          ry="6.2"
          fill={MOUTH_FILL}
          stroke={NV}
          strokeWidth="2.2"
        />
      );
    default:
      return (
        <path
          d="M92 108 Q96 112 100 108 Q104 112 108 108"
          stroke="#5A4650"
          strokeWidth="3"
          strokeLinecap="round"
          fill="none"
        />
      );
  }
}

function Eye({ x }: { x: number }) {
  return (
    <g className="pinyang__eye">
      <circle cx={x} cy="90" r="7" fill={NV} />
      <circle cx={x - 2} cy="87.5" r="2.6" fill="#FFFFFF" />
    </g>
  );
}

export function Pinyang({
  mouth = 'closed',
  eyes = 'open',
  size = 56,
  className,
  testId,
}: PinyangProps) {
  const w = Math.round((size * 148) / 180);
  return (
    <svg
      className={cx('pinyang', className)}
      viewBox="26 6 148 180"
      width={w}
      height={size}
      aria-hidden="true"
      focusable="false"
      data-testid={testId}
      data-mouth={mouth}
      data-eyes={eyes}
    >
      <path d="M50 52 L56 12 L84 34Z" fill="var(--blue, #1E5BD8)" />
      <path d="M150 52 L144 12 L116 34Z" fill="var(--blue, #1E5BD8)" />
      <path d="M58 44 L60 24 L74 36Z" fill="#FFB8C6" />
      <path d="M142 44 L140 24 L126 36Z" fill="#FFB8C6" />
      <path
        d="M100 20 C58 20 34 52 34 88 C34 126 80 152 100 182 C120 152 166 126 166 88 C166 52 142 20 100 20Z"
        fill="var(--blue, #1E5BD8)"
      />
      <circle cx="100" cy="92" r="44" fill="#FFE2C6" />
      <ellipse cx="72" cy="106" rx="7" ry="5" fill="#FF8FA3" opacity="0.55" />
      <ellipse cx="128" cy="106" rx="7" ry="5" fill="#FF8FA3" opacity="0.55" />
      <path
        d="M62 100 L74 102 M62 110 L74 108 M138 100 L126 102 M138 110 L126 108"
        stroke="#C9A98C"
        strokeWidth="2"
        strokeLinecap="round"
      />
      <Eye x={84} />
      {eyes === 'wink' ? (
        <path
          d="M109 92 Q116 82 123 92"
          stroke={NV}
          strokeWidth="4"
          strokeLinecap="round"
          fill="none"
        />
      ) : (
        <Eye x={116} />
      )}
      <path d="M96 100 L104 100 L100 105Z" fill="#FF8FA3" />
      <MouthShape m={mouth} />
      <circle cx="90" cy="148" r="4.5" fill="#E5533D" />
      <circle cx="100" cy="153" r="4.5" fill="#12A36B" />
      <circle cx="110" cy="148" r="4.5" fill="#F2A516" />
    </svg>
  );
}
