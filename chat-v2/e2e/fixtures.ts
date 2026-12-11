/**
 * E2E 가짜 주입 (chat/task.md CH0.5, PRD 12장).
 * 페이지가 열리기 전에(addInitScript) 아래를 바꿔 끼웁니다. 시험은 `fake` 고정값으로 처음 상태를 정하고,
 * 실행 중에는 `setFake(page, …)`로 바꿉니다(지원 여부도 함께 맞춤). 페이지 안 기록은 `fakeLog(page)`.
 * - speechSynthesis: 목소리 목록(바뀌면 voiceschanged), 말하기 결과 done | fail | silent(onstart가 오지 않음),
 *   none(API 자체가 없음). 말하는 중 speak는 줄을 섬. 취소는 시작 전 'canceled', 시작 뒤 'interrupted'.
 * - SpeechRecognition / webkitSpeechRecognition: heard(최종 결과) | error | silence(no-speech) | none(API 없음).
 *   sttLate면 abort 뒤에도 그 인식 객체로 결과가 늦게 도착(요청 번호 검사용).
 * - navigator.permissions.query({ name: 'geolocation' }): granted | prompt | denied, unsupported(API 없음).
 *   돌려준 상태 객체는 권한이 바뀌면 state가 갱신되고 change 이벤트가 옴.
 * - navigator.geolocation.getCurrentPosition: 위치 | denied | timeout, 지연(geoDelayMs), 요청 옵션 timeout 반영.
 * 시간: Playwright `page.clock.install()`을 **page.goto 전에** 부르면 이 파일의 타이머도 가짜 시계를 따릅니다
 * (설치 코드는 타이머 함수를 미리 잡아 두지 않고 호출 때 window.setTimeout을 씀).
 */
import { test as base, expect, type Page } from '@playwright/test';

export type FakeState = {
  tts: 'done' | 'fail' | 'silent' | 'none';
  /** 목소리가 있는 언어 접두사 (예: ['ko','en','ja','zh']) */
  voices: string[];
  /** 말 한 문장에 걸리는 시간(ms) */
  speakMs: number;
  stt:
    | { mode: 'heard'; text: string }
    | { mode: 'error'; error: string }
    | { mode: 'silence' }
    | { mode: 'none' };
  sttDelayMs: number;
  /** abort 뒤에도 결과를 보냄 */
  sttLate: boolean;
  permission: 'granted' | 'prompt' | 'denied' | 'unsupported';
  geo: { lat: number; lng: number; accuracy: number } | 'denied' | 'timeout';
  geoDelayMs: number;
};

/** 대전역 (코스 출발점) */
export const DAEJEON_STATION = { lat: 36.3315, lng: 127.4325, accuracy: 20 };

export const DEFAULT_FAKE: FakeState = {
  tts: 'done',
  voices: ['ko', 'en', 'ja', 'zh'],
  speakMs: 300,
  stt: { mode: 'none' },
  sttDelayMs: 300,
  sttLate: false,
  permission: 'granted',
  geo: DAEJEON_STATION,
  geoDelayMs: 50,
};

export type FakeLogEntry = { t: number; kind: string; detail?: unknown };

declare global {
  interface Window {
    __fake: {
      state: FakeState;
      log: FakeLogEntry[];
      set(patch: Partial<FakeState>): void;
    };
  }
}

/** 페이지 안에서 실행되는 설치 코드 (직렬화되므로 바깥 변수를 쓰지 않음) */
function install(initial: FakeState) {
  const w = window as unknown as Record<string, unknown>;
  const log: { t: number; kind: string; detail?: unknown }[] = [];
  const rec = (kind: string, detail?: unknown) => log.push({ t: Date.now(), kind, detail });
  let state: FakeState = { ...initial };

  // ── 말하기 ──
  const LANGS: Record<string, string> = { ko: 'ko-KR', en: 'en-US', ja: 'ja-JP', zh: 'zh-CN' };
  type U = SpeechSynthesisUtterance;
  const synthTarget = new EventTarget();
  const queue: U[] = [];
  let current: U | null = null;
  let started = false;
  let timer = 0;
  const utterEvent = (u: U, extra: Record<string, unknown> = {}) =>
    ({ utterance: u, charIndex: 0, elapsedTime: 0, ...extra }) as unknown;
  /** 현재 발화를 비운 뒤 콜백을 부르고 다음으로 — 콜백 안의 cancel()·speak()가 끝난 발화를 건드리지 않게 */
  const finish = (callback: () => void) => {
    current = null;
    started = false;
    synth.speaking = false;
    callback();
    next();
  };
  const next = () => {
    if (current || queue.length === 0) {
      synth.pending = queue.length > 0;
      return;
    }
    const u = queue.shift()!;
    current = u;
    started = false;
    synth.pending = true;
    const mode = state.tts;
    if (mode === 'silent') return; // 시작하지 않음
    timer = window.setTimeout(() => {
      if (current !== u) return;
      if (mode === 'fail') {
        rec('speak-error', { text: u.text });
        finish(() =>
          u.onerror?.(utterEvent(u, { error: 'synthesis-failed' }) as SpeechSynthesisErrorEvent),
        );
        return;
      }
      started = true;
      synth.speaking = true;
      synth.pending = queue.length > 0;
      u.onstart?.(utterEvent(u) as SpeechSynthesisEvent);
      timer = window.setTimeout(() => {
        if (current !== u) return;
        rec('speak-end', { text: u.text });
        finish(() => u.onend?.(utterEvent(u) as SpeechSynthesisEvent));
      }, state.speakMs);
    }, 20);
  };
  const synth = {
    speaking: false,
    pending: false,
    paused: false,
    onvoiceschanged: null as null | ((e: Event) => void),
    getVoices: () =>
      state.voices.map((l) => ({
        name: `Fake ${l}`,
        lang: LANGS[l] ?? l,
        localService: true,
        default: l === 'en',
        voiceURI: `fake-${l}`,
      })),
    speak(u: U) {
      rec('speak', { text: u.text, lang: u.lang });
      queue.push(u);
      next();
    },
    cancel() {
      rec('cancel');
      clearTimeout(timer);
      const u = current;
      const wasStarted = started;
      const dropped = queue.splice(0);
      current = null;
      started = false;
      synth.speaking = false;
      synth.pending = false;
      const err = (x: U, e: string) =>
        x.onerror?.(utterEvent(x, { error: e }) as SpeechSynthesisErrorEvent);
      if (u) err(u, wasStarted ? 'interrupted' : 'canceled');
      for (const d of dropped) err(d, 'canceled');
    },
    pause() {},
    resume() {},
    addEventListener: synthTarget.addEventListener.bind(synthTarget),
    removeEventListener: synthTarget.removeEventListener.bind(synthTarget),
    dispatchEvent: synthTarget.dispatchEvent.bind(synthTarget),
  };
  const voicesChanged = () => {
    const e = new Event('voiceschanged');
    synthTarget.dispatchEvent(e);
    synth.onvoiceschanged?.(e);
  };

  // ── 음성 인식 ──
  const results = (text: string) => {
    const alt = { transcript: text, confidence: 0.9 };
    const result = Object.assign([alt], { isFinal: true, item: (i: number) => [alt][i] });
    return Object.assign([result], { item: (i: number) => [result][i] });
  };
  class FakeRecognition {
    lang = '';
    continuous = false;
    interimResults = false;
    maxAlternatives = 1;
    onresult: ((e: unknown) => void) | null = null;
    onerror: ((e: unknown) => void) | null = null;
    onend: (() => void) | null = null;
    onstart: (() => void) | null = null;
    private h = 0;
    private ended = false;
    start() {
      rec('listen-start', { lang: this.lang });
      const s = state.stt;
      this.ended = false;
      this.onstart?.();
      this.h = window.setTimeout(() => {
        if (s.mode === 'heard') {
          rec('listen-result', { text: s.text, late: this.ended });
          this.onresult?.({ results: results(s.text), resultIndex: 0 });
        } else if (s.mode === 'error') {
          this.onerror?.({ error: s.error });
        } else if (s.mode === 'silence') {
          this.onerror?.({ error: 'no-speech' });
        }
        if (!this.ended) {
          this.ended = true;
          this.onend?.();
        }
      }, state.sttDelayMs);
    }
    stop() {
      this.abort();
    }
    abort() {
      rec('listen-abort');
      if (!state.sttLate) clearTimeout(this.h);
      if (this.ended) return;
      this.ended = true;
      this.onerror?.({ error: 'aborted' });
      this.onend?.();
    }
  }

  // ── 권한 ──
  const realPermissions = navigator.permissions;
  const statuses: (EventTarget & {
    name: string;
    state: string;
    onchange: null | ((e: Event) => void);
  })[] = [];
  const permissionChanged = () => {
    for (const s of statuses) {
      if (s.state === state.permission || state.permission === 'unsupported') continue;
      s.state = state.permission;
      const e = new Event('change');
      s.dispatchEvent(e);
      s.onchange?.(e);
    }
  };
  const fakePermissions = {
    query: (d: PermissionDescriptor) => {
      if (d.name !== 'geolocation')
        return realPermissions ? realPermissions.query(d) : Promise.reject(new TypeError('x'));
      rec('permission-query');
      const s = Object.assign(new EventTarget(), {
        name: 'geolocation',
        state: state.permission as string,
        onchange: null,
      });
      statuses.push(s);
      return Promise.resolve(s);
    },
  };

  // ── 위치 ──
  const geoError = (code: 1 | 3) =>
    ({
      code,
      message: code === 1 ? 'denied' : 'timeout',
      PERMISSION_DENIED: 1,
      POSITION_UNAVAILABLE: 2,
      TIMEOUT: 3,
    }) as GeolocationPositionError;
  const geolocation = {
    getCurrentPosition(ok: PositionCallback, err?: PositionErrorCallback, opts?: PositionOptions) {
      rec('geo-request', opts ?? null);
      if (state.permission === 'denied') {
        window.setTimeout(() => err?.(geoError(1)), 0);
        return;
      }
      const g = state.geo;
      const limit = opts?.timeout ?? Infinity;
      if (g === 'timeout' || state.geoDelayMs > limit) {
        // geo:'timeout'은 옵션 timeout(없으면 geoDelayMs) 뒤, 늦은 좌표는 옵션 timeout 뒤
        const at = g === 'timeout' && !Number.isFinite(limit) ? state.geoDelayMs : limit;
        window.setTimeout(() => err?.(geoError(3)), Number.isFinite(at) ? at : state.geoDelayMs);
        return;
      }
      window.setTimeout(() => {
        if (g === 'denied') {
          if (state.permission !== 'unsupported') {
            state = { ...state, permission: 'denied' };
            permissionChanged();
          }
          err?.(geoError(1));
          return;
        }
        if (state.permission === 'prompt') {
          state = { ...state, permission: 'granted' };
          permissionChanged();
        }
        ok({
          coords: {
            latitude: g.lat,
            longitude: g.lng,
            accuracy: g.accuracy,
            altitude: null,
            altitudeAccuracy: null,
            heading: null,
            speed: null,
          },
          timestamp: Date.now(),
        } as GeolocationPosition);
      }, state.geoDelayMs);
    },
    watchPosition: () => 0,
    clearWatch: () => {},
  };
  Object.defineProperty(navigator, 'geolocation', { value: geolocation, configurable: true });

  // ── 지원 여부 맞추기 (처음과 setFake 때) ──
  const define = (obj: object, key: string, value: unknown) =>
    Object.defineProperty(obj, key, { value, configurable: true, writable: true });
  // 발화 객체도 가짜로: 진짜 SpeechSynthesisUtterance는 가짜 목소리 객체를 voice로 받지 않음(TypeError)
  class FakeUtterance extends EventTarget {
    text: string;
    lang = '';
    voice: unknown = null;
    rate = 1;
    pitch = 1;
    volume = 1;
    onstart: ((e: unknown) => void) | null = null;
    onend: ((e: unknown) => void) | null = null;
    onerror: ((e: unknown) => void) | null = null;
    onboundary: ((e: unknown) => void) | null = null;
    onpause: ((e: unknown) => void) | null = null;
    onresume: ((e: unknown) => void) | null = null;
    onmark: ((e: unknown) => void) | null = null;
    constructor(text = '') {
      super();
      this.text = text;
    }
  }
  const sync = () => {
    if (state.tts === 'none') {
      delete w.speechSynthesis;
      delete w.SpeechSynthesisUtterance;
    } else {
      if (w.speechSynthesis !== synth) define(window, 'speechSynthesis', synth);
      define(window, 'SpeechSynthesisUtterance', FakeUtterance);
    }
    if (state.stt.mode === 'none') {
      delete w.SpeechRecognition;
      delete w.webkitSpeechRecognition;
    } else {
      define(window, 'SpeechRecognition', FakeRecognition);
      define(window, 'webkitSpeechRecognition', FakeRecognition);
    }
    // navigator.permissions는 프로토타입 게터라 인스턴스에 값을 덮어씀(undefined = 미지원)
    define(
      navigator,
      'permissions',
      state.permission === 'unsupported' ? undefined : fakePermissions,
    );
  };
  sync();

  Object.defineProperty(window, '__fake', {
    configurable: false,
    value: {
      get state() {
        return state;
      },
      log,
      set(patch: Partial<FakeState>) {
        const prev = state;
        state = { ...state, ...patch };
        rec('fake-set', patch);
        sync();
        if (prev.voices.join() !== state.voices.join()) voicesChanged();
        if (prev.permission !== state.permission) permissionChanged();
      },
    },
  });
}

/** 1×1 PNG (가짜 지도 타일) */
const PNG = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==',
  'base64',
);

/**
 * 가짜 타일 서버(PRD 12장 ⑮): ok = 바로 그림, fail = 연결 실패, hang = 응답 없음.
 * 네이버 지도 길찾기 새 탭도 가짜 페이지로(시험이 바깥 서버에 요청하지 않게).
 */
export type TileMode = 'ok' | 'fail' | 'hang';

export const test = base.extend<{ fake: Partial<FakeState>; tiles: TileMode }>({
  fake: [{}, { option: true }],
  tiles: ['ok', { option: true }],
  page: async ({ page, fake, tiles }, use) => {
    const ctx = page.context();
    // 바깥 요청은 모두 막고 기록 — 아래의 가짜 응답(나중에 등록한 것이 먼저)에 안 걸린 것이 있으면 시험 실패
    const external: string[] = [];
    await ctx.route(
      (url) => url.hostname !== 'localhost' && url.protocol.startsWith('http'),
      (route) => {
        external.push(route.request().url());
        return route.abort('blockedbyclient');
      },
    );
    // 웹 글꼴 CSS(Google Fonts·jsDelivr Pretendard)는 빈 CSS — 시험이 바깥 서버 속도에 기대지 않게
    await ctx.route(/^https:\/\/(fonts\.googleapis\.com|cdn\.jsdelivr\.net)\//, (route) =>
      route.fulfill({ status: 200, contentType: 'text/css', body: '' }),
    );
    await ctx.route(/^https:\/\/tile\.openstreetmap\.(org|de|fr)\//, async (route) => {
      if (tiles === 'ok') await route.fulfill({ status: 200, contentType: 'image/png', body: PNG });
      else if (tiles === 'fail') await route.abort('connectionfailed');
      // hang: 응답하지 않음
    });
    await ctx.route(/^https:\/\/(m\.)?map\.naver\.com\//, (route) =>
      route.fulfill({
        status: 200,
        contentType: 'text/html',
        body: '<title>Naver Map (fake)</title>',
      }),
    );
    await page.addInitScript(install, { ...DEFAULT_FAKE, ...fake });
    await use(page);
    expect(external, '가짜 응답이 없는 바깥 요청').toEqual([]);
  },
});

export { expect };

export async function setFake(page: Page, patch: Partial<FakeState>) {
  await page.evaluate((p) => window.__fake.set(p), patch);
}

export async function fakeLog(page: Page): Promise<FakeLogEntry[]> {
  return page.evaluate(() => window.__fake.log);
}
