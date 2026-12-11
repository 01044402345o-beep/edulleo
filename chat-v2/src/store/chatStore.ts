/**
 * 대화형 앱 상태 (chat/prd.md 7.2 → chat-v2: 역·길안내 대상, task CV1.1).
 * 처음 만들 때 저장소에서 읽어 값 검사를 거치고, 바뀔 때마다 `savedAt`과 함께 저장합니다.
 * 언어를 아직 고르지 않았으면(lang null) 저장하지 않습니다. [처음부터] = 저장 삭제 + 처음 상태.
 */
import { useStore } from 'zustand';
import { createStore, type StoreApi } from 'zustand/vanilla';
import { places } from '../shared/data';
import { hasCourse } from '../subway/data';
import { isTargetKey } from '../subway/target';
import type { ChatLang } from '../shared/lang';
import { isValidQty } from '../shared/order';
import {
  readSaved,
  STORAGE_KEY,
  type Cart,
  type Pending,
  type SavedRecord,
  type TravelMode,
} from './saved';
import { createSafeStorage, type SafeStorage } from './storage';

export type ChatData = {
  lang: ChatLang | null;
  stationId: string | null;
  lastStop: string | null;
  visited: string[];
  pending: Pending | null;
  cart: Cart | null;
  soundOn: boolean;
};

export type ChatActions = {
  chooseLang(lang: ChatLang): void;
  chooseStation(stationId: string): void;
  /** 길찾기를 연 대상(가는 중). target = 대상 키 */
  openPending(target: string, mode?: TravelMode): void;
  /** 가는 중 기록에 "처리함" 표시(도착 확인을 이미 물음) */
  handlePending(): void;
  clearPending(): void;
  /** 도착한 대상. 같은 대상의 가는 중 기록은 지움. 정류장이면 lastStop도 */
  markVisited(target: string): void;
  /** 메뉴 수량. 0이면 뺌. 다른 가게면 장바구니를 새로 시작 */
  setQty(placeId: string, menuId: string, qty: number): void;
  setTakeout(takeout: boolean): void;
  clearCart(): void;
  setSoundOn(on: boolean): void;
  /** ⋯ 메뉴 [처음부터]: 저장 전부 삭제 */
  startOver(): void;
};

export type ChatState = ChatData & ChatActions;

export const INITIAL: ChatData = {
  lang: null,
  stationId: null,
  lastStop: null,
  visited: [],
  pending: null,
  cart: null,
  soundOn: true,
};

function dataOf(s: ChatData): ChatData {
  const { lang, stationId, lastStop, visited, pending, cart, soundOn } = s;
  return { lang, stationId, lastStop, visited, pending, cart, soundOn };
}

export type ChatStoreOptions = {
  storage?: SafeStorage;
  now?: () => number;
  /** 다른 탭의 `storage` 이벤트를 받을 곳(보통 window). 없으면 탭 사이 동기화 안 함 */
  events?: Pick<Window, 'addEventListener'>;
};

export function createChatStore(opts: ChatStoreOptions = {}): StoreApi<ChatState> {
  const storage = opts.storage ?? createSafeStorage();
  const now = opts.now ?? (() => Date.now());
  const saved: SavedRecord | null = readSaved(storage.get(STORAGE_KEY), now());
  if (!saved) storage.remove(STORAGE_KEY); // 이상하거나 만료된 기록은 지움

  const start: ChatData = saved ? dataOf(saved) : INITIAL;

  const store = createStore<ChatState>()((set, get) => ({
    ...start,
    chooseLang: (lang) => set({ lang }),
    chooseStation: (stationId) => {
      if (hasCourse(stationId)) set({ stationId });
    },
    openPending: (target, mode) => {
      if (isTargetKey(target))
        set({ pending: { target, openedAt: now(), ...(mode ? { mode } : {}) } });
    },
    handlePending: () => {
      const p = get().pending;
      if (p && p.handledAt === undefined)
        set({ pending: { ...p, handledAt: Math.max(now(), p.openedAt) } });
    },
    clearPending: () => set({ pending: null }),
    markVisited: (target) => {
      if (!isTargetKey(target)) return;
      const { visited, pending, lastStop } = get();
      set({
        visited: visited.includes(target) ? visited : [...visited, target],
        pending: pending?.target === target ? null : pending,
        lastStop: target.startsWith('stop/') ? target : lastStop,
      });
    },
    setQty: (placeId, menuId, qty) => {
      const menu = places.find((p) => p.id === placeId)?.menu ?? [];
      if (!menu.some((m) => m.id === menuId)) return;
      if (qty !== 0 && !isValidQty(qty)) return;
      const cur = get().cart;
      const base = cur?.placeId === placeId ? cur : { placeId, qty: {}, takeout: false };
      const next = { ...base.qty };
      if (qty === 0) delete next[menuId];
      else next[menuId] = qty;
      set({ cart: Object.keys(next).length ? { ...base, qty: next } : null });
    },
    setTakeout: (takeout) => {
      const cur = get().cart;
      if (!cur) return;
      // 포장은 포장되는 가게에서만 (PRD C7: 아니면 "Eat-in only")
      const ok = places.find((p) => p.id === cur.placeId)?.takeout === true;
      if (takeout && !ok) return;
      set({ cart: { ...cur, takeout } });
    },
    clearCart: () => set({ cart: null }),
    setSoundOn: (soundOn) => set({ soundOn }),
    startOver: () => {
      storage.remove(STORAGE_KEY);
      set({ ...INITIAL });
    },
  }));

  // 다른 탭의 변경을 받아들임: 이벤트의 newValue가 아니라 localStorage의 지금 값을 다시 읽음
  // (늦게 온 이벤트가 그사이 [처음부터]로 지운 기록을 되살리지 않게). 없으면 처음 상태, 있으면 값 검사 후 반영.
  // 받아들이는 동안에는 다시 저장하지 않음(탭끼리 서로 쓰며 주고받지 않게).
  let adopting = false;
  const onStorage = (e: StorageEvent) => {
    if (e.key !== STORAGE_KEY && e.key !== null) return; // key null = 다른 탭에서 localStorage.clear()
    if (storage.mode === 'memory') return; // 저장 실패로 메모리에만 둔 탭은 다른 탭과 나누지 않음
    const rec = readSaved(storage.refresh(STORAGE_KEY), now());
    adopting = true;
    try {
      store.setState(rec ? dataOf(rec) : { ...INITIAL });
    } finally {
      adopting = false;
    }
  };
  opts.events?.addEventListener('storage', onStorage);

  store.subscribe((s) => {
    if (adopting) return;
    if (s.lang === null) {
      storage.remove(STORAGE_KEY);
      return;
    }
    const record: SavedRecord = { ...dataOf(s), lang: s.lang, savedAt: now() };
    storage.set(STORAGE_KEY, JSON.stringify(record));
  });

  return store;
}

/** 앱 전체에서 쓰는 하나의 스토어 */
export const chatStore = createChatStore({
  events: typeof window === 'undefined' ? undefined : window,
});

export function useChat<T>(selector: (s: ChatState) => T): T {
  return useStore(chatStore, selector);
}
