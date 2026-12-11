/**
 * PRD 12장 E2E ①~⑬·⑮ (task CH4.1). ⑭(기존 앱 SW)는 e2e-sw/에서 app+chat 함께 빌드해 따로.
 * 화면 하나하나의 모양은 screens.spec·frame.spec이 보고, 여기서는 흐름을 처음부터 끝까지 봅니다.
 * 위치·음성·인식·권한은 fixtures의 가짜, 지도 타일·네이버 지도는 가짜 서버.
 */
import type { Page } from '@playwright/test';
import { en } from '../src/script/en';
import { ja } from '../src/script/ja';
import { ko, STAFF_KO } from '../src/script/ko';
import { zh } from '../src/script/zh';
import { expect, fakeLog, test } from './fixtures';

const T = { ko, en, ja, zh } as const;
type Code = keyof typeof T;
type UiKey = keyof typeof en.ui;
type LineKey = keyof typeof en.lines;
const ui = (c: Code, k: UiKey) => T[c].ui[k];
/** 말풍선 글(문장을 띄어 씀 — 일본어·중국어는 붙임) */
const said = (c: Code, k: LineKey) =>
  (T[c].lines[k] as readonly string[]).join(c === 'ja' || c === 'zh' ? '' : ' ');
const LABEL: Record<Code, string> = { ko: '한국어', en: 'English', ja: '日本語', zh: '中文' };
const btn = (page: Page, name: string) => page.getByRole('button', { name, exact: true });

const SSD = { lat: 36.3277, lng: 127.4273 };
const SEOUL = { lat: 37.5665, lng: 126.978, accuracy: 20 };

async function chooseLang(page: Page, c: Code) {
  await page.goto('./#/');
  await btn(page, LABEL[c]).click();
}

/** 저장 기록을 직접 씀(새로고침 시험) */
async function writeSaved(page: Page, rec: Record<string, unknown>) {
  await page.evaluate((r) => {
    localStorage.setItem(
      'edulleo-chat',
      JSON.stringify({
        lang: 'en',
        courseId: null,
        visited: [],
        cart: null,
        soundOn: true,
        ...r,
        savedAt: Date.now(),
      }),
    );
  }, rec);
}

/** C5: 네이버 지도 새 탭을 열고 닫은 뒤 C6으로(자동 복귀가 먼저 오면 그대로, 아니면 [I'm back]) */
async function openMapAndReturn(page: Page, c: Code) {
  const popup = page.context().waitForEvent('page');
  await page.locator('a.link-ans').click();
  await (await popup).close();
  await page.bringToFront();
  if (!/#\/arrive\//.test(page.url())) await btn(page, ui(c, 'imBack')).click();
  await expect(page).toHaveURL(/#\/arrive\//);
}

/** 한 정류장: C4에서 안 가 본 첫 곳 → C5 → C6 [I'm here!] → C7(주문) 또는 C7b → C8 */
async function visitNext(page: Page, c: Code) {
  const next = page
    .locator('.stop-btn')
    .filter({ hasNot: page.locator('.stop-no', { hasText: '✓' }) })
    .first();
  await next.click();
  await expect(page).toHaveURL(/#\/go\//);
  await openMapAndReturn(page, c);
  await btn(page, ui(c, 'imHere')).click();
  await expect(page).toHaveURL(/#\/(order|place)\//);
  if (/#\/order\//.test(page.url())) {
    await page.locator('.menu-card').first().locator('.qty button').last().click();
    await page.locator('.order-bar .ans.primary').click();
    await expect(page.getByTestId('order-ko')).toBeVisible();
    // 한국어 사용자: 발음·뜻·한국어로 듣기 없음(PRD 4.4), 다른 언어: 있음
    if (c === 'ko') {
      await expect(page.locator('.okcard-pr, .okcard-mn')).toHaveCount(0);
      await expect(btn(page, ui(c, 'playKorean'))).toHaveCount(0);
    } else {
      await expect(page.locator('.okcard-pr')).toBeVisible();
      await expect(page.locator('.okcard-mn')).toBeVisible();
      await expect(btn(page, ui(c, 'playKorean'))).toBeVisible();
    }
    await btn(page, ui(c, 'done')).click();
    await btn(page, ui(c, 'yes')).click();
  } else {
    // 장소 이야기: 아직 말하는 중이면 [Skip all], 이미 끝났으면 저절로 C8 → C4
    const skip = btn(page, ui(c, 'skipAll'));
    await skip.click({ timeout: 1500 }).catch(() => {});
    await expect(page).toHaveURL(/#\/(course\/[^/]+\/map|next\/.+)$/, { timeout: 20_000 });
  }
}

test.describe('① 두 코스 × 네 언어 완주', () => {
  test.use({ fake: { speakMs: 30, permission: 'prompt' } });
  for (const c of Object.keys(T) as Code[]) {
    for (const k of [0, 1]) {
      test(`${c} · 코스 ${k + 1}`, async ({ page }) => {
        test.setTimeout(120_000);
        await chooseLang(page, c);
        await expect(page).toHaveURL(/#\/near$/, { timeout: 15_000 }); // C1 인사 끝나면 저절로
        await btn(page, ui(c, 'useLocation')).click();
        await page.locator('.course-card').nth(k).click();
        await expect(page).toHaveURL(/#\/course\/[^/]+\/intro$/);
        await btn(page, ui(c, 'skipAll')).click();
        await expect(page).toHaveURL(/#\/course\/[^/]+\/map$/, { timeout: 15_000 });
        for (let i = 0; i < 4; i++) {
          await visitNext(page, c);
          if (i < 3) await expect(page).toHaveURL(/#\/course\/[^/]+\/map$/);
        }
        await expect(page).toHaveURL(/#\/next\//);
        await expect(page.locator('.bubble')).toContainText(T[c].lines.finished[0]);
        await expect(btn(page, ui(c, 'tryOtherCourse'))).toBeVisible();
      });
    }
  }
});

test.describe('② 위치 거절', () => {
  test.use({ fake: { permission: 'prompt', geo: 'denied', tts: 'silent' } });
  test('[Use my location] → 거절 → 모든 코스, ⋯ 메뉴에 다시 쓰기', async ({ page }) => {
    await chooseLang(page, 'en');
    await page.goto('./#/near');
    await btn(page, ui('en', 'useLocation')).click();
    await expect(page.locator('.bubble')).toContainText(said('en', 'allCourses'));
    await expect(page.locator('.course-card')).toHaveCount(2);
    await page.getByRole('button', { name: ui('en', 'more') }).click();
    await expect(
      page.getByRole('dialog').getByRole('button', { name: ui('en', 'useLocation') }),
    ).toBeVisible();
  });
});

test.describe('③ 대전 밖 + 시연용 위치', () => {
  test.use({ fake: { permission: 'prompt', geo: SEOUL, tts: 'silent' } });
  test("멀다 → [Pretend I'm in Daejeon] → 가까운 코스 + Demo location", async ({ page }) => {
    await chooseLang(page, 'en');
    await page.goto('./#/near');
    await btn(page, ui('en', 'useLocation')).click();
    await expect(page.locator('.bubble')).toContainText(T.en.lines.far[0]);
    await expect(page.getByText(ui('en', 'demoLocation'))).toHaveCount(0);
    await btn(page, ui('en', 'pretendDaejeon')).click();
    await expect(page.getByText(ui('en', 'demoLocation'))).toBeVisible();
    await expect(page.locator('.course-card')).toHaveCount(2);
  });
});

test.describe('④ 음성 없음·음성 실패 → 자동 진행 없음', () => {
  test.describe('목소리 없음', () => {
    // 영어 목소리만 없음(목록이 아예 비면 '아직 불러오는 중'으로 봄)
    test.use({ fake: { voices: ['ko'] } });
    test('C1: 자막만 + 안내, 저절로 넘어가지 않음', async ({ page }) => {
      await chooseLang(page, 'en');
      await expect(page.getByText(ui('en', 'textOnly'))).toBeVisible();
      await expect(page.locator('.bubble')).toContainText(T.en.lines.noVoice[0]);
      await page.waitForTimeout(2500);
      await expect(page).toHaveURL(/#\/hello$/);
    });
  });
  test.describe('말하기 실패', () => {
    test.use({ fake: { tts: 'fail' } });
    test('C1: [↺ Play again]이 나오고 멈춤', async ({ page }) => {
      await chooseLang(page, 'en');
      await expect(btn(page, ui('en', 'playAgain'))).toBeVisible();
      await page.waitForTimeout(2500);
      await expect(page).toHaveURL(/#\/hello$/);
    });
  });
});

test.describe('⑤ 말로 고르기 (C4)', () => {
  const toMap = async (page: Page) => {
    await chooseLang(page, 'en');
    await page.goto('./#/course/downtown-halfday/map');
    await expect(page.locator('.stop-btn')).toHaveCount(4);
  };
  test.describe('성공', () => {
    test.use({ fake: { tts: 'silent', stt: { mode: 'heard', text: 'number two' } } });
    test('"number two" → 2번 C5', async ({ page }) => {
      await toMap(page);
      await btn(page, ui('en', 'sayIt')).click();
      await expect(page).toHaveURL(/#\/go\/eun$/);
    });
  });
  test.describe('못 알아들음', () => {
    test.use({ fake: { tts: 'silent', stt: { mode: 'heard', text: 'banana pancake' } } });
    test('다시 묻기, 두 번 실패하면 "Buttons work too!"', async ({ page }) => {
      await toMap(page);
      await btn(page, ui('en', 'sayIt')).click();
      await expect(page.locator('.mic-note')).toContainText(T.en.lines.notCaught[0]);
      await btn(page, ui('en', 'sayIt')).click();
      await expect(page.getByText(ui('en', 'buttonsWorkToo'))).toBeVisible();
      await expect(page).toHaveURL(/#\/course\/downtown-halfday\/map$/);
    });
  });
  test.describe('오류', () => {
    test.use({ fake: { tts: 'silent', stt: { mode: 'error', error: 'not-allowed' } } });
    test('마이크 거절 → 안내 + 마이크 숨김', async ({ page }) => {
      await toMap(page);
      await btn(page, ui('en', 'sayIt')).click();
      await expect(page.locator('.mic-note')).toContainText(T.en.lines.micOff[0]);
      await expect(btn(page, ui('en', 'sayIt'))).toHaveCount(0);
    });
  });
  test.describe('늦은 결과', () => {
    test.use({
      fake: {
        tts: 'silent',
        stt: { mode: 'heard', text: 'four' },
        sttDelayMs: 1500,
        sttLate: true,
      },
    });
    test('듣는 중 버튼으로 고르면 늦게 온 "four"는 무시', async ({ page }) => {
      await toMap(page);
      await btn(page, ui('en', 'sayIt')).click();
      await page.locator('.stop-btn').first().click();
      await expect(page).toHaveURL(/#\/go\/ssd$/);
      await page.waitForTimeout(2000);
      await expect(page).toHaveURL(/#\/go\/ssd$/);
    });
  });
});

test.describe('⑥~⑧ 네이버 지도 → 돌아옴', () => {
  test.use({ fake: { tts: 'silent', permission: 'prompt' } });

  test('⑥ 링크 주소 + visibilitychange·pageshow가 함께 와도 C6 한 번', async ({ page }) => {
    await page.clock.install();
    await chooseLang(page, 'en');
    await page.goto('./#/go/ssd');
    // 성심당 본점 데이터(경도,위도,한국어 이름) 그대로
    await expect(page.locator('a.link-ans')).toHaveAttribute(
      'href',
      `https://map.naver.com/p/directions/-/${SSD.lng},${SSD.lat},${encodeURIComponent('성심당 본점')},,/-/walk`,
    );
    // C6으로 가는 이동(pushState·replaceState) 수 세기
    await page.evaluate(() => {
      const w = window as unknown as { arrives: number };
      w.arrives = 0;
      for (const k of ['pushState', 'replaceState'] as const) {
        const orig = history[k].bind(history);
        history[k] = (data: unknown, unused: string, url?: string | URL | null) => {
          if (String(url ?? '').includes('#/arrive/')) w.arrives++;
          orig(data, unused, url);
        };
      }
    });
    const popup = page.context().waitForEvent('page');
    await page.locator('a.link-ans').click();
    await (await popup).close();
    await page.clock.fastForward(6000);
    await page.evaluate(() => {
      document.dispatchEvent(new Event('visibilitychange'));
      window.dispatchEvent(new PageTransitionEvent('pageshow', { persisted: true }));
      document.dispatchEvent(new Event('visibilitychange'));
    });
    await expect(page).toHaveURL(/#\/arrive\/ssd$/);
    await page.waitForTimeout(300);
    expect(await page.evaluate(() => (window as unknown as { arrives: number }).arrives)).toBe(1);
  });

  test('⑦ 새로고침: 5초 넘은 기록 → C6, 5초 미만·6시간 초과 → 그대로', async ({ page }) => {
    await chooseLang(page, 'en');
    await writeSaved(page, { pending: { placeId: 'ssd', openedAt: Date.now() - 6_000 } });
    await page.goto('./#/go/ssd');
    await page.reload();
    await expect(page).toHaveURL(/#\/arrive\/ssd$/);

    await page.goto('./#/go/ssd');
    await writeSaved(page, { pending: { placeId: 'ssd', openedAt: Date.now() - 1_000 } });
    await page.reload();
    await page.waitForTimeout(800);
    await expect(page).toHaveURL(/#\/go\/ssd$/);

    await writeSaved(page, {
      pending: { placeId: 'ssd', openedAt: Date.now() - 6 * 60 * 60 * 1000 - 1_000 },
    });
    await page.reload();
    await page.waitForTimeout(800);
    await expect(page).toHaveURL(/#\/go\/ssd$/);
    // 6시간 넘은 기록은 버려져 [I'm back]도 없음
    await expect(btn(page, ui('en', 'imBack'))).toHaveCount(0);
  });

  test("⑧ [I'm back]: 바로 돌아와도(5초 안) 직접 C6", async ({ page }) => {
    await chooseLang(page, 'en');
    await page.goto('./#/go/sy');
    const popup = page.context().waitForEvent('page');
    await page.locator('a.link-ans').click();
    await (await popup).close();
    await expect(page).toHaveURL(/#\/go\/sy$/);
    await btn(page, ui('en', 'imBack')).click();
    await expect(page).toHaveURL(/#\/arrive\/sy$/);
    await expect(page.locator('.bubble')).toContainText('Did you arrive at');
  });
});

test.describe('⑨ 도착 위치', () => {
  test.describe('정확도 낮음', () => {
    test.use({ fake: { tts: 'silent', geo: { ...SSD, accuracy: 80 } } });
    test('가까워도 정확도 80m → 질문', async ({ page }) => {
      await chooseLang(page, 'en');
      await page.goto('./#/go/ssd');
      await openMapAndReturn(page, 'en');
      await page.waitForTimeout(500);
      await expect(page.locator('.bubble')).toContainText('Did you arrive at');
      await expect(page.getByText(/You made it/)).toHaveCount(0);
    });
  });
  test.describe('늦은 응답', () => {
    test.use({ fake: { tts: 'silent', geo: { ...SSD, accuracy: 10 }, geoDelayMs: 2500 } });
    test('측정 중 [Not yet]을 누르면 늦게 온 "도착" 응답은 무시', async ({ page }) => {
      await chooseLang(page, 'en');
      await page.goto('./#/go/ssd');
      await openMapAndReturn(page, 'en');
      const popup = page.context().waitForEvent('page');
      await page.getByRole('link', { name: ui('en', 'notYet') }).click();
      await (await popup).close();
      await page.waitForTimeout(3000);
      await expect(page.getByText(/You made it/)).toHaveCount(0);
      await expect(page).toHaveURL(/#\/arrive\/ssd$/);
    });
  });
});

test.describe('⑪ 움직임 줄이기', () => {
  test.use({ fake: { tts: 'silent' } });
  test('반복 애니메이션 없음 (C1·C3·C4·C6 갸웃)', async ({ page }) => {
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await chooseLang(page, 'en');
    const loops = () =>
      page.evaluate(
        () =>
          document
            .getAnimations()
            .filter(
              (a) =>
                a.playState === 'running' && a.effect?.getComputedTiming().iterations === Infinity,
            ).length,
      );
    for (const hash of [
      '#/hello',
      '#/course/downtown-halfday/intro',
      '#/course/downtown-halfday/map',
      '#/arrive/ssd',
    ]) {
      await page.goto('./' + hash);
      await page.waitForTimeout(700);
      expect(await loops(), hash).toBe(0);
    }
  });
});

/** 키보드만: Tab으로 이름이 맞는 곳까지 가서 Enter */
async function keyTo(page: Page, name: string | RegExp) {
  // 단계가 바뀌면 앱이 초점을 말풍선으로 옮김 — 그 뒤에 Tab을 시작(사람 속도)
  await page.waitForTimeout(200);
  const seen: string[] = [];
  for (let i = 0; i < 80; i++) {
    await page.keyboard.press('Tab');
    const label = await page.evaluate(() => {
      const el = document.activeElement as HTMLElement | null;
      if (!el || el === document.body) return ''; // 한 바퀴 돌아 문서에 머묾
      // 접근 이름처럼: aria-label, 없으면 글 전체(화면에 안 보이는 sr-only 포함)
      return (el?.getAttribute('aria-label') ?? el?.textContent ?? '').replace(/\s+/g, ' ').trim();
    });
    seen.push(label.slice(0, 40));
    if (typeof name === 'string' ? label === name : name.test(label)) {
      await page.keyboard.press('Enter');
      return;
    }
  }
  throw new Error(
    `키보드로 찾지 못함: ${name} (${page.url()}) 지나친 것: ${[...new Set(seen)].join(' | ')}`,
  );
}

test.describe('⑫ 키보드만으로 완주', () => {
  test.use({ fake: { speakMs: 30, permission: 'prompt' } });
  test('en · 원도심 코스: 언어 → 코스 → 4곳 → 완주, 직원 화면 닫으면 초점 복귀', async ({
    page,
  }) => {
    test.setTimeout(150_000);
    await page.goto('./#/');
    await keyTo(page, 'English');
    await expect(page).toHaveURL(/#\/near$/, { timeout: 15_000 });
    await keyTo(page, ui('en', 'useLocation'));
    await keyTo(page, /Downtown/);
    await keyTo(page, ui('en', 'skipAll'));
    await expect(page).toHaveURL(/#\/course\/downtown-halfday\/map$/, { timeout: 15_000 });
    let staffChecked = false;
    for (let i = 0; i < 4; i++) {
      await keyTo(page, new RegExp(`${ui('en', 'stopLabel').replace('{n}', String(i + 1))} `));
      await expect(page).toHaveURL(/#\/go\//);
      const popup = page.context().waitForEvent('page');
      await keyTo(page, ui('en', 'openNaver'));
      await (await popup).close();
      await page.bringToFront();
      await keyTo(page, ui('en', 'imBack'));
      await keyTo(page, ui('en', 'imHere'));
      await expect(page).toHaveURL(/#\/(order|place)\//);
      if (/#\/order\//.test(page.url())) {
        await keyTo(page, new RegExp(`^${ui('en', 'addOne')} — `));
        await expect(page.locator('.menu-card output').first()).toHaveText('1');
        await keyTo(page, ui('en', 'makeOrder'));
        if (!staffChecked) {
          await keyTo(page, ui('en', 'showStaff'));
          await expect(page).toHaveURL(/#\/staff\//);
          // 열면 [이 주문 가능해요]에 초점 → Enter = 직원 응답 → 응답 단계 → [Done ✓]
          await expect(btn(page, STAFF_KO.ok)).toBeFocused();
          await page.keyboard.press('Enter');
          await expect(page.getByTestId('reply-text')).toHaveText(ui('en', 'staffOk'));
          await keyTo(page, ui('en', 'done'));
          await keyTo(page, ui('en', 'nextStop'));
          staffChecked = true;
        } else {
          await keyTo(page, ui('en', 'done'));
          await keyTo(page, ui('en', 'nextStop'));
        }
      } else {
        // 장소 이야기는 음성이 끝나면 저절로 C8 → C4(짧은 가짜 음성이라 금방)
        await expect(page).toHaveURL(/#\/(course\/[^/]+\/map|next\/.+)$/, { timeout: 20_000 });
      }
    }
    await expect(page).toHaveURL(/#\/next\//);
    await expect(page.locator('.bubble')).toContainText(T.en.lines.finished[0]);
    expect(staffChecked).toBe(true);
  });
});

test.describe('⑬ 수량·포장 불가 가게', () => {
  test.use({ fake: { tts: 'silent' } });
  test('생일집(포장 불가): 1~9, 전환 없음 + Eat-in only', async ({ page }) => {
    await chooseLang(page, 'en');
    await page.goto('./#/order/sj');
    const card = page.locator('.menu-card').first();
    const plus = card.locator('.qty button').last();
    for (let i = 0; i < 9; i++) await plus.click();
    await expect(card.locator('output')).toHaveText('9');
    await expect(plus).toBeDisabled();
    await expect(page.getByText(ui('en', 'eatInOnly'))).toBeVisible();
    await expect(btn(page, ui('en', 'takeout'))).toHaveCount(0);
    await page.locator('.order-bar .ans.primary').click();
    await expect(page.getByTestId('order-ko')).not.toContainText('포장');
    await page.goBack();
    const minus = card.locator('.qty button').first();
    for (let i = 0; i < 9; i++) await minus.click();
    await expect(page.locator('.order-bar')).toHaveCount(0);
  });
});

test.describe('⑮ 지도 약도 대체', () => {
  const sketchOnce = async (page: Page) => {
    await expect(page.getByTestId('map-sketch')).toBeVisible();
    await expect(page.locator('.cmap-note--offline')).toHaveCount(1);
    await expect(page.locator('.bubble')).toContainText(T.en.lines.sketchMap[0]);
  };

  test.describe('오프라인', () => {
    test.use({ fake: { tts: 'silent' } });
    test('열린 뒤 오프라인으로 C4 → 약도, 핀 Enter → C5, 다시 온라인이어도 약도 유지', async ({
      page,
      context,
    }) => {
      await chooseLang(page, 'en');
      await page.goto('./#/course/downtown-halfday/intro');
      await context.setOffline(true);
      await page.evaluate(() => (location.hash = '#/course/downtown-halfday/map'));
      await sketchOnce(page);
      await context.setOffline(false);
      await page.evaluate(() => dispatchEvent(new Event('online')));
      await page.waitForTimeout(500);
      await expect(page.getByTestId('map-sketch')).toBeVisible();
      await page.getByTestId('map-pin-mus').focus();
      await page.keyboard.press('Enter');
      await expect(page).toHaveURL(/#\/go\/mus$/);
    });
    test('보는 중 offline → 약도, 버튼으로 C5', async ({ page, context }) => {
      await chooseLang(page, 'en');
      await page.goto('./#/course/downtown-halfday/map');
      await expect(page.locator('.stop-btn')).toHaveCount(4);
      await context.setOffline(true);
      await sketchOnce(page);
      await page.locator('.stop-btn').nth(1).click();
      await expect(page).toHaveURL(/#\/go\/eun$/);
      await context.setOffline(false);
    });
  });

  test.describe('타일 실패', () => {
    test.use({ fake: { tts: 'silent' }, tiles: 'fail' });
    test('타일이 실패하면 약도', async ({ page }) => {
      await chooseLang(page, 'en');
      await page.goto('./#/course/jungang-market/map');
      await sketchOnce(page);
    });
  });

  test.describe('타일 응답 없음', () => {
    test.use({ fake: { tts: 'silent' }, tiles: 'hang' });
    test('타일 요청 뒤 8초 직전엔 타일 지도, 지나면 약도 (가짜 시계)', async ({ page }) => {
      await page.clock.install();
      await chooseLang(page, 'en');
      const tile = page.waitForRequest(/tile\.openstreetmap\.org/);
      await page.goto('./#/course/jungang-market/map');
      await tile;
      // 시계를 멈춰 진짜 시간이 흘러도 앱 시간은 그대로 — 경계 전후를 정확히
      await page.clock.pauseAt((await page.evaluate(() => Date.now())) + 50);
      await page.clock.runFor(7_500);
      await expect(page.getByTestId('map-sketch')).toHaveCount(0);
      await expect(page.locator('.leaflet-container')).toBeVisible();
      await page.clock.runFor(1_000); // 요청 뒤 약 8.5초
      await expect(page.getByTestId('map-sketch')).toBeVisible();
      await page.clock.resume();
      await sketchOnce(page);
    });
  });

  test.describe('핀냥 말 한 번', () => {
    test.use({ fake: { speakMs: 30 } });
    test('약도로 바뀐 뒤 offline·online이 거듭 와도 약도 안내 말은 한 번', async ({
      page,
      context,
    }) => {
      await chooseLang(page, 'en');
      await page.goto('./#/course/downtown-halfday/map');
      await expect(page.locator('.stop-btn')).toHaveCount(4);
      await context.setOffline(true);
      await sketchOnce(page);
      // 안내 두 문장 각각: 말하기 시작·끝 횟수
      const counts = async () => {
        const log = await fakeLog(page);
        return T.en.lines.sketchMap.map((s) => {
          const has = (k: string) =>
            log.filter(
              (e) => e.kind === k && String((e.detail as { text?: string }).text).includes(s),
            ).length;
          return [has('speak'), has('speak-end')];
        });
      };
      // 끝까지 말함(두 문장 모두 speak-end) — 그 뒤 반복 이벤트
      await expect.poll(counts).toEqual([
        [1, 1],
        [1, 1],
      ]);
      for (let i = 0; i < 3; i++) {
        await context.setOffline(false);
        await page.evaluate(() => dispatchEvent(new Event('online')));
        await context.setOffline(true);
        await page.evaluate(() => dispatchEvent(new Event('offline')));
        await page.waitForTimeout(300);
      }
      expect(await counts()).toEqual([
        [1, 1],
        [1, 1],
      ]);
      await expect(page.locator('.cmap-note--offline')).toHaveCount(1);
      await context.setOffline(false);
    });
  });
});

test.describe('⑩ 360×640 포함 겹침 없음 (주요 화면)', () => {
  test.use({ fake: { tts: 'silent' } });
  /** 위쪽 내용·답·마이크·말풍선·제어·핀냥 자리가 서로 겹치지 않음 */
  async function noOverlap(page: Page, where: string) {
    await page.waitForTimeout(400); // 핀냥 자리 옮김 움직임이 끝나게
    const hits = await page.evaluate(() => {
      const sel = ['.top', '.answers', '.mic-wrap', '.bubble', '.ctrl', '.py-slot'];
      const boxes = sel.flatMap((s) =>
        [...document.querySelectorAll<HTMLElement>(s)]
          .map((el) => ({ s, r: el.getBoundingClientRect() }))
          .filter((b) => b.r.width > 0 && b.r.height > 0),
      );
      const out: string[] = [];
      for (let i = 0; i < boxes.length; i++)
        for (let j = i + 1; j < boxes.length; j++) {
          const a = boxes[i].r;
          const b = boxes[j].r;
          const w = Math.min(a.right, b.right) - Math.max(a.left, b.left);
          const h = Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top);
          if (w > 1 && h > 1) out.push(`${boxes[i].s} × ${boxes[j].s}`);
        }
      return out;
    });
    expect(hits, where).toEqual([]);
  }

  test('C1·C2·C3·C4·C5·C6·C7(메뉴·카드·done)·C7b·C8', async ({ page }) => {
    test.setTimeout(90_000);
    await chooseLang(page, 'en');
    await noOverlap(page, 'C1');
    await page.goto('./#/near');
    await btn(page, ui('en', 'useLocation')).click();
    await expect(page.locator('.course-card')).toHaveCount(2);
    await noOverlap(page, 'C2');
    for (const [hash, where] of [
      ['#/course/downtown-halfday/intro', 'C3'],
      ['#/course/downtown-halfday/map', 'C4'],
      ['#/go/ssd', 'C5'],
      ['#/arrive/ssd', 'C6'],
      ['#/place/eun', 'C7b'],
    ] as const) {
      await page.goto('./' + hash);
      await expect(page.locator('.bubble')).toBeVisible();
      await noOverlap(page, where);
    }
    await page.goto('./#/order/ssd');
    await page.locator('.menu-card').first().locator('.qty button').last().click();
    await noOverlap(page, 'C7 메뉴');
    await page.locator('.order-bar .ans.primary').click();
    await expect(page.getByTestId('order-ko')).toBeVisible();
    await noOverlap(page, 'C7 카드');
    await btn(page, ui('en', 'done')).click();
    await expect(btn(page, ui('en', 'yes'))).toBeVisible();
    await noOverlap(page, 'C7 done');
    // C8 완주: 원도심 4곳 다녀옴 기록
    await page.evaluate(() => {
      const raw = JSON.parse(localStorage.getItem('edulleo-chat') ?? '{}');
      raw.visited = ['ssd', 'eun', 'mus', 'gwc'];
      raw.savedAt = Date.now();
      localStorage.setItem('edulleo-chat', JSON.stringify(raw));
    });
    await page.reload(); // 기록을 다시 읽음(주소를 먼저 바꾸면 앱이 기록을 덮어씀)
    await page.goto('./#/next/gwc');
    await expect(btn(page, ui('en', 'tryOtherCourse'))).toBeVisible();
    await noOverlap(page, 'C8');
  });
});
