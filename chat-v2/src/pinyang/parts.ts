/**
 * 핀냥 SVG 도형 데이터 (chat/prd.md 9.1, 목업 chat/mockup/index.html `pinyangSVG()` v2를 그대로 옮김).
 * 도형은 [태그, 속성] 묶음이고, 속성 값 '@이름'은 그릴 때 그 핀냥의 그라데이션 `url(#접두사-이름)`으로 바뀝니다.
 */
import type { BrowKind, EyeKind, Mouth } from './faces';

export type Shape = readonly [
  'path' | 'ellipse' | 'circle',
  Readonly<Record<string, string | number>>,
];

export const NV = '#0B1F4D';
const MOUTH_IN = '#B8405A';
const TONGUE = '#FF8FA6';
const r2 = (n: number) => Math.round(n * 100) / 100;

const line = { fill: 'none', stroke: NV, strokeWidth: 2.2, strokeLinecap: 'round' } as const;

export const MOUTH_SHAPES: Readonly<Record<Mouth, readonly Shape[]>> = {
  closed: [
    [
      'path',
      {
        ...line,
        d: 'M100 105.5 V108.5 M91 108.5 Q95.5 113.5 100 108.5 Q104.5 113.5 109 108.5',
        strokeLinejoin: 'round',
      },
    ],
  ],
  small: [
    [
      'ellipse',
      { cx: 100, cy: 111.5, rx: 4.6, ry: 3.6, fill: MOUTH_IN, stroke: NV, strokeWidth: 2 },
    ],
    ['ellipse', { cx: 100, cy: 113, rx: 2.6, ry: 1.4, fill: TONGUE }],
  ],
  wide: [
    [
      'path',
      {
        d: 'M90 107.5 Q100 125 110 107.5 Q100 110.5 90 107.5Z',
        fill: MOUTH_IN,
        stroke: NV,
        strokeWidth: 2.2,
        strokeLinejoin: 'round',
      },
    ],
    ['path', { d: 'M94.5 114.5 Q100 111 105.5 114.5 Q100 117 94.5 114.5Z', fill: TONGUE }],
  ],
  o: [
    [
      'ellipse',
      { cx: 100, cy: 113, rx: 5.2, ry: 6.4, fill: MOUTH_IN, stroke: NV, strokeWidth: 2.2 },
    ],
    ['ellipse', { cx: 100, cy: 116.2, rx: 3, ry: 1.8, fill: TONGUE }],
  ],
  yay: [
    [
      'path',
      {
        d: 'M87 106.5 Q100 129 113 106.5 Q100 110.5 87 106.5Z',
        fill: MOUTH_IN,
        stroke: NV,
        strokeWidth: 2.2,
        strokeLinejoin: 'round',
      },
    ],
    ['path', { d: 'M93 115.5 Q100 111 107 115.5 Q100 118.6 93 115.5Z', fill: TONGUE }],
  ],
  flat: [['path', { ...line, d: 'M100 105.5 V108.5 M93 111 Q100 109.5 107 111' }]],
  wobble: [
    [
      'path',
      {
        ...line,
        d: 'M100 105.5 V108 M90 112.5 L95 109.5 L100 112.5 L105 109.5 L110 112.5',
        strokeLinejoin: 'round',
      },
    ],
  ],
};

/** 눈 하나 (x = 84 왼쪽, 116 오른쪽) */
export function eyeShapes(x: number, e: EyeKind): Shape[] {
  if (e === 'happy') {
    return [
      [
        'path',
        {
          d: `M${x - 8} 93 Q${x} 81.5 ${x + 8} 93`,
          fill: 'none',
          stroke: NV,
          strokeWidth: 3.4,
          strokeLinecap: 'round',
        },
      ],
    ];
  }
  const rx = e === 'wide' ? 9 : e === 'sad' ? 6.8 : 7.6;
  const ry = e === 'wide' ? 10.6 : e === 'sad' ? 8 : 9.2;
  const cy = e === 'sad' ? 92.5 : 91;
  return [
    ['ellipse', { cx: x, cy, rx, ry, fill: '@eye' }],
    [
      'ellipse',
      {
        cx: x,
        cy: r2(cy + ry * 0.42),
        rx: r2(rx * 0.62),
        ry: r2(ry * 0.38),
        fill: '#4A7BE0',
        opacity: 0.55,
      },
    ],
    ['circle', { cx: r2(x + rx * 0.34), cy: r2(cy - ry * 0.4), r: r2(rx * 0.4), fill: '#fff' }],
    [
      'circle',
      {
        cx: r2(x - rx * 0.36),
        cy: r2(cy + ry * 0.36),
        r: r2(rx * 0.17),
        fill: '#fff',
        opacity: 0.9,
      },
    ],
  ];
}

const brow = { stroke: NV, strokeWidth: 2.6, fill: 'none', strokeLinecap: 'round' } as const;
export const BROW_SHAPES: Readonly<Record<BrowKind, readonly Shape[]>> = {
  none: [],
  sad: [['path', { ...brow, d: 'M75 78 Q82 73 90 74 M110 74 Q118 73 125 78' }]],
  tilt: [['path', { ...brow, d: 'M109 75 Q117 69.5 125 74' }]],
};

export const HOOD =
  'M100 20 C58 20 34 52 34 88 C34 126 80 152 100 186 C120 152 166 126 166 88 C166 52 142 20 100 20Z';
export const TAIL = 'M150 150 C176 150 184 132 182 112';

export const PAW_L = { cx: 64, cy: 134 };
export const PAW_R = { cx: 136, cy: 134 };
export const FACE_CIRCLE = { cx: 100, cy: 92, r: 44 };

export function pawShapes(cx: number, cy: number): Shape[] {
  return [
    ['circle', { cx, cy, r: 12, fill: '@paw', stroke: NV, strokeWidth: 2.3 }],
    [
      'path',
      {
        d: `M${cx - 3.6} ${cy + 4} v4.2 M${cx + 3.6} ${cy + 4} v4.2`,
        stroke: '#B9C4D8',
        strokeWidth: 1.6,
        strokeLinecap: 'round',
      },
    ],
  ];
}

export function footShapes(cx: number): Shape[] {
  return [
    ['ellipse', { cx, cy: 188, rx: 16, ry: 8.6, fill: '@paw', stroke: NV, strokeWidth: 2.3 }],
    [
      'path',
      {
        d: `M${cx - 5} 191.5 v3 M${cx + 5} 191.5 v3`,
        stroke: '#B9C4D8',
        strokeWidth: 1.6,
        strokeLinecap: 'round',
      },
    ],
  ];
}

/** 가슴 단추 3 (빨강·초록·노랑) */
export const BUTTONS: readonly Shape[] = (
  [
    [90, 150, '#E5533D', '#A8301E'],
    [100, 157, '#12A36B', '#0B6B46'],
    [110, 150, '#F2A516', '#B37708'],
  ] as const
).flatMap(([cx, cy, c, d]): Shape[] => [
  ['circle', { cx, cy, r: 4.8, fill: c, stroke: d, strokeWidth: 1.4 }],
  ['circle', { cx: cx - 1.5, cy: cy - 1.6, r: 1.4, fill: '#fff', opacity: 0.85 }],
]);

type Stop = readonly [offset: number, color: string, opacity?: number];
export type Gradient =
  | { kind: 'radial'; id: string; cx?: number; cy?: number; r?: number; stops: readonly Stop[] }
  | {
      kind: 'linear';
      id: string;
      x1: number;
      y1: number;
      x2: number;
      y2: number;
      stops: readonly Stop[];
    };

export const GRADIENTS: readonly Gradient[] = [
  {
    kind: 'radial',
    id: 'hood',
    cx: 0.36,
    cy: 0.26,
    r: 0.85,
    stops: [
      [0, '#5A93F5'],
      [0.5, '#1D5BD6'],
      [1, '#113B97'],
    ],
  },
  {
    kind: 'radial',
    id: 'face',
    cx: 0.42,
    cy: 0.36,
    r: 0.72,
    stops: [
      [0, '#FFF5EA'],
      [0.68, '#FFE2C6'],
      [1, '#F1C29C'],
    ],
  },
  {
    kind: 'linear',
    id: 'ear',
    x1: 0,
    y1: 0,
    x2: 0,
    y2: 1,
    stops: [
      [0, '#FFD0DA'],
      [1, '#F48DA6'],
    ],
  },
  {
    kind: 'radial',
    id: 'eye',
    cx: 0.4,
    cy: 0.3,
    r: 0.8,
    stops: [
      [0, '#2C4787'],
      [1, '#06112E'],
    ],
  },
  {
    kind: 'radial',
    id: 'nose',
    cx: 0.4,
    cy: 0.3,
    r: 0.8,
    stops: [
      [0, '#FFB8C6'],
      [1, '#E06F89'],
    ],
  },
  {
    kind: 'radial',
    id: 'paw',
    cx: 0.38,
    cy: 0.32,
    r: 0.8,
    stops: [
      [0, '#FFFFFF'],
      [0.7, '#F2F5FA'],
      [1, '#D3DCEA'],
    ],
  },
  {
    kind: 'linear',
    id: 'tail',
    x1: 0,
    y1: 1,
    x2: 1,
    y2: 0,
    stops: [
      [0, '#174BB2'],
      [1, '#4A85F0'],
    ],
  },
  {
    kind: 'radial',
    id: 'blush',
    stops: [
      [0, '#FF7F98', 0.9],
      [1, '#FF7F98', 0],
    ],
  },
  {
    kind: 'radial',
    id: 'shadow',
    stops: [
      [0, '#0B1F4D', 0.22],
      [1, '#0B1F4D', 0],
    ],
  },
];
