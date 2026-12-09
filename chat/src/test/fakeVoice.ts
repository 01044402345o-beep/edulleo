/** 시험용 가짜 음성·듣기 (CH2.5 frame.test에서 옮김 — 화면 시험이 함께 씀) */
import { act } from '@testing-library/react';
import { vi } from 'vitest';
import { setVoice, type Voice } from '../flow/voice';
import type { ChatLang } from '../shared/lang';
import type { ListenHandle, ListenOutcome } from '../voice/listen';
import type { SpeakResult } from '../voice/speech';

// ── 가짜 음성·듣기 ──
type Call = { lines: readonly string[]; lang: ChatLang; resolve: (r: SpeakResult) => void };
export function fakeVoice(
  opts: { hasVoice?: boolean | null; supported?: boolean; listen?: boolean } = {},
) {
  const calls: Call[] = [];
  let current: Call | null = null;
  const listens: { resolve: (o: ListenOutcome) => void }[] = [];
  const speech = {
    supported: () => opts.supported ?? true,
    hasVoice: () => (opts.hasVoice === undefined ? true : opts.hasVoice),
    onVoicesChanged: () => () => {},
    cancel: vi.fn(() => current?.resolve('cancel')),
    speak: vi.fn((lines: readonly string[], lang: ChatLang) => {
      current?.resolve('cancel');
      let resolve!: (r: SpeakResult) => void;
      const done = new Promise<SpeakResult>((r) => (resolve = r));
      const call: Call = { lines, lang, resolve };
      calls.push(call);
      current = call;
      return { done, cancel: () => resolve('cancel') };
    }),
  };
  let disabled = false;
  const listener = {
    supported: () => opts.listen ?? true,
    available: () => (opts.listen ?? true) && !disabled,
    cancel: vi.fn(),
    listen: vi.fn((): ListenHandle => {
      let resolve!: (o: ListenOutcome) => void;
      const done = new Promise<ListenOutcome>((r) => (resolve = r));
      listens.push({
        resolve: (o) => {
          if (o.kind === 'denied' || o.kind === 'unavailable') disabled = true;
          resolve(o);
        },
      });
      return { done, cancel: () => resolve({ kind: 'cancel' }) };
    }),
  };
  const v = { speech, listener } as unknown as Voice;
  setVoice(v);
  const last = () => calls[calls.length - 1];
  const finish = async (r: SpeakResult) => {
    await act(async () => {
      last().resolve(r);
      await Promise.resolve();
    });
  };
  return { speech, listener, calls, last, finish, listens };
}
