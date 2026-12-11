/**
 * 접근성 자동 측정 (chat/prd.md 11장, task CH4.2). a11y.spec.ts가 화면마다 부릅니다.
 * - 누르는 영역: 보이는 button·a[href]·[role=button]·[tabindex=0]가 44×44 이상(원래 값으로 비교), .ans 높이 56 이상.
 * - 초점을 받는데 aria-hidden 안이면 문제.
 * - 접근 이름: aria-labelledby(가리키는 요소가 있어야) → aria-label → 글(aria-hidden·display:none 자식 제외)
 *   → img alt → title. 비면 문제.
 * - 글자 대비 4.5:1: 글자색 알파 × 요소·조상 opacity를 실제 바탕색(조상으로 올라가며 겹침, 맨 아래 흰색) 위에 합성.
 *   빼는 것: 화면에 안 보이는 것(크기 0·visibility hidden·.sr-only), 사용 중지된 버튼, 그림(SVG) 속 글.
 *   aria-hidden은 "스크린리더에서 숨김"일 뿐 눈에는 보이므로 대비·크기에서 빼지 않음.
 * - 핀냥 그림은 aria-hidden, 자리 상자에 그림 밖 글 없음. 자막 aria-live=polite.
 * - <html lang> = 고른 언어, 다른 언어 화면 속 한글은 lang="ko" 안.
 */
import type { Page } from '@playwright/test';

export async function audit(page: Page, htmlLang: string): Promise<string[]> {
  return page.evaluate((htmlLang) => {
    const out: string[] = [];
    const short = (el: Element) =>
      `${el.tagName.toLowerCase()}${typeof el.className === 'string' && el.className ? '.' + el.className.split(' ')[0] : ''}「${(el.textContent ?? '').trim().slice(0, 18)}」`;
    const shown = (el: Element) => {
      const r = el.getBoundingClientRect();
      const cs = getComputedStyle(el);
      return r.width > 0 && r.height > 0 && cs.visibility !== 'hidden' && !el.closest('.sr-only');
    };
    const ariaHidden = (el: Element) => !!el.closest('[aria-hidden="true"]');

    // 접근 이름 (간단 계산)
    const textName = (root: Element): string => {
      let s = '';
      for (const n of root.childNodes) {
        if (n.nodeType === 3) {
          if (getComputedStyle(root).visibility !== 'hidden') s += n.textContent ?? '';
        } else if (n instanceof Element) {
          if (n.getAttribute('aria-hidden') === 'true') continue;
          const cs = getComputedStyle(n);
          if (cs.display === 'none') continue;
          // visibility:hidden인 요소의 글은 이름이 아님(안에서 visible로 되살린 자식은 따로 봄)
          if (cs.visibility === 'hidden') {
            s += textName(n);
            continue;
          }
          if (n instanceof HTMLImageElement) s += n.alt;
          else s += n.getAttribute('aria-label') ?? textName(n);
        }
      }
      return s;
    };
    const accName = (el: Element): string => {
      const ids = el.getAttribute('aria-labelledby');
      if (ids) {
        const t = ids
          .split(/\s+/)
          .map((id) => document.getElementById(id))
          .filter(Boolean)
          .map((e) => textName(e!))
          .join(' ')
          .trim();
        if (t) return t;
      }
      const label = el.getAttribute('aria-label')?.trim();
      if (label) return label;
      const t = textName(el).trim();
      if (t) return t;
      return el.getAttribute('title')?.trim() ?? '';
    };

    // 1) 누르는 영역·이름
    for (const el of document.querySelectorAll<HTMLElement>(
      'button, a[href], [role="button"], [tabindex="0"]',
    )) {
      if (!shown(el)) continue;
      const r = el.getBoundingClientRect();
      if (r.width < 44 || r.height < 44)
        out.push(`작은 영역 ${r.width.toFixed(1)}×${r.height.toFixed(1)}: ${short(el)}`);
      if (el.classList.contains('ans') && r.height < 56)
        out.push(`답 버튼 높이 ${r.height.toFixed(1)}: ${short(el)}`);
      const focusable = !(el as HTMLButtonElement).disabled && el.tabIndex >= 0;
      if (focusable && ariaHidden(el)) out.push(`초점 받는데 aria-hidden: ${short(el)}`);
      if (!accName(el)) out.push(`이름 없음: ${short(el)}`);
    }

    // 2) 글자 대비
    const rgba = (s: string) => {
      const m = s.match(/rgba?\(([^)]+)\)/);
      if (!m) return null;
      const [r, g, b, a = '1'] = m[1].split(/[ ,/]+/).filter(Boolean);
      return [Number(r), Number(g), Number(b), Number(a)];
    };
    const lum = ([r, g, b]: number[]) => {
      const f = (c: number) => {
        const s = c / 255;
        return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
      };
      return 0.2126 * f(r) + 0.7152 * f(g) + 0.0722 * f(b);
    };
    const over = (top: number[], a: number, under: number[]) =>
      under.map((v, i) => top[i] * a + v * (1 - a));
    /** 요소 안(투명도 적용 전)의 바탕색: 자기 바탕을 부모 안 바탕 위에 겹침. 맨 아래는 흰색 */
    const localBg = (e: Element | null): number[] => {
      if (!e) return [255, 255, 255];
      const under = localBg(e.parentElement);
      const c = rgba(getComputedStyle(e).backgroundColor);
      return c && c[3] > 0 ? over(c, c[3], under) : under;
    };
    /** 요소 안에서 칠한 색이 화면에 나오는 색: 요소부터 위로 opacity마다 부모 바탕과 섞음.
     *  글자와 바탕을 같은 층으로 함께 섞어야 조상 opacity가 대비를 줄이는 것을 잼 */
    const onScreen = (e: Element | null, x: number[]): number[] => {
      if (!e) return x;
      const o = Number(getComputedStyle(e).opacity);
      const y = o < 1 ? over(x, o, localBg(e.parentElement)) : x;
      return onScreen(e.parentElement, y);
    };
    const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
    const seen = new Set<Element>();
    for (let n = walker.nextNode(); n; n = walker.nextNode()) {
      const el = n.parentElement;
      if (!el || seen.has(el) || !(n.textContent ?? '').trim()) continue;
      seen.add(el);
      if (!shown(el) || el.closest('button:disabled') || el.closest('svg')) continue;
      const fg = rgba(getComputedStyle(el).color);
      if (!fg) continue;
      const inBg = localBg(el);
      const text = onScreen(el, over(fg, fg[3], inBg));
      const bg = onScreen(el, inBg);
      const [hi, lo] = [lum(text), lum(bg)].sort((x, y) => y - x);
      const ratio = (hi + 0.05) / (lo + 0.05);
      if (ratio < 4.5) out.push(`대비 ${ratio.toFixed(2)}: ${short(el)}`);
    }

    // 3) 핀냥·자막·lang
    for (const slot of document.querySelectorAll('.py-slot'))
      for (const t of slot.querySelectorAll(':not(svg, svg *)'))
        if ([...t.childNodes].some((c) => c.nodeType === 3 && (c.textContent ?? '').trim()))
          out.push('핀냥 자리에 그림 밖 글이 있음');
    for (const p of document.querySelectorAll('.py-slot svg'))
      if (!p.closest('[aria-hidden="true"]')) out.push('핀냥이 aria-hidden이 아님');
    const live = document.querySelector('.bubble');
    if (live && live.getAttribute('aria-live') !== 'polite')
      out.push('자막 aria-live가 polite가 아님');
    if (document.documentElement.lang !== htmlLang)
      out.push(`html lang ${document.documentElement.lang} ≠ ${htmlLang}`);
    if (htmlLang !== 'ko') {
      const w2 = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
      for (let n = w2.nextNode(); n; n = w2.nextNode()) {
        const el = n.parentElement;
        if (!el || !/[가-힣]/.test(n.textContent ?? '') || !shown(el)) continue;
        if (el.closest('[lang]')?.getAttribute('lang') !== 'ko')
          out.push(`한글에 lang="ko" 없음: ${short(el)}`);
      }
    }
    return [...new Set(out)];
  }, htmlLang);
}

/** 글자 200%(zoom 2)에서: 가로 넘침·화면 밖, 말풍선 말고 세로 잘림, 영역끼리 겹침 */
export async function zoomProblems(page: Page): Promise<string[]> {
  await page.evaluate(() => document.documentElement.style.setProperty('zoom', '2'));
  await page.waitForTimeout(300);
  const out = await page.evaluate(() => {
    const res: string[] = [];
    const vw = document.documentElement.clientWidth;
    if (document.documentElement.scrollWidth > vw + 1)
      res.push(`페이지 가로 스크롤 ${document.documentElement.scrollWidth} > ${vw}`);
    for (const el of document.querySelectorAll<HTMLElement>(
      'button, a.ans, .bubble, .bubble-text, .pill, .menu-card, .okcard, .staff-line, .staff-scroll, .course-card, .stop-btn, .menu-info',
    )) {
      const r = el.getBoundingClientRect();
      if (r.width === 0) continue;
      const name = (el.textContent ?? '').trim().slice(0, 30) || el.className;
      if (el.scrollWidth > el.clientWidth + 1) res.push(`가로 넘침: ${name}`);
      if (r.left < -1 || r.right > vw + 1) res.push(`화면 밖: ${name}`);
      // 넘친 내용: 스크롤로 볼 수 있으면(auto·scroll) 말풍선·직원 문장 영역만 허용(PRD 11장),
      // hidden·clip이면 어디서든 잘림
      const oy = getComputedStyle(el).overflowY;
      if (el.scrollHeight > el.clientHeight + 1 && oy !== 'visible') {
        const scrolls = oy === 'auto' || oy === 'scroll';
        const allowed = el.matches('.bubble, .bubble-text, .staff-scroll');
        if (!scrolls || !allowed) res.push(`세로 잘림(${oy}): ${name}`);
      }
      // 조상이 hidden·clip으로 자르는 경우를 축(가로·세로)마다 바깥 조상까지 봄.
      // 그 축이 스크롤(auto·scroll)인 조상을 만나면 그 축은 스크롤로 볼 수 있으니 거기서 멈춤
      let checkX = true;
      let checkY = true;
      for (let a = el.parentElement; a && (checkX || checkY); a = a.parentElement) {
        const cs = getComputedStyle(a);
        const ar = a.getBoundingClientRect();
        for (const [axis, ov] of [
          ['x', cs.overflowX],
          ['y', cs.overflowY],
        ] as const) {
          if (axis === 'x' ? !checkX : !checkY) continue;
          if (ov === 'auto' || ov === 'scroll') {
            if (axis === 'x') checkX = false;
            else checkY = false;
          } else if (ov === 'hidden' || ov === 'clip') {
            const cut =
              axis === 'x'
                ? r.left < ar.left - 1 || r.right > ar.right + 1
                : r.top < ar.top - 1 || r.bottom > ar.bottom + 1;
            if (cut) res.push(`조상에 잘림(${axis}): ${name}`);
          }
        }
      }
    }
    const sel = ['.top', '.answers', '.mic-wrap', '.bubble', '.ctrl', '.py-slot'];
    const boxes = sel.flatMap((s) =>
      [...document.querySelectorAll<HTMLElement>(s)]
        .map((el) => ({ s, r: el.getBoundingClientRect() }))
        .filter((b) => b.r.width > 0 && b.r.height > 0),
    );
    for (let i = 0; i < boxes.length; i++)
      for (let j = i + 1; j < boxes.length; j++) {
        const a = boxes[i].r;
        const b = boxes[j].r;
        const w = Math.min(a.right, b.right) - Math.max(a.left, b.left);
        const h = Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top);
        if (w > 1 && h > 1) res.push(`겹침: ${boxes[i].s} × ${boxes[j].s}`);
      }
    return res;
  });
  await page.evaluate(() => document.documentElement.style.removeProperty('zoom'));
  return out;
}
