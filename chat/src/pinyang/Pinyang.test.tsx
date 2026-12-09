import { render } from '@testing-library/react';
import { FACE_NAMES, FACES, MOUTHS } from './faces';
import { Pinyang } from './Pinyang';

const PARTS = [
  'whole',
  'bodyg',
  'ears',
  'eyes',
  'brows',
  'mouth',
  'paw-l',
  'paw-r',
  'tail',
  'foot-l',
  'foot-r',
  'fx',
];

/** 접두사(useId)를 지워 스냅샷이 렌더 순서에 흔들리지 않게 */
const norm = (html: string, prefix: string) => html.split(prefix).join('PY');

function prefixOf(svg: SVGSVGElement) {
  const id = svg.querySelector('defs [id]')!.id;
  return id.slice(0, id.lastIndexOf('-'));
}

describe('핀냥 SVG', () => {
  it('부위 그룹이 모두 있고 꾸밈 그림으로 숨김', () => {
    const { container } = render(<Pinyang />);
    const svg = container.querySelector('svg')!;
    expect(svg.getAttribute('aria-hidden')).toBe('true');
    expect(svg.getAttribute('focusable')).toBe('false');
    for (const p of PARTS) expect(svg.querySelectorAll(`g.${p}`), p).toHaveLength(1);
    expect(svg.querySelectorAll('.cheek')).toHaveLength(2);
    // 그림자는 whole 밖(점프해도 바닥에 남음)
    expect(svg.querySelector('.shadow')!.closest('.whole')).toBeNull();
    expect(svg.querySelector('.fx')!.closest('.whole')).toBeNull();
  });

  it.each(FACE_NAMES)('표정 %s 스냅샷', (face) => {
    const { container } = render(<Pinyang face={face} />);
    const svg = container.querySelector('svg')!;
    const p = prefixOf(svg);
    expect(svg.dataset.face).toBe(face);
    expect(svg.dataset.mouth).toBe(FACES[face].mouth);
    const pick = (sel: string) => norm(svg.querySelector(sel)!.innerHTML, p);
    expect({
      eyes: pick('.eyes'),
      brows: pick('.brows'),
      mouth: pick('.mouth'),
      cheek: svg.querySelector('.cheek')!.getAttribute('opacity'),
    }).toMatchSnapshot();
  });

  it.each(MOUTHS)('입 %s 스냅샷', (mouth) => {
    const { container } = render(<Pinyang mouth={mouth} />);
    const svg = container.querySelector('svg')!;
    expect(svg.dataset.mouth).toBe(mouth);
    expect(svg.querySelector('.mouth')!.innerHTML).toMatchSnapshot();
  });

  it('표정마다 눈·입이 다른 조합 (냠은 볼만 진함)', () => {
    const seen = new Map<string, string>();
    for (const face of FACE_NAMES) {
      const { container, unmount } = render(<Pinyang face={face} />);
      const svg = container.querySelector('svg')!;
      const p = prefixOf(svg);
      const key =
        ['.eyes', '.brows', '.mouth']
          .map((s) => norm(svg.querySelector(s)!.innerHTML, p))
          .join('|') + svg.querySelector('.cheek')!.getAttribute('opacity');
      expect(seen.get(key), `${face}와 ${seen.get(key)}가 같음`).toBeUndefined();
      seen.set(key, face);
      unmount();
    }
  });

  it('행동·효과는 data 속성으로', () => {
    const { container } = render(<Pinyang act="wave" fx="sparkle" />);
    const svg = container.querySelector('svg')!;
    expect(svg.dataset.act).toBe('wave');
    expect(svg.dataset.fx).toBe('sparkle');
  });

  it('한 화면에 둘을 그려도 그라데이션 id가 겹치지 않고, 모든 url(#…)이 자기 핀냥 안의 id를 가리킴', () => {
    const { container } = render(
      <>
        <Pinyang face="happy" />
        <Pinyang face="worry" />
      </>,
    );
    const svgs = [...container.querySelectorAll('svg')];
    expect(svgs).toHaveLength(2);
    const ids = svgs.flatMap((s) => [...s.querySelectorAll('[id]')].map((e) => e.id));
    expect(new Set(ids).size).toBe(ids.length);
    expect(ids.length).toBe(18);
    for (const s of svgs) {
      const own = new Set([...s.querySelectorAll('[id]')].map((e) => e.id));
      const refs = [...s.outerHTML.matchAll(/url\(#([^)]+)\)/g)].map((m) => m[1]);
      expect(refs.length).toBeGreaterThan(10);
      for (const r of refs) expect(own.has(r), r).toBe(true);
      for (const id of own) expect(id).toMatch(/^[A-Za-z][A-Za-z0-9_-]*$/);
    }
  });
});
