import { COURSE_GUIDES, courses, PLACE_GUIDES, places } from '../shared/data';
import { CHAT_LANGS } from '../shared/lang';
import type { Lang } from '../shared/types';
import { PLACE_GUIDES_KO } from './guides.ko';
import {
  courseGuide,
  courseTitle,
  fill,
  joinSentences,
  line,
  placeGuide,
  placeName,
  SCRIPTS,
  splitSentences,
  toBubbles,
  ui,
  type LineKey,
  type UiKey,
} from './index';
import { STAFF_KO } from './ko';
import { GUIDE_REPLACE } from './overrides';

const HANGUL = /[ᄀ-ᇿ㄰-㆏가-힯]/;
const FOREIGN: readonly Lang[] = ['en', 'ja', 'zh'];
/** 새 앱이 읽는 장소 원고 = 주문 없는 장소 (C7b) */
const STORY_PLACES = places.filter((p) => !p.menu || p.menu.length === 0).map((p) => p.id);
const holes = (s: string) => [...s.matchAll(/\{(\w+)\}/g)].map((m) => m[1]).sort();
/** 원고를 실제 문장 단위로 */
const usedSentences = (lang: Lang | 'ko') =>
  [
    ...courses.flatMap((c) => courseGuide(lang, c.id).flat()),
    ...STORY_PLACES.flatMap((id) => placeGuide(lang, id).flat()),
  ].flatMap(splitSentences);
const allText = (lang: Lang | 'ko') => {
  const t = SCRIPTS[lang];
  return [...Object.values(t.lines).flat(), ...Object.values(t.ui)];
};
const SAMPLE = { n: 2, total: 5, place: 'Sungsimdang', km: '2.2', min: 6, h: 3 };

/** PRD 4장·7.4·8장·11장이 부르는 핀냥 말·문구 (네 언어 모두 빠지면 여기서 잡힘) */
const REQUIRED_LINES: readonly LineKey[] = [
  'chooseLang',
  'greet',
  'askLocation',
  'nearOne',
  'nearMany',
  'far',
  'allCourses',
  'showWholeCourse',
  'whereFirst',
  'whereNext',
  'sketchMap',
  'confirmStop',
  'madeIt',
  'didArrive',
  'orderAsk',
  'goodChoice',
  'orderCard',
  'wentWell',
  'replyOk',
  'replySold',
  'replySuggest',
  'replyWait',
  'replyPay',
  'replyAsk',
  'orderUpdated',
  'answerShow',
  'finished',
  'notCaught',
  'micOff',
  'voiceInputOff',
  'speakFail',
  'voicePrivacy',
  'noVoice',
];
const REQUIRED_UI: readonly UiKey[] = [
  'useLocation',
  'showAllCourses',
  'pretendDaejeon',
  'demoLocation',
  'textOnly',
  'lastTime',
  'aBitFarther',
  'toStart',
  'next',
  'pause',
  'resume',
  'again',
  'skipAll',
  'walkMin',
  'mapFallback',
  'openNaver',
  'chooseAnother',
  'imBack',
  'imHere',
  'notYet',
  'chooseAnotherStop',
  'notHereYet',
  'takeout',
  'eatHere',
  'eatInOnly',
  'makeOrder',
  'playKorean',
  'noKoreanVoice',
  'showStaff',
  'close',
  'done',
  'yes',
  'nextStop',
  'staffReply',
  'staffOk',
  'staffSold',
  'staffSuggest',
  'staffWait',
  'staffWaitMin',
  'staffPay',
  'staffPayWon',
  'staffAskQty',
  'staffAskTakeout',
  'orderStaffSaw',
  'restKept',
  'removeItem',
  'chooseElse',
  'changeTo',
  'addOrChange',
  'okWait',
  'yesRight',
  'changeQty',
  'updatedOrder',
  'showStaffAgain',
  'chgAdd',
  'chgRemove',
  'chgQty',
  'chgToGo',
  'chgEatHere',
  'yourAnswer',
  'history',
  'histStaff',
  'histYou',
  'soldOutStaff',
  'actRemove',
  'actSwap',
  'actPickOther',
  'actWaitOk',
  'backToOrder',
  'backToStart',
  'tryOtherCourse',
  'priceAskStaff',
  'allergyNotChecked',
  'allergyAskStaff',
  'sampleInfo',
  'playAgain',
  'play',
  'listening',
  'buttonsWorkToo',
  'more',
  'changeLanguage',
  'soundOn',
  'soundOff',
  'startOver',
  'info',
  'infoSample',
  'infoCredits',
  'infoPrivacy',
  'infoVoice',
  'infoUpdate',
];

describe('대본 표 (4개 언어)', () => {
  it('네 언어의 키 집합이 같고 빈 값이 없음', () => {
    const keys = (lang: keyof typeof SCRIPTS) => ({
      lines: Object.keys(SCRIPTS[lang].lines).sort(),
      ui: Object.keys(SCRIPTS[lang].ui).sort(),
    });
    for (const lang of CHAT_LANGS) {
      expect(keys(lang), lang).toEqual(keys('en'));
      for (const s of allText(lang)) expect(s.trim(), lang).not.toBe('');
    }
  });

  it('PRD가 부르는 문구가 모두 있음', () => {
    expect(REQUIRED_LINES.filter((k) => !(k in SCRIPTS.en.lines))).toEqual([]);
    expect(REQUIRED_UI.filter((k) => !(k in SCRIPTS.en.ui))).toEqual([]);
    // 직원 화면(PRD C7c): 정상 응답 문구와 버튼 순서
    expect(STAFF_KO.ok).toBe('이 주문 가능해요');
    expect([STAFF_KO.sold, STAFF_KO.wait, STAFF_KO.pay]).toEqual([
      '품절·변경',
      '잠시만요',
      '계산대 결제',
    ]);
  });

  it('직원 쪽 한국어(STAFF_KO): 빈 값 없음, 한글만 쓰는 고정 문구', () => {
    for (const [k, v] of Object.entries(STAFF_KO)) {
      expect(v.trim(), k).not.toBe('');
      expect(HANGUL.test(v), k).toBe(true);
    }
  });

  it('말풍선 하나는 실제 문장 1~2개 (PRD 10장)', () => {
    for (const lang of CHAT_LANGS)
      for (const k of Object.keys(SCRIPTS.en.lines) as LineKey[]) {
        const n = line(lang, k, SAMPLE).flatMap(splitSentences).length;
        expect(n, `${lang}.${k}`).toBeGreaterThanOrEqual(1);
        expect(n, `${lang}.${k}`).toBeLessThanOrEqual(2);
      }
  });

  it('{자리} 이름이 네 언어에서 같음', () => {
    for (const lang of CHAT_LANGS) {
      for (const k of Object.keys(SCRIPTS.en.lines) as LineKey[])
        expect(holes(SCRIPTS[lang].lines[k].join(' ')), `${lang}.${k}`).toEqual(
          holes(SCRIPTS.en.lines[k].join(' ')),
        );
      for (const k of Object.keys(SCRIPTS.en.ui) as UiKey[])
        expect(holes(SCRIPTS[lang].ui[k]), `${lang}.${k}`).toEqual(holes(SCRIPTS.en.ui[k]));
    }
  });

  it('영어·일본어·중국어 대본에 한글 0', () => {
    for (const lang of FOREIGN)
      for (const s of allText(lang)) expect(HANGUL.test(s), `${lang}: ${s}`).toBe(false);
  });

  it('fill·line·ui', () => {
    expect(fill('Stop {n}, {place}', { n: 2, place: 'X' })).toBe('Stop 2, X');
    expect(() => fill('{n}')).toThrow();
    expect(line('en', 'confirmStop', { n: 1, place: 'Sungsimdang' })[0]).toBe(
      'Okay, stop 1, Sungsimdang.',
    );
    expect(ui('ko', 'walkMin', { min: 6 })).toBe('약 6분');
    expect(joinSentences('ja', ['あ。', 'い。'])).toBe('あ。い。');
    expect(joinSentences('ko', ['가.', '나.'])).toBe('가. 나.');
  });

  it('코스·장소 이름이 네 언어 모두 있음 (한국어 코스 이름 포함)', () => {
    for (const lang of CHAT_LANGS) {
      for (const c of courses) expect(courseTitle(lang, c).trim()).not.toBe('');
      for (const p of places) expect(placeName(lang, p).trim()).not.toBe('');
    }
    expect(courses.map((c) => courseTitle('ko', c))).toEqual([
      '원도심 반나절 코스',
      '중앙시장 먹거리 산책',
    ]);
  });
});

describe('문장 나누기·2문장 묶기', () => {
  it('소수점은 문장 끝이 아니고, 한 문자열의 두 문장은 나눔', () => {
    expect(splitSentences('The walk is about 2.2 kilometers. Enjoy!')).toEqual([
      'The walk is about 2.2 kilometers.',
      'Enjoy!',
    ]);
    expect(splitSentences('約2.2キロです。楽しんでね！')).toEqual([
      '約2.2キロです。',
      '楽しんでね！',
    ]);
    expect(splitSentences('“天空之路”。晚上见！')).toEqual(['“天空之路”。', '晚上见！']);
    expect(splitSentences('가운데 계단은 꼭 보세요. 인기 있는 사진 명소예요.')).toHaveLength(2);
  });

  it('말줄임표·약어·따옴표 안 감탄·붙은 부호', () => {
    expect(splitSentences('Wait... Go now.')).toEqual(['Wait...', 'Go now.']);
    expect(splitSentences('잠깐만요… 이제 가요.')).toEqual(['잠깐만요…', '이제 가요.']);
    expect(splitSentences('Visit Dr. Kim.')).toEqual(['Visit Dr. Kim.']);
    expect(splitSentences('He said "Go!" and left.')).toEqual(['He said "Go!" and left.']);
    expect(splitSentences('Done!2 stops left.')).toEqual(['Done!2 stops left.']);
    expect(splitSentences('She said "Hi." Then she left.')).toEqual([
      'She said "Hi."',
      'Then she left.',
    ]);
  });

  it.each(courses.map((c) => c.id))(
    '%s 원고 전체: 네 언어 모두 묶음은 1~2문장, 문장은 끝 부호로 끝남',
    (id) => {
      for (const lang of CHAT_LANGS) {
        const paragraphs = courseGuide(lang, id);
        const bubbles = toBubbles(paragraphs);
        expect(bubbles.length, lang).toBeGreaterThan(4);
        for (const b of bubbles) {
          expect(b.length).toBeGreaterThanOrEqual(1);
          expect(b.length).toBeLessThanOrEqual(2);
          for (const s of b) expect(s, `${lang}: ${s}`).toMatch(/[.!?…。！？]["'”’」』)）]*$/);
        }
        // 글이 빠지거나 더해지지 않음
        const squash = (x: string) => x.replace(/\s/g, '');
        expect(squash(bubbles.flat().join('')), lang).toBe(squash(paragraphs.flat().join('')));
        // 나눈 문장 수 = 원고 안 문장 끝 수(소수점·붙은 부호 제외)
        const text = paragraphs.flat().join(' ');
        const ends = [...text.matchAll(/[。！？]+|[.!?…]+(?=["'”’」』)）]*(?:\s+[^a-z\s]|\s*$))/g)]
          .length;
        expect(bubbles.flat().length, lang).toBe(ends);
        // 2문장 묶기: 문단마다 마지막 묶음만 1문장일 수 있음
        expect(bubbles.filter((b) => b.length === 1).length, lang).toBeLessThanOrEqual(
          paragraphs.length,
        );
      }
    },
  );
});

describe('원고 교체 표 (PRD 10장)', () => {
  it('교체 표의 키는 실제 원고 문장', () => {
    for (const lang of FOREIGN) {
      const all = new Set(
        [...Object.values(COURSE_GUIDES), ...Object.values(PLACE_GUIDES)].flatMap((g) =>
          g[lang].flat(),
        ),
      );
      for (const k of Object.keys(GUIDE_REPLACE[lang]))
        expect(all.has(k), `${lang}: ${k}`).toBe(true);
    }
  });

  /** 기존 앱 조작·화면 안내 낱말 */
  const UI_WORDS: Record<Lang | 'ko', RegExp> = {
    en: /\btap\b|\bbutton|\bscreen/i,
    ja: /タップ|ボタン|画面/,
    zh: /点击|点一下|点导览|按钮|屏幕|画面/,
    ko: /누르|버튼|화면/,
  };
  /** 예외: 스카이로드(긴 LED 화면) 묘사 — 장소 설명이지 조작 안내가 아님. 문장 단위로 정확히 */
  const APPROVED = new Set([
    'Look up at Sky Road, a long LED screen that covers the street, and check on site for evening show times.',
    'The highlight is Sky Road, a long LED screen that forms a roof over the street.',
    '抬头看看覆盖整条街的长长的LED屏幕“天空之路”，晚上灯光秀的时间请在现场确认。',
    '最大的看点是“天空之路”，一块长长的LED屏幕，像屋顶一样覆盖着街道。',
    '거리를 덮은 긴 LED 화면, 스카이로드를 올려다보세요.',
    '가장 볼 만한 건 거리 위에 지붕처럼 펼쳐진 긴 LED 화면, 스카이로드예요.',
  ]);

  it('새 앱이 읽는 원고 = 코스 2개 + 주문 없는 장소', () => {
    expect(STORY_PLACES.sort()).toEqual(Object.keys(PLACE_GUIDES_KO).sort());
  });

  it('교체 뒤 원고에 탭·버튼·화면 안내가 남지 않음 (네 언어, 문장 단위)', () => {
    for (const lang of CHAT_LANGS) {
      const bad = usedSentences(lang).filter((s) => UI_WORDS[lang].test(s) && !APPROVED.has(s));
      expect(bad, lang).toEqual([]);
    }
    // 예외 목록은 실제로 쓰이는 문장만
    const used = new Set(CHAT_LANGS.flatMap(usedSentences));
    for (const s of APPROVED) expect(used.has(s), s).toBe(true);
  });

  it('외국어 원고에 한글 0', () => {
    for (const lang of FOREIGN)
      for (const s of usedSentences(lang)) expect(HANGUL.test(s), s).toBe(false);
  });

  it('시즌 카드 문장은 지워지고 새 문장이 들어감', () => {
    expect(courseGuide('en', 'jungang-market').flat().join(' ')).not.toMatch(/night market/);
    for (const c of courses)
      expect(courseGuide('en', c.id).flat()).toContain(
        "When you get to each stop, I'll help you order in Korean.",
      );
  });
});

describe('한국어 원고 (PRD 4.4)', () => {
  const EN_WORDS: Record<string, string> = { one: '1', two: '2', three: '3', four: '4', five: '5' };
  const KO_WORDS: Record<string, string> = { 한: '1', 두: '2', 세: '3', 네: '4', 다섯: '5' };
  /**
   * 숫자 목록(중복 포함, 정렬). 낱말 수는 단위 앞일 때만 숫자로:
   * 영어 one stop·three hours·two-minute, 한국어 한 정거장·세 시간·두 곳.
   */
  const numbers = (text: string, lang: 'en' | 'ko') => {
    const t =
      lang === 'en'
        ? text.replace(
            /\b(one|two|three|four|five)(?=[\s-](?:stops?|hours?|minutes?|kilometers?)\b)/gi,
            (w) => EN_WORDS[w.toLowerCase()],
          )
        : text.replace(
            /(한|두|세|네|다섯)(?=\s?(?:정거장|시간|곳)(?![가-힣]))/g,
            (w) => KO_WORDS[w],
          );
    return (t.match(/\d+(?:\.\d+)?/g) ?? []).sort();
  };
  const cases = [
    ...courses.map((c) => ['course', c.id] as const),
    ...STORY_PLACES.map((id) => ['place', id] as const),
  ];

  it.each(cases)('%s %s: 문단 수와 문단별 숫자(개수 포함)가 영어 원고와 같음', (kind, id) => {
    const get = kind === 'course' ? courseGuide : placeGuide;
    const enG = get('en', id);
    const koG = get('ko', id);
    expect(koG.length).toBe(enG.length);
    enG.forEach((p, i) =>
      expect(numbers(koG[i].join(' '), 'ko'), `문단 ${i + 1}`).toEqual(numbers(p.join(' '), 'en')),
    );
  });

  it('숫자 비교가 시간 오역을 잡음', () => {
    expect(numbers('3시간쯤 걸려요. 2번은 걸어서 2분', 'ko')).toEqual(['2', '2', '3']);
    expect(numbers('2시간쯤 걸려요. 2번은 걸어서 2분', 'ko')).not.toEqual(
      numbers('about three hours. Stop 2, just two minutes away', 'en'),
    );
    expect(numbers('한 정거장', 'ko')).toEqual(numbers('one stop', 'en'));
    expect(numbers('one of the biggest', 'en')).toEqual([]);
    expect(numbers('한국어', 'ko')).toEqual([]);
  });

  it('한국어 원고는 한국어로 (한자·가나 없음)', () => {
    for (const s of usedSentences('ko')) expect(/[぀-ヿ一-鿿]/.test(s), s).toBe(false);
  });
});
