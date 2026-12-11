/**
 * 직원 대화 글 (chat/prd.md C7c, task CH6.2): 기록·바뀐 점을 손님 언어 또는 직원용 한국어로.
 * 직원 쪽 한국어는 STAFF_KO, 손님 쪽은 대본 표(ui)만 씁니다(자유 번역 없음).
 */
import type { Change, GuestAct, StaffAct, TalkEvent } from '../domain/talk';
import { fill, ui } from '../script';
import { STAFF_KO, type StaffKoKey } from '../script/ko';
import type { ContentMenuItem, ContentPlace } from '../shared/data';
import { textFor, type ChatLang } from '../shared/lang';
import { quantityPhrase } from '../shared/order';

export const ko = (key: StaffKoKey, vars?: Record<string, string | number>) =>
  fill(STAFF_KO[key], vars);

export function menuItem(place: ContentPlace, id: string): ContentMenuItem | undefined {
  return place.menu?.find((m) => m.id === id);
}

/** 손님 언어 메뉴 이름 (모르는 id면 id 그대로 — 값 검사를 거친 기록이라 보통 없음) */
export function itemName(lang: ChatLang, place: ContentPlace, id: string): string {
  const m = menuItem(place, id);
  return m ? textFor(lang, m.name, m.ko) : id;
}

export function itemKo(place: ContentPlace, id: string): string {
  return menuItem(place, id)?.ko ?? id;
}

/** 직원용 수량 말 ("두 개", "2인분") */
export function qtyKo(place: ContentPlace, id: string, n: number): string {
  const m = menuItem(place, id);
  return m ? quantityPhrase(n, m.counter).ko : `${n}`;
}

export const won = (n: number) => n.toLocaleString('en-US');

// ---- 손님 언어 ----

/** `qtyOf`: 그 응답이 묶인 버전의 수량(수량 질문에 씀) */
export function staffActText(
  lang: ChatLang,
  place: ContentPlace,
  act: StaffAct,
  qtyOf: (item: string) => number,
): string {
  switch (act.kind) {
    case 'ok':
      return ui(lang, 'staffOk');
    case 'sold': {
      const sold = ui(lang, 'staffSold', { item: itemName(lang, place, act.item) });
      if (!act.alt) return sold;
      const sep = lang === 'ja' || lang === 'zh' ? '' : ' ';
      return sold + sep + ui(lang, 'staffSuggest', { alt: itemName(lang, place, act.alt) });
    }
    case 'wait':
      return act.min === undefined
        ? ui(lang, 'staffWait')
        : ui(lang, 'staffWaitMin', { min: act.min });
    case 'pay':
      return act.won === undefined
        ? ui(lang, 'staffPay')
        : ui(lang, 'staffPayWon', { won: won(act.won) });
    case 'askQty':
      return ui(lang, 'staffAskQty', { item: itemName(lang, place, act.item), n: qtyOf(act.item) });
    case 'askTakeout':
      return ui(lang, 'staffAskTakeout');
  }
}

export function guestActText(lang: ChatLang, place: ContentPlace, act: GuestAct): string {
  switch (act.kind) {
    case 'remove':
      return ui(lang, 'actRemove', { item: itemName(lang, place, act.item) });
    case 'swap':
      return ui(lang, 'actSwap', {
        item: itemName(lang, place, act.item),
        alt: itemName(lang, place, act.alt),
      });
    case 'pickOther':
      return ui(lang, 'actPickOther', { item: itemName(lang, place, act.item) });
    case 'waitOk':
      return ui(lang, 'actWaitOk');
    case 'answerQty':
      return ui(lang, 'yesRight');
    case 'answerTakeout':
      return act.takeout ? ui(lang, 'takeout') : ui(lang, 'eatHere');
  }
}

export function changeText(lang: ChatLang, place: ContentPlace, c: Change): string {
  switch (c.t) {
    case 'add':
      return ui(lang, 'chgAdd', { item: itemName(lang, place, c.item), n: c.to });
    case 'remove':
      return ui(lang, 'chgRemove', { item: itemName(lang, place, c.item), n: c.from });
    case 'qty':
      return ui(lang, 'chgQty', { item: itemName(lang, place, c.item), from: c.from, to: c.to });
    case 'takeout':
      return c.to ? ui(lang, 'chgToGo') : ui(lang, 'chgEatHere');
  }
}

/** 기록 한 줄(손님 언어) */
export function eventText(
  lang: ChatLang,
  place: ContentPlace,
  e: TalkEvent,
  revQty: (rev: number, item: string) => number,
): string {
  if (e.by === 'staff') {
    const text = staffActText(lang, place, e.act, (item) => revQty(e.rev, item));
    return ui(lang, 'histStaff', { text });
  }
  return ui(lang, 'histYou', { text: guestActText(lang, place, e.act) });
}

// ---- 직원용 한국어 ----

export function staffActKo(place: ContentPlace, act: StaffAct): string {
  switch (act.kind) {
    case 'ok':
      return ko('actOk');
    case 'sold':
      return act.alt
        ? ko('actSuggest', { item: itemKo(place, act.item), alt: itemKo(place, act.alt) })
        : ko('actSold', { item: itemKo(place, act.item) });
    case 'wait':
      return act.min === undefined ? ko('actWait') : ko('actWaitMin', { min: act.min });
    case 'pay':
      return act.won === undefined ? ko('actPay') : ko('actPayWon', { won: won(act.won) });
    case 'askQty':
      return ko('actAskQty', { item: itemKo(place, act.item) });
    case 'askTakeout':
      return ko('actAskTakeout');
  }
}

export function guestActKo(place: ContentPlace, act: GuestAct): string {
  switch (act.kind) {
    case 'remove':
      return ko('gRemove', { item: itemKo(place, act.item) });
    case 'swap':
      return ko('gSwap', { item: itemKo(place, act.item), alt: itemKo(place, act.alt) });
    case 'pickOther':
      return ko('gPickOther', { item: itemKo(place, act.item) });
    case 'waitOk':
      return ko('gWaitOk');
    case 'answerQty':
      return ko('gAnsQty', { item: itemKo(place, act.item) });
    case 'answerTakeout':
      return act.takeout ? ko('gAnsToGo') : ko('gAnsEatHere');
  }
}

export function changeKo(place: ContentPlace, c: Change): string {
  switch (c.t) {
    case 'add':
      return ko('chgAdd', { item: itemKo(place, c.item), q: qtyKo(place, c.item, c.to) });
    case 'remove':
      return ko('chgRemove', { item: itemKo(place, c.item), q: qtyKo(place, c.item, c.from) });
    case 'qty':
      return ko('chgQty', {
        item: itemKo(place, c.item),
        from: qtyKo(place, c.item, c.from),
        to: qtyKo(place, c.item, c.to),
      });
    case 'takeout':
      return c.to ? ko('chgToGo') : ko('chgEatHere');
  }
}

/** 손님 답(질문에 대한)을 직원용 한국어로 */
export function answerKo(
  place: ContentPlace,
  act: GuestAct,
  qtyOf: (item: string) => number,
): string {
  if (act.kind === 'answerQty')
    return ko('ansQty', {
      item: itemKo(place, act.item),
      q: qtyKo(place, act.item, qtyOf(act.item)),
    });
  if (act.kind === 'answerTakeout') return act.takeout ? ko('ansToGo') : ko('ansEatHere');
  return guestActKo(place, act);
}
