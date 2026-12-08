/**
 * 핀냥 얼굴 (T6.21). 캐릭터 도안 v0.1(지도 핀 모양 파란 후드를 쓴 고양이)의 머리를 SVG로 그립니다.
 * 꾸밈 그림이라 화면 읽기에서 빠집니다(aria-hidden). 색은 도안 색(후드는 앱 브랜드 파랑 토큰).
 * - mouth: 닫힌 미소·조금·크게·'o' (useTalkingMouth) + T6.22 정지 표정 'yay'(벌린 웃음)·'wobble'(걱정)·'flat'
 * - eyes: 'open'(깜빡임은 음성 가이드 안에서만 CSS) | 'wink' + T6.22 'happy'(^^)·'wide'(놀람)·'sleepy'·'sad'(걱정 눈썹)·'love'(하트)
 * - extra(T6.22, 없음 또는 하나): 'sparkle'·'zzz'·'sweat'·'listen'(소리 물결)·'dots'(…) — 모두 SVG 도형, 기존 viewBox 안
 * 그림 자체는 움직이지 않습니다(상태가 바뀔 때만 표정이 바뀜). 상태는 늘 옆의 글·아이콘이 전달합니다.
 */
import type { Mouth } from './useTalkingMouth';
import { cx } from './cx';

export type PinyangMouth = Mouth | 'yay' | 'wobble' | 'flat';
export type PinyangEyes = 'open' | 'wink' | 'happy' | 'wide' | 'sleepy' | 'sad' | 'love';
export type PinyangExtra = 'sparkle' | 'zzz' | 'sweat' | 'listen' | 'dots';
/** 화면이 고르는 표정 한 벌 */
export type PinyangFace = { eyes: PinyangEyes; mouth: PinyangMouth; extra?: PinyangExtra };

export type PinyangProps = {
  mouth?: PinyangMouth;
  eyes?: PinyangEyes;
  extra?: PinyangExtra;
  /** 높이(px). 너비는 비율대로 */
  size?: number;
  className?: string;
  testId?: string;
};

const NV = '#0B1F4D';
const MOUTH_FILL = '#E26A7E';
const HEART = '#E5533D';
const AMBER = '#F2A516';

function MouthShape({ m }: { m: PinyangMouth }) {
  switch (m) {
    case 'yay':
      return (
        <g>
          <path
            d="M88 105 Q100 126 112 105Z"
            fill={MOUTH_FILL}
            stroke={NV}
            strokeWidth="2.4"
            strokeLinejoin="round"
          />
          <path d="M94 115 Q100 111 106 115 Q100 120 94 115Z" fill="#FF9DB0" />
        </g>
      );
    case 'wobble':
      return (
        <path
          d="M90 111 L95 107.5 L100 111 L105 107.5 L110 111"
          stroke="#5A4650"
          strokeWidth="2.8"
          strokeLinecap="round"
          strokeLinejoin="round"
          fill="none"
        />
      );
    case 'flat':
      return (
        <path d="M93 109.5 L107 109.5" stroke="#5A4650" strokeWidth="3" strokeLinecap="round" />
      );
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

const ARC = { stroke: NV, strokeWidth: 4, strokeLinecap: 'round', fill: 'none' } as const;

/** 한쪽 눈 (x = 눈 중심). 'wink'는 오른쪽 눈에만 쓰입니다 */
function EyeShape({ x, e }: { x: number; e: PinyangEyes }) {
  switch (e) {
    case 'happy':
      return <path d={`M${x - 7} 92 Q${x} 82 ${x + 7} 92`} {...ARC} />;
    case 'sleepy':
      return <path d={`M${x - 7} 90 Q${x} 95 ${x + 7} 90`} {...ARC} />;
    case 'wide':
      return (
        <g>
          <circle cx={x} cy="90" r="8.6" fill="#FFFFFF" stroke={NV} strokeWidth="2.4" />
          <circle cx={x} cy="90.5" r="4.6" fill={NV} />
          <circle cx={x - 1.6} cy="88.6" r="1.6" fill="#FFFFFF" />
        </g>
      );
    case 'love':
      return (
        <path
          d={`M${x} 97 C${x - 11} 89 ${x - 7} 81 ${x} 86 C${x + 7} 81 ${x + 11} 89 ${x} 97Z`}
          fill={HEART}
          stroke={NV}
          strokeWidth="1.6"
          strokeLinejoin="round"
        />
      );
    default:
      return <Eye x={x} />;
  }
}

function Extra({ k }: { k: PinyangExtra }) {
  switch (k) {
    case 'sparkle':
      return (
        <g fill={AMBER} stroke={NV} strokeWidth="1.4" strokeLinejoin="round">
          <path d="M40 14 L43 24 L53 27 L43 30 L40 40 L37 30 L27 27 L37 24Z" />
          <path d="M162 20 L164.4 27 L171 29 L164.4 31 L162 38 L159.6 31 L153 29 L159.6 27Z" />
        </g>
      );
    case 'zzz':
      return (
        <g stroke={NV} strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" fill="none">
          <path d="M152 30 H164 L152 42 H164" />
          <path d="M162 10 H170 L162 18 H170" />
        </g>
      );
    case 'sweat':
      return (
        <path
          d="M160 58 C154 68 153 74 160 76 C167 74 166 68 160 58Z"
          fill="#9FD3F5"
          stroke={NV}
          strokeWidth="2"
          strokeLinejoin="round"
        />
      );
    case 'listen':
      return (
        <g stroke={NV} strokeWidth="3" strokeLinecap="round" fill="none">
          <path d="M168 78 Q172 88 168 98" />
          <path d="M160 82 Q163 88 160 94" />
        </g>
      );
    case 'dots':
      return (
        <g fill={NV}>
          <circle cx="152" cy="18" r="3.6" />
          <circle cx="161" cy="14" r="3.6" />
          <circle cx="170" cy="10" r="3.6" />
        </g>
      );
  }
}

export function Pinyang({
  mouth = 'closed',
  eyes = 'open',
  extra,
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
      data-extra={extra ?? 'none'}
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
      {eyes === 'sad' && (
        <path d="M74 79 L90 74 M110 74 L126 79" stroke={NV} strokeWidth="3" strokeLinecap="round" />
      )}
      <EyeShape x={84} e={eyes === 'wink' ? 'open' : eyes} />
      {eyes === 'wink' ? (
        <path d="M109 92 Q116 82 123 92" {...ARC} />
      ) : (
        <EyeShape x={116} e={eyes} />
      )}
      <path d="M96 100 L104 100 L100 105Z" fill="#FF8FA3" />
      <MouthShape m={mouth} />
      <circle cx="90" cy="148" r="4.5" fill="#E5533D" />
      <circle cx="100" cy="153" r="4.5" fill="#12A36B" />
      <circle cx="110" cy="148" r="4.5" fill="#F2A516" />
      {extra && <Extra k={extra} />}
    </svg>
  );
}
