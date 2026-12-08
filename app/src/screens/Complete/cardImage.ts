/**
 * 완주 카드 → PNG (T6.24c). 화면의 카드 SVG를 그대로 직렬화해 2배(1440×1920) 캔버스에 그립니다.
 * - 이미지로 그리는 SVG는 페이지 CSS를 못 보므로 `var(--x, 대체값)`을 대체값으로 바꿔 둡니다.
 * - 실패(이미지 로드·캔버스 불가)는 reject → 화면이 실패 안내.
 */
import type { Lang } from '../../types';

const LOCALE: Record<Lang, string> = { en: 'en-US', ja: 'ja-JP', zh: 'zh-CN' };

/** 완주 시각 → 화면 언어 날짜 (Asia/Seoul, 계획 R1 M-05) */
export function completeDate(ms: number, lang: Lang): string {
  return new Intl.DateTimeFormat(LOCALE[lang], {
    timeZone: 'Asia/Seoul',
    year: 'numeric',
    month: 'long',
    day: 'numeric',
  }).format(ms);
}

export const CARD_W = 720;
export const CARD_H = 960;
export const CARD_SCALE = 2;

/**
 * `var(--name[, 대체값])` → 실제 값. 이미지로 그리는 SVG는 페이지 CSS를 못 보므로 미리 풀어 둡니다.
 * resolve가 빈 값을 주면 대체값, 둘 다 없으면 빈 문자열(속성 무시 → 기본값).
 */
export function inlineCssVars(svg: string, resolve: (name: string) => string = () => ''): string {
  return svg.replace(
    /var\(\s*(--[\w-]+)\s*(?:,\s*([^()]+?))?\s*\)/g,
    (_m, name: string, fb?: string) => resolve(name).trim() || fb?.trim() || '',
  );
}

export function serializeCard(el: SVGSVGElement): string {
  const clone = el.cloneNode(true) as SVGSVGElement;
  clone.setAttribute('xmlns', 'http://www.w3.org/2000/svg');
  clone.setAttribute('width', String(CARD_W));
  clone.setAttribute('height', String(CARD_H));
  clone.removeAttribute('style');
  clone.removeAttribute('class');
  const css = getComputedStyle(el);
  // 글꼴 스택의 작은따옴표는 속성값(큰따옴표) 안에서 그대로 쓸 수 있음
  return inlineCssVars(new XMLSerializer().serializeToString(clone), (n) =>
    css.getPropertyValue(n).replace(/"/g, "'"),
  );
}

function loadImage(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error('card image load failed'));
    img.src = src;
  });
}

/** 카드 SVG → PNG Blob (1440×1920) */
export async function cardToPng(el: SVGSVGElement): Promise<Blob> {
  const svgUrl = URL.createObjectURL(
    new Blob([serializeCard(el)], { type: 'image/svg+xml;charset=utf-8' }),
  );
  try {
    const img = await loadImage(svgUrl);
    const canvas = document.createElement('canvas');
    canvas.width = CARD_W * CARD_SCALE;
    canvas.height = CARD_H * CARD_SCALE;
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new Error('no 2d context');
    ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
    return await new Promise<Blob>((resolve, reject) =>
      canvas.toBlob((b) => (b ? resolve(b) : reject(new Error('toBlob failed'))), 'image/png'),
    );
  } finally {
    URL.revokeObjectURL(svgUrl);
  }
}
