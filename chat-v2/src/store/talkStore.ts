/**
 * 직원 대화 기록 저장 (chat/prd.md C7c, task CH6.2).
 * - sessionStorage(탭 단위): 다른 탭과 섞이지 않게. 막혀 있으면 메모리(createSafeStorage).
 * - 읽을 때 값 검사(readTalk). 틀리면 버림.
 * - 다른 가게 장바구니·[처음부터]면 지움(chatStore 구독), 주문을 끝내면 주문 화면이 지움.
 */
import { useStore } from 'zustand';
import { createStore, type StoreApi } from 'zustand/vanilla';
import {
  addGuest,
  addStaff,
  newTalk,
  readTalk,
  undoStaff,
  type GuestAct,
  type Snapshot,
  type StaffAct,
  type Talk,
} from '../domain/talk';
import { getPlace } from '../shared/data';
import { chatStore } from './chatStore';
import { createSafeStorage, type SafeStorage } from './storage';

export const TALK_KEY = 'edulleo-chat-v2-talk-v1';

export type TalkState = {
  talk: Talk | null;
  /** 직원 응답 기록. 성공하면 기록 번호, 값이 틀리면 null */
  staff(placeId: string, shown: Snapshot, act: StaffAct): number | null;
  /** 손님 행동 기록(마지막 직원 응답에 묶음). 성공하면 true */
  guest(placeId: string, replyTo: number, act: GuestAct): boolean;
  /** 응답 고치기(마지막 기록일 때만) */
  undo(placeId: string, id: number): boolean;
  clear(): void;
};

const menuOf = (placeId: string): readonly string[] | null => {
  const menu = getPlace(placeId)?.menu;
  return menu?.length ? menu.map((m) => m.id) : null;
};

export function createTalkStore(storage: SafeStorage): StoreApi<TalkState> {
  let start: Talk | null = null;
  try {
    const raw = storage.get(TALK_KEY);
    start = raw === null ? null : readTalk(JSON.parse(raw), menuOf);
  } catch {
    start = null;
  }
  if (!start) storage.remove(TALK_KEY);

  const store = createStore<TalkState>()((set, get) => {
    const talkFor = (placeId: string) => {
      const t = get().talk;
      return t?.placeId === placeId ? t : newTalk(placeId);
    };
    return {
      talk: start,
      staff: (placeId, shown, act) => {
        const ids = menuOf(placeId);
        if (!ids) return null;
        const r = addStaff(talkFor(placeId), shown, act, ids);
        if (!r) return null;
        set({ talk: r.talk });
        return r.id;
      },
      guest: (placeId, replyTo, act) => {
        const t = get().talk;
        if (t?.placeId !== placeId) return false;
        const next = addGuest(t, replyTo, act);
        if (!next) return false;
        set({ talk: next });
        return true;
      },
      undo: (placeId, id) => {
        const t = get().talk;
        if (t?.placeId !== placeId) return false;
        const next = undoStaff(t, id);
        if (!next) return false;
        set({ talk: next });
        return true;
      },
      clear: () => set({ talk: null }),
    };
  });

  store.subscribe((s) => {
    if (s.talk && s.talk.events.length) storage.set(TALK_KEY, JSON.stringify(s.talk));
    else storage.remove(TALK_KEY);
  });
  return store;
}

export const talkStore = createTalkStore(createSafeStorage(() => globalThis.sessionStorage));

/**
 * 다른 가게의 장바구니가 생기거나 [처음부터](언어 없음)면 대화도 지움.
 * 장바구니가 잠깐 비는 것(품절 메뉴를 빼고 다른 메뉴를 고르는 중)은 지우지 않음 —
 * 주문을 끝낼 때는 주문 화면이 직접 clear()합니다.
 */
export function bindTalkToCart(talk: StoreApi<TalkState>, chat: typeof chatStore): () => void {
  const check = () => {
    const t = talk.getState().talk;
    if (!t) return;
    const { cart, lang } = chat.getState();
    if (lang === null || (cart && cart.placeId !== t.placeId)) talk.getState().clear();
  };
  check();
  return chat.subscribe(check);
}
bindTalkToCart(talkStore, chatStore);

export function useTalkStore<T>(selector: (s: TalkState) => T): T {
  return useStore(talkStore, selector);
}
