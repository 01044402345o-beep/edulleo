/**
 * 직원 대화 모델 (chat/prd.md C7c, task CH6.2). 순수 함수만 — 저장은 store/talkStore.ts.
 * - 주문 버전(Snapshot): 직원 화면이 열릴 때 보여 준 주문. 직원 응답은 늘 이 버전에 묶입니다.
 * - 기록(TalkEvent): 직원 응답·손님 행동. 번호(id)는 1부터 늘어나며 다시 쓰지 않습니다.
 * - 품절 목록은 기록에서 다시 계산합니다(응답 고치기로 지워지면 함께 풀림).
 */

/** 주문 버전: 메뉴 id → 수량(1~9), 포장 여부 */
export type Snapshot = {
  readonly qty: Readonly<Record<string, number>>;
  readonly takeout: boolean;
};

/** 직원 응답 (정형만: 자유 입력 없음) */
export type StaffAct =
  | { readonly kind: 'ok' }
  | { readonly kind: 'sold'; readonly item: string; readonly alt?: string }
  | { readonly kind: 'wait'; readonly min?: number }
  | { readonly kind: 'pay'; readonly won?: number }
  | { readonly kind: 'askQty'; readonly item: string }
  | { readonly kind: 'askTakeout' };

/** 손님 행동 */
export type GuestAct =
  | { readonly kind: 'remove'; readonly item: string }
  | { readonly kind: 'swap'; readonly item: string; readonly alt: string }
  | { readonly kind: 'pickOther'; readonly item: string }
  | { readonly kind: 'waitOk' }
  | { readonly kind: 'answerQty'; readonly item: string }
  | { readonly kind: 'answerTakeout'; readonly takeout: boolean };

export type TalkEvent =
  | { readonly id: number; readonly rev: number; readonly by: 'staff'; readonly act: StaffAct }
  | {
      readonly id: number;
      readonly rev: number;
      readonly by: 'guest';
      readonly act: GuestAct;
      /** 응답한 직원 기록 번호 */
      readonly replyTo: number;
    };

export type Talk = {
  /** 대화 식별자(대화마다 새로 — 옛 기록 state가 새 대화 응답을 가리키지 않게) */
  readonly tid: string;
  readonly placeId: string;
  /** 마지막으로 발급한 기록 번호(지운 번호도 다시 쓰지 않음) */
  readonly seq: number;
  /** revs[i] = 버전 i+1 */
  readonly revs: readonly Snapshot[];
  readonly events: readonly TalkEvent[];
};

/** 기다리는 시간 선택지(분) */
export const WAIT_MINUTES = [5, 10, 15, 20, 30] as const;
export const WON_MAX = 9_999_999;

export const isWaitMin = (n: unknown): n is number =>
  typeof n === 'number' && (WAIT_MINUTES as readonly number[]).includes(n);
export const isWon = (n: unknown): n is number =>
  typeof n === 'number' && Number.isInteger(n) && n >= 1 && n <= WON_MAX;

const newTid = () => `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 8)}`;

export function newTalk(placeId: string, tid: string = newTid()): Talk {
  return { tid, placeId, seq: 0, revs: [], events: [] };
}

/** 장바구니 → 버전 (수량 0 줄은 뺌) */
export function snapshotOf(qty: Readonly<Record<string, number>>, takeout: boolean): Snapshot {
  const out: Record<string, number> = {};
  for (const [k, v] of Object.entries(qty)) if (v > 0) out[k] = v;
  return { qty: out, takeout };
}

export function sameSnapshot(a: Snapshot, b: Snapshot): boolean {
  if (a.takeout !== b.takeout) return false;
  const ka = Object.keys(a.qty);
  if (ka.length !== Object.keys(b.qty).length) return false;
  return ka.every((k) => a.qty[k] === b.qty[k]);
}

export type Change =
  | { readonly t: 'add'; readonly item: string; readonly to: number }
  | { readonly t: 'remove'; readonly item: string; readonly from: number }
  | { readonly t: 'qty'; readonly item: string; readonly from: number; readonly to: number }
  | { readonly t: 'takeout'; readonly to: boolean };

/** 두 버전의 차이. 메뉴 순서(`order`)대로, 포장 변화는 맨 끝 */
export function diffSnapshots(a: Snapshot, b: Snapshot, order: readonly string[]): Change[] {
  const out: Change[] = [];
  const ids = [
    ...order,
    ...[...Object.keys(a.qty), ...Object.keys(b.qty)].filter((k) => !order.includes(k)),
  ];
  const seen = new Set<string>();
  for (const item of ids) {
    if (seen.has(item)) continue;
    seen.add(item);
    const x = a.qty[item] ?? 0;
    const y = b.qty[item] ?? 0;
    if (x === y) continue;
    if (x === 0) out.push({ t: 'add', item, to: y });
    else if (y === 0) out.push({ t: 'remove', item, from: x });
    else out.push({ t: 'qty', item, from: x, to: y });
  }
  if (a.takeout !== b.takeout) out.push({ t: 'takeout', to: b.takeout });
  return out;
}

const nextId = (talk: Talk) => talk.seq + 1;

/** 버전 번호 찾기: 마지막 버전과 같으면 그 번호, 아니면 새 버전 */
function revFor(talk: Talk, snap: Snapshot): { talk: Talk; rev: number } {
  const last = talk.revs.at(-1);
  if (last && sameSnapshot(last, snap)) return { talk, rev: talk.revs.length };
  return { talk: { ...talk, revs: [...talk.revs, snap] }, rev: talk.revs.length + 1 };
}

/** 응답 대상이 그 버전에 있는지 등 값 검사 */
export function validStaffAct(act: StaffAct, snap: Snapshot, menuIds: readonly string[]): boolean {
  switch (act.kind) {
    case 'ok':
    case 'askTakeout':
      return true;
    case 'wait':
      return act.min === undefined || isWaitMin(act.min);
    case 'pay':
      return act.won === undefined || isWon(act.won);
    case 'askQty':
      return (snap.qty[act.item] ?? 0) > 0;
    case 'sold':
      return (
        (snap.qty[act.item] ?? 0) > 0 &&
        (act.alt === undefined || (act.alt !== act.item && menuIds.includes(act.alt)))
      );
  }
}

/**
 * 직원 응답을 기록합니다. `shown`은 직원 화면이 열릴 때 고정한 주문.
 * 값이 틀리면 null(아무것도 바꾸지 않음).
 */
export function addStaff(
  talk: Talk,
  shown: Snapshot,
  act: StaffAct,
  menuIds: readonly string[],
): { talk: Talk; id: number } | null {
  if (!validStaffAct(act, shown, menuIds)) return null;
  const r = revFor(talk, shown);
  const id = nextId(r.talk);
  return {
    talk: { ...r.talk, seq: id, events: [...r.talk.events, { id, rev: r.rev, by: 'staff', act }] },
    id,
  };
}

/** 손님 행동이 그 직원 응답에 맞는 짝인지(종류·메뉴·권한 메뉴) */
export function guestFits(staff: StaffAct, guest: GuestAct): boolean {
  switch (guest.kind) {
    case 'remove':
    case 'pickOther':
      return staff.kind === 'sold' && staff.item === guest.item;
    case 'swap':
      return staff.kind === 'sold' && staff.item === guest.item && staff.alt === guest.alt;
    case 'waitOk':
      return staff.kind === 'wait';
    case 'answerQty':
      return staff.kind === 'askQty' && staff.item === guest.item;
    case 'answerTakeout':
      return staff.kind === 'askTakeout';
  }
}

/** 손님 행동을 기록합니다(응답한 직원 기록에 묶음). 그 직원 기록이 마지막이 아니면 null */
export function addGuest(talk: Talk, replyTo: number, act: GuestAct): Talk | null {
  const last = talk.events.at(-1);
  if (!last || last.id !== replyTo || last.by !== 'staff' || !guestFits(last.act, act)) return null;
  const id = nextId(talk);
  return {
    ...talk,
    seq: id,
    events: [...talk.events, { id, rev: last.rev, by: 'guest', act, replyTo }],
  };
}

/** 응답 고치기: 마지막 기록이 그 직원 응답일 때만 지움 */
export function undoStaff(talk: Talk, id: number): Talk | null {
  const last = talk.events.at(-1);
  if (!last || last.id !== id || last.by !== 'staff') return null;
  const events = talk.events.slice(0, -1);
  // 이 응답 때문에 생긴 버전이 다른 기록에 쓰이지 않으면 함께 지움
  const used = events.some((e) => e.rev === last.rev);
  const revs = !used && last.rev === talk.revs.length ? talk.revs.slice(0, -1) : talk.revs;
  return { ...talk, revs, events };
}

export function findEvent(talk: Talk | null, id: number): TalkEvent | undefined {
  return talk?.events.find((e) => e.id === id);
}

export function isLastEvent(talk: Talk | null, id: number): boolean {
  return talk?.events.at(-1)?.id === id;
}

/** 이 대화에서 직원이 품절이라고 한 메뉴 */
export function soldItems(talk: Talk | null): string[] {
  const out: string[] = [];
  for (const e of talk?.events ?? [])
    if (e.by === 'staff' && e.act.kind === 'sold' && !out.includes(e.act.item))
      out.push(e.act.item);
  return out;
}

/** 직원이 마지막으로 답한 버전(없으면 null) */
export function lastAnsweredRev(talk: Talk | null): Snapshot | null {
  if (!talk) return null;
  for (let i = talk.events.length - 1; i >= 0; i--) {
    const e = talk.events[i];
    if (e.by === 'staff') return talk.revs[e.rev - 1] ?? null;
  }
  return null;
}

/** 마지막 기록이 손님 답(질문에 대한)이면 그 기록 */
export function pendingAnswer(talk: Talk | null): Extract<TalkEvent, { by: 'guest' }> | null {
  const last = talk?.events.at(-1);
  if (!last || last.by !== 'guest') return null;
  return last.act.kind === 'answerQty' || last.act.kind === 'answerTakeout' ? last : null;
}

// ---- 저장 값 검사 (sessionStorage에서 읽을 때) ----

const isObj = (v: unknown): v is Record<string, unknown> =>
  typeof v === 'object' && v !== null && !Array.isArray(v);
const isPosInt = (v: unknown): v is number =>
  typeof v === 'number' && Number.isInteger(v) && v >= 1;
const isQty = (v: unknown): v is number => isPosInt(v) && v <= 9;

function readSnapshot(v: unknown, menuIds: readonly string[]): Snapshot | null {
  if (!isObj(v) || typeof v.takeout !== 'boolean' || !isObj(v.qty)) return null;
  const qty: Record<string, number> = {};
  for (const [k, n] of Object.entries(v.qty)) {
    if (!menuIds.includes(k) || !isQty(n)) return null;
    qty[k] = n;
  }
  return { qty, takeout: v.takeout };
}

const isItem = (v: unknown, menuIds: readonly string[]): v is string =>
  typeof v === 'string' && menuIds.includes(v);

function readStaffAct(v: unknown, menuIds: readonly string[]): StaffAct | null {
  if (!isObj(v)) return null;
  switch (v.kind) {
    case 'ok':
    case 'askTakeout':
      return { kind: v.kind };
    case 'wait':
      if (v.min === undefined) return { kind: 'wait' };
      return isWaitMin(v.min) ? { kind: 'wait', min: v.min } : null;
    case 'pay':
      if (v.won === undefined) return { kind: 'pay' };
      return isWon(v.won) ? { kind: 'pay', won: v.won } : null;
    case 'askQty':
      return isItem(v.item, menuIds) ? { kind: 'askQty', item: v.item } : null;
    case 'sold':
      if (!isItem(v.item, menuIds)) return null;
      if (v.alt === undefined) return { kind: 'sold', item: v.item };
      return isItem(v.alt, menuIds) && v.alt !== v.item
        ? { kind: 'sold', item: v.item, alt: v.alt }
        : null;
    default:
      return null;
  }
}

function readGuestAct(v: unknown, menuIds: readonly string[]): GuestAct | null {
  if (!isObj(v)) return null;
  switch (v.kind) {
    case 'waitOk':
      return { kind: 'waitOk' };
    case 'remove':
    case 'pickOther':
    case 'answerQty':
      return isItem(v.item, menuIds) ? { kind: v.kind, item: v.item } : null;
    case 'swap':
      return isItem(v.item, menuIds) && isItem(v.alt, menuIds)
        ? { kind: 'swap', item: v.item, alt: v.alt }
        : null;
    case 'answerTakeout':
      return typeof v.takeout === 'boolean' ? { kind: 'answerTakeout', takeout: v.takeout } : null;
    default:
      return null;
  }
}

/** 저장된 대화를 검사해 읽습니다. 하나라도 틀리면 null(통째로 버림) */
export function readTalk(
  v: unknown,
  menuOf: (placeId: string) => readonly string[] | null,
): Talk | null {
  if (!isObj(v) || typeof v.placeId !== 'string' || typeof v.tid !== 'string' || !v.tid)
    return null;
  if (!(v.seq === 0 || isPosInt(v.seq))) return null;
  const menuIds = menuOf(v.placeId);
  if (!menuIds || !Array.isArray(v.revs) || !Array.isArray(v.events)) return null;
  const revs: Snapshot[] = [];
  for (const r of v.revs) {
    const s = readSnapshot(r, menuIds);
    if (!s) return null;
    revs.push(s);
  }
  const events: TalkEvent[] = [];
  let prevId = 0;
  for (const e of v.events) {
    if (!isObj(e) || !isPosInt(e.id) || e.id <= prevId || !isPosInt(e.rev) || e.rev > revs.length)
      return null;
    prevId = e.id;
    if (e.by === 'staff') {
      const act = readStaffAct(e.act, menuIds);
      if (!act || !validStaffAct(act, revs[e.rev - 1], menuIds)) return null;
      events.push({ id: e.id, rev: e.rev, by: 'staff', act });
    } else if (e.by === 'guest') {
      const act = readGuestAct(e.act, menuIds);
      // 손님 행동은 바로 앞 직원 응답에, 같은 버전으로, 맞는 짝만
      const to = events.at(-1);
      if (!act || !to || to.by !== 'staff' || to.id !== e.replyTo || to.rev !== e.rev) return null;
      if (!guestFits(to.act, act)) return null;
      events.push({ id: e.id, rev: e.rev, by: 'guest', act, replyTo: to.id });
    } else return null;
  }
  if (prevId > v.seq) return null;
  return { tid: v.tid, placeId: v.placeId, seq: v.seq, revs, events };
}
