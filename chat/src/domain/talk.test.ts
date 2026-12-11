import { places } from '../shared/data';
import { createTalkStore, TALK_KEY } from '../store/talkStore';
import type { SafeStorage } from '../store/storage';
import {
  addGuest,
  addStaff,
  diffSnapshots,
  lastAnsweredRev,
  newTalk,
  pendingAnswer,
  readTalk,
  sameSnapshot,
  snapshotOf,
  soldItems,
  undoStaff,
  type Talk,
} from './talk';

const IDS = ['a', 'b', 'c'];
const menuOf = (id: string) => (id === 'p' ? IDS : null);
const S1 = snapshotOf({ a: 2, b: 1 }, false);
const S2 = snapshotOf({ a: 2 }, false);

function staff(t: Talk, snap = S1, act: Parameters<typeof addStaff>[2] = { kind: 'ok' }) {
  const r = addStaff(t, snap, act, IDS);
  if (!r) throw new Error('addStaff 실패');
  return r;
}

describe('주문 버전', () => {
  it('snapshotOf는 0 수량을 빼고, sameSnapshot은 순서와 무관', () => {
    expect(snapshotOf({ a: 1, b: 0 }, true)).toEqual({ qty: { a: 1 }, takeout: true });
    expect(sameSnapshot(snapshotOf({ a: 1, b: 2 }, false), snapshotOf({ b: 2, a: 1 }, false))).toBe(
      true,
    );
    expect(sameSnapshot(S1, snapshotOf({ a: 2, b: 1 }, true))).toBe(false);
  });

  it('diffSnapshots: 추가·뺌·수량·포장, 메뉴 순서대로', () => {
    const d = diffSnapshots(
      snapshotOf({ a: 2, b: 1 }, false),
      snapshotOf({ c: 1, a: 3 }, true),
      IDS,
    );
    expect(d).toEqual([
      { t: 'qty', item: 'a', from: 2, to: 3 },
      { t: 'remove', item: 'b', from: 1 },
      { t: 'add', item: 'c', to: 1 },
      { t: 'takeout', to: true },
    ]);
    expect(diffSnapshots(S1, S1, IDS)).toEqual([]);
  });
});

describe('기록', () => {
  it('같은 주문이면 같은 버전, 바뀌면 새 버전에 응답을 묶음', () => {
    let t = newTalk('p');
    t = staff(t, S1, { kind: 'sold', item: 'b' }).talk;
    t = addGuest(t, 1, { kind: 'remove', item: 'b' })!;
    t = staff(t, S2).talk;
    expect(t.revs).toEqual([S1, S2]);
    expect(t.events.map((e) => [e.id, e.by, e.rev])).toEqual([
      [1, 'staff', 1],
      [2, 'guest', 1],
      [3, 'staff', 2],
    ]);
    expect(staff(t, S2, { kind: 'wait' }).talk.revs).toHaveLength(2);
  });

  it('값이 틀린 응답은 기록하지 않음', () => {
    const t = newTalk('p');
    expect(addStaff(t, S1, { kind: 'sold', item: 'c' }, IDS)).toBeNull(); // 주문에 없는 메뉴
    expect(addStaff(t, S1, { kind: 'sold', item: 'a', alt: 'a' }, IDS)).toBeNull();
    expect(addStaff(t, S1, { kind: 'sold', item: 'a', alt: 'zz' }, IDS)).toBeNull();
    expect(addStaff(t, S1, { kind: 'wait', min: 7 }, IDS)).toBeNull();
    expect(addStaff(t, S1, { kind: 'pay', won: 0 }, IDS)).toBeNull();
    expect(addStaff(t, S1, { kind: 'pay', won: 1.5 }, IDS)).toBeNull();
    expect(addStaff(t, S1, { kind: 'pay', won: 10_000_000 }, IDS)).toBeNull();
    expect(addStaff(t, S1, { kind: 'askQty', item: 'c' }, IDS)).toBeNull();
    expect(addStaff(t, S1, { kind: 'pay', won: 9_999_999 }, IDS)).not.toBeNull();
  });

  it('손님 행동은 마지막 직원 응답에만 묶임', () => {
    let t = staff(newTalk('p'), S1, { kind: 'wait' }).talk;
    expect(addGuest(t, 9, { kind: 'waitOk' })).toBeNull();
    t = addGuest(t, 1, { kind: 'waitOk' })!;
    expect(addGuest(t, 1, { kind: 'waitOk' })).toBeNull(); // 이미 답함
    expect(t.events[1]).toMatchObject({ by: 'guest', replyTo: 1, rev: 1 });
  });

  it('응답 고치기: 마지막 직원 응답만, 그 응답으로 생긴 버전도 지움', () => {
    let t = staff(newTalk('p'), S1, { kind: 'sold', item: 'b' }).talk;
    t = addGuest(t, 1, { kind: 'remove', item: 'b' })!;
    expect(undoStaff(t, 1)).toBeNull(); // 손님이 이미 답함
    t = staff(t, S2, { kind: 'sold', item: 'a' }).talk;
    const u = undoStaff(t, 3)!;
    expect(u.events).toHaveLength(2);
    expect(u.revs).toEqual([S1]);
    expect(soldItems(t)).toEqual(['b', 'a']);
    expect(soldItems(u)).toEqual(['b']);
  });

  it('손님 행동은 그 응답에 맞는 짝만(종류·메뉴·권한 메뉴)', () => {
    const sold = staff(newTalk('p'), S1, { kind: 'sold', item: 'b', alt: 'c' }).talk;
    expect(addGuest(sold, 1, { kind: 'remove', item: 'a' })).toBeNull();
    expect(addGuest(sold, 1, { kind: 'swap', item: 'b', alt: 'a' })).toBeNull();
    expect(addGuest(sold, 1, { kind: 'waitOk' })).toBeNull();
    expect(addGuest(sold, 1, { kind: 'swap', item: 'b', alt: 'c' })).not.toBeNull();
    const ask = staff(newTalk('p'), S1, { kind: 'askQty', item: 'a' }).talk;
    expect(addGuest(ask, 1, { kind: 'answerQty', item: 'b' })).toBeNull();
    expect(addGuest(ask, 1, { kind: 'answerTakeout', takeout: true })).toBeNull();
    const ok = staff(newTalk('p')).talk;
    expect(addGuest(ok, 1, { kind: 'waitOk' })).toBeNull();
  });

  it('대화마다 식별자가 다르고, 지운 번호는 다시 쓰지 않음', () => {
    expect(newTalk('p').tid).not.toBe(newTalk('p').tid);
    const t = staff(newTalk('p')).talk;
    const u = undoStaff(t, 1)!;
    expect(u.seq).toBe(1);
    expect(staff(u).id).toBe(2);
  });

  it('lastAnsweredRev·pendingAnswer', () => {
    let t = staff(newTalk('p'), S1, { kind: 'askQty', item: 'a' }).talk;
    expect(lastAnsweredRev(t)).toEqual(S1);
    expect(pendingAnswer(t)).toBeNull();
    t = addGuest(t, 1, { kind: 'answerQty', item: 'a' })!;
    expect(pendingAnswer(t)?.act).toEqual({ kind: 'answerQty', item: 'a' });
    t = staff(t, S1).talk;
    expect(pendingAnswer(t)).toBeNull();
    expect(lastAnsweredRev(null)).toBeNull();
  });
});

describe('저장 값 검사 (readTalk)', () => {
  const good = (): Talk => {
    let t = staff(newTalk('p'), S1, { kind: 'sold', item: 'b', alt: 'c' }).talk;
    t = addGuest(t, 1, { kind: 'swap', item: 'b', alt: 'c' })!;
    return staff(t, snapshotOf({ a: 2, c: 1 }, false), { kind: 'pay', won: 12000 }).talk;
  };

  it('올바른 기록은 그대로', () => {
    const t = good();
    expect(readTalk(JSON.parse(JSON.stringify(t)), menuOf)).toEqual(t);
  });

  it.each([
    ['모르는 가게', (t: Talk) => ({ ...t, placeId: 'x' })],
    ['모르는 메뉴 수량', (t: Talk) => ({ ...t, revs: [{ qty: { zz: 1 }, takeout: false }] })],
    [
      '수량 10',
      (t: Talk) => ({ ...t, revs: [{ qty: { a: 10 }, takeout: false }, ...t.revs.slice(1)] }),
    ],
    ['번호가 줄어듦', (t: Talk) => ({ ...t, events: [...t.events].reverse() })],
    ['없는 버전', (t: Talk) => ({ ...t, revs: [] })],
    [
      '틀린 금액',
      (t: Talk) => ({
        ...t,
        events: t.events.map((e) =>
          e.by === 'staff' && e.act.kind === 'pay' ? { ...e, act: { kind: 'pay', won: -1 } } : e,
        ),
      }),
    ],
    [
      '없는 응답에 묶인 손님 행동',
      (t: Talk) => ({
        ...t,
        events: t.events.map((e) => (e.by === 'guest' ? { ...e, replyTo: 99 } : e)),
      }),
    ],
    [
      '다른 버전에 묶인 손님 행동',
      (t: Talk) => ({
        ...t,
        events: t.events.map((e) => (e.by === 'guest' ? { ...e, rev: 2 } : e)),
      }),
    ],
    [
      '짝이 안 맞는 손님 행동',
      (t: Talk) => ({
        ...t,
        events: t.events.map((e) =>
          e.by === 'guest' ? { ...e, act: { kind: 'swap', item: 'b', alt: 'a' } } : e,
        ),
      }),
    ],
    [
      '같은 응답에 손님 행동 두 번',
      (t: Talk) => ({
        ...t,
        events: [...t.events.slice(0, 2), { ...t.events[1], id: 3 }, { ...t.events[2], id: 4 }],
        seq: 4,
      }),
    ],
    ['발급 번호가 기록보다 작음', (t: Talk) => ({ ...t, seq: 1 })],
    ['대화 식별자 없음', (t: Talk) => ({ ...t, tid: '' })],
    [
      '모르는 종류',
      (t: Talk) => ({ ...t, events: [{ id: 1, rev: 1, by: 'staff', act: { kind: 'x' } }] }),
    ],
  ])('%s → null', (_, bad) => {
    expect(readTalk(JSON.parse(JSON.stringify(bad(good()))), menuOf)).toBeNull();
  });

  it('객체가 아니면 null', () => {
    expect(readTalk(null, menuOf)).toBeNull();
    expect(readTalk('x', menuOf)).toBeNull();
  });
});

describe('talkStore 저장', () => {
  const place = places.find((p) => p.orderable && (p.menu?.length ?? 0) > 1)!;
  const [a] = place.menu!;
  function mem(init: Record<string, string> = {}): SafeStorage & { data: Map<string, string> } {
    const data = new Map(Object.entries(init));
    return {
      data,
      mode: 'memory',
      get: (k) => data.get(k) ?? null,
      set: (k, v) => void data.set(k, v),
      remove: (k) => void data.delete(k),
      refresh: (k) => data.get(k) ?? null,
    };
  }

  it('기록하면 저장하고, 다시 만들면 읽어 옴', () => {
    const st = mem();
    const s1 = createTalkStore(st);
    const id = s1.getState().staff(place.id, snapshotOf({ [a.id]: 1 }, false), { kind: 'ok' });
    expect(id).toBe(1);
    expect(st.data.has(TALK_KEY)).toBe(true);
    const s2 = createTalkStore(st);
    expect(s2.getState().talk?.events).toHaveLength(1);
  });

  it('깨진 저장값은 버리고 지움', () => {
    const st = mem({ [TALK_KEY]: '{not json' });
    expect(createTalkStore(st).getState().talk).toBeNull();
    expect(st.data.has(TALK_KEY)).toBe(false);
  });

  it('다른 가게의 대화에 손님 행동·고치기를 붙이지 않음', () => {
    const s = createTalkStore(mem());
    s.getState().staff(place.id, snapshotOf({ [a.id]: 1 }, false), { kind: 'ok' });
    expect(s.getState().guest('other', 1, { kind: 'waitOk' })).toBe(false);
    expect(s.getState().undo('other', 1)).toBe(false);
    expect(s.getState().undo(place.id, 1)).toBe(true);
    expect(s.getState().talk?.events).toEqual([]);
  });
});
