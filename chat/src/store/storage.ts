/**
 * 안전한 저장소 (chat/prd.md 7.2): localStorage를 쓰되, 막혀 있거나 꽉 차면 메모리로.
 * - 모든 값은 메모리에도 둡니다(쓰기 실패 뒤에도 이번 세션 안에서는 그대로 이어짐).
 * - 쓰기에 실패하면 그 key의 옛 값을 지우고 한 번 더 씁니다 — [처음부터]로 지운 기록이 다음 실행에 되살아나지 않게.
 * - 읽기까지 예외면(접근 차단) localStorage를 버리고 메모리만 씁니다.
 */
export type SafeStorage = {
  get(key: string): string | null;
  set(key: string, value: string): void;
  remove(key: string): void;
  /**
   * 다른 탭이 바꾼 뒤: localStorage의 지금 값을 다시 읽어 메모리에 반영하고 돌려줌.
   * storage 이벤트의 newValue는 늦게 도착하면 이미 낡았을 수 있어 쓰지 않음.
   */
  refresh(key: string): string | null;
  readonly mode: 'local' | 'memory';
};

export function createSafeStorage(
  getStorage: () => Storage | undefined = () => globalThis.localStorage,
): SafeStorage {
  const memory = new Map<string, string>();
  let local: Storage | undefined;
  try {
    local = getStorage();
  } catch {
    local = undefined;
  }
  let writable = false;
  if (local) {
    const probe = '__edulleo_chat_probe__';
    try {
      local.setItem(probe, '1');
      writable = true;
    } catch {
      writable = false;
    }
    try {
      local.removeItem(probe);
    } catch {
      /* 무시 */
    }
  }

  const drop = () => {
    local = undefined;
    writable = false;
  };
  const tryRemove = (k: string) => {
    try {
      local?.removeItem(k);
    } catch {
      drop();
    }
  };

  return {
    get(k) {
      if (memory.has(k)) return memory.get(k)!;
      if (!local) return null;
      try {
        const v = local.getItem(k);
        if (v !== null) memory.set(k, v); // 나중에 접근이 막혀도 이번 세션에서는 이어짐
        return v;
      } catch {
        drop();
        return null;
      }
    },
    set(k, v) {
      memory.set(k, v);
      if (!local) return;
      try {
        local.setItem(k, v);
        writable = true;
        return;
      } catch {
        /* 아래에서 옛 값을 지우고 다시 */
      }
      tryRemove(k);
      try {
        local?.setItem(k, v);
        writable = true;
      } catch {
        writable = false;
      }
    },
    remove(k) {
      memory.delete(k);
      tryRemove(k);
    },
    refresh(k) {
      // localStorage가 없거나 쓰기에 실패해 메모리에만 둔 상태면, 메모리 값이 이 탭의 정답(다른 탭과 나누지 않음)
      if (!local || !writable) return memory.get(k) ?? null;
      let v: string | null;
      try {
        v = local.getItem(k);
      } catch {
        drop();
        return memory.get(k) ?? null;
      }
      if (v === null) memory.delete(k);
      else memory.set(k, v);
      return v;
    },
    get mode() {
      return local && writable ? 'local' : 'memory';
    },
  };
}
