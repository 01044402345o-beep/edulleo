/**
 * 핀냥 (chat/prd.md 9.1~9.4, task CH1.1) — 목업 `pinyangSVG()` v2를 React로.
 * 부위 그룹 이름은 목업·PRD와 같음: whole·bodyg·ears·eyes·brows·mouth·cheek·paw-l/r·tail·foot-l/r·fx·shadow.
 * 그라데이션 id는 `useId`로 핀냥마다 다르게(한 화면에 둘 이상 그려도 겹치지 않음).
 * 꾸밈 그림이라 `aria-hidden` — 핀냥이 하는 말은 늘 자막 글로 전달합니다.
 * 행동·효과(`act`·`fx`)는 data 속성으로만 받고, 움직임은 pinyang.css가 맡습니다(CH1.2).
 *
 * 3D (task CV3.2): `Pinyang`은 먼저 2D SVG를 그리고, 3D 조각(three)을 따로 불러 첫 3D 그림이 준비되면
 * 같은 상자에서 3D 캔버스로 바꿉니다. 효과(반짝·?·하트·땀·소리)는 2D SVG의 효과 층을 캔버스 위에 겹쳐 보입니다.
 * WebGL 없음·초기화/첫 그리기 실패·연결 끊김·시험 환경(jsdom)·저사양이면 2D 그대로(three/host.ts).
 */
import {
  createElement,
  useEffect,
  useEffectEvent,
  useId,
  useLayoutEffect,
  useRef,
  useState,
  type CSSProperties,
} from 'react';
import { FACES, type Face, type Mouth } from './faces';
import {
  BROW_SHAPES,
  BUTTONS,
  eyeShapes,
  footShapes,
  GRADIENTS,
  HOOD,
  MOUTH_SHAPES,
  NV,
  PAW_L,
  PAW_R,
  pawShapes,
  TAIL,
  type Shape,
} from './parts';
import './pinyang.css';
import { acquire, can3D, isOwner, loadView, markBroken, release } from './three/host';
import { ACT_3D } from './three/mapping';
import type { View, ViewState } from './three/scene';
import { useReducedMotion } from './usePinyang';

export type PinyangProps = {
  face?: Face;
  /** 말하는 동안 입 순서(9.4)가 표정의 입을 덮어씀 */
  mouth?: Mouth;
  act?: string;
  fx?: string;
  /** 바뀔 때마다 같은 행동도 처음부터 다시 (CH1.2) */
  actKey?: number;
  /** 움직임 줄이기. 주지 않으면 기기 설정(prefers-reduced-motion)을 따름 */
  reduce?: boolean;
  /** 화면이 숨겨지면 움직임 멈춤 */
  paused?: boolean;
  className?: string;
  style?: CSSProperties;
};

/** useId 값(':r0:'·'«r0»' 등)을 url(#…)에 안전한 글자로 */
const safeId = (raw: string) => 'py' + raw.replace(/[^A-Za-z0-9_-]/g, '');

/** 2D SVG 핀냥 (3D를 못 쓰면 이것만, 3D일 때는 효과 겹침용으로 함께 그림) */
export function PinyangSvg({
  face = 'idle',
  mouth,
  act = 'none',
  fx = 'none',
  actKey = 0,
  reduce,
  paused = false,
  className,
  style,
}: PinyangProps) {
  const p = safeId(useId());
  const mediaReduce = useReducedMotion();
  const reduced = reduce ?? mediaReduce;
  const svg = useRef<SVGSVGElement>(null);
  // 새 행동(같은 이름이어도): data-act·data-fx를 잠깐 none으로 → 강제 배치 → 되돌려 CSS 애니메이션을 처음부터
  useLayoutEffect(() => {
    const el = svg.current;
    if (!el || actKey === 0) return;
    const a = el.getAttribute('data-act');
    const f = el.getAttribute('data-fx');
    el.setAttribute('data-act', 'none');
    el.setAttribute('data-fx', 'none');
    void el.getBoundingClientRect();
    if (a !== null) el.setAttribute('data-act', a);
    if (f !== null) el.setAttribute('data-fx', f);
  }, [actKey]);
  const u = (name: string) => `url(#${p}-${name})`;
  const draw = (shapes: readonly Shape[], keyPrefix = '') =>
    shapes.map(([tag, attrs], i) => {
      const props: Record<string, string | number> = { key: keyPrefix + i };
      for (const [k, v] of Object.entries(attrs))
        props[k] = typeof v === 'string' && v.startsWith('@') ? u(v.slice(1)) : v;
      return createElement(tag, props);
    });

  const F = FACES[face];
  const m = mouth ?? F.mouth;
  const cheekOpacity = F.blush ? 1 : 0.75;

  return (
    <svg
      ref={svg}
      className={className ? `pinyang ${className}` : 'pinyang'}
      style={style}
      viewBox="20 0 180 206"
      aria-hidden="true"
      focusable="false"
      data-face={face}
      data-mouth={m}
      data-act={act}
      data-fx={fx}
      data-reduce={reduced ? 'true' : 'false'}
      data-paused={paused ? 'true' : 'false'}
    >
      <defs>
        {GRADIENTS.map((g) => {
          const stops = g.stops.map(([offset, color, opacity], i) => (
            <stop key={i} offset={offset} stopColor={color} stopOpacity={opacity} />
          ));
          return g.kind === 'radial' ? (
            <radialGradient key={g.id} id={`${p}-${g.id}`} cx={g.cx} cy={g.cy} r={g.r}>
              {stops}
            </radialGradient>
          ) : (
            <linearGradient key={g.id} id={`${p}-${g.id}`} x1={g.x1} y1={g.y1} x2={g.x2} y2={g.y2}>
              {stops}
            </linearGradient>
          );
        })}
      </defs>
      <ellipse className="shadow" cx="100" cy="196" rx="50" ry="7.5" fill={u('shadow')} />
      <g className="whole part">
        <g className="tail part">
          <path d={TAIL} fill="none" stroke={NV} strokeWidth="16" strokeLinecap="round" />
          <path d={TAIL} fill="none" stroke={u('tail')} strokeWidth="11" strokeLinecap="round" />
          <path
            d="M156 146 C172 145 178 132 178 118"
            fill="none"
            stroke="#fff"
            strokeOpacity=".35"
            strokeWidth="2.6"
            strokeLinecap="round"
          />
        </g>
        <g className="foot-l part">{draw(footShapes(87))}</g>
        <g className="foot-r part">{draw(footShapes(113))}</g>
        <g className="bodyg part">
          <g className="ears part">
            <path
              d="M47 58 L53 4 L90 32Z"
              fill={u('hood')}
              stroke={NV}
              strokeWidth="2.3"
              strokeLinejoin="round"
            />
            <path
              d="M153 58 L147 4 L110 32Z"
              fill={u('hood')}
              stroke={NV}
              strokeWidth="2.3"
              strokeLinejoin="round"
            />
            <path d="M56 44 L58 15 L80 31Z" fill={u('ear')} />
            <path d="M144 44 L142 15 L120 31Z" fill={u('ear')} />
            <path
              d="M61.5 31 L62.5 22 M138.5 31 L137.5 22"
              stroke="#fff"
              strokeOpacity=".7"
              strokeWidth="1.4"
              strokeLinecap="round"
            />
          </g>
          <path d={HOOD} fill={u('hood')} stroke={NV} strokeWidth="2.5" />
          <path
            d={HOOD}
            transform="translate(9 9.5) scale(.91)"
            fill="none"
            stroke="#fff"
            strokeOpacity=".38"
            strokeWidth="1.4"
            strokeDasharray="4 5"
            strokeLinecap="round"
          />
          <path
            d="M50 74 Q56 44 86 32"
            fill="none"
            stroke="#fff"
            strokeOpacity=".32"
            strokeWidth="6"
            strokeLinecap="round"
          />
          <circle
            cx="100"
            cy="92"
            r="47.5"
            fill="none"
            stroke="#0D338A"
            strokeOpacity=".55"
            strokeWidth="5"
          />
          <circle cx="100" cy="92" r="44" fill={u('face')} stroke={NV} strokeWidth="2" />
          <path
            d="M92 49.5 Q96 55 100 50 Q104 55 108 49.5"
            fill="none"
            stroke="#E2B48D"
            strokeWidth="1.6"
            strokeLinecap="round"
          />
          <ellipse
            className="cheek"
            cx="71"
            cy="105"
            rx="9"
            ry="6.5"
            fill={u('blush')}
            opacity={cheekOpacity}
          />
          <ellipse
            className="cheek"
            cx="129"
            cy="105"
            rx="9"
            ry="6.5"
            fill={u('blush')}
            opacity={cheekOpacity}
          />
          <path
            d="M57 98.5 Q66 98.5 74 101.5 M57 109.5 Q66 107.5 74 107 M143 98.5 Q134 98.5 126 101.5 M143 109.5 Q134 107.5 126 107"
            fill="none"
            stroke="#B48F70"
            strokeWidth="1.5"
            strokeLinecap="round"
          />
          <g className="brows">{draw(BROW_SHAPES[F.brow])}</g>
          <g className="eyes part">
            {draw(eyeShapes(84, F.eye), 'l')}
            {draw(eyeShapes(116, F.eye), 'r')}
          </g>
          <path
            d="M95 100.5 Q100 98 105 100.5 Q104.5 104 100 105.8 Q95.5 104 95 100.5Z"
            fill={u('nose')}
            stroke="#C25A74"
            strokeWidth=".8"
          />
          <ellipse cx="98.4" cy="100.8" rx="1.8" ry="1" fill="#fff" opacity=".8" />
          <g className="mouth">{draw(MOUTH_SHAPES[m])}</g>
          {draw(BUTTONS)}
        </g>
        <g className="paw-l part">{draw(pawShapes(PAW_L.cx, PAW_L.cy))}</g>
        <g className="paw-r part">{draw(pawShapes(PAW_R.cx, PAW_R.cy))}</g>
      </g>
      <g className="fx">
        <g className="sparkle">
          <path
            d="M168 30 l4 10 10 4 -10 4 -4 10 -4 -10 -10 -4 10 -4Z"
            fill="#FFB21A"
            stroke="#C98400"
            strokeWidth="1"
          />
          <path
            d="M36 22 l3 7 7 3 -7 3 -3 7 -3 -7 -7 -3 7 -3Z"
            fill="#FFB21A"
            stroke="#C98400"
            strokeWidth="1"
          />
        </g>
        <g className="q">
          <text x="160" y="40" fontSize="34" fontWeight="700" fill={NV} fontFamily="system-ui">
            ?
          </text>
        </g>
        <g className="sweat">
          <path d="M150 54 q6 10 0 14 q-6 -4 0 -14Z" fill="#7FB3FF" stroke={NV} strokeWidth="1.5" />
          <ellipse cx="148.6" cy="63" rx="1.2" ry="2" fill="#fff" opacity=".8" />
        </g>
        <g className="heart">
          <path
            d="M170 38 c-4 -8 -14 -4 -10 4 l10 10 10 -10 c4 -8 -6 -12 -10 -4Z"
            fill="#E5533D"
            stroke="#A8301E"
            strokeWidth="1"
          />
        </g>
        <g className="sound">
          <path
            d="M28 70 q-8 10 0 20 M18 64 q-12 16 0 32"
            fill="none"
            stroke={NV}
            strokeWidth="2.6"
            strokeLinecap="round"
          />
          <path
            d="M172 70 q8 10 0 20 M182 64 q12 16 0 32"
            fill="none"
            stroke={NV}
            strokeWidth="2.6"
            strokeLinecap="round"
          />
        </g>
      </g>
    </svg>
  );
}

type Mode = '2d' | 'wait' | '3d';

/** 핀냥. 3D를 쓸 수 있으면 3D로 바꾸고, 아니면 2D SVG (props는 같음) */
export function Pinyang(props: PinyangProps) {
  const [mode, setMode] = useState<Mode>(() => (can3D() ? 'wait' : '2d'));
  if (mode === '2d') return <PinyangSvg {...props} />;
  return (
    <Pinyang3D
      {...props}
      ready={mode === '3d'}
      onReady={() => setMode('3d')}
      onFail={() => setMode('2d')}
    />
  );
}

function Pinyang3D({
  ready,
  onReady,
  onFail,
  ...props
}: PinyangProps & { ready: boolean; onReady(): void; onFail(): void }) {
  const { face = 'idle', mouth, act = 'none', actKey = 0, reduce, paused = false } = props;
  const mediaReduce = useReducedMotion();
  const state: ViewState = {
    face,
    mouth,
    // 알려지지 않은 act 이름은 2D처럼 가만히로
    act: Object.hasOwn(ACT_3D, act) ? (act as ViewState['act']) : 'none',
    actKey,
    reduce: reduce ?? mediaReduce,
    paused,
  };
  const host = useRef<HTMLDivElement>(null);
  const view = useRef<View | null>(null);
  const latest = useRef(state);
  useLayoutEffect(() => {
    latest.current = state;
    view.current?.update(state);
  });
  const ok = useEffectEvent(() => onReady());
  const fail = useEffectEvent(() => onFail());
  useEffect(() => {
    const lease = acquire();
    if (!lease) {
      fail();
      return;
    }
    let alive = true;
    const lost = () => {
      if (!alive) return;
      markBroken();
      fail();
    };
    loadView()
      .then((v) => {
        const el = host.current;
        if (!alive || !el || !isOwner(lease)) return;
        view.current = v;
        const first = v.attach(el, lost);
        v.update(latest.current);
        return first.then(() => {
          if (alive) ok();
        });
      })
      .catch((e: unknown) => {
        if (!alive) return;
        console.warn('3D 핀냥을 쓸 수 없어 2D로 보여 줍니다:', e);
        markBroken();
        fail();
      });
    return () => {
      alive = false;
      view.current?.detach();
      view.current = null;
      release(lease);
    };
  }, []);
  const { className, style, ...svgProps } = props;
  return (
    <div
      className={className ? `py-box ${className}` : 'py-box'}
      style={style}
      data-mode={ready ? '3d' : 'wait'}
      aria-hidden="true"
    >
      <div ref={host} className="py-gl" />
      <PinyangSvg {...svgProps} />
    </div>
  );
}
