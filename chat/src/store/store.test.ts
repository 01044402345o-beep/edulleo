import { createChatStore } from './chatStore';
import { KEEP_MS, PENDING_MS, readSaved, STORAGE_KEY } from './saved';
import { createSafeStorage, type SafeStorage } from './storage';

const NOW = 1_800_000_000_000;
const HOUR = 60 * 60 * 1000;

const good = {
  lang: 'ja',
  courseId: 'downtown-halfday',
  visited: ['ssd', 'eun'],
  pending: { placeId: 'mus', openedAt: NOW - HOUR },
  cart: { placeId: 'ssd', qty: { tw: 2, bu: 1 }, takeout: true },
  soundOn: false,
  savedAt: NOW - HOUR,
};
const raw = (over: Record<string, unknown> = {}) => JSON.stringify({ ...good, ...over });

function memStorage(initial?: string): SafeStorage {
  const s = createSafeStorage(() => undefined);
  if (initial !== undefined) s.set(STORAGE_KEY, initial);
  return s;
}

describe('읽을 때 값 검사 (readSaved)', () => {
  it('바른 기록은 그대로', () => {
    expect(readSaved(raw(), NOW)).toEqual(good);
  });

  it('통째로 버림: 언어 밖·저장 시각 이상·30일 지남·깨진 글', () => {
    for (const lang of ['fr', 'KO', '', null, 3, undefined])
      expect(readSaved(raw({ lang }), NOW), String(lang)).toBeNull();
    for (const savedAt of ['x', NaN, -1, 0, NOW + HOUR, NOW - KEEP_MS - 1, null])
      expect(readSaved(raw({ savedAt }), NOW), String(savedAt)).toBeNull();
    expect(readSaved(raw({ savedAt: NOW - KEEP_MS }), NOW)).not.toBeNull();
    for (const s of ['', '{', 'null', '[]', '"ko"', '42']) expect(readSaved(s, NOW), s).toBeNull();
    expect(readSaved(null, NOW)).toBeNull();
  });

  it('칸만 비움: 모르는 코스·장소 id', () => {
    const r = readSaved(raw({ courseId: 'nope', visited: ['ssd', 'zzz', 3, 'ssd', 'sj'] }), NOW)!;
    expect(r.courseId).toBeNull();
    expect(r.visited).toEqual(['ssd', 'sj']);
    expect(readSaved(raw({ visited: 'ssd' }), NOW)!.visited).toEqual([]);
  });

  it('가는 중 기록: 6시간·이상한 시간·모르는 장소', () => {
    const p = (pending: unknown) => readSaved(raw({ pending }), NOW)!.pending;
    expect(p({ placeId: 'mus', openedAt: NOW - PENDING_MS })).not.toBeNull();
    expect(p({ placeId: 'mus', openedAt: NOW - PENDING_MS - 1 })).toBeNull();
    expect(p({ placeId: 'mus', openedAt: NOW + HOUR })).toBeNull();
    expect(p({ placeId: 'zzz', openedAt: NOW - HOUR })).toBeNull();
    expect(p({ placeId: 'mus', openedAt: 'x' })).toBeNull();
    expect(p({ placeId: 'mus', openedAt: NOW - HOUR, handledAt: NOW - 2 * HOUR })).toBeNull();
    expect(p({ placeId: 'mus', openedAt: NOW - HOUR, handledAt: NOW })).toEqual({
      placeId: 'mus',
      openedAt: NOW - HOUR,
      handledAt: NOW,
    });
    expect(p(null)).toBeNull();
  });

  it('장바구니: 범위 밖 수량·모르는 메뉴·메뉴 없는 장소', () => {
    const c = (cart: unknown) => readSaved(raw({ cart }), NOW)!.cart;
    expect(
      c({ placeId: 'ssd', qty: { tw: 0, bu: 10, mr: 1.5, bm: '2', xx: 1 }, takeout: false }),
    ).toBeNull();
    expect(c({ placeId: 'ssd', qty: { tw: 9, bu: 10, xx: 1 }, takeout: false })).toEqual({
      placeId: 'ssd',
      qty: { tw: 9 },
      takeout: false,
    });
    expect(c({ placeId: 'ssd', qty: { 'sy-gt': 1 }, takeout: false })).toBeNull(); // 다른 가게 메뉴
    expect(c({ placeId: 'eun', qty: { tw: 1 }, takeout: false })).toBeNull(); // 메뉴 없는 장소
    expect(c({ placeId: 'ssd', qty: { tw: 1 }, takeout: 'yes' })).toBeNull();
  });

  it('좌표 같은 모르는 칸은 남기지 않음', () => {
    const r = readSaved(raw({ coords: { lat: 36.3, lng: 127.4 } }), NOW)!;
    expect(r).not.toHaveProperty('coords');
  });
});

describe('스토어', () => {
  it('처음에는 언어 없음, 저장하지 않음', () => {
    const storage = memStorage();
    const s = createChatStore({ storage, now: () => NOW });
    expect(s.getState().lang).toBeNull();
    s.getState().setSoundOn(false);
    expect(storage.get(STORAGE_KEY)).toBeNull();
  });

  it('저장된 기록에서 이어 가고, 바뀔 때마다 savedAt과 함께 저장', () => {
    const storage = memStorage(raw());
    let t = NOW;
    const s = createChatStore({ storage, now: () => t });
    expect(s.getState()).toMatchObject({ lang: 'ja', visited: ['ssd', 'eun'], soundOn: false });
    t = NOW + 1000;
    s.getState().markVisited('mus');
    const saved = JSON.parse(storage.get(STORAGE_KEY)!);
    expect(saved.visited).toEqual(['ssd', 'eun', 'mus']);
    expect(saved.pending).toBeNull(); // 같은 장소의 가는 중 기록은 지움
    expect(saved.savedAt).toBe(NOW + 1000);
    expect(Object.keys(saved).sort()).toEqual(
      ['cart', 'courseId', 'lang', 'pending', 'savedAt', 'soundOn', 'visited'].sort(),
    );
  });

  it('만료·이상한 기록은 지우고 처음부터', () => {
    const storage = memStorage(raw({ savedAt: NOW - KEEP_MS - 1 }));
    const s = createChatStore({ storage, now: () => NOW });
    expect(s.getState().lang).toBeNull();
    expect(storage.get(STORAGE_KEY)).toBeNull();
  });

  it('잘못된 값은 받지 않음', () => {
    const s = createChatStore({ storage: memStorage(), now: () => NOW });
    const a = s.getState();
    a.chooseLang('en');
    a.chooseCourse('nope');
    a.openPending('zzz');
    a.markVisited('zzz');
    a.setQty('ssd', 'xx', 1);
    a.setQty('ssd', 'tw', 10);
    a.setQty('eun', 'tw', 1);
    expect(s.getState()).toMatchObject({ courseId: null, pending: null, visited: [], cart: null });
  });

  it('장바구니: 수량·0이면 빼기·다른 가게면 새로·포장', () => {
    const s = createChatStore({ storage: memStorage(), now: () => NOW });
    const a = () => s.getState();
    a().chooseLang('ko');
    a().setQty('ssd', 'tw', 2);
    a().setQty('ssd', 'bu', 1);
    a().setTakeout(true);
    expect(a().cart).toEqual({ placeId: 'ssd', qty: { tw: 2, bu: 1 }, takeout: true });
    a().setQty('ssd', 'tw', 0);
    expect(a().cart!.qty).toEqual({ bu: 1 });
    a().setQty('gwc', 'dt', 3);
    expect(a().cart).toEqual({ placeId: 'gwc', qty: { dt: 3 }, takeout: false });
    a().setQty('gwc', 'dt', 0);
    expect(a().cart).toBeNull();
  });

  it('가는 중 기록과 처리 표시', () => {
    let t = NOW;
    const s = createChatStore({ storage: memStorage(), now: () => t });
    s.getState().chooseLang('zh');
    s.getState().openPending('gwc');
    t += 1000;
    s.getState().handlePending();
    expect(s.getState().pending).toEqual({ placeId: 'gwc', openedAt: NOW, handledAt: NOW + 1000 });
  });

  it('[처음부터]는 저장을 지우고 처음 상태로', () => {
    const storage = memStorage(raw());
    const s = createChatStore({ storage, now: () => NOW });
    s.getState().startOver();
    expect(s.getState()).toMatchObject({ lang: null, visited: [], cart: null, soundOn: true });
    expect(storage.get(STORAGE_KEY)).toBeNull();
    const again = createChatStore({ storage, now: () => NOW });
    expect(again.getState().lang).toBeNull();
  });
});

describe('안전한 저장소', () => {
  const fakeLocal = (opts: { failSet?: boolean; throwGet?: boolean } = {}) => {
    const map = new Map<string, string>();
    let failSet = opts.failSet ?? false;
    const ls = {
      getItem: (k: string) => {
        if (opts.throwGet) throw new Error('blocked');
        return map.get(k) ?? null;
      },
      setItem: (k: string, v: string) => {
        if (failSet) throw new Error('quota');
        map.set(k, v);
      },
      removeItem: (k: string) => void map.delete(k),
    } as unknown as Storage;
    return { ls, map, setFail: (v: boolean) => (failSet = v) };
  };

  it('localStorage 없음·접근 차단이면 메모리', () => {
    expect(createSafeStorage(() => undefined).mode).toBe('memory');
    const s = createSafeStorage(() => {
      throw new Error('denied');
    });
    s.set('k', 'v');
    expect(s.get('k')).toBe('v');
    expect(s.mode).toBe('memory');
  });

  it('쓰기 실패: 옛 값을 지우고 메모리에는 남김', () => {
    const f = fakeLocal();
    const s = createSafeStorage(() => f.ls);
    s.set('k', 'old');
    expect(f.map.get('k')).toBe('old');
    f.setFail(true);
    s.set('k', 'new');
    expect(f.map.has('k')).toBe(false); // 옛 기록이 다음 실행에 되살아나지 않음
    expect(s.get('k')).toBe('new');
    expect(s.mode).toBe('memory');
  });

  it('읽기 예외면 메모리로', () => {
    const f = fakeLocal({ throwGet: true });
    const s = createSafeStorage(() => f.ls);
    expect(s.get('k')).toBeNull();
    expect(s.mode).toBe('memory');
  });
});

describe('R1 보완', () => {
  /** 두 탭이 함께 쓰는 localStorage + storage 이벤트(쓴 탭 말고 다른 탭에만) */
  function sharedLocal(opts: { delay?: boolean } = {}) {
    const map = new Map<string, string>();
    const queue: (() => void)[] = [];
    const tabs: { target: EventTarget }[] = [];
    const tab = () => {
      const target = new EventTarget();
      const me = { target };
      tabs.push(me);
      const emit = (key: string, newValue: string | null) => {
        for (const t of tabs)
          if (t !== me) {
            const fire = () =>
              t.target.dispatchEvent(Object.assign(new Event('storage'), { key, newValue }));
            if (opts.delay) queue.push(fire);
            else fire();
          }
      };
      const ls = {
        getItem: (k: string) => map.get(k) ?? null,
        setItem: (k: string, v: string) => {
          map.set(k, v);
          emit(k, v);
        },
        removeItem: (k: string) => {
          map.delete(k);
          emit(k, null);
        },
      } as unknown as Storage;
      return { storage: createSafeStorage(() => ls), events: target as unknown as Window };
    };
    const flush = () => queue.splice(0).forEach((fire) => fire());
    return { map, tab, flush };
  }

  it('다른 탭의 [처음부터]를 되살리지 않음', () => {
    const shared = sharedLocal();
    shared.map.set(STORAGE_KEY, raw());
    const a = createChatStore({ ...shared.tab(), now: () => NOW });
    const b = createChatStore({ ...shared.tab(), now: () => NOW });
    a.getState().startOver();
    expect(b.getState().lang).toBeNull();
    b.getState().setSoundOn(true);
    expect(shared.map.has(STORAGE_KEY)).toBe(false);
  });

  it('다른 탭의 변경을 받아들이되 다시 저장해 주고받지 않음', () => {
    const shared = sharedLocal();
    shared.map.set(STORAGE_KEY, raw());
    let t = NOW;
    const a = createChatStore({ ...shared.tab(), now: () => t });
    const b = createChatStore({ ...shared.tab(), now: () => t });
    t += 1000;
    a.getState().markVisited('mus');
    expect(b.getState().visited).toEqual(['ssd', 'eun', 'mus']);
    expect(JSON.parse(shared.map.get(STORAGE_KEY)!).savedAt).toBe(NOW + 1000);
  });

  it('늦게 온 storage 이벤트가 [처음부터]로 지운 기록을 되살리지 않음', () => {
    const shared = sharedLocal({ delay: true });
    shared.map.set(STORAGE_KEY, raw());
    const a = createChatStore({ ...shared.tab(), now: () => NOW });
    const b = createChatStore({ ...shared.tab(), now: () => NOW });
    b.getState().setSoundOn(true); // B가 저장 → A로 가는 이벤트는 대기
    a.getState().startOver(); // 그사이 A가 지움
    shared.flush();
    expect(a.getState().lang).toBeNull();
    expect(b.getState().lang).toBeNull();
    a.getState().setSoundOn(false);
    shared.flush();
    expect(shared.map.has(STORAGE_KEY)).toBe(false);
  });

  it('저장 실패로 메모리에만 둔 기록은 늦게 온 이벤트에 지워지지 않음', () => {
    const map = new Map<string, string>([[STORAGE_KEY, raw()]]);
    let full = false;
    const target = new EventTarget();
    const ls = {
      getItem: (k: string) => map.get(k) ?? null,
      setItem: (k: string, v: string) => {
        if (full) throw new Error('quota');
        map.set(k, v);
      },
      removeItem: (k: string) => void map.delete(k),
    } as unknown as Storage;
    const storage = createSafeStorage(() => ls);
    const s = createChatStore({ storage, events: target as unknown as Window, now: () => NOW });
    full = true;
    s.getState().markVisited('mus'); // 쓰기 실패 → 옛 값 지움, 메모리에만
    expect(map.has(STORAGE_KEY)).toBe(false);
    target.dispatchEvent(
      Object.assign(new Event('storage'), { key: STORAGE_KEY, newValue: raw() }),
    );
    expect(s.getState().visited).toEqual(['ssd', 'eun', 'mus']);
    expect(JSON.parse(storage.refresh(STORAGE_KEY)!).visited).toEqual(['ssd', 'eun', 'mus']);
  });

  it('포장은 포장되는 가게에서만', () => {
    const s = createChatStore({ storage: memStorage(), now: () => NOW });
    s.getState().chooseLang('en');
    s.getState().setQty('gwc', 'dt', 1); // gwc: takeout false
    s.getState().setTakeout(true);
    expect(s.getState().cart!.takeout).toBe(false);
    expect(
      readSaved(raw({ cart: { placeId: 'gwc', qty: { dt: 1 }, takeout: true } }), NOW)!.cart,
    ).toEqual({
      placeId: 'gwc',
      qty: { dt: 1 },
      takeout: false,
    });
  });

  it('읽은 값은 접근이 막힌 뒤에도 이어짐', () => {
    let blocked = false;
    const ls = {
      getItem: (k: string) => {
        if (blocked) throw new Error('blocked');
        return k === 'k' ? 'v' : null;
      },
      setItem: () => {},
      removeItem: () => {},
    } as unknown as Storage;
    const s = createSafeStorage(() => ls);
    expect(s.get('k')).toBe('v');
    blocked = true;
    expect(s.get('k')).toBe('v');
  });

  it('시계가 조금 뒤로 가도 가는 중 기록이 살아남음', () => {
    let t = NOW;
    const storage = memStorage();
    const s = createChatStore({ storage, now: () => t });
    s.getState().chooseLang('ko');
    s.getState().openPending('gwc');
    t -= 60_000;
    s.getState().handlePending();
    expect(s.getState().pending!.handledAt).toBe(NOW);
    const again = createChatStore({ storage, now: () => t });
    expect(again.getState().pending).toEqual({ placeId: 'gwc', openedAt: NOW, handledAt: NOW });
    expect(
      readSaved(
        raw({ pending: { placeId: 'mus', openedAt: NOW - HOUR, handledAt: NOW - HOUR - 60_000 } }),
        NOW,
      )!.pending,
    ).toEqual({ placeId: 'mus', openedAt: NOW - HOUR, handledAt: NOW - HOUR });
  });
});
